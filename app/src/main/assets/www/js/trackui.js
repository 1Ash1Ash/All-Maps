// „Mein Verlauf“: Seite mit Aufenthalten und Wegen eines Tages, dieselben auf der Karte, Einstellungen dazu. Aufgezeichnet wird in TrackService.kt,
// gerechnet in track.js. Nichts davon geht ins Netz; Adressen werden nur nachgeschlagen, wenn man es verlangt (dann geht der Ort des Aufenthalts an die Adresssuche).
import { IconMarker, ic } from './icons.js';
import { isNative, nativeCall, nativeHas, nativeSync } from './net.js';
import { analyse, dist, parseTrack, toGpx, totals, within } from './track.js';
import { baseOf } from './bases.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLOR = '#7c3aed', HM = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' }), DM = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }), LONG = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const hm = (t) => HM.format(t * 1000), dur = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : m < 2880 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${Math.floor(m / 1440)} Tage ${Math.round((m % 1440) / 60)} h`; };
const km = (m) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 99500 ? 1 : 0).replace('.', ',')} km`);
const pad = (n) => String(n).padStart(2, '0'), keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, dateOf = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const shift = (k, n) => { const d = dateOf(k); d.setDate(d.getDate() + n); return keyOf(d); }, today = () => keyOf(new Date());
const PACES = [['fine', 'Genau'], ['mid', 'Ausgewogen'], ['low', 'Sparsam']], PACE_TEXT = { fine: 'Alle 2 Sekunden, für Kurven und Fußwege. Braucht am meisten Akku', mid: 'Alle 5 Sekunden, reicht für fast alles', low: 'Alle 45 Sekunden. Der Weg wird eckiger, der Akku hält länger' };
const KEEP = [[7, '7 Tage'], [30, '30 Tage'], [90, '3 Monate'], [365, '1 Jahr'], [0, 'Unbegrenzt']], STAYS = [[5, '5 min'], [10, '10 min'], [15, '15 min'], [30, '30 min']];

/** ctx: { map, renderer, size(), S(), set(o), toast(text), showDetail(titel, html, meta), detail(), closeDetail(), openPage(), closePage(), pageOpen(), routeBtns(name, lat, lon), shareBtn(name, lat, lon), mapBtns(name, lat, lon), pin(p), address(lat, lon), fit(bounds), row(k, v), sw(attr, an) } */
export function createTrack(ctx) {
  const can = isNative && nativeHas('trackState'), layer = L.layerGroup(); let st = null, day = today(), list = [], sum = null, bad = 0, busy = false, seq = 0, onMap = '', timer = 0, watch = null, tune = false, shown = null, date = today();
  const raw = new Map();   // Tag → gelesener Inhalt (nur im Arbeitsspeicher)
  const tried = new Map();   // Stellen, für die es gerade keine Adresse gab: nicht alle paar Sekunden erneut fragen
  let size = '', picking = 0;   // Größe der heutigen Datei beim letzten Lesen; wann zuletzt eine Auswahlliste (Tag, Aufbewahren) angetippt wurde
  const refresh = () => { try { st = JSON.parse(nativeSync('trackState')); } catch (e) { oops(e); st = null; } return st; };
  const body = () => document.getElementById('trackBody'), draw = () => { if (ctx.pageOpen()) page(); };

  // ---- Lesen
  async function read(k) {
    const now = today(), had = raw.get(k); if (had && k < now && k < had.at) return had;   // nur ein Tag, der beim Lesen schon vorbei war, ändert sich nicht mehr
    const r = await nativeCall('trackDay', k); if (r === 'locked') { lockAll(); throw Object.assign(new Error('Verlauf ist gesperrt'), { net: true }); } if (r === 'fail') throw new Error('Verlauf ließ sich nicht lesen');
    const o = JSON.parse(r), x = { ...parseTrack(o.d), bad: o.bad, at: now }; raw.set(k, x); while (raw.size > 9) raw.delete(raw.keys().next().value); return x;
  }
  /** Tag k berechnen, mit dem Tag davor und danach (für Aufenthalte über Mitternacht) */
  async function load(k, fresh = false) {
    const my = ++seq; day = k; busy = true; if (!fresh) { list = []; sum = null; } draw();
    try {
      const have = new Set(st.days.map((d) => d[0])), ks = [shift(k, -1), k, shift(k, 1)].filter((x) => have.has(x) || (x === today() && st.run)), parts = [];
      for (const x of ks) parts.push(await read(x)); if (my !== seq) return;
      const all = { p: parts.flatMap((x) => x.p), ev: parts.flatMap((x) => x.ev) }, a = dateOf(k).getTime() / 1000, b = dateOf(shift(k, 1)).getTime() / 1000, live = st.run && ks.includes(today());
      size = sizeOf(); list = within(analyse(all, { min: ctx.S().trackStay * 60, now: live ? Math.floor(Date.now() / 1000) : 0 }), a, b); sum = totals(list); bad = parts.reduce((n, x) => n + (x.bad || 0), 0); busy = false; draw(); if (onMap) paint();
      if (ctx.S().trackAddr) lookAll(my);
    } catch (e) { oops(e); if (my === seq) { busy = false; draw(); } }
  }
  const sizeOf = () => String(st?.days.find((d) => d[0] === today())?.[1] || 0);
  /** Auffrischen, solange der heutige Tag zu sehen ist: Ohne neue Punkte reicht es, den laufenden Aufenthalt weiterzuzählen */
  function renew() {
    refresh(); if (!st?.run || (st.lock && !st.open)) return; const l = list[list.length - 1];
    if (size !== sizeOf() || !l) { load(day, true); return; } if (l.live) { l.b = Math.floor(Date.now() / 1000); draw(); }
  }
  function lockAll() { raw.clear(); list = []; sum = null; hideMap(); refresh(); draw(); }

  // ---- Namen: eigene Punkte zuerst, dann nachgeschlagene Adressen, sonst die Koordinaten
  const coords = (s) => `${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}`;
  function ownPin(s) { let best = null, bd = 100; for (const p of ctx.S().pins) { if (p.id === 'parked') continue; const d = dist(s.lat, s.lon, p.lat, p.lon); if (d < bd) { bd = d; best = p; } } return best; }
  function noteFor(s) { let t = '', bd = 60; for (const x of raw.values()) for (const n of x.notes) { const d = dist(s.lat, s.lon, n.lat, n.lon); if (d < bd) { bd = d; t = n.text; } } return t; }
  const place = (s) => { const p = ownPin(s), b = p && ['home', 'work'].find((k) => baseOf(ctx.S().pins, k)?.id === p.id); return { name: p?.name || noteFor(s) || '', icon: b === 'home' ? 'house' : b === 'work' ? 'briefcase' : p?.icon || 'clock', color: p?.color || COLOR, own: !!p }; };
  const title = (s) => place(s).name || 'Aufenthalt';
  const dayName = (t) => { const k = keyOf(new Date(t * 1000)); return k === day ? '' : DM.format(t * 1000) + ' '; };
  const times = (s) => `${dayName(s.a)}${hm(s.a)} – ${s.live ? 'jetzt' : `${s.soft ? 'ca. ' : ''}${dayName(s.b)}${hm(s.b)}`}`;
  async function look(s) {
    const text = await ctx.address(s.lat, s.lon); if (!text) return '';
    const k = keyOf(new Date(s.a * 1000)), x = raw.get(k); x?.notes.push({ t: s.a, lat: s.lat, lon: s.lon, text }); nativeSync('trackNote', k, String(s.a), s.lat, s.lon, text); return text;
  }
  let looking = false;
  async function lookAll(my) {
    if (looking) return; looking = true;
    try { for (const s of list.filter((x) => x.k === 'stay')) { if (my !== seq || !ctx.S().trackAddr || document.hidden) break; const k = `${s.lat.toFixed(3)},${s.lon.toFixed(3)}`; if (title(s) !== 'Aufenthalt' || Date.now() - (tried.get(k) || 0) < 600000) continue; tried.set(k, Date.now()); await look(s); if (my === seq) { draw(); if (onMap) paint(); } await new Promise((r) => setTimeout(r, 1200)); } }
    catch (e) { oops(e); /* ohne Netz: beim nächsten Öffnen */ } finally { looking = false; }
  }

  // ---- Seite
  const seg = (k, opts, cur) => `<div class="seg" data-tseg="${k}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join('')}</div>`;
  function line(x, i) {
    if (x.k === 'gap') return `<div class="tk-gap">${hm(x.a)} – ${hm(x.b)}: nicht aufgezeichnet</div>`;
    if (x.k === 'trip') return `<button class="row tk-trip" data-tk="${i}"><div class="ico">${ic(x.walk ? 'footprints' : 'route')}</div><div class="txt"><b>${km(x.m)} ${x.walk ? 'zu Fuß' : 'unterwegs'}</b><small>${hm(x.a)} – ${hm(x.b)} · ${dur(x.b - x.a)}${x.weak ? ' · größtenteils ohne Empfang' : ''}</small></div></button>`;
    const p = place(x); return `<button class="row tk-stay" data-tk="${i}"><div class="ico" style="--c:${esc(p.color)}">${ic(p.icon)}</div><div class="txt"><b>${esc(p.name || coords(x))}</b><small>${times(x)} · ${dur(x.b - x.a)}${x.live ? ' bisher' : ''}</small></div>${ic('chevron-right', 'ic sm')}</button>`;
  }
  function dayHtml() {
    const ds = st.days.map((d) => d[0]), all = [...new Set([...ds, today(), day])].sort((a, b) => (a < b ? 1 : -1)), i = all.indexOf(day);
    const pick = `<div class="tk-day"><button class="iconbtn sm" data-tk-go="1" aria-label="Tag davor"${i < all.length - 1 ? '' : ' disabled'}>${ic('arrow-left')}</button><select id="tkDay" aria-label="Tag">${all.map((d) => `<option value="${d}"${d === day ? ' selected' : ''}>${d === today() ? 'Heute, ' : ''}${esc(DM.format(dateOf(d)))}</option>`).join('')}</select><button class="iconbtn sm tk-next" data-tk-go="-1" aria-label="Tag danach"${i > 0 ? '' : ' disabled'}>${ic('arrow-left')}</button></div>`;
    if (busy && !list.length) return pick + '<div class="sos-wait"><span class="spinner"></span> Wird entschlüsselt …</div>';
    if (!list.length) return pick + `<p class="muted tk-empty">${ds.includes(day) || (day === today() && st.run) ? 'Noch nichts zu zeigen. Die ersten Punkte kommen, sobald das Handy einen Standort hat.' : 'An diesem Tag wurde nichts aufgezeichnet.'}</p>`;
    return `${pick}<div class="tk-sum"><span><b>${km(sum.m)}</b> Strecke</span><span><b>${sum.stays}</b> ${sum.stays === 1 ? 'Aufenthalt' : 'Aufenthalte'}</span><span><b>${sum.move ? dur(sum.move) : '–'}</b> in Bewegung</span></div>
      <div class="btn-row"><button class="btn primary" data-tk-map>${ic('map', 'ic sm')} Auf der Karte</button><button class="btn" data-tk-gpx>${ic('download', 'ic sm')} Als GPX speichern</button><button class="btn" data-tk-del>${ic('trash-2', 'ic sm')} Tag löschen</button></div>
      <div class="list tk-list">${list.map(line).join('')}</div>${bad ? `<small class="muted">${bad === 1 ? 'Eine Datei' : bad + ' Dateien'} aus diesen Tagen ${bad === 1 ? 'ist' : 'sind'} nicht mehr lesbar.</small>` : ''}`;
  }
  function page() {
    const el = body(); if (!el) return; const s = ctx.S();
    if (!can || !st) { el.innerHTML = '<p class="muted">Den eigenen Verlauf gibt es nur in der installierten App.</p>'; return; }
    const shut = st.lock && !st.open, top = el.parentElement.scrollTop;
    const since = st.run && st.since ? `Läuft seit ${keyOf(new Date(st.since)) === today() ? '' : DM.format(st.since) + ' '}${HM.format(st.since)} Uhr` : st.on ? 'Eingeschaltet, startet gleich' : 'Aus';
    el.innerHTML = `<div class="list"><div class="row"><div class="ico" style="--c:${COLOR}">${ic('route')}</div><div class="txt"><b>Verlauf aufzeichnen</b><small>${since}${st.on && !st.perm ? '. Die Standort-Berechtigung fehlt' : st.run && !st.fine ? '. Nur ungefährer Standort erlaubt' : ''}</small></div>${ctx.sw('id="tkOn"', st.on)}</div></div>
      ${st.on ? '' : '<p class="muted tk-info">Hält fest, wo du warst: Wege, und bei längeren Aufenthalten Ort, Ankunft und Dauer. Läuft auch bei ausgeschaltetem Bildschirm, mit dauerhafter Benachrichtigung. Alles bleibt verschlüsselt auf diesem Handy.</p>'}
      ${shut ? `<div class="tk-lock">${ic('lock')}<b>Dein Verlauf ist geschützt</b><button class="btn primary" data-tk-open>Entsperren</button></div>` : st.days.length || st.run ? dayHtml() : ''}
      <details class="tk-set"${tune ? ' open' : ''}><summary>${ic('settings', 'ic sm')} Einstellungen zum Verlauf</summary>
      <div class="field"><label>Genauigkeit</label>${seg('pace', PACES, st.pace)}<small>${PACE_TEXT[st.pace] || ''}. Wer steht, wird immer nur selten geortet.</small></div>
      <div class="field"><label>Als Aufenthalt zählt ab</label>${seg('stay', STAYS, s.trackStay)}</div>
      <div class="field"><label for="tkKeep">Aufbewahren</label><select id="tkKeep">${KEEP.map(([v, l]) => `<option value="${v}"${v === st.keep ? ' selected' : ''}>${l}</option>`).join('')}</select><small>Älteres löscht die App von selbst.</small></div>
      <div class="list"><div class="row"><div class="ico">${ic('lock')}</div><div class="txt"><b>Mit Fingerabdruck oder PIN schützen</b><small>${st.secure ? 'Ansehen und Löschen geht dann erst nach dem Entsperren, auch wenn das Handy offen herumliegt.' : 'Dafür braucht das Handy eine Displaysperre.'}</small></div>${ctx.sw('id="tkLock"', st.lock)}</div>
      <div class="row"><div class="ico">${ic('map-pin')}</div><div class="txt"><b>Adressen nachschlagen</b><small>Zeigt bei Aufenthalten die Adresse. Dafür geht der Ort des Aufenthalts an die Adresssuche (Transitous). Aus: nichts verlässt das Handy, eigene Punkte werden trotzdem erkannt.</small></div>${ctx.sw('id="tkAddr"', s.trackAddr)}</div></div>
      <div class="btn-row"><button class="btn danger" data-tk-wipe${st.days.length || shut ? '' : ' disabled'}>${ic('trash-2', 'ic sm')} Ganzen Verlauf löschen</button></div>
      <small class="muted">Verschlüsselt mit AES-256; der Schlüssel liegt im Sicherheitsspeicher des Handys und lässt sich nicht auslesen. Der Verlauf fehlt absichtlich in Sicherungen, Fehlermeldungen und bei Assistenten-Apps.${st.days.length ? ` Belegt: ${(st.days.reduce((n, d) => n + d[1], 0) / 1048576).toFixed(1).replace('.', ',')} MB für ${st.days.length === 1 ? 'einen Tag' : st.days.length + ' Tage'}.` : ''}</small></details>`;
    el.parentElement.scrollTop = top;
  }
  async function open() {
    if (can) refresh(); if (date !== today()) { if (day === date && !onMap) { day = today(); list = []; sum = null; } date = today(); }   // seit dem letzten Mal ist ein neuer Tag
    ctx.openPage(); page(); tick(); if (!can || !st) return; if (st.lock && !st.open) { await unlock(); return; } shield(); if (st.days.length || st.run) load(day, true); }
  async function unlock() { const r = await nativeCall('trackUnlock'); refresh(); if (r === 'ok') { shield(); if (st.days.length || st.run) load(day, true); else draw(); } else { draw(); if (r !== 'no') ctx.toast('Entsperren geht gerade nicht'); } }
  const shield = () => { if (nativeHas('trackShield')) nativeSync('trackShield', !!(st?.lock && (ctx.pageOpen() || onMap))); };

  async function setOn(on) {
    if (!on) { nativeSync('trackStop'); ctx.toast('Verlauf wird nicht mehr aufgezeichnet'); }
    else {
      const r = await nativeCall('trackStart'); if (r === 'denied') ctx.toast('Ohne Standort-Berechtigung geht es nicht'); else if (r !== 'ok') ctx.toast('Aufzeichnung ließ sich nicht starten');
      else { ctx.toast('Verlauf wird aufgezeichnet'); if (nativeHas('notifyPermission')) nativeCall('notifyPermission').catch((e) => { oops(e); }); }
      if (r !== 'ok') nativeSync('trackStop');
    }
    setTimeout(() => { refresh(); draw(); if (on && st?.run) load(today(), true); else if (list.length || onMap) load(day, true); }, 700);   // beim Beenden: der laufende Aufenthalt endet jetzt
  }
  async function erase(k, a = 0, b = 0) {
    const r = await nativeCall('trackDelete', k, String(a), String(b)); if (r === 'locked') { lockAll(); ctx.toast('Bitte zuerst entsperren'); return false; } if (r !== 'ok') { ctx.toast('Löschen hat nicht geklappt'); return false; }
    raw.clear(); refresh(); return true;
  }

  // ---- Karte
  function paint() {
    layer.clearLayers(); if (!onMap) return; if (!document.body.classList.contains('nav-on') && !ctx.map.hasLayer(layer)) layer.addTo(ctx.map);
    const neon = ctx.S().style === 'neon', color = neon ? '#B388FF' : COLOR;
    for (const x of list) if (x.k === 'trip') {
      const pts = thin(x.pts), o = { renderer: ctx.renderer, interactive: false, lineCap: 'round', lineJoin: 'round' };
      L.polyline(pts, { ...o, color: neon ? '#07080A' : '#fff', weight: 8, opacity: 0.75 }).addTo(layer); L.polyline(pts, { ...o, color, weight: 4.5, opacity: x.weak ? 0.55 : 1, dashArray: x.weak ? '12 12' : x.walk ? '1 9' : null }).addTo(layer);
    }
    for (const g of spots()) {
      const p = place(g[0]), m = new IconMarker([g[0].lat, g[0].lon], { renderer: ctx.renderer, size: ctx.size() + 6, min: 24, key: 'track:' + g[0].a, glyph: p.icon, color: p.color, ring: 'mark' });
      m.bindTooltip(esc(g.map((s) => `${dayName(s.a) ? '' : hm(s.a)} – ${s.live ? 'jetzt' : dayName(s.b) ? '' : hm(s.b)}`).slice(0, 3).join(', ') + (g.length > 3 ? ' …' : '')), { permanent: true, direction: 'top', offset: [0, -14], className: 'tk-tip' });
      m.on('click', (e) => { L.DomEvent.stop(e); stay(g[0]); }); m.addTo(layer);
    }
    bar();
  }
  /** Fürs Zeichnen reichen die Punkte, die den Weg um mehr als 2,5 m ändern */
  const thin = (pts) => { const k = Math.cos(pts[0].lat * Math.PI / 180) * 111320; return L.LineUtil.simplify(pts.map((q) => Object.assign(L.point(q.lon * k, q.lat * 111320), { at: [q.lat, q.lon] })), 2.5).map((q) => q.at); };
  /** Mehrere Aufenthalte am selben Ort: ein Symbol */
  const spots = () => { const out = []; for (const s of list) if (s.k === 'stay') { const g = out.find((x) => dist(x[0].lat, x[0].lon, s.lat, s.lon) < 90); if (g) g.push(s); else out.push([s]); } return out; };
  function bar() { const b = document.getElementById('trackBar'); b.classList.toggle('hidden', !onMap); if (onMap) b.innerHTML = `${ic('route', 'ic sm')} <span>Verlauf ${day === today() ? 'heute' : esc(DM.format(dateOf(day)))}</span> <span class="x" role="button" aria-label="Verlauf ausblenden">${ic('x', 'ic sm')}</span>`; }
  function bounds(xs) { const p = xs.flatMap((x) => (x.k === 'trip' ? x.pts : x.k === 'stay' ? [x] : [])).map((q) => [q.lat, q.lon]); return p.length ? L.latLngBounds(p) : null; }
  function showMap(only) {
    onMap = day; ctx.closePage(); paint(); const b = bounds(only ? [only] : list); if (b) ctx.fit(b); shield(); tick();
    if (!watch) { watch = new MutationObserver(() => { const nav = document.body.classList.contains('nav-on'); if (nav && ctx.map.hasLayer(layer)) layer.remove(); else if (!nav && onMap && !ctx.map.hasLayer(layer)) layer.addTo(ctx.map); }); watch.observe(document.body, { attributes: true, attributeFilter: ['class'] }); }
  }
  function hideMap() { if (!onMap) return; onMap = ''; layer.clearLayers(); layer.remove(); watch?.disconnect(); watch = null; bar(); if (ctx.detail()?.type === 'track') ctx.closeDetail(); shield(); }

  /** Fenster zu einem Aufenthalt */
  function stay(s) {
    shown = s; const p = place(s), g = spots().find((x) => x.includes(s)) || [s], name = p.name || 'Aufenthalt';
    ctx.showDetail(name, `<div class="kind">${ic(p.icon, 'ic sm')} Aufenthalt, ${esc(LONG.format(dateOf(day)))}</div>
      <table class="kv">${ctx.row('Angekommen', `${esc(dayName(s.a))}${hm(s.a)} Uhr`)}${ctx.row('Gegangen', s.live ? 'noch hier' : `${s.soft ? 'etwa ' : ''}${esc(dayName(s.b))}${hm(s.b)} Uhr`)}${ctx.row('Dauer', dur(s.b - s.a) + (s.live ? ' bisher' : ''))}
      ${g.length > 1 ? ctx.row('An diesem Tag hier', g.map((x) => esc(times(x))).join('<br>')) : ''}${ctx.row('Adresse', `<span id="tkAdr">${esc(noteFor(s)) || `<button class="lnk" data-tk-look>nachschlagen</button> <small class="muted">sendet diesen Ort an die Adresssuche</small>`}</span>`)}${ctx.row('Koordinaten', `<b class="sel">${coords(s)}</b>`)}</table>
      <div class="btn-row">${ctx.routeBtns(name, s.lat, s.lon)}</div>
      <div class="btn-row">${ctx.shareBtn(p.name, s.lat, s.lon)}${p.own ? '' : `<button class="btn" data-tk-pin>${ic('star', 'ic sm')} Als Punkt merken</button>`}<button class="btn" data-tk-cut>${ic('trash-2', 'ic sm')} Diesen Aufenthalt löschen</button></div>
      <div class="btn-row">${ctx.mapBtns(p.name, s.lat, s.lon)}</div>`, { type: 'track', id: String(s.a), lat: s.lat, lon: s.lon });
  }

  // ---- Bedienung
  function events() {
    const el = body();
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
      if (b.closest('[data-tseg]')) { const k = b.closest('[data-tseg]').dataset.tseg; if (k === 'pace') { nativeSync('trackSet', JSON.stringify({ pace: d.v })); refresh(); page(); } else { ctx.set({ trackStay: +d.v }); page(); if (list.length || onMap) load(day, true); } return; }
      if (d.tkGo) { const all = [...new Set([...st.days.map((x) => x[0]), today(), day])].sort((a, b) => (a < b ? 1 : -1)), n = all[all.indexOf(day) + +d.tkGo]; if (n) load(n); }
      else if (d.tk != null) { const x = list[+d.tk]; if (!x) return; showMap(x); if (x.k === 'stay') stay(x); }
      else if ('tkMap' in d) showMap(); else if ('tkOpen' in d) unlock();
      else if ('tkGpx' in d) {
        const name = `Verlauf-${day}.gpx`, r = await nativeCall('saveFile', name, 'application/gpx+xml', toGpx(list, 'Verlauf ' + LONG.format(dateOf(day)), title)).catch((x) => { oops(x); return 'fehlgeschlagen'; }); ctx.toast(r === 'ok' ? 'Gespeichert. Die Datei selbst ist nicht verschlüsselt.' : r === 'abgebrochen' ? 'Nicht gespeichert' : r);
      } else if ('tkDel' in d) { if (confirm(`Den Verlauf vom ${LONG.format(dateOf(day))} löschen?`) && await erase(day)) { hideMap(); ctx.toast('Tag gelöscht'); load(day, true); } }
      else if ('tkWipe' in d) {
        if (!confirm('Den ganzen Verlauf löschen? Das lässt sich nicht rückgängig machen.')) return; if (st.lock && !st.open) { await unlock(); if (!st.open) return; }
        if (await erase('')) { hideMap(); list = []; sum = null; day = today(); ctx.toast('Verlauf gelöscht'); page(); }
      }
    });
    el.addEventListener('pointerdown', (e) => { if (e.target.closest('select')) picking = Date.now(); });
    el.addEventListener('change', async (e) => {
      const t = e.target; picking = 0;
      if (t.id === 'tkOn') setOn(t.checked); else if (t.id === 'tkDay') load(t.value); else if (t.id === 'tkKeep') {
        const v = +t.value, old = st.days.filter((d) => v && d[0] < shift(today(), -v)).length; if (old && !confirm(`Damit ${old === 1 ? 'wird ein älterer Tag' : `werden ${old} ältere Tage`} sofort gelöscht. Fortfahren?`)) { page(); return; }
        nativeSync('trackSet', JSON.stringify({ keep: v })); raw.clear(); refresh(); page();
      } else if (t.id === 'tkAddr') { ctx.set({ trackAddr: t.checked }); if (t.checked) lookAll(seq); }
      else if (t.id === 'tkLock') { const on = t.checked; if (!on && !st.open) await unlock(); const r = await nativeCall('trackLock', on); if (r === 'insecure') ctx.toast('Bitte zuerst am Handy eine Displaysperre einrichten'); else if (r !== 'ok') ctx.toast('Bitte zuerst entsperren'); refresh(); shield(); page(); }
    });
    el.addEventListener('toggle', (e) => { if (e.target.classList?.contains('tk-set')) tune = e.target.open; }, true);
    document.getElementById('detailBody').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-tk-look],[data-tk-pin],[data-tk-cut]'); if (!b || !shown) return; const d = b.dataset, s = list.find((x) => x.k === 'stay' && x.a === shown.a) || shown;   // inzwischen neu gelesen: der aktuelle Stand desselben Aufenthalts
      if ('tkLook' in d) { const el2 = document.getElementById('tkAdr'); el2.textContent = 'wird gesucht …'; const a = await look(s).catch((x) => { oops(x); return ''; }); if (el2.isConnected) el2.textContent = a || 'Keine Adresse gefunden'; if (a) { draw(); paint(); } }
      else if ('tkPin' in d) ctx.pin({ lat: s.lat, lon: s.lon, name: noteFor(s) });
      else if (confirm(`Diesen Aufenthalt (${times(s)}) aus dem Verlauf löschen?`)) {
        // Über Mitternacht steht er in zwei Tagesdateien
        for (let k = keyOf(new Date(s.a * 1000)); k <= keyOf(new Date(s.b * 1000)); k = shift(k, 1)) if (!await erase(k, s.a, s.b)) return;
        ctx.closeDetail(); ctx.toast('Aufenthalt gelöscht'); load(day, true);
      }
    });
    document.getElementById('trackBar').addEventListener('click', (e) => { if (e.target.closest('.x')) hideMap(); else open(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden || !can || (!onMap && !ctx.pageOpen())) return; refresh(); if (st?.lock && !st.open) lockAll(); else { draw(); if (day === today() && st?.run) load(day, true); } tick(); });
  }
  /** Solange der heutige Verlauf zu sehen ist: alle 20 Sekunden auffrischen (nicht bei offener Auswahlliste, sie klappte sonst zu) */
  function tick() { clearTimeout(timer); timer = setTimeout(() => { if (document.hidden || (!onMap && !ctx.pageOpen())) return; if (day === today() && !busy && Date.now() - picking > 60000 && !document.body.classList.contains('nav-on')) renew(); tick(); }, 20000); }
  if (can) events(); else { const m = document.getElementById('menuTrack'); if (m && isNative) m.classList.add('hidden'); }
  return { open, closed: () => shield(), hide: hideMap };
}
