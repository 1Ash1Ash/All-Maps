// Weitere offene Quellen ohne Schlüssel (seit 1.68), wird erst geladen, wenn eine dieser Ebenen an ist:
// - Baustellen und Sperrungen in Berlin (Digitale Plattform Stadtverkehr) und auf Bundes- und Landesstraßen in Baden-Württemberg (MobiData BW)
// - Feinstaub, Temperatur und Lärm aus Sensoren von Bürgerinnen und Bürgern (Sensor.Community)
// - Brände, Vulkane, Stürme und Eisberge (NASA EONET und FIRMS)
// - Wetterkameras des Deutschen Wetterdienstes
// - Freie Plätze in Fahrradboxen und Fahrradparkhäusern (ParkAPI)
// - Polarlicht-Vorhersage (NOAA) für das Wetter-Fenster
// Gleiches Format wie connectors.js: { id, lat, lon, glyph, color, title, sub, badges, rows, links, src, line }

import { httpJson, httpText } from './net.js';

const cache = new Map(), inflight = new Map();
async function cached(key, ttlMs, fn) {
  const c = cache.get(key);
  if (c && Date.now() - c.t < ttlMs) return c.v;
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const v = await fn();
      if (cache.size > 40) for (const [k, e] of cache) if (Date.now() - e.t > 600000) cache.delete(k);
      cache.set(key, { t: Date.now(), v });
      return v;
    } finally { inflight.delete(key); }
  })();
  inflight.set(key, p);
  return p;
}
const n = (v) => (v == null || v === '' ? null : Number.isFinite(+v) ? +v : null);
const s = (v, max = 160) => (v == null ? '' : String(v)).trim().slice(0, max);
const list = (v) => (Array.isArray(v) ? v : []);
const inBox = (b, lat, lon, pad = 0) => lat >= b.s - pad && lat <= b.n + pad && lon >= b.w - pad && lon <= b.e + pad;
const meets = (b, r) => !(r[0] > b.n || r[2] < b.s || r[1] > b.e || r[3] < b.w);   // r: [Süd, West, Nord, Ost]
const de = (v, d = 1) => v.toFixed(d).replace('.', ',');
const DT_FMT = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const D_FMT = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const show = (fmt, d) => { const x = new Date(d); return isNaN(x) ? '' : fmt.format(x); };
const latLon = (c) => { const la = n(c?.[1]), lo = n(c?.[0]); return la == null || lo == null ? null : [la, lo]; };

// ---------------------------------------------------------------------------
// Baustellen und Sperrungen außerhalb der Autobahnen
const WORK = {
  closed: { glyph: 'ban', color: '#dc2626', text: 'Gesperrt', cls: 'closed' },
  work: { glyph: 'construction', color: '#f59e0b', text: 'Baustelle', cls: 'neutral' },
  hazard: { glyph: 'triangle-alert', color: '#f97316', text: 'Behinderung', cls: 'neutral' },
};
const BERLIN = [52.33, 13.08, 52.68, 13.77], BW = [47.53, 7.51, 49.8, 10.5];
// „30.06.2027 23:59“ → Zeitpunkt
const deTime = (v) => { const m = /^(\d\d)\.(\d\d)\.(\d{4})(?: (\d\d):(\d\d))?/.exec(s(v, 20)); return m ? new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime() : null; };

