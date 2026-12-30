// Pausen-Erinnerung: zählt die reine Fahrzeit (15 min Stillstand = Pause gemacht) und schlägt danach Rastplätze an der Strecke vor.
import { overpass } from './overpass.js';
import { pointAt, sample } from './along.js';
import { ic } from './icons.js';
import { settings } from './settings.js';
import { say, spokenDist, vt } from './voice.js';
import { enRest } from './english.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const REST = 15 * 60000, LATER = 30 * 60000, NEAR = 3000, FAR = 70000, KM = Math.PI / 180;
const LEFT = (p) => (p[0] > 49.8 && p[0] < 61 && p[1] > -11 && p[1] < 1.8) || (p[0] > 34 && p[0] < 36 && p[1] > 32 && p[1] < 35);   // Linksverkehr: Großbritannien, Irland, Zypern
export const BREAKS = [[0, 'Aus'], [60, '1 h'], [90, '1½ h'], [120, '2 h'], [180, '3 h']];

/** Fahrzeit weiterzählen. o: Merker der Fahrt; Ergebnis true = Zeit für eine Pause */
export function driveTime(o, now, v, m) {
  const dt = o.t ? now - o.t : 0, moved = dt > 10000 ? Math.abs(m - o.m) / dt * 1000 > 3 : v > 1.4;   // Betrag: Nach einer neuen Strecke zählt m wieder ab null
  Object.assign(o, { t: now, m }); if (!(dt > 0) || dt > 6 * 3600000) return false;
  if (moved) { o.ms = (o.ms || 0) + dt; o.still = 0; } else { o.still = (o.still || 0) + dt; if (o.still >= REST) Object.assign(o, { ms: 0, next: 0, offer: null }); }
  const after = settings.get().breakAfter * 60000; return after > 0 && !o.off && !o.offer && (o.ms || 0) >= Math.max(after, o.next || 0);
}
/** Rastplätze voraus: auf der eigenen Fahrbahnseite, nach Entfernung */
export function restsOf(els, r, m, project) {
  const out = [];
  for (const e of Array.isArray(els) ? els : []) {
    const t = e?.tags || {}, lat = e?.lat ?? e?.center?.lat, lon = e?.lon ?? e?.center?.lon; if (!Number.isFinite(lat) || !Number.isFinite(lon) || /^(no|private)$/.test(t.access || '')) continue;
    const p = project(r, lat, lon, m + NEAR, m + FAR); if (!p || p.off > 600) continue; const big = t.highway === 'services', rest = big || t.highway === 'rest_area';
    if (rest && p.off > 25) { const a = pointAt(r, Math.max(0, p.m - 150)), b = pointAt(r, p.m + 150), k = Math.cos(lat * KM), side = (b.lon - a.lon) * k * (lat - a.lat) - (b.lat - a.lat) * (lon - a.lon) * k; if (side > 0 !== LEFT([lat, lon])) continue; }
    const kind = big ? 'Raststätte' : rest ? 'Rastplatz' : t.amenity === 'cafe' ? 'Café' : 'Imbiss', x = { lat, lon, m: p.m, name: String(t.name || t.brand || kind).slice(0, 60), kind, wc: t.toilets === 'yes' || big, big: big ? 1 : 0 };
    const same = out.find((y) => Math.abs(y.m - x.m) < 900); if (!same) out.push(x); else if (x.big > same.big || (x.name !== x.kind && same.name === same.kind)) Object.assign(same, x);
  }
  return out.sort((a, b) => a.m - b.m).slice(0, 3);
}
/** Neue Strecke bei offenem Vorschlag: Rastplätze darauf wiederfinden; wer nicht mehr daran liegt, fällt weg */
export function moveOffer(o, r, m, { project, eta }) {
  const f = o?.offer; if (!f?.list.length) return; const L = [];
  for (const x of f.list) { const p = project(r, x.lat, x.lon, m, m + FAR + NEAR); if (p && p.off <= 600) L.push(Object.assign(x, { m: p.m, t: eta(p.m) })); }
  f.list = L.sort((a, b) => a.m - b.m);
}
/** Vorschlag vorbereiten (o.offer) und ansagen */
export async function offerBreak(o, r, m, { project, eta, redraw }) {
  const f = o.offer = { busy: true, list: [] }, end = Math.min(r.cum[r.cum.length - 1], m + FAR), S = settings.get(), ask = (q, n) => { const line = sample(r, m, end, Math.max(700, (end - m) / 80)).map((p) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join(','); return overpass(`[out:json][timeout:20];nwr${q}(around:${n},${line});out center tags 200;`, { server: S.overpassUrl, patience: 4000, timeoutMs: 20000 }).then((j) => restsOf(j?.elements, r, m, project)); };
  redraw();
  try { f.list = await ask('["highway"~"^(rest_area|services)$"]', 800); if (!f.list.length && !/(^|\W)A ?\d/.test(r.steps.filter((s) => s.at <= m).at(-1)?.way || '')) f.list = await ask('["amenity"~"^(cafe|fast_food)$"]["name"]', 200); } catch ($e) { oops($e); /* dann nur die Erinnerung */ }
  if (o.offer !== f) return; f.busy = false; for (const x of f.list) x.t = eta(x.m);
  const h = Math.floor(o.ms / 3600000), min = Math.round(o.ms / 60000) % 60, x = f.list[0]; f.since = `${h ? `${h} h` : ''}${min >= 5 || !h ? ` ${min} min` : ''}`.trim();
  const near = x ? ` ${vt(x.kind, enRest(x.kind))} in ${spokenDist(x.m - m)}.` : '';
  say(vt(`Du fährst seit ${h ? `${h === 1 ? 'einer Stunde' : `${h} Stunden`}` : `${min} Minuten`}. Zeit für eine Pause.${near}`, `You have been driving for ${h ? `${h === 1 ? 'one hour' : `${h} hours`}` : `${min} minutes`}. Time for a break.${near}`), false, 'info'); redraw();
}
export function breakHtml(o, m, fmtKm, fmtT) {
  const f = o?.offer; if (!f) return ''; const L = f.list.map((x, i) => [x, i]).filter(([x]) => x.m > m + 300);
  return `<div class="nav-offer brk"><b>${ic('coffee', 'ic sm')} Zeit für eine Pause</b><span>${f.busy ? '<span class="spinner"></span> Suche Rastplätze …' : `Du fährst seit ${f.since}.${L.length ? ' Als Zwischenstopp antippen:' : ''}`}</span>
    ${L.map(([x, i]) => `<button class="brk-row" data-brk="${i}"><span><b>${esc(x.name)}</b><small>${[x.name === x.kind ? '' : x.kind, x.wc && !x.big ? 'mit WC' : ''].filter(Boolean).join(' · ')}</small></span><em>${fmtKm(x.m - m)}<small>an ${fmtT(x.t)}</small></em></button>`).join('')}
    <div><button class="btn" data-brk="later">In 30 min</button><button class="btn" data-brk="off">Heute nicht mehr</button></div></div>`;
}
/** Knopf im Vorschlag; Ergebnis: Rastplatz als neuer Zwischenstopp oder null */
export function breakClick(o, v) { const f = o.offer; if (!f) return null; o.offer = null; o.next = (o.ms || 0) + LATER; if (v === 'off') o.off = true; return f.list[+v] || null; }
