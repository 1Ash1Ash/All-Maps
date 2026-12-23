// Mit dem Auto, dem Fahrrad oder zu Fuß: Strecke berechnen (bis zu drei Varianten), Abbiegehinweise und Zielführung
// mit eigenem Standort.
// Strecken: OSRM-Server des FOSSGIS e. V. (routing.openstreetmap.de); fällt er aus, rechnet Transitous – dort ohne
// fertige Abbiegehinweise, sie werden dann aus dem Streckenverlauf bestimmt. Beide kennen keine aktuelle Verkehrslage:
// Staus, Sperrungen und Baustellen auf Autobahnen kommen aus traffic.js; Umfahrungen rechnet Valhalla (auch FOSSGIS e. V.).
import { httpJson } from './net.js';
import { decodePolyline } from './sources.js';
import { ic } from './icons.js';
import { applyEvents, avoidPoints, delayAhead, loadRoadEvents, roadsIn } from './traffic.js';
import { getZones, zonesOnRoute, parkColor } from './opendata.js';
import { findParking } from './parking.js';
import { say, spokenDist, spokenDur, stepSpeech, voiceAvail, voiceOn, voicePrepare, hush } from './voice.js';
import { keepRoutes, savedRoutes, saveCarNav, clearNav } from './navstore.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = (v, n = 120) => (typeof v === 'string' ? v.slice(0, n) : '');
const T_FMT = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const fmtT = (t) => T_FMT.format(new Date(t));
const fmtDur = (ms) => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
export const fmtKm = (m) => (m < 20 ? 'jetzt' : m < 300 ? `${Math.round(m / 10) * 10} m` : m < 950 ? `${Math.round(m / 50) * 50} m` : m < 9950 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m / 1000)} km`);
const RAD = Math.PI / 180;
const distM = (a, b) => { const x = (b[1] - a[1]) * RAD * Math.cos((a[0] + b[0]) * RAD / 2), y = (b[0] - a[0]) * RAD; return 6371000 * Math.hypot(x, y); };
const bearing = (a, b) => (Math.atan2((b[1] - a[1]) * Math.cos((a[0] + b[0]) * RAD / 2), b[0] - a[0]) / RAD + 360) % 360;
const turnOf = (a, b) => (((b - a) % 360) + 540) % 360 - 180;   // −180 … 180, rechts positiv

// --------------------------------------------------------------- Strecken holen und vereinheitlichen
// Ergebnis: { pts, cum (Meter ab Start je Punkt), dist, dur (s), via, src, steps: [{ at (m), dur (s), icon, text, way, dest }] }
// steps[k].dur = Fahrzeit von diesem Manöver bis zum nächsten; das erste ist die Abfahrt, das letzte das Ziel.
const MOD_ICON = { left: 'corner-up-left', 'sharp left': 'corner-up-left', 'slight left': 'arrow-up-left', right: 'corner-up-right', 'sharp right': 'corner-up-right', 'slight right': 'arrow-up-right', straight: 'arrow-up', uturn: 'undo-2' };
const MOD_TURN = { left: 'Links abbiegen', right: 'Rechts abbiegen', 'sharp left': 'Scharf links abbiegen', 'sharp right': 'Scharf rechts abbiegen', 'slight left': 'Halb links abbiegen', 'slight right': 'Halb rechts abbiegen', straight: 'Geradeaus weiter', uturn: 'Wenden' };
const side = (m) => (/left/.test(m) ? 'links' : /right/.test(m) ? 'rechts' : '');

function wayOf(s) {
  const ref = str(s.ref).split(/[;,]/)[0].trim(), name = str(s.name).trim();
  if (!name || name === ref) return ref;
  if (/^[AB] ?\d/.test(ref)) return /^A/.test(ref) ? ref : `${name} (${ref})`;
  return name;
}
// „A 100, A 115: Magdeburg, Potsdam“ → „Magdeburg, Potsdam“
const destOf = (s) => { const d = str(s.destinations, 200); const t = (d.includes(':') ? d.slice(d.indexOf(':') + 1) : d).split(',').map((x) => x.trim()).filter(Boolean); return t.slice(0, 2).join(', '); };

/** Manöver → Text und Symbol; null = braucht keinen Hinweis (Straße läuft einfach weiter) */
export function maneuverDe(type, mod, s = {}) {
  const icon = MOD_ICON[mod] || 'arrow-up', sd = side(mod), exits = str(s.exits, 20).replace(/;/g, ', ');
  switch (type) {
    case 'depart': return { icon: 'navigation', text: 'Losfahren' };
    case 'arrive': return { icon: 'flag', text: sd ? `Ziel ${sd === 'links' ? 'links' : 'rechts'} erreicht` : 'Ziel erreicht' };
    case 'new name': case 'notification': case 'use lane': return null;
    case 'continue': return mod === 'straight' || !mod ? null : { icon, text: mod === 'uturn' ? 'Wenden' : /slight/.test(mod) ? `Leicht ${sd} halten` : MOD_TURN[mod] || 'Weiter' };
    case 'turn': return mod === 'straight' ? null : { icon, text: MOD_TURN[mod] || 'Abbiegen' };
    case 'end of road': return { icon, text: sd ? `Am Straßenende ${sd} abbiegen` : 'Am Straßenende weiter' };
    case 'fork': return { icon: sd === 'links' ? 'arrow-up-left' : sd === 'rechts' ? 'arrow-up-right' : 'arrow-up', text: sd ? `An der Gabelung ${sd} halten` : 'An der Gabelung geradeaus' };
    case 'merge': return { icon: 'merge', text: sd ? `Nach ${sd} einfädeln` : 'Einfädeln' };
    case 'on ramp': case 'ramp': return { icon, text: sd ? `${sd === 'links' ? 'Links' : 'Rechts'} auf die Auffahrt` : 'Auf die Auffahrt' };
    case 'off ramp': return { icon: sd === 'links' ? 'arrow-up-left' : 'arrow-up-right', text: `Ausfahrt${exits ? ' ' + exits : ''} nehmen${sd === 'links' ? ' (links)' : ''}` };
    case 'roundabout': case 'rotary': return { icon: 'rotate-ccw', text: s.exit ? `Im Kreisverkehr die ${s.exit}. Ausfahrt nehmen` : 'In den Kreisverkehr fahren' };
    case 'roundabout turn': return { icon, text: sd ? `Am Kreisverkehr ${sd} abbiegen` : 'Am Kreisverkehr geradeaus' };
    case 'exit roundabout': case 'exit rotary': return null;
    default: return { icon, text: MOD_TURN[mod] || 'Weiter' };
  }
}

// Reisearten: Profil beim Routendienst, Ersatzdienst, Texte. off = so viele Meter neben der Strecke gilt noch als „auf
// der Strecke“, offMs = so lange daneben, bevor neu gerechnet wird (zu Fuß streut der Standort in Häuserschluchten stark)
export const TRAVEL = {
  car: { path: 'routed-car/route/v1/driving', motis: 'CAR', icon: 'car', what: 'Autostrecke', time: 'Fahrzeit', off: 45, offMs: 2000, far: 250, arrive: 35, zoom: 16, turnKmh: 6 },
  bike: { path: 'routed-bike/route/v1/driving', motis: 'BIKE', icon: 'bike', what: 'Fahrradstrecke', time: 'Fahrzeit', off: 35, offMs: 5000, far: 150, arrive: 25, zoom: 17, turnKmh: 5 },
  foot: { path: 'routed-foot/route/v1/driving', motis: 'WALK', icon: 'footprints', what: 'Fußweg', time: 'Gehzeit', off: 30, offMs: 9000, far: 100, arrive: 20, zoom: 17, turnKmh: 2.5 },
};
const modeOf = (m) => (Object.hasOwn(TRAVEL, m) ? m : 'car');

const cumOf = (pts) => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + distM(pts[i - 1], pts[i])); return c; };
const okPt = (p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

// Hinweise ohne eigenes Manöver in den vorigen Schritt schieben, damit Zeiten und Wege vollständig bleiben
function pushStep(steps, st) {
  const last = steps[steps.length - 1];
  if (st.icon || !last) { steps.push(st); return; }
  last.dur += st.dur;
  if (!last.way) last.way = st.way;
}

function fromOsrm(r) {
  const leg = Array.isArray(r?.legs) ? r.legs[0] : null;
  if (!leg || !Array.isArray(leg.steps) || !(r.distance >= 0) || !(r.duration >= 0)) return null;
  const pts = [], steps = [], roads = new Set();
  let at = 0, ring = null, push = false;
  for (const s of leg.steps.slice(0, 5000)) {
    const m = s?.maneuver || {}, g = decodePolyline(str(s?.geometry, 2e6), 5).filter(okPt);
    if (pts.length) { for (const q of g) { const l = pts[pts.length - 1]; if (q[0] !== l[0] || q[1] !== l[1]) { at += distM(l, q); pts.push(q); } } } else { pts.push(...g); at = cumOf(pts).pop() || 0; }
    const start = at - (g.length > 1 ? cumOf(g).pop() : 0);
    const type = s.mode === 'ferry' && m.type !== 'arrive' ? 'ferry' : str(m.type, 30);
    const exit = Number.isInteger(m.exit) && m.exit > 0 && m.exit < 20 ? m.exit : 0;
    const t = type === 'ferry' ? { icon: 'ship', text: 'Auf die Fähre' } : maneuverDe(type, str(m.modifier, 20), { exits: s.exits, exit });
    const way = wayOf(s), dest = destOf(s), dur = Number(s.duration) || 0; for (const x of roadsIn(s.ref)) roads.add(x);
    // Kreisverkehr: Straße und Richtung stehen erst beim Hinausfahren
    if (/^exit r/.test(type) && ring) { ring.way = way || ring.way; ring.dest = dest || ring.dest; ring.dur += dur; ring = null; continue; }
    const st = { at: Math.max(0, start), dur, icon: t?.icon || '', text: t?.text || '', way, dest };
    // Fahrrad: Stück, auf dem man schieben muss
    const walk = s.mode === 'pushing bike'; if (walk && !push && type !== 'arrive') { st.icon = 'footprints'; st.text = `${st.text ? st.text + ', ' : ''}absteigen und schieben`; st.text = st.text[0].toUpperCase() + st.text.slice(1); } push = walk;
    pushStep(steps, st);
    ring = type === 'roundabout' || type === 'rotary' ? st : null;
    if (ring) ring.way = '';
  }
  return finish(pts, steps, r.distance, r.duration, str(leg.summary), 'osrm', roads);
}

// Transitous (MOTIS) liefert nur Wegstücke mit Straßennamen: Abbiegen am Knick zwischen den Stücken erkennen
function fromMotis(it, mode) {
  const leg = Array.isArray(it?.legs) ? it.legs.find((l) => l?.mode === TRAVEL[mode].motis) : null;
  if (!leg || !Array.isArray(leg.steps)) return null;
  const pts = [], parts = [];
  for (const s of leg.steps.slice(0, 20000)) {
    const pl = s?.polyline, g = pl && typeof pl.points === 'string' && pl.points.length < 2e6 ? decodePolyline(pl.points, [5, 6, 7].includes(pl.precision) ? pl.precision : 7).filter(okPt) : [];
    const from = pts.length ? pts.length - 1 : 0;
    for (const q of g) { const l = pts[pts.length - 1]; if (!l) pts.push(q); else if (q[0] !== l[0] || q[1] !== l[1]) pts.push(q); }
    parts.push({ i: from, way: str(s?.streetName).trim() });
  }
  if (pts.length < 2) return null;
  const cum = cumOf(pts), total = cum[cum.length - 1] || 1, dur = Number(leg.duration ?? it.duration) || 0;
  // Richtung etwa 25 m vor/nach einem Punkt
  const dirAt = (i, sign) => { let k = i; while (k + sign >= 0 && k + sign < pts.length && Math.abs(cum[k] - cum[i]) < 25) k += sign; return k === i ? null : sign > 0 ? bearing(pts[i], pts[k]) : bearing(pts[k], pts[i]); };
  const steps = [{ at: 0, dur: 0, icon: 'navigation', text: 'Losfahren', way: parts.find((p) => p.way)?.way || '', dest: '' }];
  const isA = (w) => /^(A ?\d|AVUS)/.test(w);   // Autobahn
  let way = steps[0].way, gap = null;            // gap: Beginn der namenlosen Rampe seit der letzten Straße
  for (const p of parts) {
    if (!p.i) continue;
    // Auf die Autobahn/herunter: Hinweis schon am Anfang der Rampe
    if (p.way && p.way !== way && isA(p.way) !== isA(way)) {
      const from = gap ?? p.i, on = isA(p.way), x = dirAt(from, -1), y = dirAt(from, 1), left = x != null && y != null && turnOf(x, y) < -5;
      while (steps.length > 1 && steps[steps.length - 1].at > cum[from] - 20) steps.pop();
      steps.push({ at: cum[from], dur: 0, icon: left ? 'arrow-up-left' : 'arrow-up-right', text: on ? 'Auf die Autobahn' : 'Autobahn verlassen', way: p.way, dest: '' });
      way = p.way; gap = null; continue;
    }
    gap = p.way ? null : gap ?? p.i;
    const a = dirAt(p.i, -1), b = dirAt(p.i, 1), t = a == null || b == null ? 0 : turnOf(a, b), abs = Math.abs(t);
    const renamed = p.way && p.way !== way, last = steps[steps.length - 1];
    if (p.way) way = p.way;
    if (cum[p.i] - last.at < 20 && last.at > 0) { if (renamed) last.way = p.way; continue; }   // Kreuzung aus mehreren Wegstücken
    const mod = abs > 160 ? 'uturn' : `${abs > 115 ? 'sharp ' : abs < 45 ? 'slight ' : ''}${t < 0 ? 'left' : 'right'}`;
    if (abs > 50 || (renamed && abs > 28)) steps.push({ at: cum[p.i], dur: 0, icon: MOD_ICON[mod], text: MOD_TURN[mod], way: p.way || '', dest: '' });
  }
  steps.push({ at: total, dur: 0, icon: 'flag', text: 'Ziel erreicht', way: '', dest: '' });
  steps.forEach((s, i) => { s.dur = i < steps.length - 1 ? dur * (steps[i + 1].at - s.at) / total : 0; });
  // längste Straßen als Kurzbeschreibung
  const len = new Map(); parts.forEach((p, i) => { if (p.way) len.set(p.way, (len.get(p.way) || 0) + cum[parts[i + 1]?.i ?? pts.length - 1] - cum[p.i]); });
  const via = [...len].sort((x, y) => y[1] - x[1]).slice(0, 2).map((x) => x[0]).join(', ');
  return finish(pts, steps, Number(leg.distance) || total, dur, via, 'motis', new Set(parts.flatMap((p) => roadsIn(p.way))));
}
function finish(pts, steps, dist, dur, via, src, roads) {
  if (pts.length < 2 || steps.length < 2) return null;
  return { pts, cum: cumOf(pts), dist, dur, via, src, steps, roads };
}

// Valhalla: Manövernummer → Art und Richtung wie bei OSRM
const VH = { 1: ['depart'], 2: ['depart'], 3: ['depart'], 4: ['arrive'], 5: ['arrive', 'right'], 6: ['arrive', 'left'], 9: ['turn', 'slight right'], 10: ['turn', 'right'], 11: ['turn', 'sharp right'],
  12: ['turn', 'uturn'], 13: ['turn', 'uturn'], 14: ['turn', 'sharp left'], 15: ['turn', 'left'], 16: ['turn', 'slight left'], 17: ['on ramp', 'straight'], 18: ['on ramp', 'right'], 19: ['on ramp', 'left'],
  20: ['off ramp', 'right'], 21: ['off ramp', 'left'], 22: ['fork', 'straight'], 23: ['fork', 'right'], 24: ['fork', 'left'], 25: ['merge'], 26: ['roundabout'], 27: ['exit roundabout'], 28: ['ferry'], 37: ['merge', 'right'], 38: ['merge', 'left'] };
function fromValhalla(trip) {
  const leg = trip?.legs?.[0], S = trip?.summary; if (!leg || !Array.isArray(leg.maneuvers) || !(S?.length >= 0) || !(S?.time >= 0)) return null;
  const pts = decodePolyline(str(leg.shape, 4e6), 6).filter(okPt); if (pts.length < 2) return null;
  const cum = cumOf(pts), steps = [], roads = new Set(), len = new Map(); let ring = null;
  const texts = (a) => (Array.isArray(a) ? a : []).map((x) => str(x?.text ?? x, 80).trim()).filter(Boolean);
  for (const m of leg.maneuvers.slice(0, 5000)) {
    const [type, mod = ''] = VH[m?.type] || ['new name'], names = texts(m.street_names), sign = m.sign || {};
    const A = names.find((x) => /^A ?\d/.test(x)), nm = names.find((x) => !/^[A-Z]{1,2} ?\d/.test(x)), way = A || (nm && names.find((x) => /^B ?\d/.test(x)) ? `${nm} (${names.find((x) => /^B ?\d/.test(x))})` : nm || names[0] || '');
    names.forEach((x) => roadsIn(x).forEach((q) => roads.add(q))); if (way) len.set(way, (len.get(way) || 0) + (+m.length || 0));
    const exit = Number.isInteger(m.roundabout_exit_count) && m.roundabout_exit_count > 0 && m.roundabout_exit_count < 20 ? m.roundabout_exit_count : 0;
    const t = type === 'ferry' ? { icon: 'ship', text: 'Auf die Fähre' } : maneuverDe(type, mod, { exits: texts(sign.exit_number_elements).join(', '), exit });
    const dest = texts(sign.exit_toward_elements).slice(0, 2).join(', '), dur = +m.time || 0;
    if (type === 'exit roundabout' && ring) { ring.way = way || ring.way; ring.dest = dest || ring.dest; ring.dur += dur; ring = null; continue; }
    const st = { at: cum[Math.min(cum.length - 1, Math.max(0, m.begin_shape_index | 0))], dur, icon: t?.icon || '', text: t?.text || '', way, dest };
    pushStep(steps, st); ring = type === 'roundabout' ? st : null; if (ring) ring.way = '';
  }
  return finish(pts, steps, S.length * 1000, S.time, [...len].sort((x, y) => y[1] - x[1]).slice(0, 2).map((x) => x[0]).join(', '), 'valhalla', roads);
}

let osrmPause = 0;   // Server nicht erreichbar: ein paar Minuten gleich den Ersatz nehmen
let osrmNext = 0;    // Nutzungsregel des FOSSGIS: höchstens eine Anfrage pro Sekunde
async function osrmSlot() {
  const now = Date.now(), at = Math.max(now, osrmNext); osrmNext = at + 1100;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}
/** Strecken von a nach b ({ lat, lon }); mode: car | bike | foot; heading: aktuelle Fahrtrichtung (Neuberechnung unterwegs) */
export async function fetchRoutes(a, b, { mode = 'car', heading = null, alternatives = true, signal = null } = {}) {
  const f = (v) => (+v).toFixed(6), M = TRAVEL[mode = modeOf(mode)];
  const osrm = async (dir) => { await osrmSlot(); return httpJson(`https://routing.openstreetmap.de/${M.path}/${f(a.lon)},${f(a.lat)};${f(b.lon)},${f(b.lat)}?overview=false&geometries=polyline&steps=true&alternatives=${alternatives ? 2 : 'false'}${dir == null ? '' : `&bearings=${Math.round(dir) % 360},60;`}`, { timeoutMs: 15000, signal }); };
  let list = [], none = false, err = null, offline = false;
  if (Date.now() >= osrmPause) try {
    let d = null;
    // Mit Fahrtrichtung zuerst (nicht wenden müssen); passt keine Straße dazu (HTTP 400), ohne
    if (heading != null) { try { d = await osrm(heading); } catch (e) { if (e?.status !== 400) throw e; } }
    if (d?.code !== 'Ok') d = await osrm(null);
    list = (Array.isArray(d?.routes) ? d.routes : []).slice(0, 3).map(fromOsrm).filter(Boolean);
    none = !list.length;
  } catch (e) {
    if (e?.aborted) throw e;
    err = e;
    if (e?.status && e.status !== 400) osrmPause = Date.now() + 3 * 60000;
  }
  if (list.length) return list;
  try {
    const q = new URLSearchParams({ fromPlace: `${f(a.lat)},${f(a.lon)}`, toPlace: `${f(b.lat)},${f(b.lon)}`, directModes: M.motis, transitModes: '', maxDirectTime: '43200', numItineraries: '1' });
    const d = await httpJson(`https://api.transitous.org/api/v1/plan?${q}`, { timeoutMs: 30000, signal });
    list = (Array.isArray(d?.direct) ? d.direct : []).slice(0, 3).map((x) => fromMotis(x, mode)).filter(Boolean);
    // Der Ersatz antwortet, OSRM gar nicht: am Netz liegt es nicht (im Funkloch dagegen keine Pause)
    if (err && !err.status) osrmPause = Date.now() + 3 * 60000;
    if (list.length) return list;
    none = true;
  } catch (e) { if (e?.aborted) throw e; offline = !e?.status && !err?.status; err = err || e; }
  throw Object.assign(new Error(none ? `${mode === 'foot' ? 'Keinen' : 'Keine'} ${M.what} gefunden` : `${M.what} nicht möglich: ${err?.message || 'Dienst nicht erreichbar'}`), { offline });
}

