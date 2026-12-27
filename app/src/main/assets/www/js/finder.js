// Suchtreffer: was ist es (Haltestelle, Laden, Adresse, Stadt …), wie gut passt es, was ist doppelt. Ohne Netz und ohne Oberfläche,
// damit Suchfeld und „Von/Nach“ dieselben Zeilen zeigen.
import { classifyAll, kindLabel, LAYER_BY_ID } from './layers.js';
import { glyphForTags, ic } from './icons.js';
import { brandOf, isBrand } from './brands.js';
import { fuzzyPrep, matchCategory, mayMatch, norm, prep, wordIn } from './search.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Gruppen für die Filterknöpfe über der Liste */
export const HIT_GROUPS = [['stop', 'Haltestellen', 'bus'], ['shop', 'Läden', 'shopping-bag'], ['food', 'Essen & Trinken', 'utensils-crossed'], ['poi', 'Weitere', 'map-pin'], ['city', 'Städte & Orte', 'building-2'], ['addr', 'Adressen', 'house'], ['live', 'Live', 'train-front'], ['own', 'Eigene', 'star']];
/** Knöpfe unter dem leeren Suchfeld: [Suchwort, Symbol, Ebene (Farbe)] */
export const QUICK = [['Supermarkt', 'shopping-cart', 'shops'], ['Restaurant', 'utensils-crossed', 'food'], ['Café', 'coffee', 'food'], ['Bäckerei', 'croissant', 'shops'], ['Apotheke', 'pill', 'health'], ['Tankstelle', 'fuel', 'fuel'], ['Ladesäule', 'plug-zap', 'chargers'], ['Parkplatz', 'circle-parking', 'parking'],
  ['Bahnhof', 'train-front', 'transit'], ['Geldautomat', 'banknote', 'money'], ['Toilette', 'toilet', 'toilets'], ['Packstation', 'package', 'parcel'], ['Hotel', 'hotel', 'tourism'], ['Krankenhaus', 'hospital', 'health'], ['Spielplatz', 'smile', 'everyday']];

// Arten, die keine eigene Ebene haben: Wert aus OpenStreetMap → [Bezeichnung, Symbol, Farbton]
const MORE = {
  square: ['Platz', 'map', 'street'], school: ['Schule', 'school'], kindergarten: ['Kita', 'baby'], childcare: ['Kita', 'baby'], university: ['Universität', 'graduation-cap'], college: ['Hochschule', 'graduation-cap'],
  place_of_worship: ['Kirche/Gebetshaus', 'church'], church: ['Kirche', 'church'], chapel: ['Kapelle', 'church'], monastery: ['Kloster', 'church'], cemetery: ['Friedhof', 'cross'], grave_yard: ['Friedhof', 'cross'],
  park: ['Park', 'trees', 'nature'], garden: ['Garten', 'trees', 'nature'], forest: ['Wald', 'trees', 'nature'], wood: ['Wald', 'trees', 'nature'], nature_reserve: ['Naturschutzgebiet', 'trees', 'nature'], peak: ['Gipfel', 'mountain', 'nature'], beach: ['Strand', 'waves', 'nature'],
  water: ['See', 'waves', 'water'], lake: ['See', 'waves', 'water'], river: ['Fluss', 'waves', 'water'], stream: ['Bach', 'waves', 'water'], canal: ['Kanal', 'waves', 'water'], bay: ['Bucht', 'waves', 'water'],
  sports_centre: ['Sportzentrum', 'dumbbell'], fitness_centre: ['Fitnessstudio', 'dumbbell'], stadium: ['Stadion', 'trophy'], pitch: ['Sportplatz', 'trophy'], swimming_pool: ['Schwimmbad', 'waves'], water_park: ['Schwimmbad', 'waves'], swimming_area: ['Badestelle', 'waves', 'water'], golf_course: ['Golfplatz', 'trophy'],
  bowling_alley: ['Bowling', 'trophy'], nightclub: ['Club', 'music'], casino: ['Casino', 'dices'], social_facility: ['Soziale Einrichtung', 'users'], nursing_home: ['Pflegeheim', 'users'], marketplace: ['Markt', 'store', 'shop'], shopping_centre: ['Einkaufszentrum', 'store', 'shop'],
  monument: ['Denkmal', 'landmark'], memorial: ['Gedenkstätte', 'landmark'], castle: ['Burg/Schloss', 'castle'], ruins: ['Ruine', 'castle'], archaeological_site: ['Ausgrabung', 'landmark'], artwork: ['Kunstwerk', 'image'], fountain: ['Brunnen', 'droplet'], tower: ['Turm', 'landmark'], water_tower: ['Wasserturm', 'droplet'], bridge: ['Brücke', 'map'],
  aerodrome: ['Flugplatz', 'plane'], airport: ['Flughafen', 'plane'], terminal: ['Terminal', 'plane'], helipad: ['Hubschrauberlandeplatz', 'plane'], parking_entrance: ['Parkhaus-Einfahrt', 'circle-parking', 'park'], car_rental: ['Autovermietung', 'car'], rental_car: ['Autovermietung', 'car'], car_wash: ['Waschanlage', 'car'], car_sharing: ['Carsharing', 'car'], bicycle_rental: ['Fahrradverleih', 'bike'], taxi: ['Taxistand', 'car'], driving_school: ['Fahrschule', 'car'],
  aquarium: ['Aquarium', 'fish'], mensa: ['Mensa', 'utensils', 'food'], playground: ['Spielplatz', 'smile'], zoo: ['Zoo', 'rabbit'],
  shop_other: ['Laden', 'shopping-bag', 'shop'], events_venue: ['Veranstaltungsort', 'users'], conference_centre: ['Kongresszentrum', 'users'], arts_centre: ['Kulturzentrum', 'drama'], coworking_space: ['Coworking', 'building-2'], company: ['Firma', 'building-2'], office: ['Büro', 'building-2'], industrial: ['Gewerbegebiet', 'building-2'], commercial: ['Gewerbegebiet', 'building-2'], retail: ['Einkaufsgebiet', 'store', 'shop'], residential: ['Wohngebiet', 'house', 'city'],
  attraction: ['Sehenswürdigkeit', 'star'], motorway_junction: ['Autobahn-Anschlussstelle', 'signpost', 'street'], rest_area: ['Rastplatz', 'circle-parking', 'park'],
};
// Gebiete: Wert → [Bezeichnung, Gewicht in der Reihenfolge]
const AREA = { country: ['Land', 20], state: ['Bundesland', 20], region: ['Region', 14], province: ['Provinz', 14], county: ['Landkreis', 12], city: ['Stadt', 20], municipality: ['Gemeinde', 17], town: ['Stadt', 15], borough: ['Stadtbezirk', 9], city_district: ['Stadtbezirk', 9], district: ['Bezirk', 9], suburb: ['Stadtteil', 8], quarter: ['Viertel', 6], neighbourhood: ['Viertel', 6],
  village: ['Dorf', 7], hamlet: ['Weiler', 2], isolated_dwelling: ['Weiler', 1], locality: ['Ort', 1], island: ['Insel', 9], administrative: ['Gebiet', 10], postcode: ['Postleitzahl', 20], postal_code: ['Postleitzahl', 20] };
