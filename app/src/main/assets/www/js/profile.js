// Höhenprofil für Fahrrad und zu Fuß: Höhen entlang der Strecke (Valhalla, FOSSGIS e. V.; Geländemodell ohne Brücken und Tunnel),
// daraus Höhenmeter und Steigungen. Mit dem Finger über das Profil fahren zeigt die Stelle auf der Karte.
import { httpJson } from './net.js';
import { encodePts } from './navstore.js';
import { ic } from './icons.js';
import { oops } from './errlog.js';

const MAX = 900, NOISE = 4, SPAN = 200;   // Höhenunterschiede unter 4 m sind Messrauschen; Steigung über je 200 m
const km = (m) => (m >= 9950 ? `${Math.round(m / 1000)} km` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
function at(r, m) { const { cum, pts } = r; let a = 0, b = cum.length - 1; while (a < b) { const c = (a + b) >> 1; if (cum[c] < m) a = c + 1; else b = c; } if (!a) return pts[0]; const f = cum[a] > cum[a - 1] ? Math.min(1, Math.max(0, (m - cum[a - 1]) / (cum[a] - cum[a - 1]))) : 0; return [pts[a - 1][0] + (pts[a][0] - pts[a - 1][0]) * f, pts[a - 1][1] + (pts[a][1] - pts[a - 1][1]) * f]; }
/** Aus Höhen alle step Meter: { step, h, up, down, min, max, steep: { g (%), at (m) } } */
export function profileOf(raw, step) {
  let last = null; const h0 = raw.map((v) => (Number.isFinite(v) && v > -500 && v < 9000 ? (last = v) : last)), first = h0.find((v) => v != null); if (first == null || raw.length < 2) return null;
  const f = h0.map((v) => v ?? first), w = Math.max(0, Math.round(75 / step)), h = f.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - w); k <= Math.min(f.length - 1, i + w); k++) { s += f[k]; n++; } return s / n; });
  let up = 0, down = 0, ref = h[0]; for (const v of h) { if (v - ref > NOISE) { up += v - ref; ref = v; } else if (ref - v > NOISE) { down += ref - v; ref = v; } }
  const rest = h[h.length - 1] - ref; if (rest > 0) up += rest; else down -= rest;   // letztes Stück unter der Schwelle
  if (up < NOISE && down < NOISE) up = down = 0;
  const k = Math.max(1, Math.round(SPAN / step)), steep = { g: 0, at: 0 }; for (let i = k; i < h.length; i++) { const g = (h[i] - h[i - k]) / (k * step) * 100; if (Math.abs(g) > Math.abs(steep.g)) Object.assign(steep, { g, at: (i - k) * step }); }
  return { step, h, up, down, min: Math.min(...h), max: Math.max(...h), steep };
}
/** Laden (einmal je Strecke); r.prof: { busy } | { bad } | Profil */
export async function loadProfile(r, { slot, done }) {
  if (r.prof && !(r.prof.bad && Date.now() - r.prof.bad > 60000)) return;
  const total = r.cum[r.cum.length - 1], n = Math.min(MAX, Math.max(2, Math.ceil(total / 30))), step = total / n; r.prof = { busy: 1 }; let p = null;
  try {
    await slot();
    const d = await httpJson('https://valhalla1.openstreetmap.de/height', { method: 'POST', body: JSON.stringify({ range: false, encoded_polyline: encodePts(Array.from({ length: n + 1 }, (_, i) => at(r, i * step))) }), headers: { 'Content-Type': 'application/json' }, timeoutMs: 15000 });
    p = Array.isArray(d?.height) && d.height.length === n + 1 ? profileOf(d.height, step) : null;
  } catch ($e) { oops($e); /* unten */ }
  r.prof = p || { bad: Date.now() }; done();
}

