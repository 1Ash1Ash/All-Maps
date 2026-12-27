// Weitere offene Quellen ohne Schlüssel:
// - Bevölkerungswarnungen (NINA, Bundesamt für Bevölkerungsschutz): MoWaS, KATWARN, BIWAPP, Polizei, Hochwasser
// - Luftqualität: Messstationen des Umweltbundesamts (DE) und Open-Meteo/CAMS (Luft + Pollen, Vorhersage)
// - Parkhäuser mit freien Plätzen live (ParkenDD)
// - Radioaktivität: Ortsdosisleistung des Bundesamts für Strahlenschutz (ODL-Messnetz)
// Gleiches Format wie connectors.js: { id, lat, lon, glyph, color, title, sub, badges, rows, links, src, area }

import { httpJson, memo } from './net.js';
import { loadParkApi } from './opendata.js';
import { oops } from './errlog.js';

const cached = memo(300);
const n = (v) => (v == null || v === '' ? null : Number.isFinite(+v) ? +v : null);
const s = (v, max = 200) => (v == null || typeof v === 'object' ? '' : String(v)).slice(0, max);
const inBox = (b, lat, lon, pad = 0) => lat >= b.s - pad && lat <= b.n + pad && lon >= b.w - pad && lon <= b.e + pad;
const DT_FMT = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const fmtDT = (d) => { const x = new Date(d); return isNaN(x) ? '' : DT_FMT.format(x); };
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch ($e) { oops($e); return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch ($e) { oops($e); /* Speicher voll */ } };
const fmtNum = (v, d = 0) => v.toFixed(d).replace('.', ',');

// ---------------------------------------------------------------------------
// NINA – Warnungen der Behörden (ohne DWD-Wetterwarnungen: die zeigt die Ebene „Wetter & Warnungen“)
const NINA = 'https://warnung.bund.de/api31';
const NINA_SRC = { mowas: 'Modulares Warnsystem (MoWaS)', katwarn: 'KATWARN', biwapp: 'BIWAPP', police: 'Polizei', lhp: 'Länderübergreifendes Hochwasserportal' };
const SEV = { Extreme: ['extreme Gefahr', '#7f1d1d'], Severe: ['Gefahr', '#dc2626'], Moderate: ['Warnung', '#f97316'], Minor: ['Information', '#ca8a04'], Unknown: ['Hinweis', '#64748b'] };
const geoCache = new Map(); // id@version -> Ringe [[lat, lon] …]
// Umschließendes Rechteck je Warnung und Fassung bleibt auf dem Gerät: Ferne Warnungen brauchen dann keine Abfrage, bei nahen kommen Gebiet und Text gleichzeitig
let boxes = null, boxT = 0;
function boxStore() {
  if (!boxes) { try { boxes = JSON.parse(localStorage.getItem('ninaBoxes')); } catch ($e) { oops($e); boxes = null; } if (!boxes || typeof boxes !== 'object' || Array.isArray(boxes)) boxes = {}; }
  return boxes;
}
/** Rechteck {s, n, w, e}, null = Warnung ohne Gebiet, undefined = noch nicht bekannt */
function knownBox(v) {
  const b = Object.hasOwn(boxStore(), v) ? boxes[v] : undefined;
  if (b === 0) return null;
  return Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) ? { s: b[0], n: b[1], w: b[2], e: b[3] } : undefined;
}
function keepBox(v, rings) {
  const r = (x, up) => (up ? Math.ceil : Math.floor)(x * 1000) / 1000, b = rings.map(ringBox).reduce((a, x) => (a ? { s: Math.min(a.s, x.s), n: Math.max(a.n, x.n), w: Math.min(a.w, x.w), e: Math.max(a.e, x.e) } : x), null);
  delete boxStore()[v]; boxes[v] = b ? [r(b.s), r(b.n, 1), r(b.w), r(b.e, 1)] : 0;
  boxT ||= setTimeout(() => { boxT = 0; for (const k of Object.keys(boxes).slice(0, -300)) delete boxes[k]; try { localStorage.setItem('ninaBoxes', JSON.stringify(boxes)); } catch ($e) { oops($e); /* voll: dann eben ohne */ } }, 1000);
}

