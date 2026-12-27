// Womit und wie fahre ich? Fahrzeug (Auto, Motorrad, Wohnmobil mit Maßen), Autobahn oder Maut meiden, Kosten der Fahrt.
// Alles bleibt auf dem Gerät; an den Streckendienst gehen nur Maße und Wünsche, nie Verbrauch oder Preise.
import { settings } from './settings.js';
import { ic } from './icons.js';
import { fuelAlong, fuelCity } from './connectors.js';
import { priceOf } from './ferry.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = () => settings.get(), de = (v, d = 2) => (+v).toFixed(d).replace('.', ','), euro = (v) => `${de(v)} €`;
export const VEHICLES = { car: ['Auto', 'car'], moto: ['Motorrad', 'motorbike'], camper: ['Wohnmobil', 'caravan'] };
export const rideIcon = () => VEHICLES[S().vehicle][1], rideNoun = () => VEHICLES[S().vehicle][0];

/** Wünsche für den Streckendienst (Valhalla) oder null: normales Auto ohne Wünsche */
export function ride() {
  const s = S(), v = s.vehicle, o = {}; if (v === 'car' && !s.noMotorway && !s.noToll) return null;
  let cost = v === 'moto' ? 'motorcycle' : 'auto';
  if (v === 'camper') {
    const c = s.camper; Object.assign(o, { height: c.h, width: c.w, length: c.l, weight: c.t });
    // Über 3,5 t gelten Lkw-Verbote auch für Wohnmobile; darunter nicht
    if (c.t > 3.5) { cost = 'truck'; Object.assign(o, { axle_load: +(c.t * 0.65).toFixed(2), top_speed: 100 }); }
  }
  if (s.noMotorway) o.use_highways = 0;
  if (s.noToll) o.use_tolls = 0;
  return { cost, o };
}
export const rideKey = () => JSON.stringify(ride());
/** Kurz in Worten: „Motorrad · ohne Autobahn“ */
export function rideText() { const s = S(); return [rideNoun(), s.noMotorway && s.noToll ? 'ohne Autobahn und Maut' : s.noMotorway ? 'ohne Autobahn' : s.noToll ? 'ohne Maut' : ''].filter(Boolean).join(' · '); }
/** Was auf dieser Strecke trotz der Wünsche nicht klappt (Hinweis oder '') */
export function rideTrouble(r) {
  const s = S();
  if (r.plain) return s.vehicle === 'camper' ? 'Achtung: Höhe, Breite und Gewicht sind auf dieser Strecke nicht geprüft, der Dienst dafür antwortet gerade nicht' : 'Deine Streckenwünsche sind hier nicht berücksichtigt, der Dienst dafür antwortet gerade nicht';
  const L = [s.noMotorway && r.hw ? 'Autobahn' : '', s.noToll && r.toll ? 'eine Mautstrecke' : ''].filter(Boolean); return L.length ? `Ganz ohne geht es nicht: Die Strecke enthält ${L.join(' und ')}` : '';
}

