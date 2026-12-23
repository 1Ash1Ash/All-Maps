// Routenlinien auf der Karte. Der schon gefahrene Teil verschwindet hinter dem Standort: Dafür rückt nur der Anfang der Linie weiter,
// und gezeichnet wird bloß das kleine Stück, das gerade wegfällt. Die Linie rechnet einmal um und zeichnet danach nur, was zu sehen ist –
// auch 600 km lange Strecken kosten so beim Verschieben und Zoomen fast nichts.
const RAD = Math.PI / 180, STEP_PX = 4, BACK_M = 25;
const store = new WeakMap();

/** Punkte in Kartenkoordinaten (0 … 1), Länge bis zu jedem Punkt in denselben Einheiten, Rahmen je 64 Punkte */
function shape(r) {
  let s = store.get(r); if (s) return s;
  const n = r.pts.length, x = new Float64Array(n), y = new Float64Array(n), len = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const q = Math.sin(Math.max(-85.0511287798, Math.min(85.0511287798, +r.pts[i][0])) * RAD);
    x[i] = r.pts[i][1] / 360 + 0.5; y[i] = 0.5 - Math.log((1 + q) / (1 - q)) / (4 * Math.PI);
    if (i) len[i] = len[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
  }
  s = { n, x, y, len }; store.set(r, s); return s;
}
/** Stelle m der Strecke: Nummer des Punkts davor und Anteil bis zum nächsten */
function spot(cum, m) {
  let a = 0, b = cum.length - 1; if (m <= 0) return [0, 0]; if (m >= cum[b]) return [Math.max(0, b - 1), 1];
  while (b - a > 1) { const c = (a + b) >> 1; if (cum[c] <= m) a = c; else b = c; }
  return [a, (m - cum[a]) / (cum[b] - cum[a] || 1)];
}

export const RouteLine = L.Path.extend({
  options: { fill: false },
  initialize(r, from, to, options) { L.setOptions(this, options); this._r = r; this._s = shape(r); this._to = spot(r.cum, to); this.from = from; this.to = to; this._from = spot(r.cum, from); },
  setFrom(m) { this.from = Math.min(this.to, Math.max(0, m)); this._from = spot(this._r.cum, this.from); },
  at([i, f]) { const { x, y, len } = this._s; return [x[i] + (x[i + 1] - x[i]) * f, y[i] + (y[i + 1] - y[i]) * f, len[i] + (len[i + 1] - len[i]) * f]; },
  _project() {
    const o = this._map.getPixelOrigin(); this._k = 256 * 2 ** this._map._zoom; this._ox = o.x; this._oy = o.y;
    if (!this._box) { const { x, y } = this._s; let a = 2, b = 2, c = -2, d = -2; for (let i = this._from[0]; i <= Math.min(this._s.n - 1, this._to[0] + 1); i++) { if (x[i] < a) a = x[i]; if (x[i] > c) c = x[i]; if (y[i] < b) b = y[i]; if (y[i] > d) d = y[i]; } this._box = [a, b, c, d]; }
    const [a, b, c, d] = this._box, k = this._k, w = this.options.weight / 2 + 2; this._pxBounds = L.bounds([a * k - o.x - w, b * k - o.y - w], [c * k - o.x + w, d * k - o.y + w]);
  },
  _update() { if (this._map) this._updatePath(); },
  /** Jedes Stück, das den Rahmen b (Bildpunkte) berührt: seg(x0, y0, x1, y1, neu, Länge bis x0) */
  _walk(b, seg) {
    if (this.from >= this.to || this._s.n < 2) return;
    const { x, y, len } = this._s, k = this._k, ox = this._ox, oy = this._oy, w = this.options.weight / 2 + 2, L0 = b.min.x - w, T = b.min.y - w, R = b.max.x + w, B = b.max.y + w;
    const side = (X, Y) => (X < L0 ? 1 : X > R ? 2 : 0) | (Y < T ? 4 : Y > B ? 8 : 0);
    const last = this._to[0] + 1, q = this.at(this._from), z = this.at(this._to); let px = q[0] * k - ox, py = q[1] * k - oy, pl = q[2], ps = side(px, py), down = false;
    for (let i = this._from[0] + 1; i <= last; i++) {
      const end = i === last, X = (end ? z[0] : x[i]) * k - ox, Y = (end ? z[1] : y[i]) * k - oy;
      if (!end && Math.abs(X - px) < 1 && Math.abs(Y - py) < 1) continue;   // weit draußen: dicht liegende Punkte überspringen
      const s = side(X, Y); if (ps & s) down = false; else { seg(px, py, X, Y, !down, pl); down = true; }
      px = X; py = Y; ps = s; pl = end ? z[2] : len[i];
    }
  },
  _updatePath() {
    const rd = this._renderer, c = rd._ctx, o = this.options; if (!rd._drawing) return;
    const dash = o._dashArray?.length ? o._dashArray : null, k = this._k; let open = false;
    this._walk(rd._redrawBounds || rd._bounds, (x0, y0, x1, y1, fresh, l0) => {
      if (fresh) {
        if (dash && open) { rd._fillStroke(c, this); open = false; }
        if (!open) c.beginPath(); if (dash) c.lineDashOffset = l0 * k;   // Striche hängen an der Straße, nicht am Linienanfang
        c.moveTo(x0, y0); open = true;
      }
      c.lineTo(x1, y1);
    });
    if (open) rd._fillStroke(c, this); if (dash) c.lineDashOffset = 0;
  },
  _containsPoint(p) {
    if (!this._pxBounds?.contains(p)) return false; const t = this._clickTolerance(); let hit = false;
    this._walk(L.bounds(p.subtract([t, t]), p.add([t, t])), (x0, y0, x1, y1) => { if (!hit && L.LineUtil.pointToSegmentDistance(p, L.point(x0, y0), L.point(x1, y1)) <= t) hit = true; }); return hit;
  },
});

