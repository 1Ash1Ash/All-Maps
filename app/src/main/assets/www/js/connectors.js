// Konnektoren: weitere Datenquellen mit einheitlichem Format.
// Jedes Element: { id, lat, lon, glyph, color, title, sub, badges, rows, image, links, src, line }
// rows: [[Bezeichnung, Text]], badges: [{ cls: 'open'|'closed'|'neutral'|'unknown', text }]

import { httpJson, httpJsonTwice, httpText, memo } from './net.js';
import { ROAD_BBOX } from './roadbbox.js';
import { distM } from './sources.js';
import { oops } from './errlog.js';

const cached = memo(300);
// Ein fehlerhafter Eintrag in fremden Daten soll nicht die ganze Ebene leeren
function safeMap(list, fn) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || typeof x !== 'object') continue;
    try { const r = fn(x); if (r) out.push(r); } catch ($e) { oops($e); /* Eintrag überspringen */ }
  }
  return out;
}
const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (typeof v === 'string' ? v : '');
const n = (v) => (v == null || v === '' ? null : Number.isFinite(+v) ? +v : null);
const inBox = (b, lat, lon, pad = 0) => lat >= b.s - pad && lat <= b.n + pad && lon >= b.w - pad && lon <= b.e + pad;
// Design „Neon Style“ aktiv?
const isNeon = () => document.documentElement.dataset.style === 'neon';
const center = (b) => ({ lat: (b.n + b.s) / 2, lon: (b.e + b.w) / 2 });
const DT_FMT = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const fmtDT = (d) => { const x = new Date(d); return isNaN(x) ? '' : DT_FMT.format(x); };

// ---------------------------------------------------------------------------
// Autobahn GmbH: Baustellen, Warnungen (Stau, Gefahren), Sperrungen
const AB = 'https://verkehr.autobahn.de/o/autobahn';
const AB_SVC = {
  warning: { glyph: 'triangle-alert', color: '#f97316', neon: '#FF8A3D', label: 'Verkehrsmeldung' },
  closure: { glyph: 'ban', color: '#dc2626', neon: '#FF3B4E', label: 'Sperrung' },
  roadworks: { glyph: 'construction', color: '#f59e0b', neon: '#FF9F1C', label: 'Baustelle' },
};

/** Meldungen einer Autobahn (svc: warning | closure | roadworks), 5 min zwischengespeichert */
export async function fetchAutobahn(road, svc) {
  const d = await cached(`ab:${road}:${svc}`, 5 * 60000, () => httpJson(`${AB}/${encodeURIComponent(road)}/services/${svc}`), { stale: 30 * 60000 });
  return d && Array.isArray(d[svc]) ? d[svc] : [];
}
/** part(fn): Zwischenstand anbieten – fn() liefert die bisherigen Einträge (siehe loadGeneric). */
export async function loadAutobahn(bbox, zoom, part) {
  if (zoom < 8) return { items: [], note: 'Autobahn: ab Zoomstufe 8' };
  const roads = Object.entries(ROAD_BBOX)
    .filter(([, r]) => !r || !(r[0] > bbox.n || r[2] < bbox.s || r[1] > bbox.e || r[3] < bbox.w))
    .map(([k]) => k);
  if (roads.length > 14) return { items: [], note: 'Autobahn: näher heranzoomen' };
  const tasks = [];
  for (const road of roads) for (const svc of Object.keys(AB_SVC)) tasks.push({ road, svc });
  // Höchstens 4 Anfragen gleichzeitig an die Autobahn-API (Fair Use)
  const res = [], total = tasks.length;
  let firstErr = null, failed = 0;
  const worker = async () => {
    for (let t; !part?.left?.() && (t = tasks.shift());) {
      try {
        res.push({ ...t, list: await fetchAutobahn(t.road, t.svc) });
        if (res.length + failed < total) part?.(() => autobahnItems(res, bbox));
      } catch (e) { oops(e); failed++; firstErr = firstErr || e; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, total) }, worker));
  if (total && failed === total) throw firstErr;
  return { items: autobahnItems(res, bbox), note: failed ? 'Autobahn: ein Teil der Meldungen ist gerade nicht abrufbar' : '' };
}
function autobahnItems(res, bbox) {
  const items = [];
  const seen = new Set();
  for (const { svc, list } of res) {
    items.push(...safeMap(list, (it) => {
      const lat = n(it.coordinate?.lat), lon = n(it.coordinate?.long);
      if (lat == null || lon == null || !inBox(bbox, lat, lon, 0.05)) return null;
      // Dieselbe Meldung kann bei zwei Autobahnen (Kreuz) auftauchen
      const key = it.identifier || `${it.title}|${lat.toFixed(4)}|${lon.toFixed(4)}`;
      if (seen.has(key)) return null;
      seen.add(key);
      const meta = AB_SVC[svc];
      const blocked = String(it.isBlocked) === 'true';
      const future = String(it.future) === 'True' || String(it.future) === 'true';
      const desc = (Array.isArray(it.description) ? it.description : []).map((x) => (x && typeof x === 'object' ? '' : String(x ?? '')).trim()).filter(Boolean).join('\n');
      const badges = [{ cls: blocked ? 'closed' : 'neutral', text: blocked ? 'Gesperrt' : meta.label }];
      if (future) badges.push({ cls: 'unknown', text: 'Geplant' });
      if (n(it.delayTimeValue)) badges.push({ cls: 'closed', text: `+${n(it.delayTimeValue)} min` });
      if (it.abnormalTrafficType === 'STATIONARY_TRAFFIC' || it.abnormalTrafficType === 'QUEUING_TRAFFIC' || /\bStau\b|stockender Verkehr/i.test(desc)) badges.push({ cls: 'closed', text: 'Stau' });
      return {
        id: 'ab:' + key, lat, lon, glyph: blocked ? 'ban' : meta.glyph, color: isNeon() ? (blocked ? AB_SVC.closure.neon : meta.neon) : blocked ? '#dc2626' : meta.color,
        title: str(it.title) || meta.label, sub: str(it.subtitle).trim(), badges,
        rows: [['Beginn', it.startTimestamp ? fmtDT(it.startTimestamp) : ''], ['Details', desc]],
        line: it.geometry?.type === 'LineString' && Array.isArray(it.geometry.coordinates) ? it.geometry.coordinates.map((p) => [n(p?.[1]), n(p?.[0])]).filter((p) => p[0] != null && p[1] != null) : null,
        src: 'Autobahn GmbH des Bundes (verkehr.autobahn.de)', dim: future, live: svc === 'warning' && !future,
      };
    }));
  }
  return items;
}

