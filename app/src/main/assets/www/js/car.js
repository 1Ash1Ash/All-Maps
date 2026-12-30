// Mit dem Auto, dem Fahrrad oder zu Fuß: Strecke berechnen (bis zu drei Varianten), Abbiegehinweise und Zielführung
// mit eigenem Standort.
// Strecken: OSRM-Server des FOSSGIS e. V. (routing.openstreetmap.de); fällt er aus, rechnet Transitous – dort ohne
// fertige Abbiegehinweise, sie werden dann aus dem Streckenverlauf bestimmt. Beide kennen keine aktuelle Verkehrslage:
// Staus, Sperrungen und Baustellen auf Autobahnen kommen aus traffic.js; Umfahrungen rechnet Valhalla (auch FOSSGIS e. V.).
import { RouteLine, createTrail } from './trail.js';
import { httpJson, nativeHas, nativeSync } from './net.js';
import { decodePolyline } from './sources.js';
import { ic } from './icons.js';
import { applyEvents, avoidPoints, delayAhead, loadRoadEvents, roadsIn, spotNear } from './traffic.js';
import { getZones, zonesOnRoute, parkColor } from './opendata.js';
import { findParking } from './parking.js';
import { createAlong, pointAt } from './along.js';
import { inRing, laneAhead, laneSign, lanesHtml, laneText, osrmLanes, ringHtml, ringLeft, ringOf, straightLanes, valhallaLanes } from './lanes.js';
import { settings } from './settings.js';
import { say, SOUND, soundMode, soundOn, spokenDist, spokenDur, stepSpeech, stepTexts, stepTone, voiceBgOn, voiceFix, voiceLang, voicePrepare, voiceRoute, voiceTrouble, vt, isNow, langAdj, hush } from './voice.js';
import { enSpot, enWx } from './english.js';
import { etaText, shareText } from './share.js';
import { encodePts, keepRoutes, savedRoutes, saveCarNav, clearNav } from './navstore.js';
import { fitPad } from './land.js';
import { ferryInfo, ferryNote, ferryRow, nearFerries, priceOf, priceShort, runs, sameFerry } from './ferry.js';
import { boarding, depEn, depNav, depShort, depTxt, ferryExtra, gap, leadOf, loadTimes, noTimes, oldTimes, timesHtml } from './ferrytimes.js';
import { limitAlarm, limitAt, limitSign, loadLimits } from './limit.js';
import { breakClick, breakHtml, driveTime, moveOffer, offerBreak } from './pause.js';
import { climbTxt, loadProfile, profileHtml, watchProfile } from './profile.js';
import { loadWx, wxAhead, wxHtml } from './roadwx.js';
import { costHtml, ride, rideIcon, rideKey, rideTrouble } from './ride.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const secs = (v) => { const n = Number(v); return n > 0 && n < 1e7 ? n : 0; };   // Fahrzeit eines Stücks
const str = (v, n = 120) => (typeof v === 'string' ? v.slice(0, n) : '');
const T_FMT = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const fmtT = (t) => (Math.abs(t) < 8e15 ? T_FMT.format(new Date(t)) : '–');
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

const OFF_BOAT = { icon: 'arrow-up', text: 'Fähre verlassen' };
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
export const MAX_STOPS = 5;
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

// Eine Strecke besteht aus Teilstrecken von Halt zu Halt (ohne Zwischenstopp: genau eine). Teilstrecke: { pts, steps, dist, dur, via, roads }
function fromOsrm(r, stops) {
  const legs = Array.isArray(r?.legs) ? r.legs : [];
  if (legs.length !== stops.length + 1) return null;
  return join(legs.map((l) => osrmLeg(l, legs.length > 1 ? l : r)), stops, 'osrm');
}
const stepIcon = (s, cls = 'ic') => (s.ring && ringHtml(s.ring, cls)) || ic(s.icon || 'arrow-up', cls);
const num = (x) => (Number.isFinite(x) ? x : null);
/** Richtung jedes Stücks einer Linie: [{ m: Mitte in Metern, h: Grad }] */
const segs = (g, c) => g.slice(1).map((q, i) => ({ m: (c[i] + c[i + 1]) / 2, h: bearing(g[i], q), d: c[i + 1] - c[i] })).filter((x) => x.d > 0.5);
/** Ausfahrten im Kreis vor der eigenen: Abzweigungen, in die man fahren dürfte, aber nicht fährt */
function exitsBefore(list, g, c) {
  const out = [];
  (Array.isArray(list) ? list.slice(1, 60) : []).forEach((x) => {
    const [lo, la] = Array.isArray(x?.location) ? x.location : [], k = Array.isArray(x?.entry) && Array.isArray(x.bearings) ? x.entry.findIndex((e, j) => e === true && j !== x.out && j !== x.in) : -1;
    if (k < 0 || !okPt([la, lo])) return;
    let i = 0; g.forEach((q, j) => { if (distM(q, [la, lo]) < distM(g[i], [la, lo])) i = j; });
    out.push({ m: c[i], h: num(x.bearings[k]) });
  });
  return out;
}
/** Punkt der Linie an dieser Kreuzung. Kreuzungen folgen in Fahrtrichtung aufeinander: ab der vorigen suchen, beim ersten Treffer (gut 1 m) aufhören */
function vertexAt(g, la, lo, from) {
  const kx = Math.cos(la * RAD); let i = from, best = Infinity;
  for (let j = from; j < g.length; j++) { const x = (g[j][1] - lo) * kx, y = g[j][0] - la, d = x * x + y * y; if (d < best) { best = d; i = j; } else if (best < 1.5e-10) break; }
  return i;
}
function osrmLeg(leg, r) {
  if (!leg || !Array.isArray(leg.steps) || !(r.distance >= 0 && r.distance < 5e7) || !(r.duration >= 0 && r.duration < 1e7)) return null;
  const pts = [], steps = [], lanes = [], turns = [], roads = new Set(), ferries = []; let boat = null;
  let at = 0, ring = null, push = false, inn = null;   // inn: Angaben zum Kreisverkehr, bis man wieder hinausfährt
  for (const s of leg.steps.slice(0, 5000)) {
    if (!s || typeof s !== 'object') return null;   // ein Stück fehlt: lieber keine Route als eine falsche
    const m = s.maneuver || {}, g = decodePolyline(str(s.geometry, 2e6), 5).filter(okPt);
    if (pts.length) { for (const q of g) { const l = pts[pts.length - 1]; if (q[0] !== l[0] || q[1] !== l[1]) { at += distM(l, q); pts.push(q); } } } else { pts.push(...g); at = cumOf(pts).pop() || 0; }
    const gc = g.length > 1 ? cumOf(g) : [0], start = at - gc[gc.length - 1];
    const wet = s.mode === 'ferry' && m.type !== 'arrive', off = !wet && boat, type = wet ? 'ferry' : str(m.type, 30);
    const exit = Number.isInteger(m.exit) && m.exit > 0 && m.exit < 20 ? m.exit : 0;
    const t = wet ? (boat ? null : { icon: 'ship', text: 'Auf die Fähre' }) : maneuverDe(type, str(m.modifier, 20), { exits: s.exits, exit }) || (off ? OFF_BOAT : null);
    if (wet) { if (!boat) ferries.push(boat = { at: Math.max(0, start), to: at, dur: 0, name: str(s.name, 90).trim() }); boat.to = at; boat.dur += secs(s.duration); } else boat = null;
    let seen = 0;
    (Array.isArray(s.intersections) ? s.intersections.slice(0, 2000) : []).forEach((x, k) => {
      const on = k || !t, l = x?.lanes ? osrmLanes(x.lanes, on ? 'straight' : str(m.modifier, 20), !!on) : null, [lo, la] = Array.isArray(x?.location) ? x.location : []; if (!l || (k && !okPt([la, lo]))) return;
      if (k) seen = vertexAt(g, la, lo, seen);
      lanes.push({ at: Math.max(0, start) + gc[seen], man: on ? 0 : 1, l });
    });
    if (t && !/^(depart|arrive|roundabout|rotary)/.test(type)) turns.push([Math.max(0, start), str(m.modifier, 20)]);
    const way = wayOf(s), dest = destOf(s), dur = secs(s.duration); for (const x of roadsIn(s.ref)) roads.add(x);
    // Kreisverkehr: Straße und Richtung stehen erst beim Hinausfahren
    if (/^exit r/.test(type) && ring) { ring.way = way || ring.way; ring.dest = dest || ring.dest; ring.dur += dur; const x = inn && ringOf(inn.n, { ...inn, after: num(m.bearing_after) }); if (x) ring.ring = x; ring = null; continue; }
    const st = { at: Math.max(0, start), dur, icon: t?.icon || '', text: t?.text || '', way, dest, ...(wet ? { wet: 1 } : {}) };
    // Fahrrad: Stück, auf dem man schieben muss
    const walk = s.mode === 'pushing bike'; if (walk && !push && type !== 'arrive') { st.icon = 'footprints'; st.text = `${st.text ? st.text + ', ' : ''}absteigen und schieben`; st.text = st.text[0].toUpperCase() + st.text.slice(1); } push = walk;
    pushStep(steps, st);
    ring = type === 'roundabout' || type === 'rotary' ? st : null;
    if (ring) { ring.way = ''; inn = { n: exit, hs: segs(g, gc), len: gc[gc.length - 1], before: num(m.bearing_before), left: s.driving_side === 'left', out: exitsBefore(s.intersections, g, gc) }; }
    else if (type === 'roundabout turn' && t) { const x = ringOf(exit || 1, { before: num(m.bearing_before), after: num(m.bearing_after), left: s.driving_side === 'left' }); if (x) st.ring = { ...x, n: exit }; }
  }
  // Ohne Abbiegen: passende Spuren mit Blick auf das nächste Abbiegen aussuchen
  const out = []; let k = 0;
  for (const x of lanes) {
    if (x.man) { out.push(x); continue; }
    while (k < turns.length && turns[k][0] <= x.at + 2) k++;
    const [ta, dir] = turns[k] || [Infinity, ''], l = straightLanes(x.l, dir, ta - x.at); if (!l) continue;
    out.push({ ...x, l, ...(l.some((y) => y[0] && /left|right|uturn/.test(y[2]) && !/^slight/.test(y[2])) && !l.some((y) => y[0] && y[2] === 'straight') ? { to: 1 } : {}) });
  }
  return { pts, steps, lanes: out, dist: r.distance, dur: r.duration, via: str(leg.summary), roads, ferries };
}

// Transitous (MOTIS) liefert nur Wegstücke mit Straßennamen: Abbiegen am Knick zwischen den Stücken erkennen
function motisLeg(it, mode) {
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
  return { pts, steps, dist: Number(leg.distance) || total, dur, via, roads: new Set(parts.flatMap((p) => roadsIn(p.way))) };
}
/**
 * Teilstrecken aneinanderhängen. stops: Zwischenstopps in dieser Reihenfolge; die Strecke bekommt sie als
 * stops: [{ at (m), lat, lon, name }]. Ankunft am Stopp und Weiterfahrt dort sind zusammen ein Schritt (stop: 1).
 */
function join(parts, stops, src) {
  if (parts.some((p) => !p?.pts.length || !p.steps.length)) return null;
  const pts = [], steps = [], lanes = [], roads = new Set(), idx = [], ferries = []; let m = 0, dist = 0, dur = 0;
  parts.forEach((p, k) => {
    if (k) m += distM(pts[pts.length - 1], p.pts[0]);
    for (const q of p.pts) { const l = pts[pts.length - 1]; if (!l || q[0] !== l[0] || q[1] !== l[1]) pts.push(q); }
    let own = p.steps.map((s) => ({ ...s, at: m + s.at }));
    if (k) { const go = own[0]; own = own.slice(1); Object.assign(steps[steps.length - 1], { dur: go.dur, icon: 'map-pin', text: 'Zwischenstopp', way: stops[k - 1].name || '', dest: '', stop: 1 }); }
    steps.push(...own); for (const x of p.lanes || []) lanes.push({ ...x, at: m + x.at }); for (const x of p.ferries || []) ferries.push({ ...x, at: m + x.at, to: m + x.to }); m += cumOf(p.pts).pop(); idx.push(pts.length - 1);
    dist += p.dist; dur += p.dur; for (const x of p.roads) roads.add(x);
  });
  if (pts.length < 2 || steps.length < 2) return null;
  const cum = cumOf(pts), via = [...new Set(parts.flatMap((p) => p.via.split(', ')))].filter(Boolean).slice(0, 3).join(', ');
  const r = { pts, cum, dist, dur, via, src, steps, roads, ...(ferries.length ? { ferries } : {}) };
  if (lanes.length) { r.lanes = lanes; for (const x of lanes) if (x.man) { const t = laneText(x.l), s = t && steps.find((y) => !y.stop && Math.abs(y.at - x.at) < 2); if (s) s.lane = t; } }
  if (stops.length) r.stops = stops.map((s, k) => ({ at: cum[idx[k]], lat: +s.lat, lon: +s.lon, name: s.name || 'Zwischenstopp' }));
  return r;
}

// Valhalla: Manövernummer → Art und Richtung wie bei OSRM
const VH = { 1: ['depart'], 2: ['depart'], 3: ['depart'], 4: ['arrive'], 5: ['arrive', 'right'], 6: ['arrive', 'left'], 9: ['turn', 'slight right'], 10: ['turn', 'right'], 11: ['turn', 'sharp right'],
  12: ['turn', 'uturn'], 13: ['turn', 'uturn'], 14: ['turn', 'sharp left'], 15: ['turn', 'left'], 16: ['turn', 'slight left'], 17: ['on ramp', 'straight'], 18: ['on ramp', 'right'], 19: ['on ramp', 'left'],
  20: ['off ramp', 'right'], 21: ['off ramp', 'left'], 22: ['fork', 'straight'], 23: ['fork', 'right'], 24: ['fork', 'left'], 25: ['merge'], 26: ['roundabout'], 27: ['exit roundabout'], 28: ['ferry'], 29: ['off ferry'], 37: ['merge', 'right'], 38: ['merge', 'left'] };
