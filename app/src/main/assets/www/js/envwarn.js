// Umweltwarnungen: prüft regelmäßig rund um den eigenen Standort (Radius einstellbar), ob Messwerte
// oder amtliche Warnungen aus der Norm fallen – Unwetter, extreme Wetterwerte, NINA-Warnungen, Erdbeben,
// Hochwasser, erhöhte Radioaktivität, schlechte Luft, starker Pollenflug.
// Alles bleibt auf dem Gerät; abgefragt werden nur die öffentlichen Quellen der jeweiligen Ebenen.
import { httpJson } from './net.js';
import { distM } from './sources.js';
import { loadQuakes, loadGauges, quakeKey, newsDay as today } from './connectors.js';
import { loadWarnings, loadAir, loadRadiation } from './envdata.js';
import { oops } from './errlog.js';

export const ENV_CATS = {
  weather: ['Unwetter (DWD)', 'Amtliche Wetterwarnungen ab Stufe „markant“'],
  extremes: ['Extreme Wetterwerte', 'Sturmböen ab 75 km/h, Hitze ab 35 °C, Frost ab −15 °C, Starkregen, UV-Index ab 8 (nächste 12 Stunden)'],
  nina: ['Bevölkerungsschutz (NINA)', 'Gefahrstoffe, Großbrände, Trinkwasser, Bombenfunde, Hochwasser, Polizei'],
  quakes: ['Erdbeben', 'Ab Magnitude 2,5 im Umkreis'],
  gauges: ['Hochwasser', 'Pegel über der Hochwassermarke'],
  radiation: ['Radioaktivität', 'Messsonde ab 0,3 µSv/h (normal 0,05–0,18)'],
  air: ['Luftqualität', 'Luftqualitätsindex „schlecht“ oder schlechter'],
  pollen: ['Pollenflug', 'Starker Pollenflug (Birke, Erle, Gräser, Beifuß, Ambrosia)'],
};
export const ENV_RADII = [1, 5, 10, 25, 50, 100];
export const ENV_DEFAULT_CATS = { weather: true, extremes: true, nina: true, quakes: true, gauges: true, radiation: true, air: true, pollen: false };

const SEEN_KEY = 'allmaps.envseen.v1', LOG_KEY = 'allmaps.envlog.v1';
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v ?? d; } catch ($e) { oops($e); return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch ($e) { oops($e); /* voll */ } };
const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fmt = (v, d = 1) => v.toLocaleString('de-DE', { maximumFractionDigits: d });

let seen = read(SEEN_KEY, {});
if (!seen || typeof seen !== 'object' || Array.isArray(seen)) seen = {};
if (!seen._v) for (const k of Object.keys(seen)) seen[k + '!'] = seen[k];   // vor 1.69 ohne Stufe gemerkt: nicht noch einmal melden
let log = read(LOG_KEY, []);
if (!Array.isArray(log)) log = [];
export const getEnvLog = () => log;
export function clearEnvLog() { log = []; write(LOG_KEY, log); }

const boxOf = (lat, lon, km) => {
  const dLat = km / 111, dLon = km / (111 * Math.max(0.2, Math.cos(lat * Math.PI / 180)));
  return { s: lat - dLat, n: lat + dLat, w: lon - dLon, e: lon + dLon };
};
const near = (p, it, km) => Number.isFinite(it.lat) && Number.isFinite(it.lon) && distM(p.lat, p.lon, it.lat, it.lon) <= km * 1000;
function ringNear(p, ring, km) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i], [yj, xj] = ring[j];
    if ((yi > p.lat) !== (yj > p.lat) && p.lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  if (inside) return true;
  return ring.some(([la, lo]) => distM(p.lat, p.lon, la, lo) <= km * 1000);
}

