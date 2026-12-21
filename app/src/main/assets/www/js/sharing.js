// Öffentliche E-Scooter (Leihroller) aus offenen GBFS-Daten.
// 1. Transitous fasst viele GBFS-Feeds zusammen (eine Anfrage je Kartenausschnitt).
// 2. Zusätzlich die öffentlichen Feeds der Scooter-Anbieter aus dem GBFS-Verzeichnis
//    von MobilityData (Lime, Dott, Voi, Bolt, Bird, Zeus …), für Städte ohne Transitous-Abdeckung.
// Keine Schlüssel, kein Konto: nur frei veröffentlichte Feeds (ohne Anmeldung) werden benutzt.

import { httpJson, httpText } from './net.js';

const TT = 'https://api.transitous.org/api/v1';
const CATALOG = 'https://raw.githubusercontent.com/MobilityData/gbfs/master/systems.csv';
const PHOTON = 'https://photon.komoot.io';
export const SCOOTER_MIN_ZOOM = 14;
const COLOR = '#14b8a6';

// Anbieter, die (auch) E-Tretroller verleihen. Fahrräder und Mopeds werden über den Fahrzeugtyp herausgefiltert.
const SCOOTER_OPS = /\b(lime|dott|tier|voi|bolt|bird|zeus|hopp|link|spin|neuron|beam|ryde|superpedestrian|yoio|atom|veo|scoot|e-?scooter|scooter|roller)\b/i;
const isScooterType = (ff) => /^scooter(_standing|_seated)?$/i.test(String(ff || ''));

// --- kleine Helfer --------------------------------------------------------------
const mem = new Map(); // key -> { t, v }
const inflight = new Map();
async function cached(key, ttl, fn) {
  const c = mem.get(key);
  if (c && Date.now() - c.t < ttl) return c.v;
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const v = await fn();
      if (mem.size > 200) for (const [k, e] of mem) if (Date.now() - e.t > 10 * 60000) mem.delete(k);
      mem.set(key, { t: Date.now(), v });
      return v;
    } finally { inflight.delete(key); }
  })();
  inflight.set(key, p);
  return p;
}
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* Speicher voll: ohne Cache weiter */ } };
const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const normName = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const distKm = (a, b, c, d) => {
  const r = Math.PI / 180, x = (d - b) * r * Math.cos(((a + c) / 2) * r), y = (c - a) * r;
  return Math.sqrt(x * x + y * y) * 6371;
};
const safeUrl = (u) => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : '');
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

const CAT_KEY = 'gbfsCatalog';
async function catalog() {
  return cached('catalog', 6 * 3600000, async () => {
    const st = lsGet(CAT_KEY);
    if (st && Array.isArray(st.list) && Date.now() - st.t < 7 * 86400000) return st.list;
    try {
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
        if (!SCOOTER_OPS.test(name) && !SCOOTER_OPS.test(url)) continue;
        list.push({ cc: (r[iCC] || '').trim().toUpperCase(), name: name.slice(0, 80), loc: (r[iLoc] || '').trim().slice(0, 80),
          id: (r[iId] || '').trim().slice(0, 80) || url, url });
      }
      lsSet(CAT_KEY, { t: Date.now(), list });
      return list;
    } catch (e) {
      if (st && Array.isArray(st.list)) return st.list; // altes Verzeichnis besser als keins
      throw e;
    }
  });
}

// --- Land des Kartenausschnitts und Lage der Anbieter-Städte (Photon, dauerhaft gemerkt) ---
const GEO_KEY = 'gbfsGeo';
let geo = null; // id -> [lat, lon] | 0 (nicht gefunden)
const geoStore = () => (geo ||= lsGet(GEO_KEY) || {});
let geoQueue = Promise.resolve();
let lastPhoton = 0;
// Photon höflich nutzen: höchstens eine Anfrage pro Sekunde, nacheinander
function photon(path) {
  const run = geoQueue.then(async () => {
    const wait = lastPhoton + 1100 - Date.now();
    if (wait > 0) await sleep(wait);
    lastPhoton = Date.now();
    return httpJson(PHOTON + path, { timeoutMs: 15000 });
  });
  geoQueue = run.catch(() => {});
  return run;
}

