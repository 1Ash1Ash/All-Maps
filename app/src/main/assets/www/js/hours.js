// Öffnungszeiten aus OSM (opening_hours) auswerten: jetzt offen? Wochenübersicht.
// Die Auswertungs-Bibliothek ist groß (1,1 MB). Sie wird erst geladen, wenn sie gebraucht wird – nach der ersten
// Kartenanzeige –, damit der App-Start nicht auf sie wartet.

import { oops } from './errlog.js';
let OpeningHours = null, loading = null, asked = false;   // asked: Region dieser Sitzung ist bekannt
/** Wochenplan und neue Auswertungen gehen erst mit geladener Bibliothek */
export const hoursReady = () => !!OpeningHours;
/** Bibliothek laden (einmal). Schlägt es fehl, versucht der nächste Aufruf es erneut. */
export function loadHours() {
  if (!loading) loading = import('../lib/opening_hours.js').then((m) => { OpeningHours = m.default; }, (e) => { loading = null; throw e; });
  return loading;
}

const parsed = new Map();   // Öffnungszeit-Text + Ort (grob) → ausgewertete Regeln
const results = new Map();  // dito → Status, gilt von `from` bis `until`
// Region für Feiertage (PH): Land + Bundesland, wird aus der Kartenmitte ermittelt (sources.fetchRegion)
let region = { country_code: 'de', state: '' };
const HOLIDAY = /\b[PS]H\b/;
export function setRegion(r) {
  if (!r || typeof r.country_code !== 'string') return false;
  asked = true; const next = { country_code: r.country_code, state: '' };
  if (typeof r.iso === 'string' && /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(r.iso)) next['ISO3166-2-lvl4'] = r.iso;
  if (JSON.stringify(next) === JSON.stringify(region)) return false;
  region = next;
  // Nur Zeiten mit Feiertags-/Ferienregel hängen vom Bundesland ab: diese als abgelaufen markieren
  for (const k of parsed.keys()) if (HOLIDAY.test(k)) parsed.delete(k);
  for (const [k, st] of results) if (HOLIDAY.test(k)) { st.until = 0; results.delete(k); }
  return true;
}
// Auswertungen für den nächsten Start aufheben. FORM erhöhen, wenn sich an der Auswertung etwas ändert
const FORM = 1, zone = () => new Date().getTimezoneOffset();
export function dump(now = Date.now()) {
  const l = []; for (const [k, r] of results) if (r.until > now + 60000 && l.push([k, r.state, r.text, r.from, r.until]) >= 4000) break;
  return { form: FORM, zone: zone(), region, l };
}
export function restore(d, now = Date.now()) {
  if (d?.form !== FORM || d.zone !== zone() || !Array.isArray(d.l) || results.size) return;
  // Feiertage: dasselbe Bundesland wie zuletzt, bis das jetzige bekannt ist
  const early = asked; if (!early) { setRegion({ country_code: d.region?.country_code, iso: d.region?.['ISO3166-2-lvl4'] }); asked = false; }
  const same = JSON.stringify(d.region) === JSON.stringify(region);
  for (const [k, state, text, from, until] of d.l) if (typeof k === 'string' && from <= now && until > now && (same || !HOLIDAY.test(k))) results.set(k, { state, text, from, until });
}
const DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const keyOf = (v, lat, lon) => v + '|' + Math.round(lat * 10) + '|' + Math.round(lon * 10);

function parse(value, lat, lon) {
  // OSM erlaubt höchstens 255 Zeichen; längere Werte stammen nicht aus echten Daten
  if (typeof value !== 'string' || value.length > 600 || !OpeningHours) return null;
  const key = keyOf(value, lat, lon);
  if (parsed.has(key)) return parsed.get(key);
  let oh = null;
  try {
    // Koordinaten als Text: Zahlen übergeht die Bibliothek und rechnet Sonnenauf-/-untergang dann mit festen Uhrzeiten
    oh = new OpeningHours(value, { lat: String(lat), lon: String(lon), address: region }, { locale: 'de' });
  } catch ($e) { oops($e); oh = null; }
  if (parsed.size > 1500) parsed.clear();
  parsed.set(key, oh);
  return oh;
}

