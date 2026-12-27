// Amtliche Karten, die nur in ihrem Gebiet Bilder haben (Deutschland, einzelne Bundesländer): außerhalb liegt eine andere Karte darunter.

// Rechtecke [Süd, West, Nord, Ost], die sicher ganz in Deutschland liegen: dort lädt die Karte darunter keine Kacheln
import { oops } from './errlog.js';
import { tileBack, tileDrop, tileLater, tileSrc } from './tiles.js';
export const DE_IN = [[47.81, 8.51, 54.32, 12.08], [50.83, 12.08, 54.35, 14.05], [49.19, 7.23, 53.92, 8.32], [49.45, 6.53, 51.86, 7.23], [47.75, 12.08, 49.39, 12.73], [47.78, 8.32, 52.63, 8.51], [54.32, 8.16, 54.79, 9.99], [51.06, 14.05, 52.62, 14.52]];
const within = (b, rects) => rects.some((r) => b.getSouth() >= r[0] && b.getWest() >= r[1] && b.getNorth() <= r[2] && b.getEast() <= r[3]);

/** Karte darunter: überspringt Kacheln, die ganz von der amtlichen Karte verdeckt sind. cover: Rechtecke oder Funktion (Kachelgrenzen, Zoom) */
export function underLayer(L, url, opts, cover) {
  const hid = typeof cover === 'function' ? cover : (b) => within(b, cover);
  const T = L.TileLayer.extend({
    _isValidTile(c) { return L.TileLayer.prototype._isValidTile.call(this, c) && !hid(this._tileCoordsToBounds(c), c.z); },
  });
  return new T(url, opts);
}

