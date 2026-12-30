// Datenquellen. Jede Funktion holt Daten direkt bei der öffentlichen Quelle.

import { httpJson } from './net.js';
import { breathe, pacer, runNow, runPaced } from './pace.js';
import { overpass, overpassFreeIn, oldSince } from './overpass.js';
import { OSM_LAYERS, classifyAll } from './layers.js';
import { settings } from './settings.js';
import { oops } from './errlog.js';

// ---------------------------------------------------------------------------
// Hilfsfunktionen
// Zahl aus fremden Daten (oder null). Verhindert, dass Text in Stil-/HTML-Werte gelangt.
export const num = (v) => {
  if (v == null || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v) => (v == null ? '' : String(v));
export function distM(aLat, aLon, bLat, bLon) {
  const R = 6371000, toR = Math.PI / 180;
  const dLat = (bLat - aLat) * toR, dLon = (bLon - aLon) * toR;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * toR) * Math.cos(bLat * toR) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

const normCache = new Map(); // gleiche Namen („REWE“) kommen sehr oft vor
function normName(s) {
  if (!s) return '';
  if (typeof s !== 'string') s = String(s);
  const known = normCache.get(s);
  if (known !== undefined) return known;
  let n = s.toLowerCase();
  if (/[^\x20-\x7e]/.test(n)) n = n.replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f’‘´]/g, '');  // Café = Cafe
  n = n.replace(/['`]/g, '')                        // McDonald's = McDonalds
    .replace(/^s\s*\+\s*u\s+/, '').replace(/\bhbf\b/, 'hauptbahnhof')
    .replace(/[\s,.\-–/()]+/g, ' ')
    .replace(/\b(bahnsteig|gleis|steig|platform)\s*\w*$/, '')
    .trim();
  if (normCache.size > 10000) normCache.clear();
  normCache.set(s, n);
  return n;
}

// ---------------------------------------------------------------------------
// OpenStreetMap über Overpass
let overpassFails = 0; // Fehlschläge in Folge (für wachsende Wartezeit)

// Land und Bundesland der Kartenmitte (für regionale Feiertage in Öffnungszeiten).
// Eine kleine Overpass-Abfrage je ~5-km-Zelle; Ergebnis zwischengespeichert.
const regionCache = new Map();
export async function fetchRegion(lat, lon, overpassUrl) {
  const key = `${Math.round(lat * 20)},${Math.round(lon * 20)}`;
  if (regionCache.has(key)) return regionCache.get(key);
  const q = `[out:json][timeout:15];is_in(${lat.toFixed(4)},${lon.toFixed(4)})->.a;area.a["boundary"="administrative"]["admin_level"~"^(2|4)$"];out tags;`;
  let d; try { d = await overpass(q, { server: overpassUrl, timeoutMs: 20000, single: true }); } catch ($e) { oops($e); return null; }
  let cc = '', iso = '';
  for (const el of (d && Array.isArray(d.elements) ? d.elements : [])) {
    const t = el && el.tags && typeof el.tags === 'object' ? el.tags : {};
    if (t.admin_level === '2') cc = str(t['ISO3166-1:alpha2'] || t['ISO3166-1']).toLowerCase();
    if (t.admin_level === '4' && /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(str(t['ISO3166-2']))) iso = str(t['ISO3166-2']);
  }
  if (!/^[a-z]{2}$/.test(cc)) return null;
  const r = { country_code: cc, iso };
  if (regionCache.size > 300) regionCache.clear();
  regionCache.set(key, r);
  return r;
}
/**
 * Orte der gewählten Ebenen im Kartenausschnitt. Liste mit Zusätzen:
 * `cut`: Server hat bei `max` abgeschnitten, es gibt noch mehr · `old`: Stand der Kartendaten (ms), falls stark veraltet
 */
export async function fetchPlaces({ bbox, layerIds, overpassUrl, max, signal }) {
  const layers = OSM_LAYERS.filter((l) => layerIds.includes(l.id));
  if (!layers.length) return [];
  const b = `${bbox.s.toFixed(5)},${bbox.w.toFixed(5)},${bbox.n.toFixed(5)},${bbox.e.toFixed(5)}`;
  const sel = layers.flatMap((l) => l.osm).map((s) => s + ';').join('');
  const q = `[out:json][timeout:25][bbox:${b}];(${sel});out tags center qt ${max};`;
  // Kleine Ausschnitte (Stadtviertel) beantwortet ein gesunder Server in 1–3 s, große brauchen länger
  const small = (bbox.n - bbox.s) * (bbox.e - bbox.w) < 0.004;
  let data;
  try {
    data = await overpass(q, { server: overpassUrl, patience: small ? 5000 : 9000, signal });
    overpassFails = 0;
  } catch (e) { oops(e);
    // Wann ist ein neuer Versuch sinnvoll? (für die automatische Wiederholung, mit wachsender Pause)
    if (!e.aborted) {
      // Alle Server haben Pause (z. B. Karte während einer Störung verschoben): kein weiterer Fehlschlag, es geht los, sobald der erste wieder darf
      if (!e.paused) overpassFails++;
      e.retryIn = Math.max(overpassFreeIn(overpassUrl), e.paused ? 0 : Math.min(120000, 10000 * 2 ** Math.min(4, overpassFails - 1)));
    }
    throw e;
  }
  await breathe();   // das Einlesen großer Antworten hat schon gedauert
  const items = [], pace = pacer();
  const els = Array.isArray(data.elements) ? data.elements : [];
  // Nicht mehr verarbeiten als angefragt (Schutz vor übergroßen Antworten)
  for (let i = 0; i < els.length && i < max * 3; i++) {
    if (!(i & 31) && pace.due()) await pace.rest();
    const el = els[i];
    if (!el || !el.tags || typeof el.tags !== 'object') continue;
    const lat = num(el.lat ?? el.center?.lat), lon = num(el.lon ?? el.center?.lon);
    if (lat == null || lon == null || !/^(node|way|relation)$/.test(el.type) || !/^\d+$/.test(String(el.id))) continue;
    // Tags als reine Texte übernehmen (ohne geerbte oder verschachtelte Werte)
    const tags = Object.create(null);
    for (const [k, v] of Object.entries(el.tags)) if (typeof v === 'string' || typeof v === 'number') tags[k] = String(v);
    const layer = classifyAll(tags).find((l) => layerIds.includes(l));
    if (!layer) continue;
    items.push({ id: `${el.type}/${el.id}`, osmIds: [`${el.type}/${el.id}`], layer, lat, lon, tags });
  }
  const out = await runPaced(dedupe(items), pace);
  out.cut = els.length >= max;
  out.old = oldSince(data);
  return out;
}

/** Jedes Objekt gehört zur ersten eingeschalteten passenden Ebene (Café mit WLAN: „Essen“, ist das aus: „WLAN“). */
export function relayer(places, ids) {
  const want = new Set(ids);
  return places.map((p) => {
    const layer = classifyAll(p.tags).find((l) => want.has(l));
    // Ebene gewechselt: neuer Eintrag ohne den alten Symbolschlüssel
    return !layer || layer === p.layer ? p : { id: p.id, osmIds: p.osmIds, layer, lat: p.lat, lon: p.lon, tags: p.tags, modes: p.modes, st: p.st };
  });
}
/** Orte dazugekommener Ebenen einfügen: jedes OSM-Objekt nur einmal. */
const joined = (base, extra, ids) => {
  const seen = new Set();
  for (const p of base) for (const id of p.osmIds) seen.add(id);
  return [...relayer(base, ids), ...extra.filter((p) => !p.osmIds.every((id) => seen.has(id)))];
};
export const joinPlaces = (base, extra, ids) => dedupePlaces(joined(base, extra, ids));
export const joinPaced = (base, extra, ids) => runPaced(dedupe(joined(base, extra, ids)));

// Art des Objekts (für den Vergleich, ob zwei Einträge dasselbe meinen); verschiedene Schreibweisen derselben Sache gelten als gleich
const SAME_KIND = { waste_transfer_station: 'recycling', vending_machine: 'parcel_locker', crossing: 'traffic_signals' };
function kindOf(t) {
  const k = t.amenity || t.shop || t.tourism || t.healthcare || t.leisure || t.emergency || t.man_made || t.railway || t.highway || '';
  return SAME_KIND[k] || k;
}
// In diesen Ebenen liegen verschiedene Dinge mit gleichem Namen direkt nebeneinander (Tankstelle/Ladesäule, Auto-/Fahrradparkplatz …)
const NEED_KIND = new Set(['fuel', 'parking', 'toilets', 'services', 'everyday', 'emergency', 'parcel', 'recycling']);
// Dinge, die in OSM oft einzeln eingetragen sind, obwohl sie zusammengehören (jeder Container, jede Ladesäule, jedes Gerät):
// bis zu dieser Entfernung (m) nur ein Symbol
const CLUSTER = { recycling: 40, charging_station: 30, fitness_station: 40, playground: 20, bicycle_parking: 30, motorcycle_parking: 25, toilets: 12, bbq: 20,
  parcel_locker: 12, atm: 8, post_box: 8, telephone: 8, compressed_air: 8, public_bookcase: 8, drinking_water: 8, waste_disposal: 15,
  defibrillator: 8, phone: 8, siren: 15, assembly_point: 15, mast: 10, tower: 10,
  // Blitzer: je Fahrtrichtung bzw. Spur ein eigener Eintrag an derselben Stelle; Kameras: mehrere an einem Mast
  speed_camera: 50, surveillance: 12,
  // Ampeln: je Fahrtrichtung und je Überweg ein Eintrag; eine Kreuzung ist eine Ampel
  traffic_signals: 45, bicycle_repair_station: 10, water_point: 10, sanitary_dump_station: 15 };
const YARD = 120;    // Wertstoffhof: großes Gelände, Punkt und Fläche liegen weit auseinander
const isYard = (t) => t.recycling_type === 'centre' || t.amenity === 'waste_transfer_station'
  || (!t.recycling_type && /(wertstoff|recycling|entsorgungs|bau)-?(hof|zentrum)/i.test(t.name || ''));
// Parkstreifen am Straßenrand sind oft alle paar Meter ein eigener Eintrag. Gleiche Straße und gleiche Bedingungen: ein Symbol je 35 m
const STREET = 35;
const PARK_COND = ['access', 'fee', 'restriction', 'maxstay', 'disabled', 'capacity:disabled', 'street:name', ...['access', 'fee', 'restriction', 'maxstay', 'disabled'].map((k) => k + ':conditional')];
const streetKey = (t) => (t.amenity === 'parking' && !t.name && /^(street_side|lane|on_kerb|half_on_kerb|shoulder)$/.test(t.parking || '') ? 'streifen|' + PARK_COND.map((k) => (k === 'access' && /^(yes|permissive|public)$/.test(t[k] || '') ? '' : t[k] || '')).join('|') : '');
const materials = (t) => Object.keys(t).filter((k) => k.startsWith('recycling:') && t[k] === 'yes').map((k) => k.slice(10).replace(/^glass_bottles$/, 'glass'));
// Bekommen beide dasselbe Symbol? (gleiche Rangfolge wie glyphForTags in icons.js)
const recyclingLook = (t) => (t['recycling:hazardous_waste'] === 'yes' ? 'waste' : t['recycling:clothes'] === 'yes' || t['recycling:shoes'] === 'yes' ? 'clothes'
  : t['recycling:glass_bottles'] === 'yes' || t['recycling:glass'] === 'yes' ? 'glass' : 'other');
// „Sparkasse“ und „Berliner Sparkasse“, „Deutsche Post“ und „Deutsche Post DHL“ sind derselbe Betreiber
const within = (a, b) => ` ${b} `.includes(` ${a} `);
const sameOrMissing = (a, b) => !a || !b || within(a, b) || within(b, a);
// Gehören zwei Einträge derselben Art zur selben Gruppe?
function sameCluster(a, b, an, bn, kind) {
  if (kind === 'traffic_signals') return true;
  if (kind === 'recycling') { // Altglas zu Altglas; Altkleider daneben bleibt eigenes Symbol
    if (isYard(a.tags) !== isYard(b.tags)) return false;
    if (isYard(a.tags)) return !an || !bn || an.split(' ').some((w) => w.length > 3 && within(w, bn));
    const x = materials(a.tags), y = materials(b.tags);
    return !x.length || !y.length || recyclingLook(a.tags) === recyclingLook(b.tags) || x.some((m) => y.includes(m));
  }
  const op = (t) => normName(t.operator || t.brand || t.network);
  return (!an || !bn || an === bn) && sameOrMissing(op(a.tags), op(b.tags));
}
// Mehrere Kameras an einem Mast: ein Symbol mit allen Blickrichtungen („82;267“)
const cameraDirs = (...cams) => [...new Set(cams.map((t) => t['camera:direction'] ?? t.direction).filter(Boolean).flatMap((v) => String(v).split(';').map((x) => x.trim())))].slice(0, 12).join(';');
// „Der Zauberlehrling“ und „Zauberlehrling“ sind dasselbe
const plainName = (s) => normName(s).replace(/^(der|die|das|the|zum|zur|flixbus) (?=\S{4})/, '');
const isShopFood = (l) => l === 'shops' || l === 'food';
const NAMED = new Set(['shops', 'food', 'health', 'money', 'fuel', 'services', 'tourism']);

// Führt Mehrfacheinträge zusammen: Haltestelle = Bahnsteig + Haltepunkt + Station, Laden als Punkt UND als Gebäude,
// Bäckerei als Geschäft UND als Café, „REWE“ und „REWE City“ am selben Fleck.
export const dedupePlaces = (items) => runNow(dedupe(items));
export const dedupePaced = (items) => runPaced(dedupe(items));
function* dedupe(items) {
  let step = 0;
  // Stationen zuerst, damit sie als Hauptpunkt dienen (dann Punkte, dann Flächen; sonst bleibt die Reihenfolge)
  const ranked = [[], [], [], []];
  for (const it of items) {
    const t = it.tags;
    ranked[t.public_transport === 'station' || t.railway === 'station' ? 0 : t.railway === 'halt' ? 1 : it.osmIds[0].startsWith('node') && t.highway !== 'crossing' ? 2 : 3].push(it);
  }
  // Größte erlaubte Entfernung, bei der c und it dasselbe Objekt sind (0 = verschieden)
  const reach = (c, it, cn, n, ck, k) => {
    if (k.startsWith('streifen')) return ck === k ? STREET : 0;
    if (k === 'recycling') return sameCluster(c, it, cn, n, k) ? (isYard(it.tags) ? YARD : CLUSTER.recycling) : 0;
    if (CLUSTER[k]) return ck === k && sameCluster(c, it, cn, n, k) ? (n && cn === n ? Math.max(40, CLUSTER[k]) : CLUSTER[k]) : 0;
    if (!n) return ck === k ? 3 : 0;
    const same = cn === n;
    if (it.layer === 'transit') return same ? 200 : 0;
    if (ck !== k && NEED_KIND.has(it.layer)) return 0;
    if (same) {
      if (c.layer !== it.layer) return 25;
      // Punkt und Gebäude desselben Ladens: Mitte des Gebäudes liegt oft weit vom Punkt weg
      return ck === k && c.id.startsWith('node') !== it.id.startsWith('node') ? 90 : 40;
    }
    const [a, b] = cn.length < n.length ? [cn, n] : [n, cn];
    return ck === k && a.length >= 4 && b.startsWith(a + ' ') ? 30 : 0;
  };
  const out = [];
  const merge = (hit, it, grouped) => {
    const h = hit.tags, t = it.tags;
    // Mehrere Einzelstücke (Punkt + Punkt): Plätze und Stecker zusammenzählen; fehlt eine Platzzahl, ist die Summe unbekannt.
    // Punkt + Fläche ist dagegen meist dasselbe Stück, doppelt eingetragen
    const pieces = grouped && hit.id[0] === it.id[0] && !it.osmIds.some((x) => hit.osmIds.includes(x)), a = num(h.capacity), b = num(t.capacity);
    const cams = h.highway === 'speed_camera' && t.highway === 'speed_camera', dirs = cams || (h.man_made === 'surveillance' && t.man_made === 'surveillance') ? cameraDirs(h, t) : '';
    // Verschiedene Tempolimits je Richtung: alle behalten, das kleinste zuerst
    const limits = cams ? [...new Set([h.maxspeed, t.maxspeed].filter(Boolean).flatMap((x) => x.split(';').map((y) => y.trim())))].sort((x, y) => (parseInt(x, 10) || 999) - (parseInt(y, 10) || 999)).join(';') : '';
    for (const [k, v] of Object.entries(t)) {
      if (h[k] == null || h[k] === '') h[k] = v;
      else if (!grouped || !/^(recycling|socket):[^:]+$/.test(k)) continue;
      else if (v === 'yes') h[k] = v;
      else if (pieces && num(h[k]) != null && num(v) != null) h[k] = String(num(h[k]) + num(v));
    }
    if (pieces && a != null && b != null) h.capacity = String(a + b); else if (pieces) delete h.capacity;
    if (dirs) h['camera:direction'] = dirs;
    if (limits) h.maxspeed = limits;
    hit.osmIds.push(...it.osmIds.filter((x) => !hit.osmIds.includes(x)));
    addModes(hit, it.tags);
  };
  // Raster je Namensanfang: nur Nachbarzellen vergleichen statt alle (bei vielen Objekten sonst sehr langsam)
  const grids = new Map();
  for (const group of ranked) for (const it of group) {
    if (!(++step & 31)) yield;
    const name = plainName(it.tags.name), street = streetKey(it.tags), kind = street || kindOf(it.tags);
    const cl = street ? STREET : kind === 'recycling' ? YARD : CLUSTER[kind];
    const r = cl ? Math.max(40, cl) : !name ? 3 : it.layer === 'transit' ? 200 : 90;
    const cell = r / 111000 * 1.05; // Zellgröße in Grad ≥ Radius → Nachbarzellen reichen (Längengrad bis 72° Breite)
    const cx = Math.floor(it.lat / cell), cy = Math.floor(it.lon / (cell / 0.3));
    const sp = name.indexOf(' ');
    const base = (isShopFood(it.layer) ? 'sf' : it.layer) + '|' + (name && !cl ? (sp < 0 ? name : name.slice(0, sp)) : ' ' + kind);
    let grid = grids.get(base), hit = null, ent = null;
    if (grid) {
      let best = Infinity;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const list = grid.get(cellKey(cx + dx, cy + dy)); if (!list) continue;
        for (const e of list) {
          const max = reach(e.it, it, e.name, name, e.kind, kind); if (!max) continue;
          const d = distM(e.lat, e.lon, it.lat, it.lon);
          if (d <= max && d < best) { best = d; hit = e.it; ent = e; }
        }
      }
    } else grids.set(base, grid = new Map());
    if (hit) {
      merge(hit, it, !!cl);
      // Ampel: das Symbol steht in der Mitte der Kreuzung
      if (kind === 'traffic_signals') { const n = ++ent.n; hit.lat += (it.lat - hit.lat) / n; hit.lon += (it.lon - hit.lon) / n; if (it.tags.highway === kind) hit.tags.highway = kind; }
      continue;
    }
    if (!(it.modes instanceof Set)) it.modes = new Set();
    addModes(it, it.tags);
    addToCell(grid, cellKey(cx, cy), { it, name, kind, lat: it.lat, lon: it.lon, n: 1 });
    out.push(it);
  }
  yield;
  // Namenloser Eintrag direkt neben einem benannten derselben Art (Gebäude ohne Namen + Punkt mit Namen)
  const CELL = 0.0003, named = new Map(), gone = new Set();
  const sf = out.filter((it) => NAMED.has(it.layer) && !CLUSTER[kindOf(it.tags)]);
  const at = (it) => [Math.floor(it.lat / CELL), Math.floor(it.lon / (CELL / 0.3))];
  for (const it of sf) if (it.tags.name) {
    const k = kindOf(it.tags); let g = named.get(k); if (!g) named.set(k, g = new Map());
    addToCell(g, cellKey(...at(it)), it);
  }
  for (const it of sf) {
    if (it.tags.name) continue;
    const g = named.get(kindOf(it.tags)); if (!g) continue;
    const [cx, cy] = at(it);
    for (let dx = -1; dx <= 1 && !gone.has(it); dx++) for (let dy = -1; dy <= 1 && !gone.has(it); dy++) {
      // Zwei Punkte im Ärztehaus sind meist zwei Praxen: dort nur Punkt + Gebäude zusammenführen
      const hit = (g.get(cellKey(cx + dx, cy + dy)) || []).find((c) => (it.layer !== 'health' || c.id[0] !== it.id[0]) && distM(c.lat, c.lon, it.lat, it.lon) <= (it.layer === 'tourism' && c.id[0] !== it.id[0] ? 25 : 12));
      if (hit) { merge(hit, it); gone.add(it); }
    }
  }
  return gone.size ? out.filter((it) => !gone.has(it)) : out;
}
const cellKey = (x, y) => x * 8388608 + y;   // Rasterzelle als eine Zahl (|y| < 2^22: Zellen ab 3 m Größe)
function addToCell(grid, key, v) { const l = grid.get(key); if (l) l.push(v); else grid.set(key, [v]); }

