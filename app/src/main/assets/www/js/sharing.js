// Öffentliche E-Scooter (Leihroller) und Carsharing (Autos, Transporter) aus offenen GBFS-Daten.
// 1. Transitous fasst viele GBFS-Feeds zusammen (eine Anfrage je Kartenausschnitt).
// 2. Zusätzlich die öffentlichen Feeds der Scooter-Anbieter aus dem GBFS-Verzeichnis
//    von MobilityData (Lime, Dott, Voi, Bolt, Bird, Zeus …), für Städte ohne Transitous-Abdeckung.
// Keine Schlüssel, kein Konto: nur frei veröffentlichte Feeds (ohne Anmeldung) werden benutzt.

import { httpJson, httpText, memo } from './net.js';
import { oops } from './errlog.js';

const TT = 'https://api.transitous.org/api/v1';
const CATALOG = 'https://raw.githubusercontent.com/MobilityData/gbfs/master/systems.csv';
const PHOTON = 'https://photon.komoot.io';
export const SCOOTER_MIN_ZOOM = 14;
export const CAR_MIN_ZOOM = 12;
export const BIKE_MIN_ZOOM = 14;
const BIKE_COLOR = '#16a34a';
const COLOR = '#14b8a6';
const CAR_COLOR = '#6366f1';

// Anbieter, die (auch) E-Tretroller verleihen. Fahrräder und Mopeds werden über den Fahrzeugtyp herausgefiltert.
const SCOOTER_OPS = /\b(lime|dott|tier|voi|bolt|bird|zeus|hopp|link|spin|neuron|beam|ryde|superpedestrian|yoio|atom|veo|scoot|e-?scooter|scooter|roller)\b/i;
const isScooterType = (ff) => /^scooter(_standing|_seated)?$/i.test(String(ff || ''));
// Carsharing-Anbieter (Autos und Transporter)
const CAR_OPS = /(car-?shar|car-?ship|flinkster|stadtmobil|teil-?auto|getaround|\bdeer\b|mikar|conficars|gr(ü|ue)ne flotte|einfach unterwegs|\bzeo\b|seefahrer|oberschwabenmobil|swu2go|\bvcd\b|szabo|hertlein|\bmobility\b|2em|edrive|sponti|quickrent|\bmiles\b|cambio|book-?n-?drive|share ?now|free2move|zity|greenwheels|scouter|naturenergie|stadtwerk|wertheim|renningen|einfachmobil|oply|ubeeqo|sixt share|we ?share)/i;
const isCarType = (ff) => /^car$/i.test(String(ff || ''));
// Transporter am Modellnamen erkennen
const VAN = /transporter|\bvan\b|crafter|sprinter|vito|vivaro|trafic|ducato|\bmaster\b|movano|boxer|jumper|transit|kangoo|caddy|nv200|proace|expert|jumpy|citan|e-?deliver|t6|t7|multivan|bus\b|kastenwagen|9-sitzer|neunsitzer/i;
// Leihräder (auch E-Bikes und Lastenräder)
const BIKE_OPS = /(nextbike|next ?bike|call ?a ?bike|donkey|swapfiets|stadtrad|metropolrad|konrad|kvb|sprottenflotte|meinrad|vrnnextbike|usedomrad|frelo|regiorad|deezer|lidl-?bike|byke|velo|v[eé]lib|bicing|bike|rad\b|fahrrad|cargo|lastenrad|cykel|fiets|rower|bici)/i;
const isBikeType = (ff) => /^(bicycle|cargo_bicycle)$/i.test(String(ff || ''));
const KIND = {
  scooter: { ops: SCOOTER_OPS, typeOk: isScooterType, fallback: /\b(lime|dott|tier|voi|bird|zeus|hopp|link|spin|neuron|beam)\b/i, ttOk: isScooterType },
  car: { ops: CAR_OPS, typeOk: isCarType, fallback: CAR_OPS, ttOk: isCarType },
  bike: { ops: BIKE_OPS, typeOk: isBikeType, fallback: /(nextbike|call ?a ?bike|donkey|stadtrad|metropolrad|konrad|regiorad|frelo|sprottenflotte|meinrad|swapfiets|v[eé]lib|bicing)/i, ttOk: isBikeType },
};
const stationKind = (k) => k === 'car' || k === 'bike';