// ---------------------------------------------------------------------------
// Kartendienste der Bundesländer zu einer Karte zusammengesetzt: Jede Kachel fragt nur das Land, in dem sie liegt.
// Kacheln auf einer Landesgrenze bestehen aus den Bildern beider Länder, jedes auf sein Gebiet zugeschnitten.
const DOP = (url, layers, attr, more) => ({ url, layers, attr, from: 13, ...more });
const BY2 = 'dl-de/by-2-0', CC4 = 'CC BY 4.0';
export const PHOTO = {
  BW: DOP('https://owsproxy.lgl-bw.de/owsproxy/ows/WMS_LGL-BW_ATKIS_DOP_20_C', 'IMAGES_DOP_20_RGB', `LGL-BW (${BY2})`),
  BY: DOP('https://geoservices.bayern.de/od/wms/dop/v1/dop20', 'by_dop20c', `Bayerische Vermessungsverwaltung (${CC4})`),
  BB: DOP('https://isk.geobasis-bb.de/mapproxy/dop20c/service/wms', 'bebb_dop20c', `GeoBasis-DE/LGB, Geoportal Berlin (${BY2})`),
  HE: DOP('https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-images.ows', 'he_dop20_rgb', 'HVBG Hessen', { from: 15, styles: 'default', big: true }),
  MV: DOP('https://www.geodaten-mv.de/dienste/adv_dop', 'mv_dop', `GeoBasis-DE/M-V (${CC4})`),
  NI: DOP('https://opendata.lgln.niedersachsen.de/doorman/noauth/dop_wms', 'ni_dop20', `LGLN (${CC4})`),
  NW: DOP('https://www.wms.nrw.de/geobasis/wms_nw_dop', 'nw_dop_rgb', 'Geobasis NRW (dl-de/zero-2-0)', { fine: true }),
  RP: DOP('https://geo4.service24.rlp.de/wms/rp_dop20.fcgi', 'rp_dop20', `GeoBasis-DE/LVermGeoRP (${BY2})`),
  SL: DOP('https://geoportal.saarland.de/freewms/truedop', 'sl_dop20_rgb', `LVGL Saarland (${BY2})`),
  SN: DOP('https://geodienste.sachsen.de/wms_geosn_dop-rgb/guest', 'sn_dop_020', `GeoSN (${BY2})`),
  TH: DOP('https://www.geoproxy.geoportal-th.de/geoproxy/services/DOP', 'th_dop', `GDI-Th (${CC4})`),
};
// Grundstücksgrenzen (Liegenschaftskataster), wo die Länder sie offen anbieten
export const PARCELS = {
  BB: DOP('https://isk.geobasis-bb.de/ows/alkis_wms', 'adv_alkis_flurstuecke', `GeoBasis-DE/LGB (${BY2})`, { from: 17, styles: 'Farbe' }),
  HE: DOP('https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-maps.ows', 'he_alk_t', 'HVBG Hessen', { from: 17, styles: 'default', ink: 'ink-l' }),
  NI: DOP('https://opendata.lgln.niedersachsen.de/doorman/noauth/alkis_wms', 'ALKIS', `LGLN (${CC4})`, { from: 17 }),
  SN: DOP('https://geodienste.sachsen.de/wms_geosn_flurstuecke/guest', 'Flurstueck,Flurstuecksnummer', `GeoSN (${BY2})`, { from: 17 }),
};
const EDGE = 0.006;   // Rand in Grad Breite (650 m): so ungenau dürfen die vereinfachten Grenzen sein
let rings = null, ringsRun = null;   // Land → [{ r: [Breite, Länge, …], s, w, n, e }]
/** Grenzen laden (einmal, erst wenn eine solche Karte gebraucht wird) */
export const loadBorders = () => (ringsRun ??= import('./states.js').then(({ STATES }) => {
  rings = {};
  for (const [k, list] of Object.entries(STATES)) rings[k] = list.map((d) => {
    const r = new Float64Array(d.length), o = { r, s: 90, w: 180, n: -90, e: -180 }; let la = 0, lo = 0;
    for (let i = 0; i < d.length; i += 2) { la += d[i]; lo += d[i + 1]; r[i] = la / 2000; r[i + 1] = lo / 2000; o.s = Math.min(o.s, r[i]); o.n = Math.max(o.n, r[i]); o.w = Math.min(o.w, r[i + 1]); o.e = Math.max(o.e, r[i + 1]); }
    return o;
  });
}).catch((e) => { oops(e); ringsRun = null; throw e; }));
// Schneidet die Strecke a–b das Rechteck?
function cuts(y0, x0, y1, x1, b) {
  if ((y0 < b.s && y1 < b.s) || (y0 > b.n && y1 > b.n) || (x0 < b.w && x1 < b.w) || (x0 > b.e && x1 > b.e)) return false;
  if ((y0 >= b.s && y0 <= b.n && x0 >= b.w && x0 <= b.e) || (y1 >= b.s && y1 <= b.n && x1 >= b.w && x1 <= b.e)) return true;
  const side = (y, x) => (x1 - x0) * (y - y0) - (y1 - y0) * (x - x0), q = [side(b.s, b.w), side(b.s, b.e), side(b.n, b.w), side(b.n, b.e)];
  return !(q.every((v) => v > 0) || q.every((v) => v < 0));
}
/** Lage eines Rechtecks { s, w, n, e } zum Land: 0 = außerhalb, 1 = auf der Grenze, 2 = sicher ganz im Land */
export function relation(k, box) {
  const list = rings?.[k]; if (!list) return 0;
  const b = { s: box.s - EDGE, n: box.n + EDGE, w: box.w - EDGE * 1.7, e: box.e + EDGE * 1.7 }, la = (b.s + b.n) / 2, lo = (b.w + b.e) / 2; let odd = false;
  for (const o of list) {
    if (o.s > b.n || o.n < b.s || o.w > b.e || o.e < b.w) continue;
    const r = o.r, l = r.length;
    for (let i = 0, j = l - 2; i < l; j = i, i += 2) {
      if (cuts(r[j], r[j + 1], r[i], r[i + 1], b)) return 1;
      if ((r[i] > la) !== (r[j] > la) && lo < (r[j + 1] - r[i + 1]) * (la - r[i]) / (r[j] - r[i]) + r[i + 1]) odd = !odd;
    }
  }
  return odd ? 2 : 0;
}
const inside = (k, la, lo) => {
  let odd = false;
  for (const { r, s, w, n, e } of rings[k]) if (la >= s && la <= n && lo >= w && lo <= e) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i] > la) !== (r[j] > la) && lo < (r[j + 1] - r[i + 1]) * (la - r[i]) / (r[j] - r[i]) + r[i + 1]) odd = !odd;
  return odd;
};
/** Liegt das Rechteck ganz in diesen Ländern zusammen? (Stichprobe von 7 × 7 Punkten) */
export const filled = (ks, b) => { for (let i = 0; i < 49; i++) { const la = b.s + (b.n - b.s) * (i % 7) / 6, lo = b.w + (b.e - b.w) * Math.floor(i / 7) / 6; if (!ks.some((k) => inside(k, la, lo))) return false; } return true; };
const boxOf = (b) => ({ s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() });
/** Verdeckt die Karte der Länder diese Kachel ganz? (für die Karte darunter) */
export const hidesUnder = (defs) => (b, z) => { const x = boxOf(b); return !!rings && Object.keys(defs).some((k) => z >= defs[k].from && relation(k, x) === 2); };

