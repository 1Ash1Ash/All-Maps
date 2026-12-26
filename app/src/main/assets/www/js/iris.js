// Gleise für Züge in Deutschland, wenn der Fahrplan (Transitous/DELFI) keine liefert.
// Quelle: öffentliche Fahrplan-Schnittstelle der Deutschen Bahn (IRIS) – ohne Schlüssel.
// Sparsam: höchstens 2 Anfragen gleichzeitig, alles wird zwischengespeichert.
import { httpText } from './net.js';
import { oops } from './errlog.js';

const IRIS = 'https://iris.noncd.db.de/iris-tts/timetable';
const evaCache = new Map();   // Name/Kennung → EVA-Nummer oder null
const evaName = new Map();    // EVA-Nummer → Bahnhofsname der DB
const planCache = new Map();  // eva/Datum/Stunde → { t, list }
const chgCache = new Map();   // eva → { t, map }
const PLAN_TTL = 30 * 60000, CHG_TTL = 60000;

// --- einfache Warteschlange (max. 2 gleichzeitig) ---
let running = 0;
const waiting = [];
function limit(fn) {
  return new Promise((resolve, reject) => {
    const go = () => { running++; fn().then(resolve, reject).finally(() => { running--; waiting.shift()?.(); }); };
    if (running < 2) go(); else waiting.push(go);
  });
}
const get = (path) => limit(() => httpText(`${IRIS}/${path}`, { timeoutMs: 15000 }));
function xml(txt) {
  const doc = new DOMParser().parseFromString(String(txt).slice(0, 3e6), 'text/xml');
  return doc.getElementsByTagName('parsererror').length ? null : doc;
}
const trimMap = (m, n) => { while (m.size > n) m.delete(m.keys().next().value); };

// Uhrzeit in deutscher Ortszeit als „yyMMddHHmm“
const fmt = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function berlin(ts) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return `${p.year}${p.month}${p.day}${p.hour}${p.minute}`;
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
// Schreibweisen der DB (IRIS sucht nur genaue Namen): „Frankfurt (Main) Hauptbahnhof“ → „Frankfurt(Main)Hbf“,
// „S Ostbahnhof (Berlin)“ → „Berlin Ostbahnhof“, „… Fernbahnhof“ → „… Fernbf“
function nameVariants(name) {
  const out = [name, name.replace(/\s*\(([^)]*)\)/g, '($1)'), name.replace(/\s*\([^)]*\)/g, ''),
    name.replace(/(?:\s*,\s*|\s+)Bahnhof$/i, ''), name.replace(/\s+Bf$/i, ''), name.replace(/^S\+U |^S |^U /, '')];
  let n = name.replace(/^(?:S\+U|S|U)\s+(.+?)\s*\(([^)]+)\)$/, '$2 $1').replace(/^(?:S\+U|S|U)\s+/, '');
  n = n.replace(/\bHauptbahnhof\b/g, 'Hbf').replace(/\bFernbahnhof\b/g, 'Fernbf').replace(/,\s*/g, ' ');
  const tight = n.replace(/\s*\(([^)]*)\)\s*/g, '($1)');                // „Frankfurt(Main)Hbf“
  out.push(n, n.replace(/\s*\(([^)]*)\)/g, '($1)'), tight, tight.replace('(Main)', '(M)'), n.replace(/\s+Bahnhof$/i, ''), name.replace(/\s*,\s*/g, '-').replace(/\s+Bahnhof$/i, ''));
  return [...new Set(out.map(clean).filter(Boolean))].slice(0, 7);
}

/** EVA-Nummern einer Haltestelle (Haupt-Nummer + verbundene, z. B. „Hamburg Hbf (S-Bahn)“): aus der Kennung oder per Namenssuche */
async function evasOf(name, stopId) {
  const m = /(?:^|[_:])0*(8\d{6})(?:_G)?$/.exec(String(stopId || ''));
  name = clean(name);
  const key = m ? m[1] : name;
  if (!key) return [];
  if (evaCache.has(key)) return evaCache.get(key);
  const variants = m ? [m[1]] : nameVariants(name);
  let res = m ? [m[1]] : [];
  for (const v of variants) {
    let doc;
    try { doc = xml(await get('station/' + encodeURIComponent(v))); } catch ($e) { oops($e); break; } // Dienst nicht erreichbar
    const st = doc && doc.getElementsByTagName('station')[0];
    if (st) {
      const eva = st.getAttribute('eva') || '';
      const meta = (st.getAttribute('meta') || '').split('|');
      res = [...new Set([eva, ...meta])].filter((x) => /^\d{7}$/.test(x)).slice(0, 6);
      if (/^\d{7}$/.test(eva)) evaName.set(eva, clean(st.getAttribute('name')).slice(0, 100));
      break;
    }
  }
  evaCache.set(key, res); trimMap(evaCache, 600);
  return res;
}

