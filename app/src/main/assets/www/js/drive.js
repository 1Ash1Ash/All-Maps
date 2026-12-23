// Autofahren: eigenes Profil (Ebenen und Einstellungen nur für die Fahrt), das mit jeder Autofahrt angeht und danach wieder dem
// vorherigen weicht, die Frage nach dem Parkplatz am Ende und „Display bleibt an“.
import { ic } from './icons.js';
import { nativeHas, nativeSync } from './net.js';
import { LAYER_BY_ID } from './layers.js';
import { distM } from './sources.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const CAR = 'auto';
/** Eingebautes Profil: was beim Fahren hilft, alles andere aus (macht die Karte ruhiger und schneller) */
export const carProfile = () => ({ id: CAR, name: 'Autofahren', glyph: 'car', layers: { speedcams: true, autobahn: true, fuel: true, parklive: true }, custom: {} });
const OPTS = ['voice', 'camVoice', 'camWarn'];   // gelten im Profil „Autofahren“ getrennt vom Rest
const ON_MAP = ['speedcams', 'autobahn', 'fuel', 'fuelprices', 'chargers', 'parklive', 'parking', 'lez', 'trafficflow'];
export const SCREEN = [['off', 'Aus'], ['nav', 'Beim Navi'], ['app', 'Immer']];
const SCREEN_TEXT = { off: 'Display geht nach der üblichen Zeit aus', nav: 'Display bleibt an, solange das Navi läuft (Auto, Fahrrad, zu Fuß)', app: 'Display bleibt an, solange die App offen ist' };

