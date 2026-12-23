// Weitere offene Quellen ohne Schlüssel (seit 1.56):
// - Ladesäulen mit Live-Belegung: Open ChargePoint DataBase (MobiData BW), deutschlandweit
// - Parkplätze mit freien Plätzen: ParkAPI (MobiData BW), ergänzt ParkenDD
// - Umweltzonen und Diesel-Fahrverbote: Umweltbundesamt
// - Aufzüge der Kölner Verkehrs-Betriebe mit aktuellen Störungen
// Gleiches Format wie connectors.js: { id, lat, lon, glyph, color, title, sub, badges, rows, links, src, area }

import { httpJson } from './net.js';
import { findGeneric, saveGeneric } from './pcache.js';

const cache = new Map(), inflight = new Map();
async function cached(key, ttlMs, fn) {
  const c = cache.get(key);
  if (c && Date.now() - c.t < ttlMs) return c.v;
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const v = await fn();
      if (cache.size > 60) for (const [k, e] of cache) if (Date.now() - e.t > 600000) cache.delete(k);
      cache.set(key, { t: Date.now(), v });
      return v;
    } finally { inflight.delete(key); }
  })();
  inflight.set(key, p);
  return p;
}
const n = (v) => (v == null || v === '' ? null : Number.isFinite(+v) ? +v : null);
const s = (v, max = 160) => (v == null ? '' : String(v)).trim().slice(0, max);
const inBox = (b, lat, lon, pad = 0) => lat >= b.s - pad && lat <= b.n + pad && lon >= b.w - pad && lon <= b.e + pad;
const meters = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));
const DT_FMT = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const fmtDT = (d) => { const x = new Date(d); return isNaN(x) ? '' : DT_FMT.format(x); };
const list = (v) => (Array.isArray(v) ? v : []);
const kw = (w) => `${(w / 1000).toFixed(w % 1000 && w < 100000 ? 1 : 0).replace('.', ',')} kW`;
const MOBIDATA = 'https://api.mobidata-bw.de';

// ---------------------------------------------------------------------------
// Ladesäulen live
const PLUG = { IEC_62196_T2: 'Typ 2', IEC_62196_T2_COMBO: 'CCS', CHADEMO: 'CHAdeMO', DOMESTIC_F: 'Schuko', TESLA_S: 'Tesla', TESLA_R: 'Tesla', IEC_62196_T1: 'Typ 1', IEC_62196_T1_COMBO: 'CCS Typ 1', IEC_60309_2_three_32: 'CEE 32 A', IEC_60309_2_three_16: 'CEE 16 A', IEC_60309_2_single_16: 'CEE blau', NACS: 'NACS' };
const FREE = new Set(['AVAILABLE']), BUSY = new Set(['CHARGING', 'OCCUPIED', 'BLOCKED', 'RESERVED']), DEAD = new Set(['OUTOFORDER', 'INOPERATIVE', 'REMOVED', 'PLANNED']);
const PRIVATE = /kein(e)? (ö|oe)ffentlich|private ladestation|nicht (ö|oe)ffentlich/i;
// „EnBW mobility+ AG & Co. KG“ und „EnBW“ meinen denselben Betreiber: erstes aussagekräftiges Wort vergleichen
const brand = (v) => (s(v).toLowerCase().replace(/\b(stadtwerke|gmbh|ag|co|kg|se|the|e)\b/g, ' ').match(/[a-zäöüß0-9]{3,}/) || [''])[0];
const evseKey = (e) => s(e.evse_id, 80).replace(/[^a-z0-9]/gi, '').toUpperCase() || 'u' + e.uid;

