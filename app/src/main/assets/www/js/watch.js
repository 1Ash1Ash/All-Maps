// Beobachtungskreise: In jedem Kreis werden regelmäßig öffentliche Live-Daten abgefragt.
// Was neu in den Kreis kommt (Flugzeug, Bus/Bahn, Schiff, Erdbeben, Warnung, Hochwasser),
// wird lokal protokolliert und auf Wunsch als Benachrichtigung gemeldet. Nichts verlässt das Gerät
// außer den normalen Datenabfragen bei den jeweiligen Quellen.
import { httpJson } from './net.js';
import { fetchVehicles, fetchShips, vehiclePos, distM, modeInfo } from './sources.js';
import { loadQuakes, loadGauges, quakeKey, newsDay } from './connectors.js';
import { oops } from './errlog.js';

export const WATCH_CATS = {
  flights: ['Flugzeuge', 'plane'], vehicles: ['Bus & Bahn', 'train-front'], ships: ['Schiffe', 'ship'],
  quakes: ['Erdbeben', 'activity'], warnings: ['Wetterwarnungen', 'cloud-sun'], gauges: ['Hochwasser (Pegel)', 'waves'],
};
export const RADII = [0.5, 1, 2, 5, 10, 20, 50, 100];

const LOG_KEY = 'allmaps.watchlog.v1', SEEN_KEY = 'allmaps.watchseen.v1', LOG_MAX = 5000;
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v ?? d; } catch ($e) { oops($e); return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch ($e) { oops($e); /* Speicher voll */ } };

let log = read(LOG_KEY, []);
if (!Array.isArray(log)) log = [];
export const getLog = () => log;
export function clearLog(watchId) { log = watchId ? log.filter((e) => e.w !== watchId) : []; write(LOG_KEY, log); }

// Einmalige Ereignisse (Erdbeben, Warnung, Hochwasser) nicht nach jedem Neustart erneut melden
let seenOnce = read(SEEN_KEY, {});
if (!seenOnce || typeof seenOnce !== 'object' || Array.isArray(seenOnce)) seenOnce = {};

const inside = new Map(); // watchId → Map(objektKey → { miss, title })
const initialized = new Set(); // watchId|Kategorie: schon einmal erfolgreich geprüft

const bboxOfCircle = (w) => {
  const dLat = w.r / 111.32, dLon = w.r / (111.32 * Math.max(0.05, Math.cos(w.lat * Math.PI / 180)));
  return { s: w.lat - dLat, n: w.lat + dLat, w: w.lon - dLon, e: w.lon + dLon };
};
// Punkt in Vieleck (Strahlverfahren, für kleine Flächen genau genug)
export function inPoly(poly, lat, lon) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i], [yj, xj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// Zone → umschließender Kreis (für die Abfragen) plus Vieleck (zum genauen Filtern)
export function zoneGeom(w) {
  if (!Array.isArray(w.poly) || w.poly.length < 3) return w;
  let s = 90, n = -90, we = 180, e = -180;
  for (const [la, lo] of w.poly) { s = Math.min(s, la); n = Math.max(n, la); we = Math.min(we, lo); e = Math.max(e, lo); }
  const lat = (s + n) / 2, lon = (we + e) / 2;
  const r = Math.max(0.2, Math.ceil(Math.max(...w.poly.map(([la, lo]) => distM(lat, lon, la, lo))) / 100) / 10);
  return { ...w, lat, lon, r };
}
const inCircle = (w, lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && distM(w.lat, w.lon, lat, lon) <= w.r * 1000
  && (!w.poly || inPoly(w.poly, lat, lon));
const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));

async function flightsIn(w) {
  const nm = Math.max(1, Math.min(250, Math.ceil(w.r / 1.852)));
  const d = await httpJson(`https://opendata.adsb.fi/api/v2/lat/${w.lat.toFixed(4)}/lon/${w.lon.toFixed(4)}/dist/${nm}`);
  const list = Array.isArray(d?.aircraft) ? d.aircraft : Array.isArray(d?.ac) ? d.ac : [];
  return list.slice(0, 3000).filter((a) => a && !/^C/.test(str(a.category)) && inCircle(w, +a.lat, +a.lon)).map((a) => {
    const hex = str(a.hex).toLowerCase().replace(/[^0-9a-f]/g, '');
    const alt = typeof a.alt_baro === 'number' ? `${Math.round(a.alt_baro * 0.3048)} m` : a.alt_baro === 'ground' ? 'am Boden' : '';
    return { key: 'f:' + hex, title: str(a.flight).trim() || str(a.r) || hex.toUpperCase(),
      text: [str(a.desc) || str(a.t), str(a.r), alt].filter(Boolean).join(' · '), lat: +a.lat, lon: +a.lon,
      urgent: ['7700', '7600', '7500'].includes(str(a.squawk)) };
  });
}