// ---------------------------------------------------------------------------
// Einzelne Prüfungen: liefern [{ key, title, text, urgent }]
async function weather(p) {
  const d = await httpJson(`https://api.brightsky.dev/alerts?lat=${p.lat.toFixed(3)}&lon=${p.lon.toFixed(3)}`);
  return (Array.isArray(d?.alerts) ? d.alerts : []).filter((a) => /moderate|severe|extreme/.test(str(a.severity))).slice(0, 10).map((a) => ({
    key: 'dwd:' + str(a.id || a.alert_id), title: str(a.headline_de || a.event_de || 'Wetterwarnung').slice(0, 120),
    text: str(a.description_de).slice(0, 300), urgent: /severe|extreme/.test(str(a.severity)),
  }));
}
async function extremes(p) {
  const d = await httpJson(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}&hourly=temperature_2m,wind_gusts_10m,precipitation,uv_index&forecast_hours=12&timezone=auto`);
  const h = d?.hourly || {};
  const max = (k) => { const a = (Array.isArray(h[k]) ? h[k] : []).filter((x) => num(x) != null); return a.length ? Math.max(...a) : null; };
  const min = (k) => { const a = (Array.isArray(h[k]) ? h[k] : []).filter((x) => num(x) != null); return a.length ? Math.min(...a) : null; };
  const out = [], day = today();
  const g = max('wind_gusts_10m'), tMax = max('temperature_2m'), tMin = min('temperature_2m'), rain = max('precipitation'), uv = max('uv_index');
  if (g != null && g >= 75) out.push({ key: `gust:${day}:${g >= 100 ? 2 : 1}`, title: g >= 100 ? 'Orkanartige Böen erwartet' : 'Sturmböen erwartet', text: `Bis ${Math.round(g)} km/h in den nächsten 12 Stunden`, urgent: g >= 100 });
  if (tMax != null && tMax >= 35) out.push({ key: `heat:${day}`, title: 'Extreme Hitze', text: `Bis ${fmt(tMax)} °C in den nächsten 12 Stunden`, urgent: tMax >= 38 });
  if (tMin != null && tMin <= -15) out.push({ key: `frost:${day}`, title: 'Strenger Frost', text: `Bis ${fmt(tMin)} °C in den nächsten 12 Stunden`, urgent: tMin <= -20 });
  if (rain != null && rain >= 15) out.push({ key: `rain:${day}`, title: 'Starkregen erwartet', text: `Bis ${fmt(rain)} mm pro Stunde`, urgent: rain >= 25 });
  if (uv != null && uv >= 8) out.push({ key: `uv:${day}`, title: 'Sehr hoher UV-Index', text: `UV-Index bis ${fmt(uv)} – Sonnenschutz nötig`, urgent: false });
  return out;
}
async function nina(p, km, miss) {
  const { items, gap } = await loadWarnings(boxOf(p.lat, p.lon, km)); if (gap) miss();
  return items.filter((w) => !w.cancel && (w.area || []).some((r) => ringNear(p, r, km)))
    .map((w) => ({ key: w.id, title: w.title, text: w.sub, urgent: /Extreme|Severe/.test(w.sev || '') }));
}
async function quakes(p, km) {
  const { items } = await loadQuakes(boxOf(p.lat, p.lon, km)), known = Object.keys(seen).filter((k) => k.startsWith('quakes|q@') && !k.endsWith('!'));
  return items.filter((q) => (q.mag ?? 0) >= 2.5 && near(p, q, km) && (!q.t || Date.now() - q.t < 2 * 86400000))
    .map((q) => ({ key: seen['quakes|' + q.id] ? q.id : quakeKey(q, known), title: q.title, text: `${q.sub} · ${Math.round(distM(p.lat, p.lon, q.lat, q.lon) / 1000)} km entfernt`, urgent: (q.mag ?? 0) >= 4.5 }));
}
async function gauges(p, km) {
  const { items } = await loadGauges(boxOf(p.lat, p.lon, km), 10);
  return items.filter((g) => g.color === '#dc2626' && near(p, g, km))
    .map((g) => ({ key: `${g.id}:${today()}`, title: 'Hochwasser: ' + g.title, text: g.badges?.[0]?.text || 'Über der Hochwassermarke', urgent: true }));
}
async function radiation(p, km) {
  const { items } = await loadRadiation(boxOf(p.lat, p.lon, km), 10);
  return items.filter((r) => r.val != null && r.val >= 0.3 && near(p, r, km))
    .map((r) => ({ key: `${r.id}:${today()}:${r.val >= 1 ? 2 : 1}`, title: `Erhöhte Radioaktivität: ${fmt(r.val, 3)} µSv/h`, text: `${r.title.replace(/^ODL-Messstelle /, 'Messstelle ')} – nach starkem Regen sind kurz erhöhte Werte durch Radon normal`, urgent: r.val >= 1 }));
}
async function air(p, km) {
  const out = [], { items } = await loadAir(boxOf(p.lat, p.lon, Math.min(km, 25)), 12), here = items.filter((a) => a.lqi != null && near(p, a, Math.min(km, 25)));
  if (!here.length) throw new Error('keine Messstation');   // dann zählt nur die Vorhersage unten
  for (const a of here) {
    if (a.lqi >= 3) out.push({ key: `${a.id}:${today()}`, title: `Schlechte Luft: ${a.title.replace(/^Luftmessstation /, '')}`, text: a.badges?.[0]?.text || '', urgent: a.lqi >= 4 });
  }
  return out;
}
const POLLEN = [['birch_pollen', 'Birke'], ['alder_pollen', 'Erle'], ['grass_pollen', 'Gräser'], ['mugwort_pollen', 'Beifuß'], ['ragweed_pollen', 'Ambrosia']];
async function pointAir(p, wantAir, wantPollen) {
  const d = await httpJson(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}&current=european_aqi,${POLLEN.map((x) => x[0]).join(',')}&timezone=auto`);
  const c = d?.current || {}, out = [];
  const v = num(c.european_aqi);
  if (wantAir && v != null && v > 60) out.push({ k: 'air', key: `eaqi:${today()}:${v > 80 ? 2 : 1}`, title: v > 80 ? 'Sehr schlechte Luft' : 'Schlechte Luft', text: `Europäischer Luftqualitätsindex ${Math.round(v)} (Vorhersage)`, urgent: v > 100 });
  if (wantPollen) {
    const hi = POLLEN.filter(([k]) => (num(c[k]) ?? 0) >= 50).map(([, n]) => n);
    if (hi.length) out.push({ k: 'pollen', key: `pollen:${today()}:${hi.join(',')}`, title: 'Starker Pollenflug', text: hi.join(', '), urgent: false });
  }
  return out;
}

