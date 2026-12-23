// Fahrzeuge der laufenden Reise: Die Bahn oder der Bus, den man gleich nimmt (oder in dem man sitzt), und der
// nächste Anschluss – als eigene Symbole auf der Karte. Sie gehören zu keiner Ebene und bleiben deshalb auch
// sichtbar, wenn alle Symbole ausgeblendet sind. Die Position wird aus Fahrplan und Echtzeit berechnet; die Daten
// lädt die Reise ohnehin jede Minute (routing.js), hier entstehen keine zusätzlichen Anfragen.
import { vehiclePos } from './sources.js';
import { IconMarker, MODE_GLYPH } from './icons.js';
import { covered, drawNow, frameLoop } from './loop.js';

/** ctx: { map, renderer, liveRenderer, moving(), onTap(segs), onMove(lat, lon) = eigenes Fahrzeug ist jetzt hier } */
export function createTripVehicles({ map, renderer, liveRenderer, moving, onTap, onMove }) {
  const layer = L.layerGroup().addTo(map);
  const items = new Map();   // Fahrt-ID → { id, segs, main, marker, off, way, wayKey }
  const loop = frameLoop(glide);

  // Angezeigte Position: nach neuen Echtzeitdaten den Unterschied über 2 s ausgleichen statt zu springen
  function shown(o, p, now) {
    if (!o.off) return [p.lat, p.lon];
    const k = 1 - (now - o.off.t0) / 2000;
    if (k <= 0) { o.off = null; return [p.lat, p.lon]; }
    const e = k * k * (3 - 2 * k);
    return [p.lat + o.off.dLat * e, p.lon + o.off.dLon * e];
  }
  function drop(o) { if (o.marker) layer.removeLayer(o.marker); if (o.way) layer.removeLayer(o.way); items.delete(o.id); }
  // Weg des Fahrzeugs bis zum eigenen Einstieg: dünn gestrichelt
  function drawWay(o, p) {
    const i = o.segs.indexOf(p.seg), upTo = o.boardAt ?? 0;   // boardAt: Nummer des Einstiegshalts
    const key = i < upTo ? `${i}|${upTo}|${o.segs[0].dep}|${o.segs.length}` : '';
    if (key === o.wayKey) return;
    o.wayKey = key;
    if (o.way) { layer.removeLayer(o.way); o.way = null; }
    if (!key) return;
    const pts = o.segs.slice(i, upTo).flatMap((s) => s.pts);
    if (pts.length > 1) o.way = L.polyline(pts, { renderer, color: o.color, weight: 3, opacity: 0.6, dashArray: '3 7', interactive: false }).addTo(layer);
  }
  function step(now, quick) {
    const z = map.getZoom(), min = 0.35 * 360 / (256 * 2 ** z);
    for (const o of [...items.values()]) {
      const p = vehiclePos(o.segs, now);
      if (!p) { drop(o); continue; }
      const q = shown(o, p, now); if (o.main) onMove?.(q[0], q[1]);
      if (!o.marker) {
        o.marker = new IconMarker(q, { renderer: liveRenderer, size: 30, min: 16, key: 'vehicle:' + o.id, glyph: MODE_GLYPH[o.mode] || 'bus-front', color: o.color, ring: '#ffffff', live: true, smooth: true });
        o.marker.on('click', (ev) => { L.DomEvent.stop(ev); onTap(o.segs); });
        layer.addLayer(o.marker);
      } else {
        const ll = o.marker.getLatLng();
        if (Math.abs(ll.lat - q[0]) > min || Math.abs(ll.lng - q[1]) > min) o.marker.setLatLng(q);
      }
      if (quick) continue;
      const size = o.main ? 38 : 30; o.marker.options.min = o.main ? 24 : 16;
      if (o.marker.options.size !== size) o.marker.setStyleIcon(o.marker.options.glyph, o.color, size);
      const late = p.seg.realTime ? Math.round((p.seg.dep - p.seg.schedDep) / 60000) : 0;
      o.marker.setLabel(`${o.name || ''}${late > 0 ? ` +${late}` : ''}`.trim());
      drawWay(o, p);
    }
  }
  function glide() {
    const z = map.getZoom(); if (!items.size || document.hidden || z < 13 || covered()) return undefined;   // tick() startet jede Sekunde neu
    if (!moving()) drawNow(liveRenderer, () => step(Date.now(), true));
    return z < 15 ? 125 : z < 16 ? 66 : 40;
  }
  return {
    /** Fahrzeuge setzen: [{ id, segs, main, name, mode, color, boardAt }] – fehlende verschwinden */
    set(list) {
      const now = Date.now(), ids = new Set(list.map((x) => x.id));
      for (const o of [...items.values()]) if (!ids.has(o.id)) drop(o);
      for (const x of list) {
        const o = items.get(x.id);
        if (!o) { items.set(x.id, { ...x, marker: null, off: null, way: null, wayKey: '' }); continue; }
        if (o.segs !== x.segs) {
          const p = vehiclePos(x.segs, now), ll = o.marker?.getLatLng();
          if (p && ll) {
            const dLat = ll.lat - p.lat, dLon = ll.lng - p.lon;
            o.off = Math.abs(dLat) + Math.abs(dLon) < 0.004 ? { dLat, dLon, t0: now } : null;
          }
          o.wayKey = '';
        }
        Object.assign(o, x);
      }
      this.tick(now);
    },
    /** jede Sekunde: Position, Größe, Beschriftung */
    tick(now = Date.now()) {
      if (!items.size) return;
      step(now, false);
      if (items.size && !document.hidden) loop.start();
    },
    pos(id, now = Date.now()) { const o = items.get(id); return o ? vehiclePos(o.segs, now) : null; },
    segs: (id) => items.get(id)?.segs || null,
    /** Zeigt die Reise dieses Fahrzeug schon? (dieselbe Fahrt, auch aus einer anderen Fahrplanquelle) */
    has(id, p) {
      if (!items.size) return false;
      if (items.has(String(id))) return true;
      if (!p) return false;
      for (const o of items.values()) {
        if (!o.name || o.name !== p.seg.name) continue;
        const q = vehiclePos(o.segs, Date.now());
        if (q && q.seg.to === p.seg.to && map.distance([q.lat, q.lon], [p.lat, p.lon]) < 400) return true;
      }
      return false;
    },
    clear() { for (const o of [...items.values()]) drop(o); loop.stop(); },
  };
}
