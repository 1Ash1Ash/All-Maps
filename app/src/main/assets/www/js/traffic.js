// Staus, Sperrungen und Baustellen auf einer Autostrecke: Meldungen der Autobahn GmbH (frei, ohne Schlüssel) der
// befahrenen Autobahnen laden und dem Streckenverlauf zuordnen – nach Lage UND Fahrtrichtung, damit die Gegenfahrbahn nicht
// mitzählt. Für andere Straßen gibt es keine bundesweiten freien Verkehrsdaten.
import { fetchAutobahn } from './connectors.js';
import { ROAD_BBOX } from './roadbbox.js';
import { oops } from './errlog.js';

const RAD = Math.PI / 180, MIN = 60000;
const distM = (a, b) => { const x = (b[1] - a[1]) * RAD * Math.cos((a[0] + b[0]) * RAD / 2), y = (b[0] - a[0]) * RAD; return 6371000 * Math.hypot(x, y); };
const bearing = (a, b) => (Math.atan2((b[1] - a[1]) * Math.cos((a[0] + b[0]) * RAD / 2), b[0] - a[0]) / RAD + 360) % 360;
const angle = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

/** „A 3;E 45“ → ['A3'] (nur Autobahnen, die die Autobahn GmbH kennt) */
export const roadsIn = (ref) => (String(ref || '').match(/\bA ?\d{1,3}[a-z]?\b/g) || []).map((x) => x.replace(' ', '')).filter((x) => Object.hasOwn(ROAD_BBOX, x));

// --------------------------------------------------------------- Wann gilt eine Meldung?
const DAYS = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag'];
const at = (d, m, y, hm) => { const [h, mi] = hm.split(':'); return new Date(2000 + +y, m - 1, +d, +h, +mi).getTime(); };
/** Zeitfenster aus dem Meldungstext: [{ a, b, days? }] – leer = keine genannt */
export function windowsOf(lines) {
  const out = [], t = lines.join('\n'), D = '(\\d\\d)\\.(\\d\\d)\\.(\\d\\d)', H = '(\\d\\d:\\d\\d)';
  for (const m of t.matchAll(new RegExp(`${D} ${H} bis zum ${D} ${H}`, 'g'))) out.push({ a: at(m[1], m[2], m[3], m[4]), b: at(m[5], m[6], m[7], m[8]) });
  for (const m of t.matchAll(new RegExp(`${D} von ${H} bis ${H}`, 'g'))) { if (/zwischen dem [^\n]*$/.test(t.slice(Math.max(0, m.index - 60), m.index))) continue; const a = at(m[1], m[2], m[3], m[4]); let b = at(m[1], m[2], m[3], m[5]); if (b <= a) b += 864e5; out.push({ a, b }); }
  for (const m of t.matchAll(new RegExp(`Jede[nr] ([^\\n]*?) zwischen dem ${D} und dem ${D} von ${H} bis ${H}`, 'g'))) {
    out.push({ a: at(m[2], m[3], m[4], '00:00'), b: at(m[5], m[6], m[7], '23:59'), from: m[8], to: m[9], days: DAYS.map((d, i) => (m[1].toLowerCase().includes(d) ? i : -1)).filter((i) => i >= 0) });
  }
  return out;
}
const PAD = 10 * MIN;
function inWindow(w, t) {
  if (!w.days) return t >= w.a - PAD && t <= w.b + PAD;
  if (t < w.a - PAD || t > w.b + 864e5) return false;
  const min = (hm) => { const [h, m] = hm.split(':'); return +h * 60 + +m; }, f = min(w.from), e = min(w.to);
  for (const back of [0, 1]) {   // auch das Fenster von gestern, das über Mitternacht geht
    const d = new Date(t); d.setDate(d.getDate() - back); d.setHours(0, 0, 0, 0);
    const a = d.getTime() + f * MIN, b = d.getTime() + (e <= f ? e + 1440 : e) * MIN;
    if (w.days.includes(d.getDay()) && d.getTime() <= w.b && t >= a - PAD && t <= b + PAD) return true;
  }
  return false;
}
function activeAt(ev, t) {
  if (ev.win.length) return ev.win.some((w) => inWindow(w, t));
  if (ev.end && t > ev.end) return false;
  return ev.future ? !!ev.begin && t >= ev.begin : !(ev.begin && t < ev.begin - PAD);
}