function addModes(it, t) {
  if (it.layer !== 'transit') return;
  if (t.highway === 'bus_stop' || t.bus === 'yes') it.modes.add('Bus');
  if (t.railway === 'tram_stop' || t.tram === 'yes') it.modes.add('Tram');
  if (t.train === 'yes' || t.railway === 'station' || t.railway === 'halt') it.modes.add('Bahn');
  if (t.subway === 'yes' || t.station === 'subway') it.modes.add('U-Bahn');
  if (t.light_rail === 'yes' || t.station === 'light_rail') it.modes.add('S-Bahn');
  if (t.amenity === 'ferry_terminal' || t.ferry === 'yes') it.modes.add('Fähre');
}

// ---------------------------------------------------------------------------
// Flugzeuge (ADS-B). Mehrere Quellen möglich; Zusammenführung über die
// eindeutige ICAO-Transponderadresse (hex), die neueste Position gewinnt.
const FT = 0.3048, KT = 1.852;

// Rettungs-, Polizei-, Feuerwehr- und SAR-Luftfahrzeuge an Rufzeichen und Betreiber erkennen.
// Bodenfahrzeuge (Streifenwagen, RTW, Löschfahrzeuge) senden keine öffentlichen Positionsdaten.
const ROLE_CALL = [
  [/^(CHX|SAZ|HLE|LIFE|MEDIC|HEMS|CHRIS|ADAC|DRF|SAMU|RESQ|RSCU|HELIMED)(\d|$)/, 'rescue'],
  [/^(POL|BPO|NPAS|PLC|POLICE|COPTER|PIROL|EDELWEISS|LIBELLE|BUSSARD|HUMMEL|SPERBER|FALKE|ADLER)(\d|$)/, 'police'],
  [/^(FIRE|CALFIRE|CFR|FW)(\d|$)/, 'fire'],
  [/^(SAR|RESCUE|SRCH|CG|CGD|KUSTV|COASTGUARD)(\d|$)/, 'sar'],
];
const ROLE_OP = [
  [/polizei|police|politie|polis|policja|gendarmerie|carabinieri|guardia civil|bundespolizei|sheriff|constabulary/i, 'police'],
  [/feuerwehr|fire (dep|serv|brig|auth)|cal ?fire|pompiers|bomberos|vigili del fuoco/i, 'fire'],
  [/luftrettung|rettung|rescue|ambulan|air medical|medical|hems|christophorus|rega\b|drf|adac|samu|helimed|careflight|lifeflight|life flight|medevac|notarzt/i, 'rescue'],
  [/coast ?guard|küstenwache|kystvakt|search and rescue|sar\b|seenot/i, 'sar'],
];
export function flightRole(f) {
  const cs = String(f.callsign || '').toUpperCase().replace(/\s+/g, '');
  for (const [re, r] of ROLE_CALL) if (re.test(cs)) return r;
  for (const [re, r] of ROLE_OP) if (re.test(f.ownOp || '')) return r;
  return '';
}
// Hubschrauber: ADS-B-Kategorie A7 („Rotorcraft“); fehlt sie, am Typkürzel (ICAO) oder am Namen des Musters
const HELI_TYPE = /^(A109|A119|A129|A139|A149|A16[09]|A18[09]|ALH|ALO[23]|AS3[235B]|AS50|AS55|AS65|B06T?|B105|B212|B214|B222|B230|B407|B412|B427|B429|B430|B47[GJ]|B505|BK17|CDUS|EC[2347]5|EC[1235]0|EC20|EC55|EH10|EN28|EN48|EXPL|G2CA|GAZL|H12T|H160|H2|H4[67]|H500|H53S?|H6[04]|H269|HUCO|KA2[5679]|KA32|KA5[02]|KMAX|LAMA|LYNX|MD52|MD60|MI(2|4|6|8|10|14|17|24|26|28|34|38)|NH90|OH1|PUMA|R22|R44|R66|S51|S52|S55P?|S58[PT]?|S61R?|S62|S64|S65C?|S76|S92|SCOU|SUCO|TIGR|UH1Y?|UH12|WASP|WESX|X2|X3|X49)$/;
export const isHeli = (f) => f.cat === 'A7' || (!/^A[1-6]$|^B/.test(f.cat || '') && (HELI_TYPE.test(String(f.type || '').toUpperCase()) || /helicopter|hubschrauber|eurocopter/i.test(f.desc || '')));
export const isGyro = (f) => isHeli(f) && /\b(magni|rotorsport|auto-?gyro|gyro|ela aviacion|celier|trendak)/i.test(f.desc || '');   // Tragschrauber
export const ROLE_INFO = { rescue: ['Rettung', '#ef4444'], police: ['Polizei', '#3b82f6'], fire: ['Feuerwehr', '#f97316'], sar: ['Seenot-/Suchrettung', '#eab308'] };

