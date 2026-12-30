// Karten für das Innere von Gebäuden: Etagen, Läden und Räume aus OpenStreetMap („Simple Indoor Tagging“).
// Wird erst geladen, wenn ein passendes Gebäude (Einkaufszentrum, Bahnhof …) im Spiel ist. Gezeichnet auf einer eigenen Fläche unter den Symbolen.
import { overpass } from './overpass.js';
import { findGeneric, saveGeneric } from './pcache.js';
import { glyphForTags, IconMarker, iconName, neonColor } from './icons.js';
import { classifyAll, kindLabel, LAYER_BY_ID, levelsOf, levelName, levelShort } from './layers.js';
import { oops } from './errlog.js';

const DAY = 86400000, FRESH = 14 * DAY, SLOTS = 12, IDX = 'indoorIdx', MIN_AREAS = 5, MAX_ZOOM = 21;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const M = 111320, distM = (a, b, c, d) => Math.hypot((a - c) * M, (b - d) * M * Math.cos(a * Math.PI / 180));
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');

// ------------------------------------------------------------------ Geometrie
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const line = (g) => (Array.isArray(g) ? g : []).filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180).map((p) => [p.lat, p.lon]);
const closed = (l) => l.length > 3 && same(l[0], l[l.length - 1]);
export function inRing(lat, lon, r) {
  let on = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [y, x] = r[i], [v, u] = r[j]; if (y > lat !== v > lat && lon < (u - x) * (lat - y) / (v - y) + x) on = !on; }
  return on;
}
/** Teilstücke einer Relation zu geschlossenen Ringen verbinden */
function rings(parts) {
  const open = parts.filter((l) => l.length > 1).map((l) => [...l]), out = [];
  while (open.length) {
    const r = open.shift();
    for (let hit = true; hit && !closed(r);) {
      hit = false;
      for (let i = 0; i < open.length; i++) { const o = open[i], end = r[r.length - 1]; if (same(o[0], end)) r.push(...o.slice(1)); else if (same(o[o.length - 1], end)) r.push(...o.reverse().slice(1)); else continue; open.splice(i, 1); hit = true; break; }
    }
    if (closed(r)) out.push(r);
  }
  return out;
}
/** Fläche eines Eintrags: [[außen, Loch, …], …] oder null */
function polys(e) {
  if (e.type === 'way') { const l = line(e.geometry); return closed(l) ? [[l]] : null; }
  if (e.type !== 'relation' || !Array.isArray(e.members)) return null;
  const by = (inner) => rings(e.members.filter((m) => m?.type === 'way' && (m.role === 'inner') === inner).map((m) => line(m.geometry)));
  const outer = by(false).map((r) => [r]); if (!outer.length) return null;
  for (const h of by(true)) (outer.find((o) => inRing(h[0][0], h[0][1], o[0])) || outer[0]).push(h);
  return outer;
}
const inPolys = (lat, lon, ps) => ps.some(([o, ...holes]) => inRing(lat, lon, o) && !holes.some((h) => inRing(lat, lon, h)));
function boxOf(ps) { let s = 90, w = 180, n = -90, e = -180; for (const [o] of ps) for (const [y, x] of o) { if (y < s) s = y; if (y > n) n = y; if (x < w) w = x; if (x > e) e = x; } return { s, w, n, e }; }
/** Fläche in m² und ein Punkt, der sicher im Raum liegt (bei L-förmigen Räumen läge der Schwerpunkt sonst im Nachbarladen) */
function middle(ps) {
  let best = 0, area = 0, c = null;
  for (const p of ps) {
    const r = p[0], k = Math.cos(r[0][0] * Math.PI / 180), [y0, x0] = r[0]; let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < r.length - 1; i++) { const x1 = (r[i][1] - x0) * k, y1 = r[i][0] - y0, x2 = (r[i + 1][1] - x0) * k, y2 = r[i + 1][0] - y0, f = x1 * y2 - x2 * y1; a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f; }
    const m2 = Math.abs(a / 2) * M * M; area += m2; if (m2 <= best || !a) continue; best = m2; c = [y0 + cy / (3 * a), x0 + cx / (3 * a) / k];
    if (!inPolys(c[0], c[1], [p])) c = widest(p, c) || c;
  }
  return { c: c || ps[0][0][0], area };
}
function widest(p, c) {   // breiteste Stelle auf einigen waagerechten Schnitten
  const b = boxOf([p]); let best = null, w = 0;
  for (let i = 1; i < 8; i++) {
    const y = b.s + (b.n - b.s) * i / 8, xs = []; for (const r of p) for (let j = 0; j < r.length - 1; j++) { const [y1, x1] = r[j], [y2, x2] = r[j + 1]; if (y1 > y !== y2 > y) xs.push(x1 + (x2 - x1) * (y - y1) / (y2 - y1)); }
    xs.sort((a, d) => a - d); for (let j = 0; j + 1 < xs.length; j += 2) if (xs[j + 1] - xs[j] > w) { w = xs[j + 1] - xs[j]; best = [y, (xs[j] + xs[j + 1]) / 2]; }
  }
  return best || c;
}

