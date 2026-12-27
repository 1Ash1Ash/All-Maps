// Kartenkacheln laden. Android bearbeitet abgefangene Bilder der Seite nur zu dritt bis siebt nacheinander, und so lange warten auch alle anderen Dateien der App.
// Darum bestellt die Seite fehlende Kacheln vorab: Android lädt alle gleichzeitig, meldet jede fertige (window.__umsichtTiles), und erst dann wird das Bild gesetzt.
// Weggeschobene Kacheln werden abbestellt. Was am Netz gescheitert ist, kommt von selbst nach.
import { nativeHas, nativeSync } from './net.js';
import { oops, sourceBad, sourceOk } from './errlog.js';

const wait = new Map(), bad = new Set(), WAITS = [4, 8, 15, 30, 60];   // Nummer → { el, url }; gescheiterte Kacheln, siehe tileLater
let line = [], seq = Math.floor(Math.random() * 1e6) * 1000, step = 0, timer = 0, dropped = [];

/** Bild setzen, sobald seine Kachel auf dem Gerät liegt (ohne Android gleich) */
export function tileSrc(el, url) {
  if (!nativeHas('tiles')) { el.src = url; return; }
  let u; try { u = new URL(url, location.href).href; } catch (e) { oops(e); el.src = url; return; }   // so schreibt sie auch die WebView, wenn sie das Bild abruft
  el.__tile = 0; line.push({ el, url: u }); if (line.length === 1) queueMicrotask(order);
}
function order() {
  const l = line.filter((x) => x.el.__tile === 0); line = []; if (!l.length) return;
  for (const x of l) x.el.__tile = ++seq;
  const a = nativeSync('tiles', l.map((x) => `${x.el.__tile} ${x.url}`).join('\n'));
  l.forEach((x, i) => { if (a?.[i] === '0') wait.set(x.el.__tile, x); else { x.el.__tile = null; x.el.src = x.url; } });
}
/** Bild wird nicht mehr gebraucht. true: Es war noch nicht da */
export function tileDrop(el) {
  const id = el.__tile; if (id == null) return false; el.__tile = null;
  if (id && wait.delete(id)) { dropped.push(id); if (dropped.length === 1) queueMicrotask(() => { nativeSync('tilesDrop', dropped.join(' ')); dropped = []; }); }
  return true;
}
/** Meldung von Android: „Nummer:Status“, durch Leerzeichen getrennt; Status 0 = kein Netz */
window.__umsichtTiles = (s) => {
  for (const p of String(s).split(' ')) {
    const [id, code] = p.split(':').map(Number), x = wait.get(id); if (!x) continue;
    wait.delete(id); x.el.__tile = null; x.el.__code = code;
    // Fehlerprotokoll: Dieses Bild hat noch keine Adresse, errlog.js erkennt es also nicht selbst. 404: Die Kachel gibt es nicht, der Dienst läuft
    if (code === 200) { sourceOk(x.url.split('/')[2]); x.el.src = x.url; continue; }
    if (code !== 404) sourceBad(x.url, { message: code ? `HTTP ${code}` : 'Bild nicht geladen', offline: !code && navigator.onLine === false });
    x.el.dispatchEvent(new Event('error'));
  }
};