export function berlinWorks(json, now = Date.now()) {
  const out = [], seen = new Set();
  for (const f of list(json?.features)) {
    const p = f?.properties || {}, parts = f?.geometry?.type === 'GeometryCollection' ? list(f.geometry.geometries) : [f?.geometry];
    const pt = latLon(parts.find((g) => g?.type === 'Point')?.coordinates), id = s(p.id, 90);
    if (!pt || !id || seen.has(id)) continue;
    const from = deTime(p.validity?.from), to = deTime(p.validity?.to);
    if (to && to < now) continue;
    seen.add(id);
    const m = p.subtype === 'Sperrung' ? WORK.closed : p.subtype === 'Baustelle' ? WORK.work : WORK.hazard, later = from > now;
    // „B2 Berlin, Berliner Allee zwischen A und B“ → Titel „Berliner Allee“, darunter der Abschnitt
    if (/^A\s?\d/.test(s(p.street, 9))) continue;   // Autobahnen zeigt die eigene Ebene
    const full = s(p.street, 300), rest = full.replace(/^([AB]\s?\d+(?:, ?[AB]\s?\d+)*\s+)?Berlin,\s*/i, ''), cut = /^(.{3,70}?),?\s+((?:stadt(?:ein|aus)wärts|zwischen|in Höhe|Richtung|Ecke|Kreuzung|von)\b.*)$/i.exec(rest);
    const line = list(parts.find((g) => g?.type === 'LineString')?.coordinates).map(latLon).filter(Boolean);
    out.push({ id: 'bw:be:' + id, lat: pt[0], lon: pt[1], glyph: m.glyph, color: m.color, dim: later, live: false, title: s(cut ? cut[1] : rest, 90) || m.text, sub: s(cut ? cut[2] : '', 200),
      badges: [{ cls: m.cls, text: m.text }, ...(later ? [{ cls: 'unknown', text: 'Geplant' }] : [])],
      rows: [['Was', s(p.content, 500)], ['Straße', (/^[AB]\s?\d+(?:, ?[AB]\s?\d+)*/.exec(full) || [''])[0]], ['Beginn', from ? show(D_FMT, from) : ''], ['Bis', to ? show(D_FMT, to) : '']],
      line: line.length > 1 ? line : null, src: 'Digitale Plattform Stadtverkehr Berlin (viz.berlin.de), dl-de/by-2-0' });
  }
  return out;
}
export function bwWorks(json, now = Date.now()) {
  const out = [], seen = new Set();
  for (const f of list(json?.features)) {
    const p = f?.properties || {}, line = list(f?.geometry?.coordinates).map(latLon).filter(Boolean), id = s(p.id, 90);
    if (!line.length || !id || seen.has(id)) continue;
    const from = Date.parse(p.starttime), to = Date.parse(p.endtime);
    if (to < now) continue;
    seen.add(id);
    const m = p.type === 'ROAD_CLOSED' ? WORK.closed : p.type === 'HAZARD' ? WORK.hazard : WORK.work, later = from > now, mid = line[line.length >> 1];
    const road = s(p.street, 120).replace(/^Unbekannte Straße$/, ''), text = s(p.description, 500).replace(/^-$|^keine Beschreibung vorhanden\s*/i, '');
    const name = /^([ABLK]\s?\d+[a-z]?)\s+(.{3,})$/.exec(road);
    out.push({ id: 'bw:' + id, lat: mid[0], lon: mid[1], glyph: m.glyph, color: m.color, dim: later, live: false, title: road || m.text, sub: name ? '' : s(text, 120),
      badges: [{ cls: m.cls, text: m.text }, ...(later ? [{ cls: 'unknown', text: 'Geplant' }] : [])],
      rows: [['Was', text], ['Richtung', p.direction === 'BOTH_DIRECTIONS' ? 'Beide' : p.direction === 'ONE_DIRECTION' ? 'Eine Fahrtrichtung' : ''], ['Beginn', show(D_FMT, from)], ['Bis', to - now > 3 * 365 * 86400000 ? 'auf längere Zeit' : show(D_FMT, to)]],
      line: line.length > 1 ? line : null, src: 'Straßenverkehrszentrale Baden-Württemberg über MobiData BW, dl-de/by-2-0' });
  }
  return out;
}
export async function loadCityWorks(bbox, zoom, part) {
  const jobs = [];
  if (meets(bbox, BERLIN)) jobs.push([10, () => cached('viz', 5 * 60000, async () => berlinWorks(await httpJson('https://api.viz.berlin.de/tic3/baustellen_sperrungen_tic.json')))]);
  if (meets(bbox, BW)) {
    // auf ein Viertelgrad gerundeter Ausschnitt: beim Verschieben meist schon geladen
    const r = [Math.floor(bbox.w * 4) / 4, Math.floor(bbox.s * 4) / 4, Math.ceil(bbox.e * 4) / 4, Math.ceil(bbox.n * 4) / 4].map((v) => v.toFixed(2)).join(',');
    const q = new URLSearchParams({ SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'MobiData-BW:roadworks', OUTPUTFORMAT: 'application/json', SRSNAME: 'EPSG:4326', CQL_FILTER: `reference='roadworks_svzbw' AND BBOX(geometry,${r},'EPSG:4326')` });
    jobs.push([9, () => cached('bw:' + r, 5 * 60000, async () => bwWorks(await httpJson(`https://api.mobidata-bw.de/geoserver/MobiData-BW/ows?${q}`)))]);
  }
  if (!jobs.length) return { items: [], note: '' };
  const run = jobs.filter(([z]) => zoom >= z);
  if (!run.length) return { items: [], note: `Baustellen in Städten: ab Zoomstufe ${Math.min(...jobs.map((j) => j[0]))}` };
  const got = [], cut = () => got.flat().filter((x) => inBox(bbox, x.lat, x.lon, 0.02));
  const res = await Promise.allSettled(run.map(async ([, f]) => { got.push(await f()); part?.(cut); }));
  if (!got.length) throw res.find((r) => r.status === 'rejected').reason;
  return { items: cut() };
}

