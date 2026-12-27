// Abfragen an OpenStreetMap (Overpass). Ziel: schnell antworten, ohne die freiwillig betriebenen Server zu belasten.
//  – gewählter Server zuerst; meldet er einen Fehler, sofort der nächste
//  – schweigt er zu lange, wird zusätzlich ein zweiter gefragt: die erste brauchbare Antwort zählt, die andere Anfrage
//    wird abgebrochen (nie mehr als zwei gleichzeitig, nie zwei beim selben Server)
//  – „zu viele Anfragen“ und Überlastung bedeuten Pause für diesen Server; wer gerade langsam oder gestört war
//    oder veraltete Kartendaten geliefert hat, rückt 10 Minuten nach hinten (auch über einen Neustart der App hinweg)
import { httpText } from './net.js';
import { oops } from './errlog.js';

// [Adresse, Bezeichnung, automatisch als Ersatz verwenden]
export const OVERPASS_SERVERS = [
  ['https://overpass-api.de/api/interpreter', 'overpass-api.de (Standard, Deutschland)', true],
  ['https://overpass.private.coffee/api/interpreter', 'overpass.private.coffee (Österreich)', true],
  ['https://overpass.openstreetmap.fr/api/interpreter', 'overpass.openstreetmap.fr (Frankreich)', true],
  ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'maps.mail.ru (Russland, nur bei Auswahl)', false],
];

const cool = new Map();   // Server → bis dahin in Ruhe lassen
const LATER_KEY = 'overpassLater', LATER_MS = 10 * 60000;
let later = {};           // Server → bis dahin nach hinten stellen
try { const v = JSON.parse(localStorage.getItem(LATER_KEY) || '{}'); if (v && typeof v === 'object') later = v; } catch ($e) { oops($e); /* unlesbar: ohne */ }
function setLater(url, on) {
  const now = Date.now();
  if (!on && !later[url]) return;
  if (on) later[url] = now + LATER_MS; else delete later[url];
  try { localStorage.setItem(LATER_KEY, JSON.stringify(later)); } catch ($e) { oops($e); /* voll: gilt bis zum Beenden */ }
}

/** Reihenfolge der Server: gewählter zuerst, zuletzt langsame oder gestörte nach hinten. */
function serverOrder(chosen) {
  if (!OVERPASS_SERVERS.some((x) => x[0] === chosen)) chosen = OVERPASS_SERVERS[0][0];
  const now = Date.now();
  // Zeitpunkte über 10 min in der Zukunft stammen von einer verstellten Uhr
  const late = (u) => (later[u] > now && later[u] <= now + LATER_MS ? 1 : 0);
  return [chosen, ...OVERPASS_SERVERS.filter((x) => x[2] && x[0] !== chosen).map((x) => x[0])].sort((a, b) => late(a) - late(b));
}
/** Wie lange (ms), bis der erste Server wieder gefragt werden darf? */
export const overpassFreeIn = (chosen) => Math.max(0, Math.min(...serverOrder(chosen).map((u) => cool.get(u) || 0)) - Date.now());

const OLD_MS = 7 * 86400000;
/** Hinkt der Server auffällig hinterher (über eine Woche)? → Stand seiner Kartendaten in ms, sonst 0 */
export function oldSince(data) {
  const t = Date.parse(data?.osm3s?.timestamp_osm_base || '');
  return Date.now() - t > OLD_MS ? t : 0;
}

const fault = (msg, status, transient) => Object.assign(new Error(msg), { status, transient });
/** Einen Server fragen und die Antwort prüfen. */
async function ask(url, q, timeoutMs, signal) {
  const txt = await httpText(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeoutMs, signal });
  if (!txt.trimStart().startsWith('{')) {
    // Overpass meldet Störungen als HTML-Seite mit Status 200 („runtime error: … osm3s_osm_base“ = Datenbank
    // eines Rechners hinter dem Server gerade nicht bereit). Ein zweiter Versuch landet oft auf einem anderen.
    const m = /Error<\/strong>:\s*([^<]{0,160})|runtime error:\s*([^<]{0,160})/i.exec(txt);
    throw fault(/timeout|too busy|rate_limited/i.test(m?.[0] || '') ? 'Server ausgelastet' : 'Server-Störung', /rate_limited/i.test(m?.[0] || '') ? 429 : 503, true);
  }
  let data;
  try { data = JSON.parse(txt); } catch ($e) { oops($e); throw fault('ungültige Antwort vom Server', 0, true); }
  if (data.remark && /error|timed out|out of memory/i.test(data.remark) && !data.elements?.length) throw fault('Server überlastet', 504);
  if (data.elements) data.elements = Array.isArray(data.elements) ? data.elements.filter((e) => e && typeof e === 'object') : [];   // halbe Einträge einer gestörten Antwort weglassen
  return data;
}