// ---------------------------------------------------------------------------
// Wetter & Unwetterwarnungen (Deutscher Wetterdienst über Bright Sky)
const WX_GLYPH = { 'clear-day': 'sun', 'clear-night': 'moon', 'partly-cloudy-day': 'cloud-sun', 'partly-cloudy-night': 'cloud-moon', cloudy: 'cloud',
  fog: 'cloud-fog', wind: 'wind', rain: 'cloud-rain', sleet: 'cloud-snow', snow: 'snowflake', hail: 'cloud-hail', thunderstorm: 'cloud-lightning' };
const WX_TEXT = { dry: 'trocken', fog: 'Nebel', rain: 'Regen', sleet: 'Schneeregen', snow: 'Schnee', hail: 'Hagel', thunderstorm: 'Gewitter' };
const SEV = { minor: ['Wetterwarnung', 'unknown'], moderate: ['Markante Warnung', 'closed'], severe: ['Unwetterwarnung', 'closed'], extreme: ['Extremes Unwetter', 'closed'] };

export async function loadWeather(bbox) {
  try {
    const r = await loadWeatherDWD(bbox);
    if (r.items.length) return r;
  } catch ($e) { oops($e); /* Ersatz unten */ }
  return loadWeatherOM(bbox);
}
// Ersatz/Ausland: Open-Meteo (frei für nicht-kommerzielle Nutzung, Modelldaten statt Messstation)
export const OM_CODE = { 0: ['klar', 'sun'], 1: ['überwiegend klar', 'cloud-sun'], 2: ['teils bewölkt', 'cloud-sun'], 3: ['bedeckt', 'cloud'], 45: ['Nebel', 'cloud-fog'], 48: ['Reifnebel', 'cloud-fog'],
  51: ['Nieselregen', 'cloud-drizzle'], 53: ['Nieselregen', 'cloud-drizzle'], 55: ['starker Niesel', 'cloud-drizzle'], 61: ['leichter Regen', 'cloud-rain'], 63: ['Regen', 'cloud-rain'], 65: ['starker Regen', 'cloud-rain'],
  66: ['gefrierender Regen', 'cloud-rain'], 67: ['gefrierender Regen', 'cloud-rain'], 71: ['leichter Schnee', 'snowflake'], 73: ['Schnee', 'snowflake'], 75: ['starker Schnee', 'snowflake'], 77: ['Schneegriesel', 'snowflake'],
  80: ['Schauer', 'cloud-rain'], 81: ['Schauer', 'cloud-rain'], 82: ['heftige Schauer', 'cloud-rain'], 85: ['Schneeschauer', 'snowflake'], 86: ['Schneeschauer', 'snowflake'],
  95: ['Gewitter', 'cloud-lightning'], 96: ['Gewitter mit Hagel', 'cloud-lightning'], 99: ['Gewitter mit Hagel', 'cloud-lightning'] };