// --- kleine Helfer --------------------------------------------------------------
const cached = memo(250), DAY = 24 * 3600000, STALE = 6 * 60000;   // STALE: bei einer Störung gelten Fahrzeuge noch so lange
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch ($e) { oops($e); return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch ($e) { oops($e); /* Speicher voll: ohne Cache weiter */ } };
const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const normName = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const distKm = (a, b, c, d) => {
  const r = Math.PI / 180, x = (d - b) * r * Math.cos(((a + c) / 2) * r), y = (c - a) * r;
  return Math.sqrt(x * x + y * y) * 6371;
};
const safeUrl = (u) => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : '');
// Android-App des Anbieters. Leih-Links der Anbieter führen oft auf Weiterleitungsseiten, die es nicht mehr gibt –
// deshalb wird die App selbst geöffnet (Kennungen aus den offiziellen GBFS-Angaben „rental_apps“; Liste auch in RentApps.kt)
const RENT_APPS = [
  [/ridedott\.com|^dott\b/i, 'com.ridedott.rider', 'Dott'], [/lqfa\.adj\.st|^voi\b/i, 'io.voiapp.voi', 'Voi'], [/^bolt\b/i, 'ee.mtakso.client', 'Bolt'], [/^lime\b/i, 'com.limebike', 'Lime'],
  [/^bird\b/i, 'co.bird.android', 'Bird'], [/zeus\.city|ridezeus|^zeus\b/i, 'com.zeus.app', 'Zeus'], [/app\.hopp\.bike|^hopp\b/i, 'bike.hopp', 'Hopp'], [/callabike\.de|^call ?a ?bike/i, 'de.bahn.callabike', 'Call-a-Bike'],
  [/app\.nextbike\.net|nxtb\.it|nextbike/i, 'de.nextbike', 'nextbike'], [/^flinkster\b/i, 'de.flinkster.sharing.app', 'Flinkster'], [/^stadtmobil\b/i, 'de.cantamen.stadtmobil', 'Stadtmobil'],
];
const storeApp = (u) => /^https:\/\/play\.google\.com\/store\/apps\/details\?(?:[^#]*&)?id=([a-z]\w*(?:\.\w+)+)/i.exec(u || '')?.[1] || '';
const appOf = (v) => storeApp(v.home) || RENT_APPS.find(([re]) => re.test(v.op || '') || re.test((v.app || '').split('?')[0]))?.[1] || '';
// Miet-Link aus den Daten: Webseite oder Link direkt in die App (z. B. bolt://…); andere Arten nie
const rentUrl = (...list) => { for (const u of list) if (safeUrl(u) || (typeof u === 'string' && u.length < 500 && /^(bolt|hopp|voiapp|bird|callabike|nextbike|com\.zeus\.app|com\.ridedott\.rider):\/\/[^\s"'<>]+$/i.test(u))) return u; return ''; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- GBFS-Verzeichnis (MobilityData systems.csv) --------------------------------
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); if (row.length > 1) rows.push(row); }
  return rows;
}

const CAT_KEY = 'gbfsCatalog3';
async function catalog() {
  return cached('catalog', 6 * 3600000, async () => {
    const st = lsGet(CAT_KEY), old = st && Array.isArray(st.list) && st.list.length ? st.list : null;
    const load = async () => {
      const rows = parseCsv(await httpText(CATALOG, { timeoutMs: 30000 }));
      const head = rows.shift() || [];
      const col = (name) => head.findIndex((h) => h.trim().toLowerCase() === name);
      const iCC = col('country code'), iName = col('name'), iLoc = col('location'), iId = col('system id'),
        iUrl = col('auto-discovery url'), iAuth = col('authentication type');
      if (iCC < 0 || iName < 0 || iUrl < 0) throw new Error('Verzeichnis unlesbar');
      const list = [];
      for (const r of rows) {
        const url = safeUrl((r[iUrl] || '').trim());
        if (!url || (iAuth >= 0 && (r[iAuth] || '').trim())) continue; // nur offene Feeds
        const name = (r[iName] || '').trim();
        const kinds = (SCOOTER_OPS.test(name) || SCOOTER_OPS.test(url) ? 's' : '') + (CAR_OPS.test(name) || CAR_OPS.test(url) ? 'c' : '') + (BIKE_OPS.test(name) || BIKE_OPS.test(url) ? 'b' : '');
        if (!kinds) continue;
        list.push({ cc: (r[iCC] || '').trim().toUpperCase(), name: name.slice(0, 80), loc: (r[iLoc] || '').trim().slice(0, 80),
          id: (r[iId] || '').trim().slice(0, 80) || url, url, kinds });
      }
      if (!list.length) throw new Error('Verzeichnis unlesbar');
      lsSet(CAT_KEY, { t: Date.now(), list });
      return list;
    };
    if (!old) return load();
    if (Date.now() - st.t > 7 * 86400000) load().catch(($e) => { oops($e); });   // neue Fassung gilt ab dem nächsten Mal, niemand wartet darauf
    return old;
  });
}

// --- Land des Kartenausschnitts und Lage der Anbieter-Städte (Photon, dauerhaft gemerkt) ---
const GEO_KEY = 'gbfsGeo';
let geo = null; // id -> [lat, lon] | 0 (nicht gefunden)
const geoStore = () => (geo ||= lsGet(GEO_KEY) || {});
let geoQueue = Promise.resolve();
let lastPhoton = 0;
// Photon höflich nutzen: höchstens eine Anfrage pro Sekunde, nacheinander
export function photon(path) {
  const run = geoQueue.then(async () => {
    const wait = lastPhoton + 1100 - Date.now();
    if (wait > 0) await sleep(wait);
    lastPhoton = Date.now();
    return httpJson(PHOTON + path, { timeoutMs: 15000 });
  });
  geoQueue = run.catch(($e) => { oops($e); });
  return run;
}

async function areaAt(lat, lon) {
  const k = 'cc:' + lat.toFixed(1) + ',' + lon.toFixed(1);
  const g = geoStore();
  if (g[k] && typeof g[k] === 'object' && !Array.isArray(g[k])) return g[k];
  const j = await cached('rg:' + k, 3600000, () => httpJson(`${TT}/reverse-geocode?place=${lat.toFixed(4)},${lon.toFixed(4)}`, { timeoutMs: 15000 }));
  const r = (Array.isArray(j) ? j : []).find((x) => /^[A-Z]{2}$/.test(String(x?.country || ''))) || {};
  const areas = Array.isArray(r.areas) ? r.areas : [];
  const city = areas.find((x) => x?.adminLevel === 8) || areas.find((x) => x?.default) || {};
  const a = { cc: String(r.country || ''), city: String(city.name || '').slice(0, 80) };
  if (a.cc) {
    // Speicher begrenzen: nicht unbegrenzt viele Kartenkacheln merken
    const ccKeys = Object.keys(g).filter((x) => x.startsWith('cc:'));
    if (ccKeys.length > 400) for (const x of ccKeys.slice(0, 200)) delete g[x];
    g[k] = a; lsSet(GEO_KEY, g);
  }
  return a;
}

// Lage einer Anbieter-Stadt: Photon (versteht englische Namen wie „Munich“), sonst Transitous. Wirft, wenn es gerade nicht zu klären ist
let photonBad = 0;
async function lookupPlace(q, cc) {
  if (Date.now() - photonBad > 5 * 60000) try {
    const j = await photon(`/api?q=${encodeURIComponent(q)}&limit=5&lang=en&osm_tag=place`);
    const f = (j?.features || []).find((x) => String(x?.properties?.countrycode || '').toUpperCase() === cc);
    if (f && (f.properties?.type === 'country' || f.properties?.osm_value === 'country')) return 'country';
    const c = f?.geometry?.coordinates;
    if (Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])) return [c[1], c[0]];
    if (Array.isArray(j?.features)) return 0; // Antwort da, aber nichts gefunden
  } catch ($e) { oops($e); photonBad = Date.now(); /* Photon nicht erreichbar: Transitous versuchen */ }
  const j = await httpJson(`${TT}/geocode?text=${encodeURIComponent(q)}`, { timeoutMs: 15000 });
  const f = (Array.isArray(j) ? j : []).find((x) => x?.country === cc && Number.isFinite(x.lat) && Number.isFinite(x.lon));
  if (!f) throw new Error('Stadt gerade nicht zu klären');   // Transitous kennt nur deutsche Namen: kein endgültiges „gibt es nicht“
  return [f.lat, f.lon];
}

const placeLater = new Map();   // Anbieter → frühestens dann wieder nach der Stadt fragen
async function placeOf(sys) {
  const g = geoStore();
  if (sys.id in g) return g[sys.id] || null;
  if (placeLater.get(sys.id) > Date.now()) return null;
  const q = (sys.loc || sys.name.replace(SCOOTER_OPS, '').replace(CAR_OPS, '').replace(BIKE_OPS, '')).trim();
  let land = '';
  try { land = new Intl.DisplayNames(['en'], { type: 'region' }).of(sys.cc) || ''; } catch ($e) { oops($e); /* egal */ }
  // Landesweiter Feed (z. B. Voi „Germany“)
  let pos;
  try { pos = !q ? 0 : normName(q) === normName(land) || q.toUpperCase() === sys.cc ? 'country' : await lookupPlace(q, sys.cc); }
  catch (e) { oops(e); placeLater.set(sys.id, Date.now() + 3600000); throw e; }
  g[sys.id] = pos; lsSet(GEO_KEY, g);
  return pos || null;
}

// Restliche Anbieter-Städte im Hintergrund zuordnen (einmalig, danach dauerhaft gemerkt)
let bgRunning = false;
async function resolveRest(list) {
  if (bgRunning) return;
  bgRunning = true;
  try { for (const sys of list) { if (!(sys.id in geoStore())) { try { await placeOf(sys); } catch ($e) { oops($e); /* später erneut */ } if (photonBad) await sleep(1100); } } }
  finally { bgRunning = false; }
}

// Feeds, die für den Kartenausschnitt in Frage kommen (Stadt ≤ 35 km entfernt oder landesweit)
async function nearbyFeeds(lat, lon, kind) {
  // ohne Land (Störung): nur bereits bekannte Städte
  const [all, area] = await Promise.all([catalog(), areaAt(lat, lon).catch(($e) => (oops($e), ({ cc: '', city: '' })))]), list = all.filter((x) => (x.kinds || 's').includes(kind[0]));
  const g = geoStore();
  const inCountry = area.cc ? list.filter((s) => s.cc === area.cc) : list;
  // Anbieter, die nach dieser Stadt heißen, gleich laden; ihre genaue Lage und den Rest im Hintergrund klären
  const city = normName(area.city), here = new Set();
  if (city) for (const sys of inCountry) if (!(sys.id in g) && (normName(sys.loc) === city || ` ${normName(sys.name)} `.includes(` ${city} `))) here.add(sys.id);
  const unknown = area.cc ? inCountry.filter((s) => !(s.id in g)) : [];
  if (unknown.length) resolveRest(unknown.sort((a, c) => here.has(c.id) - here.has(a.id)));
  const feeds = inCountry.filter((sys) => {
    const p = g[sys.id];
    if (!(here.has(sys.id) || p === 'country' || (Array.isArray(p) && distKm(lat, lon, p[0], p[1]) <= 35))) return false;
    // Tatsächliches Gebiet des Feeds schon bekannt? Dann nur laden, wenn der Ausschnitt darin liegt
    // (z. B. „Voi Germany“ hat nur Roller in Baden-Württemberg: nicht in Hamburg jedes Mal 2 MB laden)
    const bb = g['bb:' + sys.id];
    if (Array.isArray(bb) && Date.now() - bb[4] < 7 * 86400000) {
      const pad = 0.05;
      if (lat < bb[0] - pad || lat > bb[2] + pad || lon < bb[1] - pad || lon > bb[3] + pad) return false;
    }
    return true;
  });
  return { feeds, pending: unknown.filter((s) => !here.has(s.id)).length };
}

// --- einen GBFS-Feed lesen (v2 und v3) ------------------------------------------
// Was sich selten ändert (Adressen, Fahrzeugtypen, Webseite), bleibt einen Tag auf dem Gerät: spart nach jedem App-Start eine Runde zum Anbieter
const FEED_KEY = 'gbfsFeeds';
let feedMem = null;
const feedStore = () => (feedMem ||= lsGet(FEED_KEY) || {});
const renew = new Set();
function kept(key, fn) {
  return cached(key, DAY, async () => {
    const m = feedStore(), c = Array.isArray(m[key]) && m[key][0] <= Date.now() ? m[key] : null;
    if (c && !renew.delete(key) && Date.now() - c[0] < DAY) return c[1];
    let v;
    try { v = await fn(); } catch (e) { oops(e); if (c && Date.now() - c[0] < 7 * DAY && !gone(e)) return c[1]; throw e; }
    delete m[key]; if (JSON.stringify(v).length < 8000) m[key] = [Date.now(), v];
    // höchstens 90 Einträge, die ältesten gehen zuerst
    const ks = Object.keys(m).sort((a, b) => m[a][0] - m[b][0]); for (const k of ks.slice(0, Math.max(0, ks.length - 90))) delete m[k];
    lsSet(FEED_KEY, m);
    return v;
  });
}
const gone = (e) => e?.status === 404 || e?.status === 410;
/** Gemerktes erneuern, wenn es mindestens 10 Minuten alt ist; sonst false */
const again = (key) => { const c = feedStore()[key]; if (!c || Date.now() - c[0] < 10 * 60000) return false; renew.add(key); cached.drop(key); return true; };
async function feedUrls(sys) {
  return kept('disc:' + sys.url, async () => {
    const j = await httpJson(sys.url, { timeoutMs: 20000 });
    const d = j?.data || {};
    const feeds = Array.isArray(d.feeds) ? d.feeds : (d.de || d.en || d[Object.keys(d)[0]] || {}).feeds || [];
    const urls = {};
    for (const f of feeds) if (f && typeof f.name === 'string') urls[f.name] = safeUrl(f.url);
    if (!Object.keys(urls).length) throw new Error('Anbieter liefert keine Adressen');
    return urls;
  });
}
// Website bzw. App des Anbieters (Fallback, wenn ein Fahrzeug keinen eigenen Miet-Link hat)
async function sysHome(u) {
  if (!u.system_information) return '';
  try {
    return await kept('sysinfo:' + u.system_information, async () => {
      const d = (await httpJson(u.system_information, { timeoutMs: 15000 }))?.data || {};
      const ra = d.rental_apps || {};
      const url = Array.isArray(d.url) ? d.url[0]?.text : d.url;
      return safeUrl(ra.android?.store_uri) || safeUrl(url) || '';
    });
  } catch ($e) { oops($e); return ''; }
}
async function vehicleTypes(u) {
  if (!u.vehicle_types) return {};
  try {
    return await kept('vt:' + u.vehicle_types, async () => {
      const types = {}, vt = await httpJson(u.vehicle_types, { timeoutMs: 20000 });
      for (const t of Array.isArray(vt?.data?.vehicle_types) ? vt.data.vehicle_types : []) if (t?.vehicle_type_id != null) types[t.vehicle_type_id] = { form_factor: String(t.form_factor || ''), propulsion_type: String(t.propulsion_type || ''), name: typeName(t) };
      return types;
    });
  } catch ($e) { oops($e); return {}; }
}
/** Fahrzeuge eines Anbieters. Passen gemerkte Adressen oder Fahrzeugtypen nicht mehr, werden sie einmal erneuert */
async function feedVehicles(sys, kind) {
  try {
    const r = await readFeed(sys, kind);
    return r.stale && again(r.stale) ? (await readFeed(sys, kind)).list : r.list;
  } catch (e) { oops(e);
    if (!gone(e) || !again('disc:' + sys.url)) throw e;
    return (await readFeed(sys, kind)).list;
  }
}
async function readFeed(sys, kind = 'scooter') {
  const K = KIND[kind];
  const u = await feedUrls(sys);
  const statusUrl = u.vehicle_status || u.free_bike_status;
  if (!statusUrl && !(stationKind(kind) && u.station_status)) return { list: [] };
  // Anbieterseite, Fahrzeugtypen, Fahrzeuge und Stationen gleichzeitig holen statt nacheinander
  const [home, types, st, stations] = await Promise.all([sysHome(u), vehicleTypes(u),
    statusUrl ? cached('st:' + statusUrl, 90000, () => httpJson(statusUrl, { timeoutMs: 25000 }), { stale: STALE }) : null,
    stationKind(kind) && u.station_information && u.station_status ? stationData(u) : null]);
  const list = st?.data?.vehicles || st?.data?.bikes || [];
  const knownTypes = Object.keys(types).length > 0;
  // Gebiet des Feeds merken (alle Fahrzeuge, nicht nur Roller)
  let bs = 90, bw = 180, bn = -90, be = -180;
  for (const v of Array.isArray(list) ? list : []) {
    const la = num(v?.lat), lo = num(v?.lon);
    if (la == null || lo == null) continue;
    if (la < bs) bs = la; if (la > bn) bn = la; if (lo < bw) bw = lo; if (lo > be) be = lo;
  }
  if (bn >= bs) { const g = geoStore(); g['bb:' + sys.id] = [bs, bw, bn, be, Date.now()]; lsSet(GEO_KEY, g); }
  const out = [];
  for (const v of Array.isArray(list) ? list : []) {
    if (!v || v.is_reserved === true || v.is_disabled === true || v.is_reserved === 1 || v.is_disabled === 1) continue;
    const lat = num(v.lat), lon = num(v.lon);
    if (lat == null || lon == null) continue;
    const t = types[v.vehicle_type_id];
    // Ohne Typangaben nur Anbieter zählen, die (fast) nur diese Fahrzeugart haben
    if (knownTypes ? !(t && K.typeOk(t.form_factor)) : !K.fallback.test(sys.name)) continue;
    const pct = num(v.current_fuel_percent);
    out.push({
      id: String(v.vehicle_id || v.bike_id || `${lat},${lon}`).slice(0, 80), lat, lon,
      op: sys.name, range: num(v.current_range_meters),
      fuel: pct == null ? null : pct <= 1 ? pct * 100 : pct,
      type: typeName(t),
      seated: /seated/i.test(t?.form_factor || ''), prop: t?.propulsion_type || '',
      app: rentUrl(v.rental_uris?.android, v.rental_uris?.web), home,
      src: `${sys.name} (GBFS)`,
    });
  }
  if (stations) out.push(...feedStations(sys, stations, types, kind, home));
  const neu = knownTypes && (Array.isArray(list) ? list : []).some((v) => v?.vehicle_type_id != null && !types[v.vehicle_type_id]);
  return { list: out, stale: neu ? 'vt:' + u.vehicle_types : '' };
}
const typeName = (t) => !t?.name ? '' : String(typeof t.name === 'string' ? t.name : (t.name.find?.((x) => /^de/i.test(x?.language))?.text || t.name[0]?.text || '')).slice(0, 60);
const txt = (v) => String(!v ? '' : typeof v === 'string' ? v : (v.find?.((x) => /^de/i.test(x?.language))?.text || v[0]?.text || '')).slice(0, 100);
// Stationsgebundenes Carsharing (z. B. Stadtmobil, teilAuto): Stationen mit freien Autos
const stationData = (u) => Promise.all([
  cached('si:' + u.station_information, 6 * 3600000, () => httpJson(u.station_information, { timeoutMs: 25000 })),
  cached('ss:' + u.station_status, 90000, () => httpJson(u.station_status, { timeoutMs: 25000 }), { stale: STALE }),
]);
const NO_STATIONS = /^dott\b/i;
function feedStations(sys, [info, stat], types, kind = 'car', home = '') {
  const K = KIND[kind];
  const list = (v) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === 'object'), byId = new Map(list(stat?.data?.stations).map((x) => [String(x.station_id), x]));
  const out = [];
  // Dott meldet als „Station“ nur Abstellflächen mit festen Sollzahlen, nicht wie viele Räder wirklich dort stehen
  if (NO_STATIONS.test(sys.name)) return out;
  for (const s of list(info?.data?.stations)) {
    const lat = num(s?.lat), lon = num(s?.lon);
    if (lat == null || lon == null) continue;
    const ss = byId.get(String(s.station_id)) || {};
    const vta = list(ss.vehicle_types_available);
    const avail = vta.filter((a) => K.typeOk(types[a.vehicle_type_id]?.form_factor) && num(a.count) > 0);
    // Ohne Typangaben: nur Anbieter, die (fast) nur diese Fahrzeugart haben
    if (!avail.length && (vta.some((a) => types[a.vehicle_type_id]) || !K.fallback.test(sys.name))) continue;
    const n = avail.length ? avail.reduce((a, b) => a + num(b.count), 0) : num(ss.num_vehicles_available ?? ss.num_bikes_available);
    if (!n || ss.is_renting === false) continue;
    out.push({ station: true, id: 'st:' + String(s.station_id).slice(0, 60), lat, lon, op: sys.name, name: txt(s.name), addr: txt(s.address), n,
      types: avail.map((a) => [typeName(types[a.vehicle_type_id]), num(a.count)]).filter((x) => x[0]),
      app: rentUrl(s.rental_uris?.android, s.rental_uris?.web), home, src: `${sys.name} (GBFS)` });
  }
  return out;
}

