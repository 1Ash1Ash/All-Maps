// Orte (OpenStreetMap) auf dem Gerät zwischenspeichern (IndexedDB).
// Kommt man wieder an eine Stelle, erscheinen die gespeicherten Orte sofort;
// die App holt danach im Hintergrund die aktuelle Fassung und ersetzt sie.

import { classifyAll } from './layers.js';
import { pacer } from './pace.js';
import { dedupePaced } from './sources.js';
import { installedVersion } from './update.js';
import { oops } from './errlog.js';

const DB = 'allmaps-cache', META = 'meta', ITEMS = 'items', GEN = 'gen';
const MAX_ENTRIES = 80;            // gespeicherte Ausschnitte
const MAX_AGE = 30 * 86400000;     // älter als 30 Tage: nicht mehr verwenden
// Die Regeln zum Einordnen und Zusammenführen ändern sich nur mit der App-Version: Speicherstände derselben Version
// sind fertig ausgewertet, ältere werden beim Lesen nach den heutigen Regeln neu ausgewertet.
const RULES = installedVersion() || 'dev';

let dbp = null, since = 0, isOpen = false;
function open() {
  if (dbp && !isOpen && Date.now() - since > 60000) dbp = null;   // hängt seit über einer Minute: neu versuchen
  if (!dbp) {
    since = Date.now(); isOpen = false;
    dbp = new Promise((res, rej) => {
      if (!globalThis.indexedDB) { rej(new Error('Kein Gerätespeicher')); return; }
      const r = indexedDB.open(DB, 2);
      r.onupgradeneeded = () => {
        const names = r.result.objectStoreNames;
        if (!names.contains(META)) r.result.createObjectStore(META, { keyPath: 'id' });
        if (!names.contains(ITEMS)) r.result.createObjectStore(ITEMS, { keyPath: 'id' });
        if (!names.contains(GEN)) r.result.createObjectStore(GEN, { keyPath: 'id' }); // letzter Abruf je Datenebene
      };
      r.onsuccess = () => { isOpen = true; res(r.result); };
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('Gerätespeicher blockiert'));
    }).catch((e) => { oops(e); dbp = null; throw e; });
  }
  return dbp;
}
const db = () => soon(open);
// In manchen WebViews antwortet der Gerätespeicher nach einem Abbruch gar nicht mehr. Dann geht es ohne ihn weiter, statt endlos zu warten
// (sonst kämen weder Orte noch eine Abfrage). Meldet er sich doch noch, wird er wieder benutzt; sonst nach zwei Minuten der nächste Versuch.
let stuckTill = 0;
const backs = new Set();
/** fn läuft, wenn der Speicher sich nach einer solchen Pause wieder meldet */
export const onStorageBack = (fn) => { backs.add(fn); };
async function soon(start, ms = 2000) {
  if (Date.now() < stuckTill) throw new Error('Gerätespeicher antwortet nicht');
  const p = start(); let t = 0;
  const late = new Promise((_, rej) => {
    // Zweite kurze Frist: War nur die App selbst so lange beschäftigt, liegt die Antwort jetzt schon bereit
    t = setTimeout(() => { t = setTimeout(() => {
      const till = stuckTill = Date.now() + 120000;
      p.then(() => { if (stuckTill === till) stuckTill = 0; for (const fn of backs) fn(); }, () => {});
      rej(new Error('Gerätespeicher antwortet nicht'));
    }, 250); }, ms);
  });
  try { return await Promise.race([p, late]); } finally { clearTimeout(t); }
}
const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

let meta = null; // [{ id, t, b:{s,w,n,e}, ids:[…], full, v }]
async function getMeta() {
  if (meta) return meta;
  const d = await db();
  const all = await soon(() => req(d.transaction(META).objectStore(META).getAll()));
  meta = (Array.isArray(all) ? all : []).filter((m) => m && m.b && Array.isArray(m.ids) && Number.isFinite(m.t));
  return meta;
}

const contains = (o, i) => o.s <= i.s && o.w <= i.w && o.n >= i.n && o.e >= i.e;

/**
 * Neuester gespeicherter Ausschnitt, der die Ansicht ganz abdeckt und alle Ebenen enthält.
 * before: erst danach lesen und auswerten (kostet bei Tausenden Orten Rechenzeit) – ob es etwas gibt, steht schon vorher fest.
 */
