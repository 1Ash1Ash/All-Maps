// Notfall: Standort zum Vorlesen, Notruf 112 (öffnet nur die Telefon-App), nächste Notaufnahme, nächster Defibrillator.
import { ic } from './icons.js';
import { distM, reversePlace } from './sources.js';
import { overpass } from './overpass.js';
import { photon } from './sharing.js';
import { mapLinks, shareText } from './share.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Giftnotruf je Bundesland (sieben Giftinformationszentren, abgeglichen im Dezember 2026)
const GIFT = [['Berlin', '030 19240', ['Berlin', 'Brandenburg']], ['Bonn', '0228 19240', ['Nordrhein-Westfalen']], ['Erfurt', '0361 730730', ['Mecklenburg-Vorpommern', 'Sachsen', 'Sachsen-Anhalt', 'Thüringen']], ['Freiburg', '0761 19240', ['Baden-Württemberg']],
  ['Göttingen', '0551 19240', ['Bremen', 'Hamburg', 'Niedersachsen', 'Schleswig-Holstein']], ['Mainz', '06131 19240', ['Hessen', 'Rheinland-Pfalz', 'Saarland']], ['München', '089 19240', ['Bayern']]];
export const giftFor = (state) => GIFT.find((g) => g[2].includes(state)) || null;
const NEAR_KEY = 'sosNear', dec = (x) => x.toFixed(5).replace('.', ',');
// Häuser ohne Hilfe im Notfall: Reha, Psychiatrie, Sucht, Tages- und Kurkliniken
const OTHER = /reha|psych|sucht|tagesklinik|kurklinik|schlaflabor|kosmetik|[äa]sthet|hospiz|pflege|therapie|venen|augen|zahn|tierklinik/i;
const at = (e) => ({ lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon });

/** Overpass-Antwort → { hosp, aed, point, phone, road, km }, je nach Entfernung sortiert */
export function sortNear(els, me) {
  const o = { hosp: [], aed: [], point: [], phone: [], road: '', km: '' }; let kmD = 1e9;
  for (const e of els || []) {
    const t = e.tags || {}, p = at(e); if (e.type === 'way' && /^(motorway|motorway_link|trunk)$/.test(t.highway || '')) { if (!o.road && t.ref) o.road = String(t.ref).split(';')[0].slice(0, 12); continue; }
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
    const x = { ...p, d: Math.round(distM(me.lat, me.lon, p.lat, p.lon)) };
    if (t.highway === 'milestone') { const v = String(t.distance || t.pk || '').replace(',', '.').match(/^\d+(\.\d+)?/)?.[0]; if (v && x.d < kmD) { kmD = x.d; o.km = v.replace('.', ','); } continue; }
    if (t.highway === 'emergency_access_point') { const ref = String(t.ref || t.name || '').slice(0, 40); if (ref) o.point.push({ ...x, name: ref }); continue; }
    if (t.emergency === 'phone') { o.phone.push({ ...x, name: 'Notrufsäule' }); continue; }
    if (t.emergency === 'defibrillator') {
      if (/^(private|no)$/.test(t.access || '')) continue;
      o.aed.push({ ...x, name: String(t['defibrillator:location:de'] || t['defibrillator:location'] || t.description || t.name || t.operator || 'Defibrillator').slice(0, 140), hours: String(t.opening_hours || '').slice(0, 120), inside: t.indoor === 'yes' }); continue;
    }
    if (t.amenity === 'hospital') {
      const name = String(t.name || 'Krankenhaus').slice(0, 100), er = t.emergency === 'yes', no = t.emergency === 'no' || (!er && OTHER.test(`${name} ${t['healthcare:speciality'] || ''} ${t.description || ''}`)), tel = String(t['emergency:phone'] || t.phone || t['contact:phone'] || '').split(/[;,]/)[0].replace(/[\s./]/g, '');
      if (!no) o.hosp.push({ ...x, name, er, tel: /^\+?[0-9()-]{3,24}$/.test(tel) ? tel : '' });
    }
  }
  for (const k of ['hosp', 'aed', 'point', 'phone']) o[k].sort((a, b) => a.d - b.d);
  // Häuser mit Notaufnahme zuerst; dasselbe Haus steht oft mehrfach in der Karte (Gebäude und Gelände)
  const seen = []; o.hosp = [...o.hosp.filter((h) => h.er), ...o.hosp.filter((h) => !h.er)].filter((h) => { if (seen.some((s) => s.name === h.name || distM(s.lat, s.lon, h.lat, h.lon) < 250)) return false; seen.push(h); return true; });
  const er = o.hosp.filter((h) => h.er); o.hosp = (er.length > 1 ? er : o.hosp).slice(0, 3); o.aed = o.aed.slice(0, 3); o.point = o.point.slice(0, 1); o.phone = o.phone.slice(0, 1);
  return o;
}
const AED = (r, p) => `nwr["emergency"="defibrillator"](around:${r},${p});out tags center;`, HOSP = (r, p) => `nwr["amenity"="hospital"](around:${r},${p});out tags center;`;

