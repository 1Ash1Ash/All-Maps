// Autofahren: eigenes Profil (Ebenen und Einstellungen nur für die Fahrt), das mit jeder Autofahrt angeht und danach wieder dem
// vorherigen weicht, die Frage nach dem Parkplatz am Ende und „Display bleibt an“.
import { ic } from './icons.js';
import { nativeHas, nativeSync } from './net.js';
import { GROUPS, LAYER_BY_ID, LAYERS } from './layers.js';
import { LIMIT_TEXT, LIMIT_WARN } from './limit.js';
import { BREAKS } from './pause.js';
import { distM } from './sources.js';
import { SOUND, tone } from './voice.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const CAR = 'auto';
/** Eingebautes Profil: was beim Fahren hilft, alles andere aus (macht die Karte ruhiger und schneller) */
export const carProfile = () => ({ id: CAR, name: 'Autofahren', glyph: 'car', layers: { speedcams: true, signals: true, autobahn: true, fuel: true, parklive: true }, custom: {} });
const OPTS = ['sound', 'camVoice', 'camWarn'];   // gelten im Profil „Autofahren“ getrennt vom Rest
const ON_MAP = ['signals', 'speedcams', 'autobahn', 'cityworks', 'fuel', 'fuelprices', 'chargers', 'parklive', 'parking', 'lez', 'trafficflow'];
const okOpt = (k, v) => (k === 'sound' ? !!SOUND[v] : typeof v === 'boolean');
export const CAM_SEC = [[5, '5 s'], [10, '10 s'], [15, '15 s'], [20, '20 s'], [30, '30 s']];
export const CAM_SEC_TEXT = 'So lange vorher kommt die Meldung, berechnet aus deinem Tempo und der Entfernung. Bist du zu schnell, kommt sie früher, damit zum sanften Abbremsen immer genug Weg bleibt.';
/** Rechtslage kurz: § 23 Abs. 1c StVO; Nutzung durch Beifahrer: OLG Karlsruhe, 7.2.2023, 2 ORbs 35 Ss 9/23 */
export const LAW_SHORT = 'In einzelnen europäischen Ländern verboten oder eingeschränkt, auch in Deutschland während der Fahrt (§ 23 Abs. 1c StVO). Es gilt immer das Recht des Landes, in dem du fährst.';
export const LAW = '<b>Blitzerwarner sind in einzelnen europäischen Ländern verboten oder nur eingeschränkt erlaubt</b>, zum Beispiel in Deutschland, Frankreich und der Schweiz. Je nach Land drohen Bußgeld, Punkte oder der Verlust des Geräts.<br><br>In Deutschland gilt das Verbot während der Fahrt, auch wenn ein Beifahrer ihn für den Fahrer benutzt (§ 23 Abs. 1c StVO).<br><br>Es gilt immer das Recht des Landes, in dem du fährst. Erkundige dich vorher, was dort erlaubt ist.';
export const SOUND_TEXT = { voice: 'Gesprochene Hinweise. Fehlt auf dem Handy eine deutsche Stimme, kommen stattdessen Signaltöne.', tone: 'Kurze Töne, je wichtiger desto deutlicher: sanft vor dem Abbiegen, kräftiger bei Stau, scharf vor Blitzern.', off: 'Kein Ton, nur die Anzeige. Vor Blitzern und beim Aussteigen vibriert das Handy trotzdem.' };
export const SCREEN = [['off', 'Aus'], ['nav', 'Beim Navi'], ['app', 'Immer']];
const SCREEN_TEXT = { off: 'Display geht nach der üblichen Zeit aus', nav: 'Display bleibt an, solange das Navi läuft (Auto, Fahrrad, zu Fuß)', app: 'Display bleibt an, solange die App offen ist' };