/** Einträge der Datenbank zu Standorten zusammenfassen (gleiche Säule aus mehreren Quellen nur einmal) */
export function mergeChargers(raw) {
  const all = [];
  for (const x of list(raw)) {
    const lat = n(x?.coordinates?.latitude ?? x?.coordinates?.lat), lon = n(x?.coordinates?.longitude ?? x?.coordinates?.lon);
    if (lat == null || lon == null || x.publish === false || PRIVATE.test(s(x.name, 200))) continue;
    const evses = list(x.evses).filter((e) => e && e.status !== 'REMOVED' && e.presence !== 'REMOVED').map((e) => ({ key: evseKey(e), st: s(e.status, 20), t: Date.parse(e.status_last_updated || e.last_updated || '') || 0, caps: list(e.capabilities),
      plugs: list(e.connectors).map((c) => ({ p: PLUG[c?.standard] || s(c?.standard, 30).replace(/_/g, ' '), w: n(c?.max_electric_power) || 0, dc: c?.power_type === 'DC', tid: s(list(c?.tariff_ids)[0], 40) })) }));
    if (!evses.length) continue;
    const op = s(x.operator?.name || x.sub_operator?.name || x.owner?.name, 80);
    all.push({ id: s(x.id, 40), lat, lon, op, br: brand(op), name: s(x.name, 100), addr: [s(x.address, 100), [s(x.postal_code, 10), s(x.city, 60)].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      live: evses.some((e) => e.st !== 'STATIC' && e.st !== 'UNKNOWN'), open: x.opening_times?.twentyfourseven === true, evses });
  }
  all.sort((a, b) => b.live - a.live || b.evses.length - a.evses.length);
  const out = [], byEvse = new Map(), grid = new Map(), C = 0.0009;
  const cell = (x, dx, dy) => `${Math.floor(x.lat / C) + dx}:${Math.floor(x.lon / (C / 0.6)) + dy}`;
  for (const x of all) {
    let hit = null; for (const e of x.evses) if (byEvse.has(e.key)) { hit = byEvse.get(e.key); break; }
    if (!hit) {
      let best = Infinity;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const o of grid.get(cell(x, dx, dy)) || []) {
        const d = meters(o, x), same = o.br && o.br === x.br;
        // Verzeichnis der Bundesnetzagentur (ohne Live-Daten) neben derselben Säule mit Live-Daten: nur die Live-Fassung
        if (d < best && d <= (same ? (o.live && !x.live ? 60 : 30) : o.live !== x.live ? 15 : 0)) { best = d; hit = o; }
      }
    }
    if (hit) {
      if (hit.live && !x.live) { if (!hit.addr) hit.addr = x.addr; continue; }
      for (const e of x.evses) if (!byEvse.has(e.key)) { byEvse.set(e.key, hit); hit.evses.push(e); }
      continue;
    }
    // doppelte Ladepunkte im selben Eintrag
    x.evses = x.evses.filter((e) => { if (byEvse.has(e.key)) return false; byEvse.set(e.key, x); return true; });
    out.push(x);
    const k = cell(x, 0, 0), g = grid.get(k); if (g) g.push(x); else grid.set(k, [x]);
  }
  return out;
}
/** Zustand der Ladepunkte, auf Wunsch nur solche ab minKw: { all, free, busy, dead, unk, max (W), live } */
export function chargerState(x, minW = 0) {
  const c = { all: 0, free: 0, busy: 0, dead: 0, unk: 0, max: 0 };
  for (const e of x.evses) {
    const w = Math.max(0, ...e.plugs.map((p) => p.w)); if (w < minW) continue;
    c.all++; c.max = Math.max(c.max, w); c[FREE.has(e.st) ? 'free' : BUSY.has(e.st) ? 'busy' : DEAD.has(e.st) ? 'dead' : 'unk']++;
  }
  return { ...c, live: x.live && c.all > c.unk };
}
function chargerItem(x) {
  const c = { free: 0, busy: 0, dead: 0, unk: 0 };
  const plugs = new Map(); let max = 0, t = 0, card = false;
  for (const e of x.evses) {
    const k = FREE.has(e.st) ? 'free' : BUSY.has(e.st) ? 'busy' : DEAD.has(e.st) ? 'dead' : 'unk'; c[k]++;
    if (e.t > t && k !== 'unk') t = e.t;
    if (e.caps.some((y) => /CREDIT_CARD|DEBIT_CARD|CONTACTLESS|PED_TERMINAL/.test(y))) card = true;
    for (const key of new Set(e.plugs.map((p) => `${p.p}|${p.w}`))) { const o = plugs.get(key) || { all: 0, free: 0 }; o.all++; if (k === 'free') o.free++; plugs.set(key, o); }
    for (const p of e.plugs) max = Math.max(max, p.w);
  }
  const all = x.evses.length, live = x.live && all > c.unk;
  const color = !live ? '#64748b' : c.free ? '#16a34a' : c.busy ? '#f97316' : '#dc2626';
  const pl = [...plugs].sort((a, b) => +b[0].split('|')[1] - +a[0].split('|')[1]).slice(0, 8).map(([k, o]) => { const [p, w] = k.split('|'); return `${o.all}× ${p}${+w ? ` ${kw(+w)}` : ''}${live ? ` – ${o.free} frei` : ''}`; });
  const st = [c.free && `${c.free} frei`, c.busy && `${c.busy} belegt`, c.dead && `${c.dead} defekt`, c.unk && `${c.unk} ohne Angabe`].filter(Boolean).join(', ');
  return { id: 'ocp:' + x.id, lat: x.lat, lon: x.lon, glyph: 'plug-zap', color, live, dim: live && !c.free && !c.busy,
    title: x.op || x.name || 'Ladesäule', sub: `Ladesäule${max ? ` · bis ${kw(max)}` : ''}`,
    badges: [live ? (c.free ? { cls: 'open', text: `${c.free} von ${all} frei` } : c.busy ? { cls: 'closed', text: 'alle belegt' } : { cls: 'closed', text: 'außer Betrieb' }) : { cls: 'unknown', text: 'keine Live-Daten' }],
    rows: [['Ladepunkte', live ? `${all} (${st})` : String(all)], ['Stecker', pl.join('\n')], ['Adresse', x.addr], ['Kartenzahlung', card ? 'Möglich (laut Betreiber)' : ''], ['Geöffnet', x.open ? 'Rund um die Uhr' : ''], ['Stand', live && t ? fmtDT(t) : '']],
    src: live ? 'Open ChargePoint DataBase (MobiData BW), Live-Daten der Betreiber' : 'Bundesnetzagentur, Ladesäulenregister (über MobiData BW)' };
}
// Der Server lässt Abrufe ab 500 Einträgen nur wenige Male pro Minute zu. Deshalb kleinere, und volle Ausschnitte teilen
const OCPDB = `${MOBIDATA}/ocpdb/api/public`, PAGE = 499;
/** Ladestandorte im Ausschnitt (doppelte zusammengefasst); max = höchstens so viele Abrufe, nacheinander */
export async function fetchChargers(box, max = 6, signal = null) {
  const f = (v) => (+v).toFixed(4), todo = [box], got = new Map(); let calls = 0, cut = false;
  while (todo.length) {
    const b = todo.shift(); calls++;
    const x = await httpJson(`${OCPDB}/v1/locations?lat_min=${f(b.s)}&lat_max=${f(b.n)}&lon_min=${f(b.w)}&lon_max=${f(b.e)}&limit=${PAGE}&strict=true`, { timeoutMs: 30000, signal });
    const l = list(x?.items), all = n(x?.total_count) ?? l.length;
    for (const e of l) if (e) got.set(s(e.id, 40), e);
    if (all <= l.length) continue;
    const k = Math.min(4, Math.ceil(all / 350)), tall = (b.n - b.s) * 1.6 > b.e - b.w;
    if (calls + todo.length + k > max) { cut = true; continue; }
    for (let i = 0; i < k; i++) { const at = (lo, hi, q) => lo + (hi - lo) * q / k; todo.push(tall ? { ...b, s: at(b.s, b.n, i), n: at(b.s, b.n, i + 1) } : { ...b, w: at(b.w, b.e, i), e: at(b.w, b.e, i + 1) }); }
  }
  return { cut, items: mergeChargers([...got.values()]) };
}