// Schnell: toLocaleTimeString erzeugt bei jedem Aufruf einen Formatierer (auf dem Handy sehr teuer)
const p2 = (n) => (n < 10 ? '0' : '') + n;
const fmtTime = (d) => p2(d.getHours()) + ':' + p2(d.getMinutes());
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

const NONE = { state: 'unknown', text: '', from: 0, until: Infinity };
const ALWAYS = { state: 'open', text: 'Rund um die Uhr geöffnet', from: 0, until: Infinity };
/** Gilt der Status zu diesem Zeitpunkt noch? */
export const hoursValid = (st, t) => !!st && t >= st.from && t < st.until;

/** Schon bekannter Status ohne Rechnen: { state, text, from, until } – oder null, wenn erst ausgewertet werden muss. */
export function peek(tags, lat, lon, t = Date.now()) {
  const v = tags.opening_hours;
  if (!v) return NONE;
  if (v === '24/7' || v.trim() === '24/7') return ALWAYS;
  const hit = results.get(keyOf(v, lat, lon));
  return hoursValid(hit, t) ? hit : null;
}
/** Status auswerten: { state: 'open'|'closed'|'unknown', text, from, until }; null, solange die Bibliothek nicht geladen ist. */
export function status(tags, lat, lon, now = new Date()) {
  const known = peek(tags, lat, lon, now.getTime());
  if (known) return known;
  if (!OpeningHours) return null;
  const v = tags.opening_hours, res = evaluate(v, lat, lon, now);
  if (results.size > 6000) results.clear();
  results.set(keyOf(v, lat, lon), res);
  return res;
}
function evaluate(v, lat, lon, now) {
  const from = now.getTime() - 1000;
  const oh = parse(v, lat, lon);
  if (!oh) return { state: 'unknown', text: 'Öffnungszeiten nicht auswertbar', from, until: Infinity };
  try {
    const unknown = oh.getUnknown(now);
    const open = oh.getState(now);
    // nur 8 Tage vorausschauen: seltene Regeln würden sonst bis zu 5 Jahre durchgerechnet (Hänger)
    const next = oh.getNextChange(now, new Date(now.getTime() + 8 * 86400000));
    // Gilt bis zum nächsten Wechsel, höchstens bis Mitternacht (dann ändert sich „öffnet Mo 08:00“ zu „öffnet 08:00“)
    const until = Math.min(next ? Math.max(next.getTime(), now.getTime() + 1000) : Infinity, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime());
    let when = '';
    if (next) {
      when = sameDay(next, now) ? fmtTime(next)
        : `${DAYS[next.getDay()]} ${fmtTime(next)}`;
    }
    if (unknown) return { state: 'unknown', text: 'Unklar' + (oh.getComment(now) ? ': ' + oh.getComment(now) : ''), from, until };
    if (open) return { state: 'open', text: 'Geöffnet' + (when ? ' · schließt ' + when : ''), from, until };
    return { state: 'closed', text: 'Geschlossen' + (when ? ' · öffnet ' + when : ''), from, until };
  } catch ($e) { oops($e);
    return { state: 'unknown', text: '', from, until: Infinity };
  }
}

// Wochenplan ab heute: [{ label, ranges: '08:00–18:00, …', today }]
export function week(tags, lat, lon) {
  const v = tags.opening_hours;
  if (!v) return null;
  const oh = parse(v, lat, lon);
  if (!oh) return null;
  const out = [];
  const start = new Date(); start.setHours(0, 0, 0, 0);
  for (let i = 0; i < 7; i++) {
    const from = new Date(start); from.setDate(start.getDate() + i);
    const to = new Date(from); to.setDate(from.getDate() + 1);
    let ranges;
    try {
      ranges = oh.getOpenIntervals(from, to).map(([a, b, unknown, comment]) => {
        const endsMidnight = b.getTime() === to.getTime();
        return `${fmtTime(a)}–${endsMidnight ? '24:00' : fmtTime(b)}${unknown ? ' (?)' : ''}${comment ? ' ' + comment : ''}`;
      });
    } catch ($e) { oops($e); return null; }
    out.push({
      label: i === 0 ? 'Heute' : i === 1 ? 'Morgen' : from.toLocaleDateString('de-DE', { weekday: 'long' }),
      date: from.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }),
      ranges: ranges.length ? ranges.join(', ') : 'geschlossen',
      today: i === 0,
    });
  }
  return out;
}