// --- Transitous ----------------------------------------------------------------
async function transitous(b, kind = 'scooter') {
  const K = KIND[kind];
  const q = `min=${b.s.toFixed(4)},${b.w.toFixed(4)}&max=${b.n.toFixed(4)},${b.e.toFixed(4)}&withZones=false&withStations=${stationKind(kind)}`;
  const j = await cached('tt:' + q, 60000, () => httpJson(`${TT}/rentals?${q}`, { timeoutMs: 30000 }), { stale: STALE });
  const prov = new Map((j?.providers || []).map((p) => [p.id, p]));
  const names = new Set();
  for (const p of j?.providers || []) { names.add(normName(p.name)); names.add(normName(p.groupId)); }
  const out = [];
  const stationIds = new Set();
  if (stationKind(kind)) {
    for (const s of Array.isArray(j?.stations) ? j.stations : []) {
      if (!s || !(s.formFactors || []).some(K.ttOk) || s.isRenting === false) continue;
      const lat = num(s.lat), lon = num(s.lon), n = num(s.numVehiclesAvailable);
      if (lat == null || lon == null || !n) continue;
      stationIds.add(s.id);
      const p = prov.get(s.providerId); if (NO_STATIONS.test(p?.name || '')) continue;
      const types = Object.entries(s.vehicleTypesAvailable || {}).map(([id, c]) => [String((p?.vehicleTypes || []).find((t) => t.id === id)?.name || '').slice(0, 60), num(c)]).filter((x) => x[0] && x[1] > 0);
      out.push({ station: true, id: String(s.id).slice(0, 80), lat, lon, op: String(p?.name || s.providerGroupId || 'Carsharing').slice(0, 60),
        name: String(s.name || '').slice(0, 100), addr: String(s.address || '').slice(0, 100), n, types,
        app: rentUrl(s.rentalUriAndroid, s.rentalUriWeb), home: safeUrl(p?.url) || safeUrl(p?.purchaseUrl), src: `${p?.name || 'GBFS'} über Transitous` });
    }
  }
  for (const v of Array.isArray(j?.vehicles) ? j.vehicles : []) {
    if (!v || !K.ttOk(v.formFactor) || v.isReserved || v.isDisabled) continue;
    if (stationKind(kind) && v.stationId && stationIds.has(v.stationId)) continue; // steht an einer Station: dort aufgeführt
    const lat = num(v.lat), lon = num(v.lon);
    if (lat == null || lon == null) continue;
    const p = prov.get(v.providerId);
    const type = (p?.vehicleTypes || []).find((t) => t.id === v.typeId);
    out.push({
      id: String(v.id || `${lat},${lon}`).slice(0, 80), lat, lon,
      op: String(p?.name || v.providerGroupId || 'Leihroller').slice(0, 60), range: null, fuel: null,
      type: String(type?.name || '').slice(0, 60), seated: /seated/i.test(v.formFactor), prop: v.propulsionType || type?.propulsionType || '',
      ret: v.returnConstraint || '',
      app: rentUrl(v.rentalUriAndroid, v.rentalUriWeb), home: safeUrl(p?.url) || safeUrl(p?.purchaseUrl),
      src: `${p?.name || 'GBFS'} über Transitous`,
    });
  }
  return { list: out, names };
}