// ------------------------------------------------------------------ Auswertung
const FOOD = /^(restaurant|cafe|fast_food|bar|pub|biergarten|ice_cream|food_court|canteen)$/, WC = /^(toilets?|restroom|wc)$/;
function areaKind(t) {
  const r = t.room || '';
  if (t.indoor === 'level') return 'floor';
  if (t.railway === 'platform' || t.public_transport === 'platform') return 'platform';
  if (t.highway === 'elevator' || r === 'elevator' || t.elevator === 'yes') return 'lift';
  if (t.indoor === 'stairs' || /^stair/.test(r) || t.highway === 'steps' || t.stairs === 'yes') return 'stairs';
  if (WC.test(t.amenity || '') || WC.test(r)) return 'wc';
  if (t.shop === 'vacant' || (t['disused:shop'] && !t.shop)) return 'empty';
  if (FOOD.test(t.amenity || '')) return t.indoor === 'area' ? 'seats' : 'food';
  if (t.shop) return 'shop';
  if (t.indoor === 'corridor' || /^(corridor|hall|lobby|entrance)$/.test(r)) return 'corridor';
  if (t.indoor === 'area') return 'area';
  if (FOOD.test(r)) return 'food';
  if (r === 'shop') return 'shop';
  if (/^(storage|technical|machine|office|kitchen)/.test(r) || t.access === 'private') return 'service';
  return 'room';
}
const text = (v, n = 80) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
function cleanTags(t) { const out = {}; if (t && typeof t === 'object') for (const k of Object.keys(t).slice(0, 80)) if (typeof t[k] === 'string') out[k] = t[k].slice(0, 500); return out; }
// Was außer Läden und Räumen ein Symbol bekommt: [Symbol, Farbe, Bezeichnung]
const FACILITY = { lift: ['arrow-up-down', '#0891b2', 'Aufzug'], stairs: ['stairs', '#64748b', 'Treppe'], escalator: ['escalator', '#0891b2', 'Rolltreppe'], door: ['door-open', '#16a34a', 'Eingang'], wc: ['toilet', '#3b82f6', 'Toiletten'] };
const nameless = (t) => !t.name && !t.shop && !t.amenity && !t.tourism && !t.office && !t.healthcare && !t.leisure && !t.craft;