function parseStops(doc) {
  return [...doc.getElementsByTagName('s')].map((s) => {
    const tl = s.getElementsByTagName('tl')[0];
    const ev = (tag) => { const e = s.getElementsByTagName(tag)[0]; return e ? { pt: e.getAttribute('pt') || '', pp: e.getAttribute('pp') || '', l: e.getAttribute('l') || '', cp: e.getAttribute('cp') || '', cs: e.getAttribute('cs') || '' } : null; };
    return { id: s.getAttribute('id') || '', c: tl?.getAttribute('c') || '', n: tl?.getAttribute('n') || '', ar: ev('ar'), dp: ev('dp') };
  });
}
async function plan(eva, ts) {
  const b = berlin(ts), key = `${eva}/${b.slice(0, 6)}/${b.slice(6, 8)}`;
  const c = planCache.get(key);
  if (c && Date.now() - c.t < PLAN_TTL) return c.list;
  const doc = xml(await get(`plan/${key}`));
  const list = doc ? parseStops(doc) : [];
  planCache.set(key, { t: Date.now(), list }); trimMap(planCache, 300);
  return list;
}
async function changes(eva) {
  const c = chgCache.get(eva);
  if (c && Date.now() - c.t < CHG_TTL) return c.map;
  const map = new Map();
  try {
    const doc = xml(await get('fchg/' + eva));
    if (doc) for (const s of parseStops(doc)) map.set(s.id, s);
  } catch ($e) { oops($e); /* nur Zusatz */ }
  chgCache.set(eva, { t: Date.now(), map }); trimMap(chgCache, 60);
  return map;
}

/** „RE70 (11214)“ → { cat: 'RE', line: '70', no: '11214' }; „ICE 1088“ → { cat: 'ICE', no: '1088' }; „S1“ → { cat: 'S', line: '1' } */
export function parseTrain(name, tripShort) {
  const s = clean(name).toUpperCase();
  const r = { cat: '', line: '', no: '' };
  const par = /\((\d{1,6})\)/.exec(s);
  if (par) r.no = par[1];
  const m = /^([A-Z]+)\s*-?\s*(\d+[A-Z]?)?/.exec(s.replace(/\(.*\)/, '').trim());
  if (m) {
    r.cat = m[1];
    if (m[2]) { if (/^(ICE|IC|EC|ECE|EN|NJ|RJ|RJX|FLX|D|TGV|ES)$/.test(r.cat) && !r.no) r.no = m[2]; else r.line = m[2]; }
  }
  if (!r.no && /^\d{3,6}$/.test(String(tripShort || ''))) r.no = String(Number(tripShort));
  return r;
}

function pick(list, train, ts, kind) {
  const pt = berlin(ts);
  const at = (s) => (kind === 'arr' ? s.ar?.pt === pt || s.dp?.pt === pt : s.dp?.pt === pt || s.ar?.pt === pt);
  if (train.no) { const s = list.find((x) => x.n === train.no && (x.ar || x.dp)); if (s) return s; }
  const cands = list.filter((s) => at(s));
  const sameLine = cands.filter((s) => (train.cat && s.c.toUpperCase() === train.cat) || (train.line && (s.dp?.l || s.ar?.l || '').toUpperCase() === train.line)
    || (train.line && (s.dp?.l || s.ar?.l || '').toUpperCase() === train.cat + train.line));
  const best = sameLine.filter((s) => !train.line || (s.dp?.l || s.ar?.l || '').toUpperCase().replace(/^[A-Z]+/, '') === train.line || s.c.toUpperCase() === train.cat);
  if (best.length === 1) return best[0];
  if (sameLine.length === 1) return sameLine[0];
  return null;
}

