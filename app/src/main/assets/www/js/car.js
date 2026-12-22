// Mit dem Auto: Strecke berechnen (bis zu drei Varianten), Abbiegehinweise und Zielführung mit eigenem Standort.
// Strecken: OSRM-Server des FOSSGIS e. V. (routing.openstreetmap.de); fällt er aus, rechnet Transitous – dort ohne
// fertige Abbiegehinweise, sie werden dann aus dem Streckenverlauf bestimmt. Beide kennen keine aktuelle Verkehrslage.
import { httpJson } from './net.js';
import { decodePolyline } from './sources.js';
import { ic } from './icons.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = (v, n = 120) => (typeof v === 'string' ? v.slice(0, n) : '');
const T_FMT = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const fmtT = (t) => T_FMT.format(new Date(t));
const fmtDur = (ms) => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
export const fmtKm = (m) => (m < 20 ? 'jetzt' : m < 300 ? `${Math.round(m / 10) * 10} m` : m < 950 ? `${Math.round(m / 50) * 50} m` : m < 9950 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m / 1000)} km`);
const RAD = Math.PI / 180;
const distM = (a, b) => { const x = (b[1] - a[1]) * RAD * Math.cos((a[0] + b[0]) * RAD / 2), y = (b[0] - a[0]) * RAD; return 6371000 * Math.hypot(x, y); };
const bearing = (a, b) => (Math.atan2((b[1] - a[1]) * Math.cos((a[0] + b[0]) * RAD / 2), b[0] - a[0]) / RAD + 360) % 360;
const turnOf = (a, b) => (((b - a) % 360) + 540) % 360 - 180;   // −180 … 180, rechts positiv

// --------------------------------------------------------------- Strecken holen und vereinheitlichen
// Ergebnis: { pts, cum (Meter ab Start je Punkt), dist, dur (s), via, src, steps: [{ at (m), dur (s), icon, text, way, dest }] }
// steps[k].dur = Fahrzeit von diesem Manöver bis zum nächsten; das erste ist die Abfahrt, das letzte das Ziel.
const MOD_ICON = { left: 'corner-up-left', 'sharp left': 'corner-up-left', 'slight left': 'arrow-up-left', right: 'corner-up-right', 'sharp right': 'corner-up-right', 'slight right': 'arrow-up-right', straight: 'arrow-up', uturn: 'undo-2' };
const MOD_TURN = { left: 'Links abbiegen', right: 'Rechts abbiegen', 'sharp left': 'Scharf links abbiegen', 'sharp right': 'Scharf rechts abbiegen', 'slight left': 'Halb links abbiegen', 'slight right': 'Halb rechts abbiegen', straight: 'Geradeaus weiter', uturn: 'Wenden' };
const side = (m) => (/left/.test(m) ? 'links' : /right/.test(m) ? 'rechts' : '');

function wayOf(s) {
  const ref = str(s.ref).split(/[;,]/)[0].trim(), name = str(s.name).trim();
  if (!name || name === ref) return ref;
  if (/^[AB] ?\d/.test(ref)) return /^A/.test(ref) ? ref : `${name} (${ref})`;
  return name;
}
// „A 100, A 115: Magdeburg, Potsdam“ → „Magdeburg, Potsdam“
const destOf = (s) => { const d = str(s.destinations, 200); const t = (d.includes(':') ? d.slice(d.indexOf(':') + 1) : d).split(',').map((x) => x.trim()).filter(Boolean); return t.slice(0, 2).join(', '); };

/** Manöver → Text und Symbol; null = braucht keinen Hinweis (Straße läuft einfach weiter) */
export function maneuverDe(type, mod, s = {}) {
  const icon = MOD_ICON[mod] || 'arrow-up', sd = side(mod), exits = str(s.exits, 20).replace(/;/g, ', ');
  switch (type) {
    case 'depart': return { icon: 'navigation', text: 'Losfahren' };
    case 'arrive': return { icon: 'flag', text: sd ? `Ziel ${sd === 'links' ? 'links' : 'rechts'} erreicht` : 'Ziel erreicht' };
    case 'new name': case 'notification': case 'use lane': return null;
    case 'continue': return mod === 'straight' || !mod ? null : { icon, text: mod === 'uturn' ? 'Wenden' : /slight/.test(mod) ? `Leicht ${sd} halten` : MOD_TURN[mod] || 'Weiter' };
    case 'turn': return mod === 'straight' ? null : { icon, text: MOD_TURN[mod] || 'Abbiegen' };
    case 'end of road': return { icon, text: sd ? `Am Straßenende ${sd} abbiegen` : 'Am Straßenende weiter' };
    case 'fork': return { icon: sd === 'links' ? 'arrow-up-left' : sd === 'rechts' ? 'arrow-up-right' : 'arrow-up', text: sd ? `An der Gabelung ${sd} halten` : 'An der Gabelung geradeaus' };
    case 'merge': return { icon: 'merge', text: sd ? `Nach ${sd} einfädeln` : 'Einfädeln' };
    case 'on ramp': case 'ramp': return { icon, text: sd ? `${sd === 'links' ? 'Links' : 'Rechts'} auf die Auffahrt` : 'Auf die Auffahrt' };
    case 'off ramp': return { icon: sd === 'links' ? 'arrow-up-left' : 'arrow-up-right', text: `Ausfahrt${exits ? ' ' + exits : ''} nehmen${sd === 'links' ? ' (links)' : ''}` };
    case 'roundabout': case 'rotary': return { icon: 'rotate-ccw', text: s.exit ? `Im Kreisverkehr die ${s.exit}. Ausfahrt nehmen` : 'In den Kreisverkehr fahren' };
    case 'roundabout turn': return { icon, text: sd ? `Am Kreisverkehr ${sd} abbiegen` : 'Am Kreisverkehr geradeaus' };
    case 'exit roundabout': case 'exit rotary': return null;
    default: return { icon, text: MOD_TURN[mod] || 'Weiter' };
  }
}

const cumOf = (pts) => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + distM(pts[i - 1], pts[i])); return c; };
const okPt = (p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

// Hinweise ohne eigenes Manöver in den vorigen Schritt schieben, damit Zeiten und Wege vollständig bleiben
function pushStep(steps, st) {
  const last = steps[steps.length - 1];
  if (st.icon || !last) { steps.push(st); return; }
  last.dur += st.dur;
  if (!last.way) last.way = st.way;
}

function fromOsrm(r) {
  const leg = Array.isArray(r?.legs) ? r.legs[0] : null;
  if (!leg || !Array.isArray(leg.steps) || !(r.distance >= 0) || !(r.duration >= 0)) return null;
  const pts = [], steps = [];
  let at = 0, ring = null;
  for (const s of leg.steps.slice(0, 5000)) {
    const m = s?.maneuver || {}, g = decodePolyline(str(s?.geometry, 2e6), 5).filter(okPt);
    if (pts.length) { for (const q of g) { const l = pts[pts.length - 1]; if (q[0] !== l[0] || q[1] !== l[1]) { at += distM(l, q); pts.push(q); } } } else { pts.push(...g); at = cumOf(pts).pop() || 0; }
    const start = at - (g.length > 1 ? cumOf(g).pop() : 0);
    const type = s.mode === 'ferry' && m.type !== 'arrive' ? 'ferry' : str(m.type, 30);
    const exit = Number.isInteger(m.exit) && m.exit > 0 && m.exit < 20 ? m.exit : 0;
    const t = type === 'ferry' ? { icon: 'ship', text: 'Auf die Fähre' } : maneuverDe(type, str(m.modifier, 20), { exits: s.exits, exit });
    const way = wayOf(s), dest = destOf(s), dur = Number(s.duration) || 0;
    // Kreisverkehr: Straße und Richtung stehen erst beim Hinausfahren
    if (/^exit r/.test(type) && ring) { ring.way = way || ring.way; ring.dest = dest || ring.dest; ring.dur += dur; ring = null; continue; }
    const st = { at: Math.max(0, start), dur, icon: t?.icon || '', text: t?.text || '', way, dest };
    pushStep(steps, st);
    ring = type === 'roundabout' || type === 'rotary' ? st : null;
    if (ring) ring.way = '';
  }
  return finish(pts, steps, r.distance, r.duration, str(leg.summary), 'osrm');
}

// Transitous (MOTIS) liefert nur Wegstücke mit Straßennamen: Abbiegen am Knick zwischen den Stücken erkennen
function fromMotis(it) {
  const leg = Array.isArray(it?.legs) ? it.legs.find((l) => l?.mode === 'CAR') : null;
  if (!leg || !Array.isArray(leg.steps)) return null;
  const pts = [], parts = [];
  for (const s of leg.steps.slice(0, 20000)) {
    const pl = s?.polyline, g = pl && typeof pl.points === 'string' && pl.points.length < 2e6 ? decodePolyline(pl.points, [5, 6, 7].includes(pl.precision) ? pl.precision : 7).filter(okPt) : [];
    const from = pts.length ? pts.length - 1 : 0;
    for (const q of g) { const l = pts[pts.length - 1]; if (!l) pts.push(q); else if (q[0] !== l[0] || q[1] !== l[1]) pts.push(q); }
    parts.push({ i: from, way: str(s?.streetName).trim() });
  }
  if (pts.length < 2) return null;
  const cum = cumOf(pts), total = cum[cum.length - 1] || 1, dur = Number(leg.duration ?? it.duration) || 0;
  // Richtung etwa 25 m vor/nach einem Punkt
  const dirAt = (i, sign) => { let k = i; while (k + sign >= 0 && k + sign < pts.length && Math.abs(cum[k] - cum[i]) < 25) k += sign; return k === i ? null : sign > 0 ? bearing(pts[i], pts[k]) : bearing(pts[k], pts[i]); };
  const steps = [{ at: 0, dur: 0, icon: 'navigation', text: 'Losfahren', way: parts.find((p) => p.way)?.way || '', dest: '' }];
  const isA = (w) => /^(A ?\d|AVUS)/.test(w);   // Autobahn
  let way = steps[0].way, gap = null;            // gap: Beginn der namenlosen Rampe seit der letzten Straße
  for (const p of parts) {
    if (!p.i) continue;
    // Auf die Autobahn/herunter: Hinweis schon am Anfang der Rampe
    if (p.way && p.way !== way && isA(p.way) !== isA(way)) {
      const from = gap ?? p.i, on = isA(p.way), x = dirAt(from, -1), y = dirAt(from, 1), left = x != null && y != null && turnOf(x, y) < -5;
      while (steps.length > 1 && steps[steps.length - 1].at > cum[from] - 20) steps.pop();
      steps.push({ at: cum[from], dur: 0, icon: left ? 'arrow-up-left' : 'arrow-up-right', text: on ? 'Auf die Autobahn' : 'Autobahn verlassen', way: p.way, dest: '' });
      way = p.way; gap = null; continue;
    }
    gap = p.way ? null : gap ?? p.i;
    const a = dirAt(p.i, -1), b = dirAt(p.i, 1), t = a == null || b == null ? 0 : turnOf(a, b), abs = Math.abs(t);
    const renamed = p.way && p.way !== way, last = steps[steps.length - 1];
    if (p.way) way = p.way;
    if (cum[p.i] - last.at < 20 && last.at > 0) { if (renamed) last.way = p.way; continue; }   // Kreuzung aus mehreren Wegstücken
    const mod = abs > 160 ? 'uturn' : `${abs > 115 ? 'sharp ' : abs < 45 ? 'slight ' : ''}${t < 0 ? 'left' : 'right'}`;
    if (abs > 50 || (renamed && abs > 28)) steps.push({ at: cum[p.i], dur: 0, icon: MOD_ICON[mod], text: MOD_TURN[mod], way: p.way || '', dest: '' });
  }
  steps.push({ at: total, dur: 0, icon: 'flag', text: 'Ziel erreicht', way: '', dest: '' });
  steps.forEach((s, i) => { s.dur = i < steps.length - 1 ? dur * (steps[i + 1].at - s.at) / total : 0; });
  // längste Straßen als Kurzbeschreibung
  const len = new Map(); parts.forEach((p, i) => { if (p.way) len.set(p.way, (len.get(p.way) || 0) + cum[parts[i + 1]?.i ?? pts.length - 1] - cum[p.i]); });
  const via = [...len].sort((x, y) => y[1] - x[1]).slice(0, 2).map((x) => x[0]).join(', ');
  return finish(pts, steps, Number(leg.distance) || total, dur, via, 'motis');
}
function finish(pts, steps, dist, dur, via, src) {
  if (pts.length < 2 || steps.length < 2) return null;
  return { pts, cum: cumOf(pts), dist, dur, via, src, steps };
}

let osrmPause = 0;   // Server nicht erreichbar: ein paar Minuten gleich den Ersatz nehmen
let osrmNext = 0;    // Nutzungsregel des FOSSGIS: höchstens eine Anfrage pro Sekunde
async function osrmSlot() {
  const now = Date.now(), at = Math.max(now, osrmNext); osrmNext = at + 1100;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}
/** Strecken von a nach b ({ lat, lon }); heading: aktuelle Fahrtrichtung (Neuberechnung unterwegs) */
export async function fetchCarRoutes(a, b, { heading = null, alternatives = true, signal = null } = {}) {
  const f = (v) => (+v).toFixed(6);
  const osrm = async (dir) => { await osrmSlot(); return httpJson(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${f(a.lon)},${f(a.lat)};${f(b.lon)},${f(b.lat)}?overview=false&geometries=polyline&steps=true&alternatives=${alternatives ? 2 : 'false'}${dir == null ? '' : `&bearings=${Math.round(dir) % 360},60;`}`, { timeoutMs: 15000, signal }); };
  let list = [], none = false, err = null;
  if (Date.now() >= osrmPause) try {
    let d = null;
    // Mit Fahrtrichtung zuerst (nicht wenden müssen); passt keine Straße dazu (HTTP 400), ohne
    if (heading != null) { try { d = await osrm(heading); } catch (e) { if (e?.status !== 400) throw e; } }
    if (d?.code !== 'Ok') d = await osrm(null);
    list = (Array.isArray(d?.routes) ? d.routes : []).slice(0, 3).map(fromOsrm).filter(Boolean);
    none = !list.length;
  } catch (e) {
    if (e?.aborted) throw e;
    err = e;
    if (e?.status !== 400 && !/Internetverbindung/.test(e?.message || '')) osrmPause = Date.now() + 3 * 60000;
  }
  if (list.length) return list;
  try {
    const q = new URLSearchParams({ fromPlace: `${f(a.lat)},${f(a.lon)}`, toPlace: `${f(b.lat)},${f(b.lon)}`, directModes: 'CAR', transitModes: '', maxDirectTime: '43200', numItineraries: '1' });
    const d = await httpJson(`https://api.transitous.org/api/v1/plan?${q}`, { timeoutMs: 30000, signal });
    list = (Array.isArray(d?.direct) ? d.direct : []).slice(0, 3).map(fromMotis).filter(Boolean);
    if (list.length) return list;
    none = true;
  } catch (e) { if (e?.aborted) throw e; err = err || e; }
  throw new Error(none ? 'Keine Autostrecke gefunden' : `Autostrecke nicht möglich: ${err?.message || 'Dienst nicht erreichbar'}`);
}