// --------------------------------------------------------------- Stau, Sperrungen, Baustellen
const JAM = 300;   // ab 5 min Zeitverlust lohnt die Suche nach einer Umfahrung
/** Fahrzeit samt Verzögerungen; gesperrt = unendlich */
export const effective = (r) => (r.traffic?.blocked ? Infinity : r.dur + (r.traffic?.delay || 0));
async function valhalla(a, b, avoid, { heading, signal }) {
  await osrmSlot();
  const pt = (p) => ({ lat: +(+p.lat).toFixed(6), lon: +(+p.lon).toFixed(6) });
  const q = { locations: [{ ...pt(a), ...(heading == null ? {} : { heading: Math.round(heading) % 360, heading_tolerance: 60 }) }, pt(b)], costing: 'auto', directions_options: { units: 'km', language: 'de-DE', directions_type: 'maneuvers' },
    ...(avoid.length ? { exclude_locations: avoid.slice(0, 45).map(([lat, lon]) => pt({ lat, lon })) } : {}) };
  return fromValhalla((await httpJson('https://valhalla1.openstreetmap.de/route', { method: 'POST', body: JSON.stringify(q), headers: { 'Content-Type': 'application/json' }, timeoutMs: 20000, signal }))?.trip);
}
let vhPause = 0;
/**
 * Verkehrslage zu den Strecken holen; ist die beste gesperrt oder steckt sie im Stau, eine Umfahrung suchen.
 * Ergebnis: höchstens drei Strecken, die schnellste (mit Verzögerungen) zuerst, gesperrte am Ende.
 */