// Markenname: erstes Wort („Dott berlin“ → Dott, „Bolt Technology OÜ“ → Bolt)
const opName = (s) => { const w = String(s || '').trim().split(/\s+/)[0] || 'Leihroller'; return w[0].toUpperCase() + w.slice(1); };
// Miet-Knopf: App des Anbieters (mit dem Link zu diesem Fahrzeug), sonst Link bzw. Website des Anbieters
const rentOf = (v, what, op) => { const app = appOf(v), brand = RENT_APPS.find((x) => x[1] === app)?.[2] || op; return app ? { app, url: v.app, label: v.app ? `${what} mieten` : `${brand}-App öffnen`, sub: v.app ? `öffnet die ${brand}-App (nicht installiert: Play Store)` : 'Anbieter liefert keinen Link zu einzelnen Fahrzeugen – dort in der Karte wählen' } : rentWeb(v, what, op); };
const rentWeb = (v, what, brand) => (safeUrl(v.app) ? { url: v.app, label: `${what} mieten`, sub: v.station ? `öffnet ${brand} für diese Station` : `öffnet ${brand} direkt bei diesem Fahrzeug` }
  : v.home ? { url: v.home, label: `${brand} öffnen`, sub: 'Anbieter liefert keinen Link zu einzelnen Fahrzeugen – dort in der Karte wählen' } : null);