const MODE_WORD = [[/HIGHSPEED|LONG_DISTANCE|NIGHT/, 'Fernzug'], [/^REGIONAL|^RAIL/, 'Regionalzug'], [/^SUBURBAN/, 'S-Bahn'], [/^(SUBWAY|METRO)/, 'U-Bahn'], [/^TRAM/, 'Tram'], [/^BUS/, 'Bus'], [/^COACH/, 'Fernbus'], [/^FERRY/, 'Fähre'], [/^AERIAL|^FUNICULAR/, 'Seilbahn']];
const TONES = { addr: ['#64748b', '#9AA7BD'], street: ['#64748b', '#9AA7BD'], city: ['#0284c7', '#2FE6F2'], poi: ['#0d9488', '#2FF5D2'], nature: ['#15803d', '#39FF6A'], water: ['#0369a1', '#4FB8FF'], coord: ['#e11d48', '#FF4FD8'], mark: ['#d97706', '#FCEE0A'], own: ['#f43f5e', '#FF3B4E'], live: ['#2563eb', '#5C8DFF'], search: ['#6366f1', '#B18CFF'] };
const isNeon = () => typeof document !== 'undefined' && document.documentElement?.dataset?.style === 'neon';
/** Farbe eines Treffers im gewählten Design: die der passenden Ebene auf der Karte, sonst ein fester Ton */
export function hitColor(r) {
  if (r.color) return r.color;
  return LAYER_BY_ID[r.layer]?.color || (TONES[r.tone] || TONES.poi)[isNeon() ? 1 : 0];
}
const layerGroup = (l) => (l === 'shops' ? 'shop' : l === 'food' ? 'food' : l === 'transit' ? 'stop' : 'poi');
const TONE_LAYER = { shop: 'shops', park: 'parking', food: 'food' };