// --------------------------------------------------------------- Meldungen laden
// kind: closed = Fahrbahn gesperrt, ramp = Auf-/Ausfahrt gesperrt, jam = Stau/stockend, works = Baustelle, info = Gefahr o. Ä.
export function parseEvent(it, svc, road) {
  const pts = (it?.geometry?.type === 'LineString' && Array.isArray(it.geometry.coordinates) ? it.geometry.coordinates : []).slice(0, 5000)
    .map((p) => [+p?.[1], +p?.[0]]).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (pts.length < 2) return null;
  const lines = (Array.isArray(it.description) ? it.description : []).slice(0, 80).map((x) => String(x ?? '').trim().slice(0, 600));
  const text = lines.join('\n'), type = String(it.display_type || ''), blocked = String(it.isBlocked) === 'true';
  const delay = Math.min(240, Math.max(0, +it.delayTimeValue || 0)), traffic = String(it.abnormalTrafficType || '');
  // Sperrungen nur für schwere Fahrzeuge (CLOSURE_LOAD_…) betreffen Autos nicht
  let kind = svc === 'roadworks' ? 'works' : 'info';
  if (blocked || type === 'CLOSURE') kind = 'closed';
  else if (type === 'CLOSURE_ENTRY_EXIT') kind = 'ramp';
  else if (svc === 'closure') return null;
  else if (delay || /STATIONARY|QUEUING|SLOW|HEAVY/.test(traffic)) kind = 'jam';
  const line = (k) => { const m = new RegExp(`^${k}: (\\d\\d)\\.(\\d\\d)\\.(\\d\\d) um (\\d\\d:\\d\\d)`, 'm').exec(text); return m ? at(m[1], m[2], m[3], m[4]) : 0; };
  return { id: String(it.identifier || `${it.title}|${pts[0]}`), road, kind, delay, slow: +it.averageSpeed || 0, pts, len: pts.reduce((s, p, i) => (i ? s + distM(pts[i - 1], p) : 0), 0),
    title: String(it.title || '').replace(/^A ?\d+[a-z]? \| /, '').trim().slice(0, 120), dir: String(it.subtitle || '').trim().slice(0, 120),
    why: (/Ereignismeldung:\n([\s\S]*?)(\n\n|$)/.exec(text)?.[1] || '').split('\n').map((x) => x.replace(/^- /, '').trim()).filter((x) => x && !/^(Reisezeitverlust|Durchschnitts)/.test(x)).slice(0, 2).join(', ').slice(0, 120),
    future: /^true$/i.test(String(it.future)), begin: line('Beginn') || Date.parse(it.startTimestamp) || 0, end: line('Ende'), win: windowsOf(lines) };
}
/** Alle Meldungen dieser Autobahnen; { events, failed } – höchstens 4 Anfragen gleichzeitig, 5 min zwischengespeichert */
export async function loadRoadEvents(roads) {
  const tasks = roads.slice(0, 12).flatMap((road) => ['warning', 'closure', 'roadworks'].map((svc) => ({ road, svc }))), events = [], seen = new Set();
  let failed = 0; const total = tasks.length;
  const worker = async () => {
    for (let t; (t = tasks.shift());) {
      try {
        for (const it of await fetchAutobahn(t.road, t.svc)) {
          let e = null; try { e = parseEvent(it, t.svc, t.road); } catch ($e) { oops($e); /* fehlerhafte Meldung überspringen */ }
          if (e && !seen.has(e.id)) { seen.add(e.id); events.push(e); }
        }
      } catch ($e) { oops($e); failed++; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, total) }, worker));
  return { events, failed: total > 0 && failed === total, partly: failed > 0 };
}

