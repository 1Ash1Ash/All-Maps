// Kartensymbole: farbige Plakette mit einfarbigem Linien-Piktogramm (Lucide),
// auf Canvas gezeichnet (schnell auch bei Tausenden Punkten). Bilder werden pro Symbol zwischengespeichert.
import { ICON_PATHS } from './iconset.js';
import { brandOf, drawBrand, isBrand, setLogos, shownGlyph } from './brands.js';

const DPR = Math.min(3, window.devicePixelRatio || 1);
const cache = new Map();
let made = 0;       // so viele Bilder wurden bisher gemalt
let cacheGen = 0;   // erhöht sich, wenn sich das Aussehen ändert → Bild-Zwischenspeicher der Marker ungültig
const pathCache = new Map();

export const iconName = (n) => (n && (ICON_PATHS[n] || isBrand(n)) ? n : 'map-pin');

function paths2d(name) {
  let p = pathCache.get(name);
  if (!p) { p = ICON_PATHS[iconName(name)].map((d) => new Path2D(d)); pathCache.set(name, p); }
  return p;
}

// Ampel: rot, gelb, grün leuchten (sonst sind alle Piktogramme einfarbig)
const LAMPS = ['', '#ff4d4d', '#ffd23f', '#2ee06f'];
function strokeGlyph(g, glyph) {
  const lamps = glyph === 'traffic-light';
  paths2d(glyph).forEach((p, i) => { if (lamps && i) { g.fillStyle = LAMPS[i]; g.fill(p); } else g.stroke(p); });
}
// Inline-SVG für Menüs, Listen, Schnellleiste (Farbe über currentColor)
export function ic(name, cls = 'ic') {
  name = shownGlyph(name);
  if (isBrand(name)) return `<img class="${cls} brand-ic" src="${brandUrl(name)}" alt="" aria-hidden="true">`;
  return `<svg viewBox="0 0 24 24" class="${cls}" aria-hidden="true">${ICON_PATHS[iconName(name)].map((d, i) => `<path d="${d}"${name === 'traffic-light' && i ? ` style="fill:${LAMPS[i]};stroke:none"` : ''}/>`).join('')}</svg>`;
}

// Schild einer Ladenkette als Bild für Listen und Details (gleiches Aussehen wie auf der Karte)
const brandUrls = new Map();
function brandUrl(name) { let u = brandUrls.get(name); if (!u) { u = iconImage(name, '#666', 40).toDataURL(); brandUrls.set(name, u); } return u; }

