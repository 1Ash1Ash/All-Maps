// Abfahrten der Fähren auf einer Strecke (Auto, Fahrrad, zu Fuß): aus den offenen Fahrplänen bei Transitous. Die Wartezeit am
// Anleger und die Überfahrt laut Fahrplan zählen zur Ankunftszeit. Ohne Fahrplan zählt der Takt aus OpenStreetMap, sonst sagt
// die App, dass die Zeiten unbekannt sind. Je Fähre eine Anfrage, danach gilt sie zehn Minuten.
import { fetchPlan } from './sources.js';
import { LOCAL_OP, priceShort } from './ferry.js';
import { ic } from './icons.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RAD = Math.PI / 180, MIN = 60000, KEEP = 10 * MIN, FAR = 1500;
const dist = (a, b) => 6371000 * Math.hypot((b[1] - a[1]) * RAD * Math.cos((a[0] + b[0]) * RAD / 2), (b[0] - a[0]) * RAD);
/** So viele Minuten vor der Abfahrt muss man am Anleger sein. Wer schon davorsteht, fährt mit der nächsten */
const BOARD = { car: 5, bike: 2, foot: 2 };
export const leadOf = (f, m, mode) => (f.at - m < 300 ? 0 : BOARD[mode] || 2);
export const LONG = 3 * 60 * MIN;   // länger warten heißt: Sie fährt jetzt nicht
const FAST = /schnell(f|sch|boot)|express|katamaran|catamaran|wassertaxi|inseltaxi|personen(f|sch)|\bcat\b|\bjet\b/i;   // nehmen keine Autos mit

/** Fahrten von a nach b aus einer Verbindungsantwort: [{ dep, arr, key (Abfahrt laut Plan), late (min), line, agency, off }] */
export function readTimes(itins, a, b, mode) {
  const out = new Map();
  for (const it of itins || []) {
    const T = it.legs.filter((l) => l.transit); if (T.length !== 1 || T[0].mode !== 'FERRY') continue;
    const l = T[0], P = (s) => [s.lat, s.lon]; if (!(dist(P(l.from), a) < FAR) || !(dist(P(l.to), b) < FAR) || !(l.end > l.start)) continue;
    if (mode === 'car' && (LOCAL_OP.test(l.agency || '') || FAST.test(`${l.name} ${l.agency}`))) continue;
    const key = l.sStart || l.start, x = { dep: l.start, arr: l.end, key, late: l.realTime ? Math.round((l.start - key) / MIN) : 0, agency: l.agency, off: l.cancelled ? 1 : 0 };
    if (!out.has(key) || (out.get(key).off && !x.off)) out.set(key, x);
  }
  return [...out.values()].sort((x, y) => x.dep - y.dep);
}
const store = new Map();   // Anleger + Reiseart → { t, from, list }
/**
 * Abfahrten für die Ankunft am Anleger um at laden. f: Fähre der Strecke, a/b: Anleger. Ergebnis steht danach in
 * f.times = { t, list } (leere Liste = kein Fahrplan). true = es hat sich etwas geändert
 */
export async function loadTimes(f, a, b, at, mode) {
  const k = [a, b].map((p) => p.map((x) => x.toFixed(3))).join('|') + mode, from = at - 12 * MIN;
  let x = store.get(k);
  if (!x || Date.now() - x.t > KEEP || from < x.from - 5 * MIN || (x.list.length && x.list[x.list.length - 1].dep < at + BOARD[mode] * MIN)) {
    const d = await fetchPlan({ from: { lat: a[0], lon: a[1] }, to: { lat: b[0], lon: b[1] }, time: Math.max(Date.now() - 5 * MIN, from), n: 8, modes: 'FERRY' });
    x = { t: Date.now(), from, list: readTimes(d.itins, a, b, mode) }; if (store.size > 60) store.clear(); store.set(k, x);
  }
  const same = f.times?.t === x.t; f.times = x; return !same;
}
/** Nicht erreichbar: in zwei Minuten wieder versuchen, bisherige Abfahrten behalten */
export function noTimes(f) { f.times = { t: Date.now() - KEEP + 2 * MIN, from: 0, list: f.times?.list || [], err: 1 }; }
export const oldTimes = (f) => !f.times || Date.now() - f.times.t > KEEP;

/** Fahrten, die man noch erreicht, wenn man um t am Anleger ist */
export const reach = (f, t, lead) => (f.times?.list || []).filter((x) => !x.off && x.dep >= t + lead * MIN);
/** Was die Fähre an Zeit kostet, wenn man um t am Anleger ist: { wait (s), cross (s), x: Fahrt | null, est: Wartezeit nur geschätzt } */
export function boarding(f, t, lead) {
  const L = reach(f, t, lead), x = L.find((y) => y.key === f.pick) || L[0];
  if (x) return { x, wait: (x.dep - t) / 1000, cross: (x.arr - x.dep) / 1000, est: false };
  const every = f.i?.every || 0;
  return { x: null, wait: every * 30, cross: f.dur, est: every > 0 };   // Takt bekannt: im Mittel die halbe Zeit
}
/**
 * Zusätzliche Sekunden durch Fähren zwischen Meter m und x: Warten und Unterschied zur Fahrzeit der Strecke.
 * base(a, b): Fahrzeit ohne Fähren-Wartezeit in s
 */
