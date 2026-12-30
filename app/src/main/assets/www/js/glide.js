// Gleitender Standort: Zwischen zwei GPS-Meldungen fährt der Punkt mit dem letzten Tempo weiter – bei laufender Zielführung genau auf
// der Strecke, sonst in Fahrtrichtung. Kommt die nächste Meldung, wird der kleine Unterschied weich ausgeglichen statt zu springen.
// Die Karte läuft in jedem Bild mit, sodass der Punkt auf dem Bildschirm steht und sich die Straße darunter bewegt.
import { covered, frameLoop } from './loop.js';

const RAD = Math.PI / 180, M_LAT = 111320;
const turn = (a, b) => (((b - a) % 360) + 540) % 360 - 180;
const metres = (a, b) => [(b[1] - a[1]) * M_LAT * Math.cos((a[0] + b[0]) / 2 * RAD), (b[0] - a[0]) * M_LAT];   // Ost, Nord
const shift = (p, e, n) => [p[0] + n / M_LAT, p[1] + e / (M_LAT * Math.cos(p[0] * RAD))];
const AHEAD_S = 2.5;      // ohne neue Meldung höchstens so lange weiterfahren (Tunnel, Stillstand)
const STEPS = [30, 62, 110];   // ms zwischen zwei Bildern
const LOOK_DEG = 4;
const PAN_PX = 90;        // nach so vielen Pixeln Kacheln und Symbole nachladen
const AHEAD_PX = 150;     // so weit in Laufrichtung sind die Kacheln schon da

/** Punkt und Richtung an Stelle m der Strecke; at = zuletzt gefundenes Stück (die Suche beginnt dort) */
export function along(r, m, at = 1) {
  const { cum, pts } = r, z = cum.length - 1; let i = Math.min(Math.max(1, at), z);
  while (i < z && cum[i] < m) i++; while (i > 1 && cum[i - 1] > m) i--;
  const d = cum[i] - cum[i - 1], f = d > 0 ? Math.min(1, Math.max(0, (m - cum[i - 1]) / d)) : 0, a = pts[i - 1], b = pts[i];
  return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], i };
}
/** Fahrtrichtung der Strecke um Stelle m (über etwa 20 m gemittelt, damit kleine Knicke nicht wackeln) */
function courseAt(r, m, i) {
  const a = along(r, Math.max(0, m - 4), i).p, b = along(r, Math.min(r.cum[r.cum.length - 1], m + 16), i).p, [e, n] = metres(a, b);
  return Math.hypot(e, n) < 1 ? null : (Math.atan2(e, n) / RAD + 360) % 360;
}

/**
 * place(latlng, heading|null): Punkt zeichnen; snap(lat, lon, acc): { r, m } auf der Strecke oder null;
 * quick(): alle Symbole sofort aufrecht zeichnen;
 * passed(r, m): der Punkt ist auf Strecke r bei Meter m; want(): gewünschte Stelle auf dem Bildschirm; symbols(): Symbole nach einer Drehung aufrecht zeichnen; busy(): Finger auf der Karte
 */