/**
 * Abfrage stellen.
 * server: gewählter Server · patience: ms Stille, nach der ein zweiter gefragt wird · single: nur einen Server fragen · signal: Abbruch
 * Ergebnis: geprüfte Antwort. Fehler: Error mit status bzw. aborted; paused = alle Server haben gerade Pause, keiner wurde gefragt.
 */
export function overpass(q, { server, timeoutMs = 40000, patience = 6000, single = false, signal = null } = {}) {
  return new Promise((resolve, reject) => {
    const waiting = serverOrder(server).slice(0, single ? 1 : undefined).map((url) => ({ url, at: 0, again: false }));
    const running = new Map();   // Server → { ctrl, t }
    const failed = new Set();
    let settled = false, timer = 0, lastErr = null, asked = false;
    const end = (fn, v) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      for (const r of running.values()) r.ctrl.abort();
      fn(v);
    };
    const onAbort = () => end(reject, Object.assign(new Error('abgebrochen'), { aborted: true }));

    const start = (w) => {
      const me = { ctrl: new AbortController(), t: Date.now() };
      asked = true;
      running.set(w.url, me);
      ask(w.url, q, timeoutMs, me.ctrl.signal).then((data) => {
        if (settled) return;
        running.delete(w.url);
        // Früher gefragt und immer noch still, oder gerade gescheitert: beim nächsten Mal nicht zuerst fragen
        for (const [u, r] of running) if (r.t < me.t) setLater(u, true);
        for (const u of failed) if (u !== w.url) setLater(u, true);
        setLater(w.url, oldSince(data) > 0);
        end(resolve, data);
      }, (e) => {
        if (settled) return;
        running.delete(w.url); failed.add(w.url); lastErr = e;
        if (e.status === 429) cool.set(w.url, Date.now() + 60000);
        // Störung oder Netzfehler: sofort weiter zum nächsten Server, diesen nach kurzer Pause noch einmal versuchen
        else if (!w.again && !single && (e.transient || !e.status)) waiting.push({ url: w.url, at: Date.now() + 1500, again: true });
        else if (e.status === 504 || e.status === 503 || e.transient) {
          cool.set(w.url, Date.now() + 20000);
          // Schweigt der Ersatz dann immer noch, diesen nach seiner Pause ein letztes Mal fragen (allein darauf gewartet wird nicht)
          if (!w.late && !single) waiting.push({ url: w.url, at: Date.now() + 20100, again: true, late: true });
        }
        next();
      });
    };
    const next = () => {
      if (settled) return;
      clearTimeout(timer);
      const now = Date.now();
      // Server mit angeordneter Pause auslassen (Fair Use)
      for (let i = waiting.length - 1; i >= 0; i--) {
        const until = cool.get(waiting[i].url) || 0;
        if (until <= now || waiting[i].late) continue;
        lastErr ||= fault(`Server ausgelastet, neuer Versuch in ${Math.ceil((until - now) / 1000)} s`, 429);
        waiting.splice(i, 1);
      }
      // Zweiten Server erst fragen, wenn der erste schon lange schweigt
      const from = () => (running.size === 1 ? [...running.values()][0].t + patience : 0);
      if (running.size < 2 && now >= from()) {
        const i = waiting.findIndex((w) => w.at <= now);
        if (i >= 0) start(waiting.splice(i, 1)[0]);
      }
      if (!running.size && waiting.every((w) => w.late)) { end(reject, Object.assign(lastErr || new Error('Server nicht erreichbar'), { paused: !asked })); return; }
      if (!waiting.length || running.size > 1) return;
      const wake = Math.max(from(), Math.min(...waiting.map((w) => w.at)));
      if (Number.isFinite(wake)) timer = setTimeout(next, Math.max(5, wake - Date.now()));
    };
    if (signal?.aborted) { onAbort(); return; }
    signal?.addEventListener('abort', onAbort);
    next();
  });
}