/** Antwort von OpenStreetMap → Plan. at: { lat, lon, osm? } – der angetippte Ort; der Plan umfasst das Gebäude, in dem er liegt. null: kein Innenplan vorhanden */
export function parsePlan(elements, at) {
  const E = (Array.isArray(elements) ? elements : []).filter((e) => e && typeof e === 'object' && /^(node|way|relation)$/.test(e.type) && Number.isFinite(e.id)).map((e) => ({ e, id: `${e.type}/${e.id}`, t: cleanTags(e.tags) }));
  for (let i = E.length - 1; i >= 0; i--) if (E[i].e.type === 'relation' && !Array.isArray(E[i].e.members)) E.splice(i, 1);   // kommt weiter hinten noch einmal, dann mit Umriss
  // Das Gebäude: das angetippte selbst, sonst das kleinste mit Namen, in dem der Ort liegt
  const houses = E.filter((x) => (x.t.building && x.t.name) || x.t.shop === 'mall').map((x) => ({ ...x, ps: polys(x.e) })).filter((x) => x.ps).map((x) => ({ ...x, m: middle(x.ps) }));
  const inside = houses.filter((x) => inPolys(at.lat, at.lon, x.ps)).sort((a, b) => a.m.area - b.m.area);
  const own = houses.find((x) => x.id === at.osm) || inside.find((x) => x.m.area > 1500) || inside[0] || null;
  // Bahnsteige, Treppen und Gänge eines Bahnhofs reichen unter den Straßen weit über das Gebäude hinaus
  const rail = !!at.rail || own?.t.building === 'train_station', part = (t) => rail && !t.shop && !t.amenity && !t.name && (t.indoor || t.highway || t.railway === 'platform' || t.public_transport === 'platform');
  const near = (lat, lon, t = null) => (own ? inPolys(lat, lon, own.ps) || (t && part(t) && distM(lat, lon, at.lat, at.lon) < 260) : distM(lat, lon, at.lat, at.lon) < 260);
  const areas = [], walls = [], pts = [], stairs = [], ids = new Set(), refs = new Map(); let houseBox = null;
  if (own) { ids.add(own.id); houseBox = boxOf(own.ps); }
  for (const { e, id, t } of E) {
    if (own?.id === id || (t.building && !t.indoor && !t.level)) continue;
    const lv = levelsOf(t);
    if (e.type === 'node') {
      if (!Number.isFinite(e.lat) || !Number.isFinite(e.lon) || !near(e.lat, e.lon, t)) { if (!(t.entrance && own && Number.isFinite(e.lat) && atEdge(e.lat, e.lon, own.ps))) continue; }
      if (t.entrance || t.door || t.indoor === 'door') { if (/^(main|yes|entrance|shop)$/.test(t.entrance || '') && t.access !== 'private' && own && atEdge(e.lat, e.lon, own.ps)) pts.push({ id, lat: e.lat, lon: e.lon, lv: lv.length ? lv : [0], kind: 'door', t }); continue; }
      if (t.highway === 'elevator') { pts.push({ id, lat: e.lat, lon: e.lon, lv, kind: 'lift', t }); continue; }
      if (!lv.length || !(classifyAll(t).some((l) => LAYER_BY_ID[l]) || t.name) || t.railway || /^(parking_entrance|parking|bicycle_parking)$/.test(t.amenity || '') || t.public_transport || t.shop === 'vacant') continue;
      pts.push({ id, lat: e.lat, lon: e.lon, lv, kind: 'poi', t }); continue;
    }
    const ps = polys(e), l = ps ? null : line(e.geometry), mid = ps ? middle(ps) : l?.length ? { c: l[l.length >> 1], area: 0 } : null;
    if (!mid || !near(mid.c[0], mid.c[1], t)) { if (!ps || !own || !ps[0][0].some(([y, x]) => near(y, x)) || !t.indoor) continue; }
    if (t.indoor === 'level') for (const x of lv) { const r = text(t['level:ref'] || t.name, 24); if (r) refs.set(x, r); }
    if (t.highway === 'steps' && !(ps && t.area === 'yes')) { const g = ps ? ps[0][0] : l; if (g.length > 1) stairs.push({ id, g, lv, kind: t.conveying && t.conveying !== 'no' ? 'escalator' : 'stairs', c: g[g.length >> 1], t }); continue; }
    if (t.indoor === 'wall' || t.barrier === 'wall') { const g = ps ? ps[0][0] : l; if (g?.length > 1) walls.push({ g, lv }); continue; }
    if (!ps || t.indoor === 'no' || (t.highway && t.highway !== 'elevator' && t.area !== 'yes' && !t.indoor) || (!t.indoor && !t.room && t.railway !== 'platform' && t.public_transport !== 'platform' && !t.shop && !t.amenity) || t.landuse || /^(parking|bicycle_parking)$/.test(t.amenity || '')) continue;
    if (t.highway && !/^(elevator|pedestrian|steps|corridor|footway)$/.test(t.highway)) continue;
    areas.push({ id, ps, c: mid.c, area: mid.area, lv, kind: areaKind(t), t, d: Math.sqrt(Math.max(1, mid.area)) });
  }
  const real = areas.filter((a) => a.lv.length && a.kind !== 'floor' && a.kind !== 'platform');
  if (real.length < MIN_AREAS) return null;
  // Läden, die nur als Punkt in einem namenlosen Raum eingetragen sind: Der Raum übernimmt die Angaben
  const free = new Map();
  for (const p of pts) {
    if (p.kind !== 'poi') continue;
    const room = areas.find((a) => a.lv.some((x) => p.lv.includes(x)) && !/^(floor|corridor|platform)$/.test(a.kind) && inPolys(p.lat, p.lon, a.ps)); if (!room) continue;
    if (room.t.name && norm(room.t.name) === norm(p.t.name)) { p.drop = true; ids.add(p.id); } else if (nameless(room.t)) { const l = free.get(room) || []; l.push(p); free.set(room, l); }
  }
  for (const [room, l] of free) if (l.length === 1) { const p = l[0]; p.drop = true; ids.add(p.id); room.poi = p.id; room.t = { ...room.t, ...p.t }; room.lv = [...new Set([...room.lv, ...p.lv])].sort((a, b) => a - b); room.kind = areaKind({ ...room.t, indoor: 'room' }); }
  const levels = [...new Set(real.flatMap((a) => a.lv))].sort((a, b) => a - b); if (levels.length > 60) return null;
  for (const x of [...areas, ...pts, ...stairs]) ids.add(x.id);
  const has = (x) => x.lv.some((l) => levels.includes(l)), box = houseBox || boxOf(real.map((a) => a.ps[0]));
  return { id: own?.id || `${at.lat.toFixed(4)},${at.lon.toFixed(4)}`, name: text(own?.t.name) || text(at.name) || 'Gebäude', house: own?.ps || null, box, levels, refs, ids,
    areas: areas.filter(has), walls: walls.filter(has), stairs: stairs.filter(has), pts: pts.filter((p) => !p.drop && has(p)) };
}
// Eingänge liegen genau auf der Außenwand
function atEdge(lat, lon, ps) {
  const k = Math.cos(lat * Math.PI / 180);
  for (const p of ps) for (const r of p) for (let i = 0; i < r.length - 1; i++) {
    const ax = (r[i][1] - lon) * k * M, ay = (r[i][0] - lat) * M, bx = (r[i + 1][1] - lon) * k * M, by = (r[i + 1][0] - lat) * M, dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy, u = q ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / q)) : 0;
    if (Math.hypot(ax + u * dx, ay + u * dy) < 2.5) return true;
  }
  return false;
}
/** Ort für die Detailansicht der App */
function placeOf(x) {
  const osm = x.poi || x.id, layer = classifyAll(x.t).find((l) => LAYER_BY_ID[l]) || 'services';
  return { id: osm, osmIds: [osm], layer, lat: x.c ? x.c[0] : x.lat, lon: x.c ? x.c[1] : x.lon, tags: { ...x.t, level: x.lv.join(';') } };
}
/** Alles mit Namen oder Zweck, für Verzeichnis und Suche */
export function entriesOf(plan) {
  if (plan.entries) return plan.entries;
  const out = [];
  for (const x of [...plan.areas, ...plan.pts]) {
    if (/^(floor|corridor|platform|empty|door|lift|stairs|seats)$/.test(x.kind)) continue;
    const wc = x.kind === 'wc'; if (!x.t.name && !wc && nameless(x.t)) continue;
    const place = placeOf(x), kind = kindLabel(x.t), def = LAYER_BY_ID[place.layer];
    out.push({ x, place, title: x.t.name || (wc ? 'Toiletten' : x.t.brand || kind), kind: kind === 'Ort' ? '' : kind.replace(/^Geschäft: /, ''), glyph: wc ? 'toilet' : glyphForTags(x.t, place.layer), color: wc ? FACILITY.wc[1] : def?.color || '#64748b', where: x.lv.map((l) => levelName(l, plan.refs)).join(' und '), lat: place.lat, lon: place.lon });
  }
  // Zwei Einträge mit gleichem Namen nah beieinander (zwei Räume eines Ladens): im Verzeichnis einmal, auf der Karte beide
  for (const [i, x] of out.entries()) x.twin = out.some((y, j) => j < i && y.title === x.title && y.where === x.where && distM(x.lat, x.lon, y.lat, y.lon) < 60);
  return (plan.entries = out.sort((a, b) => (b.x.kind === 'wc') - (a.x.kind === 'wc') || a.title.localeCompare(b.title, 'de')));
}