/** Art eines Ortes aus seinen Merkmalen: { g, kind, glyph, layer?, tone? } */
export function describe(tags) {
  const layer = classifyAll(tags).find((l) => LAYER_BY_ID[l] && !/^(wifi|cameras)$/.test(l));
  if (layer) {
    const kind = kindLabel(tags).replace(/^Geschäft: /, ''), m = kind === 'Ort' && Object.values(tags).map((v) => Object.hasOwn(MORE, v) && MORE[v]).find(Boolean);
    return { g: layerGroup(layer), kind: m ? m[0] : kind, glyph: m ? m[1] : glyphForTags(tags, layer), layer };
  }
  for (const k of ['amenity', 'tourism', 'leisure', 'historic', 'natural', 'waterway', 'aeroway', 'landuse', 'man_made', 'building', 'office', 'craft', 'place', 'highway', 'club', 'sport']) {
    const m = tags[k] && Object.hasOwn(MORE, tags[k]) && MORE[tags[k]]; if (!m) continue;
    const l = TONE_LAYER[m[2]]; return { g: m[2] === 'shop' || m[2] === 'food' ? m[2] : m[2] === 'street' ? 'addr' : 'poi', kind: m[0], glyph: m[1], ...(l ? { layer: l } : { tone: m[2] || 'poi' }) };
  }
  if (tags.office) return { g: 'poi', kind: 'Büro', glyph: 'building-2', tone: 'poi' };
  if (tags.craft) return { g: 'shop', kind: 'Handwerk', glyph: 'hammer', layer: 'shops' };
  return { g: 'poi', kind: 'Ort', glyph: 'map-pin', tone: 'poi' };
}
/** Kategorie des Geocoders („pharmacy“, ohne Schlüssel) → OSM-Merkmal */
function catTags(c) {
  if (!c || c === 'none' || c === 'yes') return {};
  if (c === 'shop_other') return { shop: 'yes' };
  for (const k of ['amenity', 'tourism', 'leisure', 'shop', 'railway', 'emergency']) { const l = kindLabel({ [k]: c }); if (l && l !== 'Ort' && !l.includes(':')) return { [k]: c }; }
  return Object.hasOwn(MORE, c) ? { amenity: c } : {};
}
const streetKind = (name) => (/(platz|markt|plaza|square)$/i.test(name) ? ['Platz', 'map'] : ['Straße', 'signpost']);
// Ohne Kategorie verrät oft der Name, was es ist. Zuerst Läden und Betriebe: „Burg-Apotheke“ ist keine Burg, „Schloss Café“ kein Schloss
const HINT = [[/apotheke\b/i, 'pharmacy'], [/\bhotel\b|hostel\b|jugendherberge/i, 'tourism=hotel'], [/\bcaf(e\b|é)|kaffee(bar|haus)/i, 'cafe'], [/restaurant|ristorante|trattoria|gasthaus|gasthof/i, 'restaurant'], [/pizzeria|döner|\bkeba[bp]|imbiss|\bburger\b|mc ?donald/i, 'fast_food'], [/bäckerei/i, 'shop=bakery'], [/kiosk\b/i, 'shop=kiosk'], [/friseur/i, 'shop=hairdresser'], [/zahnarzt|zahnärzt/i, 'dentist'], [/arztpraxis|hausarzt/i, 'doctors'], [/museum\b/i, 'tourism=museum'], [/bibliothek\b|bücherei\b/i, 'library'],
  [/brunnen/i, 'fountain'], [/denkmal|statue|mahnmal/i, 'monument'], [/friedhof/i, 'cemetery'], [/schule\b|gymnasium/i, 'school'], [/kita\b|kindergarten/i, 'kindergarten'], [/kirche|kapelle|\bdom\b|moschee|synagoge/i, 'place_of_worship'], [/spielplatz/i, 'playground'], [/schwimmbad|hallenbad|freibad/i, 'swimming_pool'], [/sporthalle|sportplatz/i, 'sports_centre'], [/stadion/i, 'stadium'], [/\bpark\b|stadtpark/i, 'park'], [/mensa\b|kantine/i, 'mensa'], [/aquarium|tierpark/i, 'zoo'], [/\bschloss\b|schloss$|\bburg\b|burgruine/i, 'castle']];
// „Kiosk neben dem Kölner Dom“, „Zum Kölner Dom“: Was hinter so einem Wort steht, nennt nur die Lage
const PREP = /(^|\s)(am|an|im|in|beim|bei|neben|nahe|zum|zur|vom|hinter|vor|gegenüber)\s/i;
function hintOf(name) {
  if (brandOf({ shop: 'yes', name })) return describe({ shop: 'yes' });   // „REWE“: eindeutiger Name einer Kette
  const p = PREP.exec(name)?.index ?? Infinity, h = HINT.map(([re, v]) => [re.exec(name)?.index ?? Infinity, v]).find(([i]) => i < Infinity && i <= p); if (!h) return null;
  const [k, v] = h[1].includes('=') ? h[1].split('=') : ['amenity', h[1]]; return describe({ [k]: v });
}
const STREETISH = /(stra(ß|ss)e|str\.|weg|allee|gasse|ring|damm|ufer|chaussee|platz)$/i;