// ---------------------------------------------------------------------------
// Sensor.Community: private Messgeräte an Hauswänden
const PM = [[10, '#16a34a', 'Sehr wenig'], [20, '#65a30d', 'Wenig'], [25, '#ca8a04', 'Mäßig viel'], [50, '#dc2626', 'Viel'], [Infinity, '#7f1d1d', 'Sehr viel']];
const KIND = { P2: 'pm25', P1: 'pm10', temperature: 't', humidity: 'h', noise_LAeq: 'db', noise_LA_max: 'dbMax' };
// Bereiche, in denen ein Messwert möglich ist (defekte Geräte melden z. B. 999,9 oder −145)
const SANE = { pm25: [0, 900], pm10: [0, 1900], t: [-45, 55], h: [0, 100], db: [15, 130], dbMax: [15, 140] };
export function citizenItems(raw, now = Date.now()) {
  const at = new Map();
  for (const r of list(raw)) {
    const lo = r?.location, lat = n(lo?.latitude), lon = n(lo?.longitude), t = Date.parse(`${s(r?.timestamp, 19).replace(' ', 'T')}Z`);
    if (lat == null || lon == null || n(lo.indoor) === 1 || !(now - t < 40 * 60000)) continue;
    const k = lat.toFixed(4) + ',' + lon.toFixed(4);
    let o = at.get(k); if (!o) at.set(k, o = { id: s(lo.id, 12), rough: n(lo.exact_location) !== 1, lat, lon, t: 0, v: {}, dev: new Set() });
    o.t = Math.max(o.t, t); o.dev.add(s(r.sensor?.sensor_type?.name, 30));
    for (const x of list(r.sensordatavalues)) {
      const kind = KIND[x?.value_type], v = n(x?.value);
      if (kind && v != null && v >= SANE[kind][0] && v <= SANE[kind][1]) (o.v[kind] ??= []).push(v);
    }
  }
  const out = [], mean = (a) => (a ? a.reduce((x, y) => x + y, 0) / a.length : null);
  for (const o of at.values()) {
    const v = Object.fromEntries(Object.entries(o.v).map(([k, a]) => [k, mean(a)]));
    if (v.pm25 == null && v.db == null && v.t == null) continue;
    const lv = v.pm25 != null ? PM.find(([m]) => v.pm25 <= m) : null, damp = v.h > 85 && v.pm25 != null;
    out.push({ id: 'sc:' + o.id, lat: o.lat, lon: o.lon, glyph: lv ? 'wind' : v.db != null ? 'audio-lines' : 'thermometer', color: lv ? lv[1] : '#64748b', live: false,
      title: lv ? `${lv[2]} Feinstaub` : v.db != null ? `Lärm ${Math.round(v.db)} dB(A)` : `${de(v.t)} °C`, sub: 'Bürger-Sensor',
      badges: [...(lv ? [{ cls: lv[0] <= 20 ? 'open' : lv[0] <= 25 ? 'neutral' : 'closed', text: `PM2,5: ${de(v.pm25)} µg/m³` }] : []), ...(v.db != null ? [{ cls: 'neutral', text: `${Math.round(v.db)} dB(A)` }] : [])],
      rows: [['Feinstaub PM2,5', v.pm25 != null ? `${de(v.pm25)} µg/m³` : ''], ['Feinstaub PM10', v.pm10 != null ? `${de(v.pm10)} µg/m³` : ''],
        ['Lärm (Mittel)', v.db != null ? `${de(v.db)} dB(A)${v.dbMax != null ? `, höchstens ${de(v.dbMax)}` : ''}` : ''],
        ['Temperatur', v.t != null ? `${de(v.t)} °C` : ''], ['Luftfeuchte', v.h != null ? `${Math.round(v.h)} %` : ''],
        ['Hinweis', (damp ? 'Bei so feuchter Luft zeigen diese Geräte oft zu viel Feinstaub an. ' : '') + 'Momentanwert eines privaten Geräts, keine amtliche Messung.' + (o.rough ? ' Der Ort ist auf rund 100 m gerundet.' : '')],
        ['Gerät', [...o.dev].filter(Boolean).join(', ')], ['Stand', show(DT_FMT, o.t)]],
      links: [['Karte von Sensor.Community', `https://maps.sensor.community/#13/${o.lat.toFixed(4)}/${o.lon.toFixed(4)}`]], src: 'Sensor.Community (DbCL 1.0)' });
  }
  return out;
}
export async function loadCitizen(bbox, zoom) {
  if (zoom < 11) return { items: [], note: 'Bürger-Sensoren: ab Zoomstufe 11' };
  const g = 20, r = [Math.floor(bbox.s * g) / g, Math.floor(bbox.w * g) / g, Math.ceil(bbox.n * g) / g, Math.ceil(bbox.e * g) / g].map((v) => v.toFixed(2)).join(',');
  const all = await cached('sc:' + r, 4 * 60000, async () => citizenItems(await httpJson(`https://data.sensor.community/airrohr/v1/filter/box=${r}`, { timeoutMs: 25000 })));
  return { items: all.filter((x) => inBox(bbox, x.lat, x.lon)), note: all.length ? '' : 'Bürger-Sensoren: hier stehen keine' };
}