export async function findPlaces(view, ids, before = null) {
  const m = (await getMeta())
    .filter((x) => x.full && Date.now() - x.t < MAX_AGE && contains(x.b, view) && ids.every((id) => x.ids.includes(id)))
    .sort((a, b) => b.t - a.t)[0];
  if (!m) return null;
  await before;
  const d = await db();
  const rec = await soon(() => req(d.transaction(ITEMS).objectStore(ITEMS).get(m.id)), 4000);
  if (!rec || !Array.isArray(rec.items)) return null;
  const items = [], want = new Set(ids);
  let ready = m.v === RULES, n = 0;
  const pace = pacer();
  for (const part of rec.items) for (const it of typeof part === 'string' ? JSON.parse(part) : [part]) {   // bis 1.67 einzelne Orte statt Blöcke
    if (!(++n & 31) && pace.due()) await pace.rest();
    if (!it || !it.tags || !Number.isFinite(it.lat) || !Number.isFinite(it.lon)) continue;
    const tags = Object.assign(Object.create(null), it.tags);
    let layer = it.layer;
    if (m.v !== RULES || !want.has(layer)) { // alter Stand, oder der Ausschnitt hat mehr Ebenen, als jetzt an sind
      layer = classifyAll(tags).find((l) => want.has(l));
      if (!layer) continue;
      ready = false;
    }
    items.push({ id: it.id, osmIds: it.osmIds, layer, lat: it.lat, lon: it.lon, tags, modes: it.modes instanceof Set ? it.modes : new Set(it.modes || []) });
  }
  return { items: ready ? items : await dedupePaced(items), t: m.t, b: m.b };
}

/** Ergebnis eines Abrufs speichern; ganz überdeckte ältere Ausschnitte fallen weg. */
export async function savePlaces(b, ids, items, full, t = Date.now()) {
  // In Blöcken als Text: Das Kopieren Tausender einzelner Orte hielte die Karte sonst für einen Moment an, und Lesen geht so auch schneller.
  // Ohne Anzeige-Angaben (Symbolschlüssel, Öffnungsstatus); Ebene: erste passende der gespeicherten Ebenen
  const has = new Set(ids), parts = [], pace = pacer();
  for (let i = 0; i < items.length; i += 150) {
    parts.push(JSON.stringify(items.slice(i, i + 150).map((x) => ({ id: x.id, osmIds: x.osmIds, layer: classifyAll(x.tags).find((l) => has.has(l)) || x.layer, lat: x.lat, lon: x.lon, tags: x.tags, modes: x.modes?.size ? [...x.modes] : undefined }))));
    if (pace.due()) await pace.rest();
  }
  const d = await db();
  const all = await getMeta();
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const m = { id, t, b: { s: b.s, w: b.w, n: b.n, e: b.e }, ids: [...ids], full: !!full, v: RULES };
  const drop = all.filter((x) => (full && contains(m.b, x.b) && x.ids.every((i) => ids.includes(i))) || Date.now() - x.t > MAX_AGE);
  const keep = all.filter((x) => !drop.includes(x)).sort((a, c) => c.t - a.t);
  while (keep.length >= MAX_ENTRIES) drop.push(keep.pop());
  const tx = d.transaction([META, ITEMS], 'readwrite');
  for (const x of drop) { tx.objectStore(META).delete(x.id); tx.objectStore(ITEMS).delete(x.id); }
  tx.objectStore(META).put(m);
  tx.objectStore(ITEMS).put({ id, items: parts });
  await done(tx);
  meta = [...keep, m];
}

/** Letzter Abruf einer Datenebene (z. B. Wikipedia, Webcams), wenn er die Ansicht abdeckt und jung genug ist. */
export async function findGeneric(id, view, maxAge) {
  const d = await db();
  const rec = await soon(() => req(d.transaction(GEN).objectStore(GEN).get(id)), 4000);
  if (!rec || !Array.isArray(rec.items) || !rec.b || Date.now() - rec.t > maxAge || !contains(rec.b, view)) return null;
  return rec;
}
export async function saveGeneric(id, b, items) {
  if (!Array.isArray(items) || items.length > 5000) return;
  const d = await db();
  const tx = d.transaction(GEN, 'readwrite');
  tx.objectStore(GEN).put({ id, t: Date.now(), b: { s: b.s, w: b.w, n: b.n, e: b.e }, items });
  await done(tx);
}

/** Gespeicherten Stand einer Ebene löschen */
export async function dropGeneric(id) { const d = await db(), tx = d.transaction(GEN, 'readwrite'); tx.objectStore(GEN).delete(id); await done(tx); }

export async function placesCacheInfo() {
  try { const m = await getMeta(); return { entries: m.length }; } catch ($e) { oops($e); return { entries: 0 }; }
}

export async function clearPlacesCache() {
  const d = await db();
  const tx = d.transaction([META, ITEMS, GEN], 'readwrite');
  tx.objectStore(META).clear(); tx.objectStore(ITEMS).clear(); tx.objectStore(GEN).clear();
  await soon(() => done(tx), 8000);
  meta = [];
}