function fromReadsb(data, srcName) {
  const now = data.now ? (data.now < 1e12 ? data.now * 1000 : data.now) : Date.now();
  // Bodenfahrzeuge und Hindernisse (ADS-B-Kategorie C…) ausblenden
  const list = data.ac || data.aircraft;
  return (Array.isArray(list) ? list.slice(0, 5000) : []).filter((a) => a && num(a.lat) != null && num(a.lon) != null && !/^C/.test(str(a.category))).map((a) => ({
    hex: str(a.hex).toLowerCase().replace('~', '').replace(/[^0-9a-z]/g, ''),
    callsign: str(a.flight).trim(),
    reg: str(a.r), type: str(a.t), desc: str(a.desc), cat: /^[AB]\d$/.test(str(a.category)) ? str(a.category) : '',
    lat: num(a.lat), lon: num(a.lon),
    onGround: a.alt_baro === 'ground',
    altM: typeof a.alt_baro === 'number' ? Math.round(a.alt_baro * FT) : (typeof a.alt_geom === 'number' ? Math.round(a.alt_geom * FT) : null),
    speedKmh: num(a.gs) != null ? Math.round(num(a.gs) * KT) : null,
    track: num(a.track) ?? num(a.true_heading),
    vrateMs: num(a.baro_rate) != null ? +(num(a.baro_rate) * FT / 60).toFixed(1) : null,
    squawk: str(a.squawk),
    ownOp: str(a.ownOp).slice(0, 120),
    seenAt: now - (num(a.seen_pos) ?? num(a.seen) ?? 0) * 1000,
    src: [srcName],
  })).map((f) => Object.assign(f, { role: flightRole(f) }));
}

function rateLimitMsg(e, what) {
  if (e.status === 429) throw Object.assign(new Error(`${what}: Abruflimit erreicht, später erneut`), { status: 429 });
  throw e;
}

export const FLIGHT_SOURCES = {
  adsbfi: { name: 'adsb.fi', note: 'Ohne Anmeldung · max. 1 Abruf/Sekunde', minGapMs: 1000,
    fetch: (c, rNm) => httpJson(`https://opendata.adsb.fi/api/v2/lat/${c.lat.toFixed(4)}/lon/${c.lon.toFixed(4)}/dist/${rNm}`).then((d) => fromReadsb(d, 'adsb.fi'), (e) => rateLimitMsg(e, 'adsb.fi')) },
  adsblol: { name: 'adsb.lol', note: 'Ohne Anmeldung · max. 500 Abrufe/Tag, daher höchstens alle 3 Minuten', minGapMs: 180000,
    fetch: (c, rNm) => httpJson(`https://api.adsb.lol/v2/point/${c.lat.toFixed(4)}/${c.lon.toFixed(4)}/${rNm}`).then((d) => fromReadsb(d, 'adsb.lol'), (e) => rateLimitMsg(e, 'adsb.lol')) },
};

const flightGate = {}, flightLast = {}, flightPause = {};   // flightPause: Meldung, solange eine Quelle nach „zu viele Anfragen“ ruht
/** So viele Millisekunden warten, bis eine der Quellen wieder gefragt werden darf (0 = sofort oder erst in Minuten) */
export function flightGap(sources) {
  const w = Math.min(...sources.map((k) => (flightGate[k] || 0) - Date.now()));
  return w > 0 && w < 2000 ? w : 0;
}
/** onPart(list): Zwischenstand, sobald eine Quelle geantwortet hat und auf andere noch gewartet wird. */
export async function fetchFlights({ bbox, sources, onPart }) {
  const c = { lat: (bbox.n + bbox.s) / 2, lon: (bbox.e + bbox.w) / 2 };
  const halfDiag = distM(c.lat, c.lon, bbox.n, bbox.e);
  const rNm = Math.max(5, Math.min(250, Math.ceil(halfDiag / 1852)));  // Seemeilen
  // Faire Nutzung: Mindestabstand je Quelle, nach "zu viele Anfragen" (429) eine Pause
  const now = Date.now();
  const active = sources.filter((k) => now >= (flightGate[k] || 0));
  const inView = (f) => f.lat >= bbox.s - 0.5 && f.lat <= bbox.n + 0.5 && f.lon >= bbox.w - 0.5 && f.lon <= bbox.e + 0.5;
  let open = active.length;
  const results = await Promise.allSettled(sources.map((k) => {
    // Quelle gerade in der Pause: letztes Ergebnis weiterverwenden (bis 4 min alt)
    if (!active.includes(k)) {
      if (flightPause[k]) { open--; return Promise.reject(flightPause[k]); }
      const last = flightLast[k];
      return Promise.resolve(last && now - last.t < 240000 ? last.list : []);
    }
    flightGate[k] = Date.now() + (FLIGHT_SOURCES[k].minGapMs || 0);
    delete flightPause[k];
    return FLIGHT_SOURCES[k].fetch(c, rNm).then((list) => {
      flightLast[k] = { t: Date.now(), list };
      if (--open > 0) onPart?.(list.filter((f) => f.hex && inView(f)));
      return list;
    }, (e) => {
      open--;
      if (e.status === 429) { flightGate[k] = Date.now() + 5 * 60000; flightPause[k] = e; }
      throw e;
    });
  }));
  const byHex = new Map();
  const errors = [];
  results.forEach((r, i) => {
    if (r.status === 'rejected') { errors.push(r.reason.status === 429 ? r.reason.message : `${FLIGHT_SOURCES[sources[i]].name}: ${r.reason.message}`); return; }
    for (const f of r.value) {
      if (!f.hex) continue;
      const prev = byHex.get(f.hex);
      if (!prev) { byHex.set(f.hex, f); continue; }
      const [newer, older] = f.seenAt > prev.seenAt ? [f, prev] : [prev, f];
      for (const [k, v] of Object.entries(older)) if (newer[k] == null || newer[k] === '') newer[k] = v;
      newer.src = [...new Set([...prev.src, ...f.src])];
      byHex.set(f.hex, newer);
    }
  });
  return { list: [...byHex.values()].filter(inView), errors };
}