// ------------------------------------------------------------------ Laden (Overpass, zwei Wochen gespeichert)
const query = (b) => { const x = [b.s, b.w, b.n, b.e].map((v) => v.toFixed(5)).join(','); return `[out:json][timeout:25];(nwr["indoor"](${x});nwr["level"](${x});node["highway"="elevator"](${x});node["entrance"](${x});wr["building"]["name"](${x});wr["shop"="mall"](${x}););out tags geom 5000;rel._;out geom 80;`; };
const around = (lat, lon, r) => { const dy = r / M, dx = dy / Math.cos(lat * Math.PI / 180); return { s: lat - dy, w: lon - dx, n: lat + dy, e: lon + dx }; };
const radius = (t) => (t.aeroway ? 480 : t.railway || t.public_transport || t.amenity ? 300 : t.shop === 'mall' || t.building ? 240 : 170);
const inBox = (b, lat, lon, pad = 0) => lat >= b.s - pad && lat <= b.n + pad && lon >= b.w - pad && lon <= b.e + pad;
function readIdx() { try { const v = JSON.parse(localStorage.getItem(IDX) || '[]'); return Array.isArray(v) ? v.filter((x) => x && Number.isFinite(x.t) && x.b) : []; } catch ($e) { oops($e); return []; } }
function writeIdx(l) { try { localStorage.setItem(IDX, JSON.stringify(l)); } catch ($e) { oops($e); /* voll: gilt bis zum Beenden */ } }
const mem = new Map(), running = new Map(); let partial = null;   // Pläne dieser Sitzung; laufende Abfragen; zuletzt nur teilweise geladener Plan
const covers = (plan, at) => plan.id === at.osm || (plan.house ? inPolys(at.lat, at.lon, plan.house) : inBox(plan.box, at.lat, at.lon));
/** Schon bekannt? → { plan } (plan: null = hier gibt es keinen) oder null */
async function known(at, maxAge) {
  for (const p of mem.values()) if (covers(p, at)) return { plan: p };
  const l = readIdx(), now = Date.now();
  for (const x of l.filter((y) => (y.id && y.id === at.osm) || inBox(y.b, at.lat, at.lon)).sort((a, b) => (b.id ? 1 : 0) - (a.id ? 1 : 0))) {
    if (now - x.t > maxAge || x.t > now + DAY) continue;
    if (!x.id) { if (distM((x.b.s + x.b.n) / 2, (x.b.w + x.b.e) / 2, at.lat, at.lon) < 60) return { plan: null }; continue; }
    const rec = await findGeneric('indoor' + x.slot, x.b, Infinity).catch(($e) => (oops($e), null)), plan = rec && rec.items.length && parsePlan(rec.items, x.at || at);
    if (plan && covers(plan, at)) { mem.set(plan.id, plan); return { plan }; }
  }
  return null;
}
function remember(at, plan, items, box) {
  let l = readIdx().filter((x) => !(plan ? x.id === plan.id : !x.id && distM((x.b.s + x.b.n) / 2, (x.b.w + x.b.e) / 2, at.lat, at.lon) < 60)); const now = Date.now();
  if (!plan) { const none = l.filter((x) => !x.id).sort((a, b) => b.t - a.t).slice(0, 80); writeIdx([...l.filter((x) => x.id), ...none, { b: box, t: now }]); return; }
  mem.set(plan.id, plan); while (mem.size > 4) mem.delete(mem.keys().next().value);
  const have = l.filter((x) => x.id).sort((a, b) => b.t - a.t), used = new Set(have.map((x) => x.slot)); let slot = 0; while (used.has(slot) && slot < SLOTS) slot++;
  if (slot >= SLOTS) { const old = have.pop(); slot = old.slot; l = l.filter((x) => x !== old); }
  saveGeneric('indoor' + slot, plan.box, items).then(() => writeIdx([...l, { id: plan.id, slot, b: plan.box, at: { lat: at.lat, lon: at.lon, osm: at.osm, name: at.name, rail: at.rail }, t: now }])).catch(($e) => { oops($e); });
}
/** Plan zu einem Ort holen. Ergebnis: Plan, null (es gibt keinen) – oder Fehler (gerade nicht abrufbar) */
export async function loadPlan(p, server) {
  const at = { lat: p.lat, lon: p.lon, name: p.tags?.name, rail: !!(p.tags?.railway || p.tags?.public_transport), osm: (p.osmIds || []).find((x) => !x.startsWith('node/')) || p.id }, k = await known(at, FRESH); if (k) return k.plan;
  const key = `${at.lat.toFixed(3)},${at.lon.toFixed(3)}`; if (running.has(key)) return running.get(key);
  const run = (async () => {
    try {
      let box = around(at.lat, at.lon, radius(p.tags || {})), j = await overpass(query(box), { server, timeoutMs: 30000, patience: 7000 }), plan = parsePlan(j?.elements, at);
      const b = plan?.box, pad = 0.0002;   // Gebäude ragt über den abgefragten Ausschnitt hinaus: einmal in voller Größe holen
      if (b && plan.house && (b.s < box.s || b.n > box.n || b.w < box.w || b.e > box.e) && distM(b.s, b.w, b.n, b.e) < 2200) {
        const all = { s: b.s - pad, w: b.w - pad, n: b.n + pad, e: b.e + pad }, more = await overpass(query(all), { server, timeoutMs: 30000, patience: 7000 }).catch(($e) => (oops($e), null));
        // Rest gerade nicht abrufbar: ein gespeicherter ganzer Plan, sonst dieser Teil – ohne ihn zu speichern, damit es das nächste Öffnen wieder versucht
        if (!more) return (await known(at, 400 * DAY))?.plan || (partial = plan);
        const full = parsePlan(more.elements, at); if (full) { plan = full; j = more; box = all; }
      }
      remember(at, plan, plan ? j.elements.filter((e) => e && plan.ids.has(`${e.type}/${e.id}`) || e?.tags?.indoor === 'wall') : [], box); return plan;
    } catch (e) { oops(e); const old = await known(at, 400 * DAY); if (old?.plan) return old.plan; if (partial && covers(partial, at)) return partial; throw e; }
  })().finally(() => running.delete(key));
  running.set(key, run); return run;
}