// ---------------------------------------------------------------------------
let timer = null, running = false;
/** Einmal prüfen. pos: { lat, lon }, km: Radius, cats: { weather: true, … } → neue Ereignisse, dazu failed: Kategorien, die nicht (ganz) prüfbar waren */
export async function checkEnv(pos, km, cats, { all: wantAll = false } = {}) {
  const jobs = [], failed = new Set();
  const run = (k, fn) => jobs.push(fn().then((l) => l.map((x) => ({ k: x.k || k, ...x }))).catch(($e) => { oops($e); failed.add(k); return []; }));
  if (cats.weather) run('weather', () => weather(pos));
  if (cats.extremes) run('extremes', () => extremes(pos));
  if (cats.nina) run('nina', () => nina(pos, km, () => failed.add('nina')));
  if (cats.quakes) run('quakes', () => quakes(pos, km));
  if (cats.gauges) run('gauges', () => gauges(pos, km));
  if (cats.radiation) run('radiation', () => radiation(pos, km));
  // Luft gilt als geprüft, wenn eine Messstation in der Nähe oder die Vorhersage geantwortet hat; Pollen gibt es nur in der Vorhersage
  if (cats.air || cats.pollen) jobs.push(Promise.allSettled([cats.air ? air(pos, km) : [], pointAir(pos, !!cats.air, !!cats.pollen)]).then(([st, pt]) => {
    if (pt.status === 'rejected') { if (cats.pollen) failed.add('pollen'); if (cats.air && st.status === 'rejected') failed.add('air'); }
    return [st, pt].flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).map((x) => ({ k: x.k || 'air', ...x }));
  }));
  const all = (await Promise.all(jobs)).flat().sort((a, b) => !!b.urgent - !!a.urgent);
  const now = Date.now(), fresh = [];
  for (const e of all) {
    const k = e.k + '|' + e.key;
    // Bekannt bleibt es, solange es besteht (sonst käme eine lange gültige Warnung alle drei Tage wieder); verschärft es sich, wird es noch einmal gemeldet
    let old = !!seen[e.urgent ? k + '!' : k];
    seen[k] = now; if (e.urgent) seen[k + '!'] = now;
    if (old && !wantAll) continue;
    // Luft: Messstationen und Vorhersage melden dasselbe → nur eine Meldung pro Tag, eine zweite nur, wenn es deutlich schlechter wird
    if (e.k === 'air') {
      if (fresh.some((x) => x.k === 'air')) continue;
      const d = `air|tag:${today()}`, had = !!(seen[d + '!'] || (!e.urgent && seen[d])); seen[d] = now; if (e.urgent) seen[d + '!'] = now;
      if (had) { if (!wantAll) continue; old = true; }
    }
    fresh.push({ t: now, old, ...e });
  }
  const cutoff = now - 3 * 86400000;
  for (const k of Object.keys(seen)) if (seen[k] < cutoff) delete seen[k];
  seen._v = now; write(SEEN_KEY, seen);
  const neu = fresh.filter((e) => !e.old);
  if (neu.length) { log.push(...neu.map((e) => ({ t: e.t, k: e.k, title: str(e.title).slice(0, 160), text: str(e.text).slice(0, 300), urgent: !!e.urgent }))); if (log.length > 300) log.splice(0, log.length - 300); write(LOG_KEY, log); }
  return Object.assign(fresh, { failed: [...failed], of: Object.keys(ENV_CATS).filter((k) => cats[k]).length });
}
/** Regelmäßig prüfen (Standard alle 10 Minuten). getPos() → { lat, lon } oder null */
export function startEnvWarn({ getPos, getRadius, getCats, onEvents, everyMs = 10 * 60000 }) {
  stopEnvWarn();
  const tick = async () => {
    if (running) return;
    const pos = getPos();
    if (!pos) return;
    running = true;
    try { const ev = await checkEnv(pos, getRadius(), getCats()); if (ev.length) onEvents(ev); } finally { running = false; }
  };
  setTimeout(tick, 4000);
  timer = setInterval(tick, everyMs);
}
export function stopEnvWarn() { clearInterval(timer); timer = null; }
