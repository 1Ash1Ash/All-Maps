// Tempolimit auf der Strecke: Valhalla (FOSSGIS e. V.) ordnet die Strecke den Straßen in OpenStreetMap zu und nennt deren Tempolimit.
// Geladen wird stückweise für die nächsten rund 50 km. Baustellen, Wechselschilder und Zeiten („nachts 30“) stehen dort nicht.
import { httpJson } from './net.js';
import { encodePts } from './navstore.js';
import { decodePolyline } from './sources.js';
import { settings } from './settings.js';
import { oops } from './errlog.js';

const PIECE = 50000, AHEAD = 8000, FREE = 999;   // FREE = kein Tempolimit
const S = () => settings.get();
/** Stellen der Stützpunkte: erster Index mit cum ≥ m */
function idx(cum, m) { let a = 0, b = cum.length - 1; while (a < b) { const c = (a + b) >> 1; if (cum[c] < m) a = c + 1; else b = c; } return a; }
const val = (v) => (v === 'unlimited' ? FREE : Number.isFinite(+v) && +v > 0 && +v <= 150 ? Math.round(+v) : v >= 200 && v < 256 ? FREE : 0);
/** Antwort → [[von (m), bis (m), Limit, Autobahn]] auf der Strecke; project = Lage eines Punkts auf der Strecke */
export function limitsOf(d, r, from, to, project) {
  const E = Array.isArray(d?.edges) ? d.edges : [], sh = typeof d?.shape === 'string' ? decodePolyline(d.shape, 6) : []; if (!E.length || sh.length < 2) return null;
  const pos = new Map(), out = []; let last = from;
  const at = (i) => { if (!pos.has(i)) { const p = sh[i], q = p && project(r, p[0], p[1], last - 200, Math.min(to, last + 12000)); pos.set(i, q && q.off < 60 ? q.m : null); } return pos.get(i); };
  for (const e of E) {
    const a = at(e.begin_shape_index); if (a == null) continue; last = Math.max(last, a);
    const b = at(e.end_shape_index); if (b == null || b <= a) continue; last = Math.max(last, b);
    const v = val(e.speed_limit), hw = e.road_class === 'motorway' ? 1 : 0, l = out[out.length - 1];
    if (l && l[2] === v && l[3] === hw && a - l[1] < 30) l[1] = b; else out.push([a, b, v, hw]);
  }
  return out;
}
/** Während der Fahrt: nächstes Stück laden, wenn das bekannte bald zu Ende ist (höchstens eine Anfrage zugleich) */
export async function loadLimits(r, m, { project, slot }) {
  const L = r.limits ||= { list: [], to: 0, busy: false, wait: 0 }, end = r.cum[r.cum.length - 1], now = Date.now();
  if (L.busy || now < L.wait || L.to >= end || (L.to > m + AHEAD && L.list.length)) return;
  const from = Math.max(0, Math.min(L.to || Infinity, m) - 50, L.to > m ? L.to - 50 : 0), i = Math.max(0, idx(r.cum, from) - 1), j = Math.min(r.cum.length - 1, idx(r.cum, from + PIECE)); if (j <= i) return;
  L.busy = true;
  try {
    if (await slot() === false) return;   // Strecke inzwischen eine andere
    const q = { encoded_polyline: encodePts(r.pts.slice(i, j + 1)), costing: 'auto', shape_match: r.src === 'valhalla' ? 'walk_or_snap' : 'map_snap', filters: { attributes: ['edge.speed_limit', 'edge.road_class', 'edge.begin_shape_index', 'edge.end_shape_index', 'shape'], action: 'include' } };
    const list = limitsOf(await httpJson('https://valhalla1.openstreetmap.de/trace_attributes', { method: 'POST', body: JSON.stringify(q), headers: { 'Content-Type': 'application/json' }, timeoutMs: 20000 }), r, r.cum[i], r.cum[j], project);
    if (!list) throw new Error('leer');
    L.list = [...L.list.filter((x) => x[1] > m - 1000 && x[0] < r.cum[i] + 40), ...list]; L.to = r.cum[j]; L.n = 0;
  } catch (e) { oops(e); if (e?.status === 400) L.to = r.cum[j]; L.n = (L.n || 0) + 1; L.wait = Date.now() + Math.min(10, 2 ** L.n) * 30000; }   // 400 = Stück lässt sich nicht zuordnen: weiter mit dem nächsten
  finally { L.busy = false; }
}
/** Was für schwere Wohnmobile in Deutschland höchstens gilt: über 3,5 t außerorts 80, auf der Autobahn 100; über 7,5 t 60 und 80 */
export function capFor(v, hw, t) { if (!(t > 3.5) || !v) return v; const big = t > 7.5; return hw || v === FREE ? Math.min(v, big ? 80 : 100) : v > 70 ? Math.min(v, big ? 60 : 80) : v; }
/** Tempolimit an Stelle m: Zahl, 999 (keins) oder 0 (nicht bekannt) */
export function limitAt(r, m) {
  const x = r.limits?.list.find((y) => m >= y[0] - 5 && m < y[1]); if (!x) return 0;
  const s = S(), p = r.pts[Math.min(r.pts.length - 1, idx(r.cum, m))], de = p[0] > 47.2 && p[0] < 55.1 && p[1] > 5.8 && p[1] < 15.1;
  return s.vehicle === 'camper' && de ? capFor(x[2], x[3], s.camper.t) : x[2];
}
/** Schild neben dem eigenen Tempo */
export function limitSign(v, kmh) {
  if (!v) return '';
  if (v === FREE) return '<div class="nav-lim free" role="img" aria-label="Kein Tempolimit"></div>';
  const over = kmh != null && kmh > v + 3; return `<div class="nav-lim${over ? ' over' : ''}${v > 99 ? ' big' : ''}" role="img" aria-label="Tempolimit ${v}${over ? ', du bist zu schnell' : ''}"><b>${v}</b></div>`;
}
/** Ton bei zu hohem Tempo (Einstellung limitWarn: 0 = aus, sonst ab so viel km/h darüber). o: Merker je Fahrt; Ergebnis: Limit, das gemeldet werden soll, oder 0 */
export function limitAlarm(o, v, kmh, now = Date.now()) {
  const W = S().limitWarn; if (!W || !S().limitShow || !v || v === FREE || kmh == null) { o.since = 0; return 0; }
  if (kmh <= v + (W > 5 ? 3 : 2)) { o.since = 0; if (kmh <= v) o.said = 0; return 0; }
  if (kmh < v + W) return 0;
  o.since ||= now;   // kurz nach einem neuen Schild und bei Messfehlern nicht gleich melden
  if (now - o.since < 3500 || (o.said === v && now - o.at < 60000)) return 0;
  o.said = v; o.at = now; return v;
}
export const LIMIT_WARN = [[0, 'Aus'], [5, 'ab +5'], [10, 'ab +10'], [20, 'ab +20']];
export const LIMIT_TEXT = 'Das Tempolimit kommt aus OpenStreetMap. Baustellen, Wechselschilder und Limits nur zu bestimmten Zeiten kennt die App nicht: Es gelten immer die Schilder.';