async function vehiclesIn(w) {
  if (w.r > 25) return []; // größere Kreise wären für den Fahrplandienst zu viel
  const segsList = await fetchVehicles(bboxOfCircle(w), w.r <= 2 ? 15 : w.r <= 10 ? 13 : 11);
  const t = Date.now(), out = [];
  for (const segs of segsList) {
    const p = vehiclePos(segs, t);
    if (!p || !inCircle(w, p.lat, p.lon)) continue;
    const s = p.seg;
    out.push({ key: 'v:' + segs[0].id, title: `${modeInfo(s.mode)[0]} ${s.name || ''}`.trim(), text: [s.from, s.to].filter(Boolean).join(' → '), lat: p.lat, lon: p.lon });
  }
  return out;
}

// Schiffe: eigene Abfrage je Kreis, unabhängig von Ebene und Kartenausschnitt. Höchstens fünf Kreise je Minute, sonst reihum
const shipAt = new Map(); let shipTurn = new Set();
function planShips(list) {
  shipTurn = new Set(list.filter((w) => w.active && w.cats?.ships).map((w) => w.id).sort((a, b) => (shipAt.get(a) || 0) - (shipAt.get(b) || 0)).slice(0, 5));
}
async function shipsIn(w) {
  if (!shipTurn.has(w.id)) throw Object.assign(new Error('später'), { aborted: true });   // kein Fehler: dieser Kreis ist erst in einer der nächsten Minuten dran
  shipAt.set(w.id, Date.now());
  const out = [];
  for (const s of await fetchShips(bboxOfCircle(w))) {
    if (!inCircle(w, s.lat, s.lon)) continue;
    out.push({ key: 's:' + s.mmsi, title: s.name || 'MMSI ' + s.mmsi, text: [s.destination ? 'Ziel ' + s.destination : '', s.sog != null ? s.sog.toFixed(1).replace('.', ',') + ' kn' : ''].filter(Boolean).join(' · '), lat: s.lat, lon: s.lon });
  }
  return out;
}

async function quakesIn(w) {
  const { items } = await loadQuakes(bboxOfCircle(w));
  const known = Object.keys(seenOnce).filter((k) => k.startsWith(w.id + '|q'));
  return items.filter((q) => inCircle(w, q.lat, q.lon)).map((q) => ({ key: seenOnce[`${w.id}|q:${q.id}`] ? 'q:' + q.id : quakeKey(q, known), title: q.title, text: q.sub, lat: q.lat, lon: q.lon, once: true }));
}

async function warningsIn(w) {
  const d = await httpJson(`https://api.brightsky.dev/alerts?lat=${w.lat.toFixed(3)}&lon=${w.lon.toFixed(3)}`);
  return (Array.isArray(d?.alerts) ? d.alerts : []).slice(0, 50).map((a) => ({
    key: 'w:' + str(a.id || a.alert_id), title: str(a.headline_de || a.event_de || 'Wetterwarnung').slice(0, 120),
    text: str(a.description_de).slice(0, 300), lat: w.lat, lon: w.lon, once: true, urgent: /extreme|severe/.test(str(a.severity)),
  }));
}

async function gaugesIn(w) {
  const { items } = await loadGauges(bboxOfCircle(w), 10);
  return items.filter((g) => g.color === '#dc2626' && inCircle(w, g.lat, g.lon))
    .map((g) => ({ key: 'g:' + g.id + ':' + newsDay(), title: 'Hochwasser: ' + g.title, text: g.badges?.[0]?.text || '', lat: g.lat, lon: g.lon, once: true }));
}

const FETCH = { flights: flightsIn, vehicles: vehiclesIn, ships: shipsIn, quakes: quakesIn, warnings: warningsIn, gauges: gaugesIn };

