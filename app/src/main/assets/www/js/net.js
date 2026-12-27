// Netzwerkzugriff. In der Android-App laufen alle Anfragen über die native
// Brücke (OkHttp): kein CORS-Problem, eigener User-Agent, kein Server dazwischen.
// Im normalen Browser (Vorschau) wird fetch/WebSocket verwendet.

import { oops, sourceBad, sourceOk } from './errlog.js';

const native = window.UmsichtNative || null;
const pending = new Map();
let seq = 0;

window.__umsichtHttp = (id, status, body) => {
  const p = pending.get(id);
  // große Antworten liegen in der App bereit (nicht über den Haupt-Thread geschickt) – abholen, auch wenn verspätet
  if (body === null && native?.httpBody) { try { body = native.httpBody(id); } catch ($e) { oops($e); body = ''; } }
  if (!p) return;
  pending.delete(id);
  clearTimeout(p.t);
  if (status <= 0) p.reject(lost(friendly(body)));
  else p.resolve({ status, text: body });
};

/** Fehler ohne Antwort vom Server: offline = true */
const lost = (text) => Object.assign(new Error(text), { offline: true });
// Technische Fehlermeldungen verständlich auf Deutsch
function friendly(msg) {
  const m = String(msg || '');
  if (/resolve host|no address|UnknownHost|failed to connect|ENETUNREACH|network is unreachable|Failed to fetch/i.test(m)) return 'keine Internetverbindung';
  if (/timeout|timed out/i.test(m)) return 'Zeitüberschreitung';
  if (/canceled|cancelled|abort/i.test(m)) return 'abgebrochen';
  if (/SSL|certificate|handshake/i.test(m)) return 'sichere Verbindung fehlgeschlagen';
  if (/zu groß|Nur HTTPS/i.test(m)) return m;
  return 'Netzwerkfehler';
}
const HTTP_TEXT = { 400: 'ungültige Anfrage', 401: 'Schlüssel ungültig', 403: 'Zugriff verweigert', 404: 'nicht gefunden',
  429: 'zu viele Anfragen, bitte später', 500: 'Serverfehler', 502: 'Server nicht erreichbar', 503: 'Dienst gerade nicht verfügbar', 504: 'Server antwortet nicht' };

// Dienste, die „zu viele Anfragen“ (HTTP 429) gemeldet haben, 60 s lang nicht erneut anfragen (Fair Use)
const hostCool = new Map();
const hostOf = (url) => { try { return new URL(url).host; } catch ($e) { oops($e); return ''; } };

const aborted = () => Object.assign(new Error('abgebrochen'), { aborted: true });

/** signal (optional): Anfrage abbrechen, wenn die Antwort nicht mehr gebraucht wird → Fehler mit aborted = true
 *  direct: auch in der App direkt aus der Seite abrufen, nicht über Android. Manche Dienste verlangen von Programmen eine Kontaktadresse,
 *  von Webseiten nicht; der Dienst muss Abrufe von fremden Seiten erlauben (CORS).
 *  fresh: in der App eine neue Verbindung aufbauen statt eine offene zu benutzen (HttpRelay.kt nimmt den Eintrag heraus, er wird nicht gesendet) */
async function request(url, { method = 'GET', body = null, headers = {}, timeoutMs = 30000, signal = null, direct = false, fresh = false } = {}) {
  const host = hostOf(url);
  const until = hostCool.get(host) || 0;
  if (until > Date.now()) {
    const err = new Error(`Zu viele Anfragen – Pause, neuer Versuch in ${Math.ceil((until - Date.now()) / 1000)} s`);
    err.status = 429; err.cool = true;
    throw err;
  }
  if (signal?.aborted) throw aborted();
  let res, onAbort = null;
  if (native && !direct) {
    const id = 'h' + (++seq);
    res = await new Promise((resolve, reject) => {
      // Sicherheitsnetz: meldet die App nie zurück, hängt sonst die Funktion dauerhaft („lädt …“)
      const t = setTimeout(() => { if (pending.delete(id)) reject(lost('Zeitüberschreitung')); }, Math.min(timeoutMs, 120000) + 15000);
      pending.set(id, { resolve, reject, t });
      onAbort = () => {
        if (!pending.delete(id)) return;
        clearTimeout(t);
        try { native.httpCancel?.(id); } catch ($e) { oops($e); /* Antwort wird dann einfach verworfen */ }
        reject(aborted());
      };
      signal?.addEventListener('abort', onAbort);
      try { native.http(id, method, url, body || '', JSON.stringify(fresh ? { ...headers, _fresh: '1' } : headers), timeoutMs); }
      catch (e) { oops(e); clearTimeout(t); pending.delete(id); reject(new Error(friendly(e?.message))); }
    }).finally(() => signal?.removeEventListener('abort', onAbort));
  } else {
    const ctrl = new AbortController(); let late = false;
    const t = setTimeout(() => { late = true; ctrl.abort(); }, timeoutMs);
    onAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onAbort);
    try {
      const r = await fetch(url, { method, body, headers, signal: ctrl.signal });
      res = { status: r.status, text: await r.text() };
    } catch (e) { oops(e); throw signal?.aborted ? aborted() : lost(late ? 'Zeitüberschreitung' : friendly(e.message)); }
    finally { clearTimeout(t); signal?.removeEventListener('abort', onAbort); }
  }
  if (res.status < 200 || res.status >= 300) {
    const err = new Error(`${HTTP_TEXT[res.status] || 'Fehler'} (HTTP ${res.status})`);
    err.status = res.status; err.body = String(res.text || '').slice(0, 300);
    if (res.status === 429 && host) hostCool.set(host, Date.now() + 60000);
    throw err;
  }
  return res.text;
}