const longBf = (s) => { s = String(s || ''); return /\b(?:hbf|bhf)\b/i.test(s) ? s.replace(/\bhbf\b/gi, 'Hauptbahnhof').replace(/\bbhf\b/gi, 'Bahnhof') : s; };   // „Frankfurt Hbf“ = „Frankfurt (Main) Hauptbahnhof“
const FILL = /^(?:in|im|am|an|auf|bei|beim|der|die|das|dem|den|zum|zur|von|vom|nahe|und)$/;
const val = (x) => { if (typeof x === 'function') x = x(); return x?.w ? x : prep(x); };   // nur zusammenstellen, wenn es gebraucht wird
/** 0…1: wie gut passt die Anfrage. what = Art und Marke, where = Adresse, Ort („edeka weiterstadt“, „apotheke hauptstraße“; nur Ort und Straße genügt nicht) */
export const textScore = (q, title, what = '', where = '') => scorePrep(prep(longBf(q)), prep(longBf(title)), what, where);
function scorePrep(Q, T, what, where) {
  const a = Q.t, n = Q.w.length; if (!a || !T.t) return 0;
  const full = fuzzyPrep(Q, T);
  if (full >= 0.97) return full;
  // mitten im Wort zählt weniger („rewe“ in „Brewery“), außer bei langen Wörtern („bahnhof“ in „Hauptbahnhof“)
  if (full === 0.92) return ` ${T.t}`.includes(` ${a}`) ? 0.95 : a.length >= 5 ? 0.9 : 0.7;
  if (full >= 0.8) return full;
  const X = val(what); if (n === 1) return X.w[0] === a ? 0.88 : full;
  let inTitle = 0, inWhat = 0, sum = 0, open = [], cnt = 0;
  for (let i = 0; i < n; i++) {
    const one = i === n - 1, s = T.c.startsWith(Q.w[i]) && Q.w[i].length > 1 ? 0.97 : wordIn(Q, i, T, one), e = s >= 0.9 ? 0 : wordIn(Q, i, X, one);
    if (s < 0.8 && e < 0.9) { open.push(i); continue; }
    if (s >= 0.8) inTitle++; if (e >= 0.9) inWhat++; sum += Math.max(s >= 0.8 ? s : 0, e >= 0.9 ? e : 0); cnt++;
  }
  if (!cnt) return full;
  if (open.length) { const W = val(where); for (const i of open) { const e = wordIn(Q, i, W, i === n - 1); if (e >= 0.9) { sum += e; cnt++; } else if (!FILL.test(Q.w[i])) return full; } }
  return inTitle ? 0.93 * sum / cnt : inWhat ? 0.88 : full;
}

let spots = null;   // je geladenem Ort: Name, Art, Art mit Marke und Marke vereinfacht, dazu alle vorkommenden Zeichen
/** Welche geladenen Orte passen: [Punkte, Ort]. Läuft bei jedem Buchstaben über bis zu 20 000 Orte: Jeder wird nur einmal aufbereitet, die meisten scheiden schon an den Buchstaben aus */
export function matchPlaces(q, places, addressOf) {
  if (spots?.of !== places) {
    spots = { of: places, r: new Array(places.length), m: new Int32Array(places.length) };
    for (let i = 0; i < places.length; i++) {
      const t = places[i].tags, kind = kindLabel(t).replace(/^Geschäft: /, ''), T = prep(longBf(t.name)), K = prep(kind), X = t.brand ? prep(`${kind} ${t.brand}`) : K; let m = 0;
      for (const x of T.m) m |= x; for (const x of X.m) m |= x;
      spots.r[i] = [T, K, X, t.brand ? prep(t.brand) : null]; spots.m[i] = m;
    }
  }
  const Q = prep(q), L = prep(longBf(q)), out = []; if (!Q.t) return out;
  for (let i = 0; i < places.length; i++) {
    const m = spots.m[i]; if (!mayMatch(Q, m) && (L === Q || !mayMatch(L, m))) continue;
    const [T, K, X, B] = spots.r[i], sc = Math.max(scorePrep(L, T, X, () => addressOf(places[i].tags)), fuzzyPrep(Q, K) >= 0.95 ? 0.93 : 0, B ? fuzzyPrep(Q, B) - 0.01 : 0);
    if (sc >= 0.8) out.push([sc, places[i]]);
  }
  return out;
}
export const forgetPlaces = () => { spots = null; };
let landNames = null;
const land = (cc) => { if (!/^[A-Z]{2}$/.test(cc || '') || cc === 'DE') return ''; try { landNames ||= new Intl.DisplayNames(['de'], { type: 'region' }); return landNames.of(cc) || cc; } catch ($e) { oops($e); return cc; } };
const joinSub = (...a) => [...new Set(a.filter(Boolean))].join(', ');