// Polygone ausdünnen: höchstens ~300 Punkte je Ring (Landkreisgrenzen haben oft Tausende)
function thin(ring) {
  const step = Math.ceil(ring.length / 300);
  const out = [];
  for (let i = 0; i < ring.length; i += step) out.push(ring[i]);
  return out;
}
function ringsOf(gj) {
  const rings = [];
  for (const f of Array.isArray(gj?.features) ? gj.features : []) {
    const g = f?.geometry; if (!g) continue;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) {
      const outer = Array.isArray(poly) ? poly[0] : null;
      if (!Array.isArray(outer)) continue;
      const r = outer.map((c) => [n(c?.[1]), n(c?.[0])]).filter((c) => c[0] != null && c[1] != null);
      if (r.length > 2) rings.push(thin(r));
      if (rings.length > 60) return rings;
    }
  }
  return rings;
}
const ringBox = (r) => r.reduce((b, [la, lo]) => ({ s: Math.min(b.s, la), n: Math.max(b.n, la), w: Math.min(b.w, lo), e: Math.max(b.e, lo) }), { s: 90, n: -90, w: 180, e: -180 });
const boxHit = (a, b) => !(a.s > b.n || a.n < b.s || a.w > b.e || a.e < b.w);
function inRing(r, lat, lon) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [yi, xi] = r[i], [yj, xj] = r[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const plain = (h) => s(h, 4000).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\n{3,}/g, '\n\n').trim();