// Design „Neon Style“: dunkle Plakette mit abgeschrägten Ecken, Rand + Piktogramm in Ebenenfarbe, Leuchtrand
let neon = false;
export const NEON = { plate: 'rgba(7,8,10,.94)', mark: '#FCEE0A', live: '#FF3B4E', ink: '#E8E6E3' };
export function setIconStyle(style) {
  const on = style === 'neon';
  if (on === neon) return false;
  neon = on; brandUrls.clear(); cache.clear(); widthCache.clear(); cacheGen++;
  return true;
}
/** Ladenlogos (Schilder der Ketten) zeigen oder die normalen Symbole */
export function setShopLogos(on) { if (!setLogos(on)) return false; cache.clear(); cacheGen++; return true; }
// Zu dunkle Farben (z. B. Linienfarben aus Fahrplänen) aufhellen, damit sie auf der dunklen Plakette leuchten
const brightCache = new Map();
export function neonColor(color) {
  let out = brightCache.get(color);
  if (out) return out;
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color || ''), rgb = null;
  if (m) {
    const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
    rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  } else if ((m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(color || ''))) rgb = [+m[1], +m[2], +m[3]];
  out = color || NEON.ink;
  if (rgb) {
    const lum = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const L = 0.2126 * lum(rgb[0]) + 0.7152 * lum(rgb[1]) + 0.0722 * lum(rgb[2]);
    if (L < 0.16) { // mit Weiß mischen, bis es genug Kontrast hat
      const t = Math.min(0.75, 0.35 + (0.16 - L) * 2.5);
      out = `rgb(${rgb.map((v) => Math.round(v + (255 - v) * t)).join(',')})`;
    }
  }
  if (brightCache.size > 500) brightCache.clear();
  brightCache.set(color, out);
  return out;
}
// Plakette: Quadrat, oben rechts und unten links abgeschrägt
function plate(x, y, s) {
  const k = s * 0.27, p = new Path2D();
  p.moveTo(x, y); p.lineTo(x + s - k, y); p.lineTo(x + s, y + k);
  p.lineTo(x + s, y + s); p.lineTo(x + k, y + s); p.lineTo(x, y + s - k); p.closePath();
  return p;
}
// Alle Größen zeigen dieselbe Zeichnung, nur kleiner. Unter 26 px schrumpfen Rand und Leuchten mit; Striche werden dabei
// nie dünner, als man sie auf dem Bildschirm noch sieht
const FULL = 26, shrink = (size) => Math.min(1, size / FULL);
const pen = (w, size, least) => Math.max(least, w * shrink(size)) * DPR;
/** Platz rund um das Symbol, damit Leuchten, Schatten und dicke Rahmen nicht am Bildrand abgeschnitten werden (Anteil der Größe). Nur so viel wie nötig: Jeder leere Bildpunkt kostet beim Verschieben Zeit */
const bleedOf = (ring) => (!neon ? 0.07 : ring === 'mark' ? 0.14 : 0.1);
function sheet(size, bleed, ring) {
  const px = Math.round(size * DPR), e = bleed ? Math.ceil(px * bleedOf(ring)) : 0, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = px + 2 * e; c.edge = e / px; g.translate(e, e); return { c, g, px };
}
function pictogram(g, glyph, color, size, px) {
  const k = shrink(size), isz = px * (0.54 + 0.09 * (1 - k)), z = isz / 24;
  g.save(); g.translate((px - isz) / 2, (px - isz) / 2); g.scale(z, z);
  g.strokeStyle = color; g.lineWidth = Math.max(2.2, Math.min(3.4, 0.75 * DPR / z)); g.lineCap = 'round'; g.lineJoin = 'round';
  strokeGlyph(g, glyph); g.restore();
}
function drawNeon(glyph, color, size, ring, bleed) {
  const { c, g, px } = sheet(size, bleed, ring), col = neonColor(color), k = shrink(size), pad = 2.4 * k * DPR, shape = plate(pad, pad, px - 2 * pad);
  // Plakette mit leichtem Schatten, damit sie auch auf hellen Karten absetzt
  g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 2 * k * DPR; g.fillStyle = NEON.plate; g.fill(shape);
  // Rand mit Leuchten in der Ebenenfarbe; markiert: gelber Rahmen
  const mark = ring === 'mark'; g.shadowColor = mark ? NEON.mark : col; g.shadowBlur = 4 * k * DPR;
  g.lineWidth = mark ? pen(2.6, size, 1.6) : pen(1.6, size, 0.9); g.strokeStyle = mark ? NEON.mark : ring || col; g.stroke(shape);
  g.shadowColor = 'transparent'; g.shadowBlur = 0; pictogram(g, glyph, col, size, px);
  return c;
}
function draw(glyph, color, size, ring, bleed) {
  if (isBrand(glyph)) { const s = sheet(size, bleed, ring); drawBrand(s.g, glyph, s.px, { neon, dpr: DPR, k: shrink(size), ring, mark: NEON.mark, plate, plateColor: NEON.plate }); return s.c; }
  if (neon) return drawNeon(glyph, color, size, ring, bleed);
  const { c, g, px } = sheet(size, bleed, ring), r = px / 2, k = shrink(size), mark = ring === 'mark';
  g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 3 * k * DPR; g.shadowOffsetY = k * DPR;
  g.beginPath(); g.arc(r, r, r - 2.2 * k * DPR, 0, Math.PI * 2); g.fillStyle = color; g.fill();
  g.shadowColor = 'transparent'; g.lineWidth = mark ? pen(3.4, size, 2) : pen(1.6, size, 0.9); g.strokeStyle = mark ? '#facc15' : ring || 'rgba(255,255,255,.92)'; g.stroke();   // markiert: kräftiger gelber Ring
  pictogram(g, glyph, '#fff', size, px);
  return c;
}

/** Bild eines Symbols. bleed: mit Platz fürs Leuchten rundherum (c.edge = Anteil je Seite) */
export function iconImage(glyph, color, size = 26, ring, bleed = false) {
  glyph = shownGlyph(glyph);
  const key = glyph + color + size + (ring || '') + (bleed ? '+' : '');
  let c = cache.get(key);
  if (!c) {
    if (cache.size > 800) cache.clear(); // Speicher begrenzen
    c = draw(glyph, color, size, ring, bleed); cache.set(key, c); made++;
  }
  return c;
}