const dc = (v, k) => (k == null ? String(v) : v.toFixed(k)).replace('.', ',');   // Zahl mit Komma
// Polarlicht-Chance als zusätzliche Zeile; das Wetter wartet darauf höchstens drei Sekunden
const auroraRow = (c) => Promise.race([import('./freedata.js').then((m) => m.aurora(c.lat, c.lon)).catch(($e) => (oops($e), '')), new Promise((r) => { setTimeout(r, 3000, ''); })]).then((t) => ['Polarlicht', t]);
async function loadWeatherOM(bbox) {
  const c = center(bbox), au = auroraRow(c);
  const key = `${c.lat.toFixed(1)},${c.lon.toFixed(1)}`;
  const d = await cached('om:' + key, 10 * 60000, () => httpJson(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat.toFixed(3)}&longitude=${c.lon.toFixed(3)}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m&timezone=auto`));
  const w = d.current || {};
  const [txt, glyph] = OM_CODE[n(w.weather_code)] || ['', 'thermometer'];
  const t = n(w.temperature_2m);
  return { items: [{
    id: 'om:' + key, lat: n(d.latitude) ?? c.lat, lon: n(d.longitude) ?? c.lon, glyph, color: '#0284c7', size: 34,
    title: 'Wetter (Modell)', sub: '', badges: [{ cls: 'neutral', text: `${t != null ? dc(t, 1) + ' °C' : ''} ${txt}`.trim() }],
    rows: [['Temperatur', t != null ? `${dc(t, 1)} °C${n(w.apparent_temperature) != null ? ` (gefühlt ${dc(n(w.apparent_temperature), 1)} °C)` : ''}` : ''],
      ['Luftfeuchte', n(w.relative_humidity_2m) != null ? `${n(w.relative_humidity_2m)} %` : ''],
      ['Wind', n(w.wind_speed_10m) != null ? `${Math.round(n(w.wind_speed_10m))} km/h aus ${n(w.wind_direction_10m) ?? '?'}°, Böen ${Math.round(n(w.wind_gusts_10m) ?? 0)} km/h` : ''],
      ['Niederschlag', n(w.precipitation) != null ? `${dc(n(w.precipitation))} mm` : ''], ['Bewölkung', n(w.cloud_cover) != null ? `${n(w.cloud_cover)} %` : ''],
      ['Luftdruck', n(w.pressure_msl) != null ? `${Math.round(n(w.pressure_msl))} hPa` : ''], await au, ['Stand', fmtDT(w.time)]],
    src: 'Open-Meteo.com (CC BY 4.0) – Modellwerte, keine Unwetterwarnungen',
  }], note: 'Wetter: Bright Sky/DWD nicht verfügbar – Ersatz Open-Meteo' };
}
async function loadWeatherDWD(bbox) {
  const c = center(bbox), au = auroraRow(c);
  const key = `${c.lat.toFixed(1)},${c.lon.toFixed(1)}`;
  const [cur, al] = await Promise.all([
    cached('wx:' + key, 10 * 60000, () => httpJson(`https://api.brightsky.dev/current_weather?lat=${c.lat.toFixed(3)}&lon=${c.lon.toFixed(3)}`)),
    cached('al:' + key, 10 * 60000, () => httpJson(`https://api.brightsky.dev/alerts?lat=${c.lat.toFixed(3)}&lon=${c.lon.toFixed(3)}`).catch((e) => { oops(e); if (e.status === 404) return { none: true }; throw e; })).catch(($e) => (oops($e), null)),   // nicht abrufbar ist etwas anderes als „keine Warnung“
  ]);
  const w = cur?.weather && typeof cur.weather === 'object' ? cur.weather : {}, st = (Array.isArray(cur?.sources) ? cur.sources : [])[0] || {};
  if (n(st.lat) == null || n(st.lon) == null) return { items: [] };
  for (const k of ['temperature', 'dew_point', 'relative_humidity', 'wind_speed_10', 'wind_direction_10', 'wind_gust_speed_10', 'precipitation_60', 'pressure_msl', 'cloud_cover', 'visibility']) w[k] = n(w[k]);
  const alerts = Array.isArray(al?.alerts) ? al.alerts.filter((a) => a && typeof a === 'object') : [];
  const badges = [{ cls: 'neutral', text: `${w.temperature != null ? dc(w.temperature, 1) + ' °C' : ''} ${WX_TEXT[w.condition] || ''}`.trim() }];
  for (const a of alerts) badges.push({ cls: (SEV[a.severity] || SEV.minor)[1], text: a.headline_de || a.event_de || 'Warnung' });
  const rows = [
    ['Temperatur', w.temperature != null ? `${dc(w.temperature, 1)} °C` : ''],
    ['Taupunkt', w.dew_point != null ? `${dc(w.dew_point, 1)} °C` : ''],
    ['Luftfeuchte', w.relative_humidity != null ? `${w.relative_humidity} %` : ''],
    ['Wind', w.wind_speed_10 != null ? `${Math.round(w.wind_speed_10)} km/h aus ${w.wind_direction_10 ?? '?'}°, Böen ${Math.round(w.wind_gust_speed_10 ?? 0)} km/h` : ''],
    ['Niederschlag (1 h)', w.precipitation_60 != null ? `${dc(w.precipitation_60)} mm` : ''],
    ['Luftdruck', w.pressure_msl != null ? `${dc(w.pressure_msl)} hPa` : ''],
    ['Bewölkung', w.cloud_cover != null ? `${w.cloud_cover} %` : ''],
    ['Sicht', w.visibility != null ? `${dc(w.visibility / 1000, 1)} km` : ''],
    await au,
    ['Messstation', `${st.station_name || ''} (${fmtDT(w.timestamp)})`],
    ['Warngebiet', al?.location?.name || ''], ['Warnungen', al?.none ? 'für diesen Ort gibt der DWD keine heraus' : al ? '' : 'gerade nicht abrufbar'],
  ];
  for (const a of alerts) rows.push([(SEV[a.severity] || SEV.minor)[0], `${a.headline_de || ''}\n${a.description_de || ''}\nGültig bis ${a.expires ? fmtDT(a.expires) : '?'}`]);
  return { items: [{
    id: 'wx:' + st.id, lat: n(st.lat), lon: n(st.lon), glyph: alerts.length ? 'triangle-alert' : (WX_GLYPH[w.icon] || 'thermometer'),
    color: alerts.length ? '#dc2626' : '#0284c7', size: 34,
    title: 'Wetter ' + String(st.station_name || '').replace(/-/g, ' '), sub: '', badges, rows,
    src: 'Deutscher Wetterdienst über Bright Sky (brightsky.dev)',
  }], note: alerts.length ? `${alerts.length} Wetterwarnung(en) im Gebiet` : al ? '' : 'Wetterwarnungen gerade nicht abrufbar' };
}

// Regenradar (RainViewer): Pfad des neuesten Bildes
export async function radarTileUrl() {
  const d = await cached('radar', 5 * 60000, () => httpJson('https://api.rainviewer.com/public/weather-maps.json'));
  const last = (d.radar?.past || []).slice(-1)[0];
  if (!last) throw new Error('Kein Radarbild');
  // Nur echte HTTPS-Adresse und einfacher Pfad übernehmen
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(d.host || '') || !/^\/[\w/.-]+$/.test(last.path || '')) throw new Error('Ungültige Radardaten');
  return { url: `${d.host}${last.path}/256/{z}/{x}/{y}/2/1_1.png`, time: n(last.time) * 1000 };
}

// ---------------------------------------------------------------------------
// Pegelstände (Wasserstraßen- und Schifffahrtsverwaltung, PEGELONLINE)
export async function loadGauges(bbox, zoom) {
  if (zoom < 5) return { items: [], note: 'Pegel: ab Zoomstufe 5' };
  const all = await cached('pegel', 15 * 60000, () =>
    httpJson('https://www.pegelonline.wsv.de/webservices/rest-api/v2/stations.json?includeTimeseries=true&includeCurrentMeasurement=true&timeseries=W'), { stale: 3600000 });
  const items = safeMap(all, (s) => {
    const lat = n(s.latitude), lon = n(s.longitude);
    if (lat == null || lon == null || !inBox(bbox, lat, lon)) return null;
    const ts = arr(s.timeseries)[0] || {};
    const m = ts.currentMeasurement || {};
    const state = m.stateMnwMhw || 'unknown';
    const col = state === 'high' ? '#dc2626' : state === 'low' ? '#f59e0b' : state === 'normal' ? '#2563eb' : '#64748b';
    const stText = { high: 'Hochwasser (über MHW)', low: 'Niedrigwasser (unter MNW)', normal: 'Normal' }[state] || 'Unbekannt';
    const unit = typeof ts.unit === 'string' && ts.unit ? ts.unit : 'cm';
    return {
      id: 'pg:' + s.uuid, lat, lon, glyph: 'waves', color: col,
      title: `${cap(s.longname)} (${cap(s.water?.longname || '')})`, sub: '',
      badges: [{ cls: state === 'normal' ? 'open' : state === 'unknown' ? 'unknown' : 'closed', text: m.value != null ? `${m.value} ${unit} · ${stText}` : stText }],
      rows: [['Gewässer', cap(s.water?.longname || '')], ['Wasserstand', m.value != null ? `${m.value} ${unit}` : ''],
        ['Messzeit', m.timestamp ? fmtDT(m.timestamp) : ''], ['Fluss-km', s.km != null ? String(s.km) : ''], ['Zuständig', cap(s.agency || '')]],
      links: [['Ganglinie ansehen', `https://www.pegelonline.wsv.de/gast/stammdaten?pegelnr=${encodeURIComponent(s.number)}`]],
      src: 'PEGELONLINE (WSV), Datenlizenz Deutschland',
    };
  });
  return { items };
}
const cap = (s) => str(s).toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