/** Treffer von Transitous (tippfehlertolerant, nahe zuerst) */
export function fromTT(q, list) {
  return list.map((x, i) => {
    const where = joinSub(x.dist && x.city && x.dist.startsWith(x.city) ? x.dist : joinSub(x.dist, x.city), land(x.cc)), base = { lat: x.lat, lon: x.lon, src: 'tt', raw: x, order: i, city: x.city };
    const sc = (title, what, at) => Math.max(textScore(q, title, what, at), i < 3 ? 0.72 : 0.6);   // der Dienst hat sich etwas dabei gedacht (Tippfehler)
    if (x.type === 'STOP') {
      const m = x.modes, has = (re) => m.some((y) => re.test(y)), words = [...new Set(MODE_WORD.filter(([re]) => has(re)).map((y) => y[1]))];
      const rail = has(/RAIL|SUBURBAN|LONG_DISTANCE/) || (!m.length && /bahnhof|\bbhf\b|\bbf\b|\bhbf\b/i.test(x.name)), only = (re) => m.length && m.every((y) => re.test(y));
      const [kind, glyph] = has(/AIRPLANE/) ? ['Flughafen', 'plane'] : rail ? ['Bahnhof', 'train-front'] : has(/SUBWAY|METRO/) ? ['U-Bahn-Station', 'train-front-tunnel'] : has(/TRAM/) ? ['Haltestelle', 'tram-front'] : only(/FERRY/) ? ['Fähranleger', 'ship'] : only(/COACH/) ? ['Fernbus-Halt', 'bus-front'] : ['Haltestelle', 'bus'];
      return { ...base, g: 'stop', kind, glyph, layer: 'transit', title: x.name, sub: [words.join(', '), x.city && !norm(x.name).includes(norm(x.city)) ? x.city : ''].filter(Boolean).join(' · '), zoom: 17, score: rail && stopWords({ title: x.name, city: '' }).join(' ') === norm(q) ? 1 : sc(x.name, kind, x.city), prior: rail ? 9 : has(/SUBWAY|METRO|TRAM/) ? 4 : 1, modes: words };
    }
    if (x.type === 'ADDRESS') {
      const num = x.house && !x.name.includes(x.house) ? `${x.name} ${x.house}` : x.name, st = x.house ? ['Adresse', 'house'] : streetKind(x.name);
      return { ...base, g: 'addr', kind: st[0], glyph: st[1], tone: 'addr', title: num, sub: joinSub(x.zip && x.city ? `${x.zip} ${x.city}` : where, x.dist && x.dist !== x.city ? x.dist : ''), zoom: x.house ? 18 : 17, score: sc(num, '', `${x.zip} ${x.city} ${x.dist}`), prior: x.house && /\d/.test(q) ? 10 : 3 };
    }
    const ar = /^place_\d*$|^place$/.test(x.category) || x.category === 'capital' ? AREA.city : AREA[x.category];
    if (ar) return { ...base, g: 'city', kind: ar[0], glyph: x.category === 'island' ? 'map' : 'building-2', tone: 'city', title: x.name, sub: joinSub(x.city !== x.name ? x.city : '', x.state !== x.name ? x.state : '', land(x.cc)), zoom: ar[1] >= 14 ? 12 : 14, score: sc(x.name, x.zip), prior: ar[1], osm: '' };
    const tags = catTags(x.category); let d = describe(tags);
    if (d.kind === 'Ort') d = hintOf(x.name) || d;
    const chain = brandOf({ ...(d.g === 'shop' ? { shop: 'yes' } : {}), ...tags, name: x.name }); if (chain) d = { ...d, glyph: `${chain}|${isBrand(d.glyph) ? 'shopping-bag' : d.glyph}` };
    if (d.kind === 'Ort' && STREETISH.test(x.name) && !/(park|sport|spiel|camping|stell)platz$/i.test(x.name) && !(PREP.exec(x.name)?.index > 0)) { const [kind, glyph] = streetKind(x.name); d = { g: 'addr', kind, glyph, tone: 'street' }; }
    const low = x.category === 'parking_entrance' ? -16 : /^parking/.test(x.category) ? -6 : x.category === 'atm' ? -3 : d.kind === 'Ort' ? -4 : 4;
    return { ...base, ...d, title: x.name, sub: where, zoom: 18, score: sc(x.name, d.kind, where), prior: low, osm: x.id };
  });
}
/** Treffer von Nominatim (Städte, Straßen, Postleitzahlen und alles Übrige), mit Öffnungszeiten, wo eingetragen */
export function fromNom(q, raw) {
  const out = [];
  for (const [i, r] of (Array.isArray(raw) ? raw : []).slice(0, 20).entries()) {
    if (!r || typeof r.display_name !== 'string' || !Number.isFinite(+r.lat) || !Number.isFinite(+r.lon)) continue;
    const a = r.address && typeof r.address === 'object' ? r.address : {}, s = (v) => (typeof v === 'string' ? v.slice(0, 120) : ''), cat = s(r.category), type = s(r.type), at = s(r.addresstype), parts = r.display_name.split(', ');
    const city = s(a.city || a.town || a.village || a.municipality || a.county), dist = s(a.suburb || a.city_district || a.quarter || a.village), road = [s(a.road || a.pedestrian || a.square), s(a.house_number)].filter(Boolean).join(' '), cc = land(s(a.country_code).toUpperCase());
    const bb = Array.isArray(r.boundingbox) ? r.boundingbox.map(Number) : [], bounds = bb.length === 4 && bb.every(Number.isFinite) ? [[bb[0], bb[2]], [bb[1], bb[3]]] : null;
    const rest = city || road ? joinSub(city, cc) : parts.slice(1, 4).join(', '), name = s(r.name) || s(a.house_number && road) || (/^\d+\s?[a-z]?$/i.test(parts[0]) && parts[1] ? `${parts[1]} ${parts[0]}` : parts[0]), imp = Math.min(1, Math.max(0, +r.importance || 0)), base = { lat: +r.lat, lon: +r.lon, src: 'nom', order: i, city };
    const sc = (what, at) => Math.max(textScore(q, name, what, at), 0.8 - i * 0.03);
    const isArea = cat === 'boundary' || (cat === 'place' && (Object.hasOwn(AREA, type) || Object.hasOwn(AREA, at))) ;
    if (isArea) {
      const ar = AREA[type === 'postal_code' ? type : at] || AREA[type] || AREA.administrative, plz = ar[0] === 'Postleitzahl';
      out.push({ ...base, g: 'city', kind: ar[0], glyph: plz ? 'hash' : 'building-2', tone: 'city', title: name, sub: joinSub(city !== name ? city : '', dist !== name && !plz ? '' : plz ? dist : '', s(a.state) !== name ? s(a.state) : '', cc), bounds, zoom: 13, score: sc(''), prior: Math.max(2, Math.min(ar[1], 4 + imp * 34)) }); continue;
    }
    if (cat === 'highway' && !/^(bus_stop|speed_camera|traffic_signals|rest_area|services|motorway_junction)$/.test(type)) { const [kind, glyph] = streetKind(name); out.push({ ...base, g: 'addr', kind, glyph, tone: 'street', title: name, sub: rest, bounds, zoom: 17, score: sc('', `${city} ${dist}`), prior: type === 'service' ? -10 : 3 }); continue; }
    if ((cat === 'building' || cat === 'place') && !s(r.name)) { out.push({ ...base, g: 'addr', kind: 'Adresse', glyph: 'house', tone: 'addr', title: name, sub: joinSub(s(a.postcode) && city ? `${s(a.postcode)} ${city}` : rest, dist !== city ? dist : ''), zoom: 18, score: sc('', `${s(a.postcode)} ${city} ${dist}`), prior: /\d/.test(q) ? 10 : 2 }); continue; }
    const tags = { name, [cat]: type }, ex = r.extratags && typeof r.extratags === 'object' ? r.extratags : {};
    for (const k of ['opening_hours', 'brand', 'cuisine', 'website', 'contact:website', 'phone', 'contact:phone', 'wheelchair', 'operator', 'station', 'train', 'subway', 'tram']) if (typeof ex[k] === 'string') tags[k] = ex[k].slice(0, 400);
    if (a.road) { tags['addr:street'] = s(a.road); if (a.house_number) tags['addr:housenumber'] = s(a.house_number); if (city) tags['addr:city'] = city; if (a.postcode) tags['addr:postcode'] = s(a.postcode); }
    const d = describe(tags), osm = /^(node|way|relation)$/.test(r.osm_type) && /^\d{1,15}$/.test(String(r.osm_id)) ? `${r.osm_type}/${r.osm_id}` : '';
    out.push({ ...base, ...d, title: name, sub: joinSub(road, city, cc) || rest, zoom: 18, score: sc(`${d.kind} ${tags.brand || ''}`, `${road} ${s(a.postcode)} ${city} ${dist}`), prior: (d.g === 'stop' ? 8 : cat === 'parking' ? -6 : 4) + imp * 12, osm, tags });
  }
  return out;
}
/** Antwort von Photon in dieselbe Form bringen */
export function fromPhoton(q, j) {
  const T = { N: 'node', W: 'way', R: 'relation' };
  return fromNom(q, (Array.isArray(j?.features) ? j.features : []).slice(0, 12).map((f) => {
    const p = f?.properties || {}, c = f?.geometry?.coordinates || [], e = Array.isArray(p.extent) && p.extent.length === 4 ? [p.extent[3], p.extent[1], p.extent[0], p.extent[2]] : null, h = p.type === 'house' && !p.name;
    return { lat: c[1], lon: c[0], category: h ? 'building' : String(p.osm_key || ''), type: String(p.osm_value || ''), addresstype: String(p.type || ''), name: String(p.name || ''), display_name: [p.name, p.street, p.city, p.country].filter(Boolean).join(', ') || 'Ort', boundingbox: e, osm_type: T[p.osm_type], osm_id: p.osm_id,
      address: { road: p.street, house_number: p.housenumber, postcode: p.postcode, city: p.city || (p.type === 'city' ? '' : p.county), suburb: p.district, state: p.state, country_code: p.countrycode } };
  })).map((r) => ({ ...r, src: 'photon' }));
}