// ---------------------------------------------------------------- Kosten der Fahrt
const FUEL = { e10: 'Super E10', e5: 'Super E5', diesel: 'Diesel', strom: 'Strom' };
const own = () => S().trip[S().vehicle], fuelOf = (t) => (FUEL[t.fuel] ? t.fuel : S().fuelType);
const live = new Map();   // Kraftstoff|Gegend → { t, v } (v = mittlerer Preis, null = unbekannt)
/** Mittlerer Preis rund um den Start der Strecke; fehlt er, lädt er nach und ruft done() */
function price(r, fuel, done) {
  const [lat, lon] = r.pts[0], k = `${fuel}|${lat.toFixed(1)},${lon.toFixed(1)}`, x = live.get(k);
  if (x && (x.busy || Date.now() - x.t < 15 * 60000)) return x;
  const o = { t: Date.now(), v: null, busy: true }; if (live.size > 30) live.clear(); live.set(k, o);
  fuelAlong([{ lat, lon }], (S().tankerkoenigKey || '').trim()).then(async (d) => { const p = d.items.map((i) => i.p?.[fuel]).filter((v) => v > 0.3 && v < 5).sort((a, b) => a - b); if (p.length) { o.v = p[p.length >> 1]; return; } const c = await fuelCity(lat, lon, fuel); if (c) { o.v = c.v; o.city = c.name; } }).catch(($e) => { oops($e); o.t -= 14 * 60000; }).finally(() => { o.busy = false; done?.(); });
  return o;
}
/** Kosten: { sum, parts: [Text], busy, open } – open = Preis fehlt; null = kein Verbrauch eingetragen */
export function tripCost(r, done) {
  const t = own(); if (!(t.use > 0)) return null;
  const sea = (r.ferries || []).reduce((s, f) => s + Math.max(0, f.to - f.at), 0), km = Math.max(0, r.dist - sea) / 1000, n = km * t.use / 100, fuel = fuelOf(t), unit = fuel === 'strom' ? 'kWh' : 'l';
  const p = t.price > 0 ? { v: t.price } : fuel === 'strom' ? { v: null } : price(r, fuel, done), out = { sum: 0, parts: [], busy: !!p.busy, open: !p.v && !p.busy };
  if (p.v) { out.sum += n * p.v; out.parts.push(`${fuel === 'strom' ? 'Strom' : 'Sprit'} ${euro(n * p.v)} (${de(n, 1)} ${unit} zu ${de(p.v, fuel === 'strom' ? 2 : 3)} €, ${t.price > 0 ? 'dein Preis' : p.city ? `Durchschnitt in ${p.city}` : 'aktueller Preis am Start'})`); } else out.parts.push(`etwa ${de(n, 1)} ${unit} ${fuel === 'strom' ? 'Strom' : FUEL[fuel]}`);
  for (const f of r.ferries || []) {
    if (f.i === undefined) { out.busy = true; continue; }
    const q = priceOf(f.i || f, f.lat ?? 0, f.lon ?? 0, 'car'); if (q.sum) { out.sum += q.sum; out.parts.push(`Fähre ${q.least ? 'ab ' : ''}${euro(q.sum)}`); out.least ||= q.least; } else if (q.from !== 'free') { out.parts.push('Fähre: Preis unbekannt'); out.gap = 1; }
  }
  if (r.toll) { out.parts.push('Maut kommt dazu'); out.gap = 1; }
  return out;
}
export function costHtml(r, done) {
  const c = tripCost(r, done);
  if (!c) return `<button class="linkbtn ride-cost" data-ride-cost>${ic('wallet', 'ic sm')} Was kostet die Fahrt? Verbrauch eintragen</button>`;
  return `<div class="ride-cost">${ic('wallet', 'ic sm')}<span>${c.open || !c.sum ? '<b>Kosten</b>' : `<b>${c.least || c.gap ? 'ab ' : 'etwa '}${euro(c.sum)}</b>`}<small>${c.parts.map(esc).join(' + ')}${c.busy ? ' <span class="spinner"></span>' : ''}</small>${c.open ? `<button class="linkbtn" data-ride-cost>Preis eintragen${fuelOf(own()) === 'strom' ? '' : ' (oder Tankerkönig-Schlüssel unter Konnektoren)'}</button>` : ''}</span></div>`;
}