// ---------------------------------------------------------------------------
// Erdbeben (USGS, weltweit, Magnitude ≥ 2,5, letzte 7 Tage)
/**
 * Bleibender Schlüssel eines Bebens für Meldungen. Dasselbe Beben (±90 s, < 100 km, wie unten) kommt oft zuerst von der einen und später von der
 * anderen Erdbebenwarte oder mit genaueren Werten: Steht es schon in keys, gilt dessen Schlüssel.
 */
export function quakeKey(q, keys) {
  if (!Number.isFinite(q.t)) return q.id;
  for (const k of keys) { const m = /q@(\d+),(-?[\d.]+),(-?[\d.]+)$/.exec(k); if (m && Math.abs(m[1] - q.t) < 90000 && distM(+m[2], +m[3], q.lat, q.lon) < 100000) return m[0]; }
  return `q@${q.t},${q.lat.toFixed(2)},${q.lon.toFixed(2)}`;
}
/** Tag für wiederkehrende Meldungen (Hochwasser, Luft …): wechselt um 7 Uhr, nicht mitten in der Nacht */
export const newsDay = (now = Date.now()) => { const d = new Date(now - 7 * 3600000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export async function loadQuakes(bbox) {
  const [usgs, emsc] = await Promise.allSettled([
    cached('quakes', 15 * 60000, () => httpJson('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson'), { stale: 6 * 3600000 }),
    cached('emsc', 15 * 60000, () => httpJson(`https://www.seismicportal.eu/fdsnws/event/1/query?format=json&minmag=2.5&limit=3000&start=${new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 19)}`), { stale: 6 * 3600000 }),
  ]);
  if (usgs.status === 'rejected' && emsc.status === 'rejected') throw usgs.reason;
  const d = usgs.status === 'fulfilled' ? usgs.value : { features: [] };
  const items = safeMap(d.features, (f) => {
    const [lon, lat, depth] = arr(f.geometry?.coordinates).map(n);
    if (lat == null || lon == null || !inBox(bbox, lat, lon)) return null;
    const p = f.properties || {};
    const mag = n(p.mag) ?? 0;
    return {
      id: 'eq:' + f.id, lat, lon, glyph: 'activity', color: mag >= 6 ? '#7f1d1d' : mag >= 5 ? '#dc2626' : mag >= 4 ? '#ea580c' : '#ca8a04',
      size: Math.round(22 + Math.min(16, mag * 2)),
      title: `Erdbeben M ${dc(mag, 1)}`, sub: p.place || '',
      badges: [{ cls: 'neutral', text: fmtDT(p.time) }, ...(p.tsunami ? [{ cls: 'closed', text: 'Tsunami-Hinweis' }] : [])],
      rows: [['Ort', p.place], ['Zeit', fmtDT(p.time)], ['Tiefe', depth != null ? `${Math.round(depth)} km` : ''], ['Magnitude', `${dc(mag)} (${p.magType || ''})`],
        ['Gespürt gemeldet', p.felt ? `${p.felt} Meldungen` : '']],
      links: [['Bei USGS ansehen', String(p.url || '')]].filter((x) => x[1]), src: 'U.S. Geological Survey', t: n(p.time), mag,
    };
  });
  // EMSC (Europa-Mittelmeer): ergänzt Beben, die USGS nicht hat; gleiche Beben (±90 s, < 100 km) werden nicht doppelt gezeigt
  const ef = emsc.status === 'fulfilled' ? arr(emsc.value?.features) : [];
  for (const f of ef) {
    try {
      const [lon, lat, dep] = arr(f?.geometry?.coordinates).map(n);
      if (lat == null || lon == null || !inBox(bbox, lat, lon)) continue;
      const p = f.properties || {};
      const mag = n(p.mag) ?? 0, t = Date.parse(p.time);
      if (!Number.isFinite(t)) continue;
      if (items.some((q) => Math.abs((q.t || 0) - t) < 90000 && distM(q.lat, q.lon, lat, lon) < 100000)) continue;
      const depth = dep != null ? Math.abs(dep) : n(p.depth);
      items.push({
        id: 'em:' + String(f.id || p.unid), lat, lon, glyph: 'activity', color: mag >= 6 ? '#7f1d1d' : mag >= 5 ? '#dc2626' : mag >= 4 ? '#ea580c' : '#ca8a04',
        size: Math.round(22 + Math.min(16, mag * 2)), title: `Erdbeben M ${dc(mag, 1)}`, sub: String(p.flynn_region || '').toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase()),
        badges: [{ cls: 'neutral', text: fmtDT(t) }],
        rows: [['Region', String(p.flynn_region || '')], ['Zeit', fmtDT(t)], ['Tiefe', depth != null ? `${Math.round(depth)} km` : ''], ['Magnitude', `${dc(mag)} (${p.magtype || ''})`]],
        links: [['Bei EMSC ansehen', `https://www.seismicportal.eu/eventdetails.html?unid=${encodeURIComponent(String(p.unid || f.id || ''))}`]],
        src: 'EMSC (Euro-Mediterranean Seismological Centre)', t, mag,
      });
    } catch ($e) { oops($e); /* Eintrag überspringen */ }
  }
  return { items, note: usgs.status === 'rejected' ? 'Erdbeben: USGS nicht erreichbar – nur EMSC' : '' };
}

// ---------------------------------------------------------------------------
// Spritpreise: Deutschland (84 Städte ohne Schlüssel, siehe nokey.js; mit Tankerkönig-Schlüssel überall), Österreich (E-Control), Frankreich (prix-carburants)
const euro = (v) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(3).replace('.', ',') + ' €' : '–');
async function fuelDE(bbox, key) {
  const c = center(bbox);
  const rad = Math.max(1, Math.min(25, Math.ceil(distM(c.lat, c.lon, bbox.n, bbox.e) / 1000)));
  const d = await httpJsonTwice(`https://creativecommons.tankerkoenig.de/json/list.php?lat=${c.lat.toFixed(4)}&lng=${c.lon.toFixed(4)}&rad=${rad}&sort=dist&type=all&apikey=${encodeURIComponent(key)}`);
  if (!d.ok) throw new Error(d.message || 'Tankerkönig-Fehler');
  return safeMap(d.stations, (s) => n(s.lat) == null || n(s.lng) == null ? null : ({
    id: 'tk:' + s.id, lat: n(s.lat), lon: n(s.lng), glyph: 'fuel', color: s.isOpen ? '#16a34a' : '#64748b', dim: !s.isOpen,
    title: s.brand || s.name, sub: s.name, open: s.isOpen === true, p: { e5: n(s.e5), e10: n(s.e10), diesel: n(s.diesel) },
    badges: [{ cls: s.isOpen ? 'open' : 'closed', text: s.isOpen ? 'Geöffnet' : 'Geschlossen' }, { cls: 'neutral', text: `E10 ${euro(s.e10)}` }, { cls: 'neutral', text: `Diesel ${euro(s.diesel)}` }],
    rows: [['Super E5', euro(s.e5)], ['Super E10', euro(s.e10)], ['Diesel', euro(s.diesel)],
      ['Adresse', `${s.street || ''} ${s.houseNumber || ''}, ${s.postCode || ''} ${s.place || ''}`.trim()]],
    src: 'Tankerkönig (MTS-K, CC BY 4.0)',
  }));
}
async function fuelAT(bbox) {
  const c = center(bbox);
  const q = (t) => cached(`ec:${t}:${c.lat.toFixed(2)},${c.lon.toFixed(2)}`, 5 * 60000, () => httpJsonTwice(`https://api.e-control.at/sprit/1.0/search/gas-stations/by-address?latitude=${c.lat.toFixed(4)}&longitude=${c.lon.toFixed(4)}&fuelType=${t}&includeClosed=true`));
  const [a, b] = await Promise.allSettled([q('DIE'), q('SUP')]), die = a.value, sup = b.value; if (!die && !sup) throw a.reason;
  const by = new Map();
  for (const [list, t] of [[die, 'DIE'], [sup, 'SUP']]) for (const s of Array.isArray(list) ? list : []) {
    if (!s || n(s.id) == null) continue;
    const e = by.get(s.id) || { s, p: {} };
    const pr = (Array.isArray(s.prices) ? s.prices : []).find((x) => x && x.fuelType === t);
    if (pr && n(pr.amount) != null) e.p[t] = n(pr.amount);
    by.set(s.id, e);
  }
  return safeMap([...by.values()], ({ s, p }) => {
    const lat = n(s.location?.latitude), lon = n(s.location?.longitude);
    if (lat == null || lon == null) return null;
    return { id: 'ec:' + s.id, lat, lon, glyph: 'fuel', color: s.open ? '#16a34a' : '#64748b', dim: !s.open, title: String(s.name || 'Tankstelle'), sub: String(s.location?.city || ''), open: s.open === true, p: { e5: p.SUP ?? null, e10: p.SUP ?? null, diesel: p.DIE ?? null },
      badges: [{ cls: s.open ? 'open' : 'closed', text: s.open ? 'Geöffnet' : 'Geschlossen' }, { cls: 'neutral', text: `Super ${euro(p.SUP)}` }, { cls: 'neutral', text: `Diesel ${euro(p.DIE)}` }],
      rows: [['Super 95', euro(p.SUP)], ['Diesel', euro(p.DIE)], ['Adresse', `${s.location?.address || ''}, ${s.location?.postalCode || ''} ${s.location?.city || ''}`]],
      src: 'E-Control Spritpreisrechner (Österreich)' };
  });
}
async function fuelFR(bbox) {
  const c = center(bbox);
  const km = Math.max(1, Math.min(20, Math.ceil(distM(c.lat, c.lon, bbox.n, bbox.e) / 1000)));
  const where = encodeURIComponent(`within_distance(geom, geom'POINT(${c.lon.toFixed(4)} ${c.lat.toFixed(4)})', ${km}km)`);
  const d = await httpJsonTwice(`https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records?limit=100&where=${where}`);
  return safeMap(d.results, (s) => {
    const lat = n(s.geom?.lat) ?? (n(s.latitude) != null ? n(s.latitude) / 1e5 : null), lon = n(s.geom?.lon) ?? (n(s.longitude) != null ? n(s.longitude) / 1e5 : null);
    if (lat == null || lon == null) return null;
    const f = (k) => n(s[k + '_prix']);
    return { id: 'fr:' + s.id, lat, lon, glyph: 'fuel', color: '#16a34a', title: 'Tankstelle ' + String(s.ville || ''), sub: String(s.adresse || ''), open: null, p: { e5: f('sp95') ?? f('e10'), e10: f('e10') ?? f('sp95'), diesel: f('gazole') },
      badges: [{ cls: 'neutral', text: `E10 ${euro(f('e10'))}` }, { cls: 'neutral', text: `Diesel ${euro(f('gazole'))}` }],
      rows: [['SP95', euro(f('sp95'))], ['SP98', euro(f('sp98'))], ['E10', euro(f('e10'))], ['Diesel (Gazole)', euro(f('gazole'))], ['E85', euro(f('e85'))], ['LPG', euro(f('gplc'))],
        ['Adresse', `${s.adresse || ''}, ${s.cp || ''} ${s.ville || ''}`]],
      src: 'prix-carburants.gouv.fr (Licence Ouverte)' };
  });
}
const noKey = () => import('./nokey.js');   // Quellen seit 1.69, erst bei Bedarf
const CITY_NOTE = 'Ohne Schlüssel gibt es deutsche Preise nur bis 5 km um die Mitte von 84 Städten, mit dem kostenlosen Tankerkönig-Schlüssel überall';
const LAND = { de: 'Deutschland', at: 'Österreich', fr: 'Frankreich' }, borders = () => import('./borders.js');
/** Tankerkönig mit eigenem Schlüssel; bei Störung, falschem Schlüssel oder nach 5 s Stille wenigstens die Städte ohne Schlüssel */
const withKey = (own, cities, notes) => new Promise((ok, no) => {
  let got = false; own.then(() => { got = true; }, () => {});
  const plan = async (why) => { const r = await cities(); if (got || !r?.items.length) return got; got = true; notes.push(`Tankerkönig: ${why}`); ok(r.items); return true; };
  const t = setTimeout(() => plan('antwortet gerade nicht'), 5000);
  own.then(ok, async (e) => { if (!await plan(e.message)) no(e); }).finally(() => clearTimeout(t));
});
/** Abrufe für einen Ausschnitt: { here (Land in der Mitte), jobs: [[Land, Versprechen]], notes } – gefragt wird nur, was dort auch gilt */
async function fuelJobs(b, key, auto) {
  const { landAt, touches } = await borders(), c = center(b), here = landAt(c.lat, c.lon), notes = [], jobs = [], cities = () => noKey().then((m) => m.fuelIn(b, auto));
  const at = `${c.lat.toFixed(3)},${c.lon.toFixed(3)},${distM(c.lat, c.lon, b.n, b.e) / 1000 | 0}`;
  if (touches('de', b)) jobs.push(['de', key ? withKey(cached(`tkv:${key}:${at}`, 5 * 60000, () => fuelDE(b, key)), () => cities().catch(($e) => (oops($e), null)), notes)
    : cities().then((r) => { if (here === 'de' && !r.covered) notes.push(CITY_NOTE); else if (r.failed) notes.push('Nicht alle Städte haben geantwortet'); return r.items; })]);
  if (touches('at', b)) jobs.push(['at', fuelAT(b)]);
  if (touches('fr', b)) jobs.push(['fr', cached(`frv:${at}`, 5 * 60000, () => fuelFR(b))]);
  return { here, jobs, notes };
}
/** Auf alle warten; hat eines geliefert (done), auf die anderen nur noch kurz: Ein hängender Server im Nachbarland hält sonst alles auf */
async function gather(jobs, done) {
  const res = [], bad = [], open = new Set(jobs.map(([l]) => l)); let go, t = 0; const ready = new Promise((r) => { go = r; });
  for (const [land, p] of jobs) p.then((l) => { res.push(...l); const d = done(l, land); if (d === 2) go(); else if (d && !t) t = setTimeout(go, 3000); }, (e) => bad.push([land, e])).finally(() => { open.delete(land); if (!open.size) go(); });
  if (jobs.length) await ready; clearTimeout(t);
  return { items: res.slice(), bad: bad.slice(), late: [...open] };
}
/** Fehler, wenn das eigene Land nicht geantwortet hat; sonst Hinweise zu den Nachbarn */
function judge({ items, bad, late }, here, notes) {
  const own = bad.find(([l]) => l === here) || (!here && !late.length ? bad[0] : null); if (!items.length && own) throw own[1];
  for (const l of [...bad.map((x) => x[0]), ...late]) notes.push(`${LAND[l]} antwortet gerade nicht`);
}
/** auto: vom Zeitgeber aufgerufen, nicht vom Nutzer (siehe nokey.js) */
export async function loadFuelPrices(bbox, zoom, key, auto = false) {
  if (zoom < 10) return { items: [], note: 'Spritpreise: ab Zoomstufe 10' };
  const { here, jobs, notes } = await fuelJobs(bbox, key, auto);
  if (!jobs.length) return { items: [], note: 'Spritpreise: hier keine offene Quelle (DE/AT/FR)' };
  const r = await gather(jobs, (l) => l.length > 0); judge(r, here, notes);
  return { items: r.items, note: notes.length ? 'Spritpreise: ' + notes.join('; ') : '' };
}
/** Preise einer Tankstelle: { hit (Eintrag der Quelle) } oder { note, needKey, mean (Versprechen: mittlere Preise der nächsten Stadt) } */
export async function fuelAt(lat, lon, key) {
  const { here, jobs, notes } = await fuelJobs({ s: lat - 0.004, n: lat + 0.004, w: lon - 0.006, e: lon + 0.006 }, key, false);
  const best = (l) => l.map((x) => ({ x, d: distM(lat, lon, x.lat, x.lon) })).filter((o) => o.d < 150).sort((a, b) => a.d - b.d)[0]?.x;
  const r = await gather(jobs, (l, land) => (best(l) ? 2 : land === here)), hit = best(r.items); if (hit) return { hit };
  if (!jobs.length) return { note: 'Preise gibt es nur in Deutschland, Österreich und Frankreich.' };
  judge({ ...r, items: [] }, here, notes);
  const needKey = !key && notes.includes(CITY_NOTE);
  return { note: notes.join('. '), needKey, mean: needKey ? noKey().then((m) => m.cityMean(lat, lon, 60000)).catch(($e) => (oops($e), null)) : null };
}