export async function withTraffic(list, a, b, { heading = null, signal = null } = {}) {
  const now = Date.now(), res = { events: [], failed: false }, have = new Set();
  const load = async (rs) => {   // nur Autobahnen, die noch fehlen
    const roads = [...new Set(rs.flatMap((r) => [...(r.roads || [])]))].filter((x) => !have.has(x)); if (!roads.length) return;
    const x = await loadRoadEvents(roads); roads.forEach((q) => have.add(q)); res.events.push(...x.events); if (x.failed && !res.events.length) res.failed = true;
  };
  await load(list);
  list.forEach((r) => applyEvents(r, res, now));
  const sort = (l) => [...l].sort((x, y) => { const p = effective(x), q = effective(y); return p === q ? x.dur - y.dur : p - q; });
  let out = sort(list);
  const best = out[0];
  const avoid = [], add = (r) => { for (const p of avoidPoints(r)) if (!avoid.some((q) => distM(p, q) < 80)) avoid.push(p); };
  if (best.traffic.blocked || best.traffic.delay >= JAM) list.forEach(add);
  const bad = (e) => (e.kind === 'closed' || e.kind === 'ramp' ? 1e9 : e.delay), why = best.traffic.list.reduce((x, e) => (!x || bad(e) > bad(x) ? e : x), null);
  if (avoid.length && now >= vhPause) {   // leer: viele kleine Baustellen, die man nicht sinnvoll umfahren kann
    try {
      // Vergleichsstrecke ohne Umfahrung: gleicht die etwas andere Zeitrechnung von Valhalla an
      const base = await valhalla(a, b, [], { heading, signal }), ref = Math.min(...list.map((r) => r.dur)), k = base ? Math.min(1.25, Math.max(0.75, ref / Math.max(60, base.dur))) : 1;
      for (let round = 0; round < 3; round++) {
        const d = await valhalla(a, b, avoid, { heading, signal }); if (!d) break;
        d.dur *= k; d.steps.forEach((s) => { s.dur *= k; }); d.detour = why ? `${why.kind === 'jam' ? 'Stau' : why.kind === 'works' ? 'Baustelle' : 'Sperrung'} auf ${why.road}` : 'Hindernis';
        for (const r of list) for (const x of r.roads || []) d.roads.add(x);   // Valhalla nennt manche Autobahn nur als Europastraße
        await load([d]); applyEvents(d, res, now);
        if (!out.some((r) => Math.abs(r.dist - d.dist) < d.dist * 0.01 && Math.abs(r.dur - d.dur) < d.dur * 0.05 && !r.traffic.blocked === !d.traffic.blocked)) out.push(d);
        if (!d.traffic.blocked && d.traffic.delay < JAM) break;
        const n = avoid.length; add(d); if (avoid.length === n) break;   // auch die Umfahrung hat ein Hindernis
      }
    } catch (e) { if (e?.aborted) throw e; if (e?.status !== 400) vhPause = Date.now() + 3 * 60000; }   // 400 = keine Umfahrung möglich
    out = sort(out);
  }
  // Umfahrungen, die nichts bringen, nicht zeigen
  const top = effective(out[0]);
  return out.filter((r, i) => !i || !r.detour || (effective(r) < Infinity && effective(r) < top * 1.3 + 600)).slice(0, 3);
}