/** defs: PHOTO oder PARCELS. jpg: Bilder als JPEG (im Land, viel kleiner); spare: Kachel-Adresse, falls ein Land nicht antwortet */
export function stateLayer(L, defs, { jpg = false, spare = '', what = 'Karte', ...opts } = {}) {
  const SIZE = 512, R = 20037508.342789244;
  const dense = (window.devicePixelRatio || 1) > 1.25 ? 2 : 1;
  const T = L.GridLayer.extend({
    // Quellenangabe: nur die Länder nennen, die gerade zu sehen sind
    getEvents() { return { ...L.GridLayer.prototype.getEvents.call(this), moveend: this._moved }; },
    onRemove(map) { this._credit(map, ''); L.GridLayer.prototype.onRemove.call(this, map); },
    _moved() { this._onMoveEnd(); loadBorders().then(() => this._map && this._credit(this._map, this._names()), () => {}); },
    _names() { const b = boxOf(this._map.getBounds()), z = this._map.getZoom(); return Object.keys(defs).filter((k) => z >= defs[k].from && relation(k, b)).map((k) => defs[k].attr).join(', '); },
    _credit(map, s) { const a = map.attributionControl, x = s ? `${what} © ${s}` : ''; if (x === (this._cr || '')) return; if (this._cr) a?.removeAttribution(this._cr); if (x) a?.addAttribution(x); this._cr = x; },
    onAdd(map) { L.GridLayer.prototype.onAdd.call(this, map); loadBorders().then(() => this._map && this._credit(map, this._names()), () => {}); },
    createTile(c, done) {
      const el = document.createElement('div'); el._imgs = [];
      loadBorders().then(() => { if (!el._gone) this._fill(el, c, done); }, (e) => done(e, el));
      return el;
    },
    _img(el, src) {
      return new Promise((ok, no) => { const i = new Image(); i.alt = ''; i.draggable = false; i.decoding = 'async'; el._imgs.push(i); i.onload = () => ok(i); i.onerror = () => no(Object.assign(new Error('kein Bild'), { net: true, code: i.__code ?? -1 })); tileSrc(i, src); });
    },
    _src(k, c, png) {
      const d = defs[k], s = 2 * R * SIZE / 256 / 2 ** c.z, x = -R + c.x * s, y = R - c.y * s;
      // Die Aufnahmen haben 20 cm je Bildpunkt: in der nächsten Stufe brächte das doppelt feine Bild nichts mehr
      // (big: Der Dienst zeichnet in seiner ersten Stufe nur, wenn das Bild fein genug angefordert wird)
      const px = SIZE * (png && jpg ? 1 : d.big && c.z === d.from ? 2 : c.z >= 19 && !d.fine ? 1 : dense);
      return `${d.url}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${d.layers}&STYLES=${d.styles || ''}&FORMAT=${png ? 'image/png&TRANSPARENT=true' : 'image/jpeg'}&CRS=EPSG:3857&WIDTH=${px}&HEIGHT=${px}&BBOX=${[x, y - s, x + s, y].map((v) => v.toFixed(3)).join(',')}`;
    },
    // Ersatzkarte (vier kleinere Kacheln) unter das Bild legen
    _spare(el, c) {
      if (!spare || el._gone || el._sp) return;
      el._sp = [0, 1, 2, 3].map((i) => { const n = new Image(); n.alt = ''; n.className = 'st-q'; n.style.cssText = `left:${(i % 2) * 50}%;top:${(i >> 1) * 50}%`; tileSrc(n, spare.replace('{z}', c.z).replace('{x}', c.x * 2 + (i % 2)).replace('{y}', c.y * 2 + (i >> 1))); el._imgs.push(n); return n; });
      el.prepend(...el._sp);
    },
    // Bild am Netz gescheitert: später noch einmal, solange die Kachel zu sehen ist
    _later(el, c, e, n) { if (e && !el._gone) tileLater({ code: e.code ?? -1, n: n + 1, alive: () => !el._gone, go: (k) => { el._imgs = []; this._fill(el, c, () => {}, k).catch(oops); } }); else if (!e && n) tileBack(); },
    async _fill(el, c, done, n = 0) {
      const box = boxOf(this._tileCoordsToBounds(c)), here = [];
      for (const k of Object.keys(defs)) { const q = c.z >= defs[k].from ? relation(k, box) : 0; if (q === 2) { here.length = 0; here.push([k, 2]); break; } if (q) here.push([k, 1]); }
      if (!here.length) { done(null, el); return; }
      const put = (i) => { if (n && jpg) el.querySelector('.st-img')?.remove(); i.className = 'st-img'; el.appendChild(i); };
      if (!jpg) {
        if (n) el.replaceChildren();
        // Durchsichtige Karten: außerhalb ihres Landes leer, also einfach übereinander. ink: Farbe der Linien, CSS kehrt sie passend zur Karte um
        const got = await Promise.allSettled(here.map(async ([k]) => { const i = await this._img(el, this._src(k, c, true)); if (el._gone) return; put(i); i.classList.add(defs[k].ink || 'ink-d'); }));
        if (!el._gone) done(got.every((g) => g.status === 'rejected') ? new Error('kein Bild') : null, el);
        this._later(el, c, got.find((g) => g.status === 'rejected')?.reason, n);
        return;
      }
      // Dienst antwortet langsam: nach fünf Sekunden die Ersatzkarte zeigen, bis sein Bild da ist
      el._late = setTimeout(() => this._spare(el, c), 5000);
      const good = () => { clearTimeout(el._late); if (el._sp) { for (const i of el._sp) { tileDrop(i); i.remove(); } el._sp = null; } };
      try {
        if (here[0][1] === 2) put(await this._img(el, this._src(here[0][0], c, false)));
        else {
          // Grenze zwischen zwei Ländern: JPEG genügt, denn jedes Bild ist außerhalb seines Landes weiß und verschwindet beim Übereinanderlegen.
          // Grenze zu einem Gebiet ohne Aufnahmen: PNG mit durchsichtigem Rand (viel größer, deshalb nur dort)
          const flat = filled(here.map(([k]) => k), box), use = flat ? here : here.filter(([k]) => !(defs[k].big && c.z === defs[k].from));
          if (!use.length) { good(); done(null, el); return; }
          let lost = null; const got = await Promise.all(use.map(([k]) => this._img(el, this._src(k, c, !flat)).catch(($e) => { oops($e); lost = $e; return null; })));
          if (el._gone) return;
          if (!got.some(Boolean)) throw lost;
          put(this._join(use.map(([k]) => k), got, c, flat));
          // Ein Land fehlt: sein Teil kommt aus der Ersatzkarte
          if (!got.every(Boolean)) { clearTimeout(el._late); this._spare(el, c); done(null, el); this._later(el, c, lost, n); return; }
        }
        good(); done(null, el); this._later(el, c, null, n);
      } catch (e) { oops(e);
        if (el._gone) return;
        clearTimeout(el._late); this._spare(el, c);   // Dienst gestört
        done(spare ? null : e, el); this._later(el, c, e, n);
      }
    },
    // Bilder mehrerer Länder zusammensetzen: jedes nur in seinem Gebiet (plus Rand, die Grenzen sind vereinfacht)
    _join(ks, imgs, c, flat) {
      const w = SIZE * dense, out = document.createElement('canvas'), o = out.getContext('2d'); out.width = out.height = w;
      const n = 2 ** c.z * 256 / SIZE, X = (lo) => ((lo + 180) / 360 * n - c.x) * w, Y = (la) => ((1 - Math.asinh(Math.tan(la * Math.PI / 180)) / Math.PI) / 2 * n - c.y) * w;
      ks.forEach((k, i) => {
        if (!imgs[i]) return;
        const m = document.createElement('canvas'), g = m.getContext('2d'); m.width = m.height = w;
        g.beginPath();
        for (const { r } of rings[k]) { for (let j = 0; j < r.length; j += 2) g[j ? 'lineTo' : 'moveTo'](X(r[j + 1]), Y(r[j])); g.closePath(); }
        g.fill('evenodd'); if (!flat || imgs.every(Boolean)) { g.lineWidth = 2 * EDGE / 360 * n * w * 1.6; g.lineJoin = 'round'; g.stroke(); }
        g.globalCompositeOperation = 'source-in'; g.drawImage(imgs[i], 0, 0, w, w);
        if (flat) o.globalCompositeOperation = 'darken';   // Weiß verliert gegen das Bild des Nachbarlandes
        o.drawImage(m, 0, 0);
      });
      return out;
    },
  });
  const lay = new T({ tileSize: SIZE, updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 1, ...opts });
  // Verlassene Kacheln: laufende Abrufe abbrechen, damit die sichtbaren zuerst kommen
  lay.on('tileunload', (e) => { e.tile._gone = true; clearTimeout(e.tile._late); for (const i of e.tile._imgs || []) if (tileDrop(i) || !i.complete) { i.onload = i.onerror = null; i.src = L.Util.emptyImageUrl; } });
  return lay;
}
/** Gestern (Weltzeit): das Bild von heute ist tagsüber noch lückenhaft */
export const nasaDay = (now = Date.now()) => new Date(now - 86400000).toISOString().slice(0, 10);
export const nasaUrl = () => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${nasaDay()}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`;