async function ninaList(k) {
  const l = await cached('nina:' + k, 4 * 60000, () => httpJson(`${NINA}/${k}/mapData.json`, { timeoutMs: 20000 }), { stale: 3600000 });
  return (Array.isArray(l) ? l : []).filter((w) => w && typeof w.id === 'string' && /^[\w.-]{3,120}$/.test(w.id)).map((w) => ({ ...w, _src: k }));
}
/** part: Zwischenstand melden, sobald eine Warnung fertig ist */
export async function loadWarnings(bbox, part = null) {
  const c = { lat: (bbox.n + bbox.s) / 2, lon: (bbox.e + bbox.w) / 2 }, items = []; let gap = false, left = 200;
  // höchstens vier Abrufe gleichzeitig; Gebiet und Text gibt es je Warnung und Fassung nur einmal
  let run = 0; const wait = [];
  const turn = async (fn) => { if (run >= 4) await new Promise((r) => wait.push(r)); else run++; try { if (part?.left?.()) throw Object.assign(new Error('nicht mehr gebraucht'), { aborted: true }); return await fn(); } finally { const next = wait.shift(); if (next) next(); else run--; } };
  const one = async (w) => {
    if (part?.left?.()) return;
    const v = w.id + '@' + w.version, box = geoCache.has(v) ? undefined : knownBox(v);
    if (box === null || (box && !boxHit(box, bbox))) return;
    const text = () => cached('ninad:' + v, 3600000, () => turn(() => httpJson(`${NINA}/warnings/${encodeURIComponent(w.id)}.json`, { timeoutMs: 20000 })));
    const early = box ? text() : null; early?.catch(($e) => { oops($e); });
    if (!geoCache.has(v)) {
      const gj = await turn(() => httpJson(`${NINA}/warnings/${encodeURIComponent(w.id)}.geojson`, { timeoutMs: 20000 }));
      if (geoCache.size > 400) for (const k of [...geoCache.keys()].slice(0, 200)) geoCache.delete(k);
      const r = ringsOf(gj); geoCache.set(v, r); if (w.version != null && Array.isArray(gj?.features)) keepBox(v, r);
    }
    const rings = geoCache.get(v) || [];
    if (!rings.some((r) => boxHit(ringBox(r), bbox))) return;
    let d = {};
    try { d = await (early || text()) || {}; } catch ($e) { oops($e); gap = true; /* wenigstens Titel und Gebiet zeigen */ }
    const info = (Array.isArray(d.info) ? d.info : []).find((x) => /^de/i.test(x?.language)) || (Array.isArray(d.info) ? d.info[0] : null) || {};
    const sev = SEV[info.severity || w.severity] || SEV.Unknown;
    // Symbol: Kartenmitte, wenn sie im Gebiet liegt, sonst Mitte des größten Teilgebiets im Ausschnitt
    let lat, lon;
    if (rings.some((r) => inRing(r, c.lat, c.lon))) ({ lat, lon } = c);
    else {
      const r = rings.filter((x) => boxHit(ringBox(x), bbox)).sort((a, b) => b.length - a.length)[0] || rings[0];
      if (!r) return;
      lat = r.reduce((a, p) => a + p[0], 0) / r.length; lon = r.reduce((a, p) => a + p[1], 0) / r.length;
    }
    const title = s(info.headline || w.i18nTitle?.de || 'Warnung', 160);
    const areaDesc = (Array.isArray(info.area) ? info.area : []).map((a) => s(a?.areaDesc, 120)).filter(Boolean);
    items.push({
      sev: s(info.severity || w.severity, 20), cancel: w.type === 'Cancel' || d.msgType === 'Cancel',
      id: 'nina:' + w.id, lat, lon, glyph: w._src === 'lhp' ? 'waves' : w._src === 'police' ? 'shield' : 'siren', color: sev[1], live: true,
      title, sub: `${s(info.event, 80) || 'Warnung'} · ${NINA_SRC[w._src]}`,
      badges: [{ cls: /Extreme|Severe/.test(info.severity || w.severity) ? 'closed' : 'neutral', text: sev[0] }, ...(w.type === 'Cancel' || d.msgType === 'Cancel' ? [{ cls: 'open', text: 'Entwarnung' }] : [])],
      rows: [['Herausgeber', s(info.senderName, 120)], ['Seit', fmtDT(info.onset || info.effective || d.sent || w.startDate)], ['Bis', info.expires ? fmtDT(info.expires) : ''],
        ['Gebiet', areaDesc.slice(0, 8).join(', ') + (areaDesc.length > 8 ? ' …' : '')], ['Beschreibung', plain(info.description)], ['Was tun?', plain(info.instruction)]],
      links: [], src: `NINA – Bundesamt für Bevölkerungsschutz (${NINA_SRC[w._src]})`,
      area: rings,
    });
    part?.(() => items);
  };
  const res = await Promise.allSettled(Object.keys(NINA_SRC).map(async (k) => {
    const list = (await ninaList(k)).slice(0, left); left -= list.length;
    const first = (w) => { const v = w.id + '@' + w.version; return geoCache.has(v) || knownBox(v) ? 0 : 1; };   // Bekannte zuerst: Sie sind schneller fertig
    list.sort((a, b) => first(a) - first(b));
    if ((await Promise.allSettled(list.map(one))).some((r) => r.status === 'rejected')) gap = true;
  }));
  const bad = res.filter((r) => r.status === 'rejected');
  if (bad.length === res.length) throw bad[0].reason;
  // gefährlichste zuerst
  const rank = (x) => ['#7f1d1d', '#dc2626', '#f97316', '#ca8a04', '#64748b'].indexOf(x.color);
  items.sort((a, b) => rank(a) - rank(b));
  return { items, note: gap || bad.length ? 'Amtliche Warnungen: ein Teil ist gerade nicht abrufbar' : '', gap: gap || bad.length > 0 };
}

// ---------------------------------------------------------------------------
// Luftqualität
const UBA = 'https://luftdaten.umweltbundesamt.de/api/air-data/v4';
const UBA_COMP = { 1: ['PM₁₀', 'Feinstaub'], 9: ['PM₂,₅', 'Feinstaub'], 5: ['NO₂', 'Stickstoffdioxid'], 3: ['O₃', 'Ozon'], 4: ['SO₂', 'Schwefeldioxid'], 2: ['CO', 'Kohlenmonoxid'] };
const LQI = [['sehr gut', '#16a34a'], ['gut', '#65a30d'], ['mäßig', '#ca8a04'], ['schlecht', '#dc2626'], ['sehr schlecht', '#7f1d1d']];
const POLLEN = [['birch_pollen', 'Birke'], ['alder_pollen', 'Erle'], ['grass_pollen', 'Gräser'], ['mugwort_pollen', 'Beifuß'], ['ragweed_pollen', 'Ambrosia'], ['olive_pollen', 'Olive']];
const pollenLevel = (v) => (v <= 0 ? 'keine' : v < 10 ? 'gering' : v < 50 ? 'mittel' : 'hoch');
const EAQI = [[20, 'gut', '#16a34a'], [40, 'ausreichend', '#65a30d'], [60, 'mäßig', '#ca8a04'], [80, 'schlecht', '#dc2626'], [100, 'sehr schlecht', '#7f1d1d'], [1e9, 'extrem schlecht', '#581c87']];
const eaqi = (v) => EAQI.find((x) => v <= x[0]);

