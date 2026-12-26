// Fähren auf der Strecke: Angaben aus OpenStreetMap (Name, Dauer, Takt, Zeiten, Betreiber), Preise und die Auswahl
// „Fähre einplanen“. Preise: zuerst die geprüfte Liste (ferryprices.js, offizielle Preise mit Datum), sonst was in
// OpenStreetMap steht. Ist nichts bekannt, sagt die App das und nennt den Betreiber – geschätzt wird nie.
import { overpass } from './overpass.js';
import { settings } from './settings.js';
import { loadHours, status } from './hours.js';
import { ic } from './icons.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = (v, n = 120) => (typeof v === 'string' ? v.slice(0, n).trim() : '');
const RAD = Math.PI / 180;
const dist = (a, b) => 6371000 * Math.hypot((b[1] - a[1]) * RAD * Math.cos((a[0] + b[0]) * RAD / 2), (b[0] - a[0]) * RAD);
const f5 = (v) => (+v).toFixed(5);
const FREE_OP = /Wasser-? ?(und|straßen)|Schiff?fahrtsamt|\bWSA\b|\bWSV\b/i;   // Kanalfähren des Bundes kosten nichts
// Fähren, auf denen die Fahrkarte des Verkehrsverbunds gilt
export const LOCAL_OP = /HADAG|\bBVG\b|Berliner Verkehrsbetriebe|\bViP\b|Verkehrsbetrieb Potsdam|\bDVB\b|Dresdner Verkehrsbetriebe|\bSFK\b|Schlepp- und Fährgesellschaft Kiel/i;