const LOST = (code) => !(code >= 400 && code < 500 && code !== 429 && code !== 408);   // „gibt es nicht“ und „darfst du nicht“ bleiben so
/** Gescheiterte Kachel später noch einmal holen. alive(): noch auf der Karte? go(n): holen (n = Zahl der Versuche bisher), code: 0 kein Netz, -1 unbekannt */
export function tileLater(b) { if (!LOST(b.code)) return; bad.add(b); if (b.code >= 0) plan(); }
/** Eine Kachel kam im zweiten Anlauf an: Das Netz ist wieder da, also gleich alle */
export function tileBack() { step = 0; if (bad.size) nudge(); }
function plan() { if (!timer && bad.size) timer = setTimeout(() => { timer = 0; again(false); }, WAITS[Math.min(step, WAITS.length - 1)] * 1000); }
/** Gescheiterte Kacheln noch einmal holen. all: jetzt gleich alle, sonst erst drei zur Probe (das Netz fehlt vielleicht noch) */
export function again(all) {
  for (const b of bad) if (!b.alive()) bad.delete(b);
  clearTimeout(timer); timer = 0; if (!bad.size) { step = 0; return; }
  if (!all && (document.hidden || navigator.onLine === false)) { step = 0; return; }   // weiter geht es mit „online“ oder bei der Rückkehr
  const l = [...bad].filter((b) => b.code === 0 || b.n < (all ? 6 : 3)); step = all ? 0 : step + 1;
  for (const b of all ? l : l.slice(0, 3)) { bad.delete(b); b.go(b.n); }
  if (l.length > 3 || all) plan();
}
let soon = 0;
function nudge() { if (document.hidden) return; clearTimeout(soon); soon = setTimeout(() => again(true), 400); }
window.addEventListener('online', nudge); document.addEventListener('visibilitychange', nudge);

/** Leaflet-Kachelebenen auf diesen Weg umstellen */
export function installTiles(L) {
  const P = L.TileLayer.prototype, { _tileReady: ready, _removeTile: remove, _abortLoading: abort } = P, EMPTY = L.Util.emptyImageUrl;
  P.createTile = function (c, done) {
    const el = document.createElement('img'), o = this.options; el.alt = '';
    L.DomEvent.on(el, 'load', L.Util.bind(this._tileOnLoad, this, done, el)); L.DomEvent.on(el, 'error', L.Util.bind(this._tileOnError, this, done, el));
    if (o.crossOrigin || o.crossOrigin === '') el.crossOrigin = o.crossOrigin === true ? '' : o.crossOrigin;
    if (typeof o.referrerPolicy === 'string') el.referrerPolicy = o.referrerPolicy;
    tileSrc(el, el.__url = this.getTileUrl(c)); return el;
  };
  P._removeTile = function (key) { const t = this._tiles[key]; if (t) tileDrop(t.el); return remove.call(this, key); };
  // Noch bestellte Bilder haben keine Adresse und gälten für Leaflet als fertig
  P._abortLoading = function () {
    for (const k of Object.keys(this._tiles)) { const t = this._tiles[k]; if (t.coords.z === this._tileZoom || !tileDrop(t.el)) continue; t.el.remove(); delete this._tiles[k]; this.fire('tileabort', { tile: t.el, coords: t.coords }); }
    abort.call(this);
  };
  P._noTilesToLoad = function () { for (const k in this._tiles) { const t = this._tiles[k]; if (!t.loaded && !t.miss) return false; } return true; };
  P._tileReady = function (c, err, el) {
    if (!this._map || !el || el.getAttribute('src') === EMPTY) return ready.call(this, c, err, el);
    const key = this._tileCoordsToKey(c), t = this._tiles[key], was = el.__try || 0; el.__try = 0;
    if (!err) { if (t) t.miss = false; if (was) tileBack(); return ready.call(this, c, err, el); }
    const code = el.__code ?? -1; el.__code = undefined;   // -1: unbekannt (Bild kam nicht über Android)
    if (t?.el === el) tileLater({ code, n: was + 1, alive: () => !!this._map && this._tiles[key]?.el === el, go: (n) => { el.__try = n; tileSrc(el, el.__url); } });
    if (was && t) return undefined;   // beim ersten Mal schon gemeldet
    // Grundkarte: Solange die Kachel fehlt, bleibt der unscharfe Ausschnitt der vorigen Zoomstufe stehen statt eines Lochs
    if (!t || !/\bbase-tiles\b/.test(this.options.className || '')) return ready.call(this, c, err, el);
    t.miss = true; this.fire('tileerror', { error: err, tile: el, coords: c });
    if (this._noTilesToLoad()) { this._loading = false; this.fire('load'); L.Util.requestAnimFrame(this._pruneTiles, this); }
    return undefined;
  };
}