function addLog(e) {
  log.push(e);
  if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX);
}

// Ein Durchlauf für einen Kreis: liefert neue Ereignisse
async function checkWatch(w) {
  const now = Date.now(), events = [];
  const st = inside.get(w.id) || new Map();
  inside.set(w.id, st);
  const present = new Set(), failed = new Set();
  for (const cat of Object.keys(WATCH_CATS)) {
    if (!w.cats?.[cat]) continue;
    let items;
    try { items = await FETCH[cat](w); } catch ($e) { oops($e); failed.add(cat); continue; } // Quelle gerade nicht erreichbar
    const first = !initialized.has(w.id + '|' + cat); initialized.add(w.id + '|' + cat);
    // Einmalige Ereignisse werden über das Beenden hinaus gemerkt: Was neu ist, seit die App zuletzt offen war, wird gemeldet. Still ist nur der allererste Stand
    const mark = `${w.id}|*${cat}`, since = !!seenOnce[mark]; seenOnce[mark] = now;
    for (const it of items) {
      if (it.once) {
        const k = w.id + '|' + it.key;
        const old = !!seenOnce[k]; seenOnce[k] = now;   // solange es besteht, bleibt es bekannt
        if (old) continue;
        events.push({ t: now, w: w.id, wn: w.name, k: cat, ev: 'new', title: it.title, text: it.text, lat: it.lat, lon: it.lon, urgent: !!it.urgent, quiet: first && !since });
        continue;
      }
      present.add(it.key);
      const prev = st.get(it.key);
      if (!prev) events.push({ t: now, w: w.id, wn: w.name, k: cat, ev: 'enter', title: it.title, text: it.text, lat: it.lat, lon: it.lon, urgent: !!it.urgent, quiet: first });
      st.set(it.key, { miss: 0, title: it.title, cat });
    }
  }
  // Verlassen: zweimal hintereinander nicht mehr gesehen
  for (const [key, o] of st) {
    if (present.has(key)) continue;
    if (!w.cats?.[o.cat]) { st.delete(key); continue; }
    if (failed.has(o.cat)) continue;   // unbekannt, nicht „verlassen“
    if (++o.miss >= 2) { st.delete(key); events.push({ t: now, w: w.id, wn: w.name, k: o.cat, ev: 'leave', title: o.title, text: '', quiet: true }); }
  }
  for (const cat of Object.keys(WATCH_CATS)) if (!w.cats?.[cat]) forget(w.id, cat);   // abgewählt: beim nächsten Mal wieder still beginnen
  return events;
}

const forget = (id, cat) => { initialized.delete(id + '|' + cat); delete seenOnce[`${id}|*${cat}`]; };
let timer = null, running = false;
/**
 * Startet die regelmäßige Prüfung.
 * getWatches(): aktuelle Kreise;
 * onEvents(liste): neue Ereignisse (für Anzeige und Benachrichtigung)
 */
export function startWatchEngine({ getWatches, onEvents, everyMs = 60000 }) {
  stopWatchEngine();
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const all = [];
      planShips(getWatches());
      for (const w of getWatches()) {
        if (!w.active) continue;
        all.push(...await checkWatch(zoneGeom(w)));
        await new Promise((r) => setTimeout(r, 2500)); // Fair Use: Abfragen der Kreise nacheinander
      }
      // Zustand von gelöschten Kreisen vergessen
      const ids = new Set(getWatches().map((w) => w.id));
      for (const id of [...inside.keys()]) if (!ids.has(id)) { resetWatchState(id); shipAt.delete(id); }
      const cutoff = Date.now() - 14 * 86400000;
      for (const k of Object.keys(seenOnce)) if (seenOnce[k] < cutoff) delete seenOnce[k];
      if (all.length) { all.forEach(addLog); write(LOG_KEY, log); }
      write(SEEN_KEY, seenOnce);
      if (all.length) onEvents(all);
    } finally { running = false; }
  };
  tick();
  timer = setInterval(tick, everyMs);
}
export function stopWatchEngine() { clearInterval(timer); timer = null; }
export function resetWatchState(id) { inside.delete(id); for (const cat of Object.keys(WATCH_CATS)) forget(id, cat); }