/** Position auf der Strecke: { m (Meter ab Start), off (Abstand in m) }. from/to begrenzen die Suche (Meter). */
export function project(r, lat, lon, from = -Infinity, to = Infinity) {
  const { pts, cum } = r, k = Math.cos(lat * RAD);
  let best = null;
  for (let i = 0; i < pts.length - 1; i++) {
    if (cum[i + 1] < from) continue;
    if (cum[i] > to) break;
    const a = pts[i], b = pts[i + 1], dx = (b[1] - a[1]) * k, dy = b[0] - a[0], len = dx * dx + dy * dy;
    const t = len ? Math.min(1, Math.max(0, ((lon - a[1]) * k * dx + (lat - a[0]) * dy) / len)) : 0;
    const off = Math.hypot((lon - a[1]) * k - t * dx, lat - a[0] - t * dy) * 111320;
    if (!best || off < best.off) best = { m: cum[i] + (cum[i + 1] - cum[i]) * t, off, dir: bearing(a, b) };
  }
  return best;
}
/** Restzeit in s ab m Metern */
export function remaining(r, m) {
  let s = 0;
  r.steps.forEach((x, i) => {
    const end = r.steps[i + 1]?.at ?? r.cum[r.cum.length - 1];
    if (end <= m) return;
    s += x.at >= m || end <= x.at ? x.dur : x.dur * (end - m) / (end - x.at);
  });
  return s;
}