function fromValhalla(trip, stops) {
  const legs = Array.isArray(trip?.legs) ? trip.legs : [];
  if (legs.length !== stops.length + 1) return null;
  const r = join(legs.map((l) => valhallaLeg(l, legs.length > 1 ? l.summary : trip.summary)), stops, 'valhalla'); if (r) { if (trip.summary?.has_highway === true) r.hw = 1; if (trip.summary?.has_toll === true) r.toll = 1; }
  return r;
}
function valhallaLeg(leg, S) {
  if (!leg || !Array.isArray(leg.maneuvers) || !(S?.length >= 0 && S.length < 5e4) || !(S?.time >= 0 && S.time < 1e7)) return null;
  const pts = decodePolyline(str(leg.shape, 4e6), 6).filter(okPt); if (!pts.length) return null;
  const cum = cumOf(pts), steps = [], lanes = [], roads = new Set(), len = new Map(), ferries = []; let ring = null, inn = null, boat = null;
  const texts = (a) => (Array.isArray(a) ? a : []).map((x) => str(x?.text ?? x, 80).trim()).filter(Boolean);
  for (const m of leg.maneuvers.slice(0, 5000)) {
    if (!m || typeof m !== 'object') return null;
    const [type, mod = ''] = m?.ferry === true ? ['ferry'] : VH[m?.type] || ['new name'], names = texts(m?.street_names), sign = m?.sign || {}, wet = type === 'ferry';
    const A = names.find((x) => /^A ?\d/.test(x)), nm = names.find((x) => !/^[A-Z]{1,2} ?\d/.test(x)), way = A || (nm && names.find((x) => /^B ?\d/.test(x)) ? `${nm} (${names.find((x) => /^B ?\d/.test(x))})` : nm || names[0] || '');
    names.forEach((x) => roadsIn(x).forEach((q) => roads.add(q))); if (way) len.set(way, (len.get(way) || 0) + (+m.length || 0));
    const exit = Number.isInteger(m.roundabout_exit_count) && m.roundabout_exit_count > 0 && m.roundabout_exit_count < 20 ? m.roundabout_exit_count : 0;
    const t = wet ? (boat ? null : { icon: 'ship', text: 'Auf die Fähre' }) : type === 'off ferry' ? OFF_BOAT : maneuverDe(type, mod, { exits: texts(sign.exit_number_elements).join(', '), exit }) || (boat ? OFF_BOAT : null);
    const dest = texts(sign.exit_toward_elements).slice(0, 2).join(', '), dur = secs(m.time), spot = (i) => cum[Math.min(cum.length - 1, Math.max(0, i | 0))];
    if (wet) { if (!boat) ferries.push(boat = { at: spot(m.begin_shape_index), to: 0, dur: 0, name: names[0] || '' }); boat.to = spot(m.end_shape_index); boat.dur += dur; } else boat = null;
    if (type === 'exit roundabout' && ring) { ring.way = way || ring.way; ring.dest = dest || ring.dest; ring.dur += dur;
      const g = pts.slice(inn.i, (m.begin_shape_index | 0) + 1), gc = g.length > 1 ? cumOf(g) : [0], x = ringOf(inn.n, { hs: segs(g, gc), len: gc[gc.length - 1], before: inn.before, after: num(m.bearing_after), left: inn.left }); if (x) ring.ring = x;
      ring = null; continue; }
    const ln = m.lanes ? valhallaLanes(m.lanes) : null, at = spot(m.begin_shape_index); if (ln) lanes.push({ at, man: t ? 1 : 0, l: ln });
    const st = { at, dur, icon: t?.icon || '', text: t?.text || '', way, dest, ...(wet ? { wet: 1 } : {}) };
    pushStep(steps, st); ring = type === 'roundabout' ? st : null; if (ring) { ring.way = ''; inn = { n: exit, i: Math.max(0, m.begin_shape_index | 0), before: num(m.bearing_before), left: m.driving_side === 'left' }; }
  }
  return { pts, steps, lanes, dist: S.length * 1000, dur: S.time, via: [...len].sort((x, y) => y[1] - x[1]).slice(0, 2).map((x) => x[0]).join(', '), roads, ferries };
}

let osrmPause = 0;   // Server nicht erreichbar: ein paar Minuten gleich den Ersatz nehmen
let osrmNext = 0;    // Nutzungsregel des FOSSGIS: höchstens eine Anfrage pro Sekunde
async function osrmSlot() {
  const now = Date.now(), at = Math.max(now, osrmNext); osrmNext = at + 1100;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}
/** Für Beiwerk (Tempolimit): nur in einer Lücke, damit eine Neuberechnung nie darauf warten muss. still() falsch = nicht mehr nötig, Ergebnis false */
async function spareSlot(still) {
  for (let w; (w = osrmNext + 1200 - Date.now()) > 0;) { await new Promise((r) => setTimeout(r, w)); if (!still()) return false; }
  osrmNext = Date.now() + 1100; return true;
}
/** Fahrzeit an Land (ohne Überfahrten) */
const land = (r) => r.dur - (r.ferries || []).reduce((s, f) => s + f.dur, 0);
/** Zeiten an Land strecken: gleicht die etwas andere Rechnung von Valhalla an OSRM an. ref: OSRM-Strecke, base: dieselbe Fahrt mit Valhalla */
const factor = (ref, base) => (ref && base && !ref.ferries === !base.ferries ? Math.min(1.25, Math.max(0.75, land(ref) / Math.max(60, land(base)))) : 1);
function stretch(r, k) { const f = r.dur - land(r); r.dur = land(r) * k + f; r.steps.forEach((s) => { if (!s.wet) s.dur *= k; }); return r; }
/** Besondere Strecke: über eine bestimmte Fähre (over: { lat, lon }) oder ganz ohne Fähren (ferries: false) */
async function special(a, b, list, o) {
  const d = await valhalla(a, b, [], o); if (!d) return null;
  if (list.length) try { stretch(d, factor(list[0], await valhalla(a, b, [], { ...o, over: null, ferries: true, ...(list[0].own ? {} : { own: null }) }))); } catch (e) { oops(e); if (e?.aborted) throw e; }
  return d;
}
/** Strecken nach den eigenen Wünschen (Fahrzeug, ohne Autobahn/Maut), die schnellste zuerst */
async function wished(a, b, list, o) {
  const got = await valhalla(a, b, [], { ...o, all: o.alternatives && !o.via.length }); if (!got) return null;
  const L = Array.isArray(got) ? got : [got]; L.forEach((d) => { d.own = rideKey(); });
  if (list.length) try { const k = factor(list[0], await valhalla(a, b, [], { ...o, ferries: true, own: null })); L.forEach((d) => { stretch(d, k); shareLanes(d, list); }); } catch (e) { oops(e); if (e?.aborted) throw e; }
  return L.sort((x, y) => x.dur - y.dur);
}
/** Alle Strecken führen über eine Fähre: eine ohne dazu (null = es gibt keine) */
export async function withoutFerry(list, a, b, o) { const d = await special(a, b, list, { via: [], heading: null, ...o, ferries: false }); return d && !d.ferries ? Object.assign(d, { dry: 1 }) : null; }
/**
 * Strecken von a nach b ({ lat, lon }); mode: car | bike | foot; via: Zwischenstopps; heading: aktuelle Fahrtrichtung (Neuberechnung unterwegs);
 * over: diese Fähre nehmen (Punkt auf der Überfahrt). Die Einstellung „Ohne Fähren“ gilt immer, außer eine Fähre ist gewählt.
 */
export async function fetchRoutes(a, b, { mode = 'car', via = [], heading = null, alternatives = true, signal = null, over = null } = {}) {
  const f = (v) => (+v).toFixed(6), M = TRAVEL[mode = modeOf(mode)];
  const osrm = async (dir) => { await osrmSlot(); return httpJson(`https://routing.openstreetmap.de/${M.path}/${[a, ...via, b].map((p) => `${f(p.lon)},${f(p.lat)}`).join(';')}?overview=false&geometries=polyline&steps=true&alternatives=${alternatives && !via.length ? 2 : 'false'}${dir == null ? '' : `&bearings=${Math.round(dir) % 360},60${';'.repeat(via.length + 1)}`}`, { timeoutMs: 15000, signal }); };
  let list = [], none = false, err = null, offline = false;
  if (Date.now() >= osrmPause) try {
    let d = null;
    // Mit Fahrtrichtung zuerst (nicht wenden müssen); passt keine Straße dazu (HTTP 400), ohne
    if (heading != null) { try { d = await osrm(heading); } catch (e) { oops(e); if (e?.status !== 400) throw e; } }
    if (d?.code !== 'Ok') d = await osrm(null);
    list = (Array.isArray(d?.routes) ? d.routes : []).slice(0, 3).map((r) => fromOsrm(r, via)).filter(Boolean);
    none = !list.length;
    // Beim Fahrrad steht die angenehmste Strecke vorn; sonst und sobald ein Schiff dabei ist, die schnellste
    if (mode !== 'bike' || list.some((r) => r.ferries)) list.sort((x, y) => x.dur - y.dur);
  } catch (e) { oops(e);
    if (e?.aborted) throw e;
    err = e;
    if (e?.status && e.status !== 400) osrmPause = Date.now() + 3 * 60000;
  }
  // Motorrad, Wohnmobil, Autobahn oder Maut meiden: rechnet nur Valhalla; OSRM dient dann als Zeitvergleich und Ersatz
  if (mode === 'car' && ride()) {
    let own = null; try { own = await wished(a, b, list, { mode, via, heading, signal, alternatives }); } catch (e) { oops(e); if (e?.aborted) throw e; }
    if (own?.length && !over) { if (settings.get().ferries === false) own.forEach((r) => { if (r.ferries) r.must = 1; }); return own; }
    if (own?.length) list = own; else list.forEach((r) => { r.plain = 1; });
  }
  if (over) {
    let d = null, bad = null; try { d = await special(a, b, list, { mode, via, heading, signal, over }); } catch (e) { oops(e); if (e?.aborted) throw e; bad = e; }
    if (d?.ferries) { d.over = 1; return alternatives ? [d, ...list.filter((r) => !r.ferries?.some((f) => nearFerry(r, f, over))).slice(0, 2)].sort((x, y) => x.dur - y.dur) : [d]; }
    if (list.length) { list[0].noOver = bad ? 2 : 1; return list; }
  } else if (list.some((r) => r.ferries) && settings.get().ferries === false) {
    const dry = list.filter((r) => !r.ferries); if (dry.length) return dry;
    let d = null; try { d = await special(a, b, list, { mode, via, heading, signal, ferries: false }); } catch (e) { oops(e); if (e?.aborted) throw e; }
    if (d && !d.ferries) return [d];
    list.forEach((r) => { r.must = d ? 1 : 2; });   // 1 = ohne Fähre kommt man nicht hin, 2 = gerade nicht zu klären
  }
  if (list.length) return list;
  try {
    // Kennt keine Zwischenstopps auf eigener Strecke: jedes Stück einzeln, nacheinander
    const at = [a, ...via, b], parts = [];
    for (let k = 1; k < at.length; k++) {
      if (via.length && distM([+at[k - 1].lat, +at[k - 1].lon], [+at[k].lat, +at[k].lon]) < 30) { parts.push([{ pts: [[+at[k].lat, +at[k].lon]], steps: [{ at: 0, dur: 0, icon: 'navigation', text: 'Losfahren', way: '', dest: '' }, { at: 0, dur: 0, icon: 'flag', text: 'Ziel erreicht', way: '', dest: '' }], dist: 0, dur: 0, via: '', roads: new Set() }]); continue; }
      const q = new URLSearchParams({ fromPlace: `${f(at[k - 1].lat)},${f(at[k - 1].lon)}`, toPlace: `${f(at[k].lat)},${f(at[k].lon)}`, directModes: M.motis, transitModes: '', maxDirectTime: '43200', numItineraries: '1' });
      const d = await httpJson(`https://api.transitous.org/api/v1/plan?${q}`, { timeoutMs: 30000, signal });
      const p = (Array.isArray(d?.direct) ? d.direct : []).slice(0, 3).map((x) => motisLeg(x, mode)).filter(Boolean);
      if (!p.length) break; parts.push(p);
    }
    list = parts.length < at.length - 1 ? [] : (via.length ? [parts.map((p) => p[0])] : parts[0].map((p) => [p])).map((p) => join(p, via, 'motis')).filter(Boolean);
    // Der Ersatz antwortet, OSRM gar nicht: am Netz liegt es nicht (im Funkloch dagegen keine Pause)
    if (err && !err.status) osrmPause = Date.now() + 3 * 60000;
    if (list.length) return list;
    none = true;
  } catch (e) { oops(e); if (e?.aborted) throw e; offline = !e?.status && !err?.status; err = err || e; }
  throw Object.assign(new Error(none ? `${mode === 'foot' ? 'Keinen' : 'Keine'} ${M.what} gefunden${via.length ? ' – vielleicht ist ein Zwischenstopp nicht erreichbar' : ''}` : `${M.what} nicht möglich: ${err?.message || 'Dienst nicht erreichbar'}`), { offline });
}