// ---------------------------------------------------------------------------
// Brände und Naturereignisse (NASA)
const EVENT = { wildfires: ['flame', '#ea580c', 'Waldbrand'], volcanoes: ['mountain', '#dc2626', 'Vulkan'], severeStorms: ['wind', '#7c3aed', 'Sturm'], seaLakeIce: ['snowflake', '#0891b2', 'Eisberg oder Meereis'], floods: ['waves', '#2563eb', 'Hochwasser'],
  landslides: ['mountain', '#92400e', 'Erdrutsch'], drought: ['sun', '#ca8a04', 'Dürre'], dustHaze: ['cloud-fog', '#a16207', 'Staub und Dunst'], earthquakes: ['activity', '#ca8a04', 'Erdbeben'], snow: ['snowflake', '#0284c7', 'Schneesturm'], tempExtremes: ['thermometer', '#dc2626', 'Extreme Temperatur'], manmade: ['triangle-alert', '#64748b', 'Von Menschen verursacht'], waterColor: ['droplet', '#0891b2', 'Verfärbtes Wasser'] };
const UNIT = { acres: (v) => `rund ${Math.round(v * 0.4047).toLocaleString('de-DE')} Hektar`, kts: (v) => `Wind bis ${Math.round(v * 1.852)} km/h`, 'NM^2': (v) => `rund ${Math.round(v * 3.43).toLocaleString('de-DE')} km²`, hectare: (v) => `rund ${Math.round(v).toLocaleString('de-DE')} Hektar` };
export function eonetItems(json) {
  const out = [];
  for (const e of list(json?.events)) {
    const k = EVENT[e?.categories?.[0]?.id], pts = list(e?.geometry).filter((g) => g?.type === 'Point'), last = pts[pts.length - 1], at = latLon(last?.coordinates);
    if (!k || !at || /^Prescribed Fire/i.test(e.title || '')) continue;   // geplantes Abbrennen ist kein Ereignis
    const track = pts.map((g) => latLon(g.coordinates)).filter(Boolean), v = n(last.magnitudeValue), src = list(e.sources).map((x) => s(x?.url, 300)).find((u) => /^https:\/\//.test(u) && !/\.(csv|tcw|ascat)$/i.test(u));
    // Zugbahn nur bei Stürmen; nicht über die Datumsgrenze ziehen
    const line = e.categories[0].id === 'severeStorms' && track.length > 1 && !track.some((p, i) => i && Math.abs(p[1] - track[i - 1][1]) > 180) ? track : null;
    out.push({ id: 'eo:' + s(e.id, 30), lat: at[0], lon: at[1], glyph: k[0], color: k[1], live: false, title: s(e.title, 120), sub: k[2], badges: [{ cls: 'closed', text: k[2] }],
      rows: [['Größe', v != null && UNIT[last.magnitudeUnit] ? UNIT[last.magnitudeUnit](v) : ''], ['Zuletzt gemeldet', show(DT_FMT, last.date)], ['Seit', pts.length > 1 ? show(D_FMT, pts[0].date) : '']],
      links: src ? [['Mehr dazu (englisch)', src]] : [], line, src: 'NASA EONET' });
  }
  return out;
}
// Hitzepunkte des Satelliten NOAA-20, je Weltgegend eine kleine Datei. Reihenfolge: die erste passende gilt
const FIRE_AREA = [['Europe', [34, -25, 72, 45]], ['Alaska', [52, -170, 72, -140]], ['Canada', [49, -141, 84, -52]], ['USA_contiguous_and_Hawaii', [18.5, -161, 49, -65]], ['Central_America', [6, -118, 33, -58]], ['South_America', [-57, -93, 13, -33]],
  ['Australia_NewZealand', [-50, 110, -10, 180]], ['Southern_Africa', [-36, 8, 0, 60]], ['Northern_and_Central_Africa', [0, -20, 38, 60]], ['Russia_Asia', [42, 45, 80, 180]], ['South_Asia', [5, 55, 42, 97]], ['SouthEast_Asia', [-11, 92, 42, 150]]];
export const fireArea = (lat, lon) => FIRE_AREA.find(([, r]) => lat >= r[0] && lat <= r[2] && lon >= r[1] && lon <= r[3])?.[0] || null;
export function parseFires(csv) {
  const lines = String(csv).split('\n'), h = lines[0].trim().split(','), at = (k) => h.indexOf(k), A = [at('latitude'), at('longitude'), at('acq_date'), at('acq_time'), at('confidence'), at('frp')];
  if (A.some((i) => i < 0)) throw new Error('ungültige Antwort vom Server');
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(','), lat = n(c[A[0]]), lon = n(c[A[1]]);
    if (c.length < h.length || lat == null || lon == null || c[A[4]] === 'low') continue;
    const tm = c[A[3]].padStart(4, '0');
    out.push({ lat, lon, t: Date.parse(`${c[A[2]]}T${tm.slice(0, 2)}:${tm.slice(2, 4)}:00Z`) || 0, p: n(c[A[5]]) || 0 });
  }
  return out;
}
/** Benachbarte Hitzepunkte zu einem Zeichen zusammenfassen: nah dran etwa 3 km, herausgezoomt etwa eine Symbolbreite */
export function fireItems(pts, bbox, zoom) {
  const cell = Math.max(0.03, 360 / 2 ** zoom / 256 * 34), m = new Map();
  for (const p of pts) {
    if (!inBox(bbox, p.lat, p.lon)) continue;
    const k = `${Math.floor(p.lat / cell)}:${Math.floor(p.lon / cell)}`, o = m.get(k);
    if (!o) m.set(k, { ...p, n: 1, sum: p.p, max: p.p }); else { o.n++; o.sum += p.p; o.t = Math.max(o.t, p.t); if (p.p > o.max) { o.max = p.p; o.lat = p.lat; o.lon = p.lon; } }
  }
  return [...m.values()].sort((a, b) => b.sum - a.sum).slice(0, 500).map((o) => ({ id: `fi:${o.lat.toFixed(4)}:${o.lon.toFixed(4)}`, lat: o.lat, lon: o.lon, glyph: 'flame', color: o.max >= 50 ? '#dc2626' : o.max >= 10 ? '#ea580c' : '#f59e0b', live: false,
    title: o.n > 1 ? `${o.n} Hitzepunkte` : 'Hitzepunkt', sub: 'Vom Satelliten gesehen', badges: [{ cls: o.max >= 10 ? 'closed' : 'neutral', text: o.max >= 50 ? 'Sehr heiß' : o.max >= 10 ? 'Heiß' : 'Schwach' }],
    rows: [['Zuletzt gesehen', show(DT_FMT, o.t)], ['Wärmeleistung', `${de(o.sum, o.sum < 10 ? 1 : 0)} Megawatt`], ['Hinweis', 'Meist ein Feuer in der Natur oder auf einem Feld. Auch Stahlwerke, Gasfackeln und Vulkane erscheinen so.']],
    links: [], src: 'NASA FIRMS, Satellit NOAA-20, letzte 24 Stunden' }));
}
export async function loadEvents(bbox, zoom) {
  const lat = (bbox.s + bbox.n) / 2, lon = (((bbox.w + bbox.e) / 2 + 540) % 360) - 180, area = zoom >= 4 ? fireArea(lat, lon) : null;
  const [ev, fi] = await Promise.allSettled([
    cached('eonet', 30 * 60000, async () => eonetItems(await httpJson('https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=20', { timeoutMs: 25000 }))),
    area ? cached('fire:' + area, 30 * 60000, async () => parseFires(await httpText(`https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_${area}_24h.csv`, { timeoutMs: 25000 }))) : [],
  ]);
  if (ev.status === 'rejected' && (fi.status === 'rejected' || !area)) throw ev.reason;
  const items = [...(ev.value || []).filter((x) => inBox(bbox, x.lat, x.lon, 1)), ...fireItems(fi.value || [], bbox, zoom)];
  return { items, note: ev.status === 'rejected' || fi.status === 'rejected' ? 'Naturereignisse: eine Quelle antwortet gerade nicht' : zoom < 4 ? 'Brände vom Satelliten: ab Zoomstufe 4' : '' };
}