// ---------------------------------------------------------------------------
// Schiffe (AIS) ohne Schlüssel: Open Waters (offenes Empfänger-Netz). Lage und Namen aller Schiffe im Ausschnitt als eine Liste, einmal
// je Minute; ganz nah herangezoomt zusätzlich jede Meldung sofort über eine offene Verbindung. Antwortet der Dienst nicht oder ist der
// Ausschnitt zu groß, springt für die Ostsee Digitraffic ein (Finnische Verkehrsbehörde). Zusammengeführt über die MMSI (Schiffsnummer).
const OW = 'ais.openwaters.io/v1', OW_AREA = 40;   // größter Ausschnitt in Quadratgrad (erlaubt wären 100)
const OW_NEAR = 11, OW_LIVE = 12;                  // ab diesen Zoomstufen auch liegende Schiffe bzw. jede Meldung sofort
const SHIP_MAX = 4000, MOVING = 0.5;               // Obergrenze für Speicher und Anzeige; ab so viel Knoten fährt ein Schiff
const SHIP_OLD = 20 * 60000, SHIP_OLD_MOORED = 3 * 3600000;
const shipAge = (sog) => (sog > MOVING ? SHIP_OLD : SHIP_OLD_MOORED);
const shipUrl = (b, far) => `https://${OW}/vessels?bbox=${[b.s, b.w, b.n, b.e].map((x) => x.toFixed(3)).join(',')}&kind=vessel&${far ? `min_sog=${MOVING}` : 'max_age=3h'}`;
const area = (b) => Math.max(0, b.n - b.s) * Math.max(0, b.e - b.w);
const grow = (b, f) => { const y = (b.n - b.s) * (f - 1) / 2, x = (b.e - b.w) * (f - 1) / 2; return { s: Math.max(-90, b.s - y), n: Math.min(90, b.n + y), w: Math.max(-180, b.w - x), e: Math.min(180, b.e + x) }; };
const holds = (a, b) => b.s >= a.s && b.n <= a.n && b.w >= a.w && b.e <= a.e;
/** Woher die Daten eines Schiffs stammen (Nennung laut Lizenz) */
const SHIP_SRC = { aishub: 'AISHub', kystverket: 'Kystverket (NLOD)', barentswatch: 'BarentsWatch / Kystverket (NLOD)', digitraffic: 'Fintraffic / digitraffic.fi (CC BY 4.0)' };
const shipSource = (x) => { const k = str(x).split(':')[0]; return SHIP_SRC[k] || 'freiwillige Empfänger (ODbL 1.0)'; };
/** Alle Schiffe in einem Rechteck, einmalig (Beobachtungskreise) */
export async function fetchShips(b) {
  const s = new ShipStream(() => {}, () => {}), d = await httpJson(shipUrl(b, false), { direct: true, timeoutMs: 20000 });
  for (const f of Array.isArray(d?.features) ? d.features : []) s.put(f);
  return [...s.ships.values()];
}
export class ShipStream {
  /** onStatus(Text, Fehler?); keep(mmsi): dieses Schiff auch liegend behalten, wenn weit draußen nur fahrende gefragt sind */
  constructor(onUpdate, onStatus, keep = () => false) {
    this.ships = new Map(); this.onUpdate = onUpdate; this.onStatus = onStatus; this.keep = keep;
    this.on = false; this.view = null; this.box = null; this.at = 0; this.gen = 0; this.sock = null; this.tries = 0;
  }
  /** Nur fahrende Schiffe (weit herausgezoomt)? */
  get far() { return !this.view || this.view.zoom < OW_NEAR; }
  /** tell: gerade von Hand eingeschaltet – einmal sagen, wenn hier kein Schiff gemeldet ist (sonst sähe die leere Karte wie ein Fehler aus) */
  start(view, tell = false) { this.stop(true); this.tell = tell; this.resume(view); }
  /** Weiter nach pause(): Was seitdem nicht zu alt geworden ist, steht noch da */
  resume(view) {
    this.pause();
    this.on = true; this.view = view; this.at = 0; this.prune();
    this.pruneT = setInterval(() => this.prune(), 60000);
    this.pollT = setInterval(() => this.load(), 15000);
    this.load(); this.live();
  }
  /** Sofort neu laden (Knopf „Aktualisieren“); was da ist, bleibt bis dahin stehen */
  refresh() { this.at = 0; this.load(); }
  updateBbox(view) {
    if (!this.on) return;
    this.view = view;
    // Die laufende Anfrage gilt einer ganz anderen Gegend: nicht auf sie warten
    if (this.want && !(this.want.n > view.s && this.want.s < view.n && this.want.e > view.w && this.want.w < view.e)) this.ctrl?.abort();
    // Schiffe weit außerhalb des neuen Ausschnitts verwerfen, damit die Obergrenze nicht von alten Gebieten belegt bleibt
    const b = grow(view, 3); let removed = false;
    for (const [k, s] of this.ships) if (s.lat == null || s.lat < b.s || s.lat > b.n || s.lon < b.w || s.lon > b.e) { this.ships.delete(k); removed = true; }
    if (removed) this.onUpdate(this.ships);
    this.load(); this.live();
  }
  /** Liste laden, wenn der Ausschnitt nicht mehr in der letzten liegt oder sie älter als eine Minute ist (mit offener Verbindung: vier) */
  async load() {
    const v = this.view, now = Date.now(), far = this.far;
    if (!this.on || !v) return;
    const fresh = now - this.at < (this.sock?.up ? 240000 : 60000);
    if (this.box && fresh && this.boxFar === far && holds(this.box, v)) return;
    if (this.busy) { this.again = true; return; }
    // Höchstens 15 Abrufe je Minute (erlaubt sind 20)
    const wait = (this.last || 0) + 4000 - now;
    if (wait > 0) { clearTimeout(this.laterT); this.laterT = setTimeout(() => this.load(), wait); return; }
    this.busy = true; this.last = now;
    const gen = this.gen, ok = () => this.on && gen === this.gen;
    try {
      const a = area(v), b = a <= OW_AREA ? grow(v, Math.min(far ? 1.8 : 1.5, Math.sqrt(OW_AREA / Math.max(a, 0.001)))) : null;
      let err = null;
      this.want = b; this.ctrl = new AbortController();
      if (b) try {
        const d = await httpJson(shipUrl(b, far), { direct: true, timeoutMs: 20000, signal: this.ctrl.signal });
        if (!ok()) return;
        // Liegende Schiffe sind weit draußen unsichtbar: Platz für die fahrenden machen
        if (far && !this.boxFar) for (const [k, s] of this.ships) if (!(s.sog > MOVING) && !this.keep(k)) this.ships.delete(k);
        for (const f of Array.isArray(d?.features) ? d.features : []) this.put(f);
        Object.assign(this, { box: b, at: Date.now(), boxFar: far });
      } catch (e) { oops(e); if (!ok()) return; if (e.aborted) { this.again = true; return; } err = e; }
      if ((!b || err) && this.openArea(v)) { await this.loadBaltic(v, ok); if (!ok()) return; if (this.balticAt >= now) err = null; }
      this.onUpdate(this.ships);
      const w = this.view, none = this.tell && b && !err && ![...this.ships.values()].some((s) => s.lat >= w.s && s.lat <= w.n && s.lon >= w.w && s.lon <= w.e);
      if (err) this.onStatus(`Schiffe: ${err.message || 'Fehler'}`, true);
      else this.onStatus(none ? 'Schiffe: Hier meldet gerade kein Empfänger ein ' + (far ? 'fahrendes ' : '') + 'Schiff' : b ? '' : this.openArea(v) ? 'Schiffe: so weit draußen nur in der Ostsee' : 'Schiffe: näher heranzoomen');
      if (!err) this.tell = false;
      if (err || !b) Object.assign(this, { box: v, at: Date.now(), boxFar: far });   // nicht alle 15 Sekunden erneut versuchen
    } finally {
      this.busy = false; this.want = null;
      if (this.again) { this.again = false; if (this.on) this.load(); }
    }
  }
  /** Ein Schiff aus der Liste (GeoJSON) übernehmen */
  put(f) {
    const p = f?.properties, c = f?.geometry?.coordinates, mmsi = num(p?.mmsi), lo = num(c?.[0]), la = num(c?.[1]), t = Date.parse(p?.seen);
    // aisstream stellt den Dienst zum Jahresende 2026 ein und nennt keine Bedingungen für die Weitergabe
    if (!mmsi || la == null || lo == null || !Number.isFinite(t) || p.source === 'aisstream') return;
    if (Date.now() - t > shipAge(num(p.sog))) return;   // die Quelle nennt vereinzelt tagealte Lagen als „fahrend“
    const s = this.ships.get(mmsi) || this.fresh(mmsi); if (!s) return;
    this.place(s, la, lo, t, num(p.sog), num(p.cog), num(p.heading), num(p.nav_status), p.source);
    const text = (k, v, max = 60) => { const x = str(v).trim().slice(0, max); if (x) s[k] = x; };
    text('name', p.name); text('destination', p.destination); text('callSign', p.callsign, 20);
    if (num(p.imo)) s.imo = num(p.imo);
    if (num(p.type)) s.shipType = num(p.type);
    if (num(p.length) > 0) s.length = Math.round(num(p.length));
  }
  fresh(mmsi) { if (this.ships.size >= SHIP_MAX) return null; const s = { mmsi, src: '' }; this.ships.set(mmsi, s); return s; }
  /** Neue Lage, nur wenn sie jünger ist als die bekannte */
  place(s, la, lo, t, sog, cog, heading, nav, src) {
    if (Math.abs(la) > 90 || Math.abs(lo) > 180 || (s.seenAt && s.seenAt > t)) return;
    // Spur der letzten Positionen (für „gefahrene Strecke“), nur bei Bewegung > ~20 m
    const tr = s.trail || (s.trail = []), lp = tr[tr.length - 1];
    if (!lp || Math.abs(lp[0] - la) + Math.abs(lp[1] - lo) > 0.0002) { tr.push([la, lo]); if (tr.length > 200) tr.splice(0, tr.length - 200); }
    s.lat = la; s.lon = lo; s.sog = sog; s.cog = cog; s.heading = heading !== 511 ? heading : null; s.seenAt = Math.min(t, Date.now());
    if (nav != null) s.navStatus = nav;
    s.src = shipSource(src);
  }
  // --- Jede Meldung sofort: nur nah herangezoomt, dort sind es wenige je Sekunde
  live() {
    const v = this.view;
    if (!this.on || !v || v.zoom < OW_LIVE) { this.hangUp(); return; }
    if (this.sock) { if (this.sock.up) this.subscribe(); return; }
    if (Date.now() < (this.liveFrom || 0)) { this.liveLater(); return; }
    let s; try { s = new WebSocket(`wss://${OW}/stream`); } catch ($e) { oops($e); return; }
    this.sock = s;
    s.onopen = () => { if (this.sock !== s) { s.close(); return; } s.up = true; this.subscribe(); };
    s.onmessage = (e) => { if (this.sock === s && typeof e.data === 'string') this.handle(e.data); };
    // Ohne Verbindung genügt die Liste: nichts melden, später noch einmal versuchen
    s.onclose = () => { if (this.sock !== s) return; this.sock = null; this.liveFrom = Date.now() + Math.min(600000, 20000 * 2 ** this.tries++); this.liveLater(); };
  }
  liveLater() { clearTimeout(this.liveT); this.liveT = setTimeout(() => this.live(), this.liveFrom - Date.now() + 50); }
  /** Gebiet anmelden; ein neues nur, wenn der Ausschnitt das alte verlässt oder viel kleiner ist (beim Mitfahren bewegt er sich ständig) */
  subscribe() {
    const v = this.view, old = this.sock.area;
    if (old && holds(old, v) && area(old) < area(v) * 12) return;
    const b = this.sock.area = grow(v, 1.7);
    try { this.sock.send(JSON.stringify({ type: 'subscribe', bbox: [[b.s, b.w, b.n, b.e].map((x) => +x.toFixed(3))] })); } catch ($e) { oops($e); /* Verbindung geht gerade zu */ }
  }
  hangUp() {
    clearTimeout(this.liveT);
    const s = this.sock; this.sock = null;
    if (s) try { s.close(); } catch ($e) { oops($e); /* schon zu */ }
  }
  handle(txt) {
    let e; try { e = JSON.parse(txt); } catch ($e) { oops($e); return; }
    if (e?.type === 'error') { this.tries = Math.max(this.tries, 3); this.sock?.close(); return; }   // z. B. zu viele Verbindungen: Pause
    if (e?.type !== 'event' || e.source === 'aisstream') return;
    this.tries = 0;
    const mmsi = num(e.mmsi), m = e.message && typeof e.message === 'object' ? e.message : {}, kind = str(e.msg_type);
    if (!mmsi || mmsi >= 970000000) return;   // Baken, Bojen, Seezeichen
    const pos = /PositionReport$|LongRange/.test(kind), known = this.ships.get(mmsi);
    if (!pos && !known) return;   // Name ohne Lage: kommt mit der nächsten Liste
    if (pos) {
      const la = num(e.lat) ?? num(m.Latitude), lo = num(e.lon) ?? num(m.Longitude), t = Date.parse(e.time); if (la == null || lo == null) return;
      const s = known || this.fresh(mmsi); if (!s) return;
      const sog = num(m.Sog), cog = num(m.Cog);
      this.place(s, la, lo, Number.isFinite(t) ? t : Date.now(), sog != null && sog < 102.3 ? sog : null, cog != null && cog < 360 ? cog : null, num(m.TrueHeading), num(m.NavigationalStatus) !== 15 ? num(m.NavigationalStatus) : null, e.source);
    }
    const s = this.ships.get(mmsi), set = (k, v, max = 60) => { const x = str(v).trim().slice(0, max); if (x) s[k] = x; };
    if (kind === 'ShipStaticData') {
      set('name', m.Name); set('destination', m.Destination); set('callSign', m.CallSign, 20);
      if (num(m.ImoNumber)) s.imo = num(m.ImoNumber);
      if (num(m.Type)) s.shipType = num(m.Type);
      const len = (num(m.Dimension?.A) || 0) + (num(m.Dimension?.B) || 0); if (len) s.length = len;
    } else if (kind === 'StaticDataReport') { set('name', m.ReportA?.Name); set('callSign', m.ReportB?.CallSign, 20); if (num(m.ReportB?.ShipType)) s.shipType = num(m.ReportB.ShipType); }
    // Drosseln statt entprellen: bei Dauerstrom sonst nie eine Aktualisierung
    if (!this.ut) this.ut = setTimeout(() => { this.ut = null; this.onUpdate(this.ships); }, 500);
  }
  // --- Ersatz für die Ostsee: Digitraffic (offene Daten, CC BY 4.0)
  openArea(b) { return b && b.n > 53.5 && b.s < 66.5 && b.e > 9 && b.w < 31; }
  async loadBaltic(b, ok) {
    const hdr = { headers: { 'Digitraffic-User': 'All-Maps' } };
    try {
      // Namen und Ziele stehen in einer eigenen, großen Liste: gleichzeitig holen, Positionen aber sofort zeigen
      if (!this.metaBusy && (!this.meta || Date.now() - this.metaAt > 3600000)) {
        this.metaAt = Date.now(); this.metaBusy = true;
        httpJson('https://meri.digitraffic.fi/api/ais/v1/vessels', hdr).then((v) => {
          if (!Array.isArray(v)) return;
          this.meta = new Map(v.filter((x) => x && num(x.mmsi)).map((x) => [num(x.mmsi), x]));
          if (!this.on || !this.ships.size) return;
          for (const sh of this.ships.values()) this.addMeta(sh);
          this.onUpdate(this.ships);
        }).catch(($e) => { oops($e); /* ohne Namen weiter, beim nächsten Abruf erneut */ }).finally(() => { this.metaBusy = false; });
      }
      const d = await httpJson('https://meri.digitraffic.fi/api/ais/v1/locations', hdr);
      if (!ok()) return;
      const now = Date.now();
      for (const f of Array.isArray(d?.features) ? d.features : []) {
        const p = f?.properties, c = f?.geometry?.coordinates, mmsi = num(p?.mmsi), lo = num(c?.[0]), la = num(c?.[1]), t = num(p?.timestampExternal) || now;
        if (!mmsi || la == null || lo == null || la < b.s || la > b.n || lo < b.w || lo > b.e || now - t > 30 * 60000) continue;
        const sh = this.ships.get(mmsi) || this.fresh(mmsi); if (!sh) continue;
        this.place(sh, la, lo, t, num(p.sog), num(p.cog), num(p.heading), num(p.navStat), 'digitraffic'); this.addMeta(sh);
      }
      this.balticAt = Date.now();
    } catch ($e) { oops($e); /* auch der Ersatz antwortet nicht: Meldung des ersten Dienstes gilt */ }
  }
  /** Name, Ziel, Art und Länge aus der Schiffsliste von Digitraffic ergänzen */
  addMeta(sh) {
    const m = this.meta?.get(sh.mmsi);
    if (!m) return;
    if (str(m.name).trim()) sh.name = str(m.name).trim();
    sh.destination = str(m.destination).trim() || sh.destination; sh.callSign = str(m.callSign).trim() || sh.callSign;
    sh.imo = num(m.imo) || sh.imo; sh.shipType = num(m.shipType) ?? sh.shipType;
    if (num(m.referencePointA) != null) sh.length = (num(m.referencePointA) || 0) + (num(m.referencePointB) || 0) || sh.length;
  }
  /** Lange nichts gehört: weg. Wer zuletzt festgemacht hatte, liegt meist noch dort */
  prune() {
    const now = Date.now(); let n = 0;
    for (const [k, s] of this.ships) if (!s.seenAt || now - s.seenAt > shipAge(s.sog)) { this.ships.delete(k); n++; }
    if (n) this.onUpdate(this.ships);
  }
  /** App im Hintergrund: nichts mehr abrufen, die Schiffe aber behalten */
  pause() {
    this.on = false; this.gen++; this.again = false; this.ctrl?.abort();
    clearInterval(this.pollT); clearInterval(this.pruneT); clearTimeout(this.laterT); clearTimeout(this.ut); this.ut = null;
    this.hangUp();
  }
  stop(quiet = false) {
    this.pause(); this.box = null; this.at = 0; this.ships.clear();
    if (!quiet) this.onUpdate(this.ships);
  }
}

export const NAV_STATUS = ['In Fahrt (Maschine)', 'Vor Anker', 'Manövrierunfähig', 'Eingeschränkt manövrierfähig',
  'Tiefgangbehindert', 'Festgemacht', 'Auf Grund', 'Fischend', 'Segelnd'];

export function shipTypeLabel(t) {
  if (t == null || typeof t !== 'number') return '';
  if (t >= 70 && t < 80) return 'Frachtschiff';
  if (t >= 80 && t < 90) return 'Tanker';
  if (t >= 60 && t < 70) return 'Passagierschiff';
  if (t === 30) return 'Fischereifahrzeug';
  if (t === 31 || t === 32 || t === 52) return 'Schlepper';
  if (t === 36) return 'Segelboot';
  if (t === 37) return 'Sportboot';
  if (t === 33) return 'Baggerschiff';
  if (t === 34) return 'Taucherschiff';
  if (t === 35) return 'Militärschiff';
  if (t === 50) return 'Lotsenboot';
  if (t === 51) return 'Rettungsfahrzeug';
  if (t === 55) return 'Behördenfahrzeug';
  if (t === 53) return 'Hafentender';
  if (t === 54) return 'Umweltschutzschiff';
  if (t === 58) return 'Krankentransportschiff';
  if (t >= 40 && t < 50) return 'Schnellfahrzeug';
  return '';   // 90–99 „sonstige“ und nicht vergebene Nummern: einfach „Schiff“
}