// Beschriftung neben dem Symbol direkt auf dem Canvas (statt HTML-Tooltip: bei sich bewegenden
// Fahrzeugen erzwingt jeder Tooltip pro Sekunde ein Neu-Layout der Seite – auf dem Handy teuer)
const LABEL_FONT_STD = '700 11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const LABEL_FONT_NEON = '700 11px "Share Tech Mono", ui-monospace, "Roboto Mono", "Droid Sans Mono", monospace';
const labelFont = () => (neon ? LABEL_FONT_NEON : LABEL_FONT_STD);
const measureCtx = document.createElement('canvas').getContext('2d');
const widthCache = new Map();
function labelWidth(text) {
  let w = widthCache.get(text);
  if (w == null) {
    if (widthCache.size > 2000) widthCache.clear();
    measureCtx.font = labelFont(); w = Math.ceil(measureCtx.measureText(text).width) + 12; widthCache.set(text, w);
  }
  return w;
}

// Größe aller Symbole gemeinsam: Anteil der vollen Größe (symbols.js). fast: Karte bewegt sich, vorhandene Bilder nur strecken statt neu malen.
// goalK: Größe am Ende der Bewegung, falls bekannt – Bilder dafür entstehen schon unterwegs, je Bild der Karte nur wenige (room), statt am Ende alle auf einmal
let symK = 1, fast = false, goalK = 0, room = 0;
export const setSymScale = (k) => { symK = k; };
export const symScale = () => symK;
export const setFast = (on, goal = 0) => { fast = on; goalK = goal; room = 6; };

// Angetipptes Objekt (z. B. "place:123"): wird größer und mit Lichthof gezeichnet
let selKey = null;
export function setSelKey(k) { selKey = k || null; }
const SEL_SCALE = 1.3, SEL_PAD = 7;
function rgba(c, a) {
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c || '');
  if (m) { const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]; return `rgba(${[0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(',')},${a})`; }
  if ((m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(c || ''))) return `rgba(${m[1]},${m[2]},${m[3]},${a})`;
  return `rgba(255,255,255,${a})`;
}