// ---------------------------------------------------------------------------
// Wetterkameras des Deutschen Wetterdienstes (feste Liste, alle 10 Minuten ein neues Bild)
const CAMS = [['Hamburg-SO', 'Hamburg, Blick nach Südosten', 53.5511, 9.9716], ['Hamburg-SW', 'Hamburg, Blick nach Südwesten', 53.5513, 9.9708], ['Warnemuende-NW', 'Warnemünde, Blick nach Nordwesten', 54.1802, 12.0808],
  ['Lindenberg-NNE', 'Lindenberg (Tauche), Blick nach Nordnordosten', 52.2085, 14.118], ['Schmuecke-SW', 'Schmücke im Thüringer Wald, Blick nach Südwesten', 50.6545, 10.7693], ['Wasserkuppe-SW', 'Wasserkuppe in der Rhön, Blick nach Südwesten', 50.4973, 9.9428],
  ['Offenbach-O', 'Offenbach, Blick nach Osten', 50.1034, 8.7489], ['Offenbach-W', 'Offenbach, Blick nach Westen', 50.1032, 8.7481], ['Hohenpeissenberg-S', 'Hohenpeißenberg, Blick nach Süden', 47.8009, 11.0109]];
export function loadDwdCams(bbox) {
  const slot = Math.floor(Date.now() / 600000), at = (id, w) => `https://opendata.dwd.de/weather/webcam/${id}/${id}_latest_${w}.jpg?t=${slot}`;
  return { items: CAMS.filter((c) => inBox(bbox, c[2], c[3], 0.1)).map(([id, title, lat, lon]) => ({ id: 'dc:' + id, lat, lon, glyph: 'webcam', color: '#0369a1', live: true, title, sub: 'Wetterkamera', image: at(id, 816),
    badges: [{ cls: 'open', text: 'Live' }], rows: [['Bild', 'Alle 10 Minuten neu; Aufnahmezeit steht oben im Bild']], links: [['Groß ansehen', at(id, 1920), 'view']], src: 'Deutscher Wetterdienst (CC BY 4.0)' })) };
}