/** ctx: { me(), last(), locate(), server(), showDetail, open(), toast, dist(m), hours(tags, lat, lon) } */
export function createSos(ctx) {
  let place = null, near = null, state = '', askedAt = null, askBusy = false, seq = 0, shown = 0, tick = 0;
  // Geschlossene Fenster behalten ihren Inhalt: Ohne „.open“ würde unterwegs weiter nach Adresse und Krankenhäusern gefragt
  const box = (id) => document.querySelector(`#detailSheet.open #${id}`), P = (p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
  const go = (p, mode, label) => `<button class="btn" data-route-to="${esc(JSON.stringify({ name: p.name.slice(0, 80), lat: p.lat, lon: p.lon }))}" data-route-mode="${mode}">${ic(mode === 'car' ? 'car' : 'footprints', 'ic sm')} ${label}</button>`;
  const row = (icon, color, p, sub, btns) => `<div class="sos-row"><div class="row" style="--c:${color}"><div class="ico">${ic(icon)}</div><div class="txt"><b>${esc(p.name)}</b><small>${sub}</small></div></div><div class="btn-row">${btns}</div></div>`;
  function posHtml() {
    const me = ctx.me(), p = me || ctx.last(), old = p && !p.exact && Date.now() - p.t > 90000;
    if (!p) return `<div class="sos-wait">${tick < 12 ? '<span class="spinner"></span> Standort wird gesucht …' : 'Kein Standort. Bitte schalte am Handy den Standort ein. Sag der Leitstelle sonst: Ort, Straße, Hausnummer oder was du siehst.'}</div>`;
    const age = Math.round((Date.now() - p.t) / 60000), rough = old || !p.exact || p.acc > 100, road = near?.data.road, km = near?.data.km, pt = near?.data.point[0];
    return `<b class="sos-addr">${place?.text ? esc(place.text) : askBusy ? 'Adresse wird gesucht …' : 'Keine Adresse gefunden'}</b>
      ${road ? `<div class="sos-road">An der <b>${esc(road)}</b>${km ? `, bei Kilometer <b>${esc(km)}</b>` : ''}. Sag auch deine Fahrtrichtung dazu.</div>` : ''}
      ${pt && pt.d < 400 ? `<div class="sos-road">Rettungspunkt <b>${esc(pt.name)}</b>, ${ctx.dist(pt.d)} entfernt</div>` : ''}
      <div class="sos-co"><span>Breite <b>${dec(p.lat)}</b></span><span>Länge <b>${dec(p.lon)}</b></span></div>
      <small class="${rough ? 'late' : 'muted'}">${old ? `Alter Standort, ${age < 1 ? 'gerade eben' : age < 90 ? `vor ${age} min` : `vor ${Math.round(age / 60)} h`}. Der neue wird gesucht.` : `Auf etwa ${Math.max(1, Math.round(p.acc || 0))} m genau${p.exact ? '' : '. Ein genauerer Standort wird gesucht …'}`}</small>
      <div class="btn-row"><button class="btn" data-sos-share>${ic('share-2', 'ic sm')} Standort teilen</button><button class="btn" data-sos-copy>${ic('copy', 'ic sm')} Kopieren</button></div>`;
  }
  function nearHtml() {
    const me = ctx.me() || ctx.last(); if (!me && !near) return '';
    if (!near) return '<div class="muted sos-wait"><span class="spinner"></span> Suche Notaufnahme und Defibrillator …</div>';
    const d = near.data, far = (p) => ctx.dist(me ? distM(me.lat, me.lon, p.lat, p.lon) : p.d), old = near.old ? `<div class="late small">Keine Verbindung. Das ist der Stand vom ${new Date(near.t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}.</div>` : '';
    if (near.fail) return `<div class="muted">Krankenhäuser und Defibrillatoren sind gerade nicht abrufbar. <button class="chipbtn" data-sos-again>Noch einmal</button></div>`;
    return `${old}<div class="group-title">Nächste Notaufnahme</div>${d.hosp.map((h) => row('hospital', '#ef4444', h, `${far(h)}${h.er ? ' · Notaufnahme eingetragen' : ' · ob es eine Notaufnahme gibt, ist nicht eingetragen'}`, go(h, 'car', 'Hinfahren') + (h.tel ? `<button class="btn" data-ext="tel:${esc(h.tel)}">${ic('phone', 'ic sm')} Anrufen</button>` : ''))).join('') || '<div class="muted">Im Umkreis ist keine eingetragen.</div>'}
      <div class="group-title">Nächster Defibrillator (AED)</div>${d.aed.map((a) => { const h = a.hours ? ctx.hours({ opening_hours: a.hours }, a.lat, a.lon) : null; return row('heart-pulse', '#16a34a', a, `${far(a)}${a.inside ? ' · im Gebäude' : ''}${a.hours === '24/7' ? ' · immer zugänglich' : h?.text ? ` · ${esc(h.text)}` : ''}`, go(a, 'foot', 'Hinlaufen')); }).join('') || '<div class="muted">Im Umkreis ist keiner eingetragen.</div>'}
      ${d.point[0] || d.phone[0] ? `<div class="group-title">Außerdem in der Nähe</div>${d.point[0] ? row('map-pin', '#0ea5e9', { ...d.point[0], name: `Rettungspunkt ${d.point[0].name}` }, `${far(d.point[0])} · Treffpunkt mit dem Rettungsdienst, die Nummer hilft der Leitstelle`, go({ ...d.point[0], name: `Rettungspunkt ${d.point[0].name}` }, 'foot', 'Hinlaufen')) : ''}${d.phone[0] ? row('phone-call', '#f59e0b', d.phone[0], far(d.phone[0]), go(d.phone[0], 'foot', 'Hinlaufen')) : ''}` : ''}`;
  }
  const tel = (nr, name, sub) => `<button class="row sos-nr" data-ext="tel:${nr.replace(/\s/g, '')}"><div class="ico">${ic('phone')}</div><div class="txt"><b>${nr}</b><small>${name}${sub ? ` · ${sub}` : ''}</small></div></button>`;
  function numHtml() {
    if (place?.country && place.country !== 'DE') return '';
    const g = giftFor(state);
    return `<div class="group-title">Weitere Nummern</div><div class="list">${tel('110', 'Polizei')}${tel('116117', 'Ärztlicher Bereitschaftsdienst', 'wenn es nicht lebensbedrohlich ist')}${g ? tel(g[1], 'Giftnotruf', `für ${esc(state)}`) : ''}</div>${g ? '' : `<details class="more-l"><summary>Giftnotruf nach Bundesland</summary><div class="list">${GIFT.map((x) => tel(x[1], `Giftnotruf ${x[0]}`, x[2].join(', '))).join('')}</div></details>`}`;
  }
  const draw = (id, html) => { const el = box(id); if (el && el.__h !== html) { el.__h = html; el.innerHTML = html; } };
  const drawAll = () => { draw('sosPos', posHtml()); draw('sosNear', nearHtml()); draw('sosNum', numHtml()); };
  function open() {
    tick = 0; ctx.locate();
    ctx.showDetail('Notfall', `<button class="sos-call" data-ext="tel:112">${ic('phone-call')}<span><b>112 anrufen</b><small>Feuerwehr und Rettungsdienst</small></span></button>
      <div class="muted small sos-hint">Öffnet die Telefon-App mit der Nummer. Den Anruf startest du dort.</div>
      <div class="group-title">Hier bin ich – zum Vorlesen</div><div id="sosPos" class="sos-pos" aria-live="polite"></div>
      <details class="more-l"><summary>Das fragt die Leitstelle</summary><ol class="sos-w"><li><b>Wo</b> ist es passiert?</li><li><b>Was</b> ist passiert?</li><li><b>Wie viele</b> Verletzte gibt es?</li><li><b>Welche</b> Verletzungen haben sie?</li><li><b>Warten</b> auf Rückfragen: Die Leitstelle beendet das Gespräch.</li></ol></details>
      <div id="sosNear"></div><div id="sosNum"></div>
      <div class="src">Orte: © OpenStreetMap-Mitwirkende, von Freiwilligen eingetragen und nicht vollständig. Adresse: Transitous. Bei Lebensgefahr nicht selbst fahren, sondern 112 rufen.</div>`, { type: 'sos', id: 'sos' });
    drawAll(); ask(); clearInterval(open.t); open.t = setInterval(() => { if (!box('sosPos')) { clearInterval(open.t); return; } if (document.hidden) return; tick++; draw('sosPos', posHtml()); ask(); }, 1000);
  }
  /** Adresse und Umgebung zum Standort holen; bei Bewegung neu */
  async function ask(force) {
    const me = ctx.me() || ctx.last(); if (!me || !box('sosPos')) return;
    // In Fahrt nicht jede Sekunde nachfragen und bei langsamem Netz erst die laufende Antwort abwarten, sonst käme nie eine an
    if (!force && askedAt && Date.now() - askedAt.t < (askBusy ? 12000 : 5000) && !(me.exact && !askedAt.exact)) return;
    if (!force && askedAt && distM(askedAt.lat, askedAt.lon, me.lat, me.lon) < Math.max(40, Math.min(me.acc || 0, 200)) && !(me.exact && !askedAt.exact)) return;
    const my = ++seq, big = force || !near || near.fail || near.old || distM(near.lat, near.lon, me.lat, me.lon) > 700; askedAt = { lat: me.lat, lon: me.lon, exact: !!me.exact, t: Date.now() }; askBusy = true; drawAll();
    reversePlace(me.lat, me.lon).then((x) => { if (my > shown) { shown = my; place = x; state = x?.state || state; } }, () => { if (my === seq && place && distM(place.lat, place.lon, me.lat, me.lon) > 150) place = null; }).finally(() => { if (my === seq) askBusy = false; drawAll(); });
    if (!big) return;
    const keep = near; if (near?.fail) near = null; drawAll();
    try {
      const q = (body, s = 20) => overpass(`[out:json][timeout:${s}];${body}`, { server: ctx.server(), timeoutMs: 22000, patience: 3500 }), p = P(me);
      let els = (await q(`${HOSP(15000, p)}${AED(3000, p)}node["highway"="milestone"](around:400,${p});out;node["highway"="emergency_access_point"](around:4000,${p});out;node["emergency"="phone"](around:2500,${p});out;way["highway"~"^(motorway|motorway_link|trunk)$"](around:40,${p});out tags;`)).elements, d = sortNear(els, me);
      set(me, d);
      if (!d.aed.length || !d.hosp.some((h) => h.er)) { els = els.concat((await q(`${d.hosp.some((h) => h.er) ? '' : HOSP(50000, p)}${d.aed.length ? '' : AED(20000, p)}`)).elements); set(me, sortNear([...new Map(els.map((e) => [e.type + e.id, e])).values()], me)); }
    } catch ($e) { oops($e); if (!near || near === keep) await fallback(me, keep); }
    function set(m, d) { if (Math.abs(m.lat - (near?.lat ?? 99)) < 1e-9 && near.data.hosp.length > d.hosp.length) return; near = { lat: m.lat, lon: m.lon, t: Date.now(), data: d }; try { localStorage.setItem(NEAR_KEY, JSON.stringify(near)); } catch ($e) { oops($e); /* voll */ } drawAll(); if (d.aed.some((a) => a.hours)) ctx.loadHours().then(() => { const el = box('sosNear'); if (el) drawAll(); }).catch(($e) => { oops($e); }); }
  }
  /** Kartendienst nicht erreichbar: zuletzt gefundene Orte aus der Nähe, sonst Krankenhäuser über die Ortssuche */
  async function fallback(me, keep) {
    let old = null; try { old = JSON.parse(localStorage.getItem(NEAR_KEY) || 'null'); } catch ($e) { oops($e); /* unlesbar */ }
    if (keep && !keep.fail) old = keep;
    if (old && Number.isFinite(old.lat) && Array.isArray(old.data?.hosp) && Array.isArray(old.data?.aed) && distM(old.lat, old.lon, me.lat, me.lon) < 25000) { near = { ...old, old: true, data: { ...old.data, point: old.data.point || [], phone: old.data.phone || [], road: '', km: '' } }; drawAll(); }
    try {
      const d = await photon(`/api?q=Krankenhaus&osm_tag=amenity:hospital&lat=${me.lat.toFixed(3)}&lon=${me.lon.toFixed(3)}&limit=12&lang=de`);
      const els = (d?.features || []).map((f, i) => ({ type: 'node', id: i, lat: f.geometry?.coordinates?.[1], lon: f.geometry?.coordinates?.[0], tags: { amenity: 'hospital', name: f.properties?.name || 'Krankenhaus' } })), x = sortNear(els, me);
      if (x.hosp.length && !near) near = { lat: me.lat, lon: me.lon, t: Date.now(), data: { ...x, aed: [] }, part: true };
    } catch ($e) { oops($e); /* auch nicht */ }
    if (!near) near = { fail: true, lat: me.lat, lon: me.lon, data: { hosp: [], aed: [], point: [], phone: [], road: '', km: '' } }; drawAll();
  }
  const text = () => { const p = ctx.me() || ctx.last(); return p ? `Ich brauche Hilfe. Mein Standort: ${place?.text ? `${place.text}, ` : ''}${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}${p.acc ? ` (auf etwa ${Math.round(p.acc)} m genau)` : ''}, Stand ${new Date(p.t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr.\n${mapLinks(p.lat, p.lon)}` : ''; };
  document.addEventListener('click', async (e) => {
    const q = (s) => e.target.closest?.(s);
    if (q('[data-sos]')) open();
    else if (q('[data-sos-again]')) { near = null; ask(true); }
    else if (q('[data-sos-share]')) { const r = await shareText(text()); if (r === 'copy') ctx.toast('Kopiert – jetzt in eine Nachricht einfügen'); else if (!r) ctx.toast('Teilen geht hier nicht'); }
    else if (q('[data-sos-copy]')) { try { await navigator.clipboard.writeText(text()); ctx.toast('Standort kopiert'); } catch ($e) { oops($e); ctx.toast('Kopieren geht hier nicht'); } }
  });
  return { open, fix() { if (box('sosPos')) { draw('sosPos', posHtml()); ask(); } } };
}