/**
 * Spritpreise entlang einer Strecke. pts: Punkte [{ lat, lon }] im Abstand von etwa 5 km.
 * Ergebnis: { items (mit p = { e5, e10, diesel } und open), noKey (Teile in Deutschland ohne Preise, weil der Tankerkönig-Schlüssel fehlt), failed }
 */
export async function fuelAlong(pts, key) {
  const box = (p, km) => { const d = km / 111.32 / 1.4143, k = Math.cos(p.lat * Math.PI / 180); return { s: p.lat - d, n: p.lat + d, w: p.lon - d / k, e: p.lon + d / k }; };
  // Punkte, um die gefragt wird: höchstens max, Abstand step Punkte
  const some = (l, step, max) => {
    const r = [], h = step >> 1; if (!l.length) return r;
    for (let i = h; r.length < max; i += step) { r.push(l[Math.min(i, l.length - 1)]); if (i + h >= l.length - 1) break; }
    return r;
  };
  const { landAt } = await borders(), by = { de: [], at: [], fr: [], '': [] }; for (const p of pts) by[landAt(p.lat, p.lon, 6)].push(p);
  const jobs = [], out = new Map(); let failed = false, gap = false;
  if (key) for (const p of some(by.de, 7, 4)) jobs.push(() => cached(`tk:${p.lat.toFixed(2)},${p.lon.toFixed(2)}`, 5 * 60000, () => fuelDE(box(p, 24), key)));
  else if (by.de.length) jobs.push(async () => { const r = await (await noKey()).fuelNear(by.de); gap = r.gap; if (r.failed) failed = true; return r.items; });
  for (const p of some(by.at, 2, 10)) jobs.push(() => fuelAT(box(p, 5)));
  for (const p of some(by.fr, 3, 8)) jobs.push(() => fuelFR(box(p, 10)));
  const run = async () => { for (let j; (j = jobs.shift());) try { for (const x of await j()) out.set(x.id, x); } catch ($e) { oops($e); failed = true; } };
  await Promise.all([run(), run()]);
  return { items: [...out.values()], noKey: gap, failed };
}
/** Mittlerer Spritpreis der nächsten deutschen Stadt ({ v, name } oder null), wenn rund um einen Punkt keiner bekannt ist */
export const fuelCity = async (lat, lon, fuel) => ((await borders()).landAt(lat, lon, 6) === 'de' ? (await noKey()).cityPrice(lat, lon, fuel) : null);