// ---------------------------------------------------------------------------
// Fahrradboxen und Fahrradparkhäuser mit freien Plätzen (nur die Betreiber, die live melden)
const BIKE_SRC = ['kienzler_bike_and_ride', 'kienzler_vrn', 'kienzler_stuttgart', 'kienzler_rad_safe', 'kienzler_offenburg', 'velobrix'], BIKE_AREA = [47.4, 6.5, 50.6, 10.6];
const BIKE_TYPE = { LOCKERS: 'Fahrradboxen', LOCKBOX: 'Fahrradboxen', SHED: 'Fahrrad-Sammelgarage', BUILDING: 'Fahrradparkhaus', TWO_TIER: 'Doppelstock-Parker', FLOOR: 'Fahrrad-Stellplätze', STANDS: 'Fahrradbügel', WALL_LOOPS: 'Fahrradständer' };
export function bikeParkItems(raw, now = Date.now()) {
  const out = [];
  for (const x of list(raw)) {
    const lat = n(x?.lat), lon = n(x?.lon), free = n(x?.realtime_free_capacity), total = n(x?.realtime_capacity) ?? n(x?.capacity), t = Date.parse(x?.realtime_data_updated_at || '');
    if (lat == null || lon == null || free == null || x.has_realtime_data !== true || !(now - t < 3 * 3600000)) continue;
    const color = free <= 0 ? '#dc2626' : free < 3 ? '#f97316' : '#16a34a', url = /^https:\/\//.test(x.public_url || '') ? s(x.public_url, 300) : '', load = list(x.restrictions).find((r) => r?.type === 'CHARGING');
    out.push({ id: 'bp:' + s(x.id, 20), lat, lon, glyph: 'bike', color, live: true, title: s(x.name, 100) || 'Fahrradparken', sub: BIKE_TYPE[x.type] || 'Fahrradparken', badges: [{ cls: free > 0 ? 'open' : 'closed', text: free > 0 ? `${free} frei` : 'voll' }],
      rows: [['Adresse', s(x.address, 140)], ['Frei', `${free}${total ? ` von ${total}` : ''}`], ['Gebühr', s(x.fee_description, 200) || (x.has_fee === true ? 'Ja' : x.has_fee === false ? 'Nein' : '')], ['Lademöglichkeit', load ? `Ja${n(load.capacity) ? `, ${n(load.capacity)} Plätze` : ''}` : ''],
        ['Überdacht', x.is_covered === true ? 'Ja' : x.is_covered === false ? 'Nein' : ''], ['Hinweis', s(x.description, 300)], ['Stand', show(DT_FMT, t)]],
      links: url ? [['Buchen beim Betreiber', url]] : [], src: 'ParkAPI (MobiData BW), Daten der Betreiber' });
  }
  return out;
}
export async function loadBikeParking(bbox, zoom) {
  if (!meets(bbox, BIKE_AREA)) return { items: [], note: '' };
  if (zoom < 7) return { items: [], note: 'Fahrradparken: ab Zoomstufe 7' };
  const all = await cached('bikepark', 3 * 60000, async () => {
    const out = []; let bad = null, ok = 0;
    // nacheinander: kleine Antworten, und der Dienst wird nicht mit sechs Anfragen auf einmal belastet
    for (const u of BIKE_SRC) try { out.push(...bikeParkItems((await httpJson(`https://api.mobidata-bw.de/park-api/api/public/v3/parking-sites?source_uid=${u}&purpose=BIKE&limit=500`, { timeoutMs: 20000 }))?.items)); ok++; } catch (e) { bad = e; if (e.status === 429) break; }
    if (!ok) throw bad;
    return out;
  });
  return { items: all.filter((x) => inBox(bbox, x.lat, x.lon)) };
}