/** Position auf der Strecke: { m (Meter ab Start), off (Abstand in m) }. from/to begrenzen die Suche (Meter). */
export function project(r, lat, lon, from = -Infinity, to = Infinity) {
  const { pts, cum } = r, k = Math.cos(lat * RAD);
  let best = null;
  for (let i = 0; i < pts.length - 1; i++) {
    if (cum[i + 1] < from) continue;
    if (cum[i] > to) break;
    const a = pts[i], b = pts[i + 1], dx = (b[1] - a[1]) * k, dy = b[0] - a[0], len = dx * dx + dy * dy;
    const t = len ? Math.min(1, Math.max(0, ((lon - a[1]) * k * dx + (lat - a[0]) * dy) / len)) : 0;
    const off = Math.hypot((lon - a[1]) * k - t * dx, lat - a[0] - t * dy) * 111320;
    if (!best || off < best.off) best = { m: cum[i] + (cum[i + 1] - cum[i]) * t, off, dir: bearing(a, b) };
  }
  return best;
}
/** Restzeit in s ab m Metern */
export function remaining(r, m) {
  let s = 0;
  r.steps.forEach((x, i) => {
    const end = r.steps[i + 1]?.at ?? r.cum[r.cum.length - 1];
    if (end <= m) return;
    s += x.at >= m || end <= x.at ? x.dur : x.dur * (end - m) / (end - x.at);
  });
  return s;
}

// --------------------------------------------------------------- Anzeige und Zielführung
/**
 * ctx: { map, toast, showList(), closePanelId, symbol(), myFix(), startLocate(), heading(), symbolsHidden(), setSymbolsHidden(b), camWarn(), setCamWarn(b), keepScreenOn(b), render(), isOpen(), beforeStart(),
 *   setVoice(b), parkCar(pos), parkedCar(), unparkCar() }
 */
