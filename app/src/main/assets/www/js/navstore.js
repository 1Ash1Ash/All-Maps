// Berechnete Strecken bleiben auf dem Gerät: Eine laufende Fahrt lässt sich nach einem Neustart der App fortsetzen, und
// ohne Internet nimmt die App die zuletzt berechnete Strecke zum selben Ziel. Nichts davon verlässt das Gerät.
import { decodePolyline } from './sources.js';
import { oops } from './errlog.js';

const NAV = 'allmaps.nav.v1', ROUTES = 'allmaps.routes.v1', MAX_ROUTES = 6, MAX_CHARS = 1e6;
const dist = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));
const okP = (p) => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lon);

/** Punkte platzsparend als Text (Polyline, 6 Stellen) */
export function encodePts(pts) {
  let out = '', a = 0, b = 0;
  const put = (d) => { let v = d < 0 ? ~(d << 1) : d << 1; while (v >= 0x20) { out += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
  for (const [la, lo] of pts) { const x = Math.round(la * 1e6), y = Math.round(lo * 1e6); put(x - a); put(y - b); a = x; b = y; }
  return out;
}
const cumOf = (pts) => { const c = [0], R = Math.PI / 180; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; c.push(c[i - 1] + 6371000 * Math.hypot((b[1] - a[1]) * R * Math.cos((a[0] + b[0]) * R / 2), (b[0] - a[0]) * R)); } return c; };
export const packRoute = (r) => ({ p: encodePts(r.pts), dist: r.dist, dur: r.dur, via: r.via, src: r.src, steps: r.steps, roads: [...(r.roads || [])], ...(r.stops?.length ? { stops: r.stops } : {}), ...(r.lanes?.length ? { lanes: r.lanes } : {}), ...(r.ferries?.length ? { ferries: r.ferries } : {}), ...(r.own ? { own: r.own } : {}), ...(r.toll ? { toll: 1 } : {}), ...(r.hw ? { hw: 1 } : {}), ...(r.over ? { over: 1 } : {}) });
export function unpackRoute(o) {
  const pts = typeof o?.p === 'string' ? decodePolyline(o.p, 6) : [];
  if (pts.length < 2 || !Array.isArray(o.steps) || o.steps.length < 2 || !(o.dist >= 0) || !(o.dur >= 0)) return null;
  const stops = (Array.isArray(o.stops) ? o.stops : []).filter((x) => okP(x) && x.at >= 0);
  const lanes = (Array.isArray(o.lanes) ? o.lanes : []).filter((x) => x?.at >= 0 && Array.isArray(x.l) && x.l.every((y) => Array.isArray(y) && typeof y[1] === 'string'));
  const ferries = (Array.isArray(o.ferries) ? o.ferries : []).filter((x) => x?.at >= 0 && x.to > x.at && x.dur >= 0).map((x) => (x.times === undefined || Array.isArray(x.times?.list) ? x : { ...x, times: undefined }));
  return { pts, cum: cumOf(pts), dist: o.dist, dur: o.dur, via: o.via || '', src: o.src || '', steps: o.steps, roads: new Set(o.roads || []), ...(ferries.length ? { ferries } : {}), ...(typeof o.own === 'string' ? { own: o.own } : {}), ...(o.toll ? { toll: 1 } : {}), ...(o.hw ? { hw: 1 } : {}), ...(o.over ? { over: 1 } : {}), ...(stops.length ? { stops } : {}), ...(lanes.length ? { lanes } : {}) };
}
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch ($e) { oops($e); return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch ($e) { oops($e); return false; } };

// --------------------------------------------------------------- laufende Fahrt
export function keepNav(o) { if (!write(NAV, { ...o, t: Date.now() })) clearNav(); }
export function clearNav() { try { localStorage.removeItem(NAV); } catch ($e) { oops($e); /* egal */ } }
export const saveCarNav = (n) => keepNav({ kind: 'own', mode: n.mode, to: n.to, goal: n.goal || null, passed: n.passed || 0, over: n.over || null, route: packRoute(n.route) });
export const savePtNav = (n) => keepNav({ kind: 'pt', it: { ...n.it, legs: n.it.legs.map((l) => ({ ...l, pts: encodePts(l.pts || []) })) }, planned: n.planned });
/** Unterbrochene Fahrt von vorhin oder null */
export function pendingNav(now = Date.now()) {
  const o = read(NAV); if (!o || !(o.t <= now)) return null;
  if (o.kind === 'own') {
    const route = now - o.t < 8 * 3600000 && okP(o.to) ? unpackRoute(o.route) : null;
    if (route) return { kind: 'own', mode: o.mode, to: o.to, goal: okP(o.goal) ? o.goal : null, over: okP(o.over) ? o.over : null, passed: Math.min(o.passed | 0, route.stops?.length || 0), route, name: (o.goal || o.to).name || 'Ziel' };
  } else if (o.kind === 'pt' && o.it?.end > now - 5 * 60000 && Array.isArray(o.it.legs) && o.it.legs.length) {
    const legs = o.it.legs.map((l) => ({ ...l, pts: typeof l.pts === 'string' ? decodePolyline(l.pts, 6) : [] }));
    return { kind: 'pt', it: { ...o.it, legs }, planned: o.planned, name: legs[legs.length - 1].to?.name || 'Ziel' };
  }
  clearNav(); return null;
}

// --------------------------------------------------------------- Strecken für das Funkloch
const sameVia = (a, b) => (a?.length || 0) === (b?.length || 0) && (a || []).every((p, i) => okP(p) && dist(p, b[i]) < 60);
export function keepRoutes(mode, from, to, list, via = []) {
  const all = (read(ROUTES) || []).filter((x) => x && !(x.mode === mode && okP(x.to) && dist(x.to, to) < 60 && sameVia(x.via, via)));
  all.unshift({ mode, t: Date.now(), from: { lat: from.lat, lon: from.lon }, to: { lat: to.lat, lon: to.lon }, ...(via.length ? { via: via.map(({ lat, lon }) => ({ lat, lon })) } : {}), list: list.slice(0, 2).map(packRoute) });
  // Speicher knapp: ältere weglassen, bis es passt
  for (let n = Math.min(MAX_ROUTES, all.length); n > 0; n--) { const a = all.slice(0, n); if (JSON.stringify(a).length < MAX_CHARS && write(ROUTES, a)) return; }
}
/** Zuletzt berechnete Strecke zum selben Ziel (mit denselben Zwischenstopps), die hier beginnt oder hier entlangführt: { t, list } oder null */
export function savedRoutes(mode, from, to, via = []) {
  for (const x of read(ROUTES) || []) {
    if (x?.mode !== mode || !okP(x.to) || !okP(x.from) || dist(x.to, to) > 60 || !sameVia(x.via, via)) continue;
    const list = (x.list || []).map(unpackRoute).filter((r) => r && (dist(x.from, from) < 200 || (!via.length && r.pts.some((p, i) => i % 2 === 0 && dist({ lat: p[0], lon: p[1] }, from) < 200))));
    if (list.length) return { t: x.t, list };
  }
  return null;
}
export function clearSavedRoutes() { clearNav(); try { localStorage.removeItem(ROUTES); } catch ($e) { oops($e); /* egal */ } }
