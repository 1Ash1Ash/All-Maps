// Handy im Querformat (z. B. in der Halterung im Auto): Leiste der Zielführung links, Karte groß daneben, alles andere ausgeblendet.
// Große Bildschirme: Leiste links unten, Fenster rechts. Aussehen: css/app.css unter „Bildschirmgrößen“ (dieselben Bedingungen wie hier).
import { nativeSync } from './net.js';

const mm = (q) => window.matchMedia?.(q), mq = mm('(orientation: landscape) and (max-height: 540px) and (min-width: 560px)'), low = mm('(max-height: 540px)'), big = mm('(min-width: 900px) and (min-height: 541px)');
export const land = () => !!mq?.matches;
const bar = () => document.getElementById('navBar');
/** Freier Teil der Karte neben bzw. über der Leiste: { x, y0, y1 } – x = Mitte, y0/y1 = oben/unten (px) */
export function freeMap(size) {
  const b = bar();
  const x = ((b ? b.offsetLeft + b.offsetWidth : 0) + size.x) / 2;
  if (land()) return { x, y0: 0, y1: size.y };
  if (big?.matches) return { x, y0: 90, y1: size.y - 30 };
  return { x: size.x / 2, y0: low?.matches ? 0 : 90, y1: size.y - (b?.offsetHeight || 150) - 20 };
}
/** Karte so schieben, dass der Punkt in der Mitte des freien Teils liegt */
export function panFree(map, ll) {
  const size = map.getSize(), f = freeMap(size);
  map.panTo(land() || big?.matches ? map.containerPointToLatLng(size.divideBy(2).add(map.latLngToContainerPoint(ll)).subtract([f.x, size.y / 2])) : ll);
}
/** Ränder für „ganze Strecke zeigen“, solange das Fenster offen ist (unten, quer: rechts) */
export function fitPad() {
  const w = document.getElementById('routeSheet')?.offsetWidth || 0;
  return w && w < innerWidth * 0.8 ? { paddingTopLeft: [30, land() ? 40 : 100], paddingBottomRight: [w + 40, 40], maxZoom: 16 }
    : { paddingTopLeft: [30, 90], paddingBottomRight: [30, Math.round(innerHeight * 0.5)], maxZoom: 16 };
}

let peekT = 0, full = false, wide = false, onTip = null;
function sync() {
  const min = !!low?.matches && !!bar() && document.body.classList.contains('nav-on');
  // Nur bei echter Änderung anfassen: Auch ein wirkungsloses Entfernen meldet der Beobachter unten wieder – das wäre eine Endlosschleife
  const cl = document.body.classList;
  if (cl.contains('nav-min') !== min) cl.toggle('nav-min', min);
  if (!min && cl.contains('nav-peek')) { clearTimeout(peekT); cl.remove('nav-peek'); }
  if (min !== full) { full = min; if (min) onTip?.(); }
  const im = min && land(); if (im !== wide) { wide = im; nativeSync('immersive', im); }   // Status- und Navigationsleiste des Handys mit ausblenden
}
/** Tippen auf die Karte während der Zielführung (quer oder geteilter Bildschirm): Suche, Ebenen und Knöpfe für ein paar Sekunden zeigen bzw. gleich wieder weg */
export function tapMap() {
  if (!full) return;
  const on = document.body.classList.toggle('nav-peek'); clearTimeout(peekT);
  if (on) keep();
}
function keep() {
  peekT = setTimeout(() => {
    // Wird gerade gesucht? Dann stehen lassen
    if (document.activeElement?.closest?.('.topbar') || !document.getElementById('searchResults')?.classList.contains('hidden')) { keep(); return; }
    document.body.classList.remove('nav-peek');
  }, 7000);
}
export function initLand(tip) {
  onTip = tip; sync();
  for (const q of [mq, low]) q?.addEventListener?.('change', sync);
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}