/** Siehe request(). Jeder Fehlschlag steht danach im Fehlerprotokoll beim jeweiligen Dienst (errlog.js); net: true = dort schon festgehalten */
export async function httpText(url, opts) {
  try { const text = await request(url, opts); sourceOk(hostOf(url)); return text; }
  catch (e) { oops(e); e.net = true; if (!e.cool) sourceBad(url, e); throw e; }
}

export async function httpJson(url, opts) {
  const text = await httpText(url, opts);
  try { return JSON.parse(text); } catch ($e) { oops($e); const err = Object.assign(new Error('ungültige Antwort vom Server'), { net: true }); sourceBad(url, err); throw err; }
}

/** Wie httpJson für kleine, sonst schnelle Antworten: Kommt in first ms nichts oder hat der Server eine Störung, gibt es gleich einen zweiten
 *  Versuch, in der App über eine frische Verbindung (HttpRelay.kt). Sonst wartet man eine halbe Minute auf eine tote Leitung. */
export async function httpJsonTwice(url, { first = 8000, timeoutMs = 20000, ...o } = {}) {
  try { return await httpJson(url, { ...o, timeoutMs: first }); }
  catch (e) { oops(e); if (e.aborted || !(e.status >= 500 || e.offline)) throw e; }
  return httpJson(url, { ...o, timeoutMs, fresh: true });
}

/** Zwischenspeicher im Arbeitsspeicher für höchstens max Antworten: cached(Schlüssel, ttl, Abruf, { stale, keep }). Läuft derselbe Abruf schon,
 *  wird er mitbenutzt. stale: bei einer Störung gilt der alte Stand noch so lange (ms); keep: Vorhandenes immer nehmen, nichts neu abrufen. */
export function memo(max) {
  const cache = new Map(), running = new Map();
  async function cached(key, ttl, fn, { stale = 0, keep = false } = {}) {
    const c = cache.get(key), t = Date.now();
    // Gezählt ab der Anfrage und etwas kürzer als ttl: Sonst träfe ein Zeitgeber im selben Takt jedes zweite Mal noch den alten Stand
    if (c && (keep || t - c.t < ttl * 0.95)) return c.v;
    if (running.has(key)) return running.get(key);
    const p = (async () => {
      try {
        const v = await fn();
        cache.delete(key); cache.set(key, { t, v });   // hinten anstellen: Beim Aufräumen gehen die ältesten zuerst
        for (const k of cache.keys()) { if (cache.size <= max) break; cache.delete(k); }
        return v;
      } catch (e) { oops(e);
        const old = stale ? cache.get(key) : null;
        if (old && Date.now() - old.t < stale) return old.v;
        throw e;
      } finally { running.delete(key); }
    })();
    running.set(key, p);
    return p;
  }
  cached.has = (key) => cache.has(key);
  cached.drop = (key) => cache.delete(key);
  return cached;
}

// Nur harmlose Link-Arten nach außen geben (kein javascript:, intent:, file: …)
const SAFE_LINK = /^(https?:\/\/|geo:|tel:|mailto:)/i;
// Live-Bild/Webseite in der App ansehen (eigener, abgeschotteter Betrachter); ohne App: neuer Tab
export function openViewer(url, title = '') {
  url = String(url || '').trim();
  if (!/^https?:\/\//i.test(url)) return;
  if (native && typeof native.openViewer === 'function') native.openViewer(url, String(title).slice(0, 80));
  else window.open(url, '_blank', 'noopener');
}
/** App eines Leih-Anbieters öffnen (url = Link zum Fahrzeug, darf fehlen); nicht installiert: Play Store */
export function openRental(app, url = '') {
  if (!/^[a-z]\w*(\.\w+)+$/i.test(app || '')) { openExternal(url); return; }
  if (native && typeof native.openRental === 'function') native.openRental(app, String(url || ''));
  else openExternal('https://play.google.com/store/apps/details?id=' + app);
}
export function openExternal(url) {
  url = String(url || '').trim();
  if (!SAFE_LINK.test(url)) return;
  if (native) native.openExternal(url);
  else window.open(url, '_blank', 'noopener');
}

export const isNative = !!native;

// Allgemeiner asynchroner Aufruf der App (z. B. Fotos): Ergebnis über Rückruf
const calls = new Map();
window.__umsichtCb = (id, result) => {
  const c = calls.get(id);
  if (!c) return;
  calls.delete(id);
  c(result);
};
export function nativeCall(method, ...args) {
  if (!native || typeof native[method] !== 'function') return Promise.reject(new Error('Nur in der Android-App verfügbar'));
  const id = 'c' + (++seq);
  return new Promise((resolve) => { calls.set(id, resolve); native[method](id, ...args); });
}
export function nativeHas(method) { return !!(native && typeof native[method] === 'function'); }
/** Schlägt ein Aufruf fehl, landet das im Fehlerprotokoll; die Bedienung läuft trotzdem weiter */
export function nativeSync(method, ...args) {
  if (!nativeHas(method)) return null;
  try { return native[method](...args); } catch (e) { oops(e); setTimeout(() => { throw e; }); return null; }
}
