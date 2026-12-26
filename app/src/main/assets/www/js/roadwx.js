// Wetter auf der Strecke: Vorhersage von Open-Meteo für bis zu neun Punkte, jeweils zu der Stunde, in der man dort ist.
// Der Dienst bekommt nur diese gerundeten Punkte (etwa 1 km genau), nicht die Strecke.
import { httpJson } from './net.js';
import { OM_CODE } from './connectors.js';
import { ic } from './icons.js';
import { pointAt } from './along.js';
import { oops } from './errlog.js';

const FRESH = 30 * 60000, HOUR = 3600000;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TF = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' }), t2 = (t) => TF.format(t), num = (v) => (Number.isFinite(v) ? v : null);
/** Was ist zu dieser Zeit wichtig? [Stufe 0–3, Text] – 3 = gefährlich */
export function wxNote(x) {
  const c = x.code, wet = x.rain >= 0.2 || (c >= 51 && c <= 67) || (c >= 80 && c <= 82), snow = x.snow >= 0.1 || (c >= 71 && c <= 77) || c === 85 || c === 86;
  if (x.gust >= 90) return [3, `Schwerer Sturm, Böen bis ${Math.round(x.gust)} km/h`];
  if ([56, 57, 66, 67].includes(c) || (wet && !snow && x.temp != null && x.temp <= 0.5)) return [3, 'Glatteis möglich'];
  if (c >= 95) return [3, c > 95 ? 'Gewitter mit Hagel' : 'Gewitter'];
  if (snow) return [x.snow >= 1 || c === 75 || c === 86 ? 3 : 2, x.snow >= 1 || c === 75 || c === 86 ? 'Starker Schneefall' : 'Schnee'];
  if (x.gust >= 65) return [2, `Sturmböen bis ${Math.round(x.gust)} km/h`];
  if (x.rain >= 4 || c === 65 || c === 82) return [2, 'Starkregen'];
  if (c === 45 || c === 48) return [2, 'Nebel'];
  if (wet) return [1, x.rain >= 1 || c === 63 || c === 81 ? 'Regen' : 'Leichter Regen'];
  if (x.temp != null && x.temp <= 0) return [1, 'Frost'];
  return [0, ''];
}
/** Punkte der Strecke: Anfang, Ende und dazwischen etwa alle 25 min */
export function wxSpots(r, m, eta) { const total = r.cum[r.cum.length - 1], n = Math.min(8, Math.max(1, Math.round((eta(total) - eta(m)) / (25 * 60000)))); return Array.from({ length: n + 1 }, (_, i) => { const at = m + (total - m) * i / n, p = pointAt(r, at); return { m: at, lat: p.lat, lon: p.lon, t: eta(at) }; }); }
export function readWx(d, spots) {
  return (Array.isArray(d) ? d : [d]).slice(0, spots.length).map((x, i) => {
    const h = x?.hourly, T = Array.isArray(h?.time) ? h.time : [], s = spots[i]; if (!T.length) return null;
    let k = 0; for (let j = 1; j < T.length; j++) if (Math.abs(T[j] * 1000 - s.t) < Math.abs(T[k] * 1000 - s.t)) k = j;
    if (Math.abs(T[k] * 1000 - s.t) > 2 * HOUR) return null;
    // Niederschlag gilt für die Stunde davor: die volle Stunde nach der Ankunft zählt
    const n = Math.min(T.length - 1, T[k] * 1000 < s.t ? k + 1 : k), v = (key, j = k) => num(h[key]?.[j]);
    const o = { ...s, temp: v('temperature_2m'), rain: v('precipitation', n) || 0, snow: v('snowfall', n) || 0, code: v('weather_code') ?? 0, gust: Math.max(v('wind_gusts_10m') || 0, v('wind_gusts_10m', n) || 0) }, q = wxNote(o); return { ...o, lvl: q[0], txt: q[1] };
  }).filter(Boolean);
}
/** Laden, höchstens alle 30 min; r.wx: { t, busy, list, bad } */
export async function loadWx(r, m, eta, done) {
  const w = r.wx; if (w && (w.busy || Date.now() - w.t < (w.bad ? 5 * 60000 : FRESH))) return;
  const n = r.wx = { t: Date.now(), busy: true, list: w?.list || [], bad: false }, spots = wxSpots(r, m, eta), f = (k) => spots.map((s) => s[k].toFixed(2)).join(','), hours = Math.min(96, Math.ceil((spots[spots.length - 1].t - Date.now()) / HOUR) + 2);
  try { n.list = readWx(await httpJson(`https://api.open-meteo.com/v1/forecast?latitude=${f('lat')}&longitude=${f('lon')}&hourly=temperature_2m,precipitation,snowfall,weather_code,wind_gusts_10m&forecast_hours=${hours}&timeformat=unixtime&timezone=UTC`, { timeoutMs: 15000 }), spots); if (!n.list.length) n.bad = true; } catch ($e) { oops($e); n.bad = true; }
  n.busy = false; done();
}
/** Zusammenfassung in Worten: [{ lvl, txt, from, m }] – gleiche Hinweise in Folge nur einmal */
export function wxEvents(list) { const out = []; let last = ''; for (const x of list) { const kind = x.txt.replace(/ bis .*/, ''); if (x.lvl && kind !== last) out.push(x); last = x.lvl ? kind : ''; } return out; }
const glyph = (x) => (x.lvl === 3 && /Sturm/.test(x.txt) ? 'wind' : /Glatteis|Schnee|Frost/.test(x.txt) && x.lvl ? 'snowflake' : (OM_CODE[x.code] || ['', 'cloud'])[1]);
const deg = (v) => (v == null ? '' : `${Math.round(v) || 0}°`);
export function wxHtml(r, m = 0) {
  const w = r.wx; if (!w) return ''; if (!w.list.length) return w.busy ? '<div class="muted"><span class="spinner"></span>Lade Wetter auf der Strecke …</div>' : w.bad ? '<div class="muted small">Wetter auf der Strecke gerade nicht abrufbar</div>' : '';
  const L = w.list.filter((x) => x.m >= m - 5000), E = wxEvents(L), T = L.map((x) => x.temp).filter((v) => v != null), lo = Math.min(...T), hi = Math.max(...T), top = E.reduce((a, x) => (x.lvl > (a?.lvl || 0) ? x : a), null); if (!L.length) return '';
  const span = T.length ? (Math.round(lo) === Math.round(hi) ? `${Math.round(lo) || 0} °C` : `${Math.round(lo) || 0} bis ${Math.round(hi) || 0} °C`) : '', wet = L.some((x) => /Regen|Schnee|Glatteis|Gewitter/i.test(x.txt));
  const head = top ? `${esc(top.txt)}${top.m > m + 3000 ? ` ab ${t2(top.t)}` : top.lvl ? ' auf der Strecke' : ''}` : 'Trocken auf der ganzen Strecke';
  return `<details class="stops wx${top?.lvl > 1 ? ' hot' : ''}"><summary>${ic(top ? glyph(top) : 'cloud-sun', `ic sm${top?.lvl > 1 ? ' late' : ''}`)} <span><b>${head}</b>${span ? ` · ${span}` : ''}${top && !wet && top.lvl < 2 ? ' · trocken' : ''}</span></summary>
    <div class="wx-row">${L.map((x) => `<div${x.lvl > 1 ? ' class="hot"' : ''}><small>${t2(x.t)}</small>${ic(glyph(x), 'ic')}<b>${deg(x.temp)}</b><small>${x.rain >= 0.1 ? `${x.rain.toFixed(1).replace('.', ',')} mm` : x.gust >= 50 ? `${Math.round(x.gust)} km/h` : ''}</small></div>`).join('')}</div>
    ${E.length > 1 ? `<div class="muted small">${E.map((x) => `${t2(x.t)} ${esc(x.txt)}`).join(' · ')}</div>` : ''}<div class="src">Vorhersage zur Ankunft an der jeweiligen Stelle: Open-Meteo.com (CC BY 4.0). Keine amtliche Unwetterwarnung.</div></details>`;
}
/** Unterwegs: nächstes ernstes Wetter voraus (Stufe 2 und 3) oder null */
export const wxAhead = (r, m) => (r.wx?.list || []).find((x) => x.lvl > 1 && x.m > m && x.m - m < 40000) || null;