async function ubaStations() {
  const st = lsGet('ubaStations');
  if (st && Array.isArray(st.list) && Date.now() - st.t < 7 * 86400000) return st.list;
  try {
    const j = await httpJson(`${UBA}/stations/json?use=airquality&lang=de`, { timeoutMs: 30000 });
    const list = [];
    for (const r of Object.values(j?.data || {})) {
      if (!Array.isArray(r) || r[6]) continue; // stillgelegt
      const lat = n(r[8]), lon = n(r[7]);
      if (lat == null || lon == null) continue;
      list.push([s(r[0], 10), s(r[2], 80), s(r[3], 60), lat, lon, s(r[15], 30), s(r[16], 30), [s(r[17], 60), s(r[18], 10)].filter(Boolean).join(' ')]);
    }
    if (list.length) lsSet('ubaStations', { t: Date.now(), list });
    return list;
  } catch (e) { oops(e); if (st?.list) return st.list; throw e; }
}
// Datum und Stunde in deutscher Zeit (die UBA-Schnittstelle rechnet in MEZ)
function berlin(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour };
}
async function ubaLatest() {
  return cached('uba:aq', 20 * 60000, async () => {
    const a = berlin(Date.now() - 4 * 3600000), b = berlin(Date.now());
    const j = await httpJson(`${UBA}/airquality/json?date_from=${a.date}&time_from=${a.hour + 1}&date_to=${b.date}&time_to=${b.hour + 1}&lang=de`, { timeoutMs: 30000 });
    const out = new Map();
    for (const [id, byTime] of Object.entries(j?.data || {})) {
      const keys = Object.keys(byTime || {}).sort();
      const k = keys[keys.length - 1];
      const r = k && byTime[k];
      if (Array.isArray(r)) out.set(id, { t: k, idx: n(r[1]), comps: r.slice(3).filter(Array.isArray).map((c) => [n(c[0]), n(c[1]), n(c[2])]) });
    }
    return out;
  });
}
// Open-Meteo (CAMS): Luftqualitätsindex und Pollen für mehrere Punkte in einer Anfrage
async function meteoAir(points) {
  const key = 'om:' + points.map((p) => p.map((v) => v.toFixed(2)).join(',')).join(';');
  return cached(key, 30 * 60000, async () => {
    const q = `latitude=${points.map((p) => p[0].toFixed(3)).join(',')}&longitude=${points.map((p) => p[1].toFixed(3)).join(',')}`;
    const j = await httpJson(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}&current=european_aqi,pm10,pm2_5,nitrogen_dioxide,ozone,${POLLEN.map((x) => x[0]).join(',')}&timezone=auto`, { timeoutMs: 25000 });
    return (Array.isArray(j) ? j : [j]).map((x) => x?.current || null);
  });
}
function pollenRows(cur) {
  if (!cur) return [];
  const vals = POLLEN.map(([k, name]) => [name, n(cur[k])]).filter((x) => x[1] != null);
  if (!vals.length) return [];
  const active = vals.filter((x) => x[1] > 0);
  return [['Pollenflug', active.length ? active.map(([name, v]) => `${name}: ${pollenLevel(v)} (${Math.round(v)}/m³)`).join('\n') : 'derzeit kein Pollenflug']];
}

export async function loadAir(bbox, zoom) {
  if (zoom < 6) return { items: [], note: 'Luftqualität: ab Zoomstufe 6' };
  const items = [];
  const notes = [];
  // 3 × 3 Vorhersagepunkte im Ausschnitt (eine Anfrage) – für Pollen überall, für Luft dort ohne Messstation
  const grid = [];
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) grid.push([bbox.s + (bbox.n - bbox.s) * (i + 0.5) / 3, bbox.w + (bbox.e - bbox.w) * (k + 0.5) / 3]);
  const [stR, aqR, omR] = await Promise.allSettled([ubaStations(), ubaLatest(), meteoAir(grid)]);
  const om = omR.status === 'fulfilled' ? omR.value : [];
  const nearestOm = (lat, lon) => {
    let best = null, bd = Infinity;
    grid.forEach((g, i) => { const d = (g[0] - lat) ** 2 + ((g[1] - lon) * Math.cos(lat * Math.PI / 180)) ** 2; if (om[i] && d < bd) { bd = d; best = om[i]; } });
    return best;
  };
  if (stR.status === 'fulfilled' && aqR.status === 'fulfilled') {
    const aq = aqR.value;
    for (const [id, name, city, lat, lon, setting, type, street] of stR.value) {
      if (!inBox(bbox, lat, lon)) continue;
      const m = aq.get(id);
      if (!m) continue;
      const q = m.idx != null && LQI[m.idx] ? LQI[m.idx] : null;
      const comps = m.comps.filter((c) => UBA_COMP[c[0]] && c[1] != null).map((c) => `${UBA_COMP[c[0]][0]} (${UBA_COMP[c[0]][1]}): ${fmtNum(c[1])} ${c[0] === 2 ? 'mg/m³' : 'µg/m³'}`);
      items.push({
        lqi: m.idx, id: 'uba:' + id, lat, lon, glyph: 'wind', color: q ? q[1] : '#64748b',
        title: `Luftmessstation ${name}`, sub: `Luftqualität${q ? ' ' + q[0] : ''} · gemessen`,
        badges: q ? [{ cls: m.idx <= 1 ? 'open' : m.idx === 2 ? 'neutral' : 'closed', text: `Luft ${q[0]}` }] : [],
        rows: [['Ort', [street, city].filter(Boolean).join(', ')], ['Messwerte', comps.join('\n')], ['Gemessen', `${s(m.t, 16).slice(8, 10)}.${s(m.t, 16).slice(5, 7)}. ${s(m.t, 16).slice(11, 16)} Uhr`],
          ['Station', [setting, type].filter(Boolean).join(', ')], ...pollenRows(nearestOm(lat, lon))],
        links: [], src: 'Umweltbundesamt (Luftqualitätsindex), Pollen: Open-Meteo/CAMS',
      });
    }
  } else if (stR.status === 'rejected' && omR.status === 'rejected') throw stR.reason;
  // Ohne Messstation im Ausschnitt (z. B. Ausland, Land): Vorhersagepunkte zeigen
  if (!items.length) {
    grid.forEach(([lat, lon], i) => {
      const c = om[i]; if (!c) return;
      const v = n(c.european_aqi), q = v != null ? eaqi(v) : null;
      const vals = [['PM₁₀', c.pm10], ['PM₂,₅', c.pm2_5], ['NO₂', c.nitrogen_dioxide], ['O₃', c.ozone]].filter((x) => n(x[1]) != null).map(([k, x]) => `${k}: ${fmtNum(+x)} µg/m³`);
      items.push({
        eaqi: v, pollen: c, id: `om:${lat.toFixed(2)},${lon.toFixed(2)}`, lat, lon, glyph: 'wind', color: q ? q[2] : '#64748b', dim: true,
        title: 'Luft & Pollen (Vorhersage)', sub: `Europäischer Luftqualitätsindex${q ? ' ' + q[1] : ''}`,
        badges: q ? [{ cls: v <= 40 ? 'open' : v <= 60 ? 'neutral' : 'closed', text: `Index ${Math.round(v)} · ${q[1]}` }] : [],
        rows: [['Werte', vals.join('\n')], ...pollenRows(c), ['Hinweis', 'Modellwerte (CAMS) für diesen Punkt, keine Messung']],
        links: [], src: 'Open-Meteo, Copernicus Atmosphere Monitoring Service (CAMS)',
      });
    });
  }
  if (omR.status === 'rejected' && !items.length) notes.push('Luftqualität: ' + omR.reason?.message);
  return { items, note: notes.join(' · '), err: !items.length && notes.length > 0 };
}

// ---------------------------------------------------------------------------
// Parkhäuser live (ParkenDD: Städte mit offenen Belegungsdaten)
const PDD = 'https://api.parkendd.de';
export async function loadParkingLive(bbox, zoom, part = null) {
  if (zoom < 11) return { items: [], note: 'Parkhäuser live: ab Zoomstufe 11' };
  let dd = { items: [] }, api = [];
  // Dasselbe Parkhaus aus beiden Quellen nur einmal (gleicher Ort, höchstens 60 m)
  const all = () => dd.items.concat(api.filter((x) => !dd.items.some((o) => Math.abs(o.lat - x.lat) < 0.00055 && Math.abs(o.lon - x.lon) < 0.0009)));
  // Jede Quelle für sich: Antwortet eine langsam, steht die andere schon auf der Karte; fällt eine aus, bleibt die andere
  const res = await Promise.allSettled([loadParkenDD(bbox).then((r) => { dd = r; part?.(all); }), loadParkApi(bbox, zoom).then((r) => { api = r; part?.(all); })]);
  const items = all(), bad = res.find((r) => r.status === 'rejected');
  if (!items.length && bad) throw bad.reason;
  return { items, note: items.length ? '' : dd.note || '' };
}
async function loadParkenDD(bbox) {
  const idx = await cached('pdd:cities', 24 * 3600000, async () => {
    const st = lsGet('parkenddCities');
    if (st && Date.now() - st.t < 7 * 86400000 && Array.isArray(st.list)) return st.list;
    const j = await httpJson(PDD + '/', { timeoutMs: 20000 });
    const list = Object.entries(j?.cities || {}).filter(([id, c]) => /^[\w-]{1,60}$/.test(id) && c?.active_support !== false && n(c?.coords?.lat) != null && n(c?.coords?.lng) != null)
      .map(([id, c]) => [id, s(c.name, 60), +c.coords.lat, +c.coords.lng, s(c.source, 200)]);
    lsSet('parkenddCities', { t: Date.now(), list });
    return list;
  });
  // Städte, deren Mitte höchstens ~25 km vom Ausschnitt entfernt ist (höchstens 3)
  const cities = idx.filter(([, , lat, lon]) => inBox(bbox, lat, lon, 0.25)).slice(0, 3);
  if (!cities.length) return { items: [] };
  const res = await Promise.allSettled(cities.map(([id]) => cached('pdd:' + id, 3 * 60000, () => httpJson(`${PDD}/${encodeURIComponent(id)}`, { timeoutMs: 20000 }))));
  const items = [], stale = [];
  res.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    const [cid, cname, , , source] = cities[i];
    const u0 = s(r.value?.last_updated, 40), upd = u0 && !/[zZ]|[+-]\d\d:?\d\d$/.test(u0) ? u0 + 'Z' : u0; // ParkenDD: UTC ohne Zeitzone
    // Veraltete Städte (Daten älter als 6 Stunden) nicht als „live“ zeigen
    const age = Date.now() - Date.parse(upd || '');
    if (!(age < 6 * 3600000)) { stale.push(cname); return; }
    for (const l of Array.isArray(r.value?.lots) ? r.value.lots : []) {
      const lat = n(l?.coords?.lat), lon = n(l?.coords?.lng);
      if (lat == null || lon == null || !inBox(bbox, lat, lon)) continue;
      const free = n(l.free), total = n(l.total);
      const open = l.state !== 'closed' && l.state !== 'nodata';
      const ratio = free != null && total ? free / total : null;
      const color = !open || free == null ? '#64748b' : ratio < 0.1 ? '#dc2626' : ratio < 0.3 ? '#f97316' : '#16a34a';
      items.push({
        id: `pdd:${cid}:${s(l.id, 80)}`, lat, lon, glyph: 'circle-parking', color, live: true,
        title: s(l.name, 100) || 'Parkhaus', sub: `${s(l.lot_type, 40) || 'Parkplatz'} · ${cname}`, park: { free: open ? free : null, total, shut: l.state === 'closed', kind: s(l.lot_type, 40) },
        badges: [open && free != null ? { cls: color === '#16a34a' ? 'open' : 'closed', text: `${free} frei` } : { cls: 'unknown', text: l.state === 'closed' ? 'geschlossen' : 'keine Daten' }],
        rows: [['Adresse', s(l.address, 120)], ['Frei', free != null ? `${free}${total ? ` von ${total}` : ''} Plätzen` : ''], ['Gebiet', s(l.region, 60)], ['Stand', upd ? fmtDT(upd) : '']],
        links: /^https:\/\//.test(source) ? [['Betreiber-Seite', source]] : [], src: `ParkenDD (Open Knowledge Foundation Labs), Daten: ${cname}`,
      });
    }
  });
  return { items, note: !items.length && stale.length ? `Parkhäuser live: ${stale.join(', ')} liefert gerade keine aktuellen Daten` : '' };
}

// ---------------------------------------------------------------------------
// Radioaktivität: ODL-Messnetz des Bundesamts für Strahlenschutz (rund 1700 Sonden in Deutschland)
export async function loadRadiation(bbox, zoom) {
  if (zoom < 6) return { items: [], note: 'Radioaktivität: ab Zoomstufe 6' };
  const r = (v) => v.toFixed(1);
  const b = { s: Math.floor(bbox.s * 10) / 10, w: Math.floor(bbox.w * 10) / 10, n: Math.ceil(bbox.n * 10) / 10, e: Math.ceil(bbox.e * 10) / 10 };
  const url = 'https://www.imis.bfs.de/ogc/opendata/ows?service=WFS&version=1.1.0&request=GetFeature&typeName=opendata:odlinfo_odl_1h_latest&outputFormat=application/json'
    + `&bbox=${r(b.s)},${r(b.w)},${r(b.n)},${r(b.e)},urn:ogc:def:crs:EPSG::4326&maxFeatures=2000`;
  const j = await cached('odl:' + url, 30 * 60000, () => httpJson(url, { timeoutMs: 30000 }));
  const items = [];
  for (const f of Array.isArray(j?.features) ? j.features : []) {
    const p = f?.properties || {}, c = f?.geometry?.coordinates || [];
    const lat = n(c[1]), lon = n(c[0]), v = n(p.value);
    if (lat == null || lon == null || !inBox(bbox, lat, lon)) continue;
    const ok = p.site_status === 1 && v != null;
    const color = !ok ? '#64748b' : v < 0.2 ? '#16a34a' : v < 0.3 ? '#65a30d' : v < 0.5 ? '#ca8a04' : v < 1 ? '#f97316' : '#dc2626';
    items.push({
      val: ok ? v : null, id: 'odl:' + s(p.id, 20), lat, lon, glyph: 'radiation', color, dim: !ok,
      title: `ODL-Messstelle ${s(p.name, 80)}`, sub: 'Radioaktivität (Gamma-Ortsdosisleistung)',
      badges: ok ? [{ cls: v < 0.3 ? 'open' : 'closed', text: `${fmtNum(v, 3)} µSv/h` }] : [{ cls: 'unknown', text: s(p.site_status_text, 40) || 'keine Messung' }],
      rows: [['Messwert', ok ? `${fmtNum(v, 3)} µSv/h (1-Stunden-Mittel)` : ''], ['davon kosmisch', n(p.value_cosmic) != null ? `${fmtNum(+p.value_cosmic, 3)} µSv/h` : ''],
        ['davon aus dem Boden', n(p.value_terrestrial) != null ? `${fmtNum(+p.value_terrestrial, 3)} µSv/h` : ''], ['Gemessen', p.end_measure ? fmtDT(p.end_measure) : ''],
        ['Höhe', n(p.height_above_sea) != null ? `${p.height_above_sea} m ü. NN` : ''], ['Einordnung', 'In Deutschland natürlich etwa 0,05–0,18 µSv/h, je nach Untergrund und Höhe']],
      links: [], src: 'Bundesamt für Strahlenschutz (ODL-Messnetz), Datenlizenz Deutschland 2.0',
    });
  }
  return { items };
}