/** ctx: { map, settings, switchProfile(id, by), profile(id), saveProfile(p), setLayer(id, on), setVoice(b), setCamWarn(b), toast, showDetail, refresh(), myFix, parkCar, openParked, parkedCar, busy() } */
export function createDrive(ctx) {
  const S = () => ctx.settings.get(), now = () => Object.fromEntries(OPTS.map((k) => [k, !!S()[k]]));
  const back = () => { try { const b = JSON.parse(S().carBack || 'null'); return b && typeof b === 'object' ? b : null; } catch { return null; } };
  const inCar = () => S().activeProfile === CAR;
  function apply(o) {
    if (!o) return;
    if (typeof o.voice === 'boolean' && o.voice !== S().voice) ctx.setVoice(o.voice);
    if (typeof o.camVoice === 'boolean' && o.camVoice !== S().camVoice) ctx.settings.set({ camVoice: o.camVoice });
    if (typeof o.camWarn === 'boolean' && o.camWarn !== S().camWarn) ctx.setCamWarn(o.camWarn);
  }
  /** Profil „Autofahren“ wird aktiv (by 'drive' = durch den Fahrtbeginn, sonst von Hand gewählt) */
  function enter(prev, by) {
    ctx.settings.set({ carBack: JSON.stringify({ p: prev, auto: by === 'drive', o: now() }) });
    if (S().carSet) apply(S().carOpts); else ctx.settings.set({ carSet: true, carOpts: now() });
  }
  function leave() { const b = back(); ctx.settings.set({ carSet: true, carOpts: now(), carBack: '' }); apply(b?.o); }
  /** App-Start nach einem Abbruch mitten in der Fahrt: zurück zum vorherigen Profil, bevor etwas geladen wird */
  function boot() {
    const b = inCar() && back(); if (!b?.auto) return;
    const t = ctx.profile(b.p) || ctx.profile('default'), all = (cur, o) => Object.fromEntries([...new Set([...Object.keys(cur), ...Object.keys(o)])].map((k) => [k, !!o[k]]));
    ctx.settings.set({ carOpts: now(), carSet: true, carBack: '', activeProfile: t.id, layers: all(S().layers, t.layers), custom: all(S().custom, t.custom),
      ...Object.fromEntries(OPTS.filter((k) => typeof b.o?.[k] === 'boolean').map((k) => [k, b.o[k]])) });
  }
  let leaveT = 0;
  /** Zielführung beginnt (on = mit dem Auto) oder endet; ask: danach nach dem Parkplatz fragen */
  function driving(on, ask = false) {
    clearTimeout(leaveT); leaveT = 0;
    if (on) { hide(); if (S().carAuto && !inCar()) ctx.switchProfile(CAR, 'drive'); return; }
    // kurz warten: Eine neue Strecke beendet die alte und beginnt sofort – dann nicht hin und her schalten
    leaveT = setTimeout(() => { const b = back(); if (inCar() && b?.auto) ctx.switchProfile(ctx.profile(b.p) ? b.p : 'default', 'back'); if (ask && S().parkAsk) askPark(); }, 60);
  }

  // ------------------------------------------------------------- Parkplatz nach der Fahrt
  let bar = null, cross = null, hideT = 0;
  function hide() {
    clearTimeout(hideT); cross?.remove(); cross = null;
    if (!bar) return false;
    bar.remove(); bar = null; if (!ctx.busy()) { document.body.classList.remove('nav-on'); document.documentElement.style.removeProperty('--navh'); } return true;
  }
  function show(html, label) {
    hide(); if (ctx.busy()) return false;
    bar = document.createElement('div'); bar.id = 'navPark'; bar.className = 'nav-bar resume'; bar.setAttribute('role', 'dialog'); bar.setAttribute('aria-label', label); bar.innerHTML = html;
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-here')) { const me = ctx.myFix(); if (!me) { place(); return; } done(me); }
      else if (b.hasAttribute('data-place')) place();
      else if (b.hasAttribute('data-set')) { const c = ctx.map.getCenter(); done({ lat: c.lat, lon: c.lng }); }
      else hide();
    });
    document.body.appendChild(bar); document.body.classList.add('nav-on'); document.documentElement.style.setProperty('--navh', bar.offsetHeight + 'px'); return true;
  }
  function done(p) { hide(); ctx.parkCar({ lat: p.lat, lon: p.lon }); ctx.openParked(); }
  function askPark() {
    const me = ctx.myFix(), fix = me && !(me.acc > 100), old = ctx.parkedCar(); if (fix && old && Date.now() - old.t < 3600000 && distM(me.lat, me.lon, old.lat, old.lon) < 100) return;
    show(`<div class="nav-step">${ic('circle-parking', 'ic sm')} Auto hier geparkt?<button class="iconbtn" data-no aria-label="Nein, schließen">${ic('x', 'ic sm')}</button></div><div class="btn-row">${fix ? `<button class="btn primary" data-here>${ic('car', 'ic sm')} Hier parken</button>` : ''}<button class="btn${fix ? '' : ' primary'}" data-place>${ic('map-pin', 'ic sm')} Auf Karte setzen</button></div>`, 'Auto merken');
    hideT = setTimeout(hide, 4 * 60000);
  }
  /** Auto von Hand platzieren: Karte unter dem Kreuz verschieben */
  function place() {
    const me = ctx.myFix();
    if (!show(`<div class="nav-step">${ic('move', 'ic sm')} Kreuz aufs Auto schieben</div><div class="btn-row"><button class="btn primary" data-set>${ic('car', 'ic sm')} Hier abstellen</button><button class="btn" data-no>Abbrechen</button></div>`, 'Auto auf der Karte platzieren')) return;
    cross = document.createElement('div'); cross.className = 'park-cross'; cross.innerHTML = '<i></i>'; ctx.map.getContainer().appendChild(cross);
    ctx.map.setView(me ? [me.lat, me.lon] : ctx.map.getCenter(), Math.max(ctx.map.getZoom(), 18), { animate: false });
  }

  // ------------------------------------------------------------- Seite „Profil Autofahren“
  const sw = (attr, on) => `<label class="switch"><input type="checkbox" ${attr} ${on ? 'checked' : ''}><span></span></label>`;
  const row = (icon, name, text, end) => `<div class="row"><div class="ico">${ic(icon)}</div><div class="txt"><b>${name}</b>${text ? `<small>${text}</small>` : ''}</div>${end}</div>`;
  const seg = (k, list, cur) => `<div class="seg" data-dseg="${k}">${list.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const opt = (k) => (inCar() || !S().carSet ? S()[k] : S().carOpts[k]);
  function edit() {
    const s = S(), L = inCar() ? s.layers : ctx.profile(CAR).layers;
    ctx.showDetail('Profil „Autofahren“', `<div class="list">
      ${row('navigation', 'Bei jeder Autofahrt einschalten', 'Geht mit „Zielführung starten“ an, danach gilt wieder dein vorheriges Profil.', sw('data-d="carAuto"', s.carAuto))}
      ${row('compass', 'Karte dreht sich mit', 'Fahrtrichtung ist oben.', sw('data-d="carTurn"', s.carTurn))}
      ${row('volume-2', 'Sprachansagen', 'Abbiegen, Spuren, Stau und Neuberechnung.', sw('data-o="voice"', opt('voice')))}
      ${row('camera', 'Blitzerwarner', 'In Deutschland nur für Beifahrer erlaubt (§ 23 Abs. 1c StVO).', sw('data-o="camWarn"', opt('camWarn')))}
      ${opt('camWarn') ? row('volume-2', 'Blitzer ansagen', opt('voice') ? '' : 'Dafür müssen die Sprachansagen an sein.', sw('data-o="camVoice"', opt('camVoice'))) : ''}
      ${row('circle-parking', 'Nach der Fahrt fragen, wo das Auto steht', '', sw('data-d="parkAsk"', s.parkAsk))}</div>
      <div class="field"><label>Display bleibt an</label>${seg('screenOn', SCREEN, s.screenOn)}<small>${SCREEN_TEXT[s.screenOn]}.</small></div>
      <div class="field"><label>Kraftstoff</label>${seg('fuelType', [['e10', 'Super E10'], ['e5', 'Super E5'], ['diesel', 'Diesel']], s.fuelType)}</div>
      <div class="field"><label>Laden</label>${seg('chargeKw', [[0, 'Alle'], [50, 'ab 50 kW'], [150, 'ab 150 kW']], s.chargeKw)}<small>Für „Tanken/Laden unterwegs“.</small></div>
      <div class="group-title">Beim Fahren auf der Karte</div><div class="list">${ON_MAP.map((id) => { const l = LAYER_BY_ID[id]; return l ? row(l.glyph, esc(l.name), '', sw(`data-l="${id}"`, !!L[id])) : ''; }).join('')}</div>
      <p class="muted">Weitere Ebenen: Profil antippen und in der Ebenenliste ein- oder ausschalten – das merkt sich das Profil.</p>`, { type: 'profile', id: CAR });
    const body = document.getElementById('detailBody');
    body.querySelectorAll('[data-d]').forEach((i) => i.onchange = () => ctx.settings.set({ [i.dataset.d]: i.checked }));
    body.querySelectorAll('[data-o]').forEach((i) => i.onchange = () => {
      const k = i.dataset.o; if (inCar()) apply({ [k]: i.checked }); else ctx.settings.set({ carSet: true, carOpts: { ...(S().carSet ? S().carOpts : now()), [k]: i.checked } });
      if (k !== 'camVoice') edit(); ctx.refresh();
    });
    body.querySelectorAll('[data-l]').forEach((i) => i.onchange = () => { const id = i.dataset.l; if (inCar()) ctx.setLayer(id, i.checked); else { const p = ctx.profile(CAR); ctx.saveProfile({ ...p, layers: { ...p.layers, [id]: i.checked } }); } });
    body.querySelectorAll('[data-dseg]').forEach((g) => g.onclick = (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return; const k = g.dataset.dseg; ctx.settings.set({ [k]: k === 'chargeKw' ? +b.dataset.v : b.dataset.v }); if (k === 'screenOn') screen(); edit();
    });
  }

  // ------------------------------------------------------------- Display bleibt an
  let nav = false, lock = null;
  async function screen(running = nav) {
    nav = running; const s = S().screenOn, on = s === 'app' || (s === 'nav' && nav);
    const m = document.getElementById('menuScreen'); if (m) { m.querySelector('small').textContent = SCREEN.find((x) => x[0] === s)?.[1] || ''; m.classList.toggle('on', s !== 'off'); }
    if (nativeHas('keepScreenOn')) { nativeSync('keepScreenOn', on); return; }
    try { if (on && !document.hidden) lock ||= await navigator.wakeLock?.request('screen'); else { lock?.release(); lock = null; } } catch { /* nicht erlaubt */ }
  }
  document.addEventListener('visibilitychange', () => { if (!nativeHas('keepScreenOn')) { if (document.hidden) lock = null; else screen(); } });   // Browser gibt die Sperre beim Verlassen frei
  /** Menüknopf: der Reihe nach beim Navi → immer → aus */
  function nextScreen() { const k = SCREEN.findIndex((x) => x[0] === S().screenOn), v = SCREEN[(k + 1) % SCREEN.length][0]; ctx.settings.set({ screenOn: v }); screen(); ctx.toast(SCREEN_TEXT[v]); }

  return { enter, leave, boot, driving, hide, place, edit, screen, nextScreen, placing: () => !!cross };
}
export { SCREEN_TEXT };