// --------------------------------------------------------------- Stau, Sperrungen, Baustellen
const JAM = 300;   // ab 5 min Zeitverlust lohnt die Suche nach einer Umfahrung
/** Fahrzeit samt Verzögerungen; gesperrt = unendlich */
export const effective = (r) => (r.traffic?.blocked ? Infinity : r.dur + (r.traffic?.delay || 0));
const COSTING = { car: 'auto', bike: 'bicycle', foot: 'pedestrian' };
/** Liegt der Punkt p auf dieser Überfahrt der Strecke? */
const nearFerry = (r, f, p) => (project(r, p.lat, p.lon, f.at, f.to)?.off ?? Infinity) < 400;
async function valhalla(a, b, avoid, { via, heading, signal, mode = 'car', over = null, ferries = settings.get().ferries !== false, own = mode === 'car' ? ride() : null, all = false }) {
  await osrmSlot();
  const pt = (p) => ({ lat: +(+p.lat).toFixed(6), lon: +(+p.lon).toFixed(6) }), at = via.map(pt), cost = own?.cost || COSTING[mode], opt = { ...own?.o, ...(ferries || over ? {} : { use_ferry: 0 }) };
  if (over) {   // dort einreihen, wo der Umweg am kleinsten ist; „through“ = nur hindurch, kein Halt
    const P = [a, ...via, b].map((p) => [+p.lat, +p.lon]), o = [+over.lat, +over.lon], add = P.slice(1).map((p, i) => distM(P[i], o) + distM(o, p) - distM(P[i], p)); at.splice(add.indexOf(Math.min(...add)), 0, { ...pt(over), type: 'through' });
  }
  const q = { locations: [{ ...pt(a), ...(heading == null ? {} : { heading: Math.round(heading) % 360, heading_tolerance: 60 }) }, ...at, pt(b)], costing: cost, ...(Object.keys(opt).length ? { costing_options: { [cost]: opt } } : {}), ...(all ? { alternates: 2 } : {}), turn_lanes: true, directions_options: { units: 'km', language: 'de-DE', directions_type: 'maneuvers' },
    ...(avoid.length ? { exclude_locations: avoid.slice(0, 45).map(([lat, lon]) => pt({ lat, lon })) } : {}) };
  const d = await httpJson('https://valhalla1.openstreetmap.de/route', { method: 'POST', body: JSON.stringify(q), headers: { 'Content-Type': 'application/json' }, timeoutMs: 20000, signal });
  return all ? [d, ...(Array.isArray(d?.alternates) ? d.alternates : [])].map((x) => fromValhalla(x?.trip, via)).filter(Boolean) : fromValhalla(d?.trip, via);
}
/** Valhalla nennt Spuren nur beim Abbiegen: Angaben fürs Geradeausfahren von der OSRM-Strecke übernehmen, wo beide gleich verlaufen */
export function shareLanes(d, list) {
  const L = d.lanes = d.lanes || [];
  for (const r of list) for (const x of r.lanes || []) {
    if (x.man || x.to) continue;
    const q = [-40, 0, 40].map((o) => { const p = pointAt(r, x.at + o); return spotNear(d, p.lat, p.lon); }), m = q[1]?.m;
    if (q.some((p) => !p || p.off > 8) || Math.abs(m - q[0].m - 40) > 8 || Math.abs(q[2].m - m - 40) > 8) continue;
    if (L.some((y) => Math.abs(y.at - m) < 20) || d.steps.some((s) => Math.abs(s.at - m) < 20)) continue;
    L.push({ at: m, man: 0, l: x.l });
  }
  L.sort((a, b) => a.at - b.at);
}
let vhPause = 0;
/**
 * Verkehrslage zu den Strecken holen; ist die beste gesperrt oder steckt sie im Stau, eine Umfahrung suchen.
 * Ergebnis: höchstens drei Strecken, die schnellste (mit Verzögerungen) zuerst, gesperrte am Ende.
 */
export async function withTraffic(list, a, b, { via = [], heading = null, signal = null, over = null } = {}) {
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
      const base = await valhalla(a, b, [], { via, heading, signal, over }), mine = list.filter((r) => !over || r.over), ref = mine.reduce((x, r) => (!x || r.dur < x.dur ? r : x), null), k = factor(ref, base);
      for (let round = 0; round < 3; round++) {
        const d = await valhalla(a, b, avoid, { via, heading, signal, over }); if (!d) break;
        stretch(d, k); if (over) d.over = 1; d.detour = why ? `${why.kind === 'jam' ? 'Stau' : why.kind === 'works' ? 'Baustelle' : 'Sperrung'} auf ${why.road}` : 'Hindernis';
        shareLanes(d, list);
        for (const r of list) for (const x of r.roads || []) d.roads.add(x);   // Valhalla nennt manche Autobahn nur als Europastraße
        await load([d]); applyEvents(d, res, now);
        if (!out.some((r) => Math.abs(r.dist - d.dist) < d.dist * 0.01 && Math.abs(r.dur - d.dur) < d.dur * 0.05 && !r.traffic.blocked === !d.traffic.blocked)) out.push(d);
        if (!d.traffic.blocked && d.traffic.delay < JAM) break;
        const n = avoid.length; add(d); if (avoid.length === n) break;   // auch die Umfahrung hat ein Hindernis
      }
    } catch (e) { oops(e); if (e?.aborted) throw e; if (e?.status !== 400) vhPause = Date.now() + 3 * 60000; }   // 400 = keine Umfahrung möglich
    out = sort(out);
  }
  // Umfahrungen, die nichts bringen, nicht zeigen
  const top = effective(out[0]);
  const keep = out.filter((r, i) => !i || !r.detour || r.over || (effective(r) < Infinity && effective(r) < top * 1.3 + 600));
  // Höchstens drei – die gewählte Fähre und die Strecke ohne Fähre bleiben aber dabei
  return keep.filter((r, i) => i < 3 || r === keep.find((x) => x.over) || r.dry);
}

/** Position auf der Strecke: { m (Meter ab Start), off (Abstand in m) }. from/to begrenzen die Suche (Meter). */
/** Meter bis zu einem Punkt entlang der Strecke ab Stelle m, dazu die Straße dort; d unendlich = liegt nicht an der Strecke */
export function aheadOn(r, m, lat, lon) {
  const q = project(r, lat, lon, m - 60, m + 4000); if (!q || q.off > 30) return { d: Infinity, way: '' };
  let way = ''; for (const s of r.steps) { if (s.at > q.m + 5) break; if (s.way && !s.stop) way = s.way; } return { d: q.m - m, way };
}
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
 *   cycleSound(), voiceHelp(), parkCar(pos, parkhaus), carSpot(ort), parkedCar(), openParked(), unparkCar(), addVia(ort, nummer) }
 */