// ---------------------------------------------------------------------------
// Bus & Bahn über Transitous (offener, gemeinnütziger Fahrplandienst mit
// Echtzeitdaten für Deutschland und Europa, ohne Schlüssel).
const TT = 'https://api.transitous.org/api/v1', TT_PLAN = 'https://api.transitous.org/api/v6/plan';
// Linienfarbe aus fremden Daten: nur echte Hex-Farben übernehmen
const hexColor = (c) => (/^[0-9a-f]{6}$/i.test(String(c || '')) ? '#' + c : null);

export const MODE = {
  HIGHSPEED_RAIL: ['Fernverkehr', '#ec0016'], LONG_DISTANCE: ['Fernverkehr', '#ec0016'], NIGHT_RAIL: ['Nachtzug', '#283c8c'],
  REGIONAL_FAST_RAIL: ['Regionalexpress', '#c1121f'], REGIONAL_RAIL: ['Regionalbahn', '#c1121f'], RAIL: ['Zug', '#c1121f'],
  SUBURBAN: ['S-Bahn', '#408335'], SUBWAY: ['U-Bahn', '#1455c0'], METRO: ['S-Bahn', '#408335'], TRAM: ['Straßenbahn', '#d6336c'],
  BUS: ['Bus', '#a5027d'], COACH: ['Fernbus', '#6b3fa0'], FERRY: ['Fähre', '#0b8aa3'], AIRPLANE: ['Flug', '#1f6fd1'],
  FUNICULAR: ['Standseilbahn', '#795548'], AERIAL_LIFT: ['Seilbahn', '#795548'], OTHER: ['Sonstiges', '#555555'],
};
export const modeInfo = (m) => MODE[m] || [m || 'Verkehrsmittel', '#555555'];

// Ort auf der Karte → Haltestelle im Fahrplan. Auf dem Gerät gemerkt: Beim nächsten Öffnen kommen die Abfahrten mit einer Anfrage statt zwei
const STOPS_KEY = 'stopIds', STOPS_AGE = 14 * 86400000;
let stopIds = null;   // Schlüssel → { id, name, lat, lon, t }
function rememberStop(key, stop) {
  if (stop) { delete stopIds[key]; stopIds[key] = { id: stop.id, name: stop.name, lat: stop.lat, lon: stop.lon, t: Date.now() }; } else delete stopIds[key];
  const keys = Object.keys(stopIds);
  for (const k of keys.slice(0, Math.max(0, keys.length - 60))) delete stopIds[k];
  try { localStorage.setItem(STOPS_KEY, JSON.stringify(stopIds)); } catch ($e) { oops($e); /* voll: gilt bis zum Beenden */ }
}
/** only: nur Fahrten, deren Linie passt (Funktion); dann wird weiter voraus und in einem größeren Umkreis gesucht */
let warm = null;   // vorab begonnene Abfrage { at, t, p }
/** Abfahrten schon holen, während die Karte noch zur Haltestelle fliegt; fetchDepartures nimmt sie dann (einmal, höchstens 5 s alt) */
export function warmDepartures(lat, lon, name) {
  const p = fetchDepartures(lat, lon, name); p.catch(($e) => { oops($e); });
  warm = { at: `${lat},${lon}|${name}`, t: Date.now(), p };
}
export async function fetchDepartures(lat, lon, name, only = null) {
  if (!only && warm?.at === `${lat},${lon}|${name}`) { const w = warm; warm = null; if (Math.abs(Date.now() - w.t) < 5000) return w.p; }
  if (!stopIds) { try { stopIds = JSON.parse(localStorage.getItem(STOPS_KEY)); } catch ($e) { oops($e); stopIds = null; } if (!stopIds || typeof stopIds !== 'object' || Array.isArray(stopIds)) stopIds = {}; }
  const key = `${lat.toFixed(5)},${lon.toFixed(5)}|${str(name).slice(0, 80)}`, known = Object.hasOwn(stopIds, key) ? stopIds[key] : null;
  if (known && typeof known.id === 'string' && num(known.lat) != null && num(known.lon) != null && Math.abs(Date.now() - known.t) < STOPS_AGE) {
    // Kennung inzwischen ungültig oder nichts gefunden: unten neu suchen
    try { const r = await departuresAt({ id: known.id, name: str(known.name), lat: known.lat, lon: known.lon }, only); if (r.departures.length || only) return r; } catch (e) { oops(e); if (!e.status || e.status === 429) throw e; }
    rememberStop(key, null);
  }
  const cands = await httpJson(`${TT}/reverse-geocode?place=${lat},${lon}&type=STOP`);
  const stops = (Array.isArray(cands) ? cands : []).filter((c) => c && c.type === 'STOP' && typeof c.id === 'string' && num(c.lat) != null && num(c.lon) != null)
    .map((c) => ({ id: c.id, name: str(c.name), lat: num(c.lat), lon: num(c.lon) }));
  if (!stops.length) throw new Error('Keine Haltestelle im Fahrplan gefunden');
  stops.forEach((x) => { x.d = distM(lat, lon, x.lat, x.lon); });
  const n = normName(name);
  const named = n ? stops.filter((x) => x.d < 400 && (normName(x.name).includes(n) || n.includes(normName(x.name)))) : [];
  const stop = (named.length ? named : stops).sort((a, b) => a.d - b.d)[0];
  const r = await departuresAt(stop, only);
  if (r.departures.length) rememberStop(key, stop);
  return r;
}
async function departuresAt(stop, only) {
  // radius: alle Steige/Bahnsteige im Umkreis von 150 m einbeziehen
  const d = await httpJson(`${TT}/stoptimes?stopId=${encodeURIComponent(stop.id)}${only ? '&n=200&radius=300' : '&n=60&radius=150'}`);
  // Transitous kombiniert mehrere Fahrplanquellen: gleiche Fahrt nur einmal zeigen
  const seen = new Set();
  const deps = [];
  for (const x of (d && Array.isArray(d.stopTimes) ? d.stopTimes : []).slice(0, 200)) {
    if (!x || typeof x !== 'object') continue;
    const p = x.place && typeof x.place === 'object' ? x.place : {};
    const clean = (v) => { if (typeof v === 'object') return ''; v = str(v); return v && v !== '?' ? v : ''; };
    const line = clean(x.displayName) || clean(x.routeShortName) || clean(x.tripShortName) || '';
    const key1 = 't|' + str(x.tripId);
    const key2 = `${normName(line)}|${normName(str(x.headsign))}|${(str(p.scheduledDeparture) || str(p.departure)).slice(0, 16)}`;
    if ((x.tripId && seen.has(key1)) || seen.has(key2)) continue;
    if (x.tripId) seen.add(key1);
    seen.add(key2);
    const when = str(p.departure) || str(p.scheduledDeparture);
    const planned = str(p.scheduledDeparture) || when;
    if (!Number.isFinite(Date.parse(when))) continue;
    deps.push({
      line: line || '+', mode: x.mode, modeName: line ? modeInfo(x.mode)[0] : 'Zusatzfahrt (nur Echtzeit)', unnamed: !line,
      color: hexColor(x.routeColor) || modeInfo(x.mode)[1],
      textColor: hexColor(x.routeTextColor) || '#ffffff',
      direction: str(x.headsign) || str(x.tripTo?.name), agency: str(x.agencyName),
      when, planned,
      delayMin: x.realTime && when && planned ? Math.round((Date.parse(when) - Date.parse(planned)) / 60000) : null,
      platform: str(p.track) || str(p.scheduledTrack), stopName: str(p.name), stopId: str(p.stopId).slice(0, 80), tripShort: str(x.tripShortName).slice(0, 12), tripId: str(x.tripId).slice(0, 300),
      cancelled: !!(x.cancelled || x.tripCancelled || p.cancelled),
    });
  }
  deps.sort((a, b) => Date.parse(a.when) - Date.parse(b.when));
  // Zusatzfahrten ohne Linienangabe weglassen, wenn dieselbe Fahrt (Ziel, ±2 min)
  // schon aus dem Fahrplan bekannt ist
  const list = deps.filter((d) => !d.unnamed || !deps.some((o) => !o.unnamed && normName(o.direction) === normName(d.direction)
    && Math.abs(Date.parse(o.when) - Date.parse(d.when)) <= 120000));
  return { stop: { id: stop.id, name: stop.name, lat: stop.lat, lon: stop.lon }, departures: (only ? list.filter((d) => only(d.line)) : list).slice(0, 30) };
}

// Fahrzeuge live: Fahrtabschnitte im Kartenausschnitt; die Position wird
// anhand von Fahrplan/Echtzeit zwischen den Haltestellen interpoliert.
export function decodePolyline(str, precision = 5) {
  let i = 0, lat = 0, lon = 0;
  const f = 10 ** precision, out = [];
  while (i < str.length) {
    for (let k = 0; k < 2; k++) {
      let shift = 0, res = 0, b;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const dlt = (res & 1) ? ~(res >> 1) : (res >> 1);
      if (k === 0) lat += dlt; else lon += dlt;
    }
    out.push([lat / f, lon / f]);
  }
  return out;
}

export async function fetchVehicles(bbox, zoom, signal = null) {
  const now = Date.now();
  const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
  const segs = await httpJson(`${TT}/map/trips?min=${bbox.s.toFixed(5)},${bbox.w.toFixed(5)}&max=${bbox.n.toFixed(5)},${bbox.e.toFixed(5)}` +
    `&zoom=${Math.round(zoom)}&startTime=${iso(now)}&endTime=${iso(now + 120000)}`, { signal });
  const byTrip = new Map();
  const seenKey = new Set();
  for (const sg of Array.isArray(segs) ? segs : []) {
    const trip = sg?.trips?.[0];
    if (!trip || !sg.polyline) continue;
    const v = {
      id: trip.tripId, name: trip.routeShortName || '', mode: sg.mode,
      dep: Date.parse(sg.departure), arr: Date.parse(sg.arrival),
      schedDep: Date.parse(sg.scheduledDeparture || sg.departure),
      from: sg.from?.name || '', to: sg.to?.name || '', realTime: !!sg.realTime,
      pts: decodePolyline(String(sg.polyline)).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])),
    };
    if (!v.pts.length || !Number.isFinite(v.dep) || !Number.isFinite(v.arr)) continue;
    // Gleiche Fahrt aus zwei Fahrplanquellen → nur einmal
    const key = `${normName(v.name)}|${normName(v.from)}|${normName(v.to)}|${Math.round(v.schedDep / 60000)}`;
    if (seenKey.has(key) && !byTrip.has(v.id)) continue;
    seenKey.add(key);
    const list = byTrip.get(v.id) || [];
    list.push(v);
    byTrip.set(v.id, list);
  }
  return [...byTrip.values()].map((list) => list.sort((a, b) => a.dep - b.dep));
}

