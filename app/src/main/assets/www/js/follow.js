// Karte läuft mit dem eigenen Standort mit (GPS-Knopf) und dreht sich auf Wunsch in Blickrichtung. Beides endet erst, wenn man die Karte
// selbst verschiebt oder etwas anderes öffnet, das woanders liegt (Suchtreffer, Fahrzeug, ganze Strecke). Zoomen beendet es nicht.

/**
 * ctx: { map, glide, me(): Standort auf der Karte | null, locate(): Standort einschalten, meldet sich mit arrive(), heading(): Grad | null,
 * guided(): eine Zielführung bewegt die Karte selbst, paused(): ein Fenster liegt über der Karte, begin(): anderes Verfolgen beenden, changed() }
 */
export function createFollow(ctx) {
  const { map, glide } = ctx;
  let on = false, face = false, here = false, own = 0;   // here: der Standort ist im Bild, ab jetzt läuft die Karte mit

  function sync() {
    if (ctx.guided()) return;
    glide.camera(on && here && !ctx.paused() ? { follow: true, rotate: face, look: true, y: face ? 0.68 : 0.55 } : null);
  }
  function end() {
    if (!on) return; on = face = here = false; map.off('moveend', landed); sync(); ctx.changed();
  }
  const landed = () => { here = true; sync(); };
  /** Standort ist bekannt: hinfliegen, falls er nicht im Bild oder zu klein ist, danach mitlaufen */
  function arrive(zoom = 16) {
    const p = ctx.me(); if (!on || !p) return;
    const s = map.getSize(), c = map.latLngToContainerPoint(p), seen = c.x > 0 && c.y > 0 && c.x < s.x && c.y < s.y;
    map.off('moveend', landed);
    if (seen && map.getZoom() >= zoom) { landed(); return; }
    here = false; sync(); map.once('moveend', landed);
    own++; try { map.flyTo(p, seen || map.getZoom() >= zoom ? Math.max(map.getZoom(), zoom) : 16, { duration: 0.6 }); } finally { own--; }
  }
  /** Nur hinsehen, z. B. auf den letzten Standort, während der neue noch gesucht wird. Das Mitlaufen bleibt an */
  function peek(p, zoom = 15) { own++; try { map.flyTo(p, Math.max(map.getZoom(), zoom), { duration: 0.6 }); } finally { own--; } }
  /** turn: dazu in Blickrichtung drehen */
  function start(turn = false) {
    ctx.begin(); on = true; if (turn) face = true; ctx.changed();
    if (ctx.me()) arrive(turn ? 14 : 16); else ctx.locate();
  }
  function setFace(b) { if (face === b) return; face = b; sync(); ctx.changed(); }

  // Wer die Karte bewegt: Sprünge der App zu einem anderen Ort beenden das Mitlaufen, Zoomen nicht
  const wrap = (names, before) => { for (const k of names) { const f = map[k]; map[k] = function (...a) { before(); own++; try { return f.apply(this, a); } finally { own--; } }; } };
  wrap(['flyTo', 'panTo', 'setView'], () => { if (!own) end(); }); wrap(['setZoom', 'setZoomAround'], () => {});
  map.on('dragstart userpan', end); map.on('userturn', () => setFace(false));
  return { start, end, arrive, peek, sync, north: () => setFace(false), on: () => on, facing: () => face };
}
