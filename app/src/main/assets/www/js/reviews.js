// Offene Bewertungen (Mangrove Reviews, CC BY 4.0) zu einem angetippten Ort. Gesendet wird die Lage des Ortes, nur bei nachträglich geänderten Bewertungen auch sein Name.
// Wird erst beim ersten Öffnen eines Ladens geladen. Google und andere geschlossene Quellen werden nicht ausgelesen.
import { httpJson } from './net.js';
import { distM } from './sources.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const API = 'https://api.mangrove.reviews/reviews', NEAR = 120;
const cache = new Map();
const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
/** Gleicher Laden? Gleicher Name oder einer steckt im anderen („Café Glück“ / „Glück“) */
const sameName = (a, b) => { const x = plain(a), y = plain(b); return !!x && !!y && (x === y || (Math.min(x.length, y.length) > 3 && (` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `)))); };
function parseSub(sub) {   // geo:52.5,13.4?q=Name&u=30
  const m = /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:\?(.*))?$/.exec(sub || ''); if (!m) return null;
  const q = new URLSearchParams(m[3] || ''); return { lat: +m[1], lon: +m[2], name: q.get('q') || '' };
}
/** Antwort des Servers → { n, stars, list } oder null; fremde, maschinell erzeugte und eigene Werbung zählen nicht.
 * edits: Kennungen geänderter Bewertungen, die sicher zu diesem Ort gehören (sie nennen selbst keinen Ort) */
export function readReviews(j, name, lat, lon, edits = null) {
  const list = [], seen = new Set();
  for (const r of Array.isArray(j?.reviews) ? j.reviews.slice(0, 500).sort((a, b) => (b?.payload?.iat || 0) - (a?.payload?.iat || 0)) : []) {
    const p = r?.payload, m = p?.metadata && typeof p.metadata === 'object' ? p.metadata : {}; if (!p || (p.action && !(p.action === 'edit' && edits?.has(r.signature))) || m.is_generated === true || m.is_affiliated === true) continue;
    if (!p.action) { const at = parseSub(p.sub); if (!at || !sameName(at.name, name) || !(distM(at.lat, at.lon, lat, lon) <= NEAR)) continue; }
    const rating = Number.isFinite(p.rating) && p.rating >= 0 && p.rating <= 100 ? p.rating : null, text = typeof p.opinion === 'string' ? p.opinion.trim().slice(0, 1000) : ''; if (rating == null && !text) continue;
    if (r.kid && rating != null) { if (seen.has(r.kid)) continue; seen.add(r.kid); }   // je Person zählt die neueste
    list.push({ rating, text, by: typeof m.nickname === 'string' ? m.nickname.trim().slice(0, 60) : '', t: Number.isFinite(p.iat) && p.iat > 1e9 && p.iat < 1e11 ? p.iat * 1000 : 0, lic: typeof m.license === 'string' ? m.license.slice(0, 40) : 'CC-BY-4.0' });
  }
  const rated = list.filter((x) => x.rating != null); if (!list.length) return null;
  return { n: list.length, stars: rated.length ? rated.reduce((s, x) => s + x.rating, 0) / rated.length / 20 : null, list };
}
export async function loadReviews(name, lat, lon) {
  const key = `${plain(name)}|${lat.toFixed(4)},${lon.toFixed(4)}`; if (cache.has(key)) return cache.get(key);
  // Der Server vergleicht Namen nur buchstabengetreu: also alles im Umkreis holen und selbst vergleichen
  const ask = (q) => httpJson(`${API}?${new URLSearchParams({ sub: `geo:${lat.toFixed(5)},${lon.toFixed(5)}?${q}u=${NEAR}` })}`, { timeoutMs: 9000 }), edited = (j) => (Array.isArray(j?.reviews) ? j.reviews : []).filter((r) => r?.payload?.action === 'edit');
  const j = await ask(''); let mine = null;
  if (edited(j).length) mine = new Set(edited(await ask(`q=${encodeURIComponent(name)}&`).catch(($e) => (oops($e), null))).map((r) => r.signature));
  const out = readReviews(j, name, lat, lon, mine); if (cache.size > 150) cache.clear(); cache.set(key, out); return out;
}
const STAR = 'M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z';
/** Sterne mit Bruchteilen; für Vorlesehilfen als Text */
export const starBar = (v) => `<span class="stars" role="img" aria-label="${v.toFixed(1).replace('.', ',')} von 5 Sternen">${[0, 1, 2, 3, 4].map((i) => { const f = Math.round(Math.min(1, Math.max(0, v - i)) * 100); return `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="s0" d="${STAR}"/><path class="s1" d="${STAR}" style="clip-path:inset(0 ${100 - f}% 0 0)"/></svg>`; }).join('')}</span>`;
export function reviewsHtml(r) {
  const day = (t) => (t ? new Date(t).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) : ''), lics = [...new Set(r.list.map((x) => x.lic))].filter((x) => x !== 'CC-BY-4.0');
  const texts = r.list.filter((x) => x.text).slice(0, 5);
  return `<div class="section">Bewertungen</div>${r.stars == null ? '' : `<div class="rv-sum">${starBar(r.stars)}<b>${r.stars.toFixed(1).replace('.', ',')}</b><span class="muted">${r.n === 1 ? '1 Bewertung' : r.n + ' Bewertungen'}</span></div>`}`
    + texts.map((x) => `<div class="rv"><div class="rv-h">${x.rating == null ? '' : starBar(x.rating / 20)}<span>${esc([x.by || 'Anonym', day(x.t)].filter(Boolean).join(' · '))}</span></div><p>${esc(x.text)}</p></div>`).join('')
    + `<div class="src">Offene Bewertungen: <a href="#" data-ext="https://mangrove.reviews/">Mangrove Reviews</a>, CC BY 4.0${lics.length ? `, einzelne: ${esc(lics.join(', '))}` : ''}</div>`;
}