// Position eines Fahrzeugs zum Zeitpunkt t (oder null, wenn außerhalb)
export function vehiclePos(segments, t) {
  let seg = segments.find((s) => t >= s.dep && t <= s.arr);
  let frac;
  if (seg) frac = seg.arr > seg.dep ? (t - seg.dep) / (seg.arr - seg.dep) : 1;
  else {
    seg = segments.find((s) => s.dep > t); // wartet an der Haltestelle
    if (!seg) return null;
    frac = 0;
  }
  const pts = seg.pts;
  if (pts.length === 1) return { seg, lat: pts[0][0], lon: pts[0][1], bearing: null };
  if (!seg.cum) {
    seg.cum = [0];
    for (let i = 1; i < pts.length; i++) seg.cum.push(seg.cum[i - 1] + distM(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
  }
  const target = frac * seg.cum[seg.cum.length - 1];
  let i = 1;
  while (i < pts.length - 1 && seg.cum[i] < target) i++;
  const a = pts[i - 1], b = pts[i];
  const segLen = seg.cum[i] - seg.cum[i - 1] || 1;
  const f = Math.min(1, Math.max(0, (target - seg.cum[i - 1]) / segLen));
  const bearing = Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI;
  return { seg, lat: a[0] + (b[0] - a[0]) * f, lon: a[1] + (b[1] - a[1]) * f, bearing, waiting: frac === 0 && t < seg.dep };
}

/** Halte einer Fahrt, an denen wirklich gehalten wird und deren Zeit und Lage bekannt sind. */
export const tripStops = (stops) => (Array.isArray(stops) ? stops : []).filter((x) => x && !x.cancelled && Number.isFinite(x.lat) && Number.isFinite(x.lon) && (x.arr ?? x.dep) != null);
/**
 * Aus einer ganzen Fahrt (Linienverlauf + Halte mit Zeiten, siehe fetchTrip) Abschnitte von Halt zu Halt machen,
 * mit denen vehiclePos() die aktuelle Position berechnet.
 * meta: { id, name, mode, realTime }
 */
export function tripSegments(pts, stops, meta) {
  const st = tripStops(stops);
  if (st.length < 2) return [];
  pts = Array.isArray(pts) ? pts : [];
  // Jeden Halt auf die Linie setzen, immer vorwärts: die erste Stelle, die (fast) so nah ist wie die nächste überhaupt
  // (Linien, die eine Straße zweimal befahren, springen sonst eine Runde weiter)
  const cut = [];
  let from = 0, ok = pts.length > 1;
  const project = (x, i) => {
    const a = pts[i], b = pts[i + 1], k = Math.cos(x.lat * Math.PI / 180);
    const dx = (b[1] - a[1]) * k, dy = b[0] - a[0], len = dx * dx + dy * dy;
    const f = len ? Math.min(1, Math.max(0, ((x.lon - a[1]) * k * dx + (x.lat - a[0]) * dy) / len)) : 0;
    const ex = (x.lon - a[1]) * k - f * dx, ey = x.lat - a[0] - f * dy;
    return { u: i + f, d: Math.hypot(ex, ey) * 111320 };
  };
  if (ok) for (const x of st) {
    const lo = Math.min(Math.floor(from), pts.length - 2);
    let min = Infinity;
    for (let i = lo; i < pts.length - 1; i++) { const q = project(x, i); if (q.d < min) min = q.d; }
    let best = null;
    for (let i = lo; i < pts.length - 1; i++) {
      const q = project(x, i);
      if (q.d <= min + 25) { if (!best || q.d < best.d) best = q; } else if (best && q.d > min + 80) break;
    }
    if (!best || best.d > 1500) { ok = false; break; }   // Linie passt nicht zu den Halten
    from = Math.max(from, best.u); cut.push(from);
  }
  const at = (u) => { const i = Math.min(Math.floor(u), pts.length - 2), f = u - i; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]; };
  const out = [];
  for (let i = 0; i < st.length - 1; i++) {
    const a = st[i], b = st[i + 1];
    const dep = Math.max(a.dep ?? a.arr, out.length ? out[out.length - 1].arr : -Infinity), arr = Math.max(b.arr ?? b.dep, dep);
    const seg = ok ? [at(cut[i]), ...pts.slice(Math.floor(cut[i]) + 1, Math.ceil(cut[i + 1])), at(cut[i + 1])] : [[a.lat, a.lon], [b.lat, b.lon]];
    out.push({ ...meta, dep, arr, schedDep: a.sDep ?? a.sArr ?? dep, pts: seg, from: a.name || '', to: b.name || '' });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Wikipedia
const wikiLang = (l) => (/^[a-z]{2,3}$/.test(l) ? l : 'de');
export async function fetchWiki({ bbox, lang }) {
  lang = wikiLang(lang);
  const c = { lat: (bbox.n + bbox.s) / 2, lon: (bbox.e + bbox.w) / 2 };
  const r = Math.max(10, Math.min(10000, Math.round(distM(c.lat, c.lon, bbox.n, bbox.e))));
  const d = await httpJson(`https://${lang}.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${c.lat}|${c.lon}&gsradius=${r}&gslimit=200&format=json&origin=*`);
  const list = d && d.query && Array.isArray(d.query.geosearch) ? d.query.geosearch : [];
  return list.slice(0, 500).filter((g) => g && num(g.lat) != null && num(g.lon) != null && num(g.pageid) != null && str(g.title))
    .map((g) => ({ id: num(g.pageid), title: str(g.title), lat: num(g.lat), lon: num(g.lon), lang }));
}

export async function fetchWikiSummary(lang, title) {
  lang = wikiLang(lang);
  const d = await httpJson(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(str(title).replace(/ /g, '_'))}`);
  if (!d || typeof d !== 'object') throw new Error('ungültige Antwort vom Server');
  // Nur benötigte Felder als Text übernehmen; Bild und Link nur über HTTPS
  const httpsOr = (u) => (/^https:\/\//.test(str(u)) ? str(u) : '');
  const thumb = httpsOr(d.thumbnail && d.thumbnail.source);
  return {
    description: typeof d.description === 'string' ? d.description : '',
    extract: typeof d.extract === 'string' ? d.extract.slice(0, 5000) : '',
    thumbnail: thumb ? { source: thumb } : null,
    content_urls: { mobile: { page: httpsOr(d.content_urls && d.content_urls.mobile && d.content_urls.mobile.page) } },
  };
}

// ---------------------------------------------------------------------------
// Bilder zu Orten aus mehreren offenen Quellen: OSM-Bildangabe, Wikimedia Commons, Wikidata, Wikipedia, Panoramax
const COMMONS_FILE = (name, w = 640) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(name.replace(/^(File|Datei|Image):/i, '').replace(/ /g, '_'))}?width=${w}`;
const COMMONS_PAGE = (name) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name.replace(/^(File|Datei|Image):/i, '').replace(/ /g, '_'))}`;
const imgCache = new Map();
/** onPart(liste): schon vorhandene Bilder, während andere Quellen noch antworten (die Liste wächst nur hinten). */
export async function fetchPlaceImages(tags, lat, lon, onPart) {
  const key = `${tags.wikidata || ''}|${tags.wikimedia_commons || ''}|${tags.image || ''}|${tags.wikipedia || ''}|${lat.toFixed(4)},${lon.toFixed(4)}`;
  if (imgCache.has(key)) return imgCache.get(key);
  const out = [];
  // Dasselbe Commons-Bild kommt oft doppelt (Wikidata als Special:FilePath, Wikipedia als upload-Vorschau): am Dateinamen erkennen
  const fileKey = (u) => {
    let m = /Special:FilePath\/([^?#]+)/.exec(u) || /upload\.wikimedia\.org\/.+?\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/.exec(u);
    if (!m) return u;
    try { return decodeURIComponent(m[1]).replace(/_/g, ' ').toLowerCase(); } catch ($e) { oops($e); return m[1].toLowerCase(); }
  };
  const add = (src, page, credit) => {
    if (!/^https:\/\//.test(src) || out.length >= 4) return;
    const k = fileKey(src);
    if (out.some((x) => x.k === k)) return;
    out.push({ src, page: /^https:\/\//.test(page) ? page : '', credit, k });
  };
  // 1) OSM: image=… (direktes Bild oder Commons-Datei) und wikimedia_commons=File:…
  const img = str(tags.image).split(';')[0].trim();
  // Zuerst Wikimedia Commons: Die Adresse der Dateiseite endet auch auf „.jpg“, ist aber kein Bild, und das Original im Bilderspeicher hat oft über 10 MB
  const cm = /^https?:\/\/commons\.(?:m\.)?wikimedia\.org\/wiki\/(?:File|Datei|Image):([^?#]+\.(?:jpe?g|png|webp|tiff?|svg))$/i.exec(img.replace(/[?#].*$/, '')) || /^https?:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+\.(?:jpe?g|png|webp|tiff?|svg))/i.exec(img);
  if (cm) { let f = cm[1]; try { f = decodeURIComponent(f); } catch (e) { oops(e); /* einzelnes „%“ im Namen */ } add(COMMONS_FILE(f), COMMONS_PAGE(f), 'Wikimedia Commons'); }
  else if (/^https:\/\/[^\s"'<>]+\.(jpe?g|png|webp)(\?[^\s"'<>]*)?$/i.test(img)) add(img, img, 'Bildangabe in OpenStreetMap');
  else if (/^(File|Datei):.+\.(jpe?g|png|webp|tiff?)$/i.test(img)) add(COMMONS_FILE(img), COMMONS_PAGE(img), 'Wikimedia Commons');
  const wc = str(tags.wikimedia_commons).split(';')[0].trim();
  if (/^File:.+\.(jpe?g|png|webp|tiff?)$/i.test(wc)) add(COMMONS_FILE(wc), COMMONS_PAGE(wc), 'Wikimedia Commons');
  const jobs = [];
  let failed = false;   // Netzfehler: Ergebnis nicht merken, beim nächsten Öffnen erneut versuchen
  const miss = (e) => { if (e?.status !== 404) failed = true; return null; };
  // 2) Wikidata: Hauptbild (P18)
  const qid = /^Q\d{1,12}$/.test(str(tags.wikidata)) ? str(tags.wikidata) : '';
  if (qid) jobs.push(httpJson(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`, { timeoutMs: 12000 }).then((d) => {
    const f = d?.entities?.[qid]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (typeof f === 'string' && f.length < 300) return [COMMONS_FILE(f), COMMONS_PAGE(f), 'Wikidata / Wikimedia Commons'];
    return null;
  }).catch(miss));
  // 3) Wikipedia-Artikel des Orts: Vorschaubild
  const wp = /^([a-z]{2,3}):(.{1,200})$/.exec(str(tags.wikipedia));
  if (wp) jobs.push(httpJson(`https://${wp[1]}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wp[2].replace(/ /g, '_'))}`, { timeoutMs: 12000 }).then((d) => {
    const t = str(d?.originalimage?.source || d?.thumbnail?.source);
    return /^https:\/\/upload\.wikimedia\.org\//.test(t) && !/\.svg(\.png|$|\?)/i.test(t) ? [str(d?.thumbnail?.source) || t, str(d?.content_urls?.mobile?.page), 'Wikipedia'] : null;
  }).catch(miss));
  // 4) Panoramax: offene Straßenfotos, CC BY-SA – nur wenn eines das Objekt auch zeigt: höchstens 30 m entfernt und die
  //    Kamera blickt in Richtung des Objekts (±35°). Fotos ohne Blickrichtung werden nicht genommen.
  const dLat = 0.00027, dLon = 0.00027 / Math.max(0.2, Math.cos(lat * Math.PI / 180));
  jobs.push(httpJson(`https://api.panoramax.xyz/api/search?bbox=${(lon - dLon).toFixed(6)},${(lat - dLat).toFixed(6)},${(lon + dLon).toFixed(6)},${(lat + dLat).toFixed(6)}&limit=20`, { timeoutMs: 12000 }).then((d) => {
    let f = null, best = Infinity;
    for (const x of (Array.isArray(d?.features) ? d.features : [])) {
      if (!/^https:\/\//.test(str(x?.assets?.thumb?.href || x?.assets?.sd?.href))) continue;
      const c = x?.geometry?.coordinates, az = num(x?.properties?.['view:azimuth']);
      if (!Array.isArray(c) || num(c[0]) == null || num(c[1]) == null || az == null) continue;
      const pLat = +c[1], pLon = +c[0];
      const dy = (lat - pLat) * 111320, dx = (lon - pLon) * 111320 * Math.cos(lat * Math.PI / 180);
      const dist = Math.hypot(dx, dy);
      if (dist > 30 || dist < 2) continue;
      const brg = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
      const diff = Math.abs(((az - brg + 540) % 360) - 180);
      if (diff > 35) continue;
      const score = diff / 35 + dist / 30;
      if (score < best) { best = score; f = x; }
    }
    if (!f) return null;
    const who = str(f.properties?.['geovisio:producer'] || f.providers?.[0]?.name).slice(0, 80);
    const when = str(f.properties?.datetime).slice(0, 10);
    const id = str(f.id), col = str(f.collection);
    const page = /^[\w-]{8,64}$/.test(id) ? `https://api.panoramax.xyz/#focus=pic&pic=${id}${/^[\w-]{8,64}$/.test(col) ? '&seq=' + col : ''}` : '';
    return [str(f.assets?.sd?.href || f.assets?.thumb?.href), page, `Straßenfoto Panoramax${who ? ' · ' + who : ''}${when ? ' · ' + when.split('-').reverse().join('.') : ''} (CC BY-SA)`];
  }).catch(miss));
  // In der Reihenfolge der Quellen, aber ohne auf die langsamste zu warten
  if (out.length) onPart?.(out);
  for (const j of jobs) { const r = await j; if (r) { add(...r); onPart?.(out); } }
  if (imgCache.size > 300) imgCache.delete(imgCache.keys().next().value);
  if (!failed) imgCache.set(key, out);
  return out;
}