// --------------------------------------------------------------- Meldungen der Strecke zuordnen
const CELL = 0.01, cellKey = (la, lo) => `${Math.floor(la / CELL)},${Math.floor(lo / CELL)}`;
function gridOf(r) {
  if (r.grid) return r.grid;
  const g = new Map(), add = (k, i) => { const a = g.get(k); if (!a) g.set(k, [i]); else if (a[a.length - 1] !== i) a.push(i); };
  for (let i = 0; i < r.pts.length - 1; i++) {
    const a = r.pts[i], b = r.pts[i + 1], n = Math.min(200, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / (CELL / 2)) + 1);
    for (let k = 0; k <= n; k++) add(cellKey(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n), i);
  }
  Object.defineProperty(r, 'grid', { value: g, configurable: true });   // nicht mitkopieren/speichern
  return g;
}
/** Nächste Stelle der Strecke, die in dieselbe Richtung läuft: { m, off } */
function hit(r, g, p, dir, tol) {
  const k = Math.cos(p[0] * RAD); let best = null; const ci = Math.floor(p[0] / CELL), cj = Math.floor(p[1] / CELL);
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const i of g.get(`${ci + di},${cj + dj}`) || []) {
    const a = r.pts[i], b = r.pts[i + 1], dx = (b[1] - a[1]) * k, dy = b[0] - a[0], len = dx * dx + dy * dy; if (!len) continue;
    const t = Math.min(1, Math.max(0, ((p[1] - a[1]) * k * dx + (p[0] - a[0]) * dy) / len));
    const off = Math.hypot((p[1] - a[1]) * k - t * dx, p[0] - a[0] - t * dy) * 111320;
    if (off <= tol && (!best || off < best.off) && angle(bearing(a, b), dir) < 50) best = { m: r.cum[i] + (r.cum[i + 1] - r.cum[i]) * t, off };
  }
  return best;
}
/** Nächste Stelle der ganzen Strecke wie project() in car.js, aber nur in der Nähe gesucht: { m, off }; null = die Strecke ist weit weg (über 500 m) */
export function spotNear(r, lat, lon) {
  const g = gridOf(r), k = Math.cos(lat * RAD), ci = Math.floor(lat / CELL), cj = Math.floor(lon / CELL); let best = null;
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const i of g.get(`${ci + di},${cj + dj}`) || []) {
    const a = r.pts[i], b = r.pts[i + 1], dx = (b[1] - a[1]) * k, dy = b[0] - a[0], len = dx * dx + dy * dy;
    const t = len ? Math.min(1, Math.max(0, ((lon - a[1]) * k * dx + (lat - a[0]) * dy) / len)) : 0, off = Math.hypot((lon - a[1]) * k - t * dx, lat - a[0] - t * dy) * 111320;
    if (best && off > best.off) continue; const m = r.cum[i] + (r.cum[i + 1] - r.cum[i]) * t; if (!best || off < best.off || m < best.m) best = { m, off };
  }
  return best;
}
/** Teil der Strecke, auf dem die Meldung liegt: { from, to (m), part (0…1 der Meldung) } oder null */
export function matchEvent(r, ev) {
  const g = gridOf(r), P = ev.pts;
  // Schnell aussortieren: liegt die Meldung überhaupt in der Nähe der Strecke?
  const near = (p) => { const i = Math.floor(p[0] / CELL), j = Math.floor(p[1] / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (g.has(`${i + a},${j + b}`)) return true; return false; };
  let since = Infinity, any = false;
  for (let i = 0; i < P.length && !any; i++) { if (i) since += distM(P[i - 1], P[i]); if (since > 900 || i === P.length - 1) { since = 0; any = near(P[i]); } }
  if (!any) return null;
  const step = Math.max(40, ev.len / 60), ramp = ev.kind === 'ramp', S = [];
  let next = 0, run = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const d = distM(P[i], P[i + 1]), dir = bearing(P[i], P[i + 1]);
    for (; next <= run + d; next += step) { const t = d ? (next - run) / d : 0; S.push([[P[i][0] + (P[i + 1][0] - P[i][0]) * t, P[i][1] + (P[i + 1][1] - P[i][1]) * t], dir]); }
    run += d;
  }
  if (!S.length) return null;
  const H = S.map(([p, dir]) => hit(r, g, p, dir, ramp ? 15 : 40)), ok = H.filter(Boolean), part = ok.length / S.length;
  // Gesperrte Rampe: nur wenn die Strecke genau diese Rampe nimmt (die Fahrbahn daneben zählt nicht)
  if (!ok.length || (ramp ? part < 0.9 || ok.length < 2 : false)) return null;
  const from = Math.min(...ok.map((x) => x.m)), to = Math.max(...ok.map((x) => x.m));
  // Die Strecke kreuzt die Meldung nur oder biegt gleich zu ihrem Anfang ab
  if (!ramp && part * ev.len < Math.min(250, ev.len * 0.5)) return null;
  if (to - from > ev.len * 1.6 + 500) return null;   // Strecke läuft dort zweimal entlang o. Ä. – nicht eindeutig
  return { from, to, part };
}

