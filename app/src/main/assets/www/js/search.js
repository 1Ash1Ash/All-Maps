// Suche: tippfehlertolerant, nahe Ergebnisse zuerst, über Adressen, Haltestellen,
// Orte (POIs), Kategorien („Apotheke“, „Packstation“), Züge/Busse und alles, was gerade geladen ist.

import { KIND } from './layers.js';
import { BASES } from './bases.js';

// --- Unscharfer Vergleich -------------------------------------------------
export function norm(s) {
  return String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
function lev(a, b) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 3) return 99;
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j), cur = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}
/** 0…1: wie gut passt die Anfrage zum Text (jedes Wort der Anfrage muss irgendwo passen). */
export function fuzzyScore(query, text) {
  const q = norm(query), t = norm(text);
  if (!q || !t) return 0;
  if (t === q) return 1;
  const tc = t.replace(/ /g, ''), qc = q.replace(/ /g, '');
  if (tc.startsWith(qc)) return 0.97;
  if (tc.includes(qc)) return 0.92;
  const words = t.split(' ');
  let sum = 0;
  for (const w of q.split(' ')) {
    let best = 0;
    for (const x of words) {
      if (x === w) { best = 1; break; }
      if (x.startsWith(w) && w.length >= 2) best = Math.max(best, 0.95);
      else if (w.length >= 4) {
        const d = lev(w, x.slice(0, Math.max(w.length, Math.min(x.length, w.length + 1))));
        const allowed = w.length >= 8 ? 2 : 1;
        if (d <= allowed) best = Math.max(best, 0.9 - d * 0.08);
      }
    }
    if (!best) return 0;
    sum += best;
  }
  return sum / q.split(' ').length;
}

// --- Kategorien ------------------------------------------------------------
const EXTRA = [
  ['Packstation', 'nwr["amenity"="parcel_locker"]'], ['Paketstation', 'nwr["amenity"="parcel_locker"]'], ['Paketshop', 'nwr["vending"="parcel_pickup"]'],
  ['Postfiliale', 'nwr["amenity"="post_office"]'], ['Bushaltestelle', 'nwr["highway"="bus_stop"]'], ['Haltestelle', 'nwr["public_transport"="platform"]'],
  ['Bahnhof', 'nwr["railway"~"^(station|halt)$"]'], ['U-Bahn', 'nwr["station"="subway"]'], ['S-Bahn', 'nwr["railway"="station"]["network"~"S-Bahn"]'],
  ['Geldautomat', 'nwr["amenity"="atm"]'], ['Toilette', 'nwr["amenity"="toilets"]'], ['WC', 'nwr["amenity"="toilets"]'],
  ['Ladesäule', 'nwr["amenity"="charging_station"]'], ['E-Tankstelle', 'nwr["amenity"="charging_station"]'], ['Blitzer', 'nwr["highway"="speed_camera"]'],
  ['Kamera', 'nwr["man_made"="surveillance"]'], ['Überwachungskamera', 'nwr["man_made"="surveillance"]'], ['Webcam', 'nwr["contact:webcam"]'],
  ['Defibrillator', 'nwr["emergency"="defibrillator"]'], ['Spielplatz', 'nwr["leisure"="playground"]'], ['Park', 'nwr["leisure"="park"]'],
  ['Trinkwasser', 'nwr["amenity"="drinking_water"]'], ['Fahrradverleih', 'nwr["amenity"="bicycle_rental"]'], ['Carsharing', 'nwr["amenity"="car_sharing"]'],
  ['Taxi', 'nwr["amenity"="taxi"]'], ['Polizei', 'nwr["amenity"="police"]'], ['Feuerwehr', 'nwr["amenity"="fire_station"]'], ['Rettungswache', 'nwr["emergency"="ambulance_station"]'],
  ['Kirche', 'nwr["amenity"="place_of_worship"]'], ['Schule', 'nwr["amenity"="school"]'], ['Kita', 'nwr["amenity"="kindergarten"]'], ['Friedhof', 'nwr["landuse"="cemetery"]'],
];
const CATS = (() => {
  const out = [];
  for (const [key, vals] of Object.entries(KIND)) for (const [v, label] of Object.entries(vals)) out.push([label, `nwr["${key}"="${v}"]`]);
  for (const x of EXTRA) out.push(x);
  return out;
})();
/** Passt die Anfrage zu einer Art von Ort? → [Bezeichnung, Overpass-Filter, nur ähnlich geschrieben?]. Kurze Wörter müssen genau stimmen: „Paris“ ist kein vertippter „Park“ */
export function matchCategory(q) {
  let w = norm(q);
  if (!w || w.includes(' ') && w.split(' ').length > 2) return null;
  const cands = [w, w.replace(/(en|n|s|e)$/, '')];
  let best = null;
  for (const [label, filter] of CATS) {
    const l = norm(label);
    for (const c of cands) {
      const d = c === l ? 0 : (c.length >= 4 ? lev(c, l) : 99);
      const sc = d === 0 ? 1 : d <= (l.length >= 8 ? 2 : l.length >= 6 ? 1 : 0) ? 0.9 - d * 0.1 : 0;
      if (sc && (!best || sc > best[2])) best = [label, filter, sc];
    }
  }
  return best && [best[0], best[1], best[2] < 1];
}