// ---------------------------------------------------------------------------
// Webcams: foto-webcam.eu, London, Finnland und Spanien ohne Schlüssel (nokey.js), mit kostenlosem Windy-Schlüssel weltweit
export async function loadWorldCams(bbox, zoom, key) {
  if (zoom < 4) return { items: [], note: 'Webcams weltweit: ab Zoomstufe 4' };
  const [o, w] = await Promise.allSettled([noKey().then((m) => m.openCams(bbox, zoom)), key ? windyCams(bbox, key) : []]), open = o.status === 'fulfilled' ? o.value : { items: [], bad: o.reason };
  // Steht eine Kamera in beiden Quellen, bleibt die ohne Umweg
  const items = open.items.concat((w.value || []).filter((x) => !open.items.some((y) => Math.abs(x.lat - y.lat) < 0.001 && distM(x.lat, x.lon, y.lat, y.lon) < 60)));
  const bad = open.bad || (w.status === 'rejected' ? w.reason : null); if (bad && !items.length) throw bad;
  return { items, note: open.closer && !items.length ? 'Webcams weltweit: näher heranzoomen' : !items.length && !open.here && !key ? 'Webcams weltweit: Hier gibt es sie nur mit dem kostenlosen Windy-Schlüssel (Konnektoren)' : bad ? `Webcams weltweit: Eine Quelle antwortet nicht (${bad.message})` : '' };
}
async function windyCams(bbox, key) {
  const c = center(bbox);
  const rad = Math.max(1, Math.min(250, Math.ceil(distM(c.lat, c.lon, bbox.n, bbox.e) / 1000)));
  const d = await httpJson(`https://api.windy.com/webcams/api/v3/webcams?nearby=${c.lat.toFixed(4)},${c.lon.toFixed(4)},${rad}&limit=50&include=images,location,player,urls`,
    { headers: { 'x-windy-api-key': key } });
  return safeMap(d.webcams, (w) => n(w.location?.latitude) == null || n(w.location?.longitude) == null ? null : ({
    id: 'wc:' + w.webcamId, lat: n(w.location?.latitude), lon: n(w.location?.longitude), glyph: 'webcam', color: '#6d28d9',
    title: w.title, sub: [w.location?.city, w.location?.region].filter(Boolean).join(', '),
    image: w.images?.current?.preview || w.images?.current?.thumbnail,
    badges: [{ cls: w.status === 'active' ? 'open' : 'unknown', text: w.status === 'active' ? 'Live' : (w.status || '') }],
    rows: [['Zuletzt aktualisiert', w.lastUpdatedOn ? fmtDT(w.lastUpdatedOn) : '']],
    links: [['Live ansehen', String(w.player?.live || w.player?.day || w.urls?.detail || ''), 'view']].filter((x) => /^https:\/\//.test(x[1])),
    src: 'Windy Webcams',
  }));
}

// ---------------------------------------------------------------------------
// Eigene Quellen: GeoJSON, GPX, KML, CSV → GeoJSON
// Nur gültige Geometrien übernehmen: ein kaputtes Objekt soll nicht die ganze Quelle unbrauchbar machen
const pos = (p) => {
  if (!Array.isArray(p) || p.length < 2) return null;
  const x = Number(p[0]), y = Number(p[1]);
  return Number.isFinite(x) && Number.isFinite(y) && Math.abs(y) <= 90 && Math.abs(x) <= 540 ? [x, y] : null;
};
const posList = (a, min) => {
  if (!Array.isArray(a)) return null;
  const out = a.map(pos);
  return out.length >= min && out.every(Boolean) ? out : null;
};
const nest = (a, fn) => {
  if (!Array.isArray(a) || !a.length) return null;
  const out = a.map(fn);
  return out.every(Boolean) ? out : null;
};
function cleanGeom(g) {
  if (!g || typeof g !== 'object') return null;
  const c = g.coordinates;
  let k = null;
  switch (g.type) {
    case 'Point': k = pos(c); break;
    case 'MultiPoint': k = posList(c, 1); break;
    case 'LineString': k = posList(c, 2); break;
    case 'MultiLineString': k = nest(c, (l) => posList(l, 2)); break;
    case 'Polygon': k = nest(c, (r) => posList(r, 3)); break;
    case 'MultiPolygon': k = nest(c, (p) => nest(p, (r) => posList(r, 3))); break;
    case 'GeometryCollection': {
      const gs = Array.isArray(g.geometries) ? g.geometries.map(cleanGeom).filter(Boolean) : [];
      return gs.length ? { type: g.type, geometries: gs } : null;
    }
    default: return null;
  }
  return k ? { type: g.type, coordinates: k } : null;
}
export const MAX_FEATURES = 20000; // mehr Objekte machen die Karte auf dem Handy unbedienbar
function cleanCollection(fc) {
  const features = [];
  let truncated = false;
  for (const f of (fc && Array.isArray(fc.features) ? fc.features : [])) {
    if (features.length >= MAX_FEATURES) { truncated = true; break; }
    const geometry = cleanGeom(f && f.geometry);
    if (!geometry) continue;
    // Eigenschaften begrenzen: höchstens 100 Felder, Texte höchstens 2000 Zeichen (Schutz vor Riesendateien)
    const raw = f.properties && typeof f.properties === 'object' && !Array.isArray(f.properties) ? f.properties : {};
    const props = {};
    for (const k of Object.keys(raw).slice(0, 100)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      const v = raw[k];
      props[k.slice(0, 100)] = typeof v === 'string' ? v.slice(0, 2000) : v;
    }
    features.push({ type: 'Feature', geometry, properties: props });
  }
  return { type: 'FeatureCollection', features, truncated };
}

export function toGeoJSON(text, nameHint = '') {
  return cleanCollection(parseGeo(text));
}

function parseGeo(text) {
  const t = String(text || '').trim();
  if (!t) throw new Error('Datei ist leer');
  if (t.startsWith('{') || t.startsWith('[')) {
    const j = JSON.parse(t);
    if (!j || typeof j !== 'object') throw new Error('Unbekanntes JSON-Format');
    if (Array.isArray(j)) return { type: 'FeatureCollection', features: j.filter((x) => x && typeof x === 'object' && x.lat != null && (x.lon ?? x.lng) != null).map((x) => pointF(+x.lat, +(x.lon ?? x.lng), x)) };
    if (j.type === 'FeatureCollection') {
      if (!Array.isArray(j.features)) throw new Error('GeoJSON ohne features');
      return j;
    }
    if (j.type === 'Feature') return { type: 'FeatureCollection', features: [j] };
    if (j.type && j.coordinates) return { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: j, properties: {} }] };
    throw new Error('Unbekanntes JSON-Format');
  }
  if (t.startsWith('<')) {
    const doc = new DOMParser().parseFromString(t, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('XML nicht lesbar');
    const root = doc.documentElement.nodeName.toLowerCase();
    if (root === 'gpx') return gpx(doc);
    if (root === 'kml') return kml(doc);
    throw new Error('Unbekanntes XML-Format (GPX oder KML erwartet)');
  }
  return csv(t);
}
const pointF = (lat, lon, props) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: props || {} });
const txt = (el, sel) => el.getElementsByTagName(sel)[0]?.textContent?.trim() || '';
function gpx(doc) {
  const f = [];
  for (const w of doc.getElementsByTagName('wpt')) f.push(pointF(+w.getAttribute('lat'), +w.getAttribute('lon'), { name: txt(w, 'name'), description: txt(w, 'desc'), time: txt(w, 'time') }));
  for (const tr of [...doc.getElementsByTagName('trk'), ...doc.getElementsByTagName('rte')]) {
    const pts = [...tr.getElementsByTagName('trkpt'), ...tr.getElementsByTagName('rtept')].map((p) => [+p.getAttribute('lon'), +p.getAttribute('lat')]);
    if (pts.length > 1) f.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: pts }, properties: { name: txt(tr, 'name') } });
  }
  return { type: 'FeatureCollection', features: f };
}
function kml(doc) {
  const f = [];
  const coords = (s) => s.trim().split(/\s+/).map((c) => c.split(',').map(Number)).filter((c) => c.length >= 2).map(([x, y]) => [x, y]);
  for (const pm of doc.getElementsByTagName('Placemark')) {
    const props = { name: txt(pm, 'name'), description: txt(pm, 'description') };
    for (const pt of pm.getElementsByTagName('Point')) { const c = coords(txt(pt, 'coordinates'))[0]; if (c) f.push({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: props }); }
    for (const ls of pm.getElementsByTagName('LineString')) f.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords(txt(ls, 'coordinates')) }, properties: props });
    for (const pg of pm.getElementsByTagName('Polygon')) f.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords(txt(pg, 'coordinates'))] }, properties: props });
  }
  return { type: 'FeatureCollection', features: f };
}
function csv(t) {
  const lines = t.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error('CSV ist leer');
  const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';' : ',';
  const head = lines[0].split(sep).map((h) => h.trim().toLowerCase().replace(/"/g, ''));
  const iLat = head.findIndex((h) => /^(lat|latitude|breite|y)$/.test(h));
  const iLon = head.findIndex((h) => /^(lon|lng|long|longitude|länge|laenge|x)$/.test(h));
  if (iLat < 0 || iLon < 0) throw new Error('CSV braucht Spalten lat und lon');
  return { type: 'FeatureCollection', features: lines.slice(1).map((l) => {
    const c = l.split(sep).map((x) => x.trim().replace(/^"|"$/g, ''));
    const props = Object.fromEntries(head.map((h, i) => [h, c[i]]));
    return pointF(parseFloat(c[iLat].replace(',', '.')), parseFloat(c[iLon].replace(',', '.')), props);
  }).filter((x) => isFinite(x.geometry.coordinates[0]) && isFinite(x.geometry.coordinates[1])) };
}

export async function fetchCustomSource(src) {
  const text = src.url ? await httpText(src.url, { timeoutMs: 40000 }) : src.data;
  return toGeoJSON(text, src.name);
}