// ---------------------------------------------------------------------------
// Polarlicht: höchster vorhergesagter Kp-Wert der nächsten 24 Stunden, umgerechnet auf den Ort
const RAD = Math.PI / 180;
/** Geomagnetische Breite (einfaches Dipolmodell) */
export const magLat = (lat, lon) => Math.asin(Math.sin(lat * RAD) * Math.sin(80.8 * RAD) + Math.cos(lat * RAD) * Math.cos(80.8 * RAD) * Math.cos((lon + 72.8) * RAD)) / RAD;
export function auroraText(rows, lat, lon, now = Date.now()) {
  let kp = -1;
  for (const r of list(rows)) { const t = Date.parse(`${s(r?.time_tag, 19)}Z`), v = n(r?.kp); if (v != null && t > now - 3 * 3600000 && t < now + 24 * 3600000) kp = Math.max(kp, v); }
  if (kp < 0) return '';
  const need = (66.5 - Math.abs(magLat(lat, lon))) / 2.05, txt = kp >= need ? 'gut möglich, wenn es dunkel und klar ist' : kp >= need - 1 ? 'mit Glück tief am Horizont' : 'unwahrscheinlich';
  return `${txt} (Kp bis ${de(kp)} in den nächsten 24 Stunden)`;
}
let kpBad = 0;
export async function aurora(lat, lon) {
  if (Date.now() - kpBad < 600000) return '';   // gerade gestört: das Wetter nicht noch einmal warten lassen
  try {
    return auroraText(await cached('kp', 3600000, () => httpJson('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', { timeoutMs: 8000 })), lat, lon);
  } catch (e) { kpBad = Date.now(); throw e; }
}