let starPath = null; const star = () => (starPath ||= new Path2D('M12 1.8l3.15 6.4 7.05 1.02-5.1 4.97 1.2 7.02L12 17.9l-6.3 3.31 1.2-7.02-5.1-4.97 7.05-1.02z'));
// Marker, der ein Symbol auf den Canvas-Renderer zeichnet (Klickfläche = Kreis)
export const IconMarker = L.CircleMarker.extend({
  options: { size: 26, glyph: 'circle', color: '#666', opacity: 1, ring: null, live: false, label: '', key: null, keys: null, count: 0, stopHl: null, smooth: false, fav: false, min: 9 },
  // size = volle Größe, min = so klein darf es höchstens werden
  px() { const o = this.options; return Math.max(o.min, o.size * symK) * (this.isSel() ? SEL_SCALE : 1); },
  // Kleine Symbole bleiben gut zu treffen
  _containsPoint(p) { return p.distanceTo(this._point) <= Math.max(this._radius, 10) + this._clickTolerance(); },
  // keys: alle Einträge eines Sammel-Symbols (count = Anzahl, oben rechts)
  isSel() { return selKey != null && (this.options.key === selKey || !!this.options.keys?.includes(selKey)); },
  setStack(count, keys) { if (this.options.count === count && this.options.keys?.join() === keys?.join()) return; Object.assign(this.options, { count, keys }); if (this._map) { this._project(); this.redraw(); } },
  // Leaflet rundet Positionen auf ganze Pixel (x und y getrennt). Bei langsam fahrenden Fahrzeugen ergibt das ein treppenartiges
  // Wackeln und beim Übergang in eine Geste einen kleinen Ruck. Deshalb genau rechnen; _paint setzt ruhende Symbole auf ganze Bildpunkte
  _project() {
    this._radius = this.px() / 2;
    const m = this._map;
    this._point = m.project(this._latlng)._subtract(m.getPixelOrigin());
    this._updateBounds();
  },
  onAdd(map) {
    L.CircleMarker.prototype.onAdd.call(this, map);
    if (this.isSel()) this.bringToFront();
  },
  setLabel(text) {
    text = text ? String(text).slice(0, 40) : '';
    if (text === this.options.label) return;
    this.options.label = text;
    if (this._map) { this._project(); this.redraw(); }
  },
  _updateBounds() {
    L.CircleMarker.prototype._updateBounds.call(this);
    if (this._pxBounds) { const p = this._point, d = this.px() * (0.5 + bleedOf(this.options.ring)) + 1, b = this._pxBounds; b.min.x = Math.min(b.min.x, p.x - d); b.min.y = Math.min(b.min.y, p.y - d); b.max.x = Math.max(b.max.x, p.x + d); b.max.y = Math.max(b.max.y, p.y + d); }   // samt Leuchten
    if ((this.isSel() || this.options.stopHl) && this._pxBounds) { // Lichthof/Haltring braucht mehr Platz beim Neuzeichnen
      const p = this._point, d = this.px() / 2 + SEL_PAD + 6;
      this._pxBounds.extend(L.point(p.x - d, p.y - d)); this._pxBounds.extend(L.point(p.x + d, p.y + d));
    }
    if (this.options.count > 1 && this._pxBounds) { const p = this._point, d = this.px() / 2 + 11; this._pxBounds.extend(L.point(p.x - d, p.y - d)); this._pxBounds.extend(L.point(p.x + d, p.y + d)); }
    if (this.options.fav && this._pxBounds) { const p = this._point, d = this.px() / 2 + 6; this._pxBounds.extend(L.point(p.x - d, p.y - d)); this._pxBounds.extend(L.point(p.x + d, p.y + d)); }
    if (this.options.label && this._pxBounds) { // Neuzeichnen-Bereich um die Beschriftung erweitern
      const p = this._point, s = this.px();
      // Bei gedrehter Karte kann das Schild in jede Richtung zeigen: Bereich nach allen Seiten erweitern
      const d = s / 2 + 3 + labelWidth(this.options.label) + 2;
      if (this._map && this._map._bearing) { this._pxBounds.extend(L.point(p.x - d, p.y - d)); this._pxBounds.extend(L.point(p.x + d, p.y + d)); }
      else { this._pxBounds.extend(L.point(p.x + d, p.y + 10)); this._pxBounds.extend(L.point(p.x, p.y - 10)); }
    }
  },
  initialize(latlng, options) {
    L.CircleMarker.prototype.initialize.call(this, latlng, { ...options, radius: (options.size || 26) / 2, stroke: false, fill: true });
  },
  setStyleIcon(glyph, color, size) {
    Object.assign(this.options, { glyph, color, size, radius: size / 2 });
    if (this._map) this._project();
    this.redraw();
  },
  _drawCount(ctx, p, s) {   // Anzahl am Sammel-Symbol; auf sehr kleinen Symbolen nicht lesbar, dann weg
    const n = this.options.count; if (!(n > 1) || s < 17) return;
    const t = n > 99 ? '99+' : String(n), h = Math.min(17, Math.max(13, s * 0.55)), w = Math.max(h, t.length * h * 0.56 + 6), x = p.x + s / 2 - h * 0.45, y = p.y - s / 2 - h * 0.42;
    ctx.save(); ctx.beginPath(); if (neon || !ctx.roundRect) ctx.rect(x, y, w, h); else ctx.roundRect(x, y, w, h, h / 2);
    ctx.fillStyle = neon ? NEON.mark : '#0f172a'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = neon ? '#07080A' : '#fff'; ctx.stroke();
    ctx.font = `700 ${Math.round(h * 0.68)}px ${neon ? 'Rajdhani, ' : ''}system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = neon ? '#07080A' : '#fff'; ctx.fillText(t, x + w / 2, y + h / 2 + 0.5); ctx.restore();
  },
  _drawStar(ctx, p, s) {   // Favorit: gefüllter Stern unten rechts; auf sehr kleinen Symbolen reicht der gelbe Rand
    if (s < 15) return; const d = Math.min(17, Math.max(10, s * 0.54)), k = d / 24, c = s / 2 - d * 0.18;
    ctx.save(); ctx.translate(p.x + c - d / 2, p.y + c - d / 2); ctx.scale(k, k); ctx.lineJoin = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = neon ? '#07080A' : '#1f2937'; ctx.stroke(star());
    ctx.fillStyle = neon ? NEON.mark : '#facc15'; ctx.fill(star()); ctx.restore();
  },
  _drawNeonExtras(ctx, p, s) {
    if (this.options.live) { // kleines rotes Quadrat oben links: Live-Daten, die sich ändern
      const d = Math.max(Math.min(4.5, s * 0.34), s * 0.26), o = s / 2 - shrink(s);
      ctx.fillStyle = NEON.live; ctx.fillRect(p.x - o, p.y - o, d, d);
      ctx.lineWidth = 1.2 * shrink(s); ctx.strokeStyle = '#07080A'; ctx.strokeRect(p.x - o, p.y - o, d, d);
    }
    if (this.options.label) { // eckiges Namensschild, Rand in der Ebenenfarbe
      const w = labelWidth(this.options.label), h = 17, x = p.x + s / 2 + 3, y = p.y - h / 2;
      ctx.fillStyle = 'rgba(7,8,10,.9)'; ctx.fillRect(x, y, w, h);
      ctx.lineWidth = 1; ctx.strokeStyle = neonColor(this.options.color); ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      ctx.font = labelFont(); ctx.textBaseline = 'middle'; ctx.fillStyle = NEON.ink;
      ctx.fillText(this.options.label, x + 6, p.y + 0.5);
    }
  },
  _updatePath() {
    const r = this._renderer;
    if (!r._drawing || this._empty()) return;
    this._paint(r._ctx);
  },
  _paint(ctx) {
    const sel = this.isSel(), px = this.px(), n = Math.round(px), s = fast ? px : n;
    // Gedrehte Karte: die Zeichenfläche dreht mit (leaflet-rotate). Symbol und Schrift deshalb um
    // den Kartenwinkel zurückdrehen, damit sie aufrecht bleiben.
    const rad = this._map && this._map._bearing ? this._map._bearing : 0;
    let p = this._point;
    if (!rad && !fast && !this.options.smooth) { const k = L.Browser.retina ? 2 : 1; p = { x: Math.round(p.x * k) / k, y: Math.round(p.y * k) / k }; }
    if (rad) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-rad); p = { x: 0, y: 0 }; }
    if (sel) this._drawSel(ctx, p, s);
    else if (this.options.stopHl) this._drawStopHl(ctx, p, s, this.options.stopHl);
    // Bild am Marker merken: spart pro Marker und Bild das Zusammensetzen und Nachschlagen des Schlüssels
    const o = this.options, want = fast && goalK ? Math.round(Math.max(o.min, o.size * goalK) * (sel ? SEL_SCALE : 1)) : n;
    let img = this._img;
    if (!img || this._imgGen !== cacheGen || (this._imgS !== want && (!fast || (goalK ? room > 0 : this._imgS > n * 1.6 || this._imgS < n * 0.7))) || this._imgG !== o.glyph || this._imgC !== o.color || this._imgR !== o.ring) {
      const known = made; img = this._img = iconImage(o.glyph, o.color, want, o.ring, true); if (made !== known) room--;
      this._imgGen = cacheGen; this._imgS = want; this._imgG = o.glyph; this._imgC = o.color; this._imgR = o.ring;
    }
    ctx.globalAlpha = sel ? 1 : this.options.opacity;
    const e = s * img.edge; ctx.drawImage(img, p.x - s / 2 - e, p.y - s / 2 - e, s + 2 * e, s + 2 * e);
    if (neon) this._drawNeonExtras(ctx, p, s); else this._drawExtras(ctx, p, s);
    this._drawCount(ctx, p, s); if (o.fav) this._drawStar(ctx, p, s);
    ctx.globalAlpha = 1;
    if (rad) ctx.restore();
  },
  // Haltestelle liegt auf der Strecke des angetippten Fahrzeugs: Ring in Linienfarbe, nächster Halt gelb
  _drawStopHl(ctx, p, s, h) {
    const R = s / 2 + (h.next ? 5 : 3);
    const col = h.cancelled ? '#ef4444' : h.past ? '#94a3b8' : (neon ? neonColor(h.color) : h.color);
    ctx.save();
    ctx.globalAlpha = h.past ? 0.75 : 1;
    const shape = () => { if (neon) return plate(p.x - R, p.y - R, 2 * R); const c = new Path2D(); c.arc(p.x, p.y, R, 0, Math.PI * 2); return c; };
    const sh = shape();
    if (h.next) { ctx.fillStyle = neon ? 'rgba(252,238,10,.35)' : 'rgba(250,204,21,.45)'; ctx.fill(sh); }
    if (neon) { ctx.shadowColor = h.next ? NEON.mark : col; ctx.shadowBlur = 6; }
    ctx.lineWidth = h.next ? 3.2 : 2.6; ctx.strokeStyle = h.next ? (neon ? NEON.mark : '#facc15') : col; ctx.stroke(sh);
    if (h.next && !neon) { ctx.lineWidth = 1.5; ctx.strokeStyle = col; const o = new Path2D(); o.arc(p.x, p.y, R + 2.3, 0, Math.PI * 2); ctx.stroke(o); }
    ctx.restore();
  },
  _drawSel(ctx, p, s) {
    const R = s / 2 + SEL_PAD;
    ctx.save();
    if (neon) { // eckiger Lichthof in der Ebenenfarbe
      const col = neonColor(this.options.color), sh = plate(p.x - R, p.y - R, 2 * R);
      ctx.fillStyle = rgba(col, 0.22); ctx.fill(sh);
      ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.lineWidth = 2.2; ctx.strokeStyle = col; ctx.stroke(sh);
    } else {
      ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
      ctx.fillStyle = rgba(this.options.color, 0.3); ctx.fill();
      ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 4;
      ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.shadowColor = 'transparent'; ctx.lineWidth = 1.5; ctx.strokeStyle = this.options.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, R + 2.2, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  },
  _drawExtras(ctx, p, s) {
    if (this.options.live) { // kleiner roter Punkt oben links: Live-Daten, die sich ändern
      const d = Math.max(Math.min(2.6, s * 0.2), s * 0.15), o = s * 0.34;
      ctx.beginPath(); ctx.arc(p.x - o, p.y - o, d, 0, Math.PI * 2);
      ctx.fillStyle = '#ef4444'; ctx.fill(); ctx.lineWidth = 1.5 * shrink(s); ctx.strokeStyle = '#fff'; ctx.stroke();
    }
    if (this.options.label) {
      const light = document.documentElement.dataset.theme === 'light';
      const w = labelWidth(this.options.label), h = 17, x = p.x + s / 2 + 3, y = p.y - h / 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, 7); else ctx.rect(x, y, w, h);
      ctx.fillStyle = light ? 'rgba(255,255,255,.92)' : 'rgba(11,15,23,.78)'; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = light ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.12)'; ctx.stroke();
      ctx.font = labelFont(); ctx.textBaseline = 'middle'; ctx.fillStyle = light ? '#0f172a' : '#e8edf5';
      ctx.fillText(this.options.label, x + 6, p.y + 0.5);
    }
  },
});

// Schiff: gleiches Symbol wie in der Ebenenliste; fahrende haben dazu eine Spitze in Fahrtrichtung (rot, Grad; null: keine bekannt).
// Auf der Zeichenfläche statt als HTML-Element – vor Rotterdam sind es über tausend auf einmal
const tipImgs = new Map();
function tipImage(color, h) {
  const key = color + h + neon; let c = tipImgs.get(key); if (c) return c;
  if (tipImgs.size > 100) tipImgs.clear();
  c = document.createElement('canvas'); c.width = Math.ceil((h * 1.44 + 4) * DPR); c.height = Math.ceil((h * 1.1 + 4) * DPR); const g = c.getContext('2d'), k = h * DPR, p = new Path2D('M0 -1 L.72 .1 L-.72 .1 Z');
  g.translate(c.width / 2, k + 2 * DPR); g.scale(k, k); g.lineJoin = 'round'; g.lineWidth = 2.4 / h; g.strokeStyle = neon ? NEON.plate : 'rgba(255,255,255,.95)'; g.stroke(p); g.fillStyle = neon ? neonColor(color) : color; g.fill(p);
  tipImgs.set(key, c); return c;
}
export const ShipMarker = IconMarker.extend({
  options: { glyph: 'ship', size: 26, min: 14, rot: null, moving: false },
  /** Aussehen ändern (color, rot, moving, ring, opacity); zeichnet nur bei einer Änderung neu */
  look(o) { let d = false; for (const k of Object.keys(o)) if (this.options[k] !== o[k]) { this.options[k] = o[k]; d = true; } if (d && this._map) { this._project(); this.redraw(); } },
  _tip(s) { return { r: s / 2 + (this.isSel() ? SEL_PAD + 3 : 0), h: Math.max(5, s * 0.36) }; },
  _updateBounds() {
    IconMarker.prototype._updateBounds.call(this);
    if (this.options.rot == null || !this._pxBounds) return;
    const p = this._point, t = this._tip(this.px()), d = t.r + t.h + 2; this._pxBounds.extend(L.point(p.x - d, p.y - d)); this._pxBounds.extend(L.point(p.x + d, p.y + d));
  },
  _paint(ctx) {
    const o = this.options;
    if (o.rot != null) {   // unter dem Symbol; die Zeichenfläche dreht mit der Karte, der Winkel gilt also immer
      const s = this.px(), t = this._tip(s), h = Math.round(t.h), img = tipImage(o.color, h), w = img.width / DPR;
      ctx.save(); ctx.globalAlpha = this.isSel() ? 1 : o.opacity; ctx.translate(this._point.x, this._point.y); ctx.rotate(o.rot * Math.PI / 180); ctx.drawImage(img, -w / 2, -t.r - h - 2, w, img.height / DPR); ctx.restore();
    }
    IconMarker.prototype._paint.call(this, ctx);
  },
});

// Symbol je OSM-Objekt
const BY_TAG = [
  ['shop=supermarket', 'shopping-cart'], ['shop=convenience', 'store'], ['shop=kiosk', 'newspaper'], ['shop=bakery', 'croissant'], ['shop=butcher', 'beef'],
  ['shop=clothes', 'shirt'], ['shop=shoes', 'footprints'], ['shop=hairdresser', 'scissors'], ['shop=beauty', 'sparkles'], ['shop=chemist', 'spray-can'],
  ['shop=florist', 'flower'], ['shop=optician', 'glasses'], ['shop=books', 'book-open'], ['shop=electronics', 'plug'], ['shop=mobile_phone', 'smartphone'],
  ['shop=computer', 'laptop'], ['shop=beverages', 'cup-soda'], ['shop=alcohol', 'wine'], ['shop=wine', 'wine'], ['shop=car', 'car'],
  ['shop=car_repair', 'wrench'], ['shop=bicycle', 'bike'], ['shop=hardware', 'hammer'], ['shop=doityourself', 'hammer'], ['shop=furniture', 'sofa'],
  ['shop=jewelry', 'gem'], ['shop=laundry', 'washing-machine'], ['shop=dry_cleaning', 'washing-machine'], ['shop=department_store', 'building-2'], ['shop=mall', 'building-2'],
  ['shop=tobacco', 'cigarette'], ['shop=pet', 'paw-print'], ['shop=toys', 'toy-brick'], ['shop=gift', 'gift'], ['shop=travel_agency', 'plane'],
  ['shop=greengrocer', 'apple'], ['shop=confectionery', 'candy'], ['shop=sports', 'dumbbell'], ['shop=outdoor', 'tent'], ['shop=tattoo', 'pen-tool'],
  ['shop=stationery', 'pencil'], ['shop=second_hand', 'recycle'], ['shop=deli', 'sandwich'], ['shop=copyshop', 'printer'], ['shop=variety_store', 'tag'],
  ['amenity=restaurant', 'utensils-crossed'], ['amenity=cafe', 'coffee'], ['amenity=fast_food', 'hamburger'], ['amenity=bar', 'martini'], ['amenity=pub', 'beer'],
  ['amenity=biergarten', 'beer'], ['amenity=ice_cream', 'ice-cream-cone'], ['amenity=food_court', 'utensils'],
  ['amenity=pharmacy', 'pill'], ['amenity=hospital', 'hospital'], ['amenity=clinic', 'hospital'], ['amenity=doctors', 'stethoscope'], ['amenity=dentist', 'smile'],
  ['amenity=veterinary', 'dog'], ['amenity=atm', 'banknote'], ['amenity=bank', 'landmark'], ['amenity=bureau_de_change', 'arrow-left-right'],
  ['amenity=fuel', 'fuel'], ['amenity=charging_station', 'plug-zap'], ['amenity=toilets', 'toilet'], ['amenity=parcel_locker', 'package'], ['vending=parcel_pickup', 'package'], ['amenity=drinking_water', 'droplet'],
  ['amenity=police', 'shield'], ['emergency=ambulance_station', 'siren'], ['amenity=post_office', 'mail'], ['amenity=post_box', 'mailbox'], ['amenity=townhall', 'landmark'],
  ['amenity=library', 'library'], ['amenity=fire_station', 'flame'], ['amenity=courthouse', 'scale'], ['amenity=community_centre', 'users'],
  ['amenity=cinema', 'clapperboard'], ['amenity=theatre', 'drama'], ['amenity=parking', 'circle-parking'], ['amenity=bicycle_parking', 'bike'],
  ['amenity=motorcycle_parking', 'circle-parking'], ['amenity=ferry_terminal', 'ship'], ['amenity=bus_station', 'bus'],
  ['tourism=hotel', 'hotel'], ['tourism=hostel', 'bed-double'], ['tourism=guest_house', 'bed-double'], ['tourism=museum', 'landmark'], ['tourism=gallery', 'image'],
  ['tourism=viewpoint', 'binoculars'], ['tourism=information', 'info'], ['tourism=attraction', 'star'], ['tourism=camp_site', 'tent'],
  ['tourism=zoo', 'rabbit'], ['tourism=theme_park', 'ferris-wheel'],
  ['highway=speed_camera', 'camera'], ['highway=traffic_signals', 'traffic-light'], ['highway=bus_stop', 'bus'], ['railway=tram_stop', 'tram-front'],
  ['emergency=defibrillator', 'heart-pulse'], ['emergency=phone', 'phone'], ['emergency=siren', 'siren'], ['emergency=assembly_point', 'users'],
  ['emergency=fire_extinguisher', 'fire-extinguisher'],
];
const TAG_MAP = new Map(BY_TAG);

export function glyphForTags(t, layer) {
  if (layer === 'alpr') return 'scan-line';
  if (layer === 'cameras') return 'cctv';
  if (layer === 'webcams') return 'webcam';
  if (layer === 'speedcams') return 'camera';
  if (layer === 'signals') return 'traffic-light';
  if (layer === 'wifi') return 'wifi';
  if (layer === 'antennas') return 'radio-tower';
  if (layer === 'parcel') return 'package';
  if (layer === 'recycling') {
    if (t.industrial === 'scrap_yard' || t.shop === 'scrap') return 'hammer';
    if (t['recycling:hazardous_waste'] === 'yes') return 'triangle-alert';
    if (t.recycling_type === 'centre' || t.amenity === 'waste_transfer_station') return 'recycle';   // Wertstoffhof nimmt vieles an: nicht wie ein einzelner Container zeichnen
    if (t['recycling:clothes'] === 'yes' || t['recycling:shoes'] === 'yes') return 'shirt';
    if (t['recycling:glass_bottles'] === 'yes' || t['recycling:glass'] === 'yes') return 'wine';
    if (t.amenity === 'waste_disposal') return 'trash-2';
    return 'recycle';
  }
  if (layer === 'everyday') {
    const g = { public_bookcase: 'book-open', give_box: 'gift', bicycle_repair_station: 'wrench', compressed_air: 'wrench', bbq: 'flame', telephone: 'phone', water_point: 'droplet', sanitary_dump_station: 'droplet' }[t.amenity]
      || { playground: 'smile', dog_park: 'dog', fitness_station: 'dumbbell' }[t.leisure];
    return g || 'wrench';
  }
  if (layer === 'transit') {
    if (t.station === 'subway' || t.subway === 'yes') return 'train-front-tunnel';
    if (t.railway === 'station' || t.railway === 'halt' || t.train === 'yes') return 'train-front';
    if (t.railway === 'tram_stop' || t.tram === 'yes') return 'tram-front';
    if (t.amenity === 'ferry_terminal') return 'ship';
    return 'bus';
  }
  const brand = brandOf(t), plain = plainGlyph(t);
  return brand ? `${brand}|${plain}` : plain;
}
function plainGlyph(t) {
  for (const k of ['emergency', 'highway', 'railway', 'amenity', 'tourism', 'shop']) {
    const g = t[k] && TAG_MAP.get(`${k}=${t[k]}`);
    if (g) return g;
  }
  if (t.healthcare) return 'stethoscope';
  if (t.shop) return 'shopping-bag';
  if (t.office) return 'building-2';
  return 'map-pin';
}

export const MODE_GLYPH = {
  HIGHSPEED_RAIL: 'train-front', LONG_DISTANCE: 'train-front', NIGHT_RAIL: 'train-front', REGIONAL_FAST_RAIL: 'train-front', REGIONAL_RAIL: 'train-front', RAIL: 'train-front',
  SUBURBAN: 'train-front', METRO: 'train-front', SUBWAY: 'train-front-tunnel', TRAM: 'tram-front', BUS: 'bus', COACH: 'bus-front', FERRY: 'ship', AERIAL_LIFT: 'cable-car', FUNICULAR: 'mountain',
};