/** Gleis (geplant + ggf. geändert) für einen Zug an einer Haltestelle */
async function trackAt(name, stopId, train, ts, kind, live) {
  if (!Number.isFinite(ts)) return null;
  for (const eva of await evasOf(name, stopId)) {
    const s = pick(await plan(eva, ts), train, ts, kind);
    if (!s) continue;
    const ev = kind === 'arr' ? (s.ar || s.dp) : (s.dp || s.ar);
    const pp = (ev?.pp || '').slice(0, 12);
    if (!pp) return null;
    let cp = '';
    if (live) {
      const ch = (await changes(eva)).get(s.id);
      const ce = kind === 'arr' ? (ch?.ar || ch?.dp) : (ch?.dp || ch?.ar);
      cp = ce?.cp || '';
    }
    return { track: (cp || pp).slice(0, 12), sTrack: pp };
  }
  return null;
}

/**
 * Fehlende Gleise einer Fahrt ergänzen (nur Bahn). Ändert die Halte direkt; gibt die Zahl ergänzter Gleise zurück.
 * onUpdate wird nach jedem gefundenen Gleis aufgerufen (damit die Anzeige nach und nach erscheint).
 */
export async function fillTripTracks(stops, name, tripShort, onUpdate) {
  const train = parseTrain(name, tripShort);
  if (!train.cat && !train.no) return 0;
  const now = Date.now();
  let n = 0, liveLeft = 6;
  // nächste Halte zuerst, vergangene zuletzt
  const order = stops.map((s, i) => [s, i]).filter(([s]) => !s.track && !s.sTrack && !s.cancelled && String(s.stopId || '').startsWith('de-'))
    .sort(([a], [b]) => {
      const ta = a.sDep ?? a.sArr ?? a.dep ?? a.arr ?? 0, tb = b.sDep ?? b.sArr ?? b.dep ?? b.arr ?? 0;
      return (ta < now - 60000) - (tb < now - 60000) || ta - tb;
    });
  for (const [s, i] of order) {
    const last = i === stops.length - 1;
    const ts = last ? (s.sArr ?? s.arr) : (s.sDep ?? s.dep ?? s.sArr ?? s.arr);
    const live = ts > now - 60000 && ts < now + 3 * 3600000 && liveLeft > 0;
    if (live) liveLeft--;
    let r = null;
    try { r = await trackAt(s.name, s.stopId, train, ts, last ? 'arr' : 'dep', live); } catch ($e) { oops($e); return n; } // Dienst nicht erreichbar
    if (r) { s.track = r.track; s.sTrack = r.sTrack; s.trackSrc = 'db'; n++; onUpdate?.(); }
  }
  return n;
}

/** Fehlende Gleise in einer Abfahrtstafel ergänzen (nur Bahn) */
export async function fillDepartureTracks(stopName, stopId, deps, isRail, onUpdate) {
  let n = 0, liveLeft = 8;
  for (const d of deps) {
    if (d.platform || d.cancelled || !isRail(d.mode)) continue;
    const ts = Date.parse(d.planned || d.when);
    const live = liveLeft-- > 0;
    let r = null;
    try { r = await trackAt(d.stopName || stopName, d.stopId || stopId, parseTrain(d.line, d.tripShort), ts, 'dep', live); } catch ($e) { oops($e); return n; }
    if (r) { d.platform = r.track; d.sPlatform = r.sTrack; d.trackSrc = 'db'; n++; onUpdate?.(); }
  }
  return n;
}

/** Bahnhof der DB zu einer Haltestelle (für Fahrkarten-Links): { eva, name } oder null */
export async function dbStation(name, stopId) {
  const list = await evasOf(name, stopId).catch(($e) => (oops($e), []));
  const eva = list[0];
  if (!eva) return null;
  if (!evaName.has(eva)) {
    try { const st = xml(await get('station/' + eva))?.getElementsByTagName('station')[0]; if (st) evaName.set(eva, clean(st.getAttribute('name')).slice(0, 100)); } catch ($e) { oops($e); /* ohne Namen */ }
    trimMap(evaName, 600);
  }
  return { eva, name: evaName.get(eva) || clean(name) };
}