function toItem(v) {
  const brand = opName(v.op);
  const rows = [['Anbieter', brand], ['Fahrzeug', v.type || (v.seated ? 'E-Roller (Sitz)' : 'E-Tretroller')]];
  if (v.range != null) rows.push(['Reichweite', v.range >= 1000 ? `${(v.range / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(v.range)} m`]);
  if (v.fuel != null) rows.push(['Akku', `${Math.round(v.fuel)} %`]);
  const low = v.fuel != null ? v.fuel < 20 : v.range != null ? v.range < 3000 : false;
  return {
    id: 'sc:' + v.id, lat: v.lat, lon: v.lon, glyph: 'scooter', color: low ? '#94a3b8' : COLOR, live: false,
    title: `E-Scooter ${brand}`, sub: 'Leihroller · frei',
    badges: v.fuel != null ? [{ cls: low ? 'closed' : 'open', text: `Akku ${Math.round(v.fuel)} %` }]
      : v.range != null ? [{ cls: low ? 'closed' : 'open', text: `Reichweite ${rows.find((r) => r[0] === 'Reichweite')[1]}` }] : [],
    rows, links: [], rent: rentOf(v, 'Diesen Roller', brand), src: v.src,
  };
}

// Carsharing: Auto oder Transporter frei an einer Stelle / Station mit freien Autos
const PROP = { electric: 'Elektro', electric_assist: 'Elektro', combustion: 'Verbrenner', combustion_diesel: 'Diesel', hybrid: 'Hybrid', plug_in_hybrid: 'Plug-in-Hybrid', hydrogen_fuel_cell: 'Wasserstoff' };
const RET = { ROUNDTRIP_STATION: 'zurück zur selben Station', ANY_STATION: 'an jeder Station des Anbieters', FREE_FLOATING: 'frei im Geschäftsgebiet' };
// Carsharing: ganzer Anbietername ohne angehängte Stadt ("Stadtmobil Stuttgart" → "Stadtmobil", "Die Grüne Flotte" bleibt)
const carBrand = (s) => String(s || 'Carsharing').trim().replace(/\s+(Stuttgart|Karlsruhe|Freiburg|Berlin|Hamburg|München|Köln|Frankfurt|Hannover|Bremen|Leipzig|Dresden|Rhein-Neckar|Rhein-Main|Rhein-Ruhr|Südbaden|Ortenau|Heilbronn|Ulm|Tübingen|Konstanz|Mannheim|Heidelberg)\b.*$/i, '') || 'Carsharing';
function carItem(v) {
  const brand = carBrand(v.op);
  if (v.station) {
    const vans = v.types.filter(([t]) => VAN.test(t)).reduce((a, [, c]) => a + c, 0);
    const rows = [['Anbieter', v.op], ['Adresse', v.addr], ['Frei', `${v.n} ${v.n === 1 ? 'Fahrzeug' : 'Fahrzeuge'}${vans ? ` (davon ${vans} Transporter)` : ''}`],
      ['Fahrzeuge', v.types.map(([t, c]) => (c > 1 ? `${c} × ` : '') + t).join('\n')]];
    return { id: 'cs:' + v.id, lat: v.lat, lon: v.lon, glyph: vans && vans === v.n ? 'truck' : 'car', color: CAR_COLOR, live: false,
      title: v.name || `${brand}-Station`, sub: `Carsharing-Station · ${brand}`, badges: [{ cls: 'open', text: `${v.n} frei` }],
      rows: rows.filter((r) => r[1]), links: [], rent: rentOf(v, 'Hier', brand), src: v.src };
  }
  const van = VAN.test(v.type);
  const rows = [['Anbieter', v.op], ['Fahrzeug', v.type || (van ? 'Transporter' : 'Auto')], ['Antrieb', PROP[String(v.prop).toLowerCase()] || ''], ['Rückgabe', RET[v.ret] || '']];
  if (v.range != null) rows.push(['Reichweite', `${Math.round(v.range / 1000)} km`]);
  if (v.fuel != null) rows.push([/elec/i.test(v.prop) ? 'Akku' : 'Tank', `${Math.round(v.fuel)} %`]);
  return { id: 'cv:' + v.id, lat: v.lat, lon: v.lon, glyph: van ? 'truck' : 'car', color: CAR_COLOR, live: false,
    title: `${brand} ${v.type || (van ? 'Transporter' : 'Auto')}`.trim(), sub: `${van ? 'Transporter' : 'Auto'} · Carsharing · frei`,
    badges: v.fuel != null ? [{ cls: v.fuel < 20 ? 'closed' : 'open', text: `${/elec/i.test(v.prop) ? 'Akku' : 'Tank'} ${Math.round(v.fuel)} %` }] : [],
    rows: rows.filter((r) => r[1]), links: [], rent: rentOf(v, van ? 'Diesen Transporter' : 'Dieses Auto', brand), src: v.src };
}