async function areaAt(lat, lon) {
  const k = 'cc:' + lat.toFixed(1) + ',' + lon.toFixed(1);
  const g = geoStore();
  if (g[k] && typeof g[k] === 'object' && !Array.isArray(g[k])) return g[k];
  const j = await cached('rg:' + k, 3600000, () => httpJson(`${TT}/reverse-geocode?place=${lat.toFixed(4)},${lon.toFixed(4)}`, { timeoutMs: 15000 }));
  const r = (Array.isArray(j) ? j : []).find((x) => /^[A-Z]{2}$/.test(String(x?.country || ''))) || {};
  const areas = Array.isArray(r.areas) ? r.areas : [];
  const city = areas.find((x) => x.adminLevel === 8) || areas.find((x) => x.default) || {};
  const a = { cc: String(r.country || ''), city: String(city.name || '').slice(0, 80) };
  if (a.cc) {
    // Speicher begrenzen: nicht unbegrenzt viele Kartenkacheln merken
    const ccKeys = Object.keys(g).filter((x) => x.startsWith('cc:'));
    if (ccKeys.length > 400) for (const x of ccKeys.slice(0, 200)) delete g[x];
    g[k] = a; lsSet(GEO_KEY, g);
  }
  return a;
}

// Lage einer Anbieter-Stadt: Photon (versteht englische Namen wie „Munich“), sonst Transitous
async function lookupPlace(q, cc) {
  try {
    const j = await photon(`/api?q=${encodeURIComponent(q)}&limit=5&lang=en&osm_tag=place`);
    const f = (j?.features || []).find((x) => String(x?.properties?.countrycode || '').toUpperCase() === cc);
    if (f && (f.properties?.type === 'country' || f.properties?.osm_value === 'country')) return 'country';
    const c = f?.geometry?.coordinates;
    if (Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])) return [c[1], c[0]];
    if (Array.isArray(j?.features)) return 0; // Antwort da, aber nichts gefunden
  } catch { /* Photon nicht erreichbar: Transitous versuchen */ }
  const j = await httpJson(`${TT}/geocode?text=${encodeURIComponent(q)}`, { timeoutMs: 15000 });
  const f = (Array.isArray(j) ? j : []).find((x) => x?.country === cc && Number.isFinite(x.lat) && Number.isFinite(x.lon));
  return f ? [f.lat, f.lon] : 0;
}

async function placeOf(sys) {
  const g = geoStore();
  if (sys.id in g) return g[sys.id] || null;
  const q = (sys.loc || sys.name.replace(SCOOTER_OPS, '')).trim();
  let land = '';
  try { land = new Intl.DisplayNames(['en'], { type: 'region' }).of(sys.cc) || ''; } catch { /* egal */ }
  // Landesweiter Feed (z. B. Voi „Germany“)
  const pos = !q ? 0 : normName(q) === normName(land) || q.toUpperCase() === sys.cc ? 'country' : await lookupPlace(q, sys.cc);
  g[sys.id] = pos; lsSet(GEO_KEY, g);
  return pos || null;
}

// Restliche Anbieter-Städte im Hintergrund zuordnen (einmalig, danach dauerhaft gemerkt)
let bgRunning = false;
async function resolveRest(list) {
  if (bgRunning) return;
  bgRunning = true;
  try { for (const sys of list) { if (!(sys.id in geoStore())) { try { await placeOf(sys); } catch { /* später erneut */ } } } }
  finally { bgRunning = false; }
}