export function createCar(ctx) {
  const { map, toast } = ctx;
  const layer = L.layerGroup().addTo(map);
  // Ergebnisse je Reiseart merken: Umschalten zwischen Auto, Rad und Fuß fragt nicht jedes Mal neu
  // to = Ziel der Strecke; goal = eigentliches Ziel, wenn man vorher parkt (dann ist to der Parkplatz)
  const st = { mode: 'car', by: {}, routes: null, sel: 0, from: null, to: null, goal: null, loading: false, err: '', seq: 0, park: null };
  const KEEP_MS = 10 * 60000, TRAFFIC_MS = 5 * 60000;
  let nav = null;
  const wayText = (s) => [s.way, s.dest && `Richtung ${s.dest}`].filter(Boolean).join(' · ');

  function draw(fit) {
    layer.clearLayers();
    const list = nav ? [nav.route] : st.routes || [], sel = nav ? 0 : st.sel;
    if (!list.length) return;
    const neon = document.documentElement.dataset.style === 'neon', main = neon ? '#2FE6F2' : '#2563eb';
    list.forEach((r, i) => {
      if (i === sel) return;
      L.polyline(r.pts, { color: '#000', weight: 8, opacity: 0.3, interactive: false }).addTo(layer);
      L.polyline(r.pts, { color: neon ? '#8a8f98' : '#94a3b8', weight: 5, opacity: 0.9 }).on('click', (e) => { L.DomEvent.stop(e); select(i); }).addTo(layer);
    });
    const r = list[sel], end = r.pts[r.pts.length - 1];
    L.polyline(r.pts, { color: '#000', weight: 10, opacity: 0.4, interactive: false }).addTo(layer);
    L.polyline(r.pts, { color: main, weight: 6, opacity: 0.95, interactive: false }).addTo(layer);
    for (const e of r.traffic?.list || []) {
      if (e.kind === 'info') continue;
      const seg = r.pts.filter((_, i) => r.cum[i] >= e.from && r.cum[i] <= e.to);
      if (seg.length > 1) L.polyline(seg, { color: e.kind === 'works' ? '#f59e0b' : '#dc2626', weight: 6, opacity: 1, interactive: false, ...(e.kind === 'works' ? { dashArray: '10 8' } : {}) }).addTo(layer);
    }
    const to = nav ? nav.to : st.to;
    const goal = nav ? nav.goal : st.goal;
    if (!nav) ctx.symbol(r.pts[0], 'map-pin', '#16a34a', 30).addTo(layer);
    if (goal) { L.polyline([to, goal].map((p) => [p.lat, p.lon]), { color: main, weight: 3, dashArray: '2 7', opacity: 0.9, interactive: false }).addTo(layer); ctx.symbol([to.lat, to.lon], 'circle-parking', '#2563eb', 28).addTo(layer); }
    const f = goal || to; ctx.symbol(f ? [f.lat, f.lon] : end, 'flag', '#dc2626', 30).addTo(layer);
    if (!nav && !goal && st.mode === 'car') for (const p of st.park?.list || []) ctx.symbol([p.lat, p.lon], 'circle-parking', p.free == null ? '#2563eb' : parkColor(p.free, p.total), 24).addTo(layer);
    if (fit) map.fitBounds(L.latLngBounds(list.flatMap((x) => x.pts)), { paddingTopLeft: [30, 90], paddingBottomRight: [30, Math.round(innerHeight * 0.5)], maxZoom: 16 });
  }
  function select(i) { if (nav || !st.routes?.[i]) return; st.sel = i; st.picked = true; if (st.by[st.mode]) st.by[st.mode].sel = i; draw(true); ctx.render(); }
  /** Andere Reiseart zeigen; true = Ergebnis war noch da */
  function use(mode) {
    mode = modeOf(mode); if (mode === st.mode && (st.loading || st.routes)) return true;
    st.seq++; st.abort?.abort();
    const c = st.by[mode], ok = !!c && Date.now() - c.t < KEEP_MS;
    Object.assign(st, { mode, loading: false, checking: false, picked: false, err: '', routes: ok ? c.list : null, sel: ok ? c.sel : 0, saved: ok ? c.saved || 0 : 0 });
    if (ok) { st.to = c.to; st.goal = c.goal; }
    if (!nav) draw(ok);
    return ok;
  }

  async function search(from, to, me, mode, goal = null) {
    const seq = ++st.seq;
    mode = modeOf(mode); delete st.by[mode];
    if (st.park && distM([st.park.at.lat, st.park.at.lon], [(goal || to).lat, (goal || to).lon]) > 50) { st.park.abort.abort(); st.park = null; }
    Object.assign(st, { mode, from, to, goal, me, loading: true, err: '', routes: null, sel: 0, checking: false, picked: false, saved: 0 });
    if (!nav) draw();
    ctx.render();
    let list = null, err = '';
    st.abort?.abort(); const ac = st.abort = new AbortController();
    try { list = await fetchRoutes(from, to, { mode, signal: ac.signal }); } catch (e) { err = e.message; }
    if (seq !== st.seq) return;
    // Kein Netz oder Server gestört: die zuletzt berechnete Strecke zum selben Ziel nehmen
    if (!list && !/^Kein/.test(err)) { const old = savedRoutes(mode, from, to); if (old) { list = old.list; st.saved = old.t; err = ''; } } else if (list) setTimeout(keepRoutes, 400, mode, from, to, list);
    st.loading = false; st.routes = list; st.err = err;
    if (list) st.by[mode] = { list, sel: 0, t: st.saved ? 0 : Date.now(), to, goal };
    if (!nav) draw(true);
    if (list && mode === 'car' && !st.saved) checkRoutes(seq, list, from, to, goal, ac.signal);
    if (list && mode === 'car') checkZones(seq);
    ctx.render();
  }
  // Strecken stehen schon da; Stau, Sperrungen und Baustellen kommen gleich danach dazu
  async function checkRoutes(seq, list, from, to, goal, signal) {
    st.checking = true;
    let out = null; try { out = await withTraffic(list, from, to, { signal }); } catch { /* dann ohne Verkehrslage */ }
    if (st.seq !== seq) { if (out && st.by.car?.list === list) st.by.car = { list: out, sel: 0, t: Date.now(), to, goal }; return; }
    st.checking = false;
    if (out && !nav) {
      // Hat man schon selbst eine Strecke gewählt, bleibt sie gewählt
      const mine = st.picked ? out.indexOf(list[st.sel]) : 0;
      st.routes = out; st.sel = Math.max(0, mine); st.by.car = { list: out, sel: st.sel, t: Date.now(), to, goal };
      draw(!st.picked); checkZones(seq);
    }
    ctx.render();
  }

  // Umweltzonen und Diesel-Fahrverbote auf den Strecken (Umweltbundesamt, liegt eine Woche auf dem Gerät)
  async function checkZones(seq) {
    let z; try { z = await getZones(); } catch { return; }
    if (seq !== st.seq || !st.routes) return;
    for (const r of st.routes) r.zones ??= zonesOnRoute(z, r.pts);
    ctx.render();
  }
  function zonesHtml(r) {
    return (r.zones || []).map((z) => `<div class="car-step">${ic(z.kind === 'lez' ? 'leaf' : 'ban', `ic${z.kind === 'lez' ? '' : ' late'}`)}<span><b>${esc(z.kind === 'lez' ? `Umweltzone ${z.name}` : `Diesel-Fahrverbot ${z.name}`)}</b><small>${esc(z.kind === 'lez' ? 'Nur mit grüner Plakette' : `${z.part ? `${z.part}: ` : ''}${z.what.replace('Fahrverbot: ', '')}`)}</small></span></div>`).join('');
  }

  // Parken am Ziel: Auswahl in Laufweite, danach fährt die Strecke zum Parkplatz und der Rest geht zu Fuß
  async function loadPark() {
    const at = st.goal || st.to; if (!at) return;
    st.park?.abort.abort();
    const pk = st.park = { at, abort: new AbortController(), loading: true, list: [], err: '' };
    ctx.render();
    const show = (l) => { if (st.park !== pk) return; pk.list = l; if (!nav && ctx.isOpen()) draw(); ctx.render(); };
    try { const l = await findParking(at, { signal: pk.abort.signal, onPart: show }); pk.loading = false; if (!l.length) pk.err = 'Keine öffentlichen Parkplätze in Laufweite eingetragen'; show(l); } catch (e) { pk.loading = false; pk.err = e.message; show([]); }
  }
  const walkTxt = (p) => `${p.min} min zu Fuß (${fmtKm(Math.max(20, p.walkM))})`;
  function parkHtml() {
    if (st.mode !== 'car') return '';
    if (st.goal) return `<div class="car-step car-park-on">${ic('circle-parking', 'ic')}<span><b>Parken: ${esc(st.to.name)}</b><small>danach ${esc(st.to.walk || '')} zum Ziel</small></span><button class="chipbtn sm" data-car-pk="-1">Doch direkt</button></div>`;
    const P = st.park; if (!P) return `<button class="btn car-park" data-car-park>${ic('circle-parking', 'ic sm')} Parken am Ziel</button>`;
    return `<div class="section">${ic('circle-parking', 'ic sm')} Parken am Ziel</div><div class="car-list pk">${P.list.map((p, i) => `<button class="car-step" data-car-pk="${i}">${ic('circle-parking', 'ic')}<span><b>${esc(p.name)}</b><small>${esc([walkTxt(p), p.name === p.kind ? '' : p.kind, p.fee === true ? 'kostet' : p.fee === false ? 'kostenlos' : '', p.stay, p.free == null && p.total ? `${p.total} Plätze` : ''].filter(Boolean).join(' · '))}</small></span><em${p.free == null ? '' : ` style="color:${parkColor(p.free, p.total)}"`}>${p.free == null ? '' : `${p.free} frei`}</em></button>`).join('')}</div>`
      + (P.loading ? '<div class="muted"><span class="spinner"></span>Suche Parkplätze …</div>' : P.err && !P.list.length ? `<div class="muted">${esc(P.err)}</div>` : '<div class="muted small">Freie Plätze nur, wo Städte sie melden. Antippen: Strecke führt zum Parkplatz.</div>');
  }
  function choosePark(i) {
    const goal = st.goal || st.to, p = st.park?.list[i];
    if (i < 0) search(st.from, goal, st.me, 'car');
    else if (p) search(st.from, { lat: p.lat, lon: p.lon, name: p.name, walk: walkTxt(p) }, st.me, 'car', goal);
  }

  function html() {
    if (nav) return navHtml();
    if (st.loading) return '<div class="muted"><span class="spinner"></span>Berechne ' + TRAVEL[st.mode].what + ' …</div>';
    if (st.err) return `<div class="muted rt-err">${esc(st.err)}</div>`;
    if (!st.routes?.length) return '';
    const r = st.routes[st.sel], now = Date.now(), all = (x) => x.dur + (x.traffic?.delay || 0), best = all(st.routes[0]);
    const cmp = (x, i) => (x.traffic?.blocked ? '' : i ? ` · ${all(x) - best < 30 ? 'gleich schnell' : `${fmtDur((all(x) - best) * 1000)} länger`}` : st.routes.length > 1 ? ' · schnellste' : '');
    return (st.saved ? `<div class="muted rt-err">${ic('download', 'ic sm')} Gerade keine Verbindung: gespeicherte Strecke vom ${new Date(st.saved).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}, ohne aktuelle Staus</div>` : '')
      + st.routes.map((x, i) => `<button class="rt-it${i === st.sel ? ' on' : ''}" data-car-sel="${i}" aria-pressed="${i === st.sel}">
        <div class="rt-it-t"><b>${fmtDur(all(x) * 1000)}</b><span>${fmtKm(x.dist)} · an ${fmtT(now + all(x) * 1000)}</span></div>
        <small class="muted">${ic(TRAVEL[st.mode].icon, 'ic sm')} ${x.via ? `über ${esc(x.via)}` : 'Strecke'}${cmp(x, i)}</small>${tagHtml(x)}</button>`).join('')
      + (st.mode === 'car' ? trafficHtml(r) + zonesHtml(r) + parkHtml() : '')
      + `<details class="stops car-steps"><summary>Abbiegehinweise (${r.steps.length - 1})</summary>${stepsHtml(r, 0)}</details>` + srcHtml(r, st.mode);
  }
  // Kurzzeile auf der Karte einer Strecke
  function tagHtml(x) {
    const T = x.traffic; if (!T) return '';
    const p = [], jam = T.list.filter((e) => e.kind === 'jam').reduce((s, e) => s + e.delay, 0);
    if (T.blocked) p.push(`<span class="late">${ic('ban', 'ic sm')} gesperrt</span>`);
    if (jam >= 60) p.push(`<span class="late">${ic('triangle-alert', 'ic sm')} Stau +${fmtDur(jam * 1000)}</span>`);
    if (T.works) p.push(`<span>${ic('construction', 'ic sm')} ${T.works === 1 ? '1 Baustelle' : `${T.works} Baustellen`}</span>`);
    if (x.detour) p.unshift(`<span class="ontime">${ic('route', 'ic sm')} umfährt ${esc(x.detour)}</span>`);
    return p.length ? `<span class="car-tags">${p.join('')}</span>` : '';
  }
  const EV = { closed: ['ban', 'Gesperrt'], ramp: ['ban', 'Auf-/Ausfahrt gesperrt'], jam: ['triangle-alert', 'Stau'], works: ['construction', 'Baustelle'], info: ['triangle-alert', 'Achtung'] };
  const evText = (e) => (e.kind === 'jam' ? (e.slow > 0 ? `Stockend, etwa ${Math.round(e.slow)} km/h` : 'Stau') : EV[e.kind][1]);
  /** Meldungen auf der Strecke ab Meter m */
  function trafficHtml(r, m = 0) {
    const T = r.traffic;
    if (!T) return st.checking ? '<div class="muted car-traffic"><span class="spinner"></span>Prüfe Stau und Baustellen …</div>' : '';
    const L = T.list.filter((e) => e.to > m), hard = L.filter((e) => e.kind !== 'works'), works = L.filter((e) => e.kind === 'works');
    const row = (e) => `<div class="car-step">${ic(EV[e.kind][0], `ic${e.kind === 'works' ? '' : ' late'}`)}<span><b>${esc(`${e.road}: ${evText(e)}`)}</b><small>${esc([e.title, e.why].filter(Boolean).join(' · '))}</small></span><em>${e.delay >= 60 ? `+${fmtDur(e.delay * 1000)}<br>` : ''}${e.from <= m ? 'hier' : `in ${fmtKm(Math.max(20, e.from - m))}`}</em></div>`;
    let h = '';
    if (T.failed) h = '<div class="muted">Verkehrslage gerade nicht abrufbar</div>';
    else if (!L.length) h = r.roads?.size ? `<div class="car-ok">${ic('check', 'ic sm')} Keine Staus, Sperrungen oder Baustellen auf den Autobahnen gemeldet</div>` : '';
    else h = hard.map(row).join('') + (works.length ? `<details class="stops"${works.length < 3 && !hard.length ? ' open' : ''}><summary>${works.length === 1 ? '1 Baustelle' : `${works.length} Baustellen`} auf der Strecke</summary>${works.map(row).join('')}</details>` : '');
    if (T.blocked && L.some((e) => e.kind === 'closed' || e.kind === 'ramp')) h += '<div class="muted">Keine freie Umfahrung gefunden – bitte der Umleitung vor Ort folgen.</div>';
    return h ? `<div class="car-traffic">${h}</div>` : '';
  }
  const stepsHtml = (r, from) => `<div class="car-list">${r.steps.map((s, i) => (i < from ? '' : `<div class="car-step">${ic(s.icon || 'arrow-up', 'ic')}<span><b>${esc(s.text)}</b>${wayText(s) ? `<small>${esc(wayText(s))}</small>` : ''}</span><em>${i < r.steps.length - 1 ? fmtKm(r.steps[i + 1].at - s.at) : ''}</em></div>`)).join('')}</div>`;
  const srcHtml = (r, mode) => `<div class="src">${mode === 'car' ? 'Berücksichtigt Staus, Sperrungen und Baustellen auf Autobahnen (Autobahn GmbH des Bundes). Für andere Straßen gibt es keine freien Verkehrsdaten.' : `${TRAVEL[mode].time} ist ein Durchschnittswert.`} Es gelten immer die Schilder vor Ort. Strecke: ${r.src === 'osrm' ? 'OSRM, betrieben vom FOSSGIS e. V.' : r.src === 'valhalla' ? 'Valhalla, betrieben vom FOSSGIS e. V.' : 'Transitous (Ersatz, Hinweise vereinfacht)'} · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende · <a href="https://www.openstreetmap.org/fixthemap">Fehler in der Karte melden</a></div>`;
  function navHtml() {
    const r = nav.route;
    return `<div class="rt-detail-top"><b>Zielführung läuft</b><button class="btn danger" data-car-stop>${ic('x', 'ic sm')} Stopp</button></div>
      <div class="rt-sum">Noch <b>${fmtKm(Math.max(0, r.cum[r.cum.length - 1] - nav.m))}</b> · an ${fmtT(Date.now() + restOf(r, nav.m) * 1000)}</div>${nav.mode === 'car' ? trafficHtml(r, nav.m) + zonesHtml(r) : ''}${stepsHtml(r, nav.next)}${srcHtml(r, nav.mode)}`;
  }

  const restOf = (r, m) => remaining(r, m) + delayAhead(r, m);   // Restzeit samt Verzögerungen

  /** Klick im Verbindungsfenster; true = erledigt */
  function click(e) {
    const b = e.target.closest('[data-car-sel],[data-car-start],[data-car-stop],[data-car-park],[data-car-pk]'); if (!b) return false;
    if (b.dataset.carSel != null) select(+b.dataset.carSel);
    else if (b.dataset.carPk != null) choosePark(+b.dataset.carPk);
    else if (b.hasAttribute('data-car-park')) loadPark();
    else if (b.hasAttribute('data-car-start')) start();
    else { stop(); ctx.render(); }
    return true;
  }

  // Leiste unten: nächstes Abbiegen, Restweg, Tempo; Knöpfe für Hinweise, Standort, Symbole, Blitzerwarner, Stopp
  function bar() {
    let b = document.getElementById('navBar');
    if (!b) {
      b = document.createElement('div'); b.id = 'navBar'; b.className = 'nav-bar car'; b.setAttribute('role', 'status');
      b.addEventListener('click', (e) => {
        const q = (s) => e.target.closest(s);
        if (q('[data-car-stop]')) { stop(); ctx.render(); }
        else if (q('[data-car-list]')) ctx.showList();
        else if (q('[data-car-me]') && nav) {
          if (nav.follow) { nav.turn = !nav.turn; toast(nav.turn ? 'Karte dreht sich in Fahrtrichtung' : 'Norden ist oben'); if (!nav.turn) map.setBearing?.(0, { animate: true, duration: 0.4 }); }
          nav.follow = true; nav.dir = null; ctx.startLocate(); tick(true);
        } else if (q('[data-car-sym]')) { const h = !ctx.symbolsHidden(); ctx.setSymbolsHidden(h); toast(h ? 'Symbole ausgeblendet' : 'Symbole eingeblendet'); tick(); }
        else if (q('[data-car-voice]')) toggleVoice();
        else if (q('[data-car-walk]') && nav) walkOn();
        else if (q('[data-car-keep]') && nav) { const me = ctx.myFix(); ctx.parkCar(me && !(me.acc > 100) ? me : nav.to); nav.kept = true; tick(); }
        else if (q('[data-car-cam]')) {
          const on = !ctx.camWarn(); ctx.setCamWarn(on);
          toast(on ? 'Blitzerwarner an – in Deutschland nur für Beifahrer erlaubt (§ 23 Abs. 1c StVO)' : 'Blitzerwarner aus');
          tick();
        }
      });
      document.body.appendChild(b);
    }
    return b;
  }

  function toggleVoice() {
    const on = !voiceOn(); ctx.setVoice(on);
    if (!on) hush(); else voicePrepare();
    toast(on ? (voiceAvail() ? 'Sprachansage an' : 'Keine deutsche Sprachausgabe auf dem Gerät gefunden') : 'Sprachansage aus');
    if (on) say('Sprachansage an', true);
    tick();
  }
  /** Geparkt: Auto merken und zu Fuß weiter zum eigentlichen Ziel */
  async function walkOn() {
    const n = nav, me = ctx.myFix(), at = me && !(me.acc > 100) ? { lat: me.lat, lon: me.lon } : { lat: n.to.lat, lon: n.to.lon }, goal = n.goal; if (!goal || n.busy) return;
    n.busy = true;
    if (!n.kept) { ctx.parkCar(at); n.kept = true; }
    try {
      const list = await fetchRoutes(at, goal, { mode: 'foot', alternatives: false }).catch((e) => { const old = savedRoutes('foot', at, goal); if (!old) throw e; return old.list; });
      if (nav !== n) return;
      begin('foot', list[0], goal, null, true);
    } catch { n.busy = false; toast('Fußweg gerade nicht abrufbar – Ziel ist auf der Karte markiert'); }
  }
  function start() {
    const r = st.routes?.[st.sel]; if (!r) return;
    begin(st.mode, r, st.to, st.goal, !!st.me);
    // Man fährt mit dem gemerkten Auto los
    const car = nav.mode === 'car' && ctx.parkedCar(), me = ctx.myFix();
    if (car && me && distM([me.lat, me.lon], [car.lat, car.lon]) < 150) { ctx.unparkCar(); toast('Zielführung gestartet, gemerkter Parkplatz gelöscht'); }
  }
  function begin(mode, r, to, goal, near) {
    ctx.beforeStart();   // laufende Reise mit Bus & Bahn beenden
    stop(true);
    const M = TRAVEL[mode];
    nav = { mode, M, route: r, to: { ...to }, goal: goal ? { ...goal } : null, kept: false, spoke: {}, told: new Set(), m: 0, next: 1, joined: false, offN: 0, lastFix: '', busy: false, tryAt: 0, wait: 15000, fails: 0, offAt: 0, follow: true, turn: false, dir: null, zoomed: false, hist: [], doneAt: 0, html: '', hh: '', timer: 0, farStart: !near, traffAt: r.traffic?.t || 0, traffWait: TRAFFIC_MS };
    ctx.startLocate();
    draw();
    ctx.closePanelId('routeSheet');
    document.body.classList.add('nav-on');
    ctx.keepScreenOn(true);
    map.on('dragstart', unfollow);
    nav.timer = setInterval(tick, 1000);
    saveCarNav(nav); voicePrepare();
    // Im Parkhaus ist oft kein Empfang: den Fußweg von dort zum Ziel schon jetzt holen
    if (goal) fetchRoutes(to, goal, { mode: 'foot', alternatives: false }).then((l) => keepRoutes('foot', to, goal, l)).catch(() => {});
    if (mode === 'car' && !r.zones) getZones().then((z) => { r.zones = zonesOnRoute(z, r.pts); }).catch(() => {});
    toast('Zielführung gestartet');
    say(`${mode === 'foot' ? 'Der Weg' : 'Die Fahrt'} dauert ${spokenDur(restOf(r, 0))}.`, true);
    tick();
  }
  function stop(silent) {
    if (!nav) return;
    clearInterval(nav.timer);
    if (nav.turn) map.setBearing?.(0);
    nav = null; clearNav(); if (!silent) hush();
    map.off('dragstart', unfollow);
    ctx.keepScreenOn(false);
    document.getElementById('navBar')?.remove();
    ctx.setSymbolsHidden(false);
    document.body.classList.remove('nav-on');
    document.documentElement.style.removeProperty('--navh');
    if (ctx.isOpen()) draw(); else layer.clearLayers();
    if (!silent) toast('Zielführung beendet');
  }
  function unfollow() { if (nav?.follow) { nav.follow = false; tick(); } }

  // Karte mitführen: Standort im unteren Drittel des freien Bereichs; nur nachschieben, wenn er sich spürbar entfernt hat
  function followMap(me, dir, kmh, now) {
    if (!nav.follow || document.getElementById('routeSheet')?.classList.contains('open') || document.getElementById('detailSheet')?.classList.contains('open')) return;
    if (!nav.zoomed) { nav.zoomed = true; map.setView([me.lat, me.lon], Math.max(nav.M.zoom, map.getZoom()), { animate: false }); }
    if (nav.turn && dir != null && map.setBearing && (kmh ?? 0) > nav.M.turnKmh && (nav.dir == null || Math.abs(turnOf(nav.dir, dir)) > 8)) { nav.dir = dir; map.setBearing((360 - dir) % 360, { animate: true, duration: 0.5 }); }
    const size = map.getSize(), free = size.y - (document.getElementById('navBar')?.offsetHeight || 150) - 20;
    const want = L.point(size.x / 2, 90 + (free - 90) * (nav.turn ? 0.75 : 0.55)), cur = map.latLngToContainerPoint([me.lat, me.lon]);
    const d = cur.subtract(want);
    if (Math.hypot(d.x, d.y) > 45 && now - (nav.panAt || 0) > 900) {
      nav.panAt = now;
      map.panTo(map.containerPointToLatLng(size.divideBy(2).add(d)), { animate: true, duration: 0.8, easeLinearity: 0.6 });
    }
  }

  // Unterwegs alle paar Minuten: neue Staus oder Sperrungen voraus? Dann umfahren, wenn es sich lohnt
  async function checkAhead(me, dir) {
    const n = nav; if (n.busy || n.checking) return;
    n.checking = true; n.traffAt = Date.now();
    try {
      const r = n.route; if (!r.roads?.size) return;
      applyEvents(r, await loadRoadEvents([...r.roads]), Date.now(), n.m);
      if (nav !== n || n.route !== r) return;
      draw(); if (ctx.isOpen()) ctx.render();
      const ahead = r.traffic.list.filter((e) => e.from > n.m + 300), shut = ahead.some((e) => e.kind === 'closed' || e.kind === 'ramp'), delay = ahead.reduce((s, e) => s + e.delay, 0);
      if (!shut && delay < JAM) { n.traffWait = TRAFFIC_MS; return; }
      const list = await withTraffic(await fetchRoutes(me, n.to, { mode: n.mode, heading: dir }), me, n.to, { heading: dir });
      if (nav !== n || n.busy || n.route !== r) return;
      const b = list[0], old = restOf(r, n.m), gain = old - effective(b);
      if (effective(b) < Infinity && (shut || gain >= Math.max(240, old * 0.05))) {
        const why = ahead.find((e) => e.kind === 'closed' || e.kind === 'ramp') || ahead.reduce((x, e) => (e.delay > x.delay ? e : x));
        setRoute(n, b);
        toast(`${why.kind === 'jam' ? 'Stau' : 'Sperrung'} auf ${why.road} wird umfahren${!shut || gain > 60 ? ` – ${fmtDur(gain * 1000)} schneller` : ''}`);
        say(`${why.kind === 'jam' ? 'Stau' : 'Sperrung'} auf ${why.road}. Neue Strecke.`);
        navigator.vibrate?.(200);
      } else n.traffWait = Math.min(15 * 60000, n.traffWait * 2);   // nichts Besseres: seltener nachfragen
    } catch { /* nächster Versuch beim nächsten Mal */ } finally { n.checking = false; }
  }
  function setRoute(n, r) {
    Object.assign(n, { route: r, m: 0, next: 1, joined: false, offN: 0, offAt: 0, fails: 0, wait: 15000, farStart: false, traffAt: r.traffic?.t || 0, traffWait: TRAFFIC_MS, spoke: {} });
    saveCarNav(n); keepRoutes(n.mode, { lat: r.pts[0][0], lon: r.pts[0][1] }, n.to, [r]);
    if (n.mode === 'car') getZones().then((z) => { r.zones ??= zonesOnRoute(z, r.pts); }).catch(() => {});
    draw(); if (ctx.isOpen()) ctx.render();
  }

  async function reroute(me, dir) {
    const n = nav; if (n.busy) return;
    n.busy = true; n.tryAt = Date.now();
    try {
      let list = await fetchRoutes(me, n.to, { mode: n.mode, heading: dir, alternatives: n.mode === 'car' });
      // Auto: nicht wieder in den Stau führen – die Meldungen sind meist noch gespeichert; höchstens 8 s darauf warten
      if (n.mode === 'car') { let t = 0; list = await Promise.race([withTraffic(list, me, n.to, { heading: dir }).catch(() => list), new Promise((ok) => { t = setTimeout(ok, 8000, list); })]); clearTimeout(t); }
      if (nav !== n) return;
      setRoute(n, list[0]);
      toast('Neue Strecke'); say('Neue Strecke.', true);
    } catch (e) { if (nav === n) { n.fails++; n.offline = !!e?.offline; n.wait = Math.min(60000, n.wait * 2); } }   // Server schonen: Abstand verdoppeln
    finally { n.busy = false; if (nav === n) tick(); }
  }

  function tick() {
    if (!nav || document.hidden) return;
    const n = nav, now = Date.now(), me = ctx.myFix(), exact = me && !(me.acc > 120);
    // Tempo: vom Gerät, sonst aus den Positionen der letzten ~8 s
    const h = n.hist;
    if (me) { const l = h[h.length - 1]; if (!l || l.lat !== me.lat || l.lon !== me.lon || now - l.t > 3000) h.push({ lat: me.lat, lon: me.lon, t: now }); while (h.length > 2 && now - h[0].t > 8000) h.shift(); } else h.length = 0;
    let v = me && Number.isFinite(me.speed) && me.speed >= 0 ? me.speed : null;
    if (v == null && h.length >= 2) { const a = h[0], b = h[h.length - 1]; if (b.t - a.t >= 2000) v = distM([a.lat, a.lon], [b.lat, b.lon]) / ((b.t - a.t) / 1000); }
    const kmh = v == null ? null : v * 3.6;
    let dir = ctx.heading();   // Fahrtrichtung vom GPS, sonst aus den letzten Positionen
    if (dir == null && h.length >= 2) { const a = h[0], b = h[h.length - 1]; if (distM([a.lat, a.lon], [b.lat, b.lon]) > 12) dir = bearing([a.lat, a.lon], [b.lat, b.lon]); }
    let note = '', away = 0;
    if (exact && !n.doneAt) {
      const key = `${me.lat},${me.lon}`, fresh = key !== n.lastFix; n.lastFix = key;
      const tol = n.M.off + Math.min(40, me.acc || 0);
      let p = project(n.route, me.lat, me.lon, n.m - 150, n.m + 1500);
      if (!p || p.off > tol) { const q = project(n.route, me.lat, me.lon); if (q && (!p || q.off < Math.min(p.off, tol))) p = q; }
      if (p && p.off <= tol) { n.m = p.m; n.joined = true; n.offN = 0; n.offAt = 0; n.farStart = false; n.fails = 0; }
      else if (fresh) { n.offN++; n.offAt = n.offAt || now; }
      // Falsch abgebogen (mehrere Messungen neben der Strecke) oder die Strecke beginnt gar nicht hier → neu berechnen
      away = p ? p.off : Infinity; const lost = n.joined ? n.offN >= 3 && now - n.offAt >= n.M.offMs : away > (n.farStart ? 100 : n.M.far);
      if (lost && !n.busy && now - n.tryAt > n.wait) reroute(me, n.mode !== 'foot' && v > 3 ? dir : null);
      if (lost || n.busy || n.offN >= 3) note = n.busy && !n.fails ? 'Neue Strecke wird berechnet …' : n.fails ? `${n.offline ? 'Kein Netz' : 'Neue Strecke gerade nicht möglich'}${away < Infinity ? ` – zurück zur Strecke: ${fmtKm(Math.max(20, away))}` : ''}` : 'Neben der Strecke …';
    }
    if (n.mode === 'car' && exact && !n.doneAt && n.joined && !n.offN && now - n.traffAt > n.traffWait) checkAhead(me, v > 3 ? dir : null);
    const r = n.route, total = r.cum[r.cum.length - 1], left = Math.max(0, total - n.m), dest = [n.to.lat, n.to.lon];
    if (exact && !n.doneAt && ((n.joined && left < n.M.arrive - 5) || distM([me.lat, me.lon], dest) < n.M.arrive)) {
      n.doneAt = now; ctx.keepScreenOn(false); clearNav();
      say(n.goal ? `Parkplatz erreicht. Danach geht es zu Fuß weiter zum Ziel.` : 'Ziel erreicht.', true);
    }
    if (n.doneAt && now - n.doneAt > (n.goal ? 15 : 5) * 60000) { stop(true); ctx.render(); toast('Zielführung beendet (am Ziel)'); return; }
    let i = r.steps.findIndex((s, k) => k && s.at > n.m + 8);
    if (i < 0) i = r.steps.length - 1;
    n.next = i;
    const s = r.steps[i], after = r.steps[i + 1], d = Math.max(0, s.at - n.m);
    if (exact && n.joined && !n.offN && !n.doneAt && voiceOn()) {
      const t = stepSpeech(n.spoke, n.mode, { s, i, d, after: after && { s: after, last: i + 1 === r.steps.length - 1 }, last: i === r.steps.length - 1, v });
      if (t) say(t, t.startsWith('Jetzt'));
    }
    const toWalk = distM(r.pts[r.pts.length - 1], dest);
    let head;
    if (n.doneAt) head = `<div class="car-next"><span class="car-ico">${ic('flag')}</span><span><b>${n.goal ? 'Am Parkplatz' : 'Am Ziel'}</b><small>${esc(n.to.name || '')}${toWalk > 60 ? ` · noch ${fmtKm(toWalk)} zu Fuß` : ''}</small></span></div>`
      + (n.mode !== 'car' ? '' : `<div class="btn-row nav-end">${n.goal ? `<button class="btn primary" data-car-walk>${ic('footprints', 'ic sm')} Zu Fuß zum Ziel</button>` : ''}${n.kept ? `<span class="ontime">${ic('check', 'ic sm')} Auto gemerkt</span>` : `<button class="btn" data-car-keep>${ic('car', 'ic sm')} Auto hier merken</button>`}</div>`);
    else {
      const w = wayText(s) || (i === r.steps.length - 1 ? n.to.name || '' : '');
      head = `<div class="car-next"><span class="car-ico">${ic(s.icon || 'arrow-up')}</span><span><b>${fmtKm(d)}</b><strong>${esc(s.text)}</strong>${w ? `<small>${esc(w)}</small>` : ''}</span></div>`;
      if (after && i < r.steps.length - 1 && after.at - s.at < 350) head += `<div class="nav-sub">danach ${ic(after.icon || 'arrow-up', 'ic sm')} ${esc(after.text)} (${fmtKm(Math.max(20, after.at - s.at))})</div>`;
    }
    // Nächste Meldung voraus (Stau/Sperrung ab 15 km, Baustelle ab 2 km)
    const ev = n.doneAt ? null : (r.traffic?.list || []).find((e) => e.to > n.m && e.from - n.m < (e.kind === 'works' ? 2000 : 15000));
    if (ev) head += `<div class="nav-sub">${ic(EV[ev.kind][0], `ic sm${ev.kind === 'works' ? '' : ' late'}`)} <span>${esc(evText(ev))} ${ev.from <= n.m ? `noch ${fmtKm(Math.max(20, ev.to - n.m))}` : `in ${fmtKm(Math.max(20, ev.from - n.m))}`}${ev.delay >= 60 ? ` · +${fmtDur(ev.delay * 1000)}` : ''}</span></div>`;
    const evKey = ev && ev.kind !== 'works' && `${ev.road}|${ev.kind}|${Math.round(ev.from / 1000)}`;   // Baustellen nicht ansagen, davon gibt es zu viele
    if (evKey && ev.from > n.m && ev.from - n.m < 5000 && !n.told.has(evKey)) { n.told.add(evKey); say(`Achtung, ${ev.kind === 'jam' ? 'Stau' : EV[ev.kind][1].replace('Auf-/Ausfahrt', 'Ausfahrt')} in ${spokenDist(ev.from - n.m)}.`); }
    if (!me) note = 'Suche Standort …';
    const cam = ctx.camWarn(), hid = ctx.symbolsHidden();
    const html2 = `${head}${note ? `<div class="nav-sub"><span class="late">${note}</span></div>` : ''}
      <div class="nav-stats"><div><small>Ankunft</small><b>${n.doneAt ? '–' : fmtT(now + restOf(r, n.m) * 1000)}</b></div>
        <div><small>noch</small><b>${n.doneAt ? '–' : `${fmtDur(restOf(r, n.m) * 1000)}`}</b><small>${n.doneAt ? '' : fmtKm(left)}</small></div>
        <div><small>Tempo</small><b>${kmh == null ? '…' : `${Math.round(kmh)} km/h`}</b></div></div>
      <div class="nav-btns"><button class="btn" data-car-list aria-label="Alle Abbiegehinweise">${ic('list', 'ic sm')}</button><button class="btn${n.follow ? ' act' : ''}" data-car-me aria-label="${n.follow ? 'Karte in Fahrtrichtung drehen' : 'Zu meinem Standort'}">${ic(n.turn ? 'compass' : 'navigation', 'ic sm')}</button><button class="btn${hid ? ' on' : ''}" data-car-sym aria-label="${hid ? 'Symbole einblenden' : 'Symbole ausblenden'}" aria-pressed="${hid}">${ic('layers', 'ic sm')}</button><button class="btn${voiceOn() ? ' act' : ''}" data-car-voice aria-label="Sprachansage ${voiceOn() ? 'ausschalten' : 'einschalten'}" aria-pressed="${voiceOn()}">${ic(voiceOn() ? 'volume-2' : 'volume-x', 'ic sm')}</button>${n.mode !== 'car' ? '' : `<button class="btn cam${cam ? ' act' : ''}" data-car-cam aria-label="Blitzerwarner ${cam ? 'ausschalten' : 'einschalten'}" aria-pressed="${cam}">${ic('camera', 'ic sm')}<small>${cam ? 'an' : 'aus'}</small></button>`}<button class="btn danger" data-car-stop>Stopp</button></div>`;
    if (html2 !== n.html) {
      n.html = html2; const b = bar(); b.innerHTML = html2;
      const hh = b.offsetHeight + 'px';
      if (hh !== n.hh) { n.hh = hh; document.documentElement.style.setProperty('--navh', hh); }
    }
    if (me) followMap(me, dir, kmh, now);
  }

  return {
    search, use, html, click, stop,
    /** Reiseart der laufenden Zielführung */
    mode: () => nav?.mode || st.mode,
    running: () => !!nav,
    ready: () => !nav && !st.loading && !!st.routes?.length,
    has: () => !!nav || st.loading || !!st.routes,
    /** Fenster offen/zu: Strecke zeigen bzw. wegnehmen (laufende Zielführung bleibt) */
    shown() { if (!nav && st.routes) draw(); },
    hidden() { if (!nav) layer.clearLayers(); },
    /** Unterbrochene Zielführung fortsetzen (nach Neustart der App) */
    resume(o) { begin(modeOf(o.mode), o.route, o.to, o.goal, true); },
    online: () => { if (nav) { nav.tryAt = 0; nav.wait = 15000; } },
    clear() { st.seq++; st.abort?.abort(); st.park?.abort.abort(); Object.assign(st, { by: {}, goal: null, park: null, routes: null, sel: 0, loading: false, checking: false, err: '' }); if (!nav) layer.clearLayers(); },
    refresh: () => { if (nav) tick(); },
    north() { if (nav?.turn) { nav.turn = false; tick(); } },
  };
}