/** Vorschläge beim Tippen: Arten von Orten, deren Name mit der Eingabe beginnt (oder fast gleich ist). */
export function suggestCategories(q, max = 3) {
  const w = norm(q);
  if (w.length < 3 || w.split(' ').length > 2) return [];
  const out = [], seenF = new Set();
  for (const [label, filter] of CATS) {
    const l = norm(label);
    const sc = l === w ? 1 : l.startsWith(w) ? 0.95 : (w.length >= 5 && lev(w, l.slice(0, w.length)) <= 1) ? 0.85 : 0;
    if (sc && !seenF.has(filter)) { seenF.add(filter); out.push([label, filter, sc]); }
  }
  return out.sort((a, b) => b[2] - a[2] || a[0].length - b[0].length).slice(0, max);
}

// --- Linien/Züge ------------------------------------------------------------
const LINE_RE = /^(ice|ic|ec|ece|en|nj|rj|rjx|flx|flixbus|re|rb|rs|ire|mex|s|u|bus|tram|str|m|x|n|metrobus|xpress|ruf)\s*-?\s*\d{1,5}[a-z]?$/i;
export const isLineQuery = (q) => LINE_RE.test(String(q).trim()) || /^\d{1,4}[a-z]?$/i.test(String(q).trim());
export const isLongDistance = (q) => /^(ice|ic|ec|ece|en|nj|rj|rjx|flx|flixbus)(?=[\s\d-]|$)/i.test(String(q).trim());
export function lineMatches(q, name) {
  const a = norm(q).replace(/^(bus|tram|str|linie) /, '').replace(/ /g, ''), b = norm(name).replace(/ /g, '');
  if (!a || !b) return false;
  return b === a;
}

/** Eigene Punkte, deren Name zur Anfrage passt (beste zuerst). „Punkt“, „eigene Punkte“ o. Ä. findet alle. */
const PIN_WORDS = /^(?:(?:meine?|eigene?r?|gemerkte?r?|gespeicherte?r?) )?(?:punkte?|orte|markierungen|pins?)$/;
export function pinMatches(query, pins) {
  const all = PIN_WORDS.test(norm(query)), raw = String(query || '').trim().toLowerCase(), out = [];
  for (const p of Array.isArray(pins) ? pins : []) {
    const score = Math.max(fuzzyScore(query, p.name || 'Punkt'), all ? 0.9 : 0, raw && String(p.name || '').toLowerCase().includes(raw) ? 0.92 : 0);   // auch Namen aus anderen Schriften/Emojis
    if (score >= 0.8 || BASES[p.id]?.re.test(norm(query))) out.push({ p, score: BASES[p.id] ? 1 : score });
  }
  return out.sort((a, b) => b.score - a.score);
}