export function createCar(ctx) {
  const { map, toast } = ctx;
  const layer = L.layerGroup().addTo(map), trail = createTrail(map, layer);
  // Ergebnisse je Reiseart merken: Umschalten zwischen Auto, Rad und Fuß fragt nicht jedes Mal neu
  // to = Ziel der Strecke; goal = eigentliches Ziel, wenn man vorher parkt (dann ist to der Parkplatz)
  // via = Zwischenstopps [{ lat, lon, name }]
  // over = eingeplante Fähre { lat, lon, name, modes }, fer = offene Auswahl dazu
  const st = { mode: 'car', by: {}, routes: null, sel: 0, from: null, to: null, goal: null, via: [], loading: false, err: '', seq: 0, park: null, over: null, fer: null };
  const overFor = (mode) => (st.over?.modes.includes(mode) ? st.over : null), overKey = (o) => (o ? `${o.lat.toFixed(4)},${o.lon.toFixed(4)}` : '');
  const KEEP_MS = 10 * 60000, TRAFFIC_MS = 5 * 60000;
  let nav = null;
  // Tanken und Laden an der Strecke: beim Planen und während der Fahrt
  const along = createAlong({ map, toast, fmtKm, fmtDur, project, slot: osrmSlot, symbol: ctx.symbol, render: () => { if (ctx.isOpen()) ctx.render(); },
    route: () => (nav ? (nav.mode === 'car' && !nav.doneAt ? nav.route : null) : (st.mode === 'car' && st.routes?.[st.sel]) || null), pos: () => (nav ? nav.m : 0),
    eta: (m) => (nav ? etaAt(nav.route, nav.m, m) : etaAt(st.routes[st.sel], 0, m)),
    take(p, m) { if (nav) addStop(p, m); else ctx.addVia(p, (st.routes[st.sel].stops || []).filter((x) => x.at < m).length); } });
  const wayText = (s) => [s.way, s.dest && `Richtung ${s.dest}`].filter(Boolean).join(' · ');

  // Kommt ein Ergebnis erst, wenn das Fenster schon wieder zu ist, bleibt die Karte, wie sie ist. Ins Bild rückt die Strecke dann beim nächsten Öffnen
  let unseen = false;
  function draw(fit, open = ctx.isOpen()) {
    layer.clearLayers();
    if (!nav && !open) { if (fit) unseen = true; return; }
    const list = nav ? [nav.route] : st.routes || [], sel = nav ? 0 : st.sel; along.changed(!nav);
    if (!list.length) return;
    if (!nav && unseen) { unseen = false; fit = true; }
    const neon = document.documentElement.dataset.style === 'neon', main = neon ? '#2FE6F2' : '#2563eb';
    list.forEach((r, i) => {
      if (i === sel) return;
      const all = r.cum[r.cum.length - 1]; new RouteLine(r, 0, all, { color: '#000', weight: 8, opacity: 0.3, interactive: false }).addTo(layer);
      new RouteLine(r, 0, all, { color: neon ? '#8a8f98' : '#94a3b8', weight: 5, opacity: 0.9 }).on('click', (e) => { L.DomEvent.stop(e); select(i); }).addTo(layer);
    });
    const r = list[sel], end = r.pts[r.pts.length - 1], all = r.cum[r.cum.length - 1];
    trail.start(r, !nav ? 0 : trail.on(r) ? trail.at() : nav.m);   // laufende Zielführung: nur, was noch vor einem liegt
    trail.add(0, all, { color: '#000', weight: 10, opacity: 0.4 });
    trail.add(0, all, { color: main, weight: 6, opacity: 0.95 });
    for (const e of r.traffic?.list || []) {
      if (e.kind === 'info') continue;
      if (e.to > e.from) trail.add(Math.max(0, e.from), Math.min(all, e.to), { color: e.kind === 'works' ? '#f59e0b' : '#dc2626', weight: 6, opacity: 1, ...(e.kind === 'works' ? { dashArray: '10 8' } : {}) });
    }
    for (const f of r.ferries || []) {
      trail.add(f.at, f.to, { color: '#0b8aa3', weight: 6, opacity: 1, dashArray: '2 10', lineCap: 'round' });
      if (f.to > (nav ? nav.m : 0)) { const p = pointAt(r, f.at); ctx.symbol([p.lat, p.lon], 'ship', '#0b8aa3', 26).addTo(layer); }
    }
    if (!nav && st.fer && !st.over) for (const x of st.fer.list) ctx.symbol(x.mid, 'ship', '#0b8aa3', 24).addTo(layer);
    const to = nav ? nav.to : st.to;
    const goal = nav ? nav.goal : st.goal;
    if (!nav) ctx.symbol(r.pts[0], 'map-pin', '#16a34a', 30).addTo(layer);
    if (goal) { L.polyline([to, goal].map((p) => [p.lat, p.lon]), { color: main, weight: 3, dashArray: '2 7', opacity: 0.9, interactive: false }).addTo(layer); ctx.symbol([to.lat, to.lon], 'circle-parking', '#2563eb', 28).addTo(layer); }
    (r.stops || []).slice(nav ? nav.passed : 0).forEach((x) => ctx.symbol([x.lat, x.lon], 'map-pin', '#d97706', 28).addTo(layer));
    const f = goal || to; ctx.symbol(f ? [f.lat, f.lon] : end, 'flag', '#dc2626', 30).addTo(layer);
    if (!nav && !goal && st.mode === 'car') for (const p of st.park?.list || []) ctx.symbol([p.lat, p.lon], 'circle-parking', p.free == null ? '#2563eb' : parkColor(p.free, p.total), 24).addTo(layer);
    if (fit) map.fitBounds(L.latLngBounds(list.flatMap((x) => x.pts)), fitPad());
  }
  function select(i) { if (nav || !st.routes?.[i]) return; st.sel = i; st.picked = true; if (st.by[st.mode]) st.by[st.mode].sel = i; draw(true); ctx.render(); }
  /** Andere Reiseart zeigen; true = Ergebnis war noch da */
  function use(mode) {
    mode = modeOf(mode); if (mode === st.mode && (st.loading || st.routes)) return true;
    st.seq++; st.abort?.abort();
    const c = st.by[mode], ok = !!c && Date.now() - c.t < KEEP_MS && c.over === overKey(overFor(mode)) && c.ride === (mode === 'car' ? rideKey() : ''); closeFerries();
    Object.assign(st, { mode, loading: false, checking: false, picked: false, err: '', routes: ok ? c.list : null, sel: ok ? c.sel : 0, saved: ok ? c.saved || 0 : 0 });
    if (ok) { st.to = c.to; st.goal = c.goal; }
    if (!nav) draw(ok);
    return ok;
  }

  async function search(from, to, me, mode, goal = null, via = st.via) {
    const seq = ++st.seq;
    mode = modeOf(mode); delete st.by[mode]; closeFerries(); const over = overFor(mode), ok = overKey(over);
    if (st.park && distM([st.park.at.lat, st.park.at.lon], [(goal || to).lat, (goal || to).lon]) > 50) { st.park.abort.abort(); st.park = null; }
    Object.assign(st, { mode, from, to, goal, via, me, loading: true, err: '', routes: null, sel: 0, checking: false, picked: false, saved: 0 });
    if (!nav) draw();
    ctx.render();
    let list = null, err = '';
    st.abort?.abort(); const ac = st.abort = new AbortController();
    try { list = await fetchRoutes(from, to, { mode, via, over, signal: ac.signal }); } catch (e) { oops(e); err = e.message; }
    if (seq !== st.seq) return;
    // Kein Netz oder Server gestört: die zuletzt berechnete Strecke zum selben Ziel nehmen
    if (!list && !/^Kein/.test(err)) { const old = savedRoutes(mode, from, to, via); if (old) { list = old.list; st.saved = old.t; err = ''; if (mode === 'car' && ride()) list.forEach((r) => { if (r.own !== rideKey()) r.plain = 1; }); } } else if (list) setTimeout(keepRoutes, 400, mode, from, to, list, via);
    st.loading = false; st.routes = list; st.err = err;
    if (list && over) {
      const i = list.findIndex((r) => r.over);
      if (i >= 0) { st.sel = i; st.picked = true; } else if (!st.saved) { toast(list[0].noOver === 2 ? 'Die Strecke über diese Fähre ist gerade nicht abrufbar' : `Mit ${mode === 'car' ? 'dem Auto' : mode === 'bike' ? 'dem Fahrrad' : 'einem Fußweg'} führt keine Strecke über diese Fähre`); st.over = null; }
    }
    if (list) st.by[mode] = { list, sel: st.sel, t: st.saved ? 0 : Date.now(), to, goal, over: st.over ? ok : '', ride: mode === 'car' ? rideKey() : '' };
    if (!nav) draw(true);
    ctx.render();
    if (list) more(seq, list, { from, to, goal, via, mode, over: st.over && over, signal: ac.signal });
  }
  // Strecken stehen schon da: Angaben zu Fähren, eine Strecke ohne Fähre zum Vergleich, dann Verkehrslage und Umweltzonen
  async function more(seq, list, o) {
    if (o.mode === 'car') checkZones(seq);
    ferryFacts(seq, list);
    if (st.saved) return;
    ferryTimes(list);
    if (!o.over && settings.get().ferries !== false && list.every((r) => r.ferries)) {
      st.checking = true; ctx.render();
      const d = await withoutFerry(list, o.from, o.to, o).catch(($e) => (oops($e), null)); if (seq !== st.seq) return;
      st.checking = false;
      if (d && !nav) {
        const cur = list[st.sel]; list = [...list.slice(0, 2), ...(list.indexOf(cur) > 1 ? [cur] : []), d].sort((x, y) => x.dur - y.dur);
        st.routes = list; st.sel = st.picked ? list.indexOf(cur) : 0; st.by[o.mode] = { ...st.by[o.mode], list, sel: st.sel }; draw(!st.picked); settle(); if (o.mode === 'car') checkZones(seq);
      }
      ctx.render();
    }
    if (o.mode === 'car') checkRoutes(seq, st.routes || list, o);
  }
  // Strecken stehen schon da; Stau, Sperrungen und Baustellen kommen gleich danach dazu
  async function checkRoutes(seq, list, { from, to, goal, via, over, signal }) {
    st.checking = true; ctx.render();
    let out = null; try { out = await withTraffic(list, from, to, { via, signal, over }); } catch ($e) { oops($e); /* dann ohne Verkehrslage */ }
    if (st.seq !== seq) { if (out && st.by.car?.list === list) st.by.car = { ...st.by.car, list: out, sel: Math.max(0, over ? out.findIndex((r) => r.over) : 0), t: Date.now() }; return; }
    st.checking = false;
    if (out && !nav) {
      // Hat man schon selbst eine Strecke gewählt, bleibt sie gewählt
      const mine = st.picked ? out.indexOf(list[st.sel]) : 0;
      st.routes = out; st.sel = Math.max(0, mine); st.by.car = { ...st.by.car, list: out, sel: st.sel, t: Date.now(), to, goal };
      draw(!st.picked); settle(); checkZones(seq); ferryFacts(seq, out); ferryTimes(out);
    }
    ctx.render();
  }

  // Umweltzonen und Diesel-Fahrverbote auf den Strecken (Umweltbundesamt, liegt eine Woche auf dem Gerät)
  async function checkZones(seq) {
    let z; try { z = await getZones(); } catch ($e) { oops($e); return; }
    if (seq !== st.seq || !st.routes) return;
    for (const r of st.routes) r.zones ??= zonesOnRoute(z, r.pts);
    ctx.render();
  }
  function zonesHtml(r) {
    return (r.zones || []).map((z) => `<div class="car-step">${ic(z.kind === 'lez' ? 'leaf' : 'ban', `ic${z.kind === 'lez' ? '' : ' late'}`)}<span><b>${esc(z.kind === 'lez' ? `Umweltzone ${z.name}` : `Diesel-Fahrverbot ${z.name}`)}</b><small>${esc(z.kind === 'lez' ? 'Nur mit grüner Plakette' : `${z.part ? `${z.part}: ` : ''}${z.what.replace('Fahrverbot: ', '')}`)}</small></span></div>`).join('');
  }

  watchProfile(map);
  /** Wetter und (Rad, zu Fuß) Höhenprofil der gewählten Strecke; geladen wird je Strecke nur einmal */
  function extraHtml(r, mode, m = null) {
    const redraw = () => { if (ctx.isOpen()) ctx.render(); }, eta = (x) => etaAt(r, m || 0, x), ready = !st.checking && !st.saved && navigator.onLine !== false;
    if (ready) { if (mode !== 'car') loadProfile(r, { slot: osrmSlot, done: redraw }); loadWx(r, m || 0, eta, redraw); }
    return wxHtml(r, m || 0) + (mode === 'car' ? '' : profileHtml(r, m, mode));
  }
  /** Hinweis, wenn ein Streckenwunsch nicht geht, und die Kosten der Fahrt */
  const rideHtml = (r) => { const t = rideTrouble(r); return (t ? `<div class="rt-warn">${ic('triangle-alert', 'ic sm')} <span>${esc(t)}</span></div>` : '') + costHtml(r, () => { if (ctx.isOpen()) ctx.render(); }); };
  /** Fährt eine der Fähren auf dieser Strecke nicht mehr, wenn man dort ankommt? Text oder '' */
  function shut(r, m = 0) {
    for (const f of r.ferries || []) if (f.at > m && (f.i || f.times)) { const at = etaAt(r, m, f.at), t = gap(f, at, leadOf(f, m, modeNow())) ?? (f.i ? runs(f.i, at).late : ''); if (t) return t; }
    return '';
  }
  // Vorgeschlagen wird die schnellste Strecke, die wirklich geht: Wartezeit an der Fähre zählt mit, fährt sie dann nicht, rückt die Strecke nach hinten
  function settle() {
    if (nav || st.picked || !st.routes?.some((r) => r.ferries)) return;
    const cur = st.routes[st.sel], rank = (r) => (r.traffic?.blocked || shut(r) ? 1e7 : 0) + spanOf(r, 0), l = [...st.routes].sort((a, b) => rank(a) - rank(b));
    if (l[0] === cur || rank(l[0]) >= 1e7 || rank(cur) - rank(l[0]) < 60) return;
    st.routes = l; st.sel = 0; if (st.by[st.mode]) Object.assign(st.by[st.mode], { list: l, sel: 0 }); draw(true);
  }
  // Name, Zeiten und Preis der Fähren auf den Strecken nachladen (nur, was noch fehlt)
  const asked = new WeakSet();
  async function ferryFacts(seq, list) {
    const F = list.flatMap((r) => (r.ferries || []).filter((f) => f.i === undefined && !asked.has(f)).map((f) => ({ f, p: pointAt(r, (f.at + f.to) / 2) }))); if (!F.length) return;
    for (const { f } of F) asked.add(f);
    let got = null; try { got = await ferryInfo(F.map(({ f, p }) => ({ lat: p.lat, lon: p.lon, name: f.name })), null); } catch ($e) { oops($e); /* Kartendienst gestört: Name und Dauer stehen trotzdem da */ }
    F.forEach(({ f, p }, k) => { f.lat = p.lat; f.lon = p.lon; f.i = got?.[k] || null; });
    if (seq === st.seq) settle();
    if (seq === st.seq || (nav && ctx.isOpen())) ctx.render();
  }
  // Abfahrten zu den Fähren nachladen, der Reihe nach: Die Wartezeit an der ersten verschiebt die Ankunft an der nächsten
  const sailing = new WeakSet();
  async function ferryTimes(list, m = 0) {
    const mode = modeNow(), L = list.flatMap((r) => (r.ferries || []).filter((f) => f.at > m && oldTimes(f) && !sailing.has(f)).map((f) => [r, f])).slice(0, 5); if (!L.length || navigator.onLine === false) return;
    const show = () => { if (nav ? nav.route === list[0] : st.routes?.some((r) => list.includes(r))) { settle(); if (ctx.isOpen()) ctx.render(); } };
    for (const [, f] of L) sailing.add(f);
    for (const [r, f] of L) {
      const p = pointAt(r, f.at), q = pointAt(r, f.to);
      try { await loadTimes(f, [p.lat, p.lon], [q.lat, q.lon], etaAt(r, m, f.at), mode); } catch ($e) { oops($e); noTimes(f); } finally { sailing.delete(f); }
      show();
    }
  }
  /** Fähren auf der Strecke ab Meter m, mit Preis und Fahrzeiten */
  function ferriesHtml(r, mode, m = 0) {
    const L = (r.ferries || []).filter((f) => f.to > m);
    const row = (f) => { const p = f.lat == null ? pointAt(r, (f.at + f.to) / 2) : f, at = etaAt(r, m, Math.max(m, f.at)), ahead = f.at > m, lead = leadOf(f, m, mode), x = ahead && boarding(f, at, lead); return ferryRow({ name: f.name, i: f.i, wait: f.i === undefined, lat: p.lat, lon: p.lon, mode, min: f.dur / 60, at, sail: x?.x ? x.cross / 60 : 0, gap: ahead ? gap(f, at, lead) : '', times: ahead ? timesHtml(f, r.ferries.indexOf(f), at, lead, mode, sailing.has(f)) : '', right: f.at <= m ? 'hier' : `in ${fmtKm(Math.max(20, f.at - m))}` }); };
    return (L.length ? `<div class="car-ferries">${L.map(row).join('')}${ferryNote}</div>` : '')
      + (r.must && settings.get().ferries === false ? `<div class="muted">${r.must === 1 ? 'Ohne Fähre ist dieses Ziel nicht erreichbar.' : 'Eine Strecke ohne Fähre ist gerade nicht abrufbar.'}</div>` : '');
  }
  // Fähre einplanen: Fähren in der Nähe der Strecke zur Auswahl; die Strecke führt dann über die gewählte
  function closeFerries() { st.fer?.abort.abort(); st.fer = null; }
  async function loadFerries() {
    const r = st.routes?.[st.sel]; if (!r || !st.from || !st.to) return;
    closeFerries(); const fe = st.fer = { abort: new AbortController(), loading: true, list: [], err: '' }; ctx.render();
    try {
      const l = await nearFerries(st.from, st.to, r.pts, st.mode, fe.abort.signal); if (st.fer !== fe) return;
      fe.list = l; if (!l.length) fe.err = `Keine ${st.mode === 'car' ? 'Autofähre' : 'Fähre'} in der Nähe dieser Strecke eingetragen`;
    } catch (e) { oops(e); if (st.fer !== fe) return; fe.err = `Fähren gerade nicht abrufbar: ${e.message}`; }
    fe.loading = false; if (!nav && ctx.isOpen()) draw(); ctx.render();
  }
  function ferryPickHtml() {
    const o = overFor(st.mode), F = st.fer;
    if (o) return `<div class="car-step car-park-on">${ic('ship', 'ic')}<span><b>Über: ${esc(o.name || 'Fähre')}</b><small>eingeplante Fähre</small></span><button class="chipbtn sm" data-car-fe="-1">Doch nicht</button></div>`;
    if (!F) return `<button class="btn car-park" data-car-ferry>${ic('ship', 'ic sm')} Fähre einplanen</button>`;
    const cur = st.routes?.[st.sel], on = (x) => (cur?.ferries || []).some((f) => (f.i ? sameFerry(f.i, x) : nearFerry(cur, f, { lat: x.mid[0], lon: x.mid[1] })));
    return `<div class="section">${ic('ship', 'ic sm')} Fähre einplanen</div><div class="car-list pk">${F.list.map((x, i) => { const p = priceOf(x, x.mid[0], x.mid[1], st.mode); return `<button class="car-step" data-car-fe="${i}">${ic('ship', 'ic')}<span><b>${esc(x.name || 'Fähre')}</b><small>${esc([x.dur ? `Überfahrt etwa ${fmtDur(x.dur * 60000)}` : fmtKm(Math.max(20, x.len)), x.every ? `alle ${fmtDur(x.every * 60000)}` : '', x.op].filter(Boolean).join(' · '))}</small>${p.from === 'osm' || p.from === 'local' ? `<small>${esc(p.txt)}</small>` : ''}</span><em>${on(x) ? 'schon dabei' : esc(priceShort(p) || (p.from === 'pay' ? 'kostet' : ''))}</em></button>`; }).join('')}</div>`
      + (F.loading ? '<div class="muted"><span class="spinner"></span>Suche Fähren …</div>' : F.err ? `<div class="muted">${esc(F.err)}</div>` : '<div class="muted small">Antippen: Die Strecke führt über diese Fähre. Preise ohne Gewähr.</div>');
  }
  function chooseFerry(i) {
    const x = st.fer?.list[i];
    if (i < 0) st.over = null; else if (x) st.over = { lat: x.mid[0], lon: x.mid[1], name: x.name, modes: x.modes }; else return;
    search(st.from, st.to, st.me, st.mode, st.goal);
  }

  // Parken am Ziel: Auswahl in Laufweite, danach fährt die Strecke zum Parkplatz und der Rest geht zu Fuß
  async function loadPark() {
    const at = st.goal || st.to; if (!at) return;
    st.park?.abort.abort();
    const pk = st.park = { at, abort: new AbortController(), loading: true, list: [], err: '' };
    ctx.render();
    const show = (l) => { if (st.park !== pk) return; pk.list = l; if (!nav && ctx.isOpen()) draw(); ctx.render(); };
    try { const l = await findParking(at, { signal: pk.abort.signal, onPart: show }); pk.loading = false; if (!l.length) pk.err = 'Keine öffentlichen Parkplätze in Laufweite eingetragen'; show(l); } catch (e) { oops(e); pk.loading = false; pk.err = e.message; show([]); }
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
    else if (p) search(st.from, { lat: p.lat, lon: p.lon, name: p.name, walk: walkTxt(p), walkMin: p.min }, st.me, 'car', goal);
  }

  // Zwischenstopps mit Ankunftszeit; unterwegs lassen sie sich auslassen
  function stopsHtml(r, m = 0, passed = 0) {
    const L = (r.stops || []).slice(passed); if (!L.length) return '';
    return `<div class="car-stops">${L.map((x, k) => `<div class="car-step">${ic('map-pin', 'ic')}<span><b>${esc(x.name)}</b><small>${passed + k + 1}. Zwischenstopp · an\u00a0${fmtT(etaAt(r, m, x.at))}</small></span><em>${fmtKm(Math.max(20, x.at - m))}</em>${nav ? `<button class="chipbtn sm" data-car-skip="${passed + k}">Auslassen</button>` : ''}</div>`).join('')}</div>`;
  }

  function html() {
    if (nav) return navHtml();
    if (st.loading) return '<div class="muted"><span class="spinner"></span>Berechne ' + TRAVEL[st.mode].what + ' …</div>';
    if (st.err) return `<div class="muted rt-err">${esc(st.err)}</div>`;
    if (!st.routes?.length) return '';
    const r = st.routes[st.sel], now = Date.now(), all = (x) => x.dur + (x.traffic?.delay || 0) + ferryExtra(x, 0, Infinity, st.mode, driveOf(x), now), best = Math.min(...st.routes.filter((x) => !x.traffic?.blocked && !shut(x)).map(all));
    const cmp = (x, i) => (x.traffic?.blocked ? '' : shut(x) ? ' · <span class="late">Fähre fährt dann nicht</span>' : st.routes.length < 2 ? '' : all(x) - best < 30 ? (all(x) > best || st.routes.findIndex((y) => all(y) === best) < i ? ' · gleich schnell' : ' · schnellste') : ` · ${fmtDur((all(x) - best) * 1000)} länger`);
    return (st.saved ? `<div class="muted rt-err">${ic('download', 'ic sm')} Gerade keine Verbindung: gespeicherte Strecke vom ${new Date(st.saved).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}, ohne aktuelle Staus</div>` : '')
      + st.routes.map((x, i) => `<button class="rt-it${i === st.sel ? ' on' : ''}" data-car-sel="${i}" aria-pressed="${i === st.sel}">
        <div class="rt-it-t"><b>${fmtDur(all(x) * 1000)}</b><span>${fmtKm(x.dist)} · an ${fmtT(now + all(x) * 1000)}</span></div>
        <small class="muted">${ic(st.mode === 'car' ? rideIcon() : TRAVEL[st.mode].icon, 'ic sm')} ${x.via ? `über ${esc(x.via)}` : 'Strecke'}${cmp(x, i)}</small>${tagHtml(x)}</button>`).join('')
      + (st.mode === 'car' ? rideHtml(r) : '') + extraHtml(r, st.mode) + stopsHtml(r) + ferriesHtml(r, st.mode) + (st.mode === 'car' ? trafficHtml(r) + zonesHtml(r) + along.html() : st.checking ? '<div class="muted"><span class="spinner"></span>Suche eine Strecke ohne Fähre …</div>' : '') + ferryPickHtml() + parkHtml()
      + `<details class="stops car-steps"><summary>Abbiegehinweise (${r.steps.length - 1})</summary>${stepsHtml(r, 0)}</details>` + srcHtml(r, st.mode);
  }
  // Kurzzeile auf der Karte einer Strecke
  function tagHtml(x) {
    const p = [], T = x.traffic || { list: [] };
    for (const f of x.ferries || []) { const s = depShort(f, etaAt(x, 0, f.at), leadOf(f, 0, st.mode), f.i === undefined ? null : priceOf(f.i || f, f.lat ?? 0, f.lon ?? 0, st.mode)); p.push(`<span>${ic('ship', 'ic sm')} Fähre${s ? ` · ${esc(s)}` : ''}</span>`); }
    if (x.dry) p.push(`<span>${ic('route', 'ic sm')} ohne Fähre</span>`);
    const jam = T.list.filter((e) => e.kind === 'jam').reduce((s, e) => s + e.delay, 0);
    if (T.blocked) p.push(`<span class="late">${ic('ban', 'ic sm')} gesperrt</span>`);
    if (jam >= 60) p.push(`<span class="late">${ic('triangle-alert', 'ic sm')} Stau +${fmtDur(jam * 1000)}</span>`);
    if (T.works) p.push(`<span>${ic('construction', 'ic sm')} ${T.works === 1 ? '1 Baustelle' : `${T.works} Baustellen`}</span>`);
    if (st.mode !== 'car' && x.prof?.h) p.push(`<span>${climbTxt(x.prof)}</span>`);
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
  const stepsHtml = (r, from) => `<div class="car-list">${r.steps.map((s, i) => (i < from ? '' : `<div class="car-step">${stepIcon(s)}<span><b>${esc(s.text)}</b>${wayText(s) ? `<small>${esc(wayText(s))}</small>` : ''}${s.lane ? lanesHtml(r.lanes?.find((x) => x.man && Math.abs(x.at - s.at) < 2)?.l) : ''}</span><em>${i < r.steps.length - 1 ? fmtKm(r.steps[i + 1].at - s.at) : ''}</em></div>`)).join('')}</div>`;
  const srcHtml = (r, mode) => `<div class="src">${mode === 'car' ? 'Berücksichtigt Staus, Sperrungen und Baustellen auf Autobahnen (Autobahn GmbH des Bundes). Für andere Straßen gibt es keine freien Verkehrsdaten.' : `${TRAVEL[mode].time} ist ein Durchschnittswert.`} Es gelten immer die Schilder vor Ort. Strecke: ${r.src === 'osrm' ? 'OSRM, betrieben vom FOSSGIS e. V.' : r.src === 'valhalla' ? 'Valhalla, betrieben vom FOSSGIS e. V.' : 'Transitous (Ersatz, Hinweise vereinfacht)'} · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende · <a href="https://www.openstreetmap.org/fixthemap">Fehler in der Karte melden</a></div>`;
  function navHtml() {
    const r = nav.route;
    return `<div class="rt-detail-top"><b>Zielführung läuft</b><button class="btn danger" data-car-stop>${ic('x', 'ic sm')} Stopp</button></div>
      <div class="rt-sum">Noch <b>${fmtKm(Math.max(0, r.cum[r.cum.length - 1] - nav.m))}</b> · an ${fmtT(Date.now() + restOf(r, nav.m) * 1000)}</div>${nav.doneAt ? '' : `<div class="btn-row"><button class="btn" data-car-share>${ic('share-2', 'ic sm')} Ankunftszeit teilen</button><button class="btn danger" data-sos>${ic('siren', 'ic sm')} Notfall</button></div>${stopsHtml(r, nav.m, nav.passed)}<div class="muted small">Zwischenstopp hinzufügen: Ort auf der Karte antippen oder suchen, dann „Als Zwischenstopp“.</div>`}${nav.doneAt ? '' : extraHtml(r, nav.mode, nav.m) + ferriesHtml(r, nav.mode, nav.m)}${nav.mode === 'car' ? rideHtml(r) + along.html() + trafficHtml(r, nav.m) + zonesHtml(r) : ''}${stepsHtml(r, nav.next)}${srcHtml(r, nav.mode)}`;
  }

  const plainRest = (r, m) => remaining(r, m) + delayAhead(r, m);   // Restzeit samt Verzögerungen, ohne Warten an Fähren
  const driveOf = (r) => (a, b) => plainRest(r, a) - plainRest(r, b), modeNow = () => (nav ? nav.mode : st.mode);
  /** Zeit in s von Meter m bis Meter x samt Warten an Fähren; Ankunft dort */
  const spanOf = (r, m, x = Infinity) => (x === Infinity ? plainRest(r, m) : driveOf(r)(m, x)) + ferryExtra(r, m, x, modeNow(), driveOf(r)), etaAt = (r, m, x) => Date.now() + spanOf(r, m, x) * 1000, restOf = (r, m) => spanOf(r, m);

  /** Klick im Verbindungsfenster; true = erledigt */
  function click(e) {
    if (along.click(e)) return true;
    const b = e.target.closest('[data-car-sel],[data-car-start],[data-car-stop],[data-car-park],[data-car-ferry],[data-car-fe],[data-car-pk],[data-car-skip],[data-car-share],[data-car-dep]'); if (!b) return false;
    if (b.dataset.carSel != null) select(+b.dataset.carSel);
    else if (b.dataset.carPk != null) choosePark(+b.dataset.carPk);
    else if (b.dataset.carFe != null) chooseFerry(+b.dataset.carFe);
    else if (b.dataset.carDep != null) { const [k, key] = b.dataset.carDep.split(':'), f = (nav ? nav.route : st.routes?.[st.sel])?.ferries?.[+k]; if (f) { f.pick = +key; if (nav) { saveCarNav(nav); tick(); } ctx.render(); } }
    else if (b.hasAttribute('data-car-ferry')) loadFerries();
    else if (b.hasAttribute('data-car-park')) loadPark();
    else if (b.dataset.carSkip != null) skipStop(+b.dataset.carSkip);
    else if (b.hasAttribute('data-car-share')) share();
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
          if (nav.follow) turnMap(!nav.turn);
          center();
        } else if (q('[data-car-sym]')) { const h = !ctx.symbolsHidden(); ctx.setSymbolsHidden(h); toast(h ? 'Symbole ausgeblendet' : 'Symbole eingeblendet'); tick(); }
        else if (q('[data-car-voice]')) { ctx.cycleSound(); tick(); }
        else if (q('[data-voice-fix]')) { const k = q('[data-voice-fix]').dataset.voiceFix; if (k === 'none') ctx.voiceHelp(); else voiceFix(k); setTimeout(tick, 400); }
        else if (q('[data-car-share]')) share();
        else if (q('[data-car-skip]')) skipStop(+q('[data-car-skip]').dataset.carSkip);
        else if (q('[data-brk]') && nav) { const x = breakClick(nav.brk, q('[data-brk]').dataset.brk); if (x) addStop({ lat: x.lat, lon: x.lon, name: x.name }, x.m); tick(); }
        else if (q('[data-car-walk]') && nav) walkOn();
        else if (q('[data-car-time]')) ctx.openParked();
        else if (q('[data-car-keep]') && nav) { const me = ctx.myFix(); ctx.parkCar(me && !(me.acc > 100) ? me : nav.to, nav.goal ? nav.to.name : ''); nav.kept = true; tick(); }
        else if (q('[data-car-cam]')) {
          const on = !ctx.camWarn();
          ctx.askCamWarn(on).then((done) => { if (done) toast(on ? 'Blitzerwarner an – in einzelnen europäischen Ländern verboten, auch in Deutschland während der Fahrt' : 'Blitzerwarner aus'); if (nav) tick(); });
        }
      });
      document.body.appendChild(b);
    }
    return b;
  }

  /** Ankunftszeit über das Teilen-Menü des Geräts verschicken */
  async function share() {
    const n = nav; if (!n || n.doneAt) return;
    const walk = n.goal ? (n.to.walkMin || 0) * 60000 : 0;
    const r = await shareText(etaText({ mode: n.mode, to: (n.goal || n.to).name, at: Date.now() + restOf(n.route, n.m) * 1000 + walk, stops: (n.route.stops?.length || 0) - n.passed }));
    if (r === 'copy') toast('Ankunftszeit kopiert'); else if (!r) toast('Teilen ist hier nicht möglich');
  }
  const left = (n) => (n.route.stops || []).slice(n.passed);   // noch nicht erreichte Zwischenstopps
  /** Eingeplante Fähre, solange sie noch vor einem liegt */
  const overLeft = (n) => { if (!n.over) return null; const f = (n.route.ferries || []).find((x) => nearFerry(n.route, x, n.over)); return f && f.at < n.m - 50 ? null : n.over; };
  /** Auf der Fähre oder in der Wartespur davor: Schiffe fahren nicht genau auf der eingezeichneten Linie, das ist kein
   *  falsches Abbiegen. Gibt die Stelle auf der Strecke zurück, null = weder noch */
  function atSea(n, lat, lon) {
    const f = n.joined && (n.route.ferries || []).find((x) => n.m >= x.at - 250 && n.m < x.to - 20); if (!f) return null;
    const q = project(n.route, lat, lon, f.at, f.to); if (!q || q.off > Math.min(1500, Math.max(250, (f.to - f.at) * 0.3))) return null;
    return n.m < f.at - 20 && q.m < f.at + 30 ? { ...q, m: n.m } : q;   // noch am Anleger: Stelle halten
  }
  /** Unterwegs andere Zwischenstopps: neu rechnen ab hier. Ergebnis: Unterschied in Sekunden oder null */
  async function changeStops(via) {
    const n = nav; if (n.busy) { toast('Strecke wird gerade berechnet …'); return null; }
    const me = ctx.myFix(), i = Math.max(0, n.route.cum.findIndex((x) => x >= n.m)), at = me && !(me.acc > 200) ? me : { lat: n.route.pts[i][0], lon: n.route.pts[i][1] }, old = plainRest(n.route, n.m);
    const S = n.route.stops || [], had = n.passed; n.busy = true; n.fails = 0; n.tryAt = Date.now();
    try {
      let list = await routesFrom(n, at, ctx.heading(), via); if (nav !== n || n.doneAt) return null;
      const gone = S.slice(had, n.passed);   // während der Berechnung erreicht: nicht noch einmal anfahren
      if (gone.some((x) => via.includes(x))) { const p = ctx.myFix() || at; list = await routesFrom(n, p, ctx.heading(), via.filter((x) => !gone.includes(x))); if (nav !== n || n.doneAt) return null; }
      setRoute(n, list[0]); return plainRest(list[0], 0) - old;
    } finally { n.busy = false; if (nav === n) tick(); }
  }
  /** Zwischenstopp während der Fahrt: kommt als nächstes dran, mit m (Stelle auf der Strecke) in der passenden Reihenfolge */
  async function addStop(p, m = 0) {
    const n = nav; if (!n || n.doneAt) return;
    if (left(n).length >= MAX_STOPS) { toast(`Höchstens ${MAX_STOPS} Zwischenstopps`); return; }
    toast('Strecke über den Zwischenstopp wird berechnet …');
    try {
      const L = left(n), k = L.filter((x) => x.at < m).length, d = await changeStops([...L.slice(0, k), { lat: p.lat, lon: p.lon, name: p.name }, ...L.slice(k)]); if (d == null) return;
      toast(`Zwischenstopp: ${p.name}${d > 60 ? ` (+${fmtDur(d * 1000)})` : ''}`); if (!k) say(vt(`Nächster Halt: ${p.name}.`, `Next stop: ${p.name}.`), true, 'info');
    } catch (e) { oops(e); if (nav === n) toast(e?.offline ? 'Kein Netz – Zwischenstopp nicht möglich' : 'Zwischenstopp nicht möglich'); }
  }
  /** k: Nummer in route.stops */
  async function skipStop(k) {
    const n = nav, x = n?.route.stops?.[k]; if (!x || k < n.passed || n.doneAt) return;
    try { if (await changeStops(left(n).filter((y) => y !== x)) != null) toast('Zwischenstopp ausgelassen'); } catch ($e) { oops($e);
      if (nav !== n || n.doneAt) return;
      // Kein Netz: Strecke bleibt, der Stopp zählt nicht mehr
      const s = n.route.steps.find((y) => y.stop && Math.abs(y.at - x.at) < 1); if (s) { delete s.stop; s.icon = 'arrow-up'; s.text = 'Weiter der Strecke folgen'; s.way = ''; }
      n.route.stops = n.route.stops.filter((y) => y !== x); n.vid = ''; saveCarNav(n); draw(); toast('Zwischenstopp ausgelassen (Strecke ohne Netz unverändert)'); tick();
    }
  }
  /** Geparkt: Auto merken und zu Fuß weiter zum eigentlichen Ziel */
  async function walkOn() {
    const n = nav, me = ctx.myFix(), at = me && !(me.acc > 100) ? { lat: me.lat, lon: me.lon } : { lat: n.to.lat, lon: n.to.lon }, goal = n.goal; if (!goal || n.busy) return;
    n.busy = true;
    if (!n.kept) { ctx.parkCar(at, n.goal ? n.to.name : ''); n.kept = true; }
    try {
      const list = await fetchRoutes(at, goal, { mode: 'foot', alternatives: false }).catch((e) => { oops(e); const old = savedRoutes('foot', at, goal); if (!old) throw e; return old.list; });
      if (nav !== n) return;
      begin('foot', list[0], goal, null, true);
    } catch ($e) { oops($e); n.busy = false; toast('Fußweg gerade nicht abrufbar – Ziel ist auf der Karte markiert'); }
  }
  function start() {
    const r = st.routes?.[st.sel]; if (!r) return;
    begin(st.mode, r, st.to, st.goal, !!st.me, 0, r.over ? overFor(st.mode) : null);
    const no = shut(r); if (no) toast(`Achtung: Die Fähre auf dieser Strecke fährt dann laut Plan nicht`);
    // Man fährt mit dem gemerkten Auto los
    const car = nav.mode === 'car' && ctx.parkedCar(), me = ctx.myFix();
    if (car && me && distM([me.lat, me.lon], [car.lat, car.lon]) < 150) { ctx.unparkCar(); toast('Zielführung gestartet, gemerkter Parkplatz gelöscht'); }
  }
  function begin(mode, r, to, goal, near, passed = 0, over = null) {
    ctx.beforeStart();   // laufende Reise mit Bus & Bahn beenden
    stop(true); along.close(true);
    const M = TRAVEL[mode];
    nav = { mode, M, t0: Date.now(), route: r, to: { ...to }, goal: goal ? { ...goal } : null, kept: false, over, spoke: {}, told: new Set(), passed, vid: '', bg: '', hid: false, m: passed ? r.stops[passed - 1].at : 0, next: 1, joined: false, offN: 0, lastFix: '', busy: false, tryAt: 0, wait: 15000, fails: 0, offAt: 0, follow: true, turn: mode === 'car' && settings.get().carTurn !== false, dir: null, zoomed: false, hist: [], doneAt: 0, html: '', hh: '', timer: 0, farStart: !near, traffAt: r.traffic?.t || 0, traffWait: TRAFFIC_MS };
    ctx.startLocate();
    draw();
    ctx.closePanelId('routeSheet');
    document.body.classList.add('nav-on');
    ctx.keepScreenOn(true); ctx.driving(mode === 'car');
    map.on('dragstart', unfollow);
    nav.timer = setInterval(tick, 1000);
    saveCarNav(nav); voiceRoute(mode === 'car'); voicePrepare();
    // Im Parkhaus ist oft kein Empfang: den Fußweg von dort zum Ziel schon jetzt holen
    if (goal) fetchRoutes(to, goal, { mode: 'foot', alternatives: false }).then((l) => keepRoutes('foot', to, goal, l)).catch(($e) => { oops($e); });
    if (mode === 'car' && !r.zones) getZones().then((z) => { r.zones = zonesOnRoute(z, r.pts); }).catch(($e) => { oops($e); });
    toast(soundMode() === 'voice' ? 'Zielführung gestartet' : `Zielführung gestartet – ${soundOn() ? 'nur Signaltöne' : 'Ton ist aus'} (Lautsprecher unten)`);
    say(`${mode === 'foot' ? vt('Der Weg dauert', 'The walk takes') : vt('Die Fahrt dauert', 'The trip takes')} ${spokenDur(restOf(r, 0))}.`, true, 'info');
    tick();
  }
  /** ask: nach dem Parkplatz fragen (Fahrt wirklich gemacht und das Auto noch nicht gemerkt) */
  function stop(silent, ask = !silent) {
    if (!nav) return;
    const n = nav, drove = n.mode === 'car' && !n.kept && (n.doneAt || n.m > 150 || Date.now() - n.t0 > 60000);
    clearInterval(nav.timer); along.close(true);
    if (nav.bg) nativeSync('navVoice', '');
    ctx.glide.camera(null); if (nav.turn) map.setBearing?.(0);
    nav = null; clearNav(); if (!silent) hush(); voiceRoute();
    map.off('dragstart', unfollow);
    ctx.keepScreenOn(false);
    document.getElementById('navBar')?.remove();
    ctx.setSymbolsHidden(false);
    document.body.classList.remove('nav-on');
    document.documentElement.style.removeProperty('--navh');
    if (ctx.isOpen()) draw(); else layer.clearLayers();
    if (!silent) toast('Zielführung beendet');
    ctx.driving(false, ask && drove);
  }
  function unfollow() { if (nav?.follow) { nav.follow = false; ctx.glide.camera(null); tick(); ctx.mapMode(); } }

  const heads = (m) => (m === 'foot' ? 'Blickrichtung' : 'Fahrtrichtung');
  function turnMap(b) {
    nav.turn = b; if (nav.mode === 'car') settings.set({ carTurn: b }); toast(b ? `Karte dreht sich in ${heads(nav.mode)}` : 'Norden ist oben');
    if (!b) map.setBearing?.(0, { animate: true, duration: 0.4 }); ctx.mapMode();
  }
  /** Karte wieder am Standort mitführen */
  function center() { nav.follow = true; nav.dir = null; ctx.startLocate(); tick(); ctx.mapMode(); }

  // Karte mitführen (glide.js): Standort im unteren Teil des freien Bereichs. Auto: dreht sich von Anfang an mit; der Knopf schaltet um und merkt sich das
  function followMap(me) {
    const on = nav.follow && !document.getElementById('routeSheet')?.classList.contains('open') && !document.getElementById('detailSheet')?.classList.contains('open');
    if (on && !nav.zoomed) { nav.zoomed = true; map.setView([me.lat, me.lon], Math.max(nav.M.zoom, map.getZoom()), { animate: false }); }
    ctx.glide.camera(on ? { follow: true, rotate: nav.turn, look: nav.mode === 'foot', min: nav.M.turnKmh / 3.6, y: nav.turn ? 0.75 : 0.55 } : null);
  }

  // Neue Strecke über dieselbe Fähre: gewählte Abfahrt und Fahrplan mitnehmen, sonst ginge beides beim Neuberechnen verloren
  function keepSail(n, r) {
    const old = n.route?.ferries; if (!old || n.route === r) return; let sail = null;
    for (const f of r.ferries || []) {
      const p = pointAt(r, f.at), o = old.find((x) => { const q = pointAt(n.route, x.at); return Math.abs(q.lat - p.lat) < 0.003 && Math.abs(q.lon - p.lon) < 0.005; }); if (!o) continue;
      if (o.pick && !f.pick) f.pick = o.pick; if (o.times && !f.times) f.times = o.times; if (n.sail?.f === o.at) sail = { f: f.at, key: n.sail.key };
    }
    n.sail = sail;
  }
  // Fähre voraus: Abfahrten aktuell halten und melden, wenn die geplante nicht mehr zu schaffen ist
  function ferryWatch(n, r, f) {
    const at = etaAt(r, n.m, f.at); if (oldTimes(f) && at - Date.now() < 3 * 3600000) ferryTimes([r], n.m);
    const x = boarding(f, at, leadOf(f, n.m, n.mode)).x, was = n.sail; if (!x) return;
    if (was?.f === f.at && x.key > was.key && f.pick !== x.key && !n.told.has('sail' + was.key)) {
      n.told.add('sail' + was.key); const gone = f.times.list.find((y) => y.key === was.key)?.off;
      toast(`Fähre um ${fmtT(was.key)} ${gone ? 'fällt aus' : 'nicht mehr zu schaffen'} – nächste ${depTxt(x.dep)}`); say(vt(`Die Fähre um ${fmtT(was.key)} Uhr ${gone ? 'fällt aus' : 'ist nicht mehr zu schaffen'}. Die nächste fährt ${depTxt(x.dep).replace(/(\d\d:\d\d)$/, 'um $1 Uhr')}.`, `The ferry at ${fmtT(was.key)} ${gone ? 'is cancelled' : 'can no longer be reached'}. The next one leaves ${depEn(x.dep)}.`), false, 'warn');
    }
    if (!was || was.f !== f.at || was.key !== x.key) n.sail = { f: f.at, key: x.key };
  }
  // Unterwegs alle paar Minuten: neue Staus oder Sperrungen voraus? Dann umfahren, wenn es sich lohnt
  async function checkAhead(me, dir) {
    const n = nav; if (n.busy || n.checking) return;
    n.checking = true; n.traffAt = Date.now();
    try {
      const r = n.route; if (!r.roads?.size) return;
      const res = await loadRoadEvents([...r.roads]); if (nav !== n || n.route !== r) return;
      // Nichts abrufbar: Bekanntes bis zu einer Stunde behalten, sonst wären Stau und Sperrung im Funkloch plötzlich weg
      if (res.failed && r.traffic && !r.traffic.failed && Date.now() - r.traffic.t < 3600000) { n.traffWait = TRAFFIC_MS; return; }
      applyEvents(r, res, Date.now(), n.m);
      draw(); if (ctx.isOpen()) ctx.render();
      const ahead = r.traffic.list.filter((e) => e.from > n.m + 300), shut = ahead.some((e) => e.kind === 'closed' || e.kind === 'ramp'), delay = ahead.reduce((s, e) => s + e.delay, 0);
      if (!shut && delay < JAM) { n.traffWait = TRAFFIC_MS; return; }
      const via = left(n), over = overLeft(n), list = await withTraffic(await fetchRoutes(me, n.to, { mode: n.mode, via, heading: dir, over }), me, n.to, { via, heading: dir, over });
      if (nav !== n || n.doneAt || n.busy || n.route !== r || left(n).length !== via.length) return;
      const b = (over && list.find((x) => x.over && effective(x) < Infinity)) || list[0], old = plainRest(r, n.m), gain = old - effective(b);
      if (effective(b) < Infinity && (shut || gain >= Math.max(240, old * 0.05))) {
        const why = ahead.find((e) => e.kind === 'closed' || e.kind === 'ramp') || ahead.reduce((x, e) => (e.delay > x.delay ? e : x));
        setRoute(n, b);
        toast(`${why.kind === 'jam' ? 'Stau' : 'Sperrung'} auf ${why.road} wird umfahren${!shut || gain > 60 ? ` – ${fmtDur(gain * 1000)} schneller` : ''}`);
        say(vt(`${why.kind === 'jam' ? 'Stau' : 'Sperrung'} auf ${why.road}. Neue Strecke.`, `${why.kind === 'jam' ? 'Traffic jam' : 'Closure'} on ${why.road}. New route.`), false, 'warn');
        navigator.vibrate?.(200);
      } else n.traffWait = Math.min(15 * 60000, n.traffWait * 2);   // nichts Besseres: seltener nachfragen
    } catch ($e) { oops($e); /* nächster Versuch beim nächsten Mal */ } finally { n.checking = false; }
  }
  /** passed: Zwischenstopps, die man während der Berechnung schon erreicht hat */
  function setRoute(n, r, passed = 0) {
    keepSail(n, r);
    Object.assign(n, { route: r, passed, vid: '', m: passed ? r.stops[passed - 1].at : 0, next: 1, joined: false, offN: 0, offAt: 0, fails: 0, wait: 15000, farStart: false, traffAt: r.traffic?.t || 0, traffWait: TRAFFIC_MS, spoke: {} });
    moveOffer(n.brk, r, n.m, { project, eta: (m) => etaAt(r, n.m, m) });
    if (r.ferries) { ferryFacts(-1, [r]); ferryTimes([r], n.m); }
    saveCarNav(n); keepRoutes(n.mode, { lat: r.pts[0][0], lon: r.pts[0][1] }, n.to, [r], r.stops);
    if (n.mode === 'car') getZones().then((z) => { r.zones ??= zonesOnRoute(z, r.pts); }).catch(($e) => { oops($e); });
    draw(); if (ctx.isOpen()) ctx.render(); syncBg();
  }
  // Neue Strecke ab hier über die offenen Zwischenstopps
  async function routesFrom(n, me, dir, via) {
    const over = overLeft(n), list = await fetchRoutes(me, n.to, { mode: n.mode, via, heading: dir, over, alternatives: n.mode === 'car' && !over });
    if (n.mode !== 'car') return list;
    // Auto: nicht wieder in den Stau führen – die Meldungen sind meist noch gespeichert; höchstens 8 s darauf warten
    let t = 0; const out = await Promise.race([withTraffic(list, me, n.to, { via, heading: dir, over }).catch(($e) => (oops($e), list)), new Promise((ok) => { t = setTimeout(ok, 8000, list); })]); clearTimeout(t);
    const mine = over && out.find((x) => x.over && effective(x) < Infinity); return mine ? [mine, ...out.filter((x) => x !== mine)] : out;
  }

  // ------------------------------------------------------------- Ansagen bei ausgeschaltetem Bildschirm
  // Die Oberfläche steht dann still. Ein eigener Dienst (NavVoiceService.kt) verfolgt die Strecke mit und spricht nur,
  // solange die App nicht zu sehen ist. Er bekommt die fertigen Texte; neue Strecken rechnet weiter diese Seite.
  let vids = 0;
  function syncBg() {
    const n = nav; if (!n || !nativeHas('navVoice')) return;
    if (n.vl !== voiceLang()) { n.vl = voiceLang(); n.vid = ''; }   // andere Sprache: alle Texte noch einmal übergeben
    const want = !n.doneAt && voiceBgOn(); if (want) n.vid = n.vid || `${Date.now().toString(36)}${++vids}`;
    const ev = want ? roadNews(n.route).filter((e) => !n.told.has(e.key)) : [], key = want ? `${n.vid}|${n.passed}|${ev.map((e) => e.key).join()}` : ''; if (key === n.bg) return;
    if (!want) { nativeSync('navVoice', ''); n.bg = ''; return; }
    const r = n.route, T = stepTexts(n.mode, r.steps), only = n.bg.startsWith(`${n.vid}|`);   // gleiche Strecke: nur den Stand melden
    const plan = only ? { id: n.vid, passed: n.passed, ev } : { id: n.vid, passed: n.passed, m: n.m, lang: n.vl, mode: n.mode, name: (n.goal || n.to).name || '', pts: encodePts(r.pts), lat: n.to.lat, lon: n.to.lon, off: n.M.off, offMs: n.M.offMs, far: n.farStart ? 100 : n.M.far, arrive: n.M.arrive, done: doneText(n), ev,
      steps: r.steps.map((s, i) => ({ at: s.at, dur: s.dur, text: s.text, way: s.way || '', ...T[i], stop: s.stop ? 1 : 0 })), stops: (r.stops || []).map((x) => ({ at: x.at, lat: x.lat, lon: x.lon, name: x.name })) };
    n.bg = nativeSync('navVoice', JSON.stringify(plan)) === false ? '' : key;   // Standort noch nicht erlaubt: gleich noch einmal
  }
  // App wieder zu sehen: übernehmen, wie weit der Dienst inzwischen ist
  function pullBg(n) {
    if (!n.bg) return;
    let x = null; try { x = JSON.parse(nativeSync('navVoiceState') || 'null'); } catch ($e) { oops($e); /* egal */ }
    if (!x || x.id !== n.vid) return;
    const S = n.route.stops || [];
    if (x.passed > n.passed) { n.passed = Math.min(x.passed, S.length); n.bg = `${n.vid}|${n.passed}|`; saveCarNav(n); draw(); }
    for (const k of Array.isArray(x.told) ? x.told : []) n.told.add(k);
    if (x.m >= 0) { n.m = x.m; n.joined = n.joined || x.joined; }
    if (x.i > 0) n.spoke = { i: x.i, d: x.d < 0 ? Infinity : x.d, st: x.st < 0 ? Infinity : x.st, now: x.now };
    n.hist.length = 0;
    if (x.done) { finish(n, false); if (x.doneAt > 0) n.doneAt = x.doneAt; }
  }
  // Der Dienst merkt, dass man von der Strecke abgekommen ist (Bildschirm aus)
  window.__navLost = (lat, lon) => {
    const n = nav; if (!n || n.doneAt || n.busy || !Number.isFinite(lat) || !Number.isFinite(lon) || Date.now() - n.tryAt < n.wait) return;
    pullBg(n); if (nav !== n || n.doneAt || atSea(n, lat, lon)) return; reroute({ lat, lon }, null);
  };
  // Alle paar Minuten bei ausgeschaltetem Bildschirm: neue Staus oder Sperrungen voraus?
  window.__navLook = (lat, lon) => {
    const n = nav; if (!n || n.mode !== 'car' || n.doneAt || n.busy || !document.hidden || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
    pullBg(n); if (nav === n && !n.doneAt && Date.now() - n.traffAt > n.traffWait) checkAhead({ lat, lon }, null).then(syncBg);
  };
  const spotAt = (n) => (n.mode === 'car' ? '' : ctx.carSpot?.(n.to) || '');   // zum geparkten Auto geführt: Ebene und Platz
  const doneText = (n) => (n.goal ? vt('Parkplatz erreicht. Danach geht es zu Fuß weiter zum Ziel.', 'You have reached the parking lot. Continue on foot to your destination.')
    : spotAt(n) ? vt(`Ziel erreicht. Dein Auto: ${spotAt(n).replace(/ · /g, ', ')}.`, `You have reached your destination. Your car: ${enSpot(spotAt(n))}.`) : vt('Ziel erreicht.', 'You have reached your destination.'));
  /** Staus und Sperrungen zum Ansagen (Baustellen nicht, davon gibt es zu viele) */
  const NEWS = { jam: ['Stau', 'traffic jam'], closed: ['Sperrung', 'road closed'], ramp: ['Ausfahrt gesperrt', 'exit closed'], info: ['Verkehrsmeldung', 'traffic alert'] };
  const roadNews = (r) => (r.traffic?.list || []).filter((e) => e.kind !== 'works').map((e) => ({ key: `${e.road}|${e.kind}|${Math.round(e.from / 1000)}`, from: e.from, say: vt(`Achtung, ${NEWS[e.kind][0]}`, `Attention, ${NEWS[e.kind][1]}`) }));
  function finish(n, speak) {
    n.doneAt = Date.now(); ctx.keepScreenOn(false); clearNav(); syncBg();
    if (speak) say(doneText(n), true, 'end');
  }

  async function reroute(me, dir) {
    const n = nav; if (n.busy) return;
    n.busy = true; n.tryAt = Date.now();
    try {
      const had = n.passed, list = await routesFrom(n, me, dir, left(n)); if (nav !== n || n.doneAt) return;   // inzwischen angekommen
      setRoute(n, list[0], n.passed - had);
      toast('Neue Strecke'); say(vt('Neue Strecke.', 'New route.'), true, 'info');
    } catch (e) { oops(e); if (nav === n) { n.fails++; n.offline = !!e?.offline; n.wait = n.offline ? 15000 : Math.min(60000, n.wait * 2); } }   // Server schonen: Abstand verdoppeln. Ohne Netz erreicht ihn nichts: nach dem Funkloch gleich weiter
    finally { n.busy = false; if (nav === n) tick(); }
  }

  function tick() {
    if (!nav) return;
    if (document.hidden) { nav.hid = true; return; }
    if (nav.hid) { nav.hid = false; pullBg(nav); }
    const n = nav, now = Date.now(), me = ctx.myFix(), exact = me && !(me.acc > 120); n.tickAt = now;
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
      // Nur zwischen dem letzten und dem nächsten Zwischenstopp suchen: Hin- und Rückweg liegen oft auf derselben Straße
      const S = n.route.stops || [], to = S[n.passed], lo = n.passed ? S[n.passed - 1].at + 1 : -Infinity, hi = to ? to.at - 1 : Infinity;
      let p = project(n.route, me.lat, me.lon, Math.max(lo, n.m - 150), Math.min(hi, n.m + 1500));
      if (!p || p.off > tol) { const q = project(n.route, me.lat, me.lon, lo, hi); if (q && (!p || q.off < Math.min(p.off, tol))) p = q; }
      const sea = p && p.off <= tol ? null : atSea(n, me.lat, me.lon); if (sea) p = sea;
      if (sea || (p && p.off <= tol)) { n.m = p.m; n.joined = true; n.offN = 0; n.offAt = 0; n.farStart = false; n.fails = 0; }
      else if (fresh) { n.offN++; n.offAt = n.offAt || now; }
      if (to) {
        const near = to.at - n.m;
        // Vorbeifahren auf der Gegenseite zählt nicht: dann ist es auf der Strecke noch weit bis zum Stopp
        if ((n.joined && !n.offN && near < n.M.arrive - 5) || (distM([me.lat, me.lon], [to.lat, to.lon]) < n.M.arrive && (near < 250 || !(v > 3)))) {
          Object.assign(n, { passed: n.passed + 1, m: to.at, joined: true, offN: 0, offAt: 0, fails: 0, spoke: {} });
          saveCarNav(n); draw(); toast(`Zwischenstopp erreicht: ${to.name}`); say(vt(`Zwischenstopp erreicht: ${to.name}.`, `You have reached your stop: ${to.name}.`), true, 'info'); navigator.vibrate?.(200); if (ctx.isOpen()) ctx.render();
        }
      }
      // Falsch abgebogen (mehrere Messungen neben der Strecke) oder die Strecke beginnt gar nicht hier → neu berechnen
      away = p ? p.off : Infinity; const lost = n.joined ? n.offN >= 3 && now - n.offAt >= n.M.offMs : away > (n.farStart ? 100 : n.M.far);
      if (lost && !n.busy && now - n.tryAt > n.wait) reroute(me, n.mode !== 'foot' && v > 3 ? dir : null);
      if (lost || n.busy || n.offN >= 3) note = n.busy && !n.fails ? 'Neue Strecke wird berechnet …' : n.fails ? `${n.offline ? 'Kein Netz' : 'Neue Strecke gerade nicht möglich'}${away < Infinity ? ` – zurück zur Strecke: ${fmtKm(Math.max(20, away))}` : ''}` : 'Neben der Strecke …';
    }
    if (n.joined && !n.offN && !ctx.glide.on(n.route)) trail.cut(n.route, n.m);   // sonst im Takt des gleitenden Punkts, siehe passed()
    if (n.mode === 'car' && exact && !n.doneAt && n.joined && !n.offN && now - n.traffAt > n.traffWait) checkAhead(me, v > 3 ? dir : null);
    const r = n.route, total = r.cum[r.cum.length - 1], rest = Math.max(0, total - n.m), dest = [n.to.lat, n.to.lon];
    const ns = r.stops?.[n.passed];
    if (exact && !n.doneAt && !ns && ((n.joined && rest < n.M.arrive - 5) || distM([me.lat, me.lon], dest) < n.M.arrive)) finish(n, true);
    if (n.doneAt && now - n.doneAt > (n.goal ? 15 : 5) * 60000) { stop(true, true); ctx.render(); toast('Zielführung beendet (am Ziel)'); return; }
    let i = r.steps.findIndex((s, k) => k && s.at > n.m + 8);
    if (i < 0) i = r.steps.length - 1;
    n.next = i;
    const s = r.steps[i], after = r.steps[i + 1], d = Math.max(0, s.at - n.m);
    if (exact && n.joined && !n.offN && !n.doneAt && soundOn()) {
      const t = stepSpeech(n.spoke, n.mode, { s, i, d, after: after && { s: after, last: i + 1 === r.steps.length - 1 }, last: i === r.steps.length - 1, v });
      if (t) say(t, isNow(t), stepTone(t, s, i === r.steps.length - 1, d));
    }
    // Tempolimit: nur mit dem Auto, solange man auf der Strecke ist
    let lim = 0;
    if (n.mode === 'car' && !n.doneAt && settings.get().limitShow) {
      loadLimits(r, n.m, { project, slot: () => spareSlot(() => nav === n && n.route === r) });
      if (n.joined && !n.offN) { lim = limitAt(r, n.m); const a = limitAlarm(n.lim ||= {}, lim, kmh, now); if (a) say(vt(`Achtung, hier gilt Tempo ${a}.`, `Attention, the speed limit here is ${a}.`), false, 'warn'); }
    }
    const toWalk = distM(r.pts[r.pts.length - 1], dest);
    let head, then = null;
    if (n.doneAt) head = `<div class="car-next"><span class="car-ico">${ic('flag')}</span><span><b>${n.goal ? 'Am Parkplatz' : 'Am Ziel'}</b><small>${esc(n.to.name || '')}${toWalk > 60 ? ` · noch ${fmtKm(toWalk)} zu Fuß` : ''}${spotAt(n) ? ` · <b class="nav-plat">${esc(spotAt(n))}</b>` : ''}</small></span></div>`
      + (n.mode !== 'car' ? '' : `<div class="btn-row nav-end">${n.goal ? `<button class="btn primary" data-car-walk>${ic('footprints', 'ic sm')} Zu Fuß zum Ziel</button>` : ''}${n.kept ? (nativeHas('parkAlarm') ? `<button class="btn" data-car-time>${ic('alarm-clock', 'ic sm')} Parkzeit, Stellplatz</button>` : `<button class="btn" data-car-time>${ic('circle-parking', 'ic sm')} Stellplatz merken</button>`) : `<button class="btn" data-car-keep>${ic(ctx.vehicle().icon, 'ic sm')} ${ctx.vehicle().noun} hier merken</button>`}</div>`);
    else {
      const w = wayText(s) || (i === r.steps.length - 1 ? n.to.name || '' : ''), o = r.steps[i - 1];
      if (n.joined && inRing(o, n.m)) {   // im Kreisverkehr: Ausfahrt zeigen, bis man draußen ist
        const k = ringLeft(o, n.m), ow = wayText(o);
        head = `<div class="car-next"><span class="car-ico">${ringHtml(o.ring)}</span><span><b>${o.ring.n}. Ausfahrt</b><strong>${k ? `Noch an ${k === 1 ? 'einer Ausfahrt' : `${k} Ausfahrten`} vorbei` : 'Hier ausfahren'}</strong>${ow ? `<small>${esc(ow)}</small>` : ''}</span></div>`;
        if (d < 350 || !laneAhead(r.lanes, n.m, v || 0)) then = s;
      } else head = `<div class="car-next"><span class="car-ico">${stepIcon(s)}</span><span><b>${fmtKm(d)}</b><strong>${esc(s.text)}</strong>${w ? `<small>${esc(w)}</small>` : ''}</span></div>`;
      if (n.mode === 'car' && n.joined && !n.offN) head += laneSign(laneAhead(r.lanes, n.m, v || 0), n.m, fmtKm, s.at);
      if (then) head += `<div class="nav-sub">danach ${stepIcon(s, 'ic sm')} ${esc(s.text)} (${fmtKm(Math.max(20, d))})</div>`;
      else if (after && i < r.steps.length - 1 && after.at - s.at < 350) head += `<div class="nav-sub">danach ${stepIcon(after, 'ic sm')} ${esc(after.text)} (${fmtKm(Math.max(20, after.at - s.at))})</div>`;
    }
    if (ns && !n.doneAt) head += `<div class="nav-sub nav-via">${ic('map-pin', 'ic sm')}<span>${r.stops.length - n.passed > 1 ? `Stopp (noch ${r.stops.length - n.passed})` : 'Stopp'}: <b>${esc(ns.name)}</b> · ${fmtKm(Math.max(20, ns.at - n.m))} · an\u00a0${fmtT(etaAt(r, n.m, ns.at))}</span><button class="chipbtn sm" data-car-skip="${n.passed}">Auslassen</button></div>`;
    // Fähre voraus: Preis und ob sie noch fährt
    const boat = n.doneAt ? null : (r.ferries || []).find((f) => f.at > n.m && f.at - n.m < 20000);
    const quay = n.doneAt ? null : (r.ferries || []).find((f) => f.at > n.m);
    if (quay) ferryWatch(n, r, quay);
    if (boat) { const p = boat.i === undefined ? '' : priceShort(priceOf(boat.i || boat, boat.lat, boat.lon, n.mode)), no = shut(r, n.m), at = etaAt(r, n.m, boat.at), run = no ? '' : depNav(boat, at, leadOf(boat, n.m, n.mode)) || (boat.i ? runs(boat.i, at).txt : ''); head += `<div class="nav-sub">${ic('ship', `ic sm${no ? ' late' : ''}`)} <span>Fähre in ${fmtKm(Math.max(20, boat.at - n.m))}${p ? ` · ${esc(p)}` : ''}${no ? ` · <b class="late">${esc(no)}</b>` : run ? ` · ${esc(run)}` : ''}</span></div>`; }
    // Nächste Meldung voraus (Stau/Sperrung ab 15 km, Baustelle ab 2 km)
    const ev = n.doneAt ? null : (r.traffic?.list || []).find((e) => e.to > n.m && e.from - n.m < (e.kind === 'works' ? 2000 : 15000));
    if (ev) head += `<div class="nav-sub">${ic(EV[ev.kind][0], `ic sm${ev.kind === 'works' ? '' : ' late'}`)} <span>${esc(evText(ev))} ${ev.from <= n.m ? `noch ${fmtKm(Math.max(20, ev.to - n.m))}` : `in ${fmtKm(Math.max(20, ev.from - n.m))}`}${ev.delay >= 60 ? ` · +${fmtDur(ev.delay * 1000)}` : ''}</span></div>`;
    const news = n.doneAt ? null : roadNews(r).find((e) => e.from > n.m && e.from - n.m < 5000 && !n.told.has(e.key));
    if (news) { n.told.add(news.key); say(`${news.say} in ${spokenDist(news.from - n.m)}.`, false, 'warn'); }
    // Wetter voraus und Pause nach langer Fahrt
    const etaOf = (m) => etaAt(r, n.m, m);
    if (!n.doneAt && n.joined && navigator.onLine !== false) loadWx(r, n.m, etaOf, () => { if (nav === n) tick(); });
    const wx = n.doneAt ? null : wxAhead(r, n.m);
    if (wx) { head += `<div class="nav-sub">${ic('triangle-alert', 'ic sm late')} <span>${esc(wx.txt)} in ${fmtKm(wx.m - n.m)} · ${fmtT(wx.t)}</span></div>`; if (wx.lvl > 2 && !n.told.has('wx' + wx.txt)) { n.told.add('wx' + wx.txt); say(vt(`Achtung, in ${spokenDist(wx.m - n.m)}: ${wx.txt}.`, `Attention, in ${spokenDist(wx.m - n.m)}: ${enWx(wx.txt)}.`), false, 'warn'); } }
    if (n.mode === 'car' && !n.doneAt) {
      const b = n.brk ||= {}; if (driveTime(b, now, v || 0, n.m) && rest > 20000) offerBreak(b, r, n.m, { project, eta: etaOf, redraw: () => { if (nav === n) tick(); } });
      head += breakHtml(b, n.m, fmtKm, fmtT);
    }
    const mute = n.doneAt ? '' : voiceTrouble();
    if (mute) head += `<div class="nav-sub nav-via">${ic('volume-x', 'ic sm late')}<span>${mute === 'none' ? `Keine ${langAdj()} Stimme: Es kommen Signaltöne` : mute === 'low' ? 'Ansagen sehr leise' : 'Ansagen stumm: Lautstärke ist 0'}</span><button class="chipbtn sm" data-voice-fix="${mute}">${mute === 'none' ? 'Hilfe' : 'Lauter'}</button></div>`;
    if (!me) note = 'Suche Standort …';
    const cam = ctx.camWarn(), hid = ctx.symbolsHidden();
    const html2 = `${head}${note ? `<div class="nav-sub"><span class="late">${note}</span></div>` : ''}
      <div class="nav-stats">${n.doneAt ? '<div><small>Ankunft</small><b>–</b></div>' : `<button class="nav-eta" data-car-share aria-label="Ankunftszeit teilen"><small>Ankunft</small><b>${fmtT(now + restOf(r, n.m) * 1000)}${ic('share-2', 'ic sm')}</b></button>`}
        <div><small>noch</small><b>${n.doneAt ? '–' : `${fmtDur(restOf(r, n.m) * 1000)}`}</b><small>${n.doneAt ? '' : fmtKm(rest)}</small></div>
        <div class="nav-speed">${limitSign(lim, kmh)}<div class="nav-kmh"${kmh == null ? '' : ` aria-label="Tempo ${Math.round(kmh)} Kilometer pro Stunde"`}><b>${kmh == null ? '…' : Math.round(kmh)}</b><small>km/h</small></div></div></div>
      <div class="nav-btns"><button class="btn" data-car-list aria-label="Alle Abbiegehinweise">${ic('list', 'ic sm')}</button><button class="btn${n.follow ? ' act' : ''}" data-car-me aria-label="${n.follow ? `Karte in ${heads(n.mode)} drehen` : 'Zu meinem Standort'}">${ic(n.turn ? 'compass' : 'navigation', 'ic sm')}</button><button class="btn${hid ? ' on' : ''}" data-car-sym aria-label="${hid ? 'Symbole einblenden' : 'Symbole ausblenden'}" aria-pressed="${hid}">${ic('layers', 'ic sm')}</button><button class="btn${soundOn() ? ' act' : ''}" data-car-voice aria-label="Ton unterwegs: ${SOUND[soundMode()][0]}. Tippen zum Wechseln">${ic(SOUND[soundMode()][1], 'ic sm')}</button>${n.mode !== 'car' ? '' : `<button class="btn cam${cam ? ' act' : ''}" data-car-cam aria-label="Blitzerwarner ${cam ? 'ausschalten' : 'einschalten'}" aria-pressed="${cam}">${ic('camera', 'ic sm')}<small>${cam ? 'an' : 'aus'}</small></button>`}<button class="btn danger" data-car-stop>Stopp</button></div>`;
    if (html2 !== n.html) {
      n.html = html2; const b = bar(); b.innerHTML = html2;
      const hh = b.offsetHeight + 'px';
      if (hh !== n.hh) { n.hh = hh; document.documentElement.style.setProperty('--navh', hh); }
    }
    if (me) followMap(me);
    syncBg();
  }

  return {
    search, use, html, click, stop,
    /** Reiseart der laufenden Zielführung */
    mode: () => nav?.mode || st.mode,
    running: () => !!nav, center,
    /** Knopf „In Blickrichtung“ während der Zielführung */
    face() { const b = !(nav.follow && nav.turn); if (!nav.follow) center(); turnMap(b); tick(); }, facing: () => !!nav?.follow && nav.turn, follows: () => !!nav?.follow,
    /** Ziel der laufenden Zielführung ('' = schon da) */
    target: () => (nav && !nav.doneAt ? (nav.goal || nav.to).name || 'Ziel' : ''),
    ready: () => !nav && !st.loading && !!st.routes?.length,
    checking: () => st.checking,
    /** Gefundene Strecke sofort starten → '' oder was nicht ging */
    launch() { if (st.loading || !st.routes?.length) return st.err || 'Keine Strecke gefunden.'; start(); return ''; },
    /** Stand der Zielführung für routing.status() */
    status() {
      const n = nav; if (!n) return null; const r = n.route, s = r.steps[n.next];
      return { mode: n.mode, to: (n.goal || n.to).name || 'Ziel', done: !!n.doneAt, at: etaAt(r, n.m), left: Math.max(0, r.cum[r.cum.length - 1] - n.m), ...(s && !n.doneAt ? { step: { text: s.text, way: s.way || '', in: Math.max(0, s.at - n.m) } } : {}) };
    },
    has: () => !!nav || st.loading || !!st.routes,
    /** Fenster offen/zu: Strecke zeigen bzw. wegnehmen (laufende Zielführung bleibt) */
    shown() { if (!nav && st.routes) draw(false, true); },
    hidden() { if (!nav) { along.close(true); layer.clearLayers(); } },
    /** Unterbrochene Zielführung fortsetzen (nach Neustart der App) */
    resume(o) { begin(modeOf(o.mode), o.route, o.to, o.goal, true, o.passed, o.over); },
    addStop,
    online: () => { if (nav) { nav.tryAt = 0; nav.wait = 15000; } },
    /** keep: eingeplante Fähre behalten (nur die Zwischenstopps sind anders) */
    clear(keep) { along.close(true); const over = keep === true ? st.over : null; st.seq++; st.abort?.abort(); st.park?.abort.abort(); closeFerries(); Object.assign(st, { by: {}, goal: null, park: null, over, routes: null, sel: 0, loading: false, checking: false, err: '' }); if (!nav) layer.clearLayers(); },
    refresh: () => { if (nav) tick(); },
    /** Neue Position: sofort auswerten statt erst beim nächsten Sekundentakt (Ausfahrten, Spuren) */
    fix: () => { if (nav && Date.now() - (nav.tickAt || 0) > 250) tick(); },
    north() { if (nav?.turn) { nav.turn = false; tick(); ctx.mapMode(); } },
    /** Standort auf die Strecke legen: { r, m } oder null (keine Zielführung, daneben oder am Ziel) */
    snap(lat, lon, acc) {
      if (!nav || nav.doneAt || !nav.joined) return null;
      const p = project(nav.route, lat, lon, nav.m - 80, nav.m + 600); return p && p.off <= Math.min(40, 14 + acc) ? { r: nav.route, m: p.m } : null;
    },
    /** Der Punkt auf der Karte ist jetzt bei Meter m: Die Linie dahinter verschwindet */
    passed: (r, m) => { if (nav) trail.cut(r, m); },
    /** Liegt der Punkt voraus an der Strecke? { d, way } oder null (keine Zielführung bzw. gerade daneben) */
    ahead(lat, lon) {
      const n = nav; if (!n || n.doneAt || n.offN >= 3) return null;
      if (n.joined) return aheadOn(n.route, n.m, lat, lon);
      const me = ctx.myFix(), p = me && project(n.route, me.lat, me.lon); return p && p.off < 50 ? aheadOn(n.route, p.m, lat, lon) : null;   // gerade erst gestartet
    },
  };
}
