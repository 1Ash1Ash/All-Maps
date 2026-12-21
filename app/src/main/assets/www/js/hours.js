// Öffnungszeiten aus OSM (opening_hours) auswerten: jetzt offen? Wochenübersicht.

import opening_hours from '../lib/opening_hours.js';

const cache = new Map();
// Region für Feiertage (PH): Land + Bundesland, wird aus der Kartenmitte ermittelt (sources.fetchRegion)
let region = { country_code: 'de', state: '' };
export function setRegion(r) {
  if (!r || typeof r.country_code !== 'string') return false;
  const next = { country_code: r.country_code, state: '' };
  if (typeof r.iso === 'string' && /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(r.iso)) next['ISO3166-2-lvl4'] = r.iso;
  if (JSON.stringify(next) === JSON.stringify(region)) return false;
  region = next; cache.clear(); statusCache.clear();
  return true;
}
const DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

function parse(value, lat, lon) {
  // OSM erlaubt höchstens 255 Zeichen; längere Werte stammen nicht aus echten Daten
  if (typeof value !== 'string' || value.length > 600) return null;
  if (cache.size > 5000) cache.clear();
  const key = value + '|' + lat.toFixed(1) + '|' + lon.toFixed(1);
  if (cache.has(key)) return cache.get(key);
  let oh = null;
  try {
    oh = new opening_hours(value, { lat, lon, address: region }, { locale: 'de' });
  } catch { oh = null; }
  cache.set(key, oh);
  return oh;
}

// Schnell: toLocaleTimeString erzeugt bei jedem Aufruf einen Formatierer (auf dem Handy sehr teuer)
const p2 = (n) => (n < 10 ? '0' : '') + n;
const fmtTime = (d) => p2(d.getHours()) + ':' + p2(d.getMinutes());
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
// Ergebnis je Öffnungszeit-Text, Ort (grob) und Minute zwischenspeichern: gleiche Zeiten kommen sehr oft vor
const statusCache = new Map();

// Ergebnis: { state: 'open'|'closed'|'unknown', text }
export function status(tags, lat, lon, now = new Date()) {
  const v = tags.opening_hours;
  if (!v) return { state: 'unknown', text: '' };
  if (v.trim() === '24/7') return { state: 'open', text: 'Rund um die Uhr geöffnet' };
  const skey = v + '|' + lat.toFixed(1) + '|' + lon.toFixed(1) + '|' + Math.floor(now.getTime() / 60000);
  const hit = statusCache.get(skey);
  if (hit) return hit;
  if (statusCache.size > 5000) statusCache.clear();
  const res = statusUncached(v, lat, lon, now);
  statusCache.set(skey, res);
  return res;
}
function statusUncached(v, lat, lon, now) {
  const oh = parse(v, lat, lon);
  if (!oh) return { state: 'unknown', text: 'Öffnungszeiten nicht auswertbar' };
  try {
    const unknown = oh.getUnknown(now);
    const open = oh.getState(now);
    // nur 8 Tage vorausschauen: seltene Regeln würden sonst bis zu 5 Jahre durchgerechnet (Hänger)
    const next = oh.getNextChange(now, new Date(now.getTime() + 8 * 86400000));
    let when = '';
    if (next) {
      when = sameDay(next, now) ? fmtTime(next)
        : `${DAYS[next.getDay()]} ${fmtTime(next)}`;
    }
    if (unknown) return { state: 'unknown', text: 'Unklar' + (oh.getComment(now) ? ': ' + oh.getComment(now) : '') };
    if (open) return { state: 'open', text: 'Geöffnet' + (when ? ' · schließt ' + when : '') };
    return { state: 'closed', text: 'Geschlossen' + (when ? ' · öffnet ' + when : '') };
  } catch {
    return { state: 'unknown', text: '' };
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
    } catch { return null; }
    out.push({
      label: i === 0 ? 'Heute' : i === 1 ? 'Morgen' : from.toLocaleDateString('de-DE', { weekday: 'long' }),
      date: from.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }),
      ranges: ranges.length ? ranges.join(', ') : 'geschlossen',
      today: i === 0,
    });
  }
  return out;
}