// ---------------------------------------------------------------------------
// Ortssuche (Nominatim)
/** Ortssuche mit Tippfehler-Toleranz (Transitous/MOTIS): Haltestellen, Orte (POIs) und Adressen, nahe zuerst gewichtet. */
const geoCache = new Map();   // Anfrage → { t, p }: Tippen, Löschen und „Suchen“ fragen dasselbe nicht noch einmal
export function geocodeTT(q, near) {
  const key = `${String(q).trim().toLowerCase()}|${near.lat.toFixed(2)},${near.lon.toFixed(2)}`, c = geoCache.get(key);
  if (c && Date.now() - c.t < 5 * 60000) return c.p;
  const p = geocodeNow(q, near);
  if (geoCache.size > 60) geoCache.delete(geoCache.keys().next().value);
  geoCache.set(key, { t: Date.now(), p });
  p.catch(($e) => { oops($e); if (geoCache.get(key)?.p === p) geoCache.delete(key); });
  return p;
}
function areaParts(x) {
  const A = (Array.isArray(x.areas) ? x.areas : []).filter((a) => a && typeof a.name === 'string'), n = (a) => str(a?.name).slice(0, 80), def = A.find((a) => a.default);
  return { city: n(def), state: n(A.find((a) => a.adminLevel === 4)), dist: n([...A].reverse().find((a) => a.adminLevel >= 9 && a.name !== def?.name)) };
}
async function geocodeNow(q, near) {
  const d = await httpJson(`${TT}/geocode?text=${encodeURIComponent(String(q).slice(0, 120))}&place=${near.lat.toFixed(4)},${near.lon.toFixed(4)}&placeBias=3&language=de`);   // placeBias: Nähe zählt mehr, sonst kommen gleichnamige Haltestellen aus aller Welt
  return (Array.isArray(d) ? d.slice(0, 40) : []).filter((x) => x && num(x.lat) != null && num(x.lon) != null && typeof x.name === 'string').map((x) => ({
    type: str(x.type), name: str(x.name).slice(0, 120), lat: num(x.lat), lon: num(x.lon),
    area: (Array.isArray(x.areas) ? x.areas : []).map((a) => str(a?.name)).filter(Boolean).slice(-2).reverse().join(', ').slice(0, 120),
    // für die Trefferliste: Stadt, Stadtteil, Bundesland, Postleitzahl, Land
    ...areaParts(x), zip: str(x.zip).slice(0, 12), cc: str(x.country).slice(0, 2).toUpperCase(),
    id: /^(node|way|relation)\/\d+$/.test(str(x.id)) ? str(x.id) : '', stopId: x.type === 'STOP' && /^[\w:.-]{3,120}$/.test(str(x.id)) ? str(x.id) : '', category: str(x.category).replace(/_\d+$/, ''), street: str(x.street), house: str(x.houseNumber), modes: Array.isArray(x.modes) ? x.modes.map(str) : [],
  }));
}
/** Fahrten (Züge, S-Bahn, Busse) in einem größeren Gebiet, um einzelne Linien/Züge zu finden. */
export async function fetchTripsWide(bbox, zoom) { return fetchVehicles(bbox, zoom); }
/** Objekte einer Art im Umkreis (z. B. alle Apotheken): die nächsten 40, nächste zuerst. Zusatz `more`: es gibt weitere. */
export async function searchCategory(filter, lat, lon, overpassUrl, radiusM = 5000) {
  // Der Server sortiert nicht nach Entfernung, und in Großstädten muss er abschneiden. Deshalb in einer Abfrage erst das
  // nahe Umfeld (dort vollständig), dann weiter außen
  const around = (r) => `(${filter}(around:${r},${lat.toFixed(5)},${lon.toFixed(5)}););out tags center 200;`;
  const d = await overpass(`[out:json][timeout:20];${[400, 1500, radiusM].map(around).join('')}`, { server: overpassUrl, timeoutMs: 25000, patience: 5000 });
  const found = new Map(), els = Array.isArray(d.elements) ? d.elements : [];
  for (const el of els) {
    const la = num(el?.lat ?? el?.center?.lat), lo = num(el?.lon ?? el?.center?.lon), id = `${el?.type}/${el?.id}`;
    if (la == null || lo == null || !el.tags || typeof el.tags !== 'object' || found.has(id)) continue;
    const tags = Object.create(null);
    for (const [k, v] of Object.entries(el.tags)) if (typeof v === 'string') tags[k] = v;
    found.set(id, { id, osmIds: [id], layer: classifyAll(tags)[0] || 'services', lat: la, lon: lo, tags });
  }
  const all = dedupePlaces([...found.values()]).map((p) => [distM(lat, lon, p.lat, p.lon), p]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  const out = all.slice(0, 40);
  out.more = all.length > out.length;
  return out;
}
/** Ein einzelnes OSM-Objekt („node/123“, „way/45“) mit allen Tags – für Suchtreffer, die direkt geöffnet werden. */
export async function fetchOsmObject(id, overpassUrl) {
  const m = /^(node|way|relation)\/(\d{1,15})$/.exec(str(id));
  if (!m) return null;
  const d = await overpass(`[out:json][timeout:10];${m[1]}(${m[2]});out tags center 1;`, { server: overpassUrl, timeoutMs: 12000, patience: 3000 });
  const el = Array.isArray(d.elements) ? d.elements.find((e) => e?.type === m[1] && String(e.id) === m[2]) : null;
  const la = num(el?.lat ?? el?.center?.lat), lo = num(el?.lon ?? el?.center?.lon);
  if (la == null || lo == null || !el.tags) return null;
  const tags = Object.create(null);
  for (const [k, v] of Object.entries(el.tags)) if (typeof v === 'string') tags[k] = v;
  return { id: `${el.type}/${el.id}`, lat: la, lon: lo, tags };
}
/** Mehrere OSM-Objekte mit allen Angaben (Öffnungszeiten, Adresse) in einer Abfrage: id → Merkmale. Einmal Geladenes bleibt gemerkt */
const tagMemo = new Map();
export async function fetchOsmTags(ids, overpassUrl) {
  const want = [...new Set(ids)].filter((id) => /^(node|way|relation)\/\d{1,15}$/.test(id) && !tagMemo.has(id)).slice(0, 25);
  if (want.length) {
    const by = { node: [], way: [], relation: [] }; for (const id of want) { const [t, n] = id.split('/'); by[t].push(n); }
    const d = await overpass(`[out:json][timeout:10];(${Object.entries(by).filter((x) => x[1].length).map(([t, l]) => `${t}(id:${l.join(',')});`).join('')});out tags;`, { server: overpassUrl, timeoutMs: 12000, patience: 3000, single: true });
    if (tagMemo.size > 400) tagMemo.clear();
    for (const id of want) tagMemo.set(id, null);
    for (const el of Array.isArray(d?.elements) ? d.elements : []) { if (!el) continue; const tags = Object.create(null); for (const [k, v] of Object.entries(el?.tags && typeof el.tags === 'object' ? el.tags : {})) if (typeof v === 'string') tags[k] = v; tagMemo.set(`${el.type}/${el.id}`, tags); }
  }
  return new Map(ids.filter((id) => tagMemo.get(id)).map((id) => [id, tagMemo.get(id)]));
}
export async function searchPlaces(q, near) {
  const vb = near ? `&viewbox=${near.w},${near.n},${near.e},${near.s}` : '';
  return httpJson(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(String(q).slice(0, 200))}&format=jsonv2&limit=12&addressdetails=1&extratags=1&accept-language=de${vb}`);
}

// ---------------------------------------------------------------------------
// Strecken & Bilder für Detailansichten

// Gesamter Linienverlauf einer Fahrt (Bus/Bahn) samt Halten mit Zeiten. Die Zeiten sind Echtzeit: gemerkt gelten sie eine Minute,
// danach nur noch, wenn der Dienst nicht antwortet. fresh: immer neu fragen, ohne Antwort ein Fehler
export const TRIP_AGE = 60000;
const tripCache = new Map();   // Kennung → { t, res }
export async function fetchTrip(tripId, fresh = false) {
  tripId = str(tripId);
  if (!tripId || tripId.length > 300) return null;
  const old = tripCache.get(tripId); let d;
  if (!fresh && old && Math.abs(Date.now() - old.t) < TRIP_AGE - 5000) return old.res;
  try { d = await httpJson(`${TT}/trip?tripId=${encodeURIComponent(tripId)}`); }
  catch (e) { if (fresh || !old?.res || Date.now() - old.t > 3600000) throw e; oops(e); return old.res; }
  const legs = d && Array.isArray(d.legs) ? d.legs.slice(0, 20) : [];
  let pts = [];
  const stops = [];
  const stop = (s, arrK, depK) => {
    if (!s || typeof s !== 'object' || num(s.lat) == null || num(s.lon) == null) return;
    const arr = Date.parse(str(s[arrK])), dep = Date.parse(str(s[depK]));
    const sarr = Date.parse(str(s.scheduledArrival)), sdep = Date.parse(str(s.scheduledDeparture));
    stops.push({ name: str(s.name).slice(0, 120), lat: num(s.lat), lon: num(s.lon),
      arr: Number.isFinite(arr) ? arr : null, dep: Number.isFinite(dep) ? dep : null, cancelled: !!s.cancelled,
      sArr: Number.isFinite(sarr) ? sarr : null, sDep: Number.isFinite(sdep) ? sdep : null,
      // Gleis (Bahn) bzw. Steig/Haltestellenbuchstabe (Bus, Tram) – mit geplantem Gleis, um Gleiswechsel zu zeigen
      track: (str(s.track) || str(s.scheduledTrack)).slice(0, 12), sTrack: str(s.scheduledTrack).slice(0, 12), stopId: str(s.stopId).slice(0, 80) });
  };
  for (const L0 of legs) {
    const g = L0 && L0.legGeometry;
    if (g && typeof g.points === 'string' && g.points.length < 2e6) {
      const prec = [5, 6, 7].includes(g.precision) ? g.precision : 7;
      pts = pts.concat(decodePolyline(g.points, prec).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180));
    }
    if (!stops.length) stop(L0?.from, 'arrival', 'departure');
    for (const s of Array.isArray(L0?.intermediateStops) ? L0.intermediateStops.slice(0, 500) : []) stop(s, 'arrival', 'departure');
    stop(L0?.to, 'arrival', 'departure');
  }
  // Auf höchstens ~3000 Punkte ausdünnen (Fernzüge haben >70 000) – spart Rechenzeit auf dem Handy
  if (pts.length > 3000) {
    const step = Math.ceil(pts.length / 3000), last = pts[pts.length - 1];
    pts = pts.filter((_, i) => i % step === 0);
    pts.push(last);
  }
  const L1 = legs[0] || {};
  const res = pts.length > 1 ? { pts, stops, cancelled: legs.every((l) => l?.cancelled || l?.tripCancelled), mode: str(L1.mode), name: str(L1.displayName || L1.routeShortName).slice(0, 60), tripShort: str(L1.tripShortName).slice(0, 12), headsign: str(L1.headsign).slice(0, 120),
    realTime: legs.some((l) => !!l?.realTime), tripFrom: str(L1.tripFrom?.name).slice(0, 120) || stops[0]?.name || '', tripTo: str(L1.tripTo?.name).slice(0, 120) || stops[stops.length - 1]?.name || '',
    // Verkehrsunternehmen und (falls im Fahrplan) Links zu Tarifen/Tickets – nur https
    agency: str(L1.agencyName).slice(0, 80), agencyUrl: httpsUrl(L1.agencyUrl), fareUrl: httpsUrl(L1.agencyFareUrl), routeUrl: httpsUrl(L1.routeUrl) } : null;
  // Gleise, die schon bei der Bahn nachgeschlagen wurden, nicht noch einmal suchen lassen
  if (res && old?.res) for (const s of stops) { const o = !s.track && !s.sTrack && old.res.stops.find((x) => x.trackSrc && x.stopId === s.stopId && x.sDep === s.sDep && x.sArr === s.sArr); if (o) Object.assign(s, { track: o.track, sTrack: o.sTrack, trackSrc: o.trackSrc }); }
  tripCache.delete(tripId); tripCache.set(tripId, { t: Date.now(), res });
  if (tripCache.size > 30) tripCache.delete(tripCache.keys().next().value);
  return res;
}

function httpsUrl(u) { return typeof u === 'string' && u.length < 400 && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : ''; }

// Haltestellen heißen im DELFI-Fahrplan oft nur „Hauptbahnhof“ oder „Bahnhof“ – für die Fahrkartensuche den Ort ergänzen
const cityNameCache = new Map();
export async function stopNameWithCity(name, lat, lon) {
  name = str(name).slice(0, 120);
  if (!name || num(lat) == null || num(lon) == null) return name;
  // nur Namen ohne Ort ergänzen („Hauptbahnhof“, „Bahnhof (Nord)“, „ZOB“) – „Bruxelles Midi“ o. Ä. bleibt
  if (!/^(?:S\+U\s+|S\s+|U\s+)?(?:haupt|fern|bus|nord|süd|ost|west)?(?:bahnhof|hbf|bf|zob)\b/i.test(name)) return name;
  const key = `${name}|${lat.toFixed(4)},${lon.toFixed(4)}`;
  if (cityNameCache.has(key)) return cityNameCache.get(key);
  let out = name;
  try {
    const c = await httpJson(`${TT}/reverse-geocode?place=${lat},${lon}&type=STOP`);
    const list = (Array.isArray(c) ? c : []).filter((x) => x && x.type === 'STOP' && num(x.lat) != null && num(x.lon) != null && distM(lat, lon, x.lat, x.lon) < 300);
    const areas = list[0] && Array.isArray(list[0].areas) ? list[0].areas : [];
    const city = str((areas.find((a) => a && a.default) || areas.filter((a) => a && a.adminLevel >= 6 && a.adminLevel <= 8).pop() || {}).name);
    const low = (v) => v.toLocaleLowerCase('de');
    const cityKey = low(city).split(/[\s(,/-]/)[0];
    if (cityKey.length > 1 && !low(name).includes(cityKey)) {
      // ein Name derselben Station mit Ortsangabe (z. B. „Stuttgart Hauptbahnhof“ aus den Bahn-Stammdaten)
      const core = low(name).replace(/[^a-zäöüß ]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
      const alt = list.find((x) => low(str(x.name)).includes(low(city)) && core.every((w) => low(str(x.name)).includes(w.slice(0, 4))) && distM(lat, lon, x.lat, x.lon) < 150);
      out = alt ? str(alt.name).slice(0, 120) : `${city} ${name}`;
    }
  } catch ($e) { oops($e); /* Name ohne Ort */ }
  cityNameCache.set(key, out);
  if (cityNameCache.size > 100) cityNameCache.delete(cityNameCache.keys().next().value);
  return out;
}

// Index des Punkts einer Linie, der einer Position am nächsten liegt
export function nearestIndex(pts, lat, lon) {
  let best = 0, bd = Infinity;
  const k = Math.cos(lat * Math.PI / 180);
  for (let i = 0; i < pts.length; i++) {
    const dy = pts[i][0] - lat, dx = (pts[i][1] - lon) * k, d = dy * dy + dx * dx;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

// Foto eines Flugzeugs (planespotters.net, mit Namensnennung des Fotografen).
// Planespotters verlangt im User-Agent eine Kontaktadresse; ohne sie bleiben Fotos aus.
export const PHOTO_CONTACT = '';
const photoCache = new Map();
export async function fetchPlanePhoto(hex, reg) {
  hex = str(hex).toLowerCase();
  if (!/^[0-9a-f]{6}$/.test(hex)) return null;
  if (photoCache.has(hex)) return photoCache.get(hex);
  // 1) hexdb.io: frei für private Nutzung, ohne Schlüssel; Fotos gehören den Fotografen
  let res = null;
  try {
    const d = await httpJson(`https://hexdb.io/api/v2/aircraft/${hex}`, { headers: { 'User-Agent': 'All-Maps (private Android-App)' } });
    const im = d && d.images;
    const src = str(im?.full) || str(im?.thumbnail);
    if (/^https:\/\/hexdb\.io\/static\/aircraft-images\/[A-Za-z0-9._-]+\.jpe?g$/.test(src)) {
      const link = str(im.link);
      res = { src, by: str(im.photographer).slice(0, 80), site: 'hexdb.io', link: /^https:\/\/[a-z0-9.-]+\//i.test(link) ? link : 'https://hexdb.io/' };
    }
  } catch ($e) { oops($e); /* nächste Quelle */ }
  // 2) planespotters.net (nur mit Kontaktangabe im User-Agent erlaubt)
  if (!res && PHOTO_CONTACT) {
    const ua = { 'User-Agent': `All-Maps/1.73 (+${PHOTO_CONTACT})` };
    const pick = (d) => {
      const p = d && Array.isArray(d.photos) ? d.photos[0] : null;
      const src = str(p?.thumbnail_large?.src) || str(p?.thumbnail?.src);
      const link = str(p?.link);
      if (!/^https:\/\/[a-z0-9.-]+\.plnspttrs\.net\//i.test(src)) return null;
      return { src, site: 'planespotters.net', link: /^https:\/\/www\.planespotters\.net\//.test(link) ? link : 'https://www.planespotters.net/',
        by: str(p.photographer).slice(0, 80) };
    };
    res = pick(await httpJson(`https://api.planespotters.net/pub/photos/hex/${hex}`, { headers: ua }).catch(($e) => (oops($e), null)));
    reg = str(reg).toUpperCase();
    if (!res && /^[A-Z0-9-]{2,10}$/.test(reg)) res = pick(await httpJson(`https://api.planespotters.net/pub/photos/reg/${encodeURIComponent(reg)}`, { headers: ua }).catch(($e) => (oops($e), null)));
  }
  photoCache.set(hex, res);
  if (photoCache.size > 100) photoCache.delete(photoCache.keys().next().value);
  return res;
}

// ---------------------------------------------------------------------------
// Verbindungssuche (Bus & Bahn, auf Wunsch mit Fahrrad) über Transitous/MOTIS – mit Echtzeit:
// verspätete Anschlüsse, die man dadurch noch erreicht, tauchen automatisch mit auf.
const placeParam = (p) => (p && typeof p.stopId === 'string' && /^[\w:.-]{3,120}$/.test(p.stopId) ? p.stopId
  : `${Number(p.lat).toFixed(6)},${Number(p.lon).toFixed(6)}`);
function planStop(s, arrK, depK) {
  s = s || {};
  const t = (k) => { const v = Date.parse(str(s[k])); return Number.isFinite(v) ? v : null; };
  const lat = num(s.lat), lon = num(s.lon), at = lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  return { name: str(s.name).slice(0, 120), lat: at ? lat : null, lon: at ? lon : null, stopId: str(s.stopId).slice(0, 120),
    track: (str(s.track) || str(s.scheduledTrack)).slice(0, 12), sTrack: str(s.scheduledTrack).slice(0, 12),
    arr: t(arrK), sArr: t('scheduled' + arrK[0].toUpperCase() + arrK.slice(1)), dep: t(depK), sDep: t('scheduled' + depK[0].toUpperCase() + depK.slice(1)),
    cancelled: !!s.cancelled };
}
function planLeg(l) {
  const mode = str(l.mode);
  const g = l.legGeometry;
  let pts = [];
  if (g && typeof g.points === 'string' && g.points.length < 2e6) {
    pts = decodePolyline(g.points, [5, 6, 7].includes(g.precision) ? g.precision : 7).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
    if (pts.length > 1500) { const st = Math.ceil(pts.length / 1500), last = pts[pts.length - 1]; pts = pts.filter((_, i) => i % st === 0); pts.push(last); }
  }
  const t = (k) => { const v = Date.parse(str(l[k])); return Number.isFinite(v) ? v : null; };
  const transit = !['WALK', 'BIKE', 'RENTAL', 'CAR', 'FLEX', 'ODM'].includes(mode);
  return {
    mode, transit, name: str(l.displayName || l.routeShortName).slice(0, 60), tripShort: str(l.tripShortName).slice(0, 12),
    color: transit ? (hexColor(l.routeColor) || modeInfo(mode)[1]) : null, textColor: hexColor(l.routeTextColor) || '#ffffff',
    headsign: str(l.headsign || l.tripTo?.name).slice(0, 120), agency: str(l.agencyName).slice(0, 80), tripId: str(l.tripId).slice(0, 300),
    from: planStop(l.from, 'arrival', 'departure'), to: planStop(l.to, 'arrival', 'departure'),
    start: t('startTime'), end: t('endTime'), sStart: t('scheduledStartTime'), sEnd: t('scheduledEndTime'),
    realTime: !!l.realTime, cancelled: !!(l.cancelled || l.tripCancelled), dist: num(l.distance), dur: num(l.duration),
    stops: Array.isArray(l.intermediateStops) ? l.intermediateStops.slice(0, 300).map((s) => planStop(s, 'arrival', 'departure')) : [],
    bikes: l.bikesAllowed === true ? true : l.bikesAllowed === false ? false : null, pts,
  };
}
function planItin(it) {
  const raw = (Array.isArray(it?.legs) ? it.legs : []).slice(0, 40), legs = raw.filter((l) => l && typeof l === 'object').map(planLeg);
  if (!legs.length || legs.length < raw.length || legs.some((l) => l.start == null || l.end == null)) return null;   // Ein Teil fehlt: Die Verbindung wäre so falsch
  return { start: legs[0].start, end: legs[legs.length - 1].end, legs, transfers: Math.max(0, legs.filter((l) => l.transit).length - 1) };
}
/**
 * Verbindungen suchen.
 * o: { from, to: {lat, lon, stopId?}, time (ms, optional), arriveBy, bike: { pre, post, direct, carry }, cursor, n, modes (nur diese Verkehrsmittel),
 *      walk (längster Fußweg zum ersten und vom letzten Halt, s), spare (zusätzliche Umsteigezeit, min) }
 * → { itins: [...], earlier, later } (earlier/later = Seiten-Kennungen für frühere/spätere Verbindungen)
 */
export async function fetchPlan(o) {
  const q = new URLSearchParams({ fromPlace: placeParam(o.from), toPlace: placeParam(o.to), numItineraries: String(o.n || 6) }), walk = String(o.walk || 1500), spare = o.spare || 0;
  if (o.time) q.set('time', new Date(o.time).toISOString().replace(/\.\d+Z$/, 'Z'));
  if (o.arriveBy) q.set('arriveBy', 'true');
  // Umsteigewege wirklich auf der Karte berechnen. Sonst schätzt der Dienst sie nur grob: Umstiege zwischen benachbarten Haltestellen fehlen
  // (oft gerade die schnellste Verbindung), und andere stehen drin, die zu Fuß nicht zu schaffen sind
  q.set('useRoutedTransfers', 'true');
  if (spare) q.set('additionalTransferTime', String(spare));
  if (o.modes) { q.set('transitModes', o.modes); q.set('maxDirectTime', '0'); } else if (settings.get().ferries === false) q.set('transitModes', 'TRAM,SUBWAY,BUS,COACH,RAIL,FUNICULAR,AERIAL_LIFT,AIRPLANE,OTHER');   // alles außer Fähren
  const b = o.bike || {};
  // Zu Fuß bis 25 min, mit dem Rad bis 45 min zum/vom Halt (ca. 10 km), direkt mit dem Rad bis 2 h
  if (b.pre) q.set('preTransitModes', 'WALK,BIKE');
  if (b.post) q.set('postTransitModes', 'WALK,BIKE');
  q.set('maxPreTransitTime', b.pre ? '2700' : walk); q.set('maxPostTransitTime', b.post ? '2700' : walk);
  if (b.carry) q.set('requireBikeTransport', 'true');
  if (b.pre || b.post || b.direct || b.carry) { q.set('directModes', 'WALK,BIKE'); q.set('maxDirectTime', '7200'); }
  if (o.cursor && /^[A-Z]+\|\d+$/.test(o.cursor)) q.set('pageCursor', o.cursor);
  const d = await httpJson(`${TT_PLAN}?${q}`, { timeoutMs: 30000 });
  const itins = [...(Array.isArray(d?.direct) ? d.direct : []), ...(Array.isArray(d?.itineraries) ? d.itineraries : [])].slice(0, 30).map(planItin).filter(Boolean);
  // Die zusätzliche Umsteigezeit steckt in den Fußwegen zwischen zwei Fahrten: wieder herausnehmen, sie ist Wartezeit und kein Weg
  if (spare) for (const it of itins) it.legs.forEach((l, i) => { if (l.mode === 'WALK' && it.legs[i - 1]?.transit && it.legs[i + 1]?.transit && l.end - l.start > spare * 60000) l.end -= spare * 60000; });
  // gleiche Verbindung nicht doppelt
  const seen = new Set();
  const uniq = itins.filter((it) => { const k = it.start + '|' + it.end + '|' + it.legs.map((l) => l.mode + l.name).join(','); if (seen.has(k)) return false; seen.add(k); return true; });
  uniq.sort((a, b2) => a.start - b2.start || a.end - b2.end);
  return { itins: uniq, earlier: str(d?.previousPageCursor), later: str(d?.nextPageCursor) };
}

/** Nächste Adresse zu einem Punkt (für lange gedrückte Punkte) – „Straße Nr, PLZ Ort“ oder '' */
export const reverseAddress = async (lat, lon) => (await reversePlace(lat, lon))?.text || '';
/** Dasselbe mit Bundesland und Staat: { text, state, country, lat, lon } oder null */
export async function reversePlace(lat, lon) {
  const d = await httpJson(`${TT}/reverse-geocode?place=${(+lat).toFixed(6)},${(+lon).toFixed(6)}&type=ADDRESS`);
  const x = (Array.isArray(d) ? d : []).find((a) => a && num(a.lat) != null && distM(lat, lon, a.lat, a.lon) < 150);
  if (!x) return null;
  const areas = Array.isArray(x.areas) ? x.areas : [];
  const city = str((areas.find((a) => a && a.default) || areas.filter((a) => a && a.adminLevel >= 6 && a.adminLevel <= 8).pop() || {}).name);
  return { lat, lon, text: [str(x.name), [str(x.zip), city].filter(Boolean).join(' ')].filter(Boolean).join(', ').slice(0, 160), state: str(areas.find((a) => a?.adminLevel === 4)?.name), country: str(x.country) };
}
