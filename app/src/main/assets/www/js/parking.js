// Parken am Ziel: Parkhäuser und Parkplätze in Laufweite – mit freien Plätzen, wo Städte sie melden, sonst aus OpenStreetMap
import { overpass } from './overpass.js';
import { loadParkingLive } from './envdata.js';
import { parkSites } from './opendata.js';
import { settings } from './settings.js';
import { oops } from './errlog.js';

const R = 900, WALK = 75;   // Umkreis in m, Gehtempo in m/min
const num = (v) => { const x = parseInt(v, 10); return Number.isFinite(x) && x > 0 ? x : null; };
const meters = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));
const KIND = { 'multi-storey': 'Parkhaus', underground: 'Tiefgarage', rooftop: 'Parkdeck', surface: 'Parkplatz' };

export function osmParking(els) {
  const out = [];
  for (const e of Array.isArray(els) ? els : []) {
    const t = e?.tags || {}, lat = e?.lat ?? e?.center?.lat, lon = e?.lon ?? e?.center?.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || t.amenity !== 'parking') continue;
    const kind = KIND[t.parking] || 'Parkplatz', max = /^(\d+)\s*(h|hours?|min|minutes?)/i.exec(t.maxstay || '');
    out.push({ id: `osm:${e.type}/${e.id}`, lat, lon, name: String(t.name || '').slice(0, 80) || kind, kind, free: null, total: num(t.capacity), fee: t.fee === 'yes' ? true : t.fee === 'no' ? false : null, stay: max ? `höchstens ${max[1]} ${/^h/i.test(max[2]) ? 'h' : 'min'}` : '', named: !!t.name });
  }
  return out;
}
/** Listen (beste Quelle zuerst) zusammenführen, nach Fußweg und freien Plätzen ordnen */
export function rankParking(to, lists, max = 8) {
  const all = [];
  for (const x of lists.flat()) {
    if (x.shut) { all.push(x); continue; }   // geschlossen: verdeckt den Eintrag aus anderen Quellen, wird aber nicht vorgeschlagen
    if (!all.some((o) => meters(o, x) < (o.kind === 'Parkplatz' && x.kind === 'Parkplatz' ? 35 : 60))) all.push(x);
  }
  return all.filter((x) => !x.shut).map((x) => {
    const walkM = meters(to, x) * 1.3, min = Math.max(1, Math.round(walkM / WALK));
    // wenig frei = schlecht, gemeldete freie Plätze = verlässlich
    const pen = x.free == null ? (x.named || x.total ? 1 : 2.5) : x.free <= 3 ? 15 : x.total && x.free / x.total < 0.05 ? 5 : -2;
    return { ...x, walkM, min, score: walkM / WALK + pen };
  }).filter((x) => x.walkM < R * 1.3).sort((a, b) => a.score - b.score).slice(0, max);
}
/** onPart(list) meldet, was schon da ist (freie Plätze kommen meist vor OpenStreetMap) */
export async function findParking(to, { signal, onPart } = {}) {
  const d = R / 111320, k = d / Math.cos(to.lat * Math.PI / 180), box = { s: to.lat - d, n: to.lat + d, w: to.lon - k, e: to.lon + k };
  const got = { live: [], sites: [], osm: [] }; let okN = 0, open = 3;
  const rank = () => rankParking(to, [got.live, got.sites, got.osm]);
  const done = (key) => (v) => { got[key] = v; okN++; };
  const end = () => { open--; if (open && !signal?.aborted) { const l = rank(); if (l.length) onPart?.(l); } };
  const q = `[out:json][timeout:20];nwr["amenity"="parking"]["access"!~"^(private|no|customers|permit|residents|employees|delivery|military)$"]["parking"!~"^(street_side|lane|on_kerb|half_on_kerb|shoulder|layby|carports|garage_boxes|sheds)$"](around:${R},${to.lat.toFixed(5)},${to.lon.toFixed(5)});out center tags 200;`;
  await Promise.all([
    loadParkingLive(box, 14).then((r) => r.items.filter((x) => x.park).map((x) => ({ id: x.id, lat: x.lat, lon: x.lon, name: x.title, kind: x.park.kind || 'Parkhaus', fee: x.park.fee ?? null, free: x.park.free, total: x.park.total, shut: x.park.shut, named: true }))).then(done('live')).catch(($e) => { oops($e); }).finally(end),
    parkSites(to.lat, to.lon, R).then((l) => l.map((x) => ({ ...x, named: true }))).then(done('sites')).catch(($e) => { oops($e); }).finally(end),
    overpass(q, { server: settings.get().overpassUrl, patience: 4000, timeoutMs: 25000, signal }).then((j) => osmParking(j?.elements)).then(done('osm')).catch(($e) => { oops($e); }).finally(end),
  ]);
  if (!okN) throw new Error('Parkplätze gerade nicht abrufbar');
  return rank();
}
