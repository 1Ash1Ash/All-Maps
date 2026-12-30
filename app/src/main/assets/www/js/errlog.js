// Fehlerprotokoll: jeder Fehler der App mit Stelle, Anzahl und den letzten Schritten davor. Bleibt auch nach einem Neustart oder Absturz erhalten,
// liegt nur auf dem Gerät (localStorage) und enthält weder Koordinaten noch Suchbegriffe oder Schlüssel. Gesendet wird nur, was bugreport.js/bugsend.js daraus machen.
// Dieses Modul muss als erstes geladen werden, damit auch Fehler beim Start hier landen.

const web = typeof window !== 'undefined' && typeof document !== 'undefined';
const MAX = 120, STEPS = 24;
let KEY = 'allmaps.errlog.v1';
let STEP_KEY = 'allmaps.errsteps.v1';
/** Art → für die automatische Meldung: Ist das ein Fehler der App (true) oder etwas von außen (false)? */
export const KINDS = {
  Absturz: ['Absturz', true], Fehler: ['Programmfehler', true], Promise: ['Programmfehler', true], Intern: ['Abgefangener Programmfehler', true], Konsole: ['Fehlermeldung', true],
  Quelle: ['Datenquelle', false], Daten: ['Unlesbare Daten', false], Speicher: ['Speicher', false], Meldung: ['Hinweis', false],
};
export const isBug = (e) => !!KINDS[e.k]?.[1];

let list = [], loaded = false, steps = [], before = null, dirty = false, stepsDirty = false, timer = 0, version = null, changed = null;
const byKey = new Map(), started = Date.now();
/** Installierte Version (update.js darf hier noch nicht geladen sein) */
const ver = () => { if (version == null) try { version = JSON.parse(window.UmsichtNative.appVersion()).name || ''; } catch { version = ''; } return version; };
const seen = new WeakSet();   // dasselbe Fehlerobjekt nur einmal zählen, auch wenn es mehrmals gefangen wird

