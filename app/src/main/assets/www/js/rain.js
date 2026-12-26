// Regenradar des Deutschen Wetterdienstes mit Vorhersage: eine Stunde zurück bis knapp zwei Stunden voraus, 1 km genau.
// Die Daten kommen über Bright Sky als Zahlenraster. Nah dran reicht eine Anfrage für alle Zeitpunkte der Umgebung (rund 20 KB),
// weit draußen wird je Viertelstunde ganz Deutschland geholt. Verschieben, Zoomen und der Regler zeichnen nur noch daraus.
// Wird erst geladen, wenn die Ebene an ist.
import { ic } from './icons.js';
import { httpJson } from './net.js';
import { oops } from './errlog.js';

const API = 'https://api.brightsky.dev/radar?format=compressed', MIN = 60000, SLOT = 5 * MIN, ROWS = 1200, COLS = 1100, RAD = Math.PI / 180;
// ---------------------------------------------------------------------------
// Raster „DE1200“: polar-stereografische Projektion auf dem Erdellipsoid, ein Punkt je Kilometer
const A = 6378137, E = Math.sqrt(1 - (6356752.314140356 / A) ** 2), CX = 543.196835217764, CY = -3622.588861931;
const tau = (p) => Math.tan(Math.PI / 4 - p / 2) / ((1 - E * Math.sin(p)) / (1 + E * Math.sin(p))) ** (E / 2);
const K = A / 1000 * Math.cos(60 * RAD) / Math.sqrt(1 - (E * Math.sin(60 * RAD)) ** 2) / tau(60 * RAD);
const rho = (lat) => K * tau(lat * RAD);
/** Ort → [Spalte, Zeile] im Raster (ganze Zahl = Mitte eines Punktes) */
export const toGrid = (lat, lon) => { const r = rho(lat), l = (lon - 10) * RAD; return [r * Math.sin(l) + CX, r * Math.cos(l) + CY]; };

// ---------------------------------------------------------------------------
// Stärke: Rohwert (1/100 mm in 5 Minuten) → Stufe 0–255, logarithmisch, damit leichter Regen genauso gut zu sehen ist wie starker
const LEVEL = new Uint8Array(65536); for (let v = 1; v < 65536; v++) LEVEL[v] = Math.min(255, Math.round(24 * Math.log2(1 + v)));
const mmh = (lv) => (2 ** (lv / 24) - 1) * 0.12, WET = 24;   // 24 = kleinster gemeldeter Wert, rund 0,1 mm je Stunde
const STOPS = [[0.05, 90, 200, 255, 0], [0.12, 84, 190, 250, 215], [0.5, 40, 150, 240, 235], [1.2, 24, 104, 220, 245], [2.5, 20, 60, 165, 255], [5, 255, 226, 74, 255], [10, 255, 171, 46, 255], [20, 244, 81, 44, 255], [50, 195, 18, 107, 255], [100, 122, 31, 184, 255]];
const COLOR = new Uint32Array(256);
for (let i = 1; i < 256; i++) {
  const m = mmh(i); let j = STOPS.findIndex((s) => s[0] > m); if (j < 0) j = STOPS.length;
  const a = STOPS[Math.max(0, j - 1)], b = STOPS[Math.min(STOPS.length - 1, j)], f = a === b ? 0 : Math.max(0, (Math.log(m) - Math.log(a[0])) / (Math.log(b[0]) - Math.log(a[0]))), c = [1, 2, 3, 4].map((k) => Math.round(a[k] + (b[k] - a[k]) * f));
  COLOR[i] = (c[3] << 24 | c[2] << 16 | c[1] << 8 | c[0]) >>> 0;
}
export const strength = (lv) => { const m = mmh(lv); return lv < WET ? '' : m < 2.5 ? 'leicht' : m < 10 ? 'mäßig' : m < 50 ? 'stark' : 'sehr stark'; };