/** Fahrzeit (s) bis zu Meter m laut Abbiegeschritten */
function timeTo(r, m) {
  let s = 0;
  for (let i = 0; i < r.steps.length; i++) { const x = r.steps[i], end = r.steps[i + 1]?.at ?? r.cum[r.cum.length - 1]; if (x.at >= m) break; s += end <= x.at ? x.dur : x.dur * Math.min(1, (m - x.at) / (end - x.at)); }
  return s;
}
/** Trägt r.traffic = { list, blocked, delay (s), works, t } ein. fromM: schon gefahrene Meter. */
export function applyEvents(r, res, now, fromM = 0) {
  const t0 = timeTo(r, fromM), list = [];
  for (const ev of res.events) {
    const m = matchEvent(r, ev); if (!m || m.to < fromM + 50) continue;
    const eta = Math.max(0, timeTo(r, Math.max(fromM, m.from)) - t0) * 1000;
    if (!activeAt(ev, now + eta)) continue;
    // Ein Stau in 3 Stunden Entfernung ist bis dahin oft weg: mit dem Abstand weniger gewichten
    let delay = ev.delay * 60 * m.part * (ev.kind === 'jam' ? Math.min(1, Math.max(0.3, 1 - (eta / MIN - 20) / 200)) : 1);
    // Baustelle ohne gemeldete Verzögerung: dort meist 80 km/h
    if (ev.kind === 'works' && !delay) { const L = m.to - m.from; delay = Math.max(0, L / (80 / 3.6) - (timeTo(r, m.to) - timeTo(r, m.from))); }
    list.push({ id: ev.id, kind: ev.kind, road: ev.road, from: m.from, to: m.to, delay, now: Math.round(ev.delay * m.part), slow: ev.slow, title: ev.title, dir: ev.dir, why: ev.why });
  }
  list.sort((a, b) => a.from - b.from);
  r.traffic = { list, blocked: list.some((x) => x.kind === 'closed' || x.kind === 'ramp'), delay: list.reduce((s, x) => s + x.delay, 0), works: list.filter((x) => x.kind === 'works').length, failed: res.failed, t: now };
  return r;
}
/** Zusätzliche Zeit (s) durch Meldungen, die noch vor einem liegen */
export const delayAhead = (r, m = 0) => (r.traffic?.list || []).reduce((s, x) => s + (x.to <= m ? 0 : x.from >= m ? x.delay : x.delay * (x.to - m) / Math.max(1, x.to - x.from)), 0);
/** Punkte genau auf der Strecke, die eine Umfahrung meiden soll ([lat, lon]) */
export function avoidPoints(r, minDelay = 180) {
  const out = [], ptAt = (m) => { let i = 1; while (i < r.cum.length - 1 && r.cum[i] < m) i++; const a = r.pts[i - 1], b = r.pts[i], L = r.cum[i] - r.cum[i - 1], t = L ? (m - r.cum[i - 1]) / L : 0; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  for (const x of r.traffic?.list || []) {
    if (x.kind !== 'closed' && x.kind !== 'ramp' && x.delay < minDelay) continue;
    const L = x.to - x.from, n = Math.min(6, Math.max(1, Math.round(L / 2000) + (L > 400 ? 1 : 0)));
    for (let k = 0; k < n; k++) out.push(ptAt(x.from + L * (n === 1 ? 0.5 : 0.08 + 0.84 * k / (n - 1))));
  }
  return out;
}