// Preise für das Laden ohne Vertrag (die Betreiber müssen sie melden). Alle Tarife zusammen sind klein; sie werden einmal am
// Tag seitenweise geholt und als Kurzfassung gespeichert: Kennung → [ct/kWh von, bis, ct je Vorgang, 1 = zusätzlich Zeitgebühr]
const TAR_KEY = 'allmaps.tariffs.v1', TAR_ID = 12;
let tar = null, tarRun = null;
export function tariffShort(x) {
  const e = []; let flat = 0, time = 0;
  for (const el of list(x?.elements)) for (const c of list(el?.price_components)) {
    const p = n(c?.price); if (!(p > 0)) continue;
    let vat = n(list(c.taxes)[0]?.percentage) ?? 19; if (vat > 0 && vat < 1) vat *= 100;
    const ct = Math.round(p * (c.tax_included === false ? 1 + vat / 100 : 1) * 100);
    if (c.type === 'ENERGY') { if (ct >= 5 && ct <= 300) e.push(ct); } else if (c.type === 'FLAT') flat = Math.max(flat, ct); else if (c.type === 'TIME') time = 1;
  }
  return e.length ? [Math.min(...e), Math.max(...e), flat, time] : null;
}
function readTariffs() {
  if (!tar) { try { const o = JSON.parse(localStorage.getItem(TAR_KEY)); if (o?.t <= Date.now() && o.m) tar = o; } catch { /* unlesbar */ } tar = tar || { t: 0, m: {} }; }
  return tar;
}
/** Preis zu einer Tarif-Kennung oder null */
export function tariffOf(id) { const v = id ? readTariffs().m[id.slice(0, TAR_ID)] : null; return Array.isArray(v) ? { min: v[0] / 100, max: v[1] / 100, flat: v[2] / 100, time: !!v[3] } : null; }
/** Tarife holen, wenn sie älter als ein Tag sind; onPart nach jeder Seite. Bittet der Server um Geduld, eine Minute warten */
export function loadTariffs(onPart) {
  if (Date.now() - readTariffs().t < DAY) return Promise.resolve();
  return tarRun ??= (async () => {
    const m = {}; let at = 0, all = 1, wait = 0;
    try {
      while (at < all && at < 6000) {
        let x; try { x = await httpJson(`${OCPDB}/ocpi/3.0/tariffs?limit=${PAGE}&offset=${at}`, { timeoutMs: 30000 }); } catch (e) { if (e?.status !== 429 || ++wait > 4) throw e; await new Promise((r) => { setTimeout(r, 65000); }); continue; }
        const l = list(x?.items); all = n(x?.total_count) ?? 0; if (!l.length) break;
        for (const y of l) { const v = tariffShort(y), id = s(y?.original_id, 40); if (v && id) m[id.slice(0, TAR_ID)] = v; }
        at += l.length; Object.assign(readTariffs().m, m); onPart?.();
      }
      tar = { t: Date.now(), m }; try { localStorage.setItem(TAR_KEY, JSON.stringify(tar)); } catch { /* Speicher voll: gilt bis zum Beenden */ }
    } finally { tarRun = null; }
  })();
}