const meters = (a, b) => 111195 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat + b.lat) * Math.PI / 360));
const STOP_NOISE = /^(bahnhof|bhf|bf|hbf|hauptbahnhof|s|u|su|tram|bus|zob|main|de|fernbf|regiobf|station|haltestelle)$/;
const stopWords = (r) => { const c = norm(r.city).split(' '), w = norm(r.title).split(' ').filter((x) => !STOP_NOISE.test(x) && !c.includes(x)); return w.length ? w : ['=']; };
const sameWords = (a, b) => a.every((x) => b.some((y) => x === y || (x.length > 3 && y.startsWith(x)) || (y.length > 3 && x.startsWith(y)))) && b.every((x) => a.some((y) => x === y || (x.length > 3 && y.startsWith(x)) || (y.length > 3 && x.startsWith(y))));
// Dasselbe Ziel aus zwei Quellen oder doppelt eingetragen?
function same(a, b) {
  const d = meters(a, b), ta = norm(a.title).replace(/ /g, ''), tb = norm(b.title).replace(/ /g, '');
  if (a.osm && a.osm === b.osm) return true;
  if (a.g === 'live' || b.g === 'live' || a.g === 'own' || b.g === 'own') return false;
  if (a.g === 'stop' && b.g === 'stop') return (d < 300 && sameWords(stopWords(a), stopWords(b))) || (d < 150 && ta === tb);
  if (a.g === 'city' && b.g === 'city') return ta === tb && d < 9000;
  if (a.g === 'addr' && b.g === 'addr') return ta === tb && (d < 200 || (a.kind !== 'Adresse' && a.city === b.city && d < 3000));
  if (ta !== tb) return a.g === b.g && a.kind === b.kind && d < 40 && ta.length > 3 && tb.length > 3 && (ta.startsWith(tb) || tb.startsWith(ta));
  if (a.g === b.g) return d < 150;
  // „Rewe“ (Parkplatz) neben „REWE“, Platz „Luisenplatz“ neben der gleichnamigen Haltestelle: nur Beiwerk weglassen
  return d < 150 && [a, b].some((r) => r.prior < 0 || /^(Ort|Platz|Sehenswürdigkeit)$/.test(r.kind));
}
/** Eigener Punkt und ein Treffer gleichen Namens an derselben Stelle: Der eigene Punkt genügt */
export const isOwn = (pin, r) => meters(pin, r) < 150 && norm(pin.title ?? pin.name) === norm(r.title);
/** Reihenfolge (Text, Nähe, Bedeutung) und Doppeltes weg. near: von hier zählt die Entfernung */
export function rank(list, near, q = '') {
  // Reine Zahlen (Postleitzahl, Hausnummer): Ähnliches hilft nicht. Gibt es genug gute Treffer, fallen die geratenen weg
  const num = /^\d+$/.test(norm(q)), good = list.filter((r) => !r.top && r.score >= 0.88).length;
  if (num || good >= 4) list = list.filter((r) => r.top || r.score >= (num ? 0.9 : 0.75));
  const sure = list.some((r) => !r.top && r.score >= 0.95);   // passt etwas genau, kommt nur Ähnliches („Berlin Hbf“ bei „Frankfurt Hbf“) erst danach
  for (const r of list) {
    r.dist = r.top ? 0 : meters(near, r);
    r.rank = r.top ? 1000 : 100 * (r.score ?? 0.9) + (r.prior || 0) + 32 - 11 * Math.log10(1 + r.dist / 1000) + (r.tags || r.open ? 1 : 0) - (sure && r.score < 0.8 ? 25 : 0) + (r.g === 'city' && r.score === 1 && r.prior >= 14 ? 16 : 0);   // „Paris“: die Stadt vor dem „Hotel Paris“ um die Ecke
  }
  list = [...list].sort((a, b) => b.rank - a.rank);
  const out = [], mine = list.filter((r) => r.g === 'own');
  for (const r of list) {
    if (r.g !== 'own' && !r.top && mine.some((x) => isOwn(x, r))) continue;
    const o = r.top ? null : out.find((x) => !x.top && same(x, r));
    if (!o) { out.push(r); continue; }
    // Angaben zusammenführen: Merkmale, Öffnungszeiten und Verkehrsmittel des anderen Eintrags behalten
    if (!o.tags && r.tags) { o.tags = r.tags; if (r.g === o.g) { o.kind = r.kind; o.glyph = r.glyph; } if (r.sub && /\d/.test(r.sub)) o.sub = r.sub; }
    if (!o.open && r.open) o.open = r.open; if (!o.osm && r.osm) o.osm = r.osm;
    if (o.g === 'stop' && r.modes?.length) { const m = MODE_WORD.map((x) => x[1]).filter((x) => o.modes?.includes(x) || r.modes.includes(x)); if (m.length !== o.modes?.length) { o.modes = m; o.sub = [m.join(', '), o.city && !norm(o.title).includes(norm(o.city)) ? o.city : ''].filter(Boolean).join(' · '); } }
  }
  return out;
}

