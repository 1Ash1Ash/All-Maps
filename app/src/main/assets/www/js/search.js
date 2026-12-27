// Suche: tippfehlertolerant, nahe Ergebnisse zuerst, über Adressen, Haltestellen,
// Orte (POIs), Kategorien („Apotheke“, „Packstation“), Züge/Busse und alles, was gerade geladen ist.

import { KIND } from './layers.js';
import { BASES } from './bases.js';

// --- Unscharfer Vergleich -------------------------------------------------
export function norm(s) {
  return String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
// Beim Tippen wird jeder Buchstabe mit Tausenden Orten verglichen. Deshalb: vereinfachte Texte merken (bis die Suche schließt),
// Tippfehler nur zählen, wo sie überhaupt noch im Rahmen liegen können
const prepared = new Map();
const bit = (c) => 1 << (c > 96 ? c - 97 : 26 + c % 6);
/** Vereinfachter Text: t = ganz, c = ohne Leerzeichen, w = Wörter, m = vorkommende Zeichen je Wort */
export function prep(s) {
  s = String(s || ''); let p = prepared.get(s); if (p) return p;
  const t = norm(s), w = t.split(' '), m = w.map((x) => { let b = 0; for (let i = 0; i < x.length; i++) b |= bit(x.charCodeAt(i)); return b; });
  if (prepared.size > 12000) prepared.clear();
  prepared.set(s, p = { t, c: t.replace(/ /g, ''), w, m }); return p;
}
export const forgetSearch = () => prepared.clear();
let row = new Uint16Array(64);
/** Tippfehler zwischen a und b, wenn es höchstens max sind, sonst 99 */
function lev(a, b, max) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (Math.abs(m - n) > max) return 99;
  if (row.length <= n) row = new Uint16Array(n + 32);
  for (let j = 0; j <= n; j++) row[j] = j;
  for (let i = 1; i <= m; i++) {
    const c = a.charCodeAt(i - 1); let diag = row[0], low = row[0] = i;
    for (let j = 1; j <= n; j++) {
      const up = row[j], v = c === b.charCodeAt(j - 1) ? diag : 1 + Math.min(diag, up, row[j - 1]);
      diag = up; row[j] = v; if (v < low) low = v;
    }
    if (low > max) return 99;
  }
  return row[n] <= max ? row[n] : 99;
}
/** Kommt Wort i der Anfrage im Text vor? 1 = genau, 0.95 = Wortanfang, darunter Tippfehler, 0 = nein (mitten im Wort zählt nicht). one: auch ein einzelner Buchstabe als Wortanfang */
export function wordIn(q, i, t, one = false) {
  const w = q.w[i], n = w.length, allowed = n >= 8 ? 2 : 1; let best = 0;
  for (let k = 0; k < t.w.length; k++) {
    const x = t.w[k];
    if (x === w) return 1;
    if ((n >= 2 || one) && x.startsWith(w)) best = 0.95;
    else if (n >= 4 && best < 0.9) {
      let miss = q.m[i] & ~t.m[k]; miss &= miss - 1; if (allowed > 1) miss &= miss - 1;
      if (miss) continue;   // mehr fremde Buchstaben als erlaubte Tippfehler
      const d = lev(w, x.length > n + 1 ? x.slice(0, n + 1) : x, allowed);
      if (d <= allowed) best = Math.max(best, 0.9 - d * 0.08);
    }
  }
  return best;
}
/** 0…1: wie gut passt die Anfrage zum Text (jedes Wort der Anfrage muss irgendwo passen). */
export const fuzzyScore = (query, text) => fuzzyPrep(prep(query), prep(text));
/** dasselbe mit schon vereinfachten Texten */
export function fuzzyPrep(q, t) {
  if (!q.t || !t.t) return 0;
  if (t.t === q.t) return 1;
  if (t.c.startsWith(q.c)) return 0.97;
  if (t.c.includes(q.c)) return 0.92;
  let sum = 0;
  for (let i = 0; i < q.w.length; i++) { const best = wordIn(q, i, t); if (!best) return 0; sum += best; }
  return sum / q.w.length;
}
/** Kann irgendein Wort der Anfrage in einem Text mit diesen Zeichen vorkommen? Sortiert fast alle Orte aus, ohne Texte zu vergleichen */
export function mayMatch(q, chars) {
  for (let i = 0; i < q.w.length; i++) {
    const n = q.w[i].length; let miss = q.m[i] & ~chars;
    if (n >= 4) miss &= miss - 1; if (n >= 8) miss &= miss - 1;   // so viele Tippfehler sind erlaubt
    if (!miss) return true;
  }
  return false;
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
    const l = prep(label).t, max = l.length >= 8 ? 2 : l.length >= 6 ? 1 : 0;
    for (const c of cands) {
      const d = c === l ? 0 : (c.length >= 4 ? lev(c, l, max) : 99);
      const sc = d === 0 ? 1 : d <= max ? 0.9 - d * 0.1 : 0;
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
    const l = prep(label).t;
    const sc = l === w ? 1 : l.startsWith(w) ? 0.95 : (w.length >= 5 && lev(w, l.slice(0, w.length), 1) <= 1) ? 0.85 : 0;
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