// ---------------------------------------------------------------- Fenster „Fahrzeug und Strecke“
let open = false;
const NUM = { h: ['Höhe', 'm', 1, 4.5], w: ['Breite', 'm', 1, 3], l: ['Länge', 'm', 2, 20], t: ['Gewicht', 't', 0.5, 40] };
const num = (id, label, unit, val, hint = '') => `<label class="ride-num"><span>${label}</span><span><input type="text" inputmode="decimal" autocomplete="off" maxlength="6" data-ride-n="${id}" aria-label="${label} in ${unit}" placeholder="${hint}" value="${val ? String(val).replace('.', ',') : ''}"><i>${unit}</i></span></label>`;
/** Knopf und (offen) die Auswahl darunter */
export const rideChip = () => `<button class="chipbtn${ride() ? ' on' : ''}" data-ride-open aria-expanded="${open}">${ic(rideIcon(), 'ic sm')} ${rideText()} ${ic(open ? 'chevron-up' : 'chevron-down', 'ic sm')}</button>`;
export function rideBox() {
  if (!open) return '';
  const s = S(), v = s.vehicle, c = s.camper, t = own(), f = fuelOf(t), chip = (k, txt) => `<button class="chipbtn${s[k] ? ' on' : ''}" data-ride-no="${k}" aria-pressed="${s[k]}">${txt}</button>`;
  return `<div class="ride-box"><div class="seg">${Object.entries(VEHICLES).map(([k, [n, g]]) => `<button data-ride-v="${k}" class="${k === v ? 'on' : ''}" aria-pressed="${k === v}">${ic(g, 'ic sm')} ${n}</button>`).join('')}</div>
    ${v === 'camper' ? `<div class="ride-nums">${Object.entries(NUM).map(([k, [n, u]]) => num(k, n, u, c[k])).join('')}</div><small class="muted">Die Strecke meidet Brücken und Straßen, die laut OpenStreetMap zu niedrig, zu schmal${c.t > 3.5 ? ' oder für dein Gewicht gesperrt' : ''} sind. Nicht jede Brücke ist eingetragen: Es gelten die Schilder.${c.t > 3.5 ? '' : ' Bis 3,5 t zählt dein Wohnmobil wie ein Auto.'}</small>` : ''}
    <div class="rt-bike">${chip('noMotorway', 'Autobahn meiden')}${chip('noToll', 'Maut meiden')}</div>
    <div class="ride-nums">${num('use', 'Verbrauch', f === 'strom' ? 'kWh/100 km' : 'l/100 km', t.use, 'z. B. 6,5')}<label class="ride-num"><span>Kraftstoff</span><select data-ride-fuel aria-label="Kraftstoff">${Object.entries(FUEL).map(([k, n]) => `<option value="${k}"${k === f ? ' selected' : ''}>${n}</option>`).join('')}</select></label>${num('price', 'Eigener Preis', f === 'strom' ? '€/kWh' : '€/l', t.price, f === 'strom' ? 'z. B. 0,45' : 'automatisch')}</div>
    <small class="muted">Damit rechnet die App aus, was die Fahrt kostet. Gilt für dein ${VEHICLES[v][0]} und bleibt auf dem Gerät.</small></div>`;
}
/** Klick; Ergebnis: '' (nicht zuständig), 'draw' (nur neu zeichnen) oder 'search' (Strecke neu suchen) */
export function rideClick(e) {
  const b = e.target.closest?.('[data-ride-open],[data-ride-v],[data-ride-no],[data-ride-cost]'); if (!b) return '';
  if (b.hasAttribute('data-ride-open')) { open = !open; return 'draw'; }
  if (b.hasAttribute('data-ride-cost')) { open = true; return 'cost'; }
  if (b.dataset.rideV) { if (b.dataset.rideV === S().vehicle || !VEHICLES[b.dataset.rideV]) return 'draw'; settings.set({ vehicle: b.dataset.rideV }); return 'search'; }
  const k = b.dataset.rideNo; settings.set({ [k]: !S()[k] }); return 'search';
}
/** Eingabe fertig: 'draw', 'search' oder '' */
export function rideChange(e) {
  const k = e.target.dataset?.rideN, v = S().vehicle;
  if (e.target.dataset?.rideFuel != null) { settings.set({ trip: { [v]: { fuel: e.target.value, price: 0 } } }); return 'draw'; }
  if (!k) return '';
  const x = parseFloat(e.target.value.replace(',', '.')), ok = Number.isFinite(x);
  if (NUM[k]) { const [, , lo, hi] = NUM[k]; if (ok) { const n = Math.round(Math.min(hi, Math.max(lo, x)) * 100) / 100; if (n !== S().camper[k]) { settings.set({ camper: { [k]: n } }); e.target.value = String(n).replace('.', ','); return 'search'; } } e.target.value = String(S().camper[k]).replace('.', ','); return 'draw'; }
  const n = ok ? Math.round(Math.min(k === 'use' ? 99 : 9.999, Math.max(0, x)) * 1000) / 1000 : 0; settings.set({ trip: { [v]: { [k]: n } } }); e.target.value = n ? String(n).replace('.', ',') : ''; return 'draw';
}