// --------------------------------------------------------------- Anzeige und Zielführung
/**
 * ctx: { map, toast, showList(), closePanelId, symbol(), myFix(), startLocate(), heading(), symbolsHidden(), setSymbolsHidden(b), camWarn(), setCamWarn(b), keepScreenOn(b), render(), isOpen(), beforeStart() }
 */
export function createCar(ctx) {
  const { map, toast } = ctx;
  const layer = L.layerGroup().addTo(map);
  const st = { routes: null, sel: 0, from: null, to: null, loading: false, err: '', seq: 0 };
  let nav = null;
  const wayText = (s) => [s.way, s.dest && `Richtung ${s.dest}`].filter(Boolean).join(' · ');

  function draw(fit) {
    layer.clearLayers();
    const list = nav ? [nav.route] : st.routes || [], sel = nav ? 0 : st.sel;
    if (!list.length) return;
    const neon = document.documentElement.dataset.style === 'neon', main = neon ? '#2FE6F2' : '#2563eb';
    list.forEach((r, i) => {
      if (i === sel) return;
      L.polyline(r.pts, { color: '#000', weight: 8, opacity: 0.3, interactive: false }).addTo(layer);
      L.polyline(r.pts, { color: neon ? '#8a8f98' : '#94a3b8', weight: 5, opacity: 0.9 }).on('click', (e) => { L.DomEvent.stop(e); select(i); }).addTo(layer);
    });
    const r = list[sel], end = r.pts[r.pts.length - 1];
    L.polyline(r.pts, { color: '#000', weight: 10, opacity: 0.4, interactive: false }).addTo(layer);
    L.polyline(r.pts, { color: main, weight: 6, opacity: 0.95, interactive: false }).addTo(layer);
    const to = nav ? nav.to : st.to;
    if (!nav) ctx.symbol(r.pts[0], 'map-pin', '#16a34a', 30).addTo(layer);
    ctx.symbol(to ? [to.lat, to.lon] : end, 'flag', '#dc2626', 30).addTo(layer);
    if (fit) map.fitBounds(L.latLngBounds(list.flatMap((x) => x.pts)), { paddingTopLeft: [30, 90], paddingBottomRight: [30, Math.round(innerHeight * 0.5)], maxZoom: 16 });
  }
  function select(i) { if (nav || !st.routes?.[i]) return; st.sel = i; draw(true); ctx.render(); }

  async function search(from, to, me) {
    const seq = ++st.seq;
    Object.assign(st, { from, to, me, loading: true, err: '', routes: null, sel: 0 });
    if (!nav) draw();
    ctx.render();
    let list = null, err = '';
    st.abort?.abort(); const ac = st.abort = new AbortController();
    try { list = await fetchCarRoutes(from, to, { signal: ac.signal }); } catch (e) { err = e.message; }
    if (seq !== st.seq) return;
    st.loading = false; st.routes = list; st.err = err;
    if (!nav) draw(true);
    ctx.render();
  }

  function html() {
    if (nav) return navHtml();
    if (st.loading) return '<div class="muted"><span class="spinner"></span>Berechne Autostrecke …</div>';
    if (st.err) return `<div class="muted rt-err">${esc(st.err)}</div>`;
    if (!st.routes?.length) return '';
    const r = st.routes[st.sel], best = st.routes[0].dur, now = Date.now();
    return st.routes.map((x, i) => `<button class="rt-it${i === st.sel ? ' on' : ''}" data-car-sel="${i}" aria-pressed="${i === st.sel}">
        <div class="rt-it-t"><b>${fmtDur(x.dur * 1000)}</b><span>${fmtKm(x.dist)} · an ${fmtT(now + x.dur * 1000)}</span></div>
        <small class="muted">${ic('car', 'ic sm')} ${x.via ? `über ${esc(x.via)}` : 'Strecke'}${i ? ` · ${x.dur - best < 30 ? 'gleich schnell' : `${fmtDur((x.dur - best) * 1000)} länger`}` : st.routes.length > 1 ? ' · schnellste' : ''}</small></button>`).join('')
      + `<details class="stops car-steps"><summary>Abbiegehinweise (${r.steps.length - 1})</summary>${stepsHtml(r, 0)}</details>` + srcHtml(r);
  }
  const stepsHtml = (r, from) => `<div class="car-list">${r.steps.map((s, i) => (i < from ? '' : `<div class="car-step">${ic(s.icon || 'arrow-up', 'ic')}<span><b>${esc(s.text)}</b>${wayText(s) ? `<small>${esc(wayText(s))}</small>` : ''}</span><em>${i < r.steps.length - 1 ? fmtKm(r.steps[i + 1].at - s.at) : ''}</em></div>`)).join('')}</div>`;
  const srcHtml = (r) => `<div class="src">Fahrzeit ohne aktuelle Verkehrslage (Stau, Sperrungen). Es gelten immer die Schilder vor Ort. Strecke: ${r.src === 'osrm' ? 'OSRM, betrieben vom FOSSGIS e. V.' : 'Transitous (Ersatz, Hinweise vereinfacht)'} · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende · <a href="https://www.openstreetmap.org/fixthemap">Fehler in der Karte melden</a></div>`;
  function navHtml() {
    const r = nav.route;
    return `<div class="rt-detail-top"><b>Zielführung läuft</b><button class="btn danger" data-car-stop>${ic('x', 'ic sm')} Stopp</button></div>
      <div class="rt-sum">Noch <b>${fmtKm(Math.max(0, r.cum[r.cum.length - 1] - nav.m))}</b> · an ${fmtT(Date.now() + remaining(r, nav.m) * 1000)}</div>${stepsHtml(r, nav.next)}${srcHtml(r)}`;
  }

  /** Klick im Verbindungsfenster; true = erledigt */
  function click(e) {
    const b = e.target.closest('[data-car-sel],[data-car-start],[data-car-stop]'); if (!b) return false;
    if (b.dataset.carSel != null) select(+b.dataset.carSel);
    else if (b.hasAttribute('data-car-start')) start();
    else { stop(); ctx.render(); }
    return true;
  }

  // Leiste unten: nächstes Abbiegen, Restweg, Tempo; Knöpfe für Hinweise, Standort, Symbole, Blitzerwarner, Stopp
  function bar() {
    let b = document.getElementById('navBar');
    if (!b) {
      b = document.createElement('div'); b.id = 'navBar'; b.className = 'nav-bar car'; b.setAttribute('role', 'status');
      b.addEventListener('click', (e) => {
        const q = (s) => e.target.closest(s);
        if (q('[data-car-stop]')) { stop(); ctx.render(); }
        else if (q('[data-car-list]')) ctx.showList();
        else if (q('[data-car-me]') && nav) {
          if (nav.follow) { nav.turn = !nav.turn; toast(nav.turn ? 'Karte dreht sich in Fahrtrichtung' : 'Norden ist oben'); if (!nav.turn) map.setBearing?.(0, { animate: true, duration: 0.4 }); }
          nav.follow = true; nav.dir = null; ctx.startLocate(); tick(true);
        } else if (q('[data-car-sym]')) { const h = !ctx.symbolsHidden(); ctx.setSymbolsHidden(h); toast(h ? 'Symbole ausgeblendet' : 'Symbole eingeblendet'); tick(); }
        else if (q('[data-car-cam]')) {
          const on = !ctx.camWarn(); ctx.setCamWarn(on);
          toast(on ? 'Blitzerwarner an – in Deutschland nur für Beifahrer erlaubt (§ 23 Abs. 1c StVO)' : 'Blitzerwarner aus');
          tick();
        }
      });
      document.body.appendChild(b);
    }
    return b;
  }

  function start() {
    const r = st.routes?.[st.sel]; if (!r) return;
    ctx.beforeStart();   // laufende Reise mit Bus & Bahn beenden
    stop(true);
    nav = { route: r, to: { ...st.to }, m: 0, next: 1, joined: false, offN: 0, lastFix: '', busy: false, tryAt: 0, wait: 15000, fails: 0, follow: true, turn: false, dir: null, zoomed: false, hist: [], doneAt: 0, html: '', hh: '', timer: 0, farStart: !st.me };
    ctx.startLocate();
    draw();
    ctx.closePanelId('routeSheet');
    document.body.classList.add('nav-on');
    ctx.keepScreenOn(true);
    map.on('dragstart', unfollow);
    nav.timer = setInterval(tick, 1000);
    tick();
    toast('Zielführung gestartet');
  }
  function stop(silent) {
    if (!nav) return;
    clearInterval(nav.timer);
    if (nav.turn) map.setBearing?.(0);
    nav = null;
    map.off('dragstart', unfollow);
    ctx.keepScreenOn(false);
    document.getElementById('navBar')?.remove();
    ctx.setSymbolsHidden(false);
    document.body.classList.remove('nav-on');
    document.documentElement.style.removeProperty('--navh');
    if (ctx.isOpen()) draw(); else layer.clearLayers();
    if (!silent) toast('Zielführung beendet');
  }
  function unfollow() { if (nav?.follow) { nav.follow = false; tick(); } }

  // Karte mitführen: Standort im unteren Drittel des freien Bereichs; nur nachschieben, wenn er sich spürbar entfernt hat
  function followMap(me, dir, kmh, now) {
    if (!nav.follow || document.getElementById('routeSheet')?.classList.contains('open') || document.getElementById('detailSheet')?.classList.contains('open')) return;
    if (!nav.zoomed) { nav.zoomed = true; map.setView([me.lat, me.lon], Math.max(16, map.getZoom()), { animate: false }); }
    if (nav.turn && dir != null && map.setBearing && (kmh ?? 0) > 6 && (nav.dir == null || Math.abs(turnOf(nav.dir, dir)) > 8)) { nav.dir = dir; map.setBearing((360 - dir) % 360, { animate: true, duration: 0.5 }); }
    const size = map.getSize(), free = size.y - (document.getElementById('navBar')?.offsetHeight || 150) - 20;
    const want = L.point(size.x / 2, 90 + (free - 90) * (nav.turn ? 0.75 : 0.55)), cur = map.latLngToContainerPoint([me.lat, me.lon]);
    const d = cur.subtract(want);
    if (Math.hypot(d.x, d.y) > 45 && now - (nav.panAt || 0) > 900) {
      nav.panAt = now;
      map.panTo(map.containerPointToLatLng(size.divideBy(2).add(d)), { animate: true, duration: 0.8, easeLinearity: 0.6 });
    }
  }

  async function reroute(me, dir) {
    const n = nav; if (n.busy) return;
    n.busy = true; n.tryAt = Date.now();
    try {
      const [r] = await fetchCarRoutes(me, n.to, { heading: dir, alternatives: false });
      if (nav !== n) return;
      Object.assign(n, { route: r, m: 0, next: 1, joined: false, offN: 0, fails: 0, wait: 15000, farStart: false });
      draw(); if (ctx.isOpen()) ctx.render();
      toast('Neue Strecke');
    } catch { if (nav === n) { n.fails++; n.wait = Math.min(60000, n.wait * 2); } }   // Server schonen: Abstand verdoppeln
    finally { n.busy = false; if (nav === n) tick(); }
  }

  function tick() {
    if (!nav || document.hidden) return;
    const n = nav, now = Date.now(), me = ctx.myFix(), exact = me && !(me.acc > 120);
    // Tempo: vom Gerät, sonst aus den Positionen der letzten ~8 s
    const h = n.hist;
    if (me) { const l = h[h.length - 1]; if (!l || l.lat !== me.lat || l.lon !== me.lon || now - l.t > 3000) h.push({ lat: me.lat, lon: me.lon, t: now }); while (h.length > 2 && now - h[0].t > 8000) h.shift(); } else h.length = 0;
    let v = me && Number.isFinite(me.speed) && me.speed >= 0 ? me.speed : null;
    if (v == null && h.length >= 2) { const a = h[0], b = h[h.length - 1]; if (b.t - a.t >= 2000) v = distM([a.lat, a.lon], [b.lat, b.lon]) / ((b.t - a.t) / 1000); }
    const kmh = v == null ? null : v * 3.6;
    let dir = ctx.heading();   // Fahrtrichtung vom GPS, sonst aus den letzten Positionen
    if (dir == null && h.length >= 2) { const a = h[0], b = h[h.length - 1]; if (distM([a.lat, a.lon], [b.lat, b.lon]) > 12) dir = bearing([a.lat, a.lon], [b.lat, b.lon]); }
    let note = '';
    if (exact && !n.doneAt) {
      const key = `${me.lat},${me.lon}`, fresh = key !== n.lastFix; n.lastFix = key;
      const tol = 45 + Math.min(40, me.acc || 0);
      let p = project(n.route, me.lat, me.lon, n.m - 150, n.m + 1500);
      if (!p || p.off > tol) { const q = project(n.route, me.lat, me.lon); if (q && (!p || q.off < Math.min(p.off, tol))) p = q; }
      if (p && p.off <= tol) { n.m = p.m; n.joined = true; n.offN = 0; n.farStart = false; }
      else if (fresh) n.offN++;
      // Falsch abgebogen (mehrere Messungen neben der Strecke) oder die Strecke beginnt gar nicht hier → neu berechnen
      const away = p ? p.off : Infinity, lost = n.joined ? n.offN >= 3 : away > (n.farStart ? 100 : 250);
      if (lost && !n.busy && now - n.tryAt > n.wait) reroute(me, v > 3 ? dir : null);
      if (lost || n.busy) note = n.busy ? 'Neue Strecke wird berechnet …' : n.fails ? 'Neben der Strecke – neuer Versuch folgt gleich' : 'Neben der Strecke …';
    }
    const r = n.route, total = r.cum[r.cum.length - 1], left = Math.max(0, total - n.m), dest = [n.to.lat, n.to.lon];
    if (exact && !n.doneAt && ((n.joined && left < 30) || distM([me.lat, me.lon], dest) < 35)) { n.doneAt = now; ctx.keepScreenOn(false); }
    if (n.doneAt && now - n.doneAt > 5 * 60000) { stop(true); ctx.render(); toast('Zielführung beendet (am Ziel)'); return; }
    let i = r.steps.findIndex((s, k) => k && s.at > n.m + 8);
    if (i < 0) i = r.steps.length - 1;
    n.next = i;
    const s = r.steps[i], after = r.steps[i + 1], d = Math.max(0, s.at - n.m);
    const toWalk = distM(r.pts[r.pts.length - 1], dest);
    let head;
    if (n.doneAt) head = `<div class="car-next"><span class="car-ico">${ic('flag')}</span><span><b>Am Ziel</b><small>${esc(n.to.name || '')}${toWalk > 60 ? ` · noch ${fmtKm(toWalk)} zu Fuß` : ''}</small></span></div>`;
    else {
      const w = wayText(s) || (i === r.steps.length - 1 ? n.to.name || '' : '');
      head = `<div class="car-next"><span class="car-ico">${ic(s.icon || 'arrow-up')}</span><span><b>${fmtKm(d)}</b><strong>${esc(s.text)}</strong>${w ? `<small>${esc(w)}</small>` : ''}</span></div>`;
      if (after && i < r.steps.length - 1 && after.at - s.at < 350) head += `<div class="nav-sub">danach ${ic(after.icon || 'arrow-up', 'ic sm')} ${esc(after.text)} (${fmtKm(Math.max(20, after.at - s.at))})</div>`;
    }
    if (!me) note = 'Suche Standort …';
    const cam = ctx.camWarn(), hid = ctx.symbolsHidden();
    const html2 = `${head}${note ? `<div class="nav-sub"><span class="late">${note}</span></div>` : ''}
      <div class="nav-stats"><div><small>Ankunft</small><b>${n.doneAt ? '–' : fmtT(now + remaining(r, n.m) * 1000)}</b></div>
        <div><small>noch</small><b>${n.doneAt ? '–' : `${fmtDur(remaining(r, n.m) * 1000)}`}</b><small>${n.doneAt ? '' : fmtKm(left)}</small></div>
        <div><small>Tempo</small><b>${kmh == null ? '…' : `${Math.round(kmh)} km/h`}</b></div></div>
      <div class="nav-btns"><button class="btn" data-car-list aria-label="Alle Abbiegehinweise">${ic('list', 'ic sm')}</button><button class="btn${n.follow ? ' act' : ''}" data-car-me aria-label="${n.follow ? 'Karte in Fahrtrichtung drehen' : 'Zu meinem Standort'}">${ic(n.turn ? 'compass' : 'navigation', 'ic sm')}</button><button class="btn${hid ? ' on' : ''}" data-car-sym aria-label="${hid ? 'Symbole einblenden' : 'Symbole ausblenden'}" aria-pressed="${hid}">${ic('layers', 'ic sm')}</button><button class="btn cam${cam ? ' act' : ''}" data-car-cam aria-label="Blitzerwarner ${cam ? 'ausschalten' : 'einschalten'}" aria-pressed="${cam}">${ic('camera', 'ic sm')}<small>${cam ? 'an' : 'aus'}</small></button><button class="btn danger" data-car-stop>Stopp</button></div>`;
    if (html2 !== n.html) {
      n.html = html2; const b = bar(); b.innerHTML = html2;
      const hh = b.offsetHeight + 'px';
      if (hh !== n.hh) { n.hh = hh; document.documentElement.style.setProperty('--navh', hh); }
    }
    if (me) followMap(me, dir, kmh, now);
  }

  return {
    search, html, click, stop,
    running: () => !!nav,
    ready: () => !nav && !st.loading && !!st.routes?.length,
    has: () => !!nav || st.loading || !!st.routes,
    /** Fenster offen/zu: Strecke zeigen bzw. wegnehmen (laufende Zielführung bleibt) */
    shown() { if (!nav && st.routes) draw(); },
    hidden() { if (!nav) layer.clearLayers(); },
    clear() { st.seq++; Object.assign(st, { routes: null, sel: 0, loading: false, err: '' }); if (!nav) layer.clearLayers(); },
    refresh: () => { if (nav) tick(); },
    north() { if (nav?.turn) { nav.turn = false; tick(); } },
  };
}