// Alles entfernen, was Standort, Schlüssel oder Inhalte verraten könnte
export function scrub(v) {
  return String(v ?? '')
    .replace(/(https?:\/\/[^\s?#'"]+)[?#][^\s'")]*/gi, '$1?…')        // Abfrageteil von Adressen (Schlüssel, Koordinaten)
    .replace(/\b(key|token|apikey|api_key|auth|password|secret)=\S+/gi, '$1=…')
    .replace(/(?:content:\/\/|file:\/\/|\/(?:storage|sdcard|data|mnt)\/)[^\s'"),]*/gi, '[Pfad]')
    .replace(/(?:, )?(?:\.\.\.)?"(?:[^"\\]|\\.)*"(?:\.\.\.)? is not valid JSON/g, ' (kein JSON)')   // Ausschnitt der Daten in der Meldung von JSON.parse
    .replace(/-?\d{1,3}\.\d{3,}/g, '#.#')                               // Kommazahlen (Koordinaten)
    .replace(/\b(node|way|relation)([/ ])\d{2,}/gi, '$1$2…')              // Nummer eines Ortes in OpenStreetMap
    .replace(/\b[A-Za-z0-9_-]{28,}\b/g, '[…]')                          // lange Kennungen/Token
    .replace(/[\w.+-]+@(?![\w-]+\.(?:js|mjs|kt|java)\b)[\w-]+\.[\w.-]+/g, '[E-Mail]')   // nicht „Funktion@Datei.js“
    .replace(/\s+/g, ' ')
    .trim();
}
/** Stack auf „Funktion@Datei:Zeile:Spalte“ kürzen (ohne Adresse) */
export function shortStack(s) {
  const out = [];
  for (const l of String(s || '').split('\n')) {
    const m = /^\s*at (?:async )?(?:(.+?) \()?(?:https?:\/\/[^/\s]+\/)?(?:.*\/)?([^/\s()]+?):(\d+):(\d+)\)?\s*$/.exec(l);
    if (m) out.push(`${m[1] || 'anonym'}@${m[2]}:${m[3]}:${m[4]}`); else if (/^\s*at /.test(l)) out.push(l.trim().slice(3));
    if (out.length >= 7) break;
  }
  return out.join(' < ');
}
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
/** Kennung eines Fehlers, gleich über Versionen hinweg: Art, Text ohne Zahlen und die Funktion, in der er auftrat */
const printOf = (k, m, s) => hash(`${k}|${m.replace(/\d+/g, '#')}|${(s.split(' < ')[0] || '').replace(/:\d+/g, '')}`);

const line = (e) => (e && typeof e === 'object' && typeof e.k === 'string' && typeof e.m === 'string' && Number.isFinite(e.t) ? e : null);
/** Früheres Protokoll dazunehmen (erst beim ersten Bedarf: beim Start kostet es so keine Zeit) */
function load() {
  if (loaded || !web) return; loaded = true;
  for (const key of [KEY, KEY + '.h']) {   // .h: von der unsichtbaren Seite für Assistenten-Apps
    let old = []; try { old = JSON.parse(localStorage.getItem(key) || '[]'); } catch { /* unlesbar: neu anfangen */ }
    for (const x of Array.isArray(old) ? old.filter(line) : []) {
      const cur = byKey.get(x.id); if (cur && cur !== x) { cur.n += x.n; cur.a = Math.min(cur.a, x.a); cur.t = Math.max(cur.t, x.t); } else if (!cur) { list.push(x); byKey.set(x.id, x); }
    }
    if (key !== KEY && old.length) { dirty = true; try { localStorage.removeItem(key); } catch { /* egal */ } }
  }
  try { before = JSON.parse(localStorage.getItem(STEP_KEY) || 'null'); } catch { before = null; }
  if (!Array.isArray(before)) before = null;
  tidy();
}
function tidy() {
  list.sort((a, b) => a.t - b.t); const old = Date.now() - 30 * 86400000; let i;
  while (list.length && (list.length > MAX || list[0].t < old)) {   // zuerst das Unwichtige von außen vergessen
    i = list.length > MAX ? list.findIndex((e) => !isBug(e)) : 0; const [x] = list.splice(Math.max(0, i), 1); byKey.delete(x.id);
  }
}
export function flush() {
  clearTimeout(timer); timer = 0; if (!web) return;
  try {
    if (stepsDirty) { stepsDirty = false; localStorage.setItem(STEP_KEY, JSON.stringify(steps)); }
    if (dirty) { load(); dirty = false; localStorage.setItem(KEY, JSON.stringify(list)); }
  } catch { /* Speicher voll: gilt bis zum Beenden */ }
}
const later = (ms) => { if (web && !timer) timer = setTimeout(flush, ms); };

/** Eintrag festhalten. Gleicher Fehler an gleicher Stelle: nur mitzählen. at: Zeitpunkt, was: Schritte davor (sonst die letzten) */
export function record(kind, msg, stack = '', { at = Date.now(), was = null, id = '' } = {}) {
  const m = scrub(msg).slice(0, 300); if (!m) return null;
  const s = scrub(stack).slice(0, 900); load();
  const f = printOf(kind, m, s), key = id || `${f}.${ver()}`; let e = byKey.get(key);
  if (e) { e.n++; e.t = at; e.m = m; if (e.ok) { delete e.ok; e.a = at; e.n = 1; } } else {
    e = { id: key, f, k: kind, m, s, t: at, a: at, n: 1, v: ver(), up: Math.round((at - started) / 1000), w: (was || steps).slice(-12) };
    list.push(e); byKey.set(key, e); if (list.length > MAX + 10) tidy();
  }
  dirty = true; later(1500); changed?.(e); return e;
}

const OUTSIDE = /^(AbortError|NotAllowedError|OperationError|NotReadableError|SecurityError|NetworkError|TimeoutError)$/;
/** In jedem catch aufrufen: Was die App abfängt und weglässt, steht so trotzdem im Protokoll. Netzfehler hält net.js fest, Abgebrochenes ist kein Fehler */
export function oops(e) {
  if (e == null || (typeof e === 'object' && (seen.has(e) || e.aborted || e.offline || e.status || e.net))) return;
  const name = e.name || '', msg = String(e.message ?? e); if (typeof e === 'object') seen.add(e);
  if (name === 'AbortError' || /Invalid URL/.test(msg)) return;
  if (name === 'TypeError' && /^(Failed to fetch|Load failed)$/.test(msg)) return;   // so meldet der Browser fehlendes Netz; als Ausfall des Dienstes steht es schon da
  if (name === 'QuotaExceededError') { record('Speicher', 'Gerätespeicher voll', shortStack(e.stack)); return; }
  if (name === 'SyntaxError' || name === 'URIError' || name === 'InvalidCharacterError' || typeof e === 'string') { record('Daten', `${name || 'Text'}: ${msg}`, shortStack(e.stack)); return; }
  const own = !OUTSIDE.test(name) && name !== 'Error' && /Error$/.test(name);   // TypeError, ReferenceError, RangeError … (auch InvalidStateError)
  record(own ? 'Intern' : 'Meldung', `${name && name !== 'Error' ? name + ': ' : ''}${msg}`, shortStack(e.stack));
}

// ---- Datenquellen: je Dienst ein Eintrag, der sich erledigt, sobald wieder etwas kommt
const down = new Set();
const DECIMAL = /^-?\d+([.,]\d+)*(@2x)?(\.[a-z]{2,5})?$/i;   // Zahlen im Pfad verraten den Ort, auch Kachelnummern wie 42985.png
/** Ein Dienst hat nicht geantwortet oder einen Fehler gemeldet (net.js). offline zählt nur als „keine Verbindung“ */
export function sourceBad(url, err) {
  if (err?.aborted) return;
  if (err?.offline && (!web || navigator.onLine === false || /keine Internet/.test(err.message))) { record('Quelle', 'Keine Internetverbindung', '', { id: 'q:offline' }); return; }
  let u; try { u = new URL(url); } catch { return; }
  const path = u.pathname.split('/').filter(Boolean).slice(0, 4).map((x) => (DECIMAL.test(x) || x.length > 24 ? '…' : x)).join('/');
  down.add(u.host); record('Quelle', `${u.host}: ${err?.message || err}`, path, { id: 'q:' + u.host });
}
export function sourceOk(host) { if (!down.size || !down.delete(host)) return; const e = byKey.get('q:' + host); if (e) { e.ok = Date.now(); dirty = true; later(5000); } }

// ---- letzte Schritte: was angetippt oder geöffnet wurde, nur mit dem Namen des Bedienelements, nie mit Inhalten
export function step(text) {
  const t = Date.now(), last = steps[steps.length - 1]; if (last && last[1] === text) { last[0] = t; last[2] = (last[2] || 1) + 1; } else { steps.push([t, String(text).slice(0, 60)]); if (steps.length > STEPS) steps.shift(); }
  stepsDirty = true; later(2500);
}
const PLAIN = ['goto', 'open', 'layer', 'v', 'seg', 'routeMode', 'profile', 'ovl', 'base'];   // Angaben mit festen Namen aus dem Programm
function nameOf(el) {
  const b = el.closest?.('button,a,input,select,textarea,summary,[role=button],[data-open],[data-goto],[data-layer]'); if (!b) return el.closest?.('#map') ? 'Karte' : '';
  const keys = Object.keys(b.dataset), k = keys.find((x) => PLAIN.includes(x)), v = k && /^[a-z][\w-]{0,20}$/i.test(b.dataset[k]) ? '=' + b.dataset[k] : '';
  return b.id ? '#' + b.id + v : keys.length ? `[${k || keys[0]}${v}]` : b.className ? '.' + String(b.className).split(' ')[0] : b.tagName.toLowerCase();
}

if (web && !window.__errLog) {
  window.__errLog = () => list;   // für Tests
  window.addEventListener('error', (e) => {
    const t = e.target;
    if (t && t !== window) {   // Bild oder Kachel nicht geladen
      const src = t.currentSrc || t.src || ''; if (/^https:/.test(src) && !src.startsWith(location.origin)) sourceBad(src, { message: 'Bild nicht geladen', offline: navigator.onLine === false });
      return;
    }
    if (e.error && typeof e.error === 'object') { if (seen.has(e.error)) return; seen.add(e.error); }
    record('Fehler', e.message || 'Fehler', shortStack(e.error?.stack) || `${String(e.filename || '').replace(/^.*\//, '')}:${e.lineno}:${e.colno}`);
  }, true);
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason; if (r?.aborted || r?.name === 'AbortError') return;
    if (r && typeof r === 'object') { if (seen.has(r)) return; seen.add(r); }
    if (r?.offline || r?.status || r?.net) record('Meldung', r.message, shortStack(r.stack)); else record('Promise', r?.message ? `${r.name && r.name !== 'Error' ? r.name + ': ' : ''}${r.message}` : String(r), shortStack(r?.stack));
  });
  const ce = console.error.bind(console);
  console.error = (...a) => { try { const err = a.find((x) => x instanceof Error); if (!err || !seen.has(err)) record('Konsole', a.map((x) => (x?.message || (typeof x === 'string' ? x : ''))).join(' '), shortStack(err?.stack)); if (err) seen.add(err); } catch { /* das Protokoll darf nie selbst stören */ } ce(...a); };
  document.addEventListener('click', (e) => { const n = nameOf(e.target); if (n) step(n); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { step(document.hidden ? 'App im Hintergrund' : 'App im Vordergrund'); if (document.hidden) flush(); });
  window.addEventListener('pagehide', flush);
  window.addEventListener('offline', () => step('offline')); window.addEventListener('online', () => step('online'));
}

/** page: 'h' = unsichtbare Seite für Assistenten-Apps, eigener Speicherplatz. onChange(Eintrag) bei jedem neuen Fehler */
export function setup({ page, onChange } = {}) {
  if (page) { KEY += '.' + page; STEP_KEY += '.' + page; }
  if (onChange) changed = onChange;
}
/** Fehler der Android-Seite übernehmen (Faults.kt): [{ k, m, s, t }]. Nach einem Absturz gehören die letzten Schritte der vorigen Sitzung dazu */
export function addNative(items) {
  load(); for (const x of Array.isArray(items) ? items : []) if (x && typeof x.m === 'string') record(KINDS[x.k] ? x.k : 'Intern', x.m, String(x.s || ''), { at: Number.isFinite(x.t) ? x.t : Date.now(), was: x.t < started ? before : null });
}
/** Alle Einträge, der neueste zuerst */
export const errors = () => { load(); return [...list].sort((a, b) => b.t - a.t); };
export const errorCount = () => errors().filter(isBug).length;
export const recentSteps = () => steps.slice();
export function clearErrors() { load(); list = []; byKey.clear(); down.clear(); dirty = true; flush(); }