// Leihrad: einzelnes Rad oder Station mit freien Rädern
const bikeBrand = (s) => { const w = String(s || 'Leihrad').trim(); return /nextbike/i.test(w) ? 'nextbike' : /call ?a ?bike/i.test(w) ? 'Call a Bike' : /^dott\b/i.test(w) ? 'Dott' : carBrand(w); };
function bikeItem(v) {
  const brand = bikeBrand(v.op);
  const cargo = (t) => /cargo|lasten/i.test(t);
  // Typnamen vereinheitlichen und gleiche zusammenzählen („bike“, „Fahrrad“, „Fahrrad“ → „3 × Fahrrad“)
  const tn = (t) => (/^(bike|bicycle|classic|standard|normal)$/i.test(t) ? 'Fahrrad' : /^e-?bike$|^electric|pedelec/i.test(t) ? 'E-Bike' : /^cargo/i.test(t) ? 'Lastenrad' : t);
  if (v.station) {
    const m = new Map();
    for (const [t, c] of v.types) m.set(tn(t), (m.get(tn(t)) || 0) + (c || 0));
    v = { ...v, types: [...m] };
    const rows = [['Anbieter', v.op], ['Adresse', v.addr], ['Frei', `${v.n} ${v.n === 1 ? 'Rad' : 'Räder'}`],
      ['Räder', v.types.map(([t, c]) => (c > 1 ? `${c} × ` : '') + t).join('\n')]];
    return { id: 'bs:' + v.id, lat: v.lat, lon: v.lon, glyph: 'bike', color: BIKE_COLOR, live: false,
      title: v.name || `${brand}-Station`, sub: `Leihrad-Station · ${brand}`, badges: [{ cls: 'open', text: `${v.n} frei` }],
      rows: rows.filter((r) => r[1]), links: [], rent: rentOf(v, 'Hier ein Rad', brand), src: v.src };
  }
  const ebike = /elec/i.test(v.prop);
  const kind = cargo(v.type) ? (ebike ? 'E-Lastenrad' : 'Lastenrad') : ebike ? 'E-Bike' : 'Fahrrad';
  const rows = [['Anbieter', v.op], ['Rad', tn(v.type) || kind], ['Rückgabe', RET[v.ret] || '']];
  if (v.range != null) rows.push(['Reichweite', `${Math.round(v.range / 1000)} km`]);
  if (v.fuel != null) rows.push(['Akku', `${Math.round(v.fuel)} %`]);
  return { id: 'bv:' + v.id, lat: v.lat, lon: v.lon, glyph: 'bike', color: BIKE_COLOR, live: false,
    title: `${brand} ${kind}`, sub: `${kind} · Leihrad · frei`,
    badges: v.fuel != null ? [{ cls: v.fuel < 20 ? 'closed' : 'open', text: `Akku ${Math.round(v.fuel)} %` }] : [],
    rows: rows.filter((r) => r[1]), links: [], rent: rentOf(v, `Dieses ${kind === 'Fahrrad' ? 'Rad' : kind}`, brand), src: v.src };
}

