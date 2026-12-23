// Bild-Schleifen, die Strom sparen: requestAnimationFrame allein läuft mit 60 bis 120 Bildern je Sekunde, auch wenn nur ein Teil
// davon gezeichnet wird. Hier wird nach jedem Bild erst gewartet und dann genau ein neues Bild angefordert.

/** fn(ts) zeichnet und gibt zurück, in wie vielen ms das nächste Bild fällig ist; ohne Zahl hält die Schleife an */
export function frameLoop(fn) {
  let raf = 0, t = 0;
  const ask = () => { t = 0; raf = requestAnimationFrame(run); };
  function run(ts) {
    raf = 0; const ms = fn(ts); if (!(ms >= 0) || raf || t) return;
    if (ms > 18) t = setTimeout(ask, ms - 8); else ask();   // im Mittel vergehen 8 ms bis zum nächsten Bild
  }
  return { start() { if (!raf && !t) ask(); }, stop() { cancelAnimationFrame(raf); clearTimeout(t); raf = t = 0; }, get on() { return !!(raf || t); } };
}
/** move() verschiebt Symbole auf r; gezeichnet wird sofort in diesem Bild. Leaflet bestellt dafür sonst jedes Mal ein zweites Bild */
export function drawNow(r, move) {
  if (r._redrawRequest || !r._map) { move(); return; }   // ist ohnehin schon bestellt
  r._redrawRequest = -1;
  try { move(); } finally { r._redrawRequest = null; if (r._redrawBounds && r._map && r._ctx) r._redraw(); }
}
/** Verdeckt gerade eine ganze Seite (Einstellungen, Über die App …) die Karte? Dann muss sich darunter nichts bewegen */
export const covered = () => !!document.querySelector('.page.open');
/** … und braucht die offene Seite auch keine frischen Positionen? Markierungen und Beobachtungskreise zeigen, was zuletzt gesehen wurde */
export const resting = () => !!document.querySelector('.page.open:not(#marksPage, #watchPage)');