// Feeds, die für den Kartenausschnitt in Frage kommen (Stadt ≤ 35 km entfernt oder landesweit)
async function nearbyFeeds(lat, lon) {
  const list = await catalog();
  let area = { cc: '', city: '' };
  try { area = await areaAt(lat, lon); } catch { /* ohne Land: nur bereits bekannte Städte */ }
  const g = geoStore();
  const inCountry = area.cc ? list.filter((s) => s.cc === area.cc) : list;
  // Anbieter der eigenen Stadt sofort zuordnen, den Rest im Hintergrund
  const city = normName(area.city);
  if (city) {
    for (const sys of inCountry) {
      if (sys.id in g) continue;
      if (normName(sys.loc) === city || ` ${normName(sys.name)} `.includes(` ${city} `)) { try { await placeOf(sys); } catch { /* weiter */ } }
    }
  }
  const unknown = area.cc ? inCountry.filter((s) => !(s.id in g)) : [];
  if (unknown.length) resolveRest(unknown);
  const feeds = inCountry.filter((sys) => {
    const p = g[sys.id];
    if (!(p === 'country' || (Array.isArray(p) && distKm(lat, lon, p[0], p[1]) <= 35))) return false;
    // Tatsächliches Gebiet des Feeds schon bekannt? Dann nur laden, wenn der Ausschnitt darin liegt
    // (z. B. „Voi Germany“ hat nur Roller in Baden-Württemberg: nicht in Hamburg jedes Mal 2 MB laden)
    const bb = g['bb:' + sys.id];
    if (Array.isArray(bb) && Date.now() - bb[4] < 7 * 86400000) {
      const pad = 0.05;
      if (lat < bb[0] - pad || lat > bb[2] + pad || lon < bb[1] - pad || lon > bb[3] + pad) return false;
    }
    return true;
  });
  return { feeds, pending: unknown.length };
}

// --- einen GBFS-Feed lesen (v2 und v3) ------------------------------------------
async function feedUrls(sys) {
  return cached('disc:' + sys.url, 24 * 3600000, async () => {
    const j = await httpJson(sys.url, { timeoutMs: 20000 });
    const d = j?.data || {};
    const feeds = Array.isArray(d.feeds) ? d.feeds : (d.de || d.en || d[Object.keys(d)[0]] || {}).feeds || [];
    const urls = {};
    for (const f of feeds) if (f && typeof f.name === 'string') urls[f.name] = safeUrl(f.url);
    return urls;
  });
}
async function feedVehicles(sys) {
  const u = await feedUrls(sys);
  const statusUrl = u.vehicle_status || u.free_bike_status;
  if (!statusUrl) return [];
  let types = {};
  if (u.vehicle_types) {
    try {
      const vt = await cached('vt:' + u.vehicle_types, 24 * 3600000, () => httpJson(u.vehicle_types, { timeoutMs: 20000 }));
      for (const t of vt?.data?.vehicle_types || []) if (t?.vehicle_type_id != null) types[t.vehicle_type_id] = t;
    } catch { types = {}; }
  }
  const st = await cached('st:' + statusUrl, 90000, () => httpJson(statusUrl, { timeoutMs: 25000 }));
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
    // Ohne Typangaben nur Anbieter zählen, die (fast) nur Tretroller haben
    if (knownTypes ? !(t && isScooterType(t.form_factor)) : !/\b(lime|dott|tier|voi|bird|zeus|hopp|link|spin|neuron|beam)\b/i.test(sys.name)) continue;
    const pct = num(v.current_fuel_percent);
    out.push({
      id: String(v.vehicle_id || v.bike_id || `${lat},${lon}`).slice(0, 80), lat, lon,
      op: sys.name, range: num(v.current_range_meters),
      fuel: pct == null ? null : pct <= 1 ? pct * 100 : pct,
      type: t?.name ? (typeof t.name === 'string' ? t.name : (t.name[0]?.text || '')) : '',
      seated: /seated/i.test(t?.form_factor || ''),
      app: safeUrl(v.rental_uris?.android) || safeUrl(v.rental_uris?.web) || '',
      src: `${sys.name} (GBFS)`,
    });
  }
  return out;
}