/** „00:20“, „0:05“, „00:15:00“, „10“ (Minuten), „PT15M“ → Minuten oder 0 */
export function minutesOf(v) {
  v = str(v, 20); let m;
  if ((m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(v))) return +m[1] * 60 + +m[2] + (m[3] ? +m[3] / 60 : 0);
  if ((m = /^(\d{1,3})(?:\s*min\w*)?$/i.exec(v))) return +m[1];
  if ((m = /^PT(?:(\d+)H)?(?:(\d+)M)?$/i.exec(v))) return (+m[1] || 0) * 60 + (+m[2] || 0);
  return 0;
}
const minTxt = (m) => (m < 1 ? 'unter 1 min' : m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h${Math.round(m % 60) ? ` ${Math.round(m % 60)} min` : ''}`);
export const euro = (v) => `${v.toFixed(2).replace('.', ',')} €`;

/** Preisangabe aus OpenStreetMap lesbar machen: „2.00 EUR/adult;0.50 EUR/bicycle“ → „2,00 € Erwachsene · 0,50 € Fahrrad“ */
const WORD = [[/\badults?\b/gi, 'Erwachsene'], [/\b(child(ren)?|kids?)\b/gi, 'Kinder'], [/\bbicycle trailers?\b/gi, 'Fahrradanhänger'], [/\b(bicycles?|bikes?)\b/gi, 'Fahrrad'], [/\b(motorcycles?|motorbikes?)\b/gi, 'Motorrad'],
  [/\b(motor ?cars?|cars?)\b/gi, 'Auto'], [/\btractors?\b/gi, 'Traktor'], [/\b(persons?|pedestrians?|foot)\b/gi, 'Person'], [/\bseniors?\b/gi, 'Senioren'], [/\bcats?\b/gi, 'Katze'], [/\bdogs?\b/gi, 'Hund'], [/\bp\.? ?P\.?(?=\W|$)/g, 'pro Person'], [/\bKFZ\b/g, 'Kfz']];
export function chargeText(t) {
  const own = Object.entries(t || {}).filter(([k]) => /^charge:(adult|child|bicycle|motorcycle|motorcar|car|foot|pedestrian)$/.test(k)).map(([k, v]) => `${str(v, 30)} ${k.slice(7)}`).join('; ');
  let s = str(t?.charge, 260) || own || (/\d/.test(str(t?.fee)) ? str(t.fee, 260) : ''); if (!/\d/.test(s)) return '';
  s = s.replace(/^charge\s*=\s*/i, '').replace(/\s*\((\d\d)-(\d\d)-(\d\d)\)/g, ' (Stand $3.$2.20$1)').replace(/(\d)\.(\d{1,2})(?=\s*(€|EUR|Eur)|\D*$)/g, '$1,$2').replace(/\s*(€|EUR|Euro?)(?![a-z])/gi, ' €')
    .replace(/€\s*\/\s*(?=[a-zäöü])/gi, '€ ').replace(/\s*[;+]\s*|\s+\/\s+/g, ' · ').replace(/(\d),(\d)(?!\d)/g, '$1,$20');
  for (const [a, b] of WORD) s = s.replace(a, b);
  return s.replace(/\s+/g, ' ').trim();
}

// --------------------------------------------------------------- geprüfte Preise
let list = [], checked = 0, loading = null;
/** Preisliste laden (liegt in der App, wird erst bei der ersten Fähre gebraucht) */
export const loadPrices = () => (loading ||= import('./ferryprices.js').then((m) => { list = m.FERRY_PRICES; checked = m.CHECKED; }).catch(($e) => { oops($e); loading = null; }));
/** Eintrag der Preisliste zu einer Fähre an dieser Stelle (Mitte der Überfahrt); who = Name und Betreiber, soweit bekannt */
export function priceEntry(lat, lon, who = '') {
  let best = null, bd = Infinity;
  for (const x of list) { const d = dist([lat, lon], x.at); if (d <= (x.r || 300) && d < bd && !(x.o && !x.o.test(who.trim()))) { bd = d; best = x; } }
  return best;
}
const KEY = { car: 'car', bike: 'bike', foot: 'foot' };
/**
 * Preis für eine Reiseart: { sum (Zahl oder null), txt, from: 'op' | 'osm' | 'free' | 'local' | 'pay' | '', at (Stand), url }
 * i: Angaben aus readFerry (oder null), lat/lon: Mitte der Überfahrt
 */
export function priceOf(i, lat, lon, mode, agency = '') {
  const e = priceEntry(lat, lon, `${i?.name || ''} ${i?.op || ''} ${agency || ''}`), p = e?.p[KEY[mode]], url = e?.url || i?.url || '';
  if (p) return { sum: p[0], least: !!p[2], txt: p[0] ? `${p[2] ? 'ab ' : ''}${euro(p[0])} – ${p[1]}` : p[1] || 'kostenlos', from: p[0] ? 'op' : 'free', at: e.d, url };
  if (LOCAL_OP.test(agency || i?.op || '') && mode !== 'car') return { sum: null, txt: 'Fahrkarte des Verkehrsverbunds gilt', from: 'local', url };
  if (i?.charge) return { sum: null, txt: i.charge, from: 'osm', url };
  if (i?.free === true || (mode === 'car' && i?.free === 'car')) return { sum: 0, txt: 'kostenlos', from: 'free', url };
  return { sum: null, txt: i?.pay ? 'kostet etwas, der Preis ist nicht hinterlegt' : 'Preis nicht bekannt', from: i?.pay ? 'pay' : '', url };
}
/** Kurz für die Strecken-Karte */
export const priceShort = (p) => (p.from === 'free' ? 'kostenlos' : p.sum ? (p.least ? 'ab ' : '') + euro(p.sum) : '');
/** Stand eines Preises in Worten; Preise aus einem früheren Jahr mit Hinweis, wenn die Liste seither nicht abgeglichen wurde. d: „tt.mm.jjjj“, „mm.jjjj“ oder „jjjj“ */
export function priceDate(d, now = new Date()) {
  const [y, m = 1, t = 1] = String(d).split('.').reverse().map(Number); if (!y) return '';
  if (new Date(y, m - 1, t) > now) return `gilt ab ${d}`;
  return `Stand ${d}${Math.max(y, checked) < now.getFullYear() ? ', kann sich geändert haben' : ''}`;
}

// --------------------------------------------------------------- Angaben aus OpenStreetMap
const YES = /^(yes|designated|permissive|destination|official)$/, NO = /^(no|private|agricultural|forestry|delivery|military)$/;
/** Wer darf mit? */
export function modesOf(t) {
  const car = [t.motorcar, t.motor_vehicle, t.vehicle].find((x) => x), out = [];
  if (NO.test(t.access || '')) return out;
  if (YES.test(car || '')) out.push('car');
  if (!NO.test(t.bicycle || '')) out.push('bike');
  if (!NO.test(t.foot || '')) out.push('foot');
  return out;
}
function readFerry(e, rel = {}) {
  const t = { ...rel, ...e.tags }, g = (Array.isArray(e.geometry) ? e.geometry : []).filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon)).map((p) => [p.lat, p.lon]); if (g.length < 2) return null;
  let len = 0; const cum = [0]; for (let i = 1; i < g.length; i++) cum.push(len += dist(g[i - 1], g[i]));
  let k = cum.findIndex((x) => x >= len / 2); k = Math.max(1, k); const q = (len / 2 - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]);
  const web = [t.website, t['contact:website'], t['operator:website'], t.url].map((x) => str(x, 300).split(';')[0].trim()).find((x) => /^https?:\/\/[^\s"'<>]+$/.test(x)) || '';
  const op = str(t.operator, 100), charge = chargeText(t), feeNo = t.fee === 'no' || FREE_OP.test(op), card = [t['payment:cards'], t['payment:girocard'], t['payment:debit_cards'], t['payment:card'], t['payment:credit_cards']].filter(Boolean);
  return { id: `${e.type}/${e.id}`, name: str(t.name, 90).replace(/\s*(=>|->)\s*/g, ' → ').replace(/^\d{1,4}:?\s+(?=\D)/, ''), op, url: web, a: g[0], b: g[g.length - 1], mid: [g[k - 1][0] + (g[k][0] - g[k - 1][0]) * q, g[k - 1][1] + (g[k][1] - g[k - 1][1]) * q], len,
    dur: minutesOf(t.duration), every: minutesOf(t.interval), oh: str(t.opening_hours, 600), season: t.seasonal && t.seasonal !== 'no' ? 1 : 0, charge, free: charge ? null : feeNo ? true : t.toll === 'no' && !/^(yes|donation)$/.test(t.fee || '') ? 'car' : null,
    pay: charge || /^(yes|donation|fee|negotiable)$/.test(t.fee || '') || t.toll === 'yes' ? 1 : 0, pays: card.some((x) => x === 'yes') ? 'Kartenzahlung möglich' : t['payment:cash'] === 'yes' && card.length ? 'nur Barzahlung' : '', modes: modesOf(t) };
}
export function readFerries(els) {
  const E = Array.isArray(els) ? els : [], rel = new Map();
  for (const r of E) if (r?.type === 'relation' && r.tags) {
    const W = (r.members || []).filter((m) => m?.type === 'way'), { duration, ...t } = r.tags;   // Dauer der ganzen Linie gilt nicht für ein Teilstück
    for (const m of W) if (!rel.has(m.ref)) rel.set(m.ref, W.length === 1 && duration ? { ...t, duration } : t);
  }
  return E.filter((e) => e?.type === 'way' && e.tags?.route === 'ferry').map((e) => readFerry(e, rel.get(e.id))).filter(Boolean);
}
const ask = (where, signal, timeout = 25) => overpass(`[out:json][timeout:${timeout}];(${where})->.w;.w out tags geom 500;rel(bw.w)["route"="ferry"];out body 300;`, { server: settings.get().overpassUrl, patience: 4000, timeoutMs: timeout * 1000 + 3000, signal }).then((j) => readFerries(j?.elements));

/** Gleicher Name? 2 = genau, 1 = einer steckt im anderen, 0 = nein */
const same = (a, b) => { const n = (s) => s.toLowerCase().replace(/[^a-zäöüß]/g, ''), x = n(a || ''), y = n(b || ''); return !x || !y ? 0 : x === y ? 2 : x.includes(y) || y.includes(x) ? 1 : 0; };
/** Dieselbe Fähre? (Angaben zweier Abfragen) */
export const sameFerry = (p, q) => p.id === q.id || (same(p.name, q.name) > 0 && p.op === q.op && dist(p.mid, q.mid) < 1500);
const rich = (x) => (x.url ? 2 : 0) + (x.dur ? 1 : 0) + (x.oh ? 1 : 0) + (x.charge ? 3 : 0) + (x.pay ? 1 : 0) + (x.name ? 1 : 0);
const known = new Map();   // Stelle → Angaben (auch „nichts gefunden“ = null)
/**
 * Angaben zu Überfahrten holen. want: [{ lat, lon (Mitte), name?, a?, b? (Anleger, wenn die Linie nicht genau stimmt) }]
 * Ergebnis je Eintrag: Angaben oder null. Unbekannt wegen Störung: Fehler.
 */
export async function ferryInfo(want, signal) {
  const key = (w) => `${w.lat.toFixed(3)},${w.lon.toFixed(3)},${w.name || ''}`, open = want.filter((w) => !known.has(key(w)));
  await loadPrices();
  if (open.length) {
    const got = await ask(open.slice(0, 6).map((w) => `way["route"="ferry"](around:${w.a ? 300 : 120},${f5(w.lat)},${f5(w.lon)});${w.a ? `way["route"="ferry"](around:400,${f5(w.a[0])},${f5(w.a[1])})(around:400,${f5(w.b[0])},${f5(w.b[1])});` : ''}`).join(''), signal, 20);
    for (const w of open.slice(0, 6)) {
      const near = got.map((x) => ({ x, d: Math.min(dist(x.mid, [w.lat, w.lon]), w.a ? Math.min(dist(x.a, w.a) + dist(x.b, w.b), dist(x.a, w.b) + dist(x.b, w.a)) : Infinity) })).filter((o) => o.d < Math.max(1500, o.x.len));
      const far = (o) => Math.round(o.d / (w.a ? 400 : 150));   // etwa gleich weit weg: der Eintrag mit den meisten Angaben
      near.sort((p, q) => (same(q.x.name, w.name) - same(p.x.name, w.name)) || far(p) - far(q) || rich(q.x) - rich(p.x) || p.d - q.d); if (known.size > 200) known.clear(); known.set(key(w), near[0]?.x || null);
    }
    if (got.some((x) => x.oh)) await loadHours().catch(($e) => { oops($e); });
  }
  return want.map((w) => known.get(key(w)) || null);
}

/** Fähren, die man zwischen from und to einplanen könnte, die mit dem kleinsten Umweg zuerst. pts: Linie der jetzigen Strecke */
export async function nearFerries(from, to, pts, mode, signal) {
  const F = [from.lat, from.lon], T = [to.lat, to.lon], D = dist(F, T), E = Math.max(12000, D * 0.6), R = Math.round(Math.min(15000, Math.sqrt((D + E) ** 2 - D * D) / 2)), step = Math.max(1, Math.ceil(pts.length / 45)), n = 12;
  const line = (l) => l.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join(','), way = pts.filter((_, i) => i % step === 0), air = Array.from({ length: n + 1 }, (_, i) => [F[0] + (T[0] - F[0]) * i / n, F[1] + (T[1] - F[1]) * i / n]);
  await loadPrices();
  const all = await ask(`way["route"="ferry"]["access"!~"^(private|no)$"](around:${R},${line(air)});${way.length > 1 ? `way["route"="ferry"]["access"!~"^(private|no)$"](around:${R},${line(way)});` : ''}`, signal);
  const best = [];
  for (const x of all) {
    if (!x.modes.includes(mode) || dist(x.a, x.b) < 40) continue;   // Rundfahrten bringen niemanden ans andere Ufer
    x.extra = Math.min(dist(F, x.a) + dist(x.b, T), dist(F, x.b) + dist(x.a, T)) + x.len - D;
    if (x.extra > E) continue;
    const o = best.findIndex((y) => (same(x.name, y.name) && x.op === y.op && dist(x.mid, y.mid) < 3000) || dist(x.mid, y.mid) < 60);
    if (o < 0) best.push(x); else if (rich(x) > rich(best[o]) || (rich(x) === rich(best[o]) && x.extra < best[o].extra)) best[o] = x;
  }
  if (best.some((x) => x.oh)) await loadHours().catch(($e) => { oops($e); });
  return best.sort((a, b) => a.extra - b.extra).slice(0, 8);
}

// --------------------------------------------------------------- Anzeige
/** Fährt sie um diese Zeit? { late: Warnung oder '', txt } */
export function runs(i, at) {
  if (!i?.oh) return { late: '', txt: i?.season ? 'nur in der Saison' : '' };
  const s = status({ opening_hours: i.oh }, i.mid[0], i.mid[1], new Date(at)); if (!s || s.state === 'unknown') return { late: '', txt: '' };
  const x = s.text.split(' · ')[1] || '';
  return s.state === 'closed' ? { late: `Fährt dann nicht${x ? ` (wieder ${x.replace(/^öffnet /, 'ab ')})` : ''}`, txt: '' } : { late: '', txt: x ? `fährt bis ${x.replace(/^schließt /, '')}` : 'fährt rund um die Uhr' };
}
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch ($e) { oops($e); return 'Betreiber'; } };
/**
 * Zeile zu einer Fähre. o: { name, i (Angaben), lat, lon, mode, agency?, min (Dauer laut Strecke), at (Ankunft am Anleger), right, wait (Angaben kommen noch),
 * gap (Fahrplan bekannt: Hinweis, falls lange keine fährt, sonst ''; ohne Fahrplan null), times (Abfahrten, ferrytimes.js) }
 */
export function ferryRow(o) {
  const { i } = o, p = priceOf(i || { name: o.name }, o.lat, o.lon, o.mode, o.agency), when = o.gap == null ? runs(i, o.at) : { late: o.gap, txt: '' }, min = o.sail || i?.dur || o.min;
  const facts = [min ? `Überfahrt etwa ${minTxt(min)}` : '', i?.every ? `alle ${minTxt(i.every)}` : '', when.txt, i?.pays || ''].filter(Boolean).join(' · ');
  const src = p.from === 'op' ? ` <i>(${esc(priceDate(p.at))})</i>` : p.from === 'osm' ? ' <i>(laut OpenStreetMap)</i>' : '';
  return `<div class="car-step ferry">${ic('ship', 'ic')}<span><b>${esc(i?.name || o.name || 'Fähre')}</b>${facts ? `<small>${esc(facts)}</small>` : ''}${o.times || ''}${o.wait ? '<small><span class="spinner"></span>Preis wird gesucht …</small>' : `<small class="fprice">${ic('euro', 'ic sm')}<span>${esc(p.txt)}${src}</span></small>`}${when.late ? `<small class="late">${esc(when.late)}</small>` : ''}${!o.wait && p.url ? `<button class="linkbtn" data-ext="${esc(p.url)}">${p.from === 'op' || p.from === 'free' ? 'Betreiber' : 'Preise beim Betreiber'}: ${esc(host(p.url))}</button>` : ''}</span>${o.right ? `<em>${o.right}</em>` : ''}</div>`;
}
export const ferryNote = '<div class="muted small">Abfahrten und Preise ohne Gewähr, Preise für eine einfache Überfahrt.</div>';
