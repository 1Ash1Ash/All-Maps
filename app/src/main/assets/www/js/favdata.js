// Favoriten: was davon gespeichert wird (ohne Karte und Oberfläche, die Einstellungen prüfen damit beim Start)
export const FAV_MAX = 300, NOTE_MAX = 1000;
const OSM_ID = /^(node|way|relation)\/\d{1,15}$/;
// Angaben, die in keinem Fenster stehen: nicht mitspeichern
const SKIP = /^(source|fixme|note|check_date:|survey:(?!date$)|was:|old_|building|roof|ref:|tiger|created_by|wikipedia:|name:(?!de$)|description:(?!de$)|brand:wiki|operator:wiki|addr:country)/i;
const FIRST = /^(name|brand|shop|amenity|tourism|healthcare|office|craft|leisure|opening_hours|phone|website|contact:|addr:)/;

/** Angaben eines Ortes, die aufs Gerät kommen: nur Text, begrenzt, Wichtiges zuerst */
export function keepTags(t) {
  const l = Object.entries(t && typeof t === 'object' ? t : {}).filter(([k, v]) => typeof v === 'string' && v && k.length <= 60 && k !== '__proto__' && !SKIP.test(k));
  return Object.fromEntries([...l.filter((x) => FIRST.test(x[0])), ...l.filter((x) => !FIRST.test(x[0]))].slice(0, 80).map(([k, v]) => [k, v.slice(0, 300)]));
}
/** Notiz säubern: Zeilenumbrüche bleiben, andere Steuerzeichen nicht */
export const cleanNote = (s) => (typeof s === 'string' ? s : '').replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/[^\P{Cc}\n]/gu, ' ').replace(/\n{4,}/g, '\n\n\n').trim().slice(0, NOTE_MAX);

/** Gespeicherte Favoriten prüfen (Start, Sicherung). marks: Orte, die vor 1.73 „markiert“ waren, werden Favoriten */
export function cleanFavs(list, marks) {
  const out = [], ids = new Set();
  const one = (x) => {
    if (!x || typeof x !== 'object' || out.length >= FAV_MAX) return;
    const id = typeof x.id === 'string' ? x.id.slice(0, 120) : ''; if (!id || ids.has(id)) return;
    if (!Number.isFinite(x.lat) || !Number.isFinite(x.lon) || Math.abs(x.lat) > 85 || Math.abs(x.lon) > 180) return;
    const osm = [...new Set([id, ...(Array.isArray(x.osm) ? x.osm : [])])].filter((o) => typeof o === 'string' && OSM_ID.test(o)).slice(0, 8), note = cleanNote(x.note), tags = keepTags(x.tags), name = String(x.name || tags.name || 'Ort').slice(0, 80);
    if (!Object.keys(tags).length && x.name) tags.name = name;
    ids.add(id); out.push({ id, layer: typeof x.layer === 'string' && /^[a-z]{1,30}$/.test(x.layer) ? x.layer : 'services', name, lat: x.lat, lon: x.lon, t: Number.isFinite(x.t) && x.t > 0 ? x.t : 0, osm, tags, ...(note ? { note } : {}) });
  };
  for (const x of Array.isArray(list) ? list : []) one(x);
  for (const m of Array.isArray(marks) ? marks : []) if (m?.type === 'place') one({ ...m, id: String(m.id ?? '') });
  return out;
}