// --- Transitous ----------------------------------------------------------------
async function transitous(b) {
  const q = `min=${b.s.toFixed(4)},${b.w.toFixed(4)}&max=${b.n.toFixed(4)},${b.e.toFixed(4)}&withZones=false&withStations=false`;
  const j = await cached('tt:' + q, 60000, () => httpJson(`${TT}/rentals?${q}`, { timeoutMs: 30000 }));
  const prov = new Map((j?.providers || []).map((p) => [p.id, p]));
  const names = new Set();
  for (const p of j?.providers || []) { names.add(normName(p.name)); names.add(normName(p.groupId)); }
  const out = [];
  for (const v of Array.isArray(j?.vehicles) ? j.vehicles : []) {
    if (!v || !isScooterType(v.formFactor) || v.isReserved || v.isDisabled) continue;
    const lat = num(v.lat), lon = num(v.lon);
    if (lat == null || lon == null) continue;
    const p = prov.get(v.providerId);
    const type = (p?.vehicleTypes || []).find((t) => t.id === v.typeId);
    out.push({
      id: String(v.id || `${lat},${lon}`).slice(0, 80), lat, lon,
      op: String(p?.name || v.providerGroupId || 'Leihroller').slice(0, 60), range: null, fuel: null,
      type: String(type?.name || '').slice(0, 60), seated: /seated/i.test(v.formFactor),
      app: safeUrl(v.rentalUriAndroid) || safeUrl(v.rentalUriWeb) || '',
      src: `${p?.name || 'GBFS'} über Transitous`,
    });
  }
  return { list: out, names };
}

// Markenname: erstes Wort („Dott berlin“ → Dott, „Bolt Technology OÜ“ → Bolt)
const opName = (s) => { const w = String(s || '').trim().split(/\s+/)[0] || 'Leihroller'; return w[0].toUpperCase() + w.slice(1); };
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
    rows, links: v.app ? [[`In ${brand}-App öffnen`, v.app]] : [], src: v.src,
  };
}

const badFeed = new Map();

// Ebene „E-Scooter“: alle freien Leihroller im Ausschnitt
export async function loadScooters(b, zoom) {
  if (zoom < SCOOTER_MIN_ZOOM) return { items: [], note: `E-Scooter: ab Zoomstufe ${SCOOTER_MIN_ZOOM} (näher heranzoomen)` };
  const lat = (b.n + b.s) / 2, lon = (b.e + b.w) / 2;
  const notes = [];
  const seen = new Set();
  const items = [];
  const add = (v) => {
    if (v.lat < b.s || v.lat > b.n || v.lon < b.w || v.lon > b.e) return;
    const k = normName(opName(v.op)).split(' ')[0] + ':' + v.id;
    if (seen.has(k) || seen.has('id:' + v.id)) return;
    seen.add(k); seen.add('id:' + v.id);
    items.push(toItem(v));
  };
  let ttNames = new Set();
  try {
    const r = await transitous(b);
    ttNames = r.names;
    r.list.forEach(add);
  } catch (e) { notes.push('Transitous: ' + e.message); }

  try {
    const { feeds, pending } = await nearbyFeeds(lat, lon);
    const todo = feeds.filter((f) => !ttNames.has(normName(f.name)) && !(badFeed.get(f.id) > Date.now()));
    // höchstens 3 Feeds gleichzeitig
    for (let i = 0; i < todo.length; i += 3) {
      const res = await Promise.allSettled(todo.slice(i, i + 3).map(feedVehicles));
      res.forEach((r, k) => {
        if (r.status === 'fulfilled') r.value.forEach(add);
        else badFeed.set(todo[i + k].id, Date.now() + (r.reason?.status === 404 ? 24 : 1) * 3600000); // eingestellte/gestörte Feeds still überspringen
      });
    }
    if (pending && !items.length) notes.push(`E-Scooter: ${pending} Anbieter-Städte werden noch zugeordnet …`);
  } catch (e) { notes.push('GBFS-Verzeichnis: ' + e.message); }

  if (!items.length && !notes.length) notes.push('E-Scooter: hier keine Leihroller mit offenen Daten');
  if (items.length > 3000) items.length = 3000;
  const err = !items.length && notes.some((n) => /^(Transitous|GBFS-Verzeichnis):/.test(n));
  return { items, note: notes.slice(0, 2).join(' · '), err };
}