export function createGlide({ map, place, snap, passed, want, symbols, quick, busy }) {
  let look = null, turned = 0, ownTurn = false, quickAt = 0, quickMs = 0;   // look: Blickrichtung laut Kompass
  let path = null, last = null, shown = null, m = 0, seg = 1, em = 0, off = [0, 0], head = null, ts = 0, gap = STEPS[0], cam = null, camOff = null, goal = null, next = null, wantAt = 0, moved = 0, rotating = false, drawn = 0, drawnAt = 0, cost = 0, wait = 0, late = 0, waitAt = 0, calm = 15000;
  // Kacheln am Rand: way = Weg der Kartenmitte seit dem letzten Laden, dirv = Laufrichtung, room = damals vorausgeladen, half = halbe Bildgröße damals (alles in Kartenpixeln, Norden oben)
  let way = [0, 0], dirv = [0, 0], room = [0, 0], half = null, ahead = null, own = false, fillAt = 0;
  const dpr = () => window.devicePixelRatio || 1;
  const still = () => !path || path.v === 0;
  // Schnell genug, dass die Bewegung die Richtung bestimmt. Wer geht, schaut nicht immer dorthin: Da zählt der Kompass, wenn es einen gibt
  const fast = () => path.v > (look == null ? 1.5 : 2.5);
  const lead = (t) => path.v * Math.min(AHEAD_S, Math.max(0, (t - path.t) / 1000));

  function fix(c) {
    const t = performance.now(), ll = [c.latitude, c.longitude], acc = c.accuracy || 30;
    let v = Number.isFinite(c.speed) && c.speed >= 0 ? c.speed : null, h = Number.isFinite(c.heading) && (v ?? 0) > 1.5 ? c.heading : null;
    if (last && t - last.t > 300) {
      const [e, n] = metres(last.ll, ll), d = Math.hypot(e, n), dt = (t - last.t) / 1000;
      if (v == null && dt < 6) v = d < 1.5 ? 0 : Math.min(90, d / dt);
      if (h == null && d > 4 && dt < 6) h = (Math.atan2(e, n) / RAD + 360) % 360;
    }
    if (last && last.ll[0] === ll[0] && last.ll[1] === ll[1] && t - last.t < 4000 && v == null) return;
    last = { ll, t };
    const known = Number.isFinite(c.speed); v = v == null || v < 0.6 ? 0 : v;
    const s = snap(ll[0], ll[1], acc), old = path, was = shown;
    if (s) {
      const same = old?.r === s.r;
      path = { r: s.r, m: s.m, v, t };
      if (same && v === 0 && Math.abs(m - s.m) < 15) { path.m = m; em = 0; }                      // steht: nicht mit dem GPS-Rauschen wandern
      else if (same) { em = m - s.m; if (Math.abs(em) > 150) em = 0; }
      else { seg = 1; const a = along(s.r, s.m); seg = a.i; m = s.m; em = 0; off = was ? metres(a.p, was) : [0, 0]; if (Math.hypot(...off) > 150) { off = [0, 0]; camOff = null; } }
    } else {
      const d = was ? metres(ll, was) : [0, 0], gap = Math.hypot(...d);
      if (v === 0 && known && was && gap < 10) path = { ll: was, v: 0, h: head, t }, off = [0, 0];
      else { path = { ll, v: h == null || v < 2 ? 0 : v, h, t }; off = gap > 150 ? [0, 0] : d; if (gap > 150) camOff = null; }   // weiter Sprung (erste genaue Ortung, Tunnel): der Punkt springt, die Karte rückt weich nach
    }
    kick();
  }
  /** follow: Karte mitführen; rotate: in Fahrtrichtung drehen, mit look im Stehen und Gehen in Blickrichtung; null = nichts davon */
  function camera(o) {
    if (o && !cam) { camOff = goal = null; moved = 0; dirv = [0, 0]; drawn = map.getBearing?.() || 0; }
    cam = o; if (o) kick();
  }
  // Wie map.setBearing, aber ohne den Ursprung der Ebene neu zu berechnen: der ändert sich beim Drehen um die Mitte nur um Rundungsfehler,
  // die Bibliothek würde deswegen jedoch in jedem Bild alle Symbole neu zeichnen. So dreht der Grafikchip die fertigen Bilder.
  function turnTo(b) {
    if (map.getPitch?.()) { map.setBearing(b); return; }
    const n = map._getPixelCenter(), w = (((b % 360) + 360) % 360) * RAD, s = map._getRotatePanePos().rotateFrom(-map._bearing, n);
    map._pivot = n; map._bearing = w; map._rotatePanePos = s.rotateFrom(w, n); L.DomUtil.setPosition(map._rotatePane, s, w, n); delete map._lastCenter; ownTurn = true; map.fire('rotate'); ownTurn = false;
  }
  /** Neue Blickrichtung (Grad, null = kein Kompass): dreht die Karte erst ab ein paar Grad, sonst wackelte sie mit der Hand */
  function setLook(h) {
    look = h; if (h != null && cam?.look && cam.rotate && path && !fast() && Math.abs(turn(map.getBearing(), (360 - h) % 360)) > LOOK_DEG) kick();
  }
  const loop = frameLoop(frame);
  function kick() { if (!loop.on && !document.hidden) { ts = 0; gap = STEPS[wait]; loop.start(); } }

  function frame(t) {
    if (!path || document.hidden) return undefined;
    if (ts && t - ts < 11) return 0;   // Bildschirme mit 90 oder 120 Hz: 60 Bilder genügen
    // Kommt das Handy nicht hinterher (langsam oder heiß), weniger Bilder zeichnen: gleichmäßig statt stockend, und Tippen bleibt flink
    if (ts && t - ts < 1000) {
      late = late * 0.85 + (t - ts - gap) * 0.15;
      if (wait < 2 && t - waitAt > 2500 && (late > 24 || cost > gap / 2)) { wait++; waitAt = t; late = 12; calm = Math.min(300000, calm * 2); }
      else if (wait && t - waitAt > calm && late < 10 && cost < 6) { wait--; waitAt = t; late = 12; }
    }
    const t0 = performance.now(), dt = ts ? Math.min(0.25, (t - ts) / 1000) : 0.03, soft = gap > 120 ? 0.03 : dt; ts = t;   // soft: Drehungen beginnen auch nach einer langen Pause sanft
    let pos, dir = null;
    if (path.r) {
      em *= Math.exp(-dt / (em > 0 ? 1.8 : 0.9)); if (Math.abs(em) < 0.05) em = 0;
      const q = Math.min(path.r.cum[path.r.cum.length - 1], path.m + lead(t0) + em); m = q < m && m - q < 40 ? m : q;   // nie rückwärts
      const a = along(path.r, m, seg); seg = a.i; pos = a.p; dir = courseAt(path.r, m, seg);
    } else {
      pos = path.ll; const l = lead(t0); if (l && path.h != null) pos = shift(pos, l * Math.sin(path.h * RAD), l * Math.cos(path.h * RAD)); if (path.v) dir = path.h;
    }
    const k = Math.exp(-dt / 0.7); off = [off[0] * k, off[1] * k]; if (Math.hypot(...off) < 0.05) off = [0, 0];
    if (off[0] || off[1]) pos = shift(pos, off[0], off[1]);
    const from = shown; shown = pos; if (dir != null) head = head == null ? dir : (head + turn(head, dir) * (1 - Math.exp(-soft / 0.35)) + 360) % 360;
    const rest = view(soft, dir, t), turns = dir != null && Math.abs(turn(head, dir)) > 1;
    draw(pos); if (path.r) passed(path.r, m);
    cost = cost * 0.9 + (performance.now() - t0) * 0.1;
    if (covered()) return undefined;                                      // Seite über der Karte: ein Bild je Meldung genügt
    if (rest && !em && !off[0] && !off[1] && (still() || (t0 - path.t) / 1000 > AHEAD_S)) { if (cam?.follow) arrived(); return undefined; }   // alles ruht: keine Rechenzeit verbrauchen
    // Langsam (zu Fuß, im Stau, weit herausgezoomt): Unter einem halben Bildpunkt sieht man keinen Unterschied, also entsprechend seltener zeichnen
    const px = from ? Math.hypot(...metres(from, pos)) / (156543 * Math.cos(pos[0] * RAD) / 2 ** map.getZoom()) / dt : 1e3;
    gap = rest && !turns ? Math.max(STEPS[wait], Math.min(200, 400 / px)) : rotating && !wait && cam?.look && !fast() ? 16 : STEPS[wait];
    return gap;
  }
  const free = (ll) => map.project(ll, map.getZoom())._subtract(map.getPixelOrigin());   // ohne Runden auf ganze Pixel
  function draw(pos) { place(pos, fast() ? head : null, (el) => { let q = free(pos); if (map._rotate) q = map.rotatedPointToMapPanePoint(q); const d = dpr(); q.x = Math.round(q.x * d) / d; q.y = Math.round(q.y * d) / d; L.DomUtil.setPosition(el, q); }); }

  // Karte mitführen; true = nichts mehr zu tun
  function view(dt, dir, t) {
    if (!cam?.follow || busy() || map._animatingZoom || map._panAnim?._inProgress) { camOff = null; return !cam?.follow; }
    let rest = true;
    const eye = cam.look && !fast() ? look : null, aim = !cam.rotate || !map.setBearing ? null : eye ?? (dir != null && path.v > (cam.min || 0) ? head : null);
    if (aim == null) rotating = false;
    else if (eye != null) {
      // Kompass: zügig folgen und die Symbole in jedem Bild aufrecht halten (höchstens ein Fünftel der Zeit dafür)
      const b = map.getBearing(), d = turn(b, (360 - aim) % 360);
      if (Math.abs(d) > (rotating ? 0.3 : LOOK_DEG)) {
        const k = d * (1 - Math.exp(-dt / 0.2)), t1 = performance.now(); rotating = true; rest = false; turned += Math.abs(k); turnTo(b + k);
        if (t1 - quickAt > quickMs * 5) { quick(); quickMs = performance.now() - t1; quickAt = t1; }
        drawn = map.getBearing(); drawnAt = t1;
      } else { rotating = false; if (turned > 20) { turned = 0; settle(); } }   // an den Rändern ist Neues zu sehen: nachladen
    } else {
      const b = map.getBearing(), d = turn(b, (360 - aim) % 360);
      if (Math.abs(d) > (rotating ? 0.3 : 3)) { rotating = true; rest = false; turnTo(b + d * (1 - Math.exp(-dt / 0.45))); } else rotating = false;
      // Symbole kippen mit der Karte: bei größeren Drehungen zwischendurch wieder aufrecht zeichnen
      if (Math.abs(turn(drawn, map.getBearing())) > 18 && performance.now() - drawnAt > 400) { drawn = map.getBearing(); drawnAt = performance.now(); symbols(); }
    }
    let c = free(shown); if (map._rotate) c = map.rotatedPointToMapPanePoint(c); c = c.add(map._getMapPanePos());
    if (!goal || t - wantAt > 300) { wantAt = t; next = want(cam); }
    const w = next, d = c.subtract(w);
    if (camOff && goal) camOff = camOff.add(goal).subtract(w);   // Leiste wurde höher oder niedriger: weich nachrücken
    goal = w;
    if (!camOff) camOff = Math.hypot(d.x, d.y) > 2500 ? L.point(0, 0) : d; else { const k = Math.exp(-dt / 0.6); camOff = camOff.multiplyBy(k); }
    if (Math.hypot(camOff.x, camOff.y) < 0.4) camOff = L.point(0, 0); else rest = false;
    const go = d.subtract(camOff), q = dpr(); go.x = Math.round(go.x * q) / q; go.y = Math.round(go.y * q) / q;
    if (go.x || go.y) {
      map._rawPanBy(go); moved += Math.hypot(go.x, go.y); map.fire('glide');   // leises Nachrücken: „move“ gibt es erst nach einem ganzen Stück
      const a = map._bearing || 0, x = go.x * Math.cos(a) + go.y * Math.sin(a), y = go.y * Math.cos(a) - go.x * Math.sin(a); way = [way[0] + x, way[1] + y]; dirv = [dirv[0] * 0.9 + x, dirv[1] * 0.9 + y];
    }
    if (moved > PAN_PX) settle(); else if (t - fillAt > 150 && open() > 4) fill();
    return rest;
  }
  /** Halbe Breite und Höhe des Kartenausschnitts, um die Drehung erweitert */
  function halves() { const s = map.getSize(), a = map._bearing || 0, c = Math.abs(Math.cos(a)), n = Math.abs(Math.sin(a)); return [(s.x * c + s.y * n) / 2, (s.x * n + s.y * c) / 2]; }
  /** Wie viele Pixel am Rand sind noch ohne Kacheln? */
  function open() {
    if (!half) return 1e3; const h = halves(); let o = 0;
    for (const i of [0, 1]) o = Math.max(o, way[i] + h[i] - half[i] - Math.max(0, room[i]), half[i] * -1 + Math.min(0, room[i]) - way[i] + h[i]);
    return o;
  }
  function loaded(v) { way = [0, 0]; room = v; half = halves(); }
  /** Laden, in Laufrichtung ein Stück voraus */
  function load(run, far = AHEAD_PX) { const l = Math.hypot(...dirv), v = l > 0.5 ? [dirv[0] / l * far, dirv[1] / l * far] : [0, 0]; ahead = v; own = true; try { run(); } finally { ahead = null; own = false; } loaded(v); fillAt = ts; }
  function settle() { moved = 0; load(() => map.fire('move').fire('moveend')); }
  function fill(far) { load(() => map.eachLayer((l) => { if (l instanceof L.GridLayer && l._map) l._onMoveEnd(); }), far); }
  /** Die Karte steht: nichts bleibt am Rand offen */
  function arrived() { if (moved > 12) settle(); else if (open() > 0.4) fill(0); dirv = [0, 0]; }
  const tiled = L.GridLayer.prototype._getTiledPixelBounds;
  L.GridLayer.prototype._getTiledPixelBounds = function (c) {
    const b = tiled.call(this, c); if (!ahead || this._map !== map) return b;
    const v = L.point(ahead).divideBy(map.getZoomScale(map.getZoom(), this._tileZoom)); return L.bounds(b.min, b.max).extend(b.min.add(v)).extend(b.max.add(v));
  };
  map.on('moveend zoomend viewreset resize', () => { if (!own) loaded([0, 0]); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && path) { path.t = Math.max(path.t, performance.now() - 1000); kick(); } });
  // Nach Zoom oder Drehen zeichnet Leaflet den Punkt auf ganze Pixel gerundet
  map.on('zoomend viewreset resize', () => { camOff = null; if (path) kick(); });
  // Dreht jemand anderes die Karte (Nordpfeil), bleibt der Punkt trotzdem an seiner Stelle auf dem Bildschirm
  map.on('rotate', () => { if (!ownTurn && cam && path) kick(); });
  return { fix, camera, kick, look: setLook, reset() { path = last = shown = null; head = null; off = [0, 0]; em = 0; }, driving: () => !!path && fast() && head != null, on: (r) => !!path && path.r === r, shown: () => shown, state: () => ({ m, em, off, head, v: path?.v, cost, wait, raf: loop.on }) };
}