/** ctx: { map, settings, activate(ids, by), union(ids), applyProfiles(), profile(id), saveProfile(p), setSound(art), setCamWarn(b), camSec(), toast, showDetail, refresh(), myFix, parkCar, openParked, parkedCar, busy() } */
export function createDrive(ctx) {
  const S = () => ctx.settings.get(), now = () => Object.fromEntries(OPTS.map((k) => [k, S()[k]]));
  const back = () => { try { const b = JSON.parse(S().carBack || 'null'); return b && typeof b === 'object' ? b : null; } catch ($e) { oops($e); return null; } };
  const inCar = () => S().activeProfiles.includes(CAR);
  // Profile vor der Fahrt (bis 1.59 stand dort nur eines)
  const before = (b) => { if (Array.isArray(b?.p) && !b.p.length) return [];   // kein Profil war an
    const ids = [b?.p].flat().filter((id) => typeof id === 'string' && id !== CAR && ctx.profile(id)); return ids.length ? ids : ['default']; };
  function apply(o) {
    if (!o) return;
    if (okOpt('sound', o.sound) && o.sound !== S().sound) ctx.setSound(o.sound);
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
    const ids = before(b);
    ctx.settings.set({ carOpts: now(), carSet: true, carBack: '', activeProfiles: ids, activeProfile: ids.at(-1) || '', ...ctx.union(ids),
      ...Object.fromEntries(OPTS.filter((k) => okOpt(k, b.o?.[k])).map((k) => [k, b.o[k]])) });
  }
  let leaveT = 0;
  /** Zielführung beginnt (on = mit dem Auto) oder endet; ask: danach nach dem Parkplatz fragen */
  function driving(on, ask = false) {
    clearTimeout(leaveT); leaveT = 0;
    if (on) { hide(); if (S().carAuto && !inCar()) ctx.activate(S().carOnly ? [CAR] : [...S().activeProfiles, CAR], 'drive'); return; }
    // kurz warten: Eine neue Strecke beendet die alte und beginnt sofort – dann nicht hin und her schalten
    leaveT = setTimeout(() => { const b = back(); if (inCar() && b?.auto) ctx.activate(before(b), 'back'); if (ask && S().parkAsk) askPark(); }, 60);
  }

  // ------------------------------------------------------------- Parkplatz nach der Fahrt
  let bar = null, cross = null, hideT = 0, put = null;
  function hide() {
    clearTimeout(hideT); cross?.remove(); cross = null; put = null;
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
      else if (b.hasAttribute('data-set')) { const c = ctx.map.getCenter(), p = { lat: c.lat, lon: c.lng }, f = put; if (f) { hide(); f(p); } else done(p); }
      else hide();
    });
    document.body.appendChild(bar); document.body.classList.add('nav-on'); document.documentElement.style.setProperty('--navh', bar.offsetHeight + 'px'); return true;
  }
  function done(p) { hide(); ctx.parkCar({ lat: p.lat, lon: p.lon }); ctx.openParked(); }
  function askPark() {
    const me = ctx.myFix(), fix = me && !(me.acc > 100), old = ctx.parkedCar(); if (fix && old && Date.now() - old.t < 3600000 && distM(me.lat, me.lon, old.lat, old.lon) < 100) return;
    show(`<div class="nav-step">${ic('circle-parking', 'ic sm')} ${ctx.vehicle().noun} hier geparkt?<button class="iconbtn" data-no aria-label="Nein, schließen">${ic('x', 'ic sm')}</button></div><div class="btn-row">${fix ? `<button class="btn primary" data-here>${ic(ctx.vehicle().icon, 'ic sm')} Hier parken</button>` : ''}<button class="btn${fix ? '' : ' primary'}" data-place>${ic('map-pin', 'ic sm')} Auf Karte setzen</button></div>`, `${ctx.vehicle().noun} merken`);
    hideT = setTimeout(hide, 4 * 60000);
  }
  /** Auto von Hand platzieren: Karte unter dem Kreuz verschieben */
  function place(o = null) {
    const me = o?.at || ctx.myFix();
    if (!show(`<div class="nav-step">${ic('move', 'ic sm')} ${o ? o.title : `Kreuz aufs ${ctx.vehicle().noun} schieben`}</div><div class="btn-row"><button class="btn primary" data-set>${ic(o ? o.icon : ctx.vehicle().icon, 'ic sm')} ${o ? o.ok : 'Hier abstellen'}</button><button class="btn" data-no>Abbrechen</button></div>`, o ? o.title : `${ctx.vehicle().noun} auf der Karte platzieren`)) return;
    put = o?.done || null;
    cross = document.createElement('div'); cross.className = 'park-cross'; cross.innerHTML = '<i></i>'; ctx.map.getContainer().appendChild(cross);
    ctx.map.setView(me ? [me.lat, me.lon] : ctx.map.getCenter(), Math.max(ctx.map.getZoom(), 18), { animate: false });
  }

  // ------------------------------------------------------------- Seite „Profil Autofahren“
  const sw = (attr, on) => `<label class="switch"><input type="checkbox" ${attr} ${on ? 'checked' : ''}><span></span></label>`;
  const row = (icon, name, text, end, color) => `<div class="row"${color ? ` style="--c:${color}"` : ''}><div class="ico">${ic(icon)}</div><div class="txt"><b>${name}</b>${text ? `<small>${text}</small>` : ''}</div>${end}</div>`;
  const seg = (k, list, cur) => `<div class="seg" data-dseg="${k}">${list.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const opt = (k) => (inCar() || !S().carSet ? S()[k] : S().carOpts[k]);
  const setOpt = (k, v) => { if (inCar()) apply({ [k]: v }); else ctx.settings.set({ carSet: true, carOpts: { ...(S().carSet ? S().carOpts : now()), [k]: v } }); };
  /** Seite „Autofahren“: oben die Ebenen, darunter die Einstellungen (opts: gleich dorthin rollen) */
  function edit(opts = false) {
    const s = S(), P = ctx.profile(CAR), L = P.layers, more = LAYERS.filter((l) => !ON_MAP.includes(l.id) && l.id !== 'windycams');
    const layer = (l) => row(l.glyph, esc(l.name), l.desc && !ON_MAP.includes(l.id) ? esc(l.desc) : '', sw(`data-l="${l.id}"`, !!L[l.id]), l.color), own = s.customSources, nMore = more.filter((l) => L[l.id]).length + own.filter((c) => P.custom[c.id]).length;
    const wasOpen = document.querySelector('#detailBody [data-more]')?.open, top = document.getElementById('detailBody').scrollTop, again = !!document.querySelector('#detailBody [data-l]');
    ctx.showDetail('Autofahren', `<p class="muted">Diese Ebenen siehst du beim Autofahren. ${s.carAuto ? 'Sie gehen mit „Zielführung starten“ von selbst an und danach wieder aus.' : 'Sie gehen an, wenn du das Profil „Autofahren“ antippst.'}</p>
      <div class="list">${ON_MAP.map((id) => LAYER_BY_ID[id]).filter(Boolean).map(layer).join('')}</div>
      <details class="more-l" data-more${(again ? wasOpen : nMore) ? ' open' : ''}><summary>${ic('layers', 'ic sm')} <b>Alle anderen Ebenen</b> <span data-nmore>${nMore ? nMore + ' an' : more.length + own.length}</span></summary>
      ${GROUPS.map((g) => { const ls = more.filter((l) => l.group === g.id), cs = g.id === 'own' ? own : []; return ls.length + cs.length ? `<div class="group-title">${esc(g.name)}</div><div class="list">${ls.map(layer).join('')}${cs.map((c) => row(c.glyph, esc(c.name), 'Eigene Quelle', sw(`data-lc="${esc(c.id)}"`, !!P.custom[c.id]), c.color)).join('')}</div>` : ''; }).join('')}</details>
      <div class="group-title" data-opts>Einstellungen beim Autofahren</div><div class="list">
      ${row('navigation', 'Bei jeder Autofahrt einschalten', 'Geht mit „Zielführung starten“ an, danach gilt wieder, was vorher an war.', sw('data-d="carAuto"', s.carAuto))}
      ${s.carAuto ? row('eye-off', 'Andere Profile dabei ausblenden', 'Aus: Die Ebenen deiner anderen Profile bleiben zusätzlich an.', sw('data-d="carOnly"', s.carOnly)) : ''}
      ${row('compass', 'Karte dreht sich mit', 'Fahrtrichtung ist oben.', sw('data-d="carTurn"', s.carTurn))}
      ${nativeHas('mediaKey') ? row('music', 'Musik steuern', 'Voriger Titel, Pause und nächster Titel über der Leiste.', sw('data-d="navMusic"', s.navMusic)) : ''}
      ${row('octagon-alert', 'Tempolimit anzeigen', 'Neben deinem Tempo, während der Zielführung.', sw('data-d="limitShow"', s.limitShow))}
      ${row('circle-parking', 'Nach der Fahrt fragen, wo das Auto steht', '', sw('data-d="parkAsk"', s.parkAsk))}
      ${row('camera', 'Blitzerwarner', LAW_SHORT, sw('data-o="camWarn"', opt('camWarn')))}
      ${opt('camWarn') && opt('sound') === 'voice' ? row('volume-2', 'Blitzer ansagen', 'Aus: nur der Warnton.', sw('data-o="camVoice"', opt('camVoice'))) : ''}</div>
      ${opt('camWarn') ? `<div class="field"><label>Vor Blitzern warnen</label>${seg('camWarnSec', CAM_SEC, s.camWarnSec)}<small>${CAM_SEC_TEXT}</small></div>` : ''}
      ${s.limitShow ? `<div class="field"><label>Ton, wenn du zu schnell bist (km/h über dem Limit)</label>${seg('limitWarn', LIMIT_WARN, s.limitWarn)}<small>${LIMIT_TEXT}</small></div>` : ''}
      <div class="field"><label>Ton beim Fahren</label>${seg('sound', Object.entries(SOUND).map(([k, v]) => [k, v[0]]), opt('sound'))}<small>${SOUND_TEXT[opt('sound')]}</small></div>
      <div class="field"><label>An Pausen erinnern, nach</label>${seg('breakAfter', BREAKS, s.breakAfter)}<small>Schlägt dann Rastplätze an der Strecke vor. 15 min Stillstand zählen als Pause.</small></div>
      <div class="field"><label>Display bleibt an</label>${seg('screenOn', SCREEN, s.screenOn)}<small>${SCREEN_TEXT[s.screenOn]}.</small></div>
      <div class="field"><label>Kraftstoff</label>${seg('fuelType', [['e10', 'Super E10'], ['e5', 'Super E5'], ['diesel', 'Diesel']], s.fuelType)}</div>
      <div class="field"><label>Laden</label>${seg('chargeKw', [[0, 'Alle'], [50, 'ab 50 kW'], [150, 'ab 150 kW']], s.chargeKw)}<small>Für „Tanken/Laden unterwegs“.</small></div>`, { type: 'profile', id: CAR });
    const body = document.getElementById('detailBody');
    body.querySelectorAll('[data-d]').forEach((i) => i.onchange = () => { ctx.settings.set({ [i.dataset.d]: i.checked }); if (i.dataset.d === 'carAuto' || i.dataset.d === 'limitShow') edit(); if (i.dataset.d === 'navMusic') ctx.music(); });
    body.querySelectorAll('[data-o]').forEach((i) => i.onchange = async () => {
      const k = i.dataset.o; if (k === 'camWarn' && i.checked && !await ctx.camLaw()) { i.checked = false; return; }
      setOpt(k, i.checked); if (k !== 'camVoice') edit(); ctx.refresh();
    });
    // Ebene nur im Profil „Autofahren“ schalten; ist es gerade an, gleich auf der Karte zeigen
    body.querySelectorAll('[data-l], [data-lc]').forEach((i) => i.onchange = () => {
      const p = ctx.profile(CAR), kind = i.dataset.l ? 'layers' : 'custom', id = i.dataset.l || i.dataset.lc;
      ctx.saveProfile({ ...p, [kind]: { ...p[kind], [id]: i.checked } }); if (inCar()) ctx.applyProfiles();
      const n = body.querySelectorAll('[data-more] input:checked').length; body.querySelector('[data-nmore]').textContent = n ? n + ' an' : more.length + own.length;
    });
    if (again) body.scrollTop = top; else if (opts) body.querySelector('[data-opts]').scrollIntoView();
    body.querySelectorAll('[data-dseg]').forEach((g) => g.onclick = (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return; const k = g.dataset.dseg, v = b.dataset.v;
      if (k === 'sound') { setOpt(k, v); if (inCar() || v === S().sound) tone('turn'); ctx.refresh(); } else ctx.settings.set({ [k]: k === 'chargeKw' || k === 'camWarnSec' || k === 'limitWarn' || k === 'breakAfter' ? +v : v });
      if (k === 'screenOn') screen(); if (k === 'camWarnSec') ctx.camSec(); edit();
    });
  }

  // ------------------------------------------------------------- Display bleibt an
  let nav = false, lock = null;
  async function screen(running = nav) {
    nav = running; const s = S().screenOn, on = s === 'app' || (s === 'nav' && nav);
    if (nativeHas('keepScreenOn')) { nativeSync('keepScreenOn', on); return; }
    try { if (on && !document.hidden) lock ||= await navigator.wakeLock?.request('screen'); else { lock?.release(); lock = null; } } catch ($e) { oops($e); /* nicht erlaubt */ }
  }
  document.addEventListener('visibilitychange', () => { if (!nativeHas('keepScreenOn')) { if (document.hidden) lock = null; else screen(); } });   // Browser gibt die Sperre beim Verlassen frei

  /** Blitzerwarner fürs Tutorial: 'off' | 'car' = nur während einer Autofahrt | 'all' = immer, wenn der Standort an ist */
  const camMode = () => (S().camWarn ? 'all' : S().carAuto && opt('camWarn') ? 'car' : 'off');
  function setCamMode(m) {
    if (!inCar()) ctx.settings.set({ carSet: true, carOpts: { ...(S().carSet ? S().carOpts : now()), camWarn: m !== 'off' } });
    const on = inCar() ? m !== 'off' : m === 'all'; if (on !== S().camWarn) ctx.setCamWarn(on);
  }

  /** Durch die Fahrt eingeschaltet: Profile von vorher, die danach wieder angehen (sonst null) */
  const prior = () => { const b = inCar() && back(); return b?.auto ? before(b) : null; };
  return { camMode, setCamMode, enter, leave, boot, before: prior, driving, hide, place, edit, screen, placing: () => !!cross };
}
export { SCREEN_TEXT };