/** Antwort von Bright Sky (Base64, gepackt) → Stufen je Rasterpunkt */
export async function unpack(b64) {
  const s = atob(b64), z = new Uint8Array(s.length); for (let i = 0; i < z.length; i++) z[i] = s.charCodeAt(i);
  const raw = new Uint16Array(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()), out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) if (raw[i]) out[i] = LEVEL[raw[i]];
  return out;
}
const FULL = { t: 0, l: 0, b: ROWS - 1, r: COLS - 1, full: true };
/** Ausschnitt für diese Kartengrenzen { s, w, n, e }: mit Rand, auf 50 km gerundet; große Ausschnitte: ganz Deutschland */
export function regionOf(v) {
  const p = [[v.s, v.w], [v.s, v.e], [v.n, v.w], [v.n, v.e], [v.n, (v.w + v.e) / 2], [v.s, (v.w + v.e) / 2]].map(([a, o]) => toGrid(a, o)), x = p.map((q) => q[0]), y = p.map((q) => q[1]);
  const pad = Math.max(40, (Math.max(...x) - Math.min(...x)) * 0.4), cut = (q, d, max) => Math.min(max, Math.max(0, d(q / 50) * 50));
  const g = { l: cut(Math.min(...x) - pad, Math.floor, COLS - 51), r: cut(Math.max(...x) + pad, Math.ceil, COLS - 1), t: cut(Math.min(...y) - pad, Math.floor, ROWS - 51), b: cut(Math.max(...y) + pad, Math.ceil, ROWS - 1), full: false };
  return (g.r - g.l) * (g.b - g.t) > 260000 || g.r <= g.l || g.b <= g.t ? FULL : g;
}
/** Deckt der geladene Ausschnitt die sichtbare Karte ab (soweit es dort überhaupt Radar gibt)? */
export function covers(g, v) {
  if (g.full) return true;
  return [[v.s, v.w], [v.s, v.e], [v.n, v.w], [v.n, v.e]].every(([a, o]) => { const [x, y] = toGrid(a, o); return (x >= g.l || g.l <= 0) && (x <= g.r || g.r >= COLS - 1) && (y >= g.t || g.t <= 0) && (y <= g.b || g.b >= ROWS - 1); });
}
/** Zeitpunkte für den Regler, von −60 bis +105 Minuten: Umgebung alle 5 Minuten, ganz Deutschland alle 15 (und jetzt) */
export function timesAt(now, full) {
  const cur = Math.floor(now / SLOT) * SLOT, step = full ? 3 * SLOT : SLOT, out = [];
  for (let t = Math.ceil((cur - 60 * MIN) / step) * step; t <= cur + 105 * MIN; t += step) out.push(t);
  if (!out.includes(cur)) out.push(cur);
  return { cur, all: out.sort((a, b) => a - b) };
}
const HM = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
/** Verlauf an einem Ort in Worten. series: [[Zeit, Stufe], …] ab jetzt; kurze Aussetzer (nur ein Zeitpunkt) zählen nicht */
export function outlook(series) {
  if (series.length < 2) return '';
  const w = series.map(([, v]) => v >= WET), wet = w[0], i = w.findIndex((x, k) => x !== wet && (k === w.length - 1 || w[k + 1] !== wet)), end = HM.format(series[series.length - 1][0]);
  if (wet) return i > 0 ? `Niederschlag bis etwa ${HM.format(series[i][0])}` : `Niederschlag bis mindestens ${end}`;
  if (i < 0) return `trocken bis mindestens ${end}`;
  return `Niederschlag ab etwa ${HM.format(series[i][0])} (${strength(Math.max(...series.slice(i).map((x) => x[1])))})`;
}

/** Eine Kachel (n × n Punkte) aus dem Raster zeichnen: d = Stufen, g = Ausschnitt. Gibt zurück, ob dort etwas zu sehen ist */
export function shade(px, n, geo, d, g) {
  const { sin, cos, r } = geo, w = g.r - g.l + 1, h = g.b - g.t + 1; let any = false;
  for (let i = 0, o = 0; i < n; i++) {
    const q = r[i];
    for (let j = 0; j < n; j++, o++) {
      const x = q * sin[j] + CX - g.l, y = q * cos[j] + CY - g.t, x0 = x | 0, y0 = y | 0;
      if (x < 0 || y < 0 || x0 >= w - 1 || y0 >= h - 1) { px[o] = 0; continue; }
      const k = y0 * w + x0, a = d[k], b = d[k + 1], c = d[k + w], e = d[k + w + 1];
      if (!(a | b | c | e)) { px[o] = 0; continue; }
      const fx = x - x0, fy = y - y0, v = COLOR[(a + (b - a) * fx) * (1 - fy) + (c + (e - c) * fx) * fy | 0]; px[o] = v; if (v) any = true;
    }
  }
  return any;
}
export function tileGeo(c, n) {
  const N = 2 ** c.z, sin = new Float64Array(n), cos = new Float64Array(n), r = new Float64Array(n);
  for (let j = 0; j < n; j++) { const l = ((c.x + (j + 0.5) / n) / N * 360 - 190) * RAD; sin[j] = Math.sin(l); cos[j] = Math.cos(l); r[j] = rho(Math.atan(Math.sinh(Math.PI * (1 - 2 * (c.y + (j + 0.5) / n) / N))) / RAD); }
  return { sin, cos, r };
}

