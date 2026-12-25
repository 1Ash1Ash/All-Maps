// Größe der Kartensymbole (Zoom und Gedränge) und schnelles Zeichnen, solange die Karte in Bewegung ist.
import { IconMarker, setFast, setSymScale, symScale } from './icons.js';

export const SYM = 32;      // volle Größe eines Symbols in Pixeln (nah herangezoomt, wenig los)
const MIN = 9;
// Zoomstufe → Größe, dazwischen stufenlos: weit draußen kleine Punkte, nah dran gut lesbare Symbole
const SIZE_AT = [[7, 10], [10, 12], [12, 15], [14, 19], [15, 23], [16, 27], [17, 30], [18, 32]];
export function zoomPx(z) {
  if (z <= SIZE_AT[0][0]) return SIZE_AT[0][1];
  for (let i = 1; i < SIZE_AT.length; i++) { const [b, y] = SIZE_AT[i]; if (z <= b) { const [a, x] = SIZE_AT[i - 1]; return x + (y - x) * (z - a) / (b - a); } }
  return SYM;
}
const SHARE = 0.3, SCREEN = 320000;   // alle Symbole zusammen bedecken höchstens diesen Anteil der Karte (Fläche eines Handybildschirms)
/** Größe, bei der n Symbole je Handybildschirm noch genug Karte frei lassen */
export const crowdPx = (n) => Math.max(MIN, Math.min(SYM, Math.sqrt(SHARE * SCREEN / Math.max(1, n))));

/** ctx: { map, canvases() } */
export function createSizes({ map, canvases, still, onScale }) {
  let crowd = { px: SYM, z: map.getZoom() }, raf = 0;
  /** Beim Zoomen rücken die Symbole auseinander oder zusammen: Das Gedränge ändert sich mit, bis neu gezählt wird */
  const at = (z) => Math.max(MIN, Math.min(zoomPx(z), crowd.px * 2 ** (z - crowd.z)));
  const set = (px) => { const k = px / SYM; if (k === symScale()) return; setSymScale(k); onScale(k, px < zoomPx(map.getZoom()) - 1); };
  const toZoom = () => set(at(map.getZoom()));
  function redraw() { for (const r of canvases()) if (r._map && r._ctx) { r._postponeUpdatePaths = true; r._reset(); } }
  /** n Symbole je Handybildschirm; kleine Schwankungen ändern nichts. Größer oder kleiner werden sie weich – außer first: noch keine zu sehen, dann gleich in der richtigen Größe malen */
  function count(n, first = false) {
    const z = map.getZoom(), px = crowdPx(n), now = crowd.px * 2 ** (z - crowd.z);
    if (Math.abs(px / Math.min(SYM, now) - 1) > 0.1) crowd = { px, z };
    const to = at(z), from = symScale() * SYM; if (Math.abs(to / from - 1) < 0.02) return;
    cancelAnimationFrame(raf); raf = 0; if (first && still()) { set(to); redraw(); return; }
    const t0 = performance.now();
    const run = () => {
      raf = 0; if (!still()) return;   // Finger auf der Karte: die Geste bestimmt die Größe selbst
      const x = Math.min(1, (performance.now() - t0) / 180); set(from + (to - from) * (1 - (1 - x) ** 2));
      if (x < 1) { for (const r of canvases()) quickDraw(r, map, to / SYM); raf = requestAnimationFrame(run); } else redraw();
    };
    raf = requestAnimationFrame(run);
  }
  set(at(map.getZoom()));
  return { px: () => symScale() * SYM, goal: (z) => at(z) / SYM, count, toZoom, redraw, busy: () => !!raf };
}

/** Eine Zeichenfläche ganz neu zeichnen, ohne die Leaflet-Buchhaltung je Symbol: nur Sichtbares, Lage direkt aus der Kartenprojektion. goal: Symbolgröße am Ende der Bewegung (Anteil), falls bekannt */
export function quickDraw(r, map, goal = 0) {
  const ctx = r._ctx; if (!r._map || !ctx || !r._drawFirst) return;
  r._postponeUpdatePaths = true; r._update();   // Fläche an die neue Lage setzen und leeren (gezeichnet wird unten)
  r._updateTransform(r._center, r._zoom);
  const w = 256 * 2 ** map._zoom, o = map.getPixelOrigin(), s = map.getSize(), c = map.containerPointToLayerPoint(s.divideBy(2)), b = map._bearing || 0, cos = Math.cos(b), sin = Math.sin(b), W = s.x / 2 + 60, H = s.y / 2 + 60, D = Math.PI / 180;
  // Linien ebenfalls ohne Runden auf ganze Pixel: sonst flimmern sie beim Verschieben
  const own = Object.hasOwn(map, 'latLngToLayerPoint') ? map.latLngToLayerPoint : null; map.latLngToLayerPoint = (ll) => map.project(L.latLng(ll))._subtract(o);
  r._drawing = true; setFast(true, goal);
  try {
    for (let e = r._drawFirst; e; e = e.next) {
      const l = e.layer;
      if (!(l instanceof IconMarker)) { l._project(); l._update(); continue; }
      const ll = l._latlng; if (l._mll !== ll) { const y = Math.sin(Math.max(-85.0511287798, Math.min(85.0511287798, ll.lat)) * D); l._mll = ll; l._mx = ll.lng / 360 + 0.5; l._my = 0.5 - Math.log((1 + y) / (1 - y)) / (4 * Math.PI); }
      const x = l._mx * w - o.x, y = l._my * w - o.y, dx = x - c.x, dy = y - c.y; l._point = L.point(x, y);
      if (Math.abs(dx * cos - dy * sin) < W && Math.abs(dx * sin + dy * cos) < H) l._paint(ctx);
    }
  } finally { r._drawing = false; setFast(false); if (own) map.latLngToLayerPoint = own; else delete map.latLngToLayerPoint; }
  r._redrawBounds = null;
}

/** Was liegt unter dem Finger? Trifft er mehrere kleine Symbole, zählt das nächste, nicht das zufällig oben liegende */
export function hitAt(r, pt) {
  let best = null, bd = Infinity, other = null;
  for (let e = r._drawFirst; e; e = e.next) {
    const l = e.layer; if (!l.options.interactive || !l._containsPoint(pt)) continue;
    if (!(l instanceof IconMarker)) { other = l; continue; }
    const d = Math.max(0, pt.distanceTo(l._point) - l._radius); if (d <= bd) { bd = d; best = l; }
  }
  return best || other;
}