/** Eingegebene Koordinaten oder Kartenlinks → { lat, lon } */
export function parseCoords(q) {
  const s = String(q).trim(), ok = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 ? { lat: a, lon: b } : null); let m;
  if (/^(geo:|https?:\/\/|www\.)/i.test(s)) {
    for (const re of [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /[?&](?:q|query|ll|destination|daddr|sll|center)=(?:loc:)?(-?\d+(?:\.\d+)?)(?:,|%2C)\+?(-?\d+(?:\.\d+)?)/i, /[?&]mlat=(-?\d+(?:\.\d+)?)&mlon=(-?\d+(?:\.\d+)?)/, /#map=\d+(?:\.\d+)?\/(-?\d+\.\d+)\/(-?\d+\.\d+)/, /@(-?\d+\.\d+),(-?\d+\.\d+)/, /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i]) if ((m = re.exec(s))) { const r = ok(+m[1], +m[2]); if (r && (r.lat || r.lon)) return r; }
    return null;
  }
  // Grad, Minuten, Sekunden: 52°31'12"N 13°24'18"E · N 52° 31.2' E 13° 24.3'
  const dms = [...s.matchAll(/([NSEWO])?\s*(\d{1,3}(?:[.,]\d+)?)\s*°\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*['′’]\s*)?(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:"|″|”|''|′′)\s*)?([NSEWO])?/gi)];
  if (dms.length === 2) { const f = (v) => parseFloat(String(v || 0).replace(',', '.')), val = dms.map((x) => { const h = (x[1] || x[5] || '').toUpperCase(); return [(f(x[2]) + f(x[3]) / 60 + f(x[4]) / 3600) * (/[SW]/.test(h) ? -1 : 1), h]; }); const swap = /[EWO]/.test(val[0][1]); return ok(val[swap ? 1 : 0][0], val[swap ? 0 : 1][0]); }
  // 52.52, 13.405 · 52,52 13,405 · 52.52 13.405 (mindestens eine Nachkommastelle, sonst ist es eine Hausnummer oder Linie)
  if ((m = /^\(?\s*([+-]?\d{1,2}\.\d+)\s*[,;\s]\s*([+-]?\d{1,3}\.\d+)\s*\)?$/.exec(s)) || (m = /^([+-]?\d{1,2},\d+)\s*[;\s]\s*([+-]?\d{1,3},\d+)$/.exec(s))) return ok(+m[1].replace(',', '.'), +m[2].replace(',', '.'));
  return null;
}
/** Plus Code („9F4MGCCH+XX“, kurz „GCCH+XX“ in der Nähe von near) → { lat, lon } */
export function parsePlus(q, near) {
  const m = /^([23456789CFGHJMPQRVWX]{4,8})\+([23456789CFGHJMPQRVWX]{2,3})?(?:\s|,|$)/i.exec(String(q).trim()); if (!m || (m[1].length !== 8 && (m[1].length !== 4 || !m[2]))) return null;
  const A = '23456789CFGHJMPQRVWX', dec = (c) => { let lat = -90, lon = -180, s = 20; for (let i = 0; i + 1 < Math.min(10, c.length); i += 2) { lat += A.indexOf(c[i]) * s; lon += A.indexOf(c[i + 1]) * s; if (i + 3 < Math.min(10, c.length)) s /= 20; } return { lat: lat + s / 2, lon: lon + s / 2 }; };
  const code = (m[1] + (m[2] || '')).toUpperCase(); if (m[1].length === 8) { const r = dec(code); return Math.abs(r.lat) <= 90 && Math.abs(r.lon) <= 180 ? r : null; }
  if (!near) return null;
  const y = Math.floor((near.lat + 90) / 20), x = Math.floor((near.lon + 180) / 20), y1 = Math.floor(((near.lat + 90) % 20)), x1 = Math.floor(((near.lon + 180) % 20)), r = dec(A[y] + A[x] + A[y1] + A[x1] + code);
  for (const k of ['lat', 'lon']) { if (r[k] - near[k] > 0.5) r[k] -= 1; else if (near[k] - r[k] > 0.5) r[k] += 1; } return r;
}
/** „Apotheke in Weiterstadt“ → { cat: [Bezeichnung, Filter], where, loose }. loose = ohne „in“ geschrieben: nur gültig, wenn where eine Stadt ist */
export function splitIn(q) {
  const s = String(q).trim(); let m = /^(.{3,40}?)\s+(?:in|bei|nahe|um|am)\s+(?:der |dem |den )?(.{2,60})$/i.exec(s);
  if (m) { const cat = matchCategory(m[1]); if (cat) return { cat, where: m[2], loose: false }; }
  m = /^(\S{4,30})\s+(.{3,60})$/.exec(s); const cat = m && !matchCategory(s) && matchCategory(m[1]);
  const c0 = cat ? norm(cat[0]) : ''; return cat && norm(m[1]).startsWith(c0.slice(0, Math.max(4, c0.length - 1))) ? { cat, where: m[2], loose: true } : null;
}

/** Nach „/“ darf umbrochen werden („Alexanderplatz Bhf/Gontardstraße“), sonst reißt es mitten im Wort */
const breaks = (h) => h.replace(/\//g, '/<wbr>');
/** Gesuchte Wörter im Titel hervorheben (Umlaute und Groß/klein egal) */
export function mark(title, q) {
  const words = norm(q).split(' ').filter((w) => w.length > 1), t = String(title), hit = new Uint8Array(t.length); if (!words.length) return breaks(esc(t));
  for (const w of words) for (let i = 0; i < t.length; i++) {
    if (i && /[\p{L}\p{N}]/u.test(t[i - 1]) && w.length < 4) continue;
    if (!norm(t[i])) continue;
    let j = i + 1; while (j <= t.length && norm(t.slice(i, j)).length < w.length && j - i <= w.length) j++;
    if (norm(t.slice(i, j)) === w) { hit.fill(1, i, j); i = j - 1; }
  }
  let h = '', on = 0; for (let i = 0; i < t.length; i++) { if (hit[i] !== on) { h += on ? '</mark>' : '<mark>'; on = hit[i]; } h += esc(t[i]) + (t[i] === '/' ? '<wbr>' : ''); } return h + (on ? '</mark>' : '');
}
/** Rundes Symbol wie auf der Karte */
export const hitIcon = (r, cls = '') => `<span class="hit-ico ${cls}" style="--c:${esc(hitColor(r))}">${ic(r.glyph || 'map-pin')}</span>`;
/** Zweite Zeile: Art hervorgehoben, dann Näheres */
export const hitLine = (r) => `<small>${r.kind ? `<b class="hit-k" style="--c:${esc(hitColor(r))}">${esc(r.kind)}</b>` : ''}${r.sub ? `${r.kind ? ' · ' : ''}${breaks(esc(r.sub))}` : ''}</small>`;
