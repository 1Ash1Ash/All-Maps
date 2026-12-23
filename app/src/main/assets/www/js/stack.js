// Gleiches Symbol am selben Fleck: ein Symbol mit Anzahl statt mehrerer übereinander (4 E-Scooter nebeneinander, 3 Artikel zum selben Gebäude …).
// Antippen zeigt die Liste – es geht nichts verloren.

// Umkreis (m), in dem Einträge einer Ebene als „derselbe Fleck“ gelten; sonst nur fast deckungsgleiche
const NEAR = { scooters: 12, bikes: 12, cars: 12, wiki: 15, chargers: 30, lifts: 25, autobahn: 30, parklive: 15, fuelprices: 15 };
export const nearOf = (layer) => NEAR[layer] || 6;
const NOUN = { scooters: 'E-Scooter', bikes: 'Leihräder und Stationen', cars: 'Carsharing-Angebote', wiki: 'Wikipedia-Artikel', chargers: 'Ladesäulen', lifts: 'Aufzüge', autobahn: 'Meldungen', warnings: 'Warnungen', parklive: 'Parkhäuser' };
export const stackTitle = (layer, n, kind) => (NOUN[layer] ? `${n} ${NOUN[layer]}` : kind ? `${n} × ${kind}` : `${n} Einträge an dieser Stelle`);

/** Gruppen gleicher Einträge: [[a, b], [c], …] in der alten Reihenfolge; keyOf = was gleich sein muss (null = nie zusammen), R = Umkreis in m */
export function groupNear(items, keyOf, R) {
  const grids = new Map(), out = [], DEG = 111320, cell = R / DEG;
  // Spaltenbreite für den nördlichsten Eintrag: überall mindestens R, damit die Nachbarzellen reichen
  let k = 1; for (const it of items) k = Math.min(k, Math.cos(it.lat * Math.PI / 180)); const w = cell / Math.max(k, 0.01);
  for (const it of items) {
    const key = keyOf(it), g = [it];
    if (key == null) { out.push(g); continue; }
    let grid = grids.get(key); if (!grid) grids.set(key, grid = new Map());
    const y = Math.floor(it.lat / cell), x = Math.floor(it.lon / w);
    let hit = null, best = R;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const l = grid.get((y + dy) * 16777216 + x + dx); if (!l) continue;
      for (const o of l) {
        const d = Math.hypot((o[0].lat - it.lat) * DEG, (o[0].lon - it.lon) * DEG * Math.cos(it.lat * Math.PI / 180));
        if (d <= best) { best = d; hit = o; }
      }
    }
    if (hit) { hit.push(it); continue; }
    out.push(g);
    const id = y * 16777216 + x, l = grid.get(id);
    if (l) l.push(g); else grid.set(id, [g]);
  }
  return out;
}
/** Aussehen der Gruppe: das beste Angebot zählt (frei vor belegt, voller vor leerem Akku); bei Aufzügen die Störung */
export const bestLook = (g, layer) => (layer === 'lifts' && g.find((x) => x.badges?.[0]?.cls === 'closed')) || g.find((x) => x.badges?.[0]?.cls === 'open' && !x.dim) || g.find((x) => !x.dim) || g[0];