let cur = null, dot = null;
const near = (p, m) => Math.min(p.h.length - 1, Math.max(0, Math.round(m / p.step)));
/** Kurz: „↑ 120 m ↓ 95 m“ */
export const climbTxt = (p) => (p?.h ? `${ic('arrow-up', 'ic sm')} ${Math.round(p.up)} m ${ic('arrow-down', 'ic sm')} ${Math.round(p.down)} m` : '');
/** Zeichnung mit Beschriftung; m = eigene Stelle (Meter) unterwegs */
export function profileHtml(r, m = null, mode = '') {
  const p = r.prof; if (!p) return ''; if (p.busy) return '<div class="muted"><span class="spinner"></span>Lade Höhenprofil …</div>'; if (!p.h) return '';
  cur = r; const total = r.cum[r.cum.length - 1], span = Math.max(40, p.max - p.min), lo = p.min - (span - (p.max - p.min)) / 2, W = 300, H = 90, n = p.h.length - 1, y = (v) => (H - 16 - (v - lo) / span * (H - 32)).toFixed(1);   // oben und unten Platz für die Beschriftung
  const every = Math.max(1, Math.ceil(n / 300)), L = []; for (let i = 0; i <= n; i += every) L.push(`${(i / n * W).toFixed(1)} ${y(p.h[i])}`); if (n % every) L.push(`${W} ${y(p.h[n])}`);
  const g = Math.round(Math.abs(p.steep.g)), rest = m == null ? null : profileOf(p.h.slice(near(p, m)), p.step);
  // Die Fahrzeit rechnet flach: zu Fuß kommen je 100 Höhenmeter etwa 10 min dazu (Faustregel von Naismith), mit dem Rad etwa 7
  const more = m == null ? Math.round(p.up / 100 * (mode === 'foot' ? 10 : 7) / 5) * 5 : 0;
  const sum = m == null ? `<b>${Math.round(p.up)} m</b> bergauf, <b>${Math.round(p.down)} m</b> bergab` : `noch <b>${Math.round(rest?.up || 0)} m</b> bergauf, <b>${Math.round(rest?.down || 0)} m</b> bergab`;
  return `<div class="prof"><div class="prof-t">${ic('mountain', 'ic sm')}<span>${sum}${g >= 3 && m == null ? `<small>steilstes Stück: ${g} % ${p.steep.g > 0 ? 'bergauf' : 'bergab'} nach ${km(p.steep.at)}</small>` : ''}${more >= 5 ? `<small>${mode === 'foot' ? 'Gehzeit' : 'Fahrzeit'} oben ohne Steigungen: rechne mit etwa ${more} min mehr${mode === 'bike' ? ' (ohne Motor)' : ''}</small>` : ''}</span></div>
    <div class="prof-c" data-prof role="img" aria-label="Höhenprofil: von ${Math.round(p.h[0])} m auf ${Math.round(p.h[n])} m, tiefster Punkt ${Math.round(p.min)} m, höchster ${Math.round(p.max)} m">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="a" d="M0 ${H}L${L.join('L')}L${W} ${H}z"/><path class="l" d="M${L.join('L')}"/></svg>
      <span class="hi">${Math.round(p.max)} m</span><span class="lo">${Math.round(p.min)} m</span>${m == null ? '' : `<i class="me" style="left:${(m / total * 100).toFixed(1)}%"></i>`}<i class="x" hidden></i><em hidden></em></div>
    <div class="prof-x"><span>Start</span><span>${km(total)}</span></div></div>`;
}
/** Ablesen mit dem Finger (oder der Maus) */
export function watchProfile(map) {
  const off = () => { dot?.remove(); dot = null; document.querySelectorAll('.prof-c .x, .prof-c em').forEach((e) => { e.hidden = true; }); };
  const move = (e) => {
    const c = e.target.closest?.('[data-prof]'); if (!c || !cur?.prof?.h) { if (dot) off(); return; }
    const b = c.getBoundingClientRect(), f = Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), p = cur.prof, total = cur.cum[cur.cum.length - 1], m = f * total, i = near(p, m), k = Math.max(1, Math.round(100 / p.step)), a = Math.max(0, i - k), z = Math.min(p.h.length - 1, i + k), g = Math.round((p.h[z] - p.h[a]) / ((z - a) * p.step) * 100);
    const x = c.querySelector('.x'), t = c.querySelector('em'); x.hidden = t.hidden = false; x.style.left = `${f * 100}%`; t.textContent = `${km(m)} · ${Math.round(p.h[i])} m${g ? ` · ${Math.abs(g)} % ${g > 0 ? 'bergauf' : 'bergab'}` : ' · flach'}`; t.style.left = `${Math.min(76, Math.max(24, f * 100))}%`;
    const q = at(cur, m); if (dot) dot.setLatLng(q); else dot = L.circleMarker(q, { radius: 8, weight: 3, color: '#fff', fillColor: '#f43f5e', fillOpacity: 1, interactive: false }).addTo(map);
  };
  document.addEventListener('pointerdown', move, { passive: true }); document.addEventListener('pointermove', move, { passive: true });
  for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, () => { if (dot) off(); }, { passive: true });
}