export async function loadChargers(bbox, zoom) {
  if (zoom < 13) return { items: [], note: 'Ladesäulen live: ab Zoomstufe 13' };
  // Ausschnitt auf ein festes Raster runden: kleines Verschieben fragt nicht neu
  const G = 0.02, r = (v) => v.toFixed(2);
  const b = { s: Math.floor(bbox.s / G) * G, n: Math.ceil(bbox.n / G) * G, w: Math.floor(bbox.w / G) * G, e: Math.ceil(bbox.e / G) * G };
  const j = await cached(`ocp:${r(b.s)},${r(b.w)},${r(b.n)},${r(b.e)}`, 2 * 60000, async () => {
    const x = await fetchChargers(b, 6);
    return { cut: x.cut, items: x.items.map(chargerItem) };
  });
  return { items: j.items.filter((x) => inBox(bbox, x.lat, x.lon)), note: j.cut ? 'Ladesäulen live: nicht alle geladen – näher heranzoomen' : '' };
}

// ---------------------------------------------------------------------------
// Parkplätze (ParkAPI): vor allem Baden-Württemberg mit freien Plätzen, sonst Standorte
const PARK_TYPE = { UNDERGROUND: 'Tiefgarage', CAR_PARK: 'Parkhaus', OFF_STREET_PARKING_GROUND: 'Parkplatz', ON_STREET: 'Parken am Straßenrand' };
const LIVE_MAX = 3 * 3600000;   // älter: nicht mehr als „live“ zeigen
export async function parkSites(lat, lon, radius) {
  const url = `${MOBIDATA}/park-api/api/public/v3/parking-sites?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}&radius=${Math.round(radius)}&limit=200&purpose=CAR`;
  const j = await cached('pk:' + url, 2 * 60000, () => httpJson(url, { timeoutMs: 20000 }));
  const out = [];
  for (const x of list(j?.items)) {
    const la = n(x?.lat), lo = n(x?.lon);
    if (la == null || lo == null || (x.purpose && x.purpose !== 'CAR') || x.realtime_opening_status === 'CLOSED' && x.has_realtime_data !== true) continue;
    const upd = Date.parse(x.realtime_data_updated_at || '') || 0, fresh = x.has_realtime_data === true && Date.now() - upd < LIVE_MAX;
    const free = fresh ? n(x.realtime_free_capacity) : null, total = n(x.realtime_capacity) ?? n(x.capacity), shut = fresh && x.realtime_opening_status === 'CLOSED';
    out.push({ id: 'pk:' + s(x.id, 20), lat: la, lon: lo, name: s(x.name, 100) || PARK_TYPE[x.type] || 'Parkplatz', kind: PARK_TYPE[x.type] || 'Parkplatz', addr: s(x.address, 140), free, total, shut, upd: fresh ? upd : 0,
      fee: x.has_fee === true ? true : x.has_fee === false ? false : null, maxH: n(x.max_height), pr: !!x.park_and_ride_type && !/^\[?"?NO/.test(String(x.park_and_ride_type)), url: /^https:\/\//.test(x.public_url || '') ? s(x.public_url, 300) : '', op: s(x.operator_name, 80) });
  }
  return out;
}
export const parkColor = (free, total, shut) => (shut || free == null ? '#64748b' : (total ? free / total : free / 100) < 0.1 ? '#dc2626' : (total ? free / total : free / 100) < 0.3 ? '#f97316' : '#16a34a');
/** Für die Ebene „Parkhäuser live“: nur Einträge mit aktuellen Zahlen */
export async function loadParkApi(bbox, zoom) {
  if (zoom < 11) return [];
  const lat = (bbox.s + bbox.n) / 2, lon = (bbox.w + bbox.e) / 2;
  const sites = await parkSites(Math.round(lat * 50) / 50, Math.round(lon * 50) / 50, Math.min(25000, Math.ceil(meters({ lat, lon }, { lat: bbox.n, lon: bbox.e }) / 1000 + 2) * 1000));
  return sites.filter((x) => x.free != null && inBox(bbox, x.lat, x.lon)).map((x) => {
    const color = parkColor(x.free, x.total, x.shut);
    return { id: x.id, lat: x.lat, lon: x.lon, glyph: 'circle-parking', color, live: true, title: x.name, sub: x.kind, park: { free: x.free, total: x.total, shut: x.shut, kind: x.kind, fee: x.fee },
      badges: [x.shut ? { cls: 'unknown', text: 'geschlossen' } : { cls: color === '#16a34a' ? 'open' : 'closed', text: `${x.free} frei` }],
      rows: [['Adresse', x.addr], ['Frei', `${x.free}${x.total ? ` von ${x.total}` : ''} Plätzen`], ['Gebühr', x.fee == null ? '' : x.fee ? 'Ja' : 'Nein'], ['Einfahrtshöhe', x.maxH ? `${(x.maxH / 100).toFixed(2).replace('.', ',')} m` : ''], ['Betreiber', x.op], ['Stand', fmtDT(x.upd)]],
      links: x.url ? [['Betreiber-Seite', x.url]] : [], src: 'ParkAPI (MobiData BW), Daten der Städte und Betreiber' };
  });
}

// ---------------------------------------------------------------------------
// Umweltzonen und Diesel-Fahrverbote (Umweltbundesamt). Aufgehobene Zonen stehen noch in den Daten und werden ausgelassen.
const UBA = 'https://datahub.uba.de/server/rest/services/Lu/LU_UWZ_DFV_LRP/MapServer';
const UBA_Q = '/query?where=1%3D1&outFields=*&outSR=4326&f=geojson&maxAllowableOffset=0.0003&geometryPrecision=5';
const WORLD = { s: -90, w: -180, n: 90, e: 180 }, ZONE_ID = 'x:lez1', DAY = 86400000;
const turn = (r) => list(r).map((p) => [n(p?.[1]), n(p?.[0])]).filter((p) => p[0] != null && p[1] != null);
const polysOf = (g) => (g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : []).map((p) => list(p).map(turn).filter((r) => r.length > 3)).filter((p) => p.length);
const deDate = (v) => { const m = /^(\d\d)\.(\d\d)\.(\d{4})$/.exec(s(v, 20)); return m ? Date.UTC(+m[3], m[2] - 1, +m[1]) : null; };
/** Gilt der Eintrag heute? */
const isOn = (p, now) => n(p.status) === 3 && !((deDate(p.aufhebung) ?? Infinity) <= now) && !((deDate(p.gueltig_bis) ?? Infinity) < now - DAY) && !((deDate(p.gueltig_ab) ?? 0) > now);
export function zonesFrom(lez, dieselArea, dieselRoad, now = Date.now()) {
  const out = [];
  const add = (f, kind, what) => {
    const p = f?.properties || {}; if (!isOn(p, now)) return;
    const polys = kind === 'road' ? [] : polysOf(f.geometry), line = kind !== 'road' ? null : f.geometry?.type === 'LineString' ? [turn(f.geometry.coordinates)] : f.geometry?.type === 'MultiLineString' ? f.geometry.coordinates.map(turn) : [];
    const pts = (line || polys.map((x) => x[0])).flat(); if (pts.length < 2) return;
    const box = { s: Infinity, n: -Infinity, w: Infinity, e: -Infinity };
    for (const [la, lo] of pts) { if (la < box.s) box.s = la; if (la > box.n) box.n = la; if (lo < box.w) box.w = lo; if (lo > box.e) box.e = lo; }
    // „Stuttgart - Gebiet der Umweltzone …“, „Köln (Erweiterung 2019)“: Stadt getrennt; mehrere Teile einer Stadt sind eine Zone
    const full = s(p.name, 140), city = s(p.stadt, 60) || full.replace(/\s*\(.*\)$/, '').split(' - ')[0].trim(), part = kind === 'lez' ? '' : full.replace(/^Abschnitt\s*/, '').replace(`${city} - `, '').replace(/["„“]/g, '');
    const same = kind === 'lez' && out.find((z) => z.kind === kind && z.name === city);
    if (same) { same.polys.push(...polys); if ((deDate(p.stufe3) ?? Infinity) < (deDate(same.since) ?? Infinity)) same.since = s(p.stufe3, 20); same.box = { s: Math.min(same.box.s, box.s), n: Math.max(same.box.n, box.n), w: Math.min(same.box.w, box.w), e: Math.max(same.box.e, box.e) }; return; }
    out.push({ kind, name: city, part, what, land: s(p.bundesland, 40), since: s(kind === 'lez' ? p.stufe3 : p.gueltig_ab, 20), link: /^https:\/\//.test(p.link || '') ? s(p.link, 300) : '', polys, line, box });
  };
  for (const f of list(lez)) add(f, 'lez', 'Nur mit grüner Plakette');
  for (const f of list(dieselArea)) add(f, 'diesel', `Fahrverbot: ${s(f?.properties?.gueltig, 200)}`);
  for (const f of list(dieselRoad)) if (!/erlaubt|frei/i.test(s(f?.properties?.durchfahrt))) add(f, 'road', `Fahrverbot: ${s(f?.properties?.gueltig, 200)}`);
  return out;
}
/** Alle geltenden Zonen (ganz Deutschland, wird eine Woche auf dem Gerät gemerkt) */
export const getZones = () => cached('lez', DAY, async () => {
  const old = await findGeneric(ZONE_ID, WORLD, 90 * DAY).catch(() => null);
  if (old && Date.now() - old.t < 7 * DAY) return old.items;
  try {
    const [a, b, c] = await Promise.all([7, 3, 2].map((id) => httpJson(`${UBA}/${id}${UBA_Q}`, { timeoutMs: 30000 }).then((x) => { if (!Array.isArray(x?.features)) throw new Error('keine Daten'); return x.features; })));
    const z = zonesFrom(a, b, c); if (!z.length) throw new Error('keine Daten');
    saveGeneric(ZONE_ID, WORLD, z).catch(() => {});
    return z;
  } catch (e) { if (old) return old.items; throw e; }   // Server gestört: letzten Stand nehmen
});
// Punkt in Fläche (gerade/ungerade: Löcher zählen nicht dazu)
function inside(poly, la, lo) {
  let c = false;
  for (const r of poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][0] > la) !== (r[j][0] > la) && lo < (r[j][1] - r[i][1]) * (la - r[i][0]) / (r[j][0] - r[i][0]) + r[i][1]) c = !c;
  return c;
}
const inZone = (z, la, lo) => inBox(z.box, la, lo) && z.polys.some((p) => inside(p, la, lo));
// Stelle für das Symbol: Mitte der größten Fläche; liegt die außerhalb (Bogen, Ring), die Mitte der längsten Strecke darin
const FR = { lez: [0.5, 0.4, 0.6, 0.3, 0.7], diesel: [0.3, 0.7, 0.4, 0.6] };   // Diesel-Verbot meist gleiche Fläche wie die Umweltzone: Symbol daneben
function anchor(z) {
  if (z.line) { const l = z.line.reduce((a, b) => (b.length > a.length ? b : a)); return l[l.length >> 1]; }
  const size = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][1] * r[i][0] - r[i][1] * r[j][0]; return Math.abs(a); };
  const p = z.polys.reduce((a, b) => (size(b[0]) > size(a[0]) ? b : a)), r = p[0];
  let s1 = Infinity, n1 = -Infinity; for (const [la] of r) { if (la < s1) s1 = la; if (la > n1) n1 = la; }
  let best = null;
  for (const f of FR[z.kind]) {
    const la = s1 + (n1 - s1) * f, xs = [];
    for (const q of p) for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][0] > la) !== (q[j][0] > la)) xs.push((q[j][1] - q[i][1]) * (la - q[i][0]) / (q[j][0] - q[i][0]) + q[i][1]);
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) if (!best || xs[i + 1] - xs[i] > best.w) best = { w: xs[i + 1] - xs[i], at: [la, (xs[i] + xs[i + 1]) / 2] };
    if (best && best.w > 0) break;
  }
  return best?.at || r[0];
}
const LEZ_COLOR = { lez: '#16a34a', diesel: '#dc2626', road: '#dc2626' };
export async function loadZones(bbox, zoom) {
  if (zoom < 6) return { items: [], note: 'Umweltzonen: ab Zoomstufe 6' };
  const z = await getZones();
  return { items: z.filter((x) => x.box.s <= bbox.n && x.box.n >= bbox.s && x.box.w <= bbox.e && x.box.e >= bbox.w).map((x) => {
    const at = anchor(x), lez = x.kind === 'lez';
    return { id: `lez:${x.kind}:${x.name}:${x.part}`, lat: at[0], lon: at[1], glyph: lez ? 'leaf' : 'ban', color: LEZ_COLOR[x.kind], live: false,
      title: lez ? `Umweltzone ${x.name}` : `Diesel-Fahrverbot ${x.name}`, sub: lez ? 'Umweltzone' : x.kind === 'road' ? 'Fahrverbot auf einer Straße' : 'Fahrverbot in einem Gebiet',
      badges: [{ cls: lez ? 'open' : 'closed', text: lez ? 'Grüne Plakette nötig' : 'Fahrverbot' }],
      rows: [['Regel', x.what], [x.kind === 'road' ? 'Straße' : 'Gebiet', x.part], ['Bundesland', x.land], ['Gilt seit', x.since]], links: x.link ? [['Infos der Stadt', x.link]] : [],
      area: x.line ? null : x.polys.map((p) => p[0]), line: x.line ? x.line[0] : null, src: 'Umweltbundesamt (Datenlizenz Deutschland 2.0). Es gelten immer die Schilder vor Ort.' };
  }) };
}
/** Durch welche Zonen führt die Strecke? pts: [[lat, lon] …] → [{ kind, name, what }] */
export function zonesOnRoute(zones, pts) {
  if (!pts?.length) return [];
  const out = [];
  let s1 = Infinity, n1 = -Infinity, w1 = Infinity, e1 = -Infinity;
  for (const [la, lo] of pts) { if (la < s1) s1 = la; if (la > n1) n1 = la; if (lo < w1) w1 = lo; if (lo > e1) e1 = lo; }
  for (const z of zones) {
    if (z.box.s > n1 || z.box.n < s1 || z.box.w > e1 || z.box.e < w1) continue;
    let hit = false;
    if (z.line) {   // Straßenabschnitt: mindestens 60 m gemeinsam gefahren (Kreuzen zählt nicht)
      let m = 0;
      for (const l of z.line) for (let i = 1; i < l.length && !hit; i++) {
        const a = l[i - 1], b = l[i], len = meters({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }), k = Math.max(1, Math.ceil(len / 15));
        for (let q = 0; q < k && !hit; q++) { const p = [a[0] + (b[0] - a[0]) * q / k, a[1] + (b[1] - a[1]) * q / k]; if (near(pts, p, 12)) { m += len / k; if (m >= 60) hit = true; } }
      }
    } else {
      for (let i = 0; i < pts.length && !hit; i++) {
        if (inZone(z, pts[i][0], pts[i][1])) hit = true;
        else if (i) { // lange gerade Stücke (Autobahn) zwischen zwei Punkten auch prüfen
          const a = pts[i - 1], b = pts[i], len = meters({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] });
          for (let q = 150; q < len && !hit; q += 150) hit = inZone(z, a[0] + (b[0] - a[0]) * q / len, a[1] + (b[1] - a[1]) * q / len);
        }
      }
    }
    if (hit) out.push({ kind: z.kind, name: z.name, part: z.part, what: z.what });
  }
  return out;
}
function near(pts, p, max) {
  const kx = 111320 * Math.cos(p[0] * Math.PI / 180), ky = 111320;
  for (let i = 1; i < pts.length; i++) {
    const ax = (pts[i - 1][1] - p[1]) * kx, ay = (pts[i - 1][0] - p[0]) * ky, bx = (pts[i][1] - p[1]) * kx, by = (pts[i][0] - p[0]) * ky, dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
    if (Math.hypot(ax + t * dx, ay + t * dy) <= max) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Aufzüge der KVB (Köln): alle Aufzüge, gestörte in Rot. Die KVB aktualisiert etwa alle 15 Minuten.
const KVB = 'https://data.webservice-kvb.koeln/service/opendata/', KVB_BOX = { s: 50.8, n: 51.09, w: 6.75, e: 7.2 };
export async function loadLifts(bbox, zoom) {
  if (!(bbox.s <= KVB_BOX.n && bbox.n >= KVB_BOX.s && bbox.w <= KVB_BOX.e && bbox.e >= KVB_BOX.w)) return { items: [], note: 'Aufzüge: bisher nur Köln (KVB)' };
  if (zoom < 10) return { items: [], note: 'Aufzüge: ab Zoomstufe 10' };
  const [all, bad] = await Promise.all([cached('kvb:a', DAY, () => httpJson(KVB + 'aufzuege/json', { timeoutMs: 20000 })), cached('kvb:s', 5 * 60000, () => httpJson(KVB + 'aufzugsstoerung/json', { timeoutMs: 20000 })).catch(() => null)]);
  const off = new Map(list(bad?.features).map((f) => [s(f?.properties?.Kennung, 20), f.properties])), stand = s(list(bad?.features)[0]?.properties?.timestamp, 30);
  const items = [];
  for (const f of list(all?.features)) {
    const p = f?.properties || {}, lat = n(f?.geometry?.coordinates?.[1]), lon = n(f?.geometry?.coordinates?.[0]), id = s(p.Kennung, 20);
    if (lat == null || lon == null || !id) continue;
    const m = /^(Aufzug\s*\S+)\s*-\s*(?:HÜ\s*\S+\s*)?\(?(.+?)\)?$/.exec(s(p.Bezeichnung, 100)), x = off.get(id);
    items.push({ id: 'kvb:' + id, lat, lon, glyph: 'arrow-up-down', color: !bad ? '#64748b' : x ? '#dc2626' : '#16a34a', live: !!bad,
      title: m ? m[2] : s(p.Bezeichnung, 100) || 'Aufzug', sub: m ? m[1].replace(/\s0(\d)/, ' $1') : 'Aufzug',
      badges: [!bad ? { cls: 'unknown', text: 'Zustand unbekannt' } : x ? { cls: 'closed', text: 'Gestört' } : { cls: 'open', text: 'Keine Störung gemeldet' }],
      rows: [['Hinweis', s(x?.Info || p.Info, 300)], ['Stand', x && stand ? fmtDT(stand) : '']], src: 'Kölner Verkehrs-Betriebe AG, offene Daten (dl-de/zero-2-0)' });
  }
  const broken = items.filter((x) => x.color === '#dc2626').length;
  return { items: items.filter((x) => inBox(bbox, x.lat, x.lon)), note: !bad ? 'Aufzüge: Störungen gerade nicht abrufbar' : '', broken };
}