// ------------------------------------------------------------------ Darstellung
const TONES = {
  light: { floor: '#e7e2d8', walk: '#fcfaf5', room: '#d9d3c7', line: '#8f8778', wall: '#5b5449', ink: '#1f2430', halo: 'rgba(255,255,255,.92)', a: 0.3 },
  dark: { floor: '#141924', walk: '#2b3446', room: '#1f2736', line: '#566278', wall: '#8b97ad', ink: '#eef2f8', halo: 'rgba(10,13,20,.9)', a: 0.34 },
  neon: { floor: '#07080a', walk: '#151a21', room: '#0d1015', line: '#3b4654', wall: '#6d7a8c', ink: '#e8e6e3', halo: 'rgba(7,8,10,.95)', a: 0.2 },
};
const HUE = { shop: '#8b5cf6', food: '#f97316', seats: '#f97316', wc: '#3b82f6', lift: '#0891b2', stairs: '#64748b', platform: '#059669' };
const look = () => { const d = document.documentElement.dataset; return d.style === 'neon' ? 'neon' : d.theme === 'light' ? 'light' : 'dark'; };
let tone = TONES.dark, neon = false;
// Name höchstens zweizeilig unter dem Symbol, aber nur, wenn er in den Raum passt
const meas = document.createElement('canvas').getContext('2d'), FONT = 'px system-ui, -apple-system, Roboto, sans-serif', widths = new Map();
const wide = (s) => { let w = widths.get(s); if (w == null) { meas.font = '600 11' + FONT; w = meas.measureText(s).width; if (widths.size > 3000) widths.clear(); widths.set(s, w); } return w; };
function wrap(s) {
  const w = s.split(/\s+/); if (w.length < 2 || wide(s) < 60) return [s];
  let best = [s], bw = wide(s); for (let i = 1; i < w.length; i++) { const l = [w.slice(0, i).join(' '), w.slice(i).join(' ')], x = Math.max(wide(l[0]), wide(l[1])); if (x < bw) { bw = x; best = l; } } return best;
}
const RoomMarker = IconMarker.extend({
  /** Größe des Raums auf dem Bildschirm in Pixeln */
  _room() { const o = this.options; return o.d * 256 * 2 ** this._map._zoom / (40075016.7 * Math.cos(this._latlng.lat * Math.PI / 180)); },
  px() { return Math.max(8, Math.min(this.options.max || 28, this._map ? this._room() * 0.62 : 20)) * (this.isSel() ? 1.2 : 1); },
  /** Schrift: in großen Räumen etwas größer */
  _font() { return this._room() > 110 ? 13 : 11; },
  _tw() { return this.options.tw * this._font() / 11; },
  _fits() { const o = this.options; if (!o.text || !this._map) return false; o.wrapped ||= wrap(o.text); o.tw ??= Math.max(...o.wrapped.map(wide)); return this.isSel() || this._tw() < this._room() * 1.25; },
  _lines() { return this._fits() && (!this.options.hush || this.isSel()) ? this.options.wrapped : null; },
  _updateBounds() {
    IconMarker.prototype._updateBounds.call(this); const l = this._pxBounds && this._lines(); if (!l) return;
    const p = this._point, d = Math.max(this._tw() / 2, this.px() / 2 + 14 * l.length) + 6; this._pxBounds.extend(L.point(p.x - d, p.y - d)); this._pxBounds.extend(L.point(p.x + d, p.y + d));
  },
  _paint(ctx) {
    IconMarker.prototype._paint.call(this, ctx); const l = this._lines(); if (!l) return;
    const rad = this._map._bearing || 0, s = this.px(); ctx.save(); ctx.translate(this._point.x, this._point.y); if (rad) ctx.rotate(-rad);
    const f = this._font(); ctx.font = `600 ${f}${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = tone.halo; ctx.fillStyle = tone.ink;
    l.forEach((x, i) => { const y = s / 2 + 2 + i * (f + 1); ctx.strokeText(x, 0, y); ctx.fillText(x, 0, y); }); ctx.restore();
  },
});

/**
 * ctx: { map, renderer, server(), openPlace(p), list(titel, einträge), toast, changed(), busy(), box: Element für die Leiste }
 */
export function createIndoor(ctx) {
  const { map } = ctx; let plan = null, level = 0, canvas = null, focus = null, zoom0 = 19;
  const shapes = L.layerGroup(), marks = L.layerGroup(), bar = document.createElement('div'), lifts = document.createElement('div');
  bar.id = 'inBar'; lifts.id = 'inFloors'; bar.className = lifts.className = 'hidden'; lifts.setAttribute('role', 'group'); lifts.setAttribute('aria-label', 'Etage'); document.body.append(lifts, bar);
  // Beim Plan darf man weiter heran als die Kartenbilder reichen: Sie werden so lange nur vergrößert
  const stretched = new Map();
  function stretch(l) { if (!plan || !(l instanceof L.GridLayer) || stretched.has(l) || !(l.options.maxZoom >= 19 && l.options.maxZoom < MAX_ZOOM)) return; stretched.set(l, [l.options.maxZoom, l.options.maxNativeZoom]); l.options.maxNativeZoom = Math.min(l.options.maxNativeZoom ?? 99, l.options.maxZoom); l.options.maxZoom = MAX_ZOOM; }
  const onAdd = (e) => stretch(e.layer);
  function relax() { for (const [l, [a, b]] of stretched) { l.options.maxZoom = a; if (b == null) delete l.options.maxNativeZoom; else l.options.maxNativeZoom = b; } stretched.clear(); }

  const at = (x) => x.lv.includes(level);
  function style(k, sel) {
    const c = HUE[k], fill = k === 'corridor' || k === 'area' ? tone.walk : k === 'floor' ? tone.floor : tone.room;
    return { fill, tint: c && k !== 'floor' ? (neon ? neonColor(c) : c) : null, line: sel ? (neon ? '#FCEE0A' : '#facc15') : c && k !== 'stairs' ? (neon ? neonColor(c) : c) : tone.line, w: sel ? 3 : k === 'corridor' || k === 'floor' ? 0.6 : 1.1 };
  }
  function poly(ps, o) { L.polygon(ps, { renderer: canvas, interactive: false, smoothFactor: 0.3, ...o }).addTo(shapes); }
  const ORDER = { floor: 0, corridor: 1, platform: 2, area: 3, seats: 4 }, rank = (a) => ORDER[a.kind] ?? 5;
  function draw() {
    if (!plan) return;
    const mode = look(); neon = mode === 'neon'; tone = TONES[mode]; shapes.clearLayers(); marks.clearLayers();
    if (plan.house) poly(plan.house, { fillColor: tone.floor, fillOpacity: 0.97, color: tone.wall, weight: 2, opacity: 1 });
    for (const a of plan.areas.filter(at).sort((a, b) => rank(a) - rank(b) || b.area - a.area)) {
      const s = style(a.kind, focus === (a.poi || a.id));
      poly(a.ps, { fillColor: s.fill, fillOpacity: 1, color: s.line, weight: s.w, opacity: neon ? 0.85 : 0.75 });
      if (s.tint) poly(a.ps, { stroke: false, fillColor: s.tint, fillOpacity: tone.a });
    }
    for (const w of plan.walls) if (at(w)) L.polyline(w.g, { renderer: canvas, interactive: false, color: tone.wall, weight: 1.6, opacity: 0.9, smoothFactor: 0.3 }).addTo(shapes);
    for (const s of plan.stairs) if (at(s)) { const c = s.kind === 'escalator' ? (neon ? neonColor(FACILITY.escalator[1]) : FACILITY.escalator[1]) : tone.wall; L.polyline(s.g, { renderer: canvas, interactive: false, color: c, weight: 5, opacity: 0.9, dashArray: '2 3', lineCap: 'butt', smoothFactor: 0.3 }).addTo(shapes); }
    for (const e of entriesOf(plan)) if (at(e.x)) sign(e.lat, e.lon, { glyph: e.glyph, color: e.color, d: e.x.d || 9, text: e.x.kind === 'wc' && !e.x.t.name ? '' : e.title, key: 'place:' + e.place.id, ...(ctx.fav(e.place) ? { fav: true, ring: 'mark' } : {}) }, () => pick(e));
    for (const p of [...plan.pts, ...plan.areas]) { const f = FACILITY[p.kind]; if (!f || p.kind === 'wc' || !at(p)) continue; const c = p.c || [p.lat, p.lon]; sign(c[0], c[1], { glyph: f[0], color: f[1], d: p.kind === 'door' ? 5 : Math.min(9, p.d || 7), max: 22, key: 'in:' + p.id }, () => tell(p.kind, p)); }
    const near = [];   // Treppen liegen oft zu mehreren nebeneinander: ein Symbol genügt
    for (const s of plan.stairs) if (at(s) && !near.some((n) => n[2] === s.kind && distM(n[0], n[1], s.c[0], s.c[1]) < 6)) { near.push([...s.c, s.kind]); const f = FACILITY[s.kind]; sign(s.c[0], s.c[1], { glyph: f[0], color: f[1], d: 6, max: 20, key: 'in:' + s.id }, () => tell(s.kind, s)); }
    arrange();
  }
  /** Namen, die sich überdecken würden, weglassen: große Räume zuerst. Näher heran erscheinen sie */
  function arrange() {
    if (!plan) return; const all = [], icons = []; marks.eachLayer((m) => { if (!m._map) return; const p = map.latLngToContainerPoint(m._latlng), r = m.px() / 2; icons.push([p.x - r, p.y - r, p.x + r, p.y + r, m]); if (m._fits()) all.push([m, p, r]); });
    const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], put = [];
    for (const [m, p, r] of all.sort((a, b) => b[0].isSel() - a[0].isSel() || b[0].options.d - a[0].options.d)) {
      const w = m._tw() / 2, t = p.y + r + 1, box = [p.x - w, t, p.x + w, t + m.options.wrapped.length * (m._font() + 1)], no = !m.isSel() && (put.some((x) => hit(box, x)) || icons.some((x) => x[4] !== m && hit(box, x))); if (!no) put.push(box);
      if (!!m.options.hush !== no) { m.options.hush = no; m._project(); m.redraw(); }
    }
  }
  function sign(lat, lon, o, tap) { new RoomMarker([lat, lon], { renderer: ctx.renderer, size: 28, ...o, glyph: iconName(o.glyph) }).on('click', (ev) => { L.DomEvent.stop(ev); tap(); }).addTo(marks); }
  /** Favoriten haben sich geändert */
  const refresh = () => { if (plan) draw(); };
  function tell(kind, x) { const l = x.lv.filter((v) => plan.levels.includes(v) || x.lv.length > 1); ctx.toast(`${FACILITY[kind][2]}${x.t.name && kind === 'door' ? ` „${x.t.name}“` : ''}${kind !== 'door' && l.length > 1 ? `: ${l.map((v) => levelName(v, plan.refs)).join(' – ')}` : ''}${kind === 'lift' && x.t.wheelchair === 'yes' ? ' (für Rollstühle)' : ''}`); }
  function pick(e) { focus = e.place.id; draw(); ctx.openPlace(e.place); reveal(e.lat, e.lon); }

  function drawBar() {
    bar.classList.toggle('hidden', !plan); lifts.classList.toggle('hidden', !plan || plan.levels.length < 2); document.body.classList.toggle('indoor-on', !!plan); if (!plan) return;
    bar.innerHTML = `<div class="t"><b>${esc(plan.name)}</b><small>${esc(levelName(level, plan.refs))}</small></div><button type="button" data-in="list" aria-label="Verzeichnis: alle Läden und Räume">${ctx.icon('list')}<span>Verzeichnis</span></button><button type="button" data-in="x" aria-label="Innenplan schließen">${ctx.icon('x')}</button>`;
    lifts.innerHTML = [...plan.levels].reverse().map((l) => `<button type="button" data-lv="${l}" class="${l === level ? 'on' : ''}" aria-pressed="${l === level}" aria-label="${esc(levelName(l, plan.refs))}">${esc(levelShort(l, plan.refs))}</button>`).join('');
    lifts.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }
  function setLevel(l) { if (!plan || !plan.levels.includes(l)) return; level = l; draw(); drawBar(); }
  lifts.addEventListener('click', (e) => { const b = e.target.closest('[data-lv]'); if (!b) return; focus = null; ctx.closeDetail(); setLevel(+b.dataset.lv); });
  bar.addEventListener('click', (e) => { const b = e.target.closest('[data-in]'); if (!b) return; if (b.dataset.in === 'x') close(); else directory(); });
  for (const el of [bar, lifts]) L.DomEvent.disableClickPropagation(el).disableScrollPropagation(el);

  function directory() { const p = plan, l = entriesOf(p).filter((e) => !e.twin); if (!l.length) { ctx.toast('In OpenStreetMap sind hier noch keine Namen eingetragen'); return; } ctx.list(p.name, l.map((e) => ({ title: e.title, sub: [e.where, e.kind !== e.title ? e.kind : ''].filter(Boolean).join(' · '), glyph: e.glyph, color: e.color, open: () => goTo(p, e) }))); }
  /** Karte so verschieben, dass die Stelle neben bzw. über dem offenen Detailfenster liegt. z fehlt: nur, wenn sie verdeckt ist */
  function reveal(lat, lon, z) {
    const s = map.getSize(), sh = ctx.sheet(), side = sh.w < s.x * 0.8, x = side ? (s.x - sh.w) / 2 : s.x / 2, y = side ? s.y / 2 : Math.min(s.y / 2, Math.max(95, (s.y - sh.h + 75) / 2)), b = map._bearing || 0;
    if (z == null) { const p = map.latLngToContainerPoint([lat, lon]); if (side ? p.x < s.x - sh.w - 14 : p.y < s.y - sh.h - 14) return; z = map.getZoom(); }
    const dx = s.x / 2 - x, dy = s.y / 2 - y; map.setView(map.unproject(map.project([lat, lon], z).add(L.point(dx * Math.cos(b) + dy * Math.sin(b), dy * Math.cos(b) - dx * Math.sin(b))), z), z, { animate: true });
  }
  /** Karte so stellen, dass der Eintrag über dem Detailfenster sichtbar ist */
  function goTo(p, e) {
    if (plan !== p) open(p, { fit: false }); const x = e.x; if (!x.lv.includes(level)) { const l = x.lv.find((v) => p.levels.includes(v)); if (l != null) level = l; } focus = e.place.id; draw(); drawBar();
    ctx.openPlace(e.place); reveal(e.lat, e.lon, Math.max(19, Math.min(20, map.getZoom())));
  }
  /** Ganzes Gebäude so groß wie möglich ins Bild; ein schmaler Rand darf unter die Knöpfe reichen */
  function fit(b) {
    const s = map.getSize(), r = map._bearing || 0, c = [(b.s + b.n) / 2, (b.w + b.e) / 2]; let z = 20;
    for (; z > 15; z--) { const p = map.project([b.n, b.e], z).subtract(map.project([b.s, b.w], z)), w = Math.abs(p.x), h = Math.abs(p.y), C = Math.abs(Math.cos(r)), D = Math.abs(Math.sin(r)); if (w * C + h * D <= s.x * 1.04 && w * D + h * C <= s.y * 1.04) break; }
    map.setView(c, z, { animate: true });
  }
  /** Plan öffnen. o: { place – Ort, von dem aus geöffnet wurde; fit: false = Kartenausschnitt behalten } */
  function open(p, o = {}) {
    if (!p) return; if (plan && plan !== p) close(true);
    if (!plan) {
      plan = p; zoom0 = map.options.maxZoom ?? 19; map.setMaxZoom(MAX_ZOOM); map.eachLayer(stretch); map.on('layeradd', onAdd);
      const pane = map.getPane('indoorPane') || map.createPane('indoorPane', map.getPane('rotatePane') || undefined); pane.style.zIndex = 350; pane.style.pointerEvents = 'none';
      canvas ||= L.canvas({ padding: 0.3, pane: 'indoorPane' }); shapes.addTo(map); marks.addTo(map);
    }
    const id = o.place?.osmIds?.[0] || o.place?.id, e = id && entriesOf(p).find((x) => x.place.id === id || x.x.id === id), want = e ? e.x.lv : o.place && o.place.osmIds?.[0] !== p.id ? levelsOf(o.place.tags || {}) : [];
    level = want.find((l) => p.levels.includes(l)) ?? (p.levels.includes(0) ? 0 : p.levels.find((l) => l > 0) ?? p.levels[p.levels.length - 1]); focus = null;
    if (e) { draw(); drawBar(); ctx.changed(); goTo(p, e); return; }
    draw(); drawBar(); ctx.changed(); if (o.fit !== false) fit(p.box);
  }
  function close(swap) {
    if (!plan) return; plan = null; focus = null; map.off('layeradd', onAdd); shapes.remove(); marks.remove(); shapes.clearLayers(); marks.clearLayers(); canvas?.remove();
    if (!swap && map.getZoom() > zoom0) map.setZoom(zoom0, { animate: false }); relax(); map.setMaxZoom(zoom0); drawBar(); if (!swap) ctx.changed();
  }
  // Weit weg oder weit herausgezoomt: Der Plan stört dann nur noch
  function away() { if (!plan) return; const b = plan.box, c = map.getCenter(), pad = 0.006; if (map.getZoom() < 15 || !inBox(b, c.lat, c.lng, pad)) close(); }
  return {
    open, close, goTo, directory, setLevel, away, arrange, refresh, redraw: draw, on: () => !!plan, plan: () => plan, level: () => level, canvas: () => (plan ? canvas : null), max: () => (plan ? MAX_ZOOM : 19),
    /** Diesen Ort zeigt der Plan selbst auf seiner Etage */
    hides: (p) => !!plan && !!(p.osmIds || [p.id]).some((x) => plan.ids.has(x)),
    /** Steht dieser Ort im Plan? */
    has: (p, x) => (x.osmIds || [x.id]).some((id) => p.ids.has(id)),
    unfocus() { if (focus) { focus = null; draw(); } },
    /** Tippen in den Plan (nicht auf ein Symbol): ganzer Raum reagiert */
    tap(lat, lon) {
      if (!plan) return false;
      const a = plan.areas.filter((x) => at(x) && rank(x) === 5 && inPolys(lat, lon, x.ps)).sort((x, y) => x.area - y.area)[0]; if (!a) return false;
      const e = entriesOf(plan).find((x) => x.x === a); if (e) { pick(e); return true; }
      if (FACILITY[a.kind]) { tell(a.kind, a); return true; }
      ctx.toast(a.kind === 'empty' ? 'Dieser Laden steht laut OpenStreetMap leer' : 'Für diesen Raum ist in OpenStreetMap noch kein Name eingetragen'); return true;
    },
    /** Treffer für die Suche: alle Pläne dieser Sitzung */
    all: () => [...mem.values()].flatMap((p) => entriesOf(p).filter((e) => e.x.t.name && !e.twin).map((e) => ({ plan: p, e }))),
    load: (p) => loadPlan(p, ctx.server()),
    /** Kennt die App zu dieser Stelle schon einen Plan? */
    known: async (p) => (await known({ lat: p.lat, lon: p.lon, osm: (p.osmIds || []).find((x) => !x.startsWith('node/')) || p.id }, 400 * DAY))?.plan || null,
  };
}