export function ferryExtra(r, m, x, mode, base, now = Date.now()) {
  let s = 0;
  for (const f of r.ferries || []) {
    if (f.at + Math.min(60, (f.to - f.at) / 10) < m) continue; if (f.at >= x) break;
    const w = boarding(f, now + (base(m, Math.max(m, f.at)) + s) * 1000, leadOf(f, m, mode)); s += w.wait + (x >= f.to ? w.cross - f.dur : 0);
  }
  return s;
}

const T_FMT = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const day = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** Uhrzeit, an einem anderen Tag mit „morgen“ oder Wochentag */
export const depTxt = (t, now = Date.now()) => { const n = Math.round((day(t) - day(now)) / 86400000), h = T_FMT.format(new Date(t)); return n <= 0 ? h : n === 1 ? `morgen ${h}` : `${new Date(t).toLocaleDateString('de-DE', { weekday: 'long' })} ${h}`; };
/** Dasselbe für englische Ansagen: „at 08:05“, „tomorrow at 08:05“, „on Monday at 08:05“ */
export const depEn = (t, now = Date.now()) => { const n = Math.round((day(t) - day(now)) / 86400000), h = `at ${T_FMT.format(new Date(t))}`; return n <= 0 ? h : n === 1 ? `tomorrow ${h}` : `on ${new Date(t).toLocaleDateString('en-US', { weekday: 'long' })} ${h}`; };
const minTxt = (s) => { const m = Math.max(0, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
/** Fährt sie zu lange nicht? Text oder ''. Mit Fahrplan zählt der, nicht die Öffnungszeit aus OpenStreetMap */
export function gap(f, t, lead) {
  const L = f.times?.list; if (!L?.length) return null;   // kein Fahrplan
  const x = reach(f, t, lead)[0]; return !x ? '' : x.dep - t > LONG ? `Nächste Fähre erst ${depTxt(x.dep)}` : '';
}
/** Abfahrten einer Fähre: gewählte Fahrt, Wartezeit und die nächsten Fahrten zum Umwählen. k: Nummer der Fähre auf der Strecke, t: Ankunft am Anleger, busy: wird geladen */
export function timesHtml(f, k, t, lead, mode, busy) {
  if (f.times === undefined) return busy ? '<small><span class="spinner"></span>Abfahrten werden gesucht …</small>' : '';
  const L = reach(f, t, lead), w = boarding(f, t, lead), x = w.x;
  if (!x) { const no = f.times.err ? 'Abfahrten gerade nicht abrufbar' : f.times.list.length ? 'Keine weitere Abfahrt gefunden' : w.est ? 'Kein Fahrplan gefunden' : 'Abfahrtszeiten nicht bekannt'; return `<small>${no}. ${w.est ? `Etwa ${minTxt(w.wait)} Wartezeit sind eingerechnet` : 'Wartezeit ist nicht eingerechnet'}.</small>`; }
  const miss = (f.times.list.filter((y) => y.off && y.dep > t && y.dep < x.dep + 60 * MIN)).map((y) => T_FMT.format(new Date(y.dep)));
  return `<small class="fdep">${ic('clock', 'ic sm')}<span><b>Abfahrt ${esc(depTxt(x.dep))}</b>${x.late > 0 ? ` <span class="late">+${x.late} min</span>` : ''} · an ${esc(depTxt(x.arr, x.dep))} · ${minTxt(w.wait)} warten</span></small>`
    + (miss.length ? `<small class="late">Fällt aus: ${esc(miss.join(', '))}</small>` : '')
    + (L.length > 1 ? `<span class="fdeps" role="group" aria-label="Andere Abfahrt wählen">${L.slice(0, 5).map((y) => `<button class="chipbtn sm${y === x ? ' on' : ''}" data-car-dep="${k}:${y.key}" aria-pressed="${y === x}">${esc(depTxt(y.dep))}</button>`).join('')}</span>` : '')
    + `<small class="muted">Fahrplan: ${x.agency ? `${esc(x.agency)}, ` : ''}über Transitous${mode === 'car' ? '. Ob Autos mitdürfen und Platz ist, sagt der Betreiber' : ''}</small>`;
}
/** Kurz für die Strecken-Karte: „ab 14:30 · 12,50 €“ */
export const depShort = (f, t, lead, price) => { const x = boarding(f, t, lead).x; return [x ? `ab ${depTxt(x.dep)}` : '', price ? priceShort(price) : ''].filter(Boolean).join(' · '); };
/** Zielführung: „Abfahrt 14:30 · 12 min warten“ */
export const depNav = (f, t, lead) => { const w = boarding(f, t, lead); return w.x ? `Abfahrt ${depTxt(w.x.dep)}${w.x.late > 0 ? ` (+${w.x.late})` : ''} · ${minTxt(w.wait)} warten` : ''; };