const badFeed = new Map();

// Ebene „E-Scooter“: alle freien Leihroller im Ausschnitt
export const loadScooters = (b, zoom, part) => loadSharing(b, zoom, 'scooter', part);
// Ebene „Carsharing“: freie Autos und Transporter sowie Stationen mit freien Autos
export const loadCars = (b, zoom, part) => loadSharing(b, zoom, 'car', part);
// Ebene „Leihräder“: freie Räder, E-Bikes, Lastenräder und Stationen mit freien Rädern
export const loadBikes = (b, zoom, part) => loadSharing(b, zoom, 'bike', part);
/** part(fn): Zwischenstand anbieten – fn() liefert die bisherigen Einträge (siehe loadGeneric). */
async function loadSharing(b, zoom, kind, part) {
  const label = { car: 'Carsharing', bike: 'Leihräder', scooter: 'E-Scooter' }[kind], minZ = { car: CAR_MIN_ZOOM, bike: BIKE_MIN_ZOOM, scooter: SCOOTER_MIN_ZOOM }[kind];
  if (zoom < minZ) return { items: [], note: `${label}: ab Zoomstufe ${minZ} (näher heranzoomen)` };
  const lat = (b.n + b.s) / 2, lon = (b.e + b.w) / 2;
  const notes = [];
  let tt = null;             // Transitous: { list, names }
  const got = [];            // eigene Feeds der Anbieter: [Name, Fahrzeuge]
  const off = new Set();     // Anbieter, die gerade nicht antworten
  // Alles Bisherige ohne Doppelte: Transitous zuerst, eigene Feeds nur für Anbieter, die dort fehlen
  const build = () => {
    const seen = new Set(), items = [];
    const add = (v) => {
      if (items.length >= 3000 || v.lat < b.s || v.lat > b.n || v.lon < b.w || v.lon > b.e) return;
      const k = normName(opName(v.op)).split(' ')[0] + ':' + v.id;
      if (seen.has(k) || seen.has('id:' + v.id)) return;
      seen.add(k); seen.add('id:' + v.id);
      items.push(kind === 'car' ? carItem(v) : kind === 'bike' ? bikeItem(v) : toItem(v));
    };
    tt?.list.forEach(add);
    for (const [name, list] of got) if (!tt?.names.has(name)) list.forEach(add);
    return items;
  };
  // Anbieter-Verzeichnis parallel zu Transitous zuordnen (beim ersten Mal in einer Stadt dauert das ein paar Sekunden)
  const feedsP = nearbyFeeds(lat, lon, kind);
  feedsP.catch(($e) => { oops($e); });
  const ttP = transitous(b, kind).then((r) => { tt = r; }, (e) => { notes.push('Transitous: ' + e.message); });
  // Transitous kennt die meisten Anbieter – erst danach steht fest, welche eigenen Feeds noch fehlen.
  // Antwortet es ausnahmsweise nicht zügig, nicht länger darauf warten
  await Promise.race([ttP, sleep(4000)]);
  if (tt) part?.(build);

  let pending = 0;
  try {
    const r = await feedsP;
    pending = r.pending;
    // Wer hier kürzlich noch Fahrzeuge hatte und jetzt nicht antwortet, wird genannt; eingestellte Anbieter werden still übersprungen
    const miss = (f) => { if (Array.isArray(geoStore()['bb:' + f.id])) off.add((kind === 'bike' ? bikeBrand : kind === 'car' ? carBrand : opName)(f.name)); };
    const todo = r.feeds.filter((f) => {
      const p = badFeed.get(kind + f.id), rest = p?.t > Date.now(), own = !tt?.names.has(normName(f.name));
      if (own && rest && !p.gone) miss(f);
      return own && !rest;
    });
    // höchstens 3 Feeds gleichzeitig
    await Promise.all([0, 1, 2].map(async () => {
      for (let f; !part?.left?.() && (f = todo.shift());) {
        try { got.push([normName(f.name), await feedVehicles(f, kind)]); part?.(build); }
        catch (e) { oops(e);
          // eingestellt: eine Stunde Pause; Störung beim Anbieter: 10 Minuten; kein Netz: gleich wieder
          badFeed.set(kind + f.id, { t: Date.now() + (gone(e) ? 60 : e?.status ? 10 : 0.5) * 60000, gone: gone(e) }); if (!gone(e)) miss(f);
        }
      }
    }));
  } catch (e) { oops(e); notes.push('GBFS-Verzeichnis: ' + e.message); }
  await ttP;
  if (off.size) notes.push(`${label}: ${[...off].slice(0, 3).join(', ')} gerade nicht abrufbar`);
  const items = build();
  // Keine Fahrzeuge in der Nähe: keine Meldung (leere Ebene reicht)
  if (pending && !items.length) notes.push(`${label}: ${pending} Anbieter-Städte werden noch zugeordnet …`);
  const err = !items.length && notes.some((n) => /^(Transitous|GBFS-Verzeichnis):/.test(n));
  return { items, note: notes.slice(0, 2).join(' · '), err };
}