/** Linien einer laufenden Führung: add() zeichnet, cut() lässt alles vor Meter m verschwinden */
export function createTrail(map, layer) {
  let r = null, at = 0, lines = [];
  return {
    /** Neue Strecke; m = schon gefahren */
    start(route, m = 0) { r = route; at = Math.max(0, m); lines = []; },
    add(from, to, style) { const l = new RouteLine(r, Math.max(from, Math.min(to, at)), to, { interactive: false, ...style }); l._first = from; lines.push(l); l.addTo(layer); return l; },
    stop() { r = null; lines = []; },
    at: () => at, on: (route) => !!r && r === route,
    cut(route, m) {
      if (!r || r !== route || !lines.length || !(m >= 0)) return;
      const k = 256 * 2 ** map._zoom, px = 40075016.7 * Math.cos(r.pts[0][0] * RAD) / k, d = m - at;   // px: Meter je Bildpunkt
      if (Math.abs(d) < STEP_PX * px || (d < 0 && d > -BACK_M)) return;   // zu wenig, um es zu sehen; zurück nur, wenn man wirklich umgekehrt ist
      const lo = Math.min(at, m), hi = Math.max(at, m), dirty = new Map(); at = m;
      for (const l of lines) {
        if (l._first >= hi || l.to <= lo) continue;
        const a = Math.max(lo, l._first), b = Math.min(hi, l.to); l.setFrom(Math.max(m, l._first)); if (d < 0) l._box = null;
        if (!l._map) continue; if (d < 0) l._project();
        const rd = l._renderer, o = map.getPixelOrigin(), w = l.options.weight / 2 + 2, box = dirty.get(rd) || L.bounds([]), s = l._s, p = spot(r.cum, a), q = spot(r.cum, b);
        const put = (x, y) => { x = x * k - o.x; y = y * k - o.y; box.extend([x - w, y - w]); box.extend([x + w, y + w]); };
        for (const e of [l.at(p), l.at(q)]) put(e[0], e[1]); for (let i = p[0] + 1; i <= q[0]; i++) put(s.x[i], s.y[i]);
        dirty.set(rd, box);
      }
      for (const [rd, box] of dirty) { rd._redrawBounds = (rd._redrawBounds || L.bounds([])); rd._redrawBounds.extend(box.min); rd._redrawBounds.extend(box.max); rd._redrawRequest = rd._redrawRequest || L.Util.requestAnimFrame(rd._redraw, rd); }
    },
  };
}