/** ctx: { L, map, spot() → { lat, lon, me }, failed(Fehler), ok() }. Rückgabe: { show(), hide(), drop(), moved() } */
export function createRain({ L, map, spot, failed, ok }) {
  let area = null, frames = new Map();             // geladener Ausschnitt; Zeitpunkt → { d: Stufen, at: geladen um, g: ihr Ausschnitt }
  let layer = null, bar = null, on = false, open = false, playing = 0, tick = 0, sel = null, drawn = null, run = 0, moveT = 0, busy = null;   // busy = Ausschnitt, der gerade geholt wird
  const buf = {};                                  // ein ImageData je Kachelgröße
  const T = L.GridLayer.extend({
    createTile(c) {
      // nah dran ist ein Rasterpunkt viele Bildpunkte groß: halbe Auflösung genügt und kostet ein Viertel
      const el = document.createElement('canvas'), n = c.z >= 9 ? 128 : 256; el.width = el.height = n; el._geo = tileGeo(c, n); this.draw(el); return el;
    },
    draw(el) {
      const n = el.width, g = el.getContext('2d'); if (!drawn) return;
      const b = buf[n] ??= (() => { const img = new ImageData(n, n); return { img, px: new Uint32Array(img.data.buffer) }; })();
      const any = shade(b.px, n, el._geo, drawn.d, drawn.g);
      if (any) g.putImageData(b.img, 0, 0); else if (el._any) g.clearRect(0, 0, n, n);
      el._any = any;
    },
  });
  const view = () => { const b = map.getBounds(); return { s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() }; };
  const times = () => timesAt(Date.now(), !area || area.full);
  const pick = () => (sel == null ? times().cur : sel);
  const nearest = (t) => { let best = null; for (const k of frames.keys()) if (best == null || Math.abs(k - t) < Math.abs(best - t)) best = k; return best; };
  async function get(from, to, g) {
    const iso = (t) => new Date(t).toISOString().slice(0, 16), j = await httpJson(`${API}&date=${iso(from)}&last_date=${iso(to)}${g.full ? '' : `&bbox=${g.t},${g.l},${g.b},${g.r}`}`, { timeoutMs: 20000 });
    const out = [], size = (g.r - g.l + 1) * (g.b - g.t + 1);
    for (const x of Array.isArray(j?.radar) ? j.radar : []) {
      const t = Date.parse(x?.timestamp); if (!(t >= from && t <= to) || typeof x.precipitation_5 !== 'string') continue;
      const d = await unpack(x.precipitation_5); if (d.length === size) out.push([t, d]);
    }
    if (!out.length) throw new Error('keine Radardaten');
    return out;
  }
  // Gewählten Zeitpunkt zeichnen; ist er noch nicht da, bleibt das bisherige Bild stehen
  function paint() {
    const f = frames.get(pick());
    if (f && drawn !== f) { drawn = f; if (layer) for (const k in layer._tiles) layer.draw(layer._tiles[k].el); }
    label();
  }
  const text = (t) => { const m = Math.round((t - times().cur) / MIN); return m === 0 ? 'jetzt' : m > 0 ? `in ${m} min` : `vor ${-m} min`; };
  function label() {
    if (!bar) return;
    const t = pick(), { cur, all } = times();
    bar.querySelector('.rt').textContent = HM.format(t); bar.querySelector('.rs').textContent = frames.has(t) ? text(t) : 'lädt …';
    if (!open) return;
    const r = bar.querySelector('input'), i = all.indexOf(t); r.max = all.length - 1; if (i >= 0) r.value = i; r.setAttribute('aria-valuetext', `${HM.format(t)}, ${text(t)}`);
    const p = spot(), ahead = all.filter((x) => x >= cur), [x, y] = toGrid(p.lat, p.lon).map(Math.round), inside = area && x >= area.l && x <= area.r && y >= area.t && y <= area.b;
    // Fehlt nur der allerletzte Zeitpunkt (die Vorhersage reicht je nach Stand etwas kürzer), gilt der Rest trotzdem
    const known = ahead.filter((z) => frames.has(z)), k = inside && known.length >= ahead.length - 2 ? (y - area.t) * (area.r - area.l + 1) + x - area.l : -1;
    bar.querySelector('.rh').textContent = area && !inside ? 'Vorhersage nur für Deutschland und Umgebung' : k < 0 ? 'Vorhersage wird geladen …' : `${p.me ? 'Bei dir' : 'Hier'}: ${outlook(known.map((z) => [z, frames.get(z).d[k]]))}`;
    size();
  }
  /** Fehlendes laden: zugeklappt nur den jetzigen Stand, aufgeklappt alle Zeitpunkte */
  async function load() {
    const v = view(), my = ++run, now = Date.now(); let g = area && covers(area, v) ? area : regionOf(v), have = g === area ? frames : new Map();
    // Gemessenes bleibt gültig, Vorhergesagtes wird nach 9 Minuten neu geholt
    const missing = () => (open ? timesAt(now, g.full).all : [cur]).filter((t) => { const f = have.get(t); return !f || (t > f.at - 10 * MIN && now - f.at > 9 * MIN); });
    const { cur } = timesAt(now, true); let need = missing();
    // Wieder nah dran und ohnehin etwas zu holen: die Umgebung genügt (weniger Daten, dafür alle 5 Minuten)
    if (need.length && g.full) { const near = regionOf(v); if (!near.full) { g = near; have = new Map(); need = missing(); } }
    busy = null; if (!need.length) { paint(); ok(); return; }
    busy = g;
    // Neuer Ausschnitt: das alte Bild bleibt stehen, bis der erste neue Zeitpunkt da ist
    const take = (list) => {
      if (my !== run || !on) return;
      if (area !== g || frames !== have) { area = g; frames = have; }
      for (const [t, d] of list) frames.set(t, { d, at: Date.now(), g });
      const range = times().all; for (const t of [...frames.keys()]) if (t < range[0] - SLOT || t > range[range.length - 1]) frames.delete(t);
      if (sel != null && !range.includes(sel)) { sel = range.reduce((a, b) => (Math.abs(b - sel) < Math.abs(a - sel) ? b : a)); if (sel === cur) sel = null; }   // andere Schrittweite: nächster Zeitpunkt
      if (!frames.has(pick()) && sel == null) { const n = nearest(cur); if (n != null && Math.abs(n - cur) <= 2 * SLOT) frames.set(cur, frames.get(n)); }
      paint(); ok();
    };
    // Der jetzige Stand zuerst; danach der Rest: in der Umgebung mit einer Anfrage, bei ganz Deutschland je Zeitpunkt eine, höchstens drei zugleich
    const jobs = g.full ? need.sort((a, b) => Math.abs(a - cur) - Math.abs(b - cur) || b - a).map((t) => [t, t]) : [[need[0], need[need.length - 1]]];
    let bad = null, good = 0;
    const work = async () => { for (let j; my === run && on && (j = jobs.shift());) { try { take(await get(j[0], j[1], g)); good++; } catch (e) { oops(e); bad = e; } } };
    // Der neueste Zeitpunkt fehlt manchmal noch: dann den vorigen nehmen
    if (!open && !g.full) jobs[0][0] = cur - SLOT;
    await Promise.all([work(), work(), work()]);
    if (my === run && on && bad && !good && !frames.has(cur)) {
      try { take(await get(cur - 2 * SLOT, cur, g)); } catch (e) { oops(e); if (my === run && on) failed(e); }
    }
    if (my === run) busy = null;
  }
  function play(go) {
    clearInterval(playing); playing = 0;
    if (go) playing = setInterval(() => {
      if (document.hidden || document.body.classList.contains('nav-on')) { play(false); return; }
      const have = times().all.filter((t) => frames.has(t)); if (have.length < 2) return;
      sel = have[(have.indexOf(pick()) + 1) % have.length]; paint();
    }, area?.full ? 550 : 220);
    const b = bar?.querySelector('.rp'); if (b) { b.innerHTML = ic(go ? 'pause' : 'play', 'ic'); b.setAttribute('aria-label', go ? 'Anhalten' : 'Verlauf abspielen'); }
  }
  const size = () => { if (bar?.isConnected) document.documentElement.style.setProperty('--rainh', bar.offsetHeight + 'px'); };
  function expand(v) {
    open = v; if (!v) { play(false); sel = null; }
    bar.classList.toggle('open', v); bar.querySelector('.rb').setAttribute('aria-expanded', String(v)); paint(); size(); if (v) load().catch(($e) => { oops($e); });
  }
  function build() {
    bar = document.createElement('div'); bar.id = 'rainBar';
    bar.innerHTML = `<button type="button" class="rb" aria-expanded="false" aria-label="Regen: Zeit wählen">${ic('cloud-rain', 'ic')}<b class="rt"></b><small class="rs"></small></button>
      <div class="rx"><button type="button" class="rp" aria-label="Verlauf abspielen">${ic('play', 'ic')}</button><input type="range" min="0" max="33" step="1" value="0" aria-label="Zeitpunkt"></div><div class="rh"></div>`;
    bar.querySelector('.rb').onclick = () => expand(!open);
    bar.querySelector('.rp').onclick = () => play(!playing);
    bar.querySelector('input').oninput = (e) => { play(false); const { cur, all } = times(), t = all[+e.target.value]; sel = t === cur ? null : t; paint(); };
  }
  // Alle fünf Minuten gibt es ein neues Bild; nach der Rückkehr in die App gleich nachsehen
  let slot = 0;
  const beat = () => { if (document.hidden) return; const c = times().cur; if (c !== slot) { slot = c; load().catch(($e) => { oops($e); }); } label(); };
  return {
    show() {
      if (on) return;
      on = true; if (!bar) build();
      layer ??= new T({ opacity: 0.8, minZoom: 5, maxZoom: 20, zIndex: 5, updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 1, bounds: L.latLngBounds([[45.7, 1.5], [55.9, 18.7]]),
        attribution: 'Regenradar: <a href="https://www.dwd.de/copyright">Deutscher Wetterdienst</a> (CC BY 4.0) über Bright Sky' });
      layer.addTo(map); document.body.appendChild(bar); document.body.classList.add('rain-on'); paint(); size(); load().catch(($e) => { oops($e); });
      slot = times().cur; clearInterval(tick); tick = setInterval(beat, 20000); document.addEventListener('visibilitychange', beat);
    },
    hide() {
      if (!on) return;
      on = false; run++; busy = null; clearInterval(tick); document.removeEventListener('visibilitychange', beat); clearTimeout(moveT); play(false); open = false; sel = null; bar.classList.remove('open'); bar.querySelector('.rb').setAttribute('aria-expanded', 'false');
      map.removeLayer(layer); bar.remove(); document.body.classList.remove('rain-on'); document.documentElement.style.removeProperty('--rainh');
    },
    /** Ebene ausgeschaltet: auch den Speicher freigeben */
    drop() { this.hide(); frames = new Map(); area = drawn = null; },
    /** Karte wurde verschoben: Verlässt sie den geladenen Ausschnitt, wird kurz darauf der neue geholt. Ist er schon unterwegs, läuft das Laden weiter */
    moved() { if (!on) return; if (open) label(); clearTimeout(moveT); const g = busy || area; if (!g || !covers(g, view())) moveT = setTimeout(() => { load().catch(($e) => { oops($e); }); }, 400); },
  };
}
/** Gibt es hier deutsches Radar? */
export const inRange = (lat, lon, zoom) => zoom >= 5 && lat > 46.6 && lat < 55.3 && lon > 4.8 && lon < 15.8 && typeof DecompressionStream === 'function';
