// Fenster „Verbindung“: mit Bus & Bahn (hier) oder mit Auto, Fahrrad, zu Fuß (car.js).
// Verbindungssuche mit Bus & Bahn (Transitous): Start/Ziel frei wählbar, Abfahrt oder Ankunft,
// Fahrrad zum/vom Halt oder im Zug, frühere/spätere Verbindungen, andere Anschlüsse beim Umsteigen
// (mit Echtzeit – auch ein verspäteter Zug, den man dadurch noch bekommt) und gespeicherte Strecken.
import { createTrail } from './trail.js';
import { fetchPlan, fetchTrip, geocodeTT, modeInfo, tripSegments, tripStops, vehiclePos } from './sources.js';
import { IconMarker, MODE_GLYPH, ic } from './icons.js';
import { ticketOptions } from './tickets.js';
import { createTripVehicles } from './tripveh.js';
import { createCar, MAX_STOPS, project, TRAVEL } from './car.js';
import { etaText, shareText } from './share.js';
import { rideBox, rideChange, rideChip, rideClick, rideIcon, rideNoun } from './ride.js';
import { createReplan } from './replan.js';
import { ptSearch } from './ptsearch.js';
import { bestItin, tidy } from './ptrank.js';
import { PT_STOPS, STAYS, haltAt, planVia, stayMin, stayTxt, stopBetween, stopsLeft, transfersOf } from './viaplan.js';
import { pinMatches, norm } from './search.js';
import { BASES, baseOf } from './bases.js';
import { favMatches } from './favs.js';
import { fromPhoton, fromTT, hitIcon, hitLine, mark, rank, isOwn } from './finder.js';
import { photon } from './sharing.js';
import { nativeCall, nativeHas, nativeSync } from './net.js';
import { hush, setVoiceLang, nextSound, say, SOUND, soundMode, soundOn, spokenDur, tone, voiceAvail, voiceOn, voicePrepare, voiceRoute, vt, langAdj, onText } from './voice.js';
import { enMode } from './english.js';
import { clearNav, pendingNav, savePtNav } from './navstore.js';
import { fitPad } from './land.js';
import { LOCAL_OP, ferryInfo, ferryNote, ferryRow, priceOf, priceShort } from './ferry.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T_FMT = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const D_FMT = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
const fmtT = (t) => (t == null ? '' : T_FMT.format(new Date(t)));
const mins = (ms) => Math.max(0, Math.round(ms / 60000));
const fmtDur = (ms) => { const m = mins(ms); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const fmtKm = (m) => (m == null ? '' : m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
const pad = (n) => String(n).padStart(2, '0');
const localInput = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const delayMin = (t, s) => (t != null && s != null ? Math.round((t - s) / 60000) : 0);
const delayHtml = (t, s) => { const d = delayMin(t, s); return d > 0 ? ` <span class="late">+${d}</span>` : ''; };
const RAIL = /RAIL|SUBURBAN|SUBWAY|METRO/;
const distM = (a, b) => { const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) * r / 2), y = (b.lat - a.lat) * r; return 6371000 * Math.hypot(x, y); };
const platLbl = (m) => (RAIL.test(m) ? 'Gleis' : 'Steig');
const placeOk = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
const cleanPlace = (p) => (placeOk(p) || p?.me ? { name: String(p.name || '').slice(0, 120), lat: p.me ? null : +p.lat, lon: p.me ? null : +p.lon,
  ...(p.me ? { me: true } : {}), ...(typeof p.stopId === 'string' && p.stopId ? { stopId: p.stopId.slice(0, 120) } : {}), ...(Number.isInteger(p.stay) && p.stay >= 0 ? { stay: p.stay } : {}) } : null);

/**
 * ctx: { map, settings, toast, openPanel, closePanelId, isOpen(id), myPos(), posAge() = Alter des Standorts in ms, posAgo() = dasselbe als Text, goToTrip(tripId, line, modeName) }
 */
export function createRouting(ctx) {
  const { map, settings, toast } = ctx;
  const S = () => settings.get();
  // via = Zwischenstopps, editVia = gerade getippter Text dazu; null = noch leer bzw. unverändert
  const st = { from: { me: true, name: 'Mein Standort' }, to: null, via: [], editVia: [], when: 'now', time: '',
    res: null, midBusy: false, sel: null, loading: false, find: '', err: '', seq: 0, altSeq: 0, alt: null, pick: null };
  const layer = L.layerGroup().addTo(map), trail = createTrail(map, layer);
  const tripVeh = createTripVehicles({ onMove: (lat, lon) => { if (nav?.ride) passed(nav.ride, lat, lon); }, map, renderer: ctx.renderer, liveRenderer: ctx.liveRenderer, moving: ctx.mapMoving, onTap: (segs) => ctx.openVehicle(segs) });
  const isCar = () => S().routeMode !== 'pt';   // eigene Strecke (Auto, Fahrrad, zu Fuß) statt Bus & Bahn
  const car = createCar({ map, toast, glide: ctx.glide, mapMode: ctx.mapMode, showList: () => { setMode(car.mode()); ctx.openPanel('routeSheet'); }, closePanelId: ctx.closePanelId, myFix: ctx.myFix, startLocate: ctx.startLocate, heading: ctx.gpsHeading,
    symbolsHidden: ctx.symbolsHidden, setSymbolsHidden: ctx.setSymbolsHidden, camWarn: ctx.camWarn, setCamWarn: ctx.setCamWarn, askCamWarn: ctx.askCamWarn, keepScreenOn: ctx.keepScreenOn, driving: ctx.driving,
    cycleSound, voiceHelp: ctx.voiceHelp, parkCar: ctx.parkCar, carSpot: ctx.carSpot, parkedCar: ctx.parkedCar, openParked: ctx.openParked, vehicle: ctx.vehicle, unparkCar: ctx.unparkCar,
    addVia(p, k) { const l = st.via.filter(Boolean); if (l.length >= MAX_STOPS) { toast(`Höchstens ${MAX_STOPS} Zwischenstopps`); return; } l.splice(k, 0, { name: p.name, lat: p.lat, lon: p.lon }); setVias(l); st.res = null; search(); },
    symbol: (ll, glyph, color, size) => new IconMarker(ll, { renderer: ctx.renderer, size, glyph, color, interactive: false }),
    render: () => render(), isOpen: () => sheetOpen() && isCar(), beforeStart: () => { stopNav(true); hideResume(); ctx.closeSearch?.(); } });
  const inCar = () => !nav && (!car.running() || car.mode() === 'car');
  /** Sprache der Ansagen umschalten, auch mitten in einer Fahrt */
  function setLang(l) { setVoiceLang(l, inCar()); syncAlarm(); car.refresh(); ctx.voiceChanged(); }
  function setSound(art) { settings.set({ sound: art }); hush(); voiceRoute(inCar()); if (voiceOn()) voicePrepare(); syncAlarm(); ctx.voiceChanged(); }
  /** Knopf in der Leiste: Ansagen → Töne → stumm, mit kurzer Probe */
  function cycleSound() {
    setSound(nextSound()); const none = voiceOn() && !voiceAvail();
    toast(none ? `Keine ${langAdj()} Stimme auf dem Handy: Es kommen Signaltöne` : SOUND[soundMode()][2]);
    if (voiceOn()) say(onText(), true, 'turn'); else tone('turn');
  }
  const MODES = [['pt', 'train-front', 'Bus &amp; Bahn'], ['car', 'car', 'Auto'], ['bike', 'bike', 'Fahrrad'], ['foot', 'footprints', 'Zu Fuß']];
  const sheetOpen = () => !!document.getElementById('routeSheet')?.classList.contains('open');
  // Fahrrad-Einstellung (gespeichert): on = Rad einbeziehen; start/mid/end = wo; carry = nur Fahrten mit erlaubter Radmitnahme
  const bike = () => ({ on: false, start: true, mid: true, end: true, carry: false, ...(S().routeBike || {}) });
  const setBike = (k) => settings.set({ routeBike: { ...bike(), [k]: !bike()[k] } });
  const hasBike = (it) => it.legs.some((l) => l.mode === 'BIKE' && l.end - l.start >= 120000);
  const legKey = (it) => it.legs.filter((l) => l.transit).map((l) => (l.tripId || l.name) + '@' + l.start).join(',');
  const body = () => document.getElementById('routeBody');
  /** Start, Ziel, Stopps oder Wünsche geändert: Ergebnis weg, und was noch unterwegs ist, zählt nicht mehr */
  function drop() { st.seq++; st.altSeq++; Object.assign(st, { res: null, sel: null, alt: null, loading: false, midBusy: false, find: '', err: '' }); }

  // --------------------------------------------------------------- Orte
  function resolve(p) {
    if (!p) return null;
    if (p.me) { const m = ctx.myPos(); return m ? { lat: m.lat, lon: m.lon, name: 'Mein Standort' } : null; }
    return placeOk(p) ? p : null;
  }
  // Eingabefelder: from, to, via0 … via4
  const fieldOf = (id) => (id === 'rtFrom' ? 'from' : id === 'rtTo' ? 'to' : /^rtVia\d$/.test(id || '') ? 'via' + id[5] : '');
  const isVia = (w) => w.startsWith('via'), placeAt = (w) => (isVia(w) ? st.via[+w[3]] : st[w]), editAt = (w) => (isVia(w) ? st.editVia[+w[3]] : w === 'from' ? st.editFrom : st.editTo);
  // Bei einem anderen Zwischenstopp bleibt die gewählte Aufenthaltszeit
  const putPlace = (w, p) => { if (isVia(w)) { const i = +w[3], old = st.via[i]; st.via[i] = p && old?.stay != null && p.stay == null ? { ...p, stay: old.stay } : p; } else st[w] = p; };
  const putEdit = (w, v) => { if (isVia(w)) st.editVia[+w[3]] = v; else if (w === 'from') st.editFrom = v; else st.editTo = v; };
  const editing = () => st.editFrom != null || st.editTo != null || st.editVia.some((x) => x != null);
  const maxStops = () => (isCar() ? MAX_STOPS : PT_STOPS);
  const setVias = (list) => { st.via = list.slice(0, MAX_STOPS); st.editVia = st.via.map(() => null); };
  const label = (p) => (!p ? '' : p.me ? 'Mein Standort' : p.name || `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`);

  // --------------------------------------------------------------- Karte
  const legSpan = new WeakMap();   // Abschnitt → { r, a, b }: von Meter a bis b der gezeichneten Strecke
  // Laufende Fahrt: Abschnitt l ist bis zu diesem Punkt geschafft (ohne Punkt: er fängt gerade an, alles davor ist erledigt)
  function passed(l, lat, lon) {
    const s = legSpan.get(l); if (!s || !nav?.it.legs.includes(l)) return;
    let m = s.a; if (lat != null) { const p = project(s.r, lat, lon, Math.max(s.a, Math.min(s.b, nav.gone || 0) - 200), s.b); if (!p || p.off > 80) return; m = Math.min(s.b, Math.max(s.a, p.m)); }
    if (lat == null && nav.gone >= s.a && nav.gone <= s.b) return;
    trail.cut(s.r, m); nav.gone = trail.on(s.r) ? trail.at() : m;
  }
  function drawItin(it, fit = true) {
    if (!it && nav) it = nav.it;   // laufende Fahrt bleibt auf der Karte
    layer.clearLayers();
    if (!it) return;
    // Alle Abschnitte hintereinander als eine Strecke: So kann bei der laufenden Fahrt verschwinden, was hinter einem liegt
    const all = [], cum = [], r = { pts: all, cum }, lines = [];
    for (const l of it.legs) {
      const pts = l.pts.length > 1 ? l.pts : [[l.from.lat, l.from.lon], [l.to.lat, l.to.lon]].filter((x) => Number.isFinite(x[0]));
      if (pts.length < 2) continue;
      const a = all.length; for (const p of pts) { const q = all[all.length - 1]; cum.push(q ? cum[cum.length - 1] + distM({ lat: q[0], lon: q[1] }, { lat: p[0], lon: p[1] }) : 0); all.push(p); }
      const span = [cum[a], cum[cum.length - 1]]; legSpan.set(l, { r, a: span[0], b: span[1] });
      if (l.transit) {
        lines.push([...span, { color: '#000', weight: 8, opacity: 0.35 }], [...span, { color: l.color, weight: 5, opacity: 0.95 }]);
      } else {
        const neon = document.documentElement.dataset.style === 'neon';
        lines.push([...span, { color: l.mode === 'BIKE' ? (neon ? '#39FF88' : '#16a34a') : (neon ? '#2FE6F2' : '#64748b'), weight: 4, dashArray: l.mode === 'BIKE' ? '8 6' : '2 7', lineCap: 'round', opacity: 0.95 }]);
      }
    }
    trail.start(r, nav && nav.it === it ? nav.gone || 0 : 0); for (const [a, b, style] of lines) trail.add(a, b, style);
    // Ein-/Ausstiegshalte, Start und Ziel als richtige Symbole (passen sich dem Design an, z. B. Neon)
    const sym = (ll, glyph, color, size) => new IconMarker(ll, { renderer: ctx.renderer, size, glyph, color, interactive: false }).addTo(layer);
    const done = new Set();
    for (const l of it.legs.filter((x) => x.transit)) {
      for (const s of [l.from, l.to]) {
        if (!Number.isFinite(s.lat)) continue;
        const k = s.lat.toFixed(5) + ',' + s.lon.toFixed(5); if (done.has(k)) continue; done.add(k);
        sym([s.lat, s.lon], MODE_GLYPH[l.mode] || 'bus', l.color, 22);
      }
    }
    const a = it.legs[0].from, b = it.legs[it.legs.length - 1].to;
    if (Number.isFinite(a.lat)) sym([a.lat, a.lon], 'map-pin', '#16a34a', 30);
    if (Number.isFinite(b.lat)) sym([b.lat, b.lon], 'flag', '#dc2626', 30);
    for (const l of it.legs) for (const p of [...(l.thru || []), ...(l.stop ? [l.stop] : [])]) sym([p.lat, p.lon], 'map-pin', '#d97706', 28);
    if (fit && all.length > 1) map.fitBounds(L.latLngBounds(all), fitPad());
  }

  // --------------------------------------------------------------- Suche
  // Getippter, aber nicht ausgewählter Text: ersten Treffer der Ortssuche nehmen
  async function commitEdits() {
    for (const w of ['from', ...st.via.map((_, i) => 'via' + i), 'to']) {
      const txt = editAt(w);
      if (txt == null || txt.trim() === label(placeAt(w)).trim()) continue;
      if (txt.trim().length < 2) { putPlace(w, null); continue; }
      // Name eines eigenen Punkts genau getippt → diesen nehmen; sonst die Ortssuche, zuletzt ein ähnlich benannter Punkt
      const own = pins(txt);
      let x = own.find((q) => norm(q.name) === norm(txt)) || null;
      if (!x) { try { x = (await lookup(txt))[0]; } catch ($e) { oops($e); /* offline */ } }
      if (!x) x = own[0] || null;
      if (editAt(w) !== txt) continue;   // inzwischen weitergetippt
      if (x) putPlace(w, { name: x.name, lat: x.lat, lon: x.lon, ...(isVia(w) && x.stopId ? { stopId: x.stopId } : {}) });
      else { st.err = `„${txt.trim()}“ nicht gefunden`; continue; }   // Getipptes stehen lassen
      putEdit(w, null);
    }
  }
  // Liste zusammenführen: gleiche Fahrten nur einmal; Rad-Variante nur, wenn sie wirklich Zeit spart
  function mergeItins(list) {
    const arr = st.when === 'arr';
    const best = new Map();
    for (const it of list) {
      it.bike = hasBike(it);
      const k = legKey(it) || 'direct:' + it.legs.map((l) => l.mode).join();
      const o = best.get(k);
      if (!o) { best.set(k, it); continue; }
      // gleiche Fahrten: ohne Rad bevorzugen, außer das Rad bringt ≥ 2 min
      const gain = (x, y) => (arr ? x.start - y.start : y.end - x.end);
      if (o.bike && !it.bike ? gain(o, it) < 120000 : it.bike && !o.bike ? gain(it, o) >= 120000 : gain(it, o) > 0) best.set(k, it);
    }
    const out = [...best.values()];
    out.sort(arr ? (a, b) => a.start - b.start || a.end - b.end : (a, b) => a.end - b.end || a.start - b.start);
    // Vergleich mit der besten Verbindung ohne Rad
    const plain = out.filter((x) => !x.bike);
    const ref = plain.length ? (arr ? Math.max(...plain.map((x) => x.start)) : Math.min(...plain.map((x) => x.end))) : null;
    for (const it of out) it.gain = it.bike && ref != null ? Math.round((arr ? it.start - ref : ref - it.end) / 60000) : null;
    // Rad-Varianten nur zeigen, wenn sie Zeit sparen; reine Radfahrt als Vergleichswert merken
    const only = out.find((x) => x.bike && x.legs.every((l) => l.mode === 'BIKE' || l.mode === 'WALK'));
    if (only) st.bikeOnly = only.end - only.start;
    // reiner Fußweg nur, wenn er mit den Verbindungen mithalten kann
    const tEnd = Math.min(...out.filter((x) => x.legs.some((l) => l.transit)).map((x) => x.end));
    return tidy(out.filter((x) => (!x.bike || ref == null || x.gain >= 1) && (x.bike || x.legs.some((l) => l.transit) || x.end <= tEnd)), { arr, time: st.at }).slice(0, 150);
  }
  /** Nach der Suche: Liegt die empfohlene Verbindung unter dem sichtbaren Bereich, dorthin rollen („Ankunft“: Sie steht weit unten) */
  function showBest() {
    const el = body(), c = el?.querySelector('.rt-tag.best')?.closest('.rt-it'); if (!c || !sheetOpen()) return;
    const a = c.getBoundingClientRect(), v = el.getBoundingClientRect(), d = a.bottom - v.bottom + 12;
    if (d > 0) el.scrollBy({ top: Math.min(d, a.top - v.top - 8), behavior: 'smooth' });
  }
  async function search(cursor, dir) {
    if (!cursor) { clearTimeout(retimeT); noSugg(); const ae = document.activeElement; if (fieldOf(ae?.id)) ae.blur(); }   // Tastatur zu, das Ergebnis soll zu sehen sein
    if (!cursor && editing()) {   // Getipptes erst nachschlagen; bei langsamem Netz soll man sehen, dass gesucht wird
      const w = ++st.seq, typed = ['from', ...st.via.map((_, i) => 'via' + i), 'to'].filter((q) => editAt(q)?.trim().length > 1 && editAt(q).trim() !== label(placeAt(q)).trim());
      Object.assign(st, { err: '', loading: true, find: typed.map((q) => `„${editAt(q).trim()}“`).join(' und ') }); render(); await commitEdits();
      if (w !== st.seq) return; st.loading = false; st.find = ''; if (st.err) { render(); return; }
    }
    let from = resolve(st.from);
    const to = resolve(st.to);
    const old = () => !cursor && ctx.posAge() > 120000;
    if (st.from?.me && to && (!from || old())) {   // Standort noch aus oder von vorhin: einschalten und kurz warten
      const w = ++st.seq, end = Date.now() + (from ? 5000 : 12000); st.err = ''; st.loading = true; ctx.startLocate(); render();
      while (Date.now() < end && (!from || old())) { await new Promise((r) => { setTimeout(r, 100); }); if (w !== st.seq) return; from = resolve(st.from); }
      st.loading = false; if (from && old()) toast(`Start ist dein letzter Standort (${ctx.posAgo()}), der neue ist noch nicht da`);
    }
    if (!from) { st.err = st.from?.me ? 'Standort unbekannt – Standort einschalten oder einen Start eingeben' : 'Bitte einen Start wählen'; render(); return; }
    if (!to) { st.err = 'Bitte ein Ziel wählen'; render(); return; }
    if (isCar()) {
      st.err = ''; setVias(st.via.filter(Boolean));   // leere Zeilen weg
      return car.search(from, to, !!st.from?.me, S().routeMode, null, st.via.map((p) => ({ name: label(p), ...resolve(p) })));
    }
    setVias(st.via.filter(Boolean));
    if (st.via.length > PT_STOPS) { st.err = `Bei Bus & Bahn sind höchstens ${PT_STOPS} Zwischenstopps möglich`; render(); return; }
    const seq = ++st.seq, via = st.via.map((p) => ({ ...p, name: label(p), stay: stayMin(p) }));
    st.loading = true; st.err = ''; st.alt = null; st.midBusy = false;
    if (!cursor) { st.res = null; st.sel = null; drawItin(null); }
    render();
    const time = st.when === 'now' ? null : Date.parse(st.time);
    if (!cursor) st.at = Number.isFinite(time) ? time : Date.now();   // darauf bezieht sich „Empfohlen“, auch nach „Früher“
    const B = bike();
    const base = { from, to, time: Number.isFinite(time) ? time : null, arriveBy: st.when === 'arr' };
    const withBike = B.on && (B.start || B.end || B.mid);
    try {
      // ohne Rad und (wenn gewünscht) mit Rad parallel suchen, dann vergleichen
      if (via.length) {
        // Mit Zwischenstopps: „Später“ sucht ab der letzten Abfahrt weiter, „Früher“ bis zur ersten Ankunft
        const q = { ...base, via, ...(cursor ? { time: cursor.time, arriveBy: dir === 'earlier' } : {}) }, two = B.on && (B.start || B.end);
        const [x, y] = await Promise.all([planVia({ ...q, bike: { carry: B.on && B.carry } }), two ? planVia({ ...q, bike: { pre: B.start, post: B.end, direct: true, carry: B.carry } }).catch(($e) => (oops($e), null)) : null]);
        if (seq !== st.seq) return;
        const all = mergeItins([...(cursor && st.res ? st.res.itins : []), ...x.itins, ...(y?.itins || [])]);
        if (!cursor) st.bikeOnly = null;
        st.res = { itins: all, earlier: all.length ? { time: Math.min(...all.map((q2) => q2.end)) - 60000 } : null, later: all.length ? { time: Math.max(...all.map((q2) => q2.start)) + 60000 } : null, bike: two };
        if (!all.length) st.err = 'Keine Verbindung über diese Zwischenstopps gefunden. Vielleicht hilft eine andere Zeit oder ein kürzerer Aufenthalt.';
        st.loading = false; render(); return;
      }
      const had = cursor ? st.res?.P : null, P = await ptSearch({ from, to, time: base.time, arriveBy: base.arriveBy, carry: B.on && B.carry, bike: withBike ? { pre: B.start, post: B.end, direct: true, carry: B.carry } : null }, had, had ? dir : '');
      if (seq !== st.seq) return;
      if (!cursor) st.bikeOnly = null;
      st.res = { itins: mergeItins(P.itins), earlier: P.earlier, later: P.later, bike: withBike, P };
      if (!st.res.itins.length) st.err = B.on && B.carry ? 'Keine Verbindung gefunden, bei der das Fahrrad laut Fahrplan mitfahren darf. Ohne „Nur mit Radmitnahme“ erneut suchen?' : 'Keine Verbindung gefunden.';
    } catch (e) { oops(e); if (seq === st.seq) st.err = 'Verbindungssuche nicht möglich: ' + e.message; }
    if (seq !== st.seq) return;
    st.loading = false;
    render(); if (!cursor) showBest();
    if (withBike && B.mid && !cursor && st.res?.itins.length) bikeFromTransfers(seq, to);
  }

  // Rad ab einem Umstieg: aussteigen und weiter mit dem Rad (direkt zum Ziel oder zu einem schnelleren Anschluss),
  // statt auf den Anschluss zu warten. Höchstens 4 Zusatzanfragen (Fair Use), je 2 gleichzeitig.
  async function bikeFromTransfers(seq, to) {
    const B = bike();
    const cands = [];
    for (const it of st.res.itins.filter((x) => x.transfers >= 1).slice(0, 3)) {
      const tr = it.legs.map((l, i) => [l, i]).filter(([l]) => l.transit);
      for (const [l, i] of tr.slice(0, -1).slice(0, 2)) {
        if (!Number.isFinite(l.to.lat) || cands.some((c) => c.l.to.stopId === l.to.stopId && Math.abs(c.l.end - l.end) < 60000)) continue;
        cands.push({ it, l, i });
      }
    }
    if (!cands.length) return;
    st.midBusy = true; render();
    const found = [];
    const run = async (c) => {
      try {
        const r = await fetchPlan({ from: { lat: c.l.to.lat, lon: c.l.to.lon, stopId: c.l.to.stopId || undefined }, to, time: c.l.end + 60000,
          bike: { pre: true, post: B.end, direct: true, carry: B.carry }, n: 4 });
        for (const x of r.itins) {
          if (!hasBike(x)) continue;
          const legs = [...c.it.legs.slice(0, c.i + 1), ...x.legs];
          const n = { start: legs[0].start, end: legs[legs.length - 1].end, legs, transfers: Math.max(0, legs.filter((q) => q.transit).length - 1), viaBike: true };
          if (n.end < c.it.end - 120000) found.push(n);
        }
      } catch ($e) { oops($e); /* einzelne Anfrage egal */ }
    };
    for (let k = 0; k < Math.min(cands.length, 4); k += 2) { await Promise.all(cands.slice(k, k + 2).map(run)); if (seq !== st.seq) return; }
    st.midBusy = false;
    if (found.length && st.res) { st.res.P?.pool.push(...found.map((x) => Object.assign(x, { keep: true }))); st.res.itins = mergeItins([...st.res.itins, ...found]); }
    render();
  }

  // Andere Anschlüsse ab einem Umstiegshalt (mit Echtzeit) – sortiert nach Ankunft am Ziel
  async function loadAlternatives(i) {
    const it = st.sel; if (!it) return;
    const prev = it.legs[i], rest = stopsLeft(it.legs, i + 1); const to = it.legs[it.legs.length - 1].to;
    const seq = ++st.altSeq;
    st.alt = { i, loading: true, list: [] }; render();
    try {
      const from = { lat: prev.to.lat, lon: prev.to.lon, stopId: prev.to.stopId || undefined };
      // „Rad beim Umsteigen“: vom Umstiegshalt auch mit dem Rad (z. B. Leihrad) zu anderen Haltestellen
      const B = bike();
      const r = await planVia({ from, via: rest, to: { lat: to.lat, lon: to.lon }, time: prev.end + (prev.stop ? stayMin(prev.stop) * 60000 : 0), bike: B.on ? { pre: B.mid, post: B.end, direct: B.mid, carry: B.carry } : {}, n: 8 });
      if (seq !== st.altSeq || st.sel !== it) return;
      const curEnd = it.end;
      const curTrip = it.legs.find((l, k) => k > i && l.transit)?.tripId;
      st.alt = { i, loading: false, list: r.itins.filter((x) => x.legs.some((l) => l.transit) || hasBike(x)).slice(0, 10)
        .map((x) => ({ x, faster: x.end < curEnd - 30000, cur: !!curTrip && x.legs.find((l) => l.transit)?.tripId === curTrip })) };
      st.alt.list.sort((a, b) => a.x.end - b.x.end || a.x.start - b.x.start);
    } catch (e) { oops(e); if (seq !== st.altSeq || st.sel !== it) return; st.alt = { i, loading: false, list: [], err: e.message }; }
    render();
  }
  function takeAlternative(k) {
    const it = st.sel, a = st.alt?.list[k]; if (!it || !a) return;
    const legs = [...it.legs.slice(0, st.alt.i + 1), ...a.x.legs];
    const n = { start: legs[0].start, end: legs[legs.length - 1].end, legs, transfers: transfersOf(legs), custom: true };
    n.bike = hasBike(n);
    if (nav && (nav.it === it || nav.src === it)) {   // unterwegs: Die laufende Fahrt geht damit weiter
      const z = legs[legs.length - 1].to; if (z.name === 'END' || !z.name) z.name = nav.it.legs[nav.it.legs.length - 1].to.name;
      for (const l of a.x.legs) if (l.from.name === 'START') l.from.name = it.legs[st.alt.i].to.name;
      st.alt = null; Object.assign(nav.rp, { offer: null, bad: null, near: null, note: '' });
      switchTrip(nav, n, `Anschluss übernommen – an ${fmtT(n.end)}`); return;
    }
    st.sel = n; st.alt = null; drawItin(n); render();
    toast('Anschluss übernommen');
  }

  // --------------------------------------------------------------- Fähren bei Bus & Bahn: Name, Zeiten, Preis
  const midOf = (l) => { const p = l.pts?.length > 2 ? l.pts[l.pts.length >> 1] : [(l.from.lat + l.to.lat) / 2, (l.from.lon + l.to.lon) / 2]; return { lat: p[0], lon: p[1] }; };
  async function loadFerryLegs(it) {
    const F = it.legs.filter((l) => l.mode === 'FERRY' && l.ferry === undefined && Number.isFinite(l.from.lat) && Number.isFinite(l.to.lat)); if (!F.length) return;
    for (const l of F) l.ferry = 0;   // wird geholt
    let got = null; try { got = await ferryInfo(F.map((l) => ({ ...midOf(l), name: l.agency || l.name, a: [l.from.lat, l.from.lon], b: [l.to.lat, l.to.lon] })), null); } catch ($e) { oops($e); /* Kartendienst gestört */ }
    F.forEach((l, k) => { l.ferry = got?.[k] || null; }); if (st.sel === it) render();
  }
  function ferryLeg(it, i) {
    const l = it.legs[i], m = midOf(l), bikes = bikeAfter(it, i); if (l.mode !== 'FERRY') return '';
    return ferryRow({ name: l.agency || l.name, i: l.ferry ? { ...l.ferry, oh: '', every: 0, season: 0 } : null, wait: !l.ferry && l.ferry !== null, lat: m.lat, lon: m.lon, mode: bikes ? 'bike' : 'foot', agency: l.agency, min: (l.end - l.start) / 60000, at: l.start }) + ferryNote;
  }
  /** Kurz in der Liste: „Fähre 2,00 €“, sobald der Preis bekannt ist */
  const ferryTag = (it) => it.legs.filter((l) => l.mode === 'FERRY').map((l) => { const m = midOf(l), s = priceShort(priceOf(l.ferry || null, m.lat, m.lon, 'foot', l.agency)); return s ? `<small class="muted">${ic('ship', 'ic sm')} Fähre ${esc(s)}${s === 'kostenlos' ? '' : ' pro Person'}</small>` : ''; }).join('');

  // --------------------------------------------------------------- gespeicherte Strecken
  const routes = () => S().routes || [];
  function saveRoute() {
    if (!st.from || !st.to) { toast('Erst Start und Ziel wählen'); return; }
    const f = cleanPlace(st.from), t = cleanPlace(st.to), via = st.via.map(cleanPlace).filter(Boolean); if (!f || !t) return;
    const key = (p) => (p.me ? 'me' : `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`), all = (r) => [r.from, ...(r.via || []), r.to].map(key).join('|') + (r.via || []).map((p) => `~${p.stay ?? ''}`).join('');
    if (routes().some((r) => all(r) === all({ from: f, via, to: t }))) { toast('Strecke ist schon gespeichert'); return; }
    if (routes().length >= 30) { toast('Höchstens 30 Strecken'); return; }
    settings.set({ routes: [...routes(), { id: Date.now().toString(36), from: f, to: t, ...(via.length ? { via } : {}) }] });
    toast('Strecke gespeichert (ohne Zeit)'); render();
  }

  // --------------------------------------------------------------- Anzeige
  function legBadge(l) {
    if (!l.transit) return `<span class="rt-walk">${ic(l.mode === 'BIKE' ? 'bike' : 'footprints', 'ic sm')}${mins(l.end - l.start)}</span>`;
    return `<span class="ln" style="background:${esc(l.color)};color:${esc(l.textColor)}">${esc(l.name || modeInfo(l.mode)[0])}</span>`;
  }
  const TAGS = { best: 'Empfohlen', get fast() { return st.when === 'arr' ? 'Fährt am spätesten' : 'Am schnellsten da'; }, few: 'Wenigste Umstiege' };
  /** „Knapper Umstieg: 2 min in …“, wenn man einen Anschluss leicht verpasst und dann länger wartet */
  function tightHtml(it) {
    const T = (it.changes || []).filter((c) => c.tight), at = (c) => esc(it.legs[c.at].from.name.replace(/ \([^()]*\)$/, '')), m = (c) => mins(c.gap * 60000); if (!T.length) return '';
    const w = Math.round(T[0].walk), txt = T.length > 1 ? `${T.length} knappe Umstiege: ${T.slice(0, 3).map((c) => `${at(c)} (${m(c)} min)`).join(', ')}` : `Knapper Umstieg in ${at(T[0])}: ${m(T[0])} min${w >= 1 ? `, davon ${w} min Weg` : ''}`;
    return `<small class="rt-tight">${ic('triangle-alert', 'ic sm')}<span>${txt}</span></small>`;
  }
  function itinCard(it, i) {
    const first = it.legs.find((l) => l.transit);
    const d = first ? delayMin(first.start, first.sStart) : 0;
    const cancelled = it.legs.some((l) => l.cancelled);
    return `<button class="rt-it${cancelled ? ' x' : ''}" data-rt-it="${i}">
      <div class="rt-it-t"><b>${fmtT(it.start)} – ${fmtT(it.end)}</b><span>${fmtDur(it.end - it.start)} · ${it.transfers ? it.transfers + (it.transfers === 1 ? ' Umstieg' : ' Umstiege') : 'direkt'}</span></div>${TAGS[it.tag] ? `<span class="rt-tag ${it.tag}">${TAGS[it.tag]}</span>` : ''}
      <div class="rt-legs">${it.legs.flatMap((l, k, all) => [...(l.transit || mins(l.end - l.start) >= 2 ? [legBadge(l)] : []), ...(l.stop ? [`<span class="rt-walk rt-halt">${ic('map-pin', 'ic sm')}${fmtDur(Math.max(0, (all[k + 1]?.start ?? l.end) - l.end))}</span>`] : [])]).join('<span class="rt-arr">›</span>')}</div>
      ${it.bike && it.gain >= 1 ? `<small class="rt-gain plus">${ic('bike', 'ic sm')} mit Rad ${it.gain} min ${st.when === 'arr' ? 'später los' : 'früher am Ziel'} als ohne Rad</small>` : ''}
      ${first ? `<small class="muted">ab ${esc(first.from.name)}${first.from.track ? ` · ${platLbl(first.mode)} ${esc(first.from.track)}` : ''}${d > 0 ? ` · <span class="late">+${d} min</span>` : first.realTime ? ' · <span class="ontime">pünktlich</span>' : ''}${cancelled ? ' · <span class="late">fällt (teilweise) aus</span>' : ''}</small>` : ''}${tightHtml(it)}${ferryTag(it)}
    </button>`;
  }
  // fährt man nach dieser Fahrt noch Rad? (dann muss das Rad mit – oder ein Leihrad)
  const bikeAfter = (it, i) => it.legs.some((l, k) => k > i && l.mode === 'BIKE' && l.end - l.start >= 120000) && it.legs.slice(0, i).some((l) => l.mode === 'BIKE' && l.end - l.start >= 120000);
  /** Zeile „Zwischenstopp“ nach Abschnitt i */
  function haltHtml(it, i) {
    const l = it.legs[i], nx = it.legs[i + 1], tr = it.legs.find((x, k) => k > i && x.transit); if (!nx) return '';
    const t = Math.max(0, nx.start - l.end);
    return `<div class="rt-transfer rt-stay">${ic('map-pin', 'ic sm')}<span><b>${esc(l.stop.name)}</b><small>Zwischenstopp ${fmtT(l.end)} – ${fmtT(nx.start)} · ${fmtDur(t)} Aufenthalt${t < stayMin(l.stop) * 60000 - 60000 ? ' <span class="late">(kürzer als geplant)</span>' : ''}</small></span>
      ${tr ? `<button class="chipbtn" data-rt-alt="${i}">${ic('clock', 'ic sm')} Andere Weiterfahrt</button>` : ''}</div>${altsHtml(it, i)}`;
  }
  /** Aufgeklappte Liste anderer Anschlüsse nach Abschnitt i */
  function altsHtml(it, i) {
    if (!st.alt || st.alt.i !== i) return '';
    const l = it.legs[i]; let h = '<div class="rt-alts">';
      if (st.alt.loading) h += '<div class="muted"><span class="spinner"></span>Suche Anschlüsse mit Echtzeit …</div>';
      else if (st.alt.err) h += `<div class="muted">Nicht verfügbar: ${esc(st.alt.err)}</div>`;
      else if (!st.alt.list.length) h += '<div class="muted">Keine anderen Anschlüsse gefunden.</div>';
      else {
        h += `<small class="muted">Ab ${esc(l.stop?.name || l.to.name)} (${l.stop ? `frühestens ${fmtT(l.end + stayMin(l.stop) * 60000)}` : `Ankunft ${fmtT(l.end)}`}), sortiert nach Ankunft am Ziel. Verspätungen sind berücksichtigt.</small>`;
        h += st.alt.list.map(({ x, faster, cur }, k) => {
          const f = x.legs.find((q) => q.transit);
          if (!f) return `<button class="rt-alt${faster ? ' fast' : ''}" data-rt-take="${k}"><span class="rt-walk">${ic('bike', 'ic sm')}${mins(x.end - x.start)} min Rad direkt zum Ziel</span><span class="d">an ${fmtT(x.end)}${faster ? ` · ${mins(it.end - x.end)} min früher` : x.end > it.end + 30000 ? ` · ${mins(x.end - it.end)} min später` : ' · gleich schnell'}</span></button>`;
          const pre = x.legs[0] !== f && x.legs[0].mode === 'BIKE' ? `<span class="rt-walk">${ic('bike', 'ic sm')}${mins(x.legs[0].end - x.legs[0].start)} min zu ${esc(f.from.name)}</span>` : '';
          return `<button class="rt-alt${faster ? ' fast' : ''}${cur ? ' cur' : ''}" data-rt-take="${k}">${pre}<span class="t">${fmtT(f.start)}${delayHtml(f.start, f.sStart)}</span>${legBadge(f)}${f.headsign ? `<small>→ ${esc(f.headsign)}</small>` : ''}<span class="d">an ${fmtT(x.end)}${cur ? ' · deine Verbindung' : faster ? ` · ${mins(it.end - x.end)} min früher` : x.end > it.end + 30000 ? ` · ${mins(x.end - it.end)} min später` : ' · gleich schnell'}</span>${f.from.track ? `<small>${platLbl(f.mode)} ${esc(f.from.track)}</small>` : ''}</button>`;
        }).join('');
      }
    return h + '</div>';
  }
  function itinDetail(it) {
    loadFerryLegs(it);
    const running = nav && (nav.src === it || nav.it === it);
    let h = `<div class="rt-detail-top"><button class="btn ghost rt-back" data-rt-back>${ic('arrow-left', 'ic sm')} Alle Verbindungen</button>
      ${running ? `<button class="btn danger" data-nav-stop>${ic('x', 'ic sm')} Stopp</button>` : it.end > Date.now() ? `<button class="btn primary" data-nav-start>${ic('navigation', 'ic sm')} Starten</button>` : ''}</div>
      <div class="rt-sum"><b>${fmtT(it.start)} – ${fmtT(it.end)}</b> · ${fmtDur(it.end - it.start)} · ${it.transfers ? it.transfers + (it.transfers === 1 ? ' Umstieg' : ' Umstiege') : 'direkt'}${new Date(it.start).toDateString() !== new Date().toDateString() ? ` · ${D_FMT.format(new Date(it.start))}` : ''}</div>
      ${it.bike && it.gain >= 1 ? `<div class="rt-gain plus">${ic('bike', 'ic sm')} Mit dem Rad ${it.gain} min ${st.when === 'arr' ? 'später los' : 'früher am Ziel'} als mit der schnellsten Verbindung ohne Rad</div>` : ''}<div class="rt-tl">`;
    it.legs.forEach((l, i) => {
      if (!l.transit) {
        if (l.end - l.start >= 30000) h += `<div class="rt-step walk">${ic(l.mode === 'BIKE' ? 'bike' : 'footprints', 'ic sm')} ${mins(l.end - l.start)} min ${l.mode === 'BIKE' ? 'Rad' : 'Fußweg'}${l.dist ? ` (${fmtKm(l.dist)})` : ''}</div>`;
        if (l.stop) h += haltHtml(it, i);
        return;
      }
      const lbl = platLbl(l.mode);
      h += `<div class="rt-leg" style="--c:${esc(l.color)}">
        <div class="rt-stop"><span class="t">${fmtT(l.start)}${delayHtml(l.start, l.sStart)}</span><b>${esc(l.from.name)}</b>${l.from.track ? `<span class="plat">${lbl} ${esc(l.from.track)}${l.from.sTrack && l.from.sTrack !== l.from.track ? ` <s>${esc(l.from.sTrack)}</s>` : ''}</span>` : ''}</div>
        <div class="rt-ride">${ic(MODE_GLYPH[l.mode] || 'bus', 'ic sm')} ${legBadge(l)} ${l.headsign ? `→ ${esc(l.headsign)}` : ''}${l.cancelled ? ' <span class="late">fällt aus</span>' : ''}
          ${l.stops.length ? `<details class="stops"><summary>${l.stops.length} ${l.stops.length === 1 ? 'Halt' : 'Halte'} · ${mins(l.end - l.start)} min</summary><table class="kv">${l.stops.map((s) => `<tr><td>${fmtT(s.dep ?? s.arr)}</td><td>${esc(s.name)}</td></tr>`).join('')}</table></details>` : `<small class="muted"> · ${mins(l.end - l.start)} min</small>`}
          ${l.thru?.some((x) => x.at < l.end) ? `<small class="muted">fährt über ${esc(l.thru.filter((x) => x.at < l.end).map((x) => x.name).join(', '))}</small>` : ''}
          ${l.tripId ? `<button class="linkbtn" data-rt-trip="${i}">Fahrzeug auf der Karte</button>` : ''}
          ${l.bikes === false && bikeAfter(it, i) ? '<small class="late">Radmitnahme laut Fahrplan nicht erlaubt – Rad abstellen, ggf. Leihrad nehmen</small>' : l.bikes === true && bikeAfter(it, i) ? '<small class="ontime">Radmitnahme erlaubt</small>' : ''}</div>
        ${ferryLeg(it, i)}<div class="rt-stop"><span class="t">${fmtT(l.end)}${delayHtml(l.end, l.sEnd)}</span><b>${esc(l.to.name)}</b>${l.to.track ? `<span class="plat">${lbl} ${esc(l.to.track)}${l.to.sTrack && l.to.sTrack !== l.to.track ? ` <s>${esc(l.to.sTrack)}</s>` : ''}</span>` : ''}</div>
      </div>`;
      // Umstieg zum nächsten Verkehrsmittel
      const nextI = it.legs.findIndex((x, k) => k > i && x.transit);
      if (l.stop) h += haltHtml(it, i);
      else if (nextI > 0 && !stopBetween(it.legs, i, nextI)) {
        const nx = it.legs[nextI], gap = mins(nx.start - l.end);
        const tight = it.changes ? !!it.changes.find((c) => c.at === nextI)?.tight : gap < 3;
        h += `<div class="rt-transfer${tight ? ' tight' : ''}">${ic('arrow-up-down', 'ic sm')} Umstieg: ${gap} min${tight ? ' – knapp' : ''}
          <button class="chipbtn" data-rt-alt="${i}">${ic('clock', 'ic sm')} Andere Anschlüsse ab hier</button></div>`;
        h += altsHtml(it, i);
      }
    });
    h += '</div>';
    // Fahrkarte für die Fahrt
    const cuts = [-1, ...it.legs.map((l, k) => (l.stop ? k : -1)).filter((k) => k >= 0), it.legs.length - 1];
    for (let c = 1; c < cuts.length; c++) {
      const tr = it.legs.slice(cuts[c - 1] + 1, cuts[c] + 1).filter((l) => l.transit); if (!tr.length) continue;
      const main = tr.reduce((a, b) => ((b.end - b.start) > (a.end - a.start) ? b : a));
      const anyLong = tr.find((l) => /HIGHSPEED|LONG_DISTANCE|NIGHT/.test(l.mode));
      const opts = ticketOptions({ mode: (anyLong || main).mode, agency: main.agency, id: main.tripId, lat: tr[0].from.lat, lon: tr[0].from.lon,
        from: { name: tr[0].from.name, lat: tr[0].from.lat, lon: tr[0].from.lon }, to: { name: tr[tr.length - 1].to.name, lat: tr[tr.length - 1].to.lat, lon: tr[tr.length - 1].to.lon }, when: tr[0].start });
      if (tr.some((l) => l.mode === 'FERRY' && !LOCAL_OP.test(l.agency || ''))) for (const o of opts) if (/^Deutschlandticket/.test(o.label)) { o.label = 'Deutschlandticket: Fähre extra prüfen'; o.sub = 'Gilt in Bus, Tram, U-/S-Bahn und Regionalzügen. Ob es auch auf dieser Fähre gilt, sagt der Betreiber'; }
      if (opts.length) h += `<div class="section">${ic('ticket', 'ic sm')} Fahrkarte${cuts.length > 2 ? ` bis ${esc(tr[tr.length - 1].to.name)}` : ''}</div><div class="tickets">${opts.map((o) => o.url ? `<button class="btn ticket" data-ext="${esc(o.url)}"><b>${esc(o.label)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</button>` : `<div class="ticket note"><b>${esc(o.label)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</div>`).join('')}</div>`;
    }
    return h + '<div class="src">Quelle: Transitous (Fahrpläne + Echtzeit). Fußwege und Radstrecken: OpenStreetMap.</div>';
  }

  /** Andere Wünsche an die Strecke: neu suchen, wenn Start und Ziel schon stehen */
  function again() { drop(); drawItin(null); car.clear(); render(); if (st.from && st.to && !st.via.includes(null)) search(); }
  // Hauptknopf: „starten“ nur, wenn die Strecke zum eingetippten Text gehört
  function actHtml() {
    const C = isCar(), icon = S().routeMode === 'car' ? rideIcon() : MODES.find((x) => x[0] === S().routeMode)[1];
    return `${C && car.ready() && !editing() ? `<button class="btn primary" data-car-start>${ic('navigation', 'ic sm')} Zielführung starten</button>` : `<button class="btn primary" data-rt-go>${ic(C ? icon : 'route', 'ic sm')} ${C ? 'Strecke berechnen' : 'Verbindungen suchen'}</button>`}<button class="btn" data-rt-save>${ic('star', 'ic sm')} Strecke merken</button>`;
  }
  function render() {
    const el = body(); if (!el) return;
    const keep = document.activeElement && el.contains(document.activeElement) ? document.activeElement.id : '';
    const caret = keep && document.activeElement.selectionStart;
    const nowIn = st.time || localInput(Date.now() + 10 * 60000);
    const B = bike();
    const C = isCar();
    if (C) st.sel = null;
    if (C && car.running()) { el.innerHTML = car.html(); el.__form = ''; return; }
    const modes = `<div class="seg rt-mode">${MODES.map(([v, g, t]) => `<button data-rt-mode="${v}" class="${v === S().routeMode ? 'on' : ''}" aria-pressed="${v === S().routeMode}">${ic(v === 'car' ? rideIcon() : g, 'ic sm')}<span>${v === 'car' ? rideNoun() : t}</span></button>`).join('')}</div>`;
    let h = st.sel ? `<div class="rt-compact"><span class="rt-dot a"></span><b>${esc(label(st.from))}</b><span class="rt-arr">→</span>${st.sel.legs.flatMap((l) => [...(l.thru || []), ...(l.stop ? [l.stop] : [])]).map((p) => `<span class="rt-dot c"></span><span>${esc(p.name)}</span><span class="rt-arr">→</span>`).join('')}<span class="rt-dot b"></span><b>${esc(label(st.to))}</b></div>` : `${modes}<div class="rt-form">
      <div class="rt-row"><span class="rt-dot a"></span><input id="rtFrom" type="search" placeholder="Start" value="${esc(st.editFrom ?? label(st.from))}" autocomplete="off" enterkeyhint="search" maxlength="120">
        <button class="iconbtn sm" data-rt-me aria-label="Mein Standort als Start">${ic('navigation')}</button></div>
      ${st.via.map((p, i) => `<div class="rt-row"><span class="rt-dot c"></span><input id="rtVia${i}" type="search" placeholder="Zwischenstopp" aria-label="Zwischenstopp ${i + 1}" value="${esc(st.editVia[i] ?? label(p))}" autocomplete="off" enterkeyhint="search" maxlength="120">
        ${i ? `<button class="iconbtn sm" data-rt-via-up="${i}" aria-label="Zwischenstopp nach oben">${ic('arrow-up')}</button>` : ''}<button class="iconbtn sm" data-rt-via-del="${i}" aria-label="Zwischenstopp entfernen">${ic('x')}</button></div>${!C && p ? `<label class="rt-stayrow">Aufenthalt <select data-rt-stay="${i}" aria-label="Aufenthalt am Zwischenstopp ${i + 1}">${[...new Set([...STAYS, stayMin(p)])].sort((a, b) => a - b).map((m) => `<option value="${m}"${m === stayMin(p) ? ' selected' : ''}>${m ? stayTxt(m) : 'nur durchfahren'}</option>`).join('')}</select></label>` : ''}`).join('')}
      <div class="rt-row"><span class="rt-dot b"></span><input id="rtTo" type="search" placeholder="Ziel" value="${esc(st.editTo ?? label(st.to))}" autocomplete="off" enterkeyhint="search" maxlength="120">
        <button class="iconbtn sm" data-rt-swap aria-label="Start und Ziel tauschen">${ic('arrow-up-down')}</button></div>
      <div id="rtSugg" class="rt-sugg"></div>
      ${st.to || st.editTo ? '' : `<div class="rt-bike">${Object.entries(BASES).map(([k, b]) => { const p = baseOf(S().pins, k); return `<button class="chipbtn" data-rt-base="${k}">${ic(p?.icon || b.icon, 'ic sm')} ${p ? esc(p.name || b.name) : `${b.name} festlegen`}</button>`; }).join('')}</div>`}
      <div class="rt-bike">${st.via.length < maxStops() && !st.via.includes(null) ? `<button class="chipbtn" data-rt-via-add>${ic('plus', 'ic sm')} Zwischenstopp</button>` : ''}<button class="chipbtn${S().ferries ? ' on' : ''}" data-rt-ferry aria-pressed="${!!S().ferries}">${ic('ship', 'ic sm')} ${S().ferries ? 'Fähren erlaubt' : 'Ohne Fähren'}</button>${S().routeMode === 'car' ? rideChip() : ''}</div>${S().routeMode === 'car' ? rideBox() : ''}${C ? '' : `<div class="seg" data-rt-when>${[['now', 'Jetzt'], ['dep', 'Abfahrt'], ['arr', 'Ankunft']].map(([v, t]) => `<button data-v="${v}" class="${st.when === v ? 'on' : ''}">${t}</button>`).join('')}</div>
      ${st.when !== 'now' ? `<input id="rtTime" type="datetime-local" value="${esc(nowIn)}">` : ''}
      <div class="rt-bike"><button class="chipbtn${B.on ? ' on' : ''}" data-rt-bike="on">${ic('bike', 'ic sm')} Fahrrad einbeziehen</button>
        ${B.on ? `<span class="rt-bike-where">${[['start', 'am Anfang'], ['mid', 'ab Umstiegen'], ['end', 'am Ende'], ['carry', 'nur mit Radmitnahme']].map(([k, t]) => `<button class="chipbtn sm${B[k] ? ' on' : ''}" data-rt-bike="${k}">${t}</button>`).join('')}</span>` : ''}</div>
      ${B.on ? `<small class="muted">Sucht mit und ohne Rad und vergleicht: Rad statt Fußweg oder Bus zum ersten Halt, vom letzten Halt zum Ziel und ab Umstiegen (aussteigen und den Rest radeln, statt auf den Anschluss zu warten) – je bis 45 min Rad. Verbindungen mit Rad zeigen, wie viel Zeit sie sparen.${B.carry ? ' Nur Fahrten, in denen das Rad laut Fahrplan mit darf (diese Angabe fehlt in vielen Fahrplänen).' : ''}</small>` : ''}
      `}<div class="btn-row" id="rtAct">`;
    const act = actHtml();
    let saved = '';
    if (routes().length && !st.sel) {
      saved = `<div class="group-title">Gemerkte Strecken</div><div class="list">${routes().map((r, i) => `<div class="row"><div class="ico">${ic('route')}</div>
        <button class="txt linkrow" data-rt-saved="${i}"><b>${esc(label(r.from))} → ${esc(label(r.to))}</b>${r.via?.length ? `<small>über ${esc(r.via.map(label).join(', '))}</small>` : ''}</button>
        <button class="iconbtn sm" data-rt-del="${i}" aria-label="Strecke löschen">${ic('trash-2')}</button></div>`).join('')}</div>`;
    }
    const form = st.sel ? '' : (h + saved).replace(/ value="[^"]*"/g, ''), top = st.sel ? h : `${h}${act}</div></div>${saved}`;
    h = '';
    if (st.err) h += `<div class="muted rt-err">${esc(st.err)}</div>`;
    if (C) h += car.html();
    else if (st.sel) h += itinDetail(st.sel);
    else if (st.res?.itins.length) {
      if (st.res.bike) {
        const top = st.res.itins.filter((x) => x.bike && x.gain >= 1).sort((a, b) => b.gain - a.gain)[0];
        h += `<div class="rt-gain${top ? ' plus' : ''}">${ic('bike', 'ic sm')} ${top ? `Mit Rad bis zu ${top.gain} min ${st.when === 'arr' ? 'später los' : 'schneller'} (${st.when === 'arr' ? 'ab' : 'an'} ${fmtT(st.when === 'arr' ? top.start : top.end)})` : st.midBusy ? 'Vergleiche mit dem Rad …' : 'Mit dem Rad bist du hier nicht schneller als mit Bus &amp; Bahn allein.'}${st.bikeOnly ? ` · nur Rad: ${fmtDur(st.bikeOnly)}` : ''}</div>`;
      }
      h += `${st.res.earlier ? `<button class="btn ghost rt-more" data-rt-page="earlier">Früher</button>` : ''}`;
      h += st.res.itins.map(itinCard).join('');
      h += `${st.res.later ? `<button class="btn ghost rt-more" data-rt-page="later">Später</button>` : ''}`;
    }
    if (st.loading) h += `<div class="muted"><span class="spinner"></span>${st.find ? `Suche ${esc(st.find)} …` : resolve(st.from) && !(st.from.me && ctx.posAge() > 120000) ? 'Suche Verbindungen …' : 'Suche deinen Standort …'}</div>`;
    else if (st.midBusy && !st.sel) h += '<div class="muted"><span class="spinner"></span>Prüfe, ob du ab einem Umstieg mit dem Rad schneller bist …</div>';
    // Es wird gerade getippt und nur das Ergebnis ist neu (z. B. Verkehrslage geprüft): Eingabefeld, Tastatur und Vorschläge nicht anrühren
    const res = document.getElementById('rtRes');
    // Aufgeklappte Listen (Abbiegehinweise, Halte) bleiben offen, wenn nur neue Zeiten oder die Verkehrslage dazukommen
    const keys = () => { const n = {}; return [...el.querySelectorAll('#rtRes details')].map((d) => [d, `${d.className}|${n[d.className] = (n[d.className] || 0) + 1}`]); }, open = new Set(keys().filter(([d]) => d.open).map((x) => x[1])), reopen = () => { if (open.size) for (const [d, k] of keys()) if (open.has(k)) d.open = true; };
    if (form && el.__form === form && (fieldOf(keep) || keep === 'rtTime') && res) {
      document.getElementById('rtAct').innerHTML = act; res.innerHTML = h; reopen();
      el.querySelectorAll('.rt-form input').forEach((x) => { const w = fieldOf(x.id); if (!w) return; const v = editAt(w) ?? label(placeAt(w)); if (x.value !== v) x.value = v; });
      return;
    }
    el.__form = form; el.innerHTML = `${top}<div id="rtRes">${h}</div>`; reopen();
    if (keep) { const k = document.getElementById(keep); if (k) { restoring = true; k.focus(); restoring = false; try { k.setSelectionRange(caret, caret); } catch ($e) { oops($e); /* datetime */ } } }
  }

  // --------------------------------------------------------------- Eingaben
  // Eigene Punkte und Favoriten, die zur Eingabe passen (ohne Eingabe: die zuletzt gemerkten)
  const pins = (q) => { const few = q.trim().length < 2, own = S().pins || [], fv = S().favs || [];
    return [...(few ? [...['home', 'work'].map((k) => baseOf(own, k)).filter(Boolean), ...own.filter((p) => !BASES[p.id]).slice(fv.length ? -3 : -4).reverse()] : pinMatches(q, own).slice(0, 5).map((x) => x.p))
      .map((p) => ({ own: true, name: p.name || 'Punkt', lat: p.lat, lon: p.lon, hit: { title: p.name || 'Punkt', kind: 'Eigener Punkt', glyph: p.icon || 'map-pin', color: p.color || '#f43f5e' } })),
    ...(few ? fv.slice(-3).reverse() : favMatches(q, fv).slice(0, 4).map((x) => x.f)).map((f) => ({ own: true, name: f.name, lat: f.lat, lon: f.lon, hit: { title: f.name, kind: 'Favorit', glyph: 'star', tone: 'mark', sub: (f.note || '').replace(/\s+/g, ' ').slice(0, 60) } }))]; };
  /** Orte zur Eingabe, sortiert wie im Suchfeld der Karte. thorough: bei schwachen Treffern auch den zweiten Dienst fragen */
  async function lookup(q, thorough = true) {
    const c = map.getCenter(), at = ctx.searchFrom?.() || { lat: c.lat, lon: c.lng }; let raw = [], err = null;
    try { raw = fromTT(q, await geocodeTT(q, at)); } catch (e) { oops(e); err = e; }
    if (thorough && q.trim().length >= 4 && !raw.some((r) => r.score >= 0.88)) { try { raw.push(...fromPhoton(q, await photon(`/api?q=${encodeURIComponent(q.trim().slice(0, 120))}&lat=${at.lat.toFixed(3)}&lon=${at.lon.toFixed(3)}&limit=8&lang=de`))); } catch ($e) { oops($e); /* nicht erreichbar */ } }
    if (err && !raw.length) throw err;
    return rank(raw, at, q).map((r) => ({ name: r.title, lat: r.lat, lon: r.lon, stopId: r.raw?.stopId || '', hit: r }));
  }
  let suggT = 0, suggSeq = 0, restoring = false, pickedAt = 0, pickStart = 0;
  async function suggest(which, q) {
    const box = document.getElementById('rtSugg'); if (!box) return;
    const seq = ++suggSeq;
    const extra = which === 'from' ? `<button class="rt-sg" data-sg-me>${ic('navigation', 'ic sm')}<b>Mein Standort</b></button>` : '';
    const pick = `<button class="rt-sg" data-sg-map>${ic('map-pin', 'ic sm')}<b>Punkt auf der Karte wählen</b></button>`;
    const own = pins(q);
    const show = (list) => {
      box.dataset.which = which;
      st.sugg = [...own, ...list.slice(0, 8)]; st.suggQ = q.trim();
      box.innerHTML = extra + st.sugg.map((x, i) => `<button class="rt-sg" data-sg="${i}">${hitIcon(x.hit, 'sm')}<b>${mark(x.hit.title, q)}</b>${hitLine(x.hit)}</button>`).join('') + pick;
    };
    if (q.trim().length < 2) { show([]); return; }
    if (own.length) show([]);   // eigene Punkte sofort, die Ortssuche ergänzt
    let list = [];
    try { list = await lookup(q); } catch ($e) { oops($e); /* offline */ }
    if (seq !== suggSeq) return;
    show(list.filter((r) => !own.some((p) => isOwn(p, r.hit))));
  }
  const noSugg = () => { clearTimeout(suggT); suggSeq++; document.getElementById('rtSugg')?.replaceChildren(); };
  function setPlace(which, p) {
    putPlace(which, p); putEdit(which, null); noSugg();
    drop(); drawItin(null); car.clear();
    render();
    if (st.from && st.to) search();
  }
  function viasChanged() { drop(); drawItin(null); car.clear(true); render(); if (st.from && st.to && !st.via.includes(null)) search(); }
  /** Reiseart wechseln: Start und Ziel bleiben */
  function setMode(m) {
    if (!MODES.some((x) => x[0] === m)) m = 'pt';
    if (m === S().routeMode) return;
    const was = isCar(); settings.set({ routeMode: m });
    st.seq++; st.altSeq++; if (st.midBusy) st.res = null;   // Radvergleich abgebrochen: beim Zurückwechseln neu suchen
    Object.assign(st, { sel: null, alt: null, loading: false, midBusy: false, find: '', err: '' });
    if (m === 'pt') { car.hidden(); drawItin(null); return; }
    if (!was && !nav) layer.clearLayers();
    if (!car.running()) car.use(m);
  }

  // Uhrzeit oder „Jetzt/Abfahrt/Ankunft“ geändert: Steht schon eine Liste da, gilt sie nicht mehr – kurz warten (es wird oft beides geändert), dann neu suchen
  let retimeT = 0;
  function retime() {
    clearTimeout(retimeT); if (isCar() || !(st.res || st.loading || st.err)) return;
    retimeT = setTimeout(() => { if (sheetOpen() && !isCar() && !st.pick && (st.when === 'now' || Number.isFinite(Date.parse(st.time)))) again(); }, 700);
  }
  document.addEventListener('input', (e) => {
    const t = e.target;
    const which = fieldOf(t.id);
    if (which) {
      putEdit(which, t.value);
      const act = document.getElementById('rtAct'); if (act) act.innerHTML = actHtml();
      clearTimeout(suggT); suggT = setTimeout(() => suggest(which, t.value), 300);
    } else if (t.id === 'rtTime') st.time = t.value;
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'rtTime') { retime(); return; }
    const i = e.target.dataset?.rtStay; if (i == null || !st.via[+i]) return;
    st.via[+i] = { ...st.via[+i], stay: +e.target.value }; viasChanged();
  });
  document.addEventListener('change', (e) => { if (!body()?.contains(e.target)) return; const r = rideChange(e); if (r === 'search') again(); else if (r) render(); });
  document.addEventListener('focusin', (e) => {
    const w = !restoring && fieldOf(e.target.id); if (w) { e.target.select?.(); suggest(w, ''); }
  });
  document.addEventListener('keydown', (e) => {
    const which = fieldOf(e.target.id);
    if (which && e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(suggT);
      // nur Vorschläge zum jetzigen Text nehmen (wer schnell tippt, hat noch die alten vor sich)
      if (st.sugg?.length && st.suggQ.length >= 2 && st.suggQ === e.target.value.trim() && document.getElementById('rtSugg')?.dataset.which === which && document.getElementById('rtSugg').querySelector('[data-sg]')) { const typed = norm(e.target.value), x = st.sugg.find((s2) => s2.own && norm(s2.name) === typed) || st.sugg.find((s2) => !s2.own) || st.sugg[0]; setPlace(which, { name: x.name, lat: x.lat, lon: x.lon, ...(isVia(which) && x.stopId ? { stopId: x.stopId } : {}) }); }
      else search();
    }
  });
  document.addEventListener('click', (e) => {
    const el = body(); if (!el || !el.contains(e.target)) return;
    const q = (s) => e.target.closest(s);
    let b;
    if (S().routeMode === 'car' && !car.running()) {
      const r = rideClick(e);
      if (r) { if (r === 'search') again(); else { render(); if (r === 'cost') document.querySelector('[data-ride-n="use"]')?.focus(); } return; }
    }
    if (car.click(e)) return;
    if ((b = q('[data-rt-mode]'))) { const busy = st.loading; setMode(b.dataset.rtMode); render(); if ((st.to || (busy && st.editTo)) && (st.from || st.editFrom) && !(isCar() ? car.has() : st.res)) search(); return; }
    const which = fieldOf(e.target.id);
    if (which) {
      const box = document.getElementById('rtSugg');
      if (box && (!box.innerHTML || box.dataset.which !== which)) suggest(which, '');
    } else if ((b = q('[data-sg]'))) { const x = st.sugg?.[+b.dataset.sg]; const w = b.parentElement.dataset.which; if (x) setPlace(w, { name: x.name, lat: x.lat, lon: x.lon, ...(isVia(w) && x.stopId ? { stopId: x.stopId } : {}) }); }
    else if (q('[data-sg-me]')) setPlace('from', { me: true, name: 'Mein Standort' });
    else if ((b = q('[data-sg-map]'))) {
      const w = b.parentElement.dataset.which;
      st.pick = w; pickStart = Date.now(); ctx.closePanelId('routeSheet');
      toast(`Tippe auf die Karte: ${w === 'from' ? 'Start' : w === 'to' ? 'Ziel' : 'Zwischenstopp'}`);
    } else if (q('[data-rt-me]')) setPlace('from', { me: true, name: 'Mein Standort' });
    else if ((b = q('[data-rt-base]'))) { const k = b.dataset.rtBase, p = baseOf(S().pins, k); if (p) setPlace('to', { name: p.name || BASES[k].name, lat: p.lat, lon: p.lon }); else ctx.askBase(k); }
    else if (q('[data-rt-ferry]')) { settings.set({ ferries: !S().ferries }); toast(S().ferries ? 'Strecken dürfen über Fähren führen' : 'Fähren werden gemieden'); again(); }
    else if (q('[data-rt-via-add]')) { st.via.push(null); st.editVia.push(null); render(); document.getElementById(`rtVia${st.via.length - 1}`)?.focus(); }
    else if ((b = q('[data-rt-via-del]'))) { const i = +b.dataset.rtViaDel, was = st.via[i]; st.via.splice(i, 1); st.editVia.splice(i, 1); if (was) viasChanged(); else render(); }
    else if ((b = q('[data-rt-via-up]'))) { const i = +b.dataset.rtViaUp; for (const a of [st.via, st.editVia]) [a[i - 1], a[i]] = [a[i], a[i - 1]]; viasChanged(); }
    else if (q('[data-rt-swap]')) { [st.from, st.to] = [st.to, st.from]; setVias(st.via.filter(Boolean).reverse()); st.editFrom = st.editTo = null; drop(); drawItin(null); car.clear(); render(); if (st.from && st.to) search(); }
    else if ((b = q('[data-rt-when] button'))) { const was = st.when; st.when = b.dataset.v; if (st.when !== 'now' && !st.time) st.time = localInput(Date.now() + 10 * 60000); render(); if (st.when !== was) retime(); }
    else if ((b = q('[data-rt-bike]'))) { setBike(b.dataset.rtBike); render(); if ((st.res || st.loading) && !st.sel) search(); }
    else if (q('[data-rt-go]')) search();
    else if (q('[data-rt-save]')) saveRoute();
    else if ((b = q('[data-rt-saved]'))) { const r = routes()[+b.dataset.rtSaved]; if (r) { st.from = { ...r.from }; st.to = { ...r.to }; st.editFrom = st.editTo = null; setVias((r.via || []).map((p) => ({ ...p }))); st.res = null; if (r.via?.length > PT_STOPS && !isCar()) setMode('car'); search(); } }
    else if ((b = q('[data-rt-del]'))) { const i = +b.dataset.rtDel; settings.set({ routes: routes().filter((_, k) => k !== i) }); render(); }
    else if ((b = q('[data-rt-it]'))) { st.sel = st.res.itins[+b.dataset.rtIt]; st.alt = null; drawItin(st.sel); render(); el.scrollTop = 0; }
    else if (q('[data-nav-start]')) startNav();
    else if (q('[data-nav-stop]')) { stopNav(); render(); }
    else if (q('[data-rt-back]')) { st.altSeq++; st.sel = null; st.alt = null; drawItin(nav ? nav.it : null); render(); }
    else if ((b = q('[data-rt-page]'))) search(st.res?.[b.dataset.rtPage], b.dataset.rtPage);
    else if ((b = q('[data-rt-alt]'))) { const i = +b.dataset.rtAlt; if (st.alt?.i === i) { st.altSeq++; st.alt = null; render(); } else loadAlternatives(i); }
    else if ((b = q('[data-rt-take]'))) takeAlternative(+b.dataset.rtTake);
    else if ((b = q('[data-rt-trip]'))) { const l = st.sel?.legs[+b.dataset.rtTrip]; if (l?.tripId) ctx.goToTrip(l.tripId, l.name, modeInfo(l.mode)[0]); }
  });
  // Punkt auf der Karte wählen
  map.on('click', (e) => {
    if (!st.pick) return;
    const w = st.pick; st.pick = null;
    if (Date.now() - pickStart > 90000) return;   // Auswahl vergessen/abgebrochen → normaler Klick
    pickedAt = Date.now();
    const p = { name: `Punkt ${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`, lat: e.latlng.lat, lon: e.latlng.lng };
    ctx.openPanel('routeSheet');
    setPlace(w, p);
  });


  // --------------------------------------------------------------- Unterwegs: „Starten“
  // Leiste über der Karte: aktueller Schritt, nächste Abfahrt, Ankunft am Ziel, Restzeit, eigene Geschwindigkeit.
  // Abgekommen oder etwas Schnelleres gefunden? Das macht replan.js.
  // Echtzeit der nächsten Fahrten wird jede Minute nachgeladen (höchstens 2 Anfragen).
  let nav = null;
  const replan = createReplan({ active: () => nav, vehOf: (l) => vehOf(l), badge: (l) => legBadge(l), fmtT, esc, redraw: () => navTick(true),
    plat: (l, p) => (p.track || p.sTrack ? ` · ${platLbl(l.mode)} ${esc(p.track || p.sTrack)}` : ''),
    bike: () => { const B = bike(); return B.on ? { pre: B.mid, post: B.end, direct: B.mid, carry: B.carry } : {}; },
    apply: (n, it, text, en) => switchTrip(n, it, text, en) });
  /** Laufende Fahrt mit einer anderen Verbindung fortsetzen; en: Ansage auf Englisch */
  function switchTrip(n, it, text, en) {
    const old = n.it; Object.assign(n, { it, gone: 0, planned: it.end, rtAt: 0, html: '' });
    if (st.sel === old || st.sel === n.src) { st.altSeq++; st.alt = null; st.sel = it; }
    n.src = it;
    drawItin(it, false);
    if (sheetOpen() && !isCar()) render();
    toast(text); say(vt(text.replace(/\s*[,–]\s*an [\d:]+$/, '').replace(/\s+–\s+n/g, '. N').replace(/ ab ([\d:]+)$/, ' ab $1 Uhr') + '.', en), true, 'warn'); savePtNav(n); syncAlarm(); navTick();
  }
  function navEl() {
    let b = document.getElementById('navBar');
    if (!b) {
      b = document.createElement('div'); b.id = 'navBar'; b.className = 'nav-bar'; b.setAttribute('role', 'status');
      b.addEventListener('click', (e) => {
        if (e.target.closest('[data-nav-stop]')) { stopNav(); render(); }
        else if (e.target.closest('[data-nav-take]') && nav) replan.take(nav);
        else if (e.target.closest('[data-nav-skip]') && nav) replan.skip(nav);
        else if (e.target.closest('[data-nav-open]') && nav) { setMode('pt'); st.altSeq++; st.sel = nav.it; st.alt = null; drawItin(nav.it); ctx.openPanel('routeSheet'); }
        else if (e.target.closest('[data-nav-veh]') && nav) {
          const id = nav.vehId, p = tripVeh.pos(id);
          if (p) map.flyTo([p.lat, p.lon], Math.max(map.getZoom(), 14), { duration: 0.8 });
        } else if (e.target.closest('[data-nav-me]')) ctx.followMe();
        else if (e.target.closest('[data-nav-voice]')) {
          cycleSound(); navTick();
        } else if (e.target.closest('[data-nav-share]')) shareTrip();
        else if (e.target.closest('[data-nav-bell]')) toggleAlarm();
        else if (e.target.closest('[data-nav-sym]')) { const h = !ctx.symbolsHidden(); ctx.setSymbolsHidden(h); toast(h ? 'Symbole ausgeblendet' : 'Symbole eingeblendet'); navTick(); }
      });
      document.body.appendChild(b);
    }
    return b;
  }
  /** Ankunftszeit über das Teilen-Menü des Geräts verschicken */
  async function shareTrip() {
    if (!nav) return;
    const it = nav.it, r = await shareText(etaText({ mode: 'pt', to: it.legs[it.legs.length - 1].to.name, at: it.end, late: Math.round((it.end - nav.planned) / 60000), lines: it.legs.filter((l) => l.transit).map(lineTxt).slice(0, 4) }));
    if (r === 'copy') toast('Ankunftszeit kopiert'); else if (!r) toast('Teilen ist hier nicht möglich');
  }
  // Ausstiegs-Wecker: läuft als eigener Dienst (auch bei ausgeschaltetem Bildschirm); hier nur Plan und Zeiten übergeben
  const alarmOn = () => nav?.alarm ?? !!S().exitAlarm;   // nav.alarm: für diese Fahrt anders entschieden
  function alarmPlan(it) {
    const now = Date.now(), pl = (l, p) => (p.track || p.sTrack ? `, ${platLbl(l.mode)} ${p.track || p.sTrack}` : '');
    return it.legs.flatMap((l, i) => {
      if (!l.transit || l.cancelled || !Number.isFinite(l.to.lat) || l.end < now - 45 * 60000) return [];
      const k2 = it.legs.findIndex((x, k) => k > i && x.transit), nx = it.legs[k2], halt = stopBetween(it.legs, i, k2 < 0 ? undefined : k2);
      // say: der ganze Satz zum Sprechen (der Text darunter steht in der Benachrichtigung)
      const en = halt ? `Stopover: ${halt.stop.name}.${nx ? ` Continue with ${lineSay(nx)} at ${fmtT(nx.start)}${platSay(nx, nx.from)}.` : ''}` : nx ? `Change to ${lineSay(nx)} at ${fmtT(nx.start)}${platSay(nx, nx.from)}.` : 'This is the last stop of your trip.';
      return [{ id: `${l.tripId || l.name}|${l.to.name}`, say: vt('', `Get ready to get off: ${l.to.name}. ${en}`), name: l.to.name, lat: l.to.lat, lon: l.to.lon, at: l.end, from: l.start, line: l.name || '',
        next: halt ? `Zwischenstopp: ${halt.stop.name}${nx ? `. Weiter mit ${lineTxt(nx)} um ${fmtT(nx.start)}${pl(nx, nx.from)}` : ''}` : nx ? `Umsteigen in ${lineTxt(nx)} um ${fmtT(nx.start)}${pl(nx, nx.from)}` : 'Letzter Halt deiner Reise' }];
    });
  }
  function syncAlarm() {
    if (!nav || !nativeHas('exitAlarm')) return;
    const plan = alarmOn() ? JSON.stringify(alarmPlan(nav.it)) : '', want = plan.length > 2 ? plan + soundOn() : '';
    if (want === nav.alarmKey) return;
    const ok = nativeSync('exitAlarm', want ? plan : '', soundOn());
    nav.alarmKey = want && ok !== false ? want : '';   // '' = läuft nicht; Standort noch nicht erlaubt: gleich noch einmal versuchen
  }
  /** Glocke unterwegs: nur für diese Fahrt; mit always (Schalter in den Einstellungen) dauerhaft */
  async function toggleAlarm(always) {
    const fix = typeof always === 'boolean', on = fix ? always : !alarmOn();
    if (nav && !fix) nav.alarm = on; else { settings.set({ exitAlarm: on }); if (nav) nav.alarm = null; }
    if (on) {
      const r = await nativeCall('notifyPermission').catch(($e) => (oops($e), 'denied'));
      ctx.startLocate();
      toast(r === 'granted' ? 'Ausstiegs-Wecker an: meldet sich etwa 1 min vor jedem Aussteigen' : 'Ausstiegs-Wecker an – ohne Benachrichtigungen vibriert er nur');
    } else toast(nav && !fix ? 'Ausstiegs-Wecker für diese Fahrt aus' : 'Ausstiegs-Wecker aus');
    syncAlarm(); if (nav) navTick();
  }
  // „Bus 5“, aber „RE1“, „S 8“
  const lineTxt = (l) => (!l.name ? modeInfo(l.mode)[0] : /^\d/.test(l.name) ? `${modeInfo(l.mode)[0]} ${l.name}` : l.name);
  // … und zum Sprechen, in der Sprache der Ansagen: „Straßenbahn 5 von Gleis 3“, „Tram 5 from platform 3“
  const modeSay = (m) => vt(modeInfo(m)[0], enMode(modeInfo(m)[0])), lineSay = (l) => (!l.name ? modeSay(l.mode) : /^\d/.test(l.name) ? `${modeSay(l.mode)} ${l.name}` : l.name);
  const platSay = (x, p) => (p.track || p.sTrack ? ` ${vt(`von ${platLbl(x.mode)}`, 'from platform')} ${p.track || p.sTrack}` : '');
  // Ansagen während der Reise; jede nur einmal
  function speakTrip(n, s) {
    if (!soundOn()) return;
    const { l, now, riding, arrived } = s, once = (k, text) => { if (!n.told.has(k)) { n.told.add(k); say(text, false, { o: 'exit', x: 'warn', e: 'end' }[k[0]] || 'info'); } };
    if (arrived) { once('end', vt('Ziel erreicht.', 'You have reached your destination.')); return; }
    const id = (x) => `${x.tripId || x.name}@${x.sStart ?? x.start}`;
    const nx = l.transit ? l : s.next, after = nx && n.it.legs.find((x, k) => k > n.it.legs.indexOf(nx) && x.transit);
    if (s.halt) {
      const go = n.it.legs[n.it.legs.indexOf(s.halt) + 1].start, left = go - now;
      if (left < 5 * 60000) once('g' + go, vt(`In ${spokenDur(Math.max(60, left / 1000))} geht es weiter${nx ? `: ${lineSay(nx)} um ${fmtT(nx.start)} Uhr${platSay(nx, nx.from)}` : ''}.`, `Your trip continues in ${spokenDur(Math.max(60, left / 1000))}${nx ? `: ${lineSay(nx)} at ${fmtT(nx.start)}${platSay(nx, nx.from)}` : ''}.`));
      return;
    }
    if (nx?.cancelled) { once('x' + id(nx), vt(`Achtung, ${lineSay(nx)} fällt aus.`, `Attention, ${lineSay(nx)} is cancelled.`)); return; }
    if (nx && !riding) { const left = nx.start - now; if (left > 60000 && left < 200000) once('a' + id(nx), `${lineSay(nx)} ${vt('fährt', 'leaves')} in ${spokenDur(left / 1000)}${platSay(nx, nx.from)}.`); return; }
    if (!riding) return;
    const stopAfter = stopBetween(n.it.legs, n.it.legs.indexOf(l), after ? n.it.legs.indexOf(after) : undefined);
    const v = n.veh.get(l), p = v?.segs.length ? vehiclePos(v.segs, now) : null, stop = p ? v.stops[v.segs.indexOf(p.seg) + (p.waiting ? 0 : 1)] : null;
    if (n.alarmKey && l.end - now < 120000) return;   // der Wecker sagt es gleich selbst
    if (stop ? v.stops.indexOf(stop) === v.to : l.end - now < 90000) once('o' + id(l), vt(`Nächster Halt: ${l.to.name}. Hier aussteigen.${stopAfter ? ` Zwischenstopp: ${stopAfter.stop.name}.` : after ? ` Weiter mit ${lineSay(after)} um ${fmtT(after.start)} Uhr${platSay(after, after.from)}.` : ''}`,
      `Next stop: ${l.to.name}. Get off here.${stopAfter ? ` Stopover: ${stopAfter.stop.name}.` : after ? ` Continue with ${lineSay(after)} at ${fmtT(after.start)}${platSay(after, after.from)}.` : ''}`));
  }
  function startNav(planned) {
    const it = st.sel; if (!it) return;
    stopNav(true); car.stop(true); hideResume(); ctx.closeSearch?.();
    const copy = JSON.parse(JSON.stringify({ ...it, legs: it.legs.map((l) => ({ ...l, pts: [] })) }));
    copy.legs.forEach((l, i) => { l.pts = it.legs[i].pts; });
    // Transitous nennt Start und Ziel einer Suche „START“ und „END“
    const z = copy.legs[copy.legs.length - 1].to, a = copy.legs[0].from;
    if (z.name === 'END' || !z.name) z.name = label(st.to) || 'Ziel';
    if (a.name === 'START' || !a.name) a.name = label(st.from) || 'Start';
    nav = { src: it, it: copy, planned: Number.isFinite(planned) ? planned : it.end, hist: [], timer: 0, rtTimer: 0, rtAt: 0, veh: new Map(), vehId: '', rp: replan.fresh(st.when === 'now'), told: new Set(), alarmKey: '' };
    ctx.startLocate();
    drawItin(copy);
    ctx.closePanelId('routeSheet');
    document.body.classList.add('nav-on');
    nav.timer = setInterval(navTick, 1000);
    savePtNav(nav); voiceRoute(false); voicePrepare(); syncAlarm();
    navTick(); refreshRT();
    toast(alarmOn() && nativeHas('exitAlarm') && !S().exitTip ? 'Fahrt gestartet – der Ausstiegs-Wecker meldet sich vor jedem Aussteigen (Glocke: aus)' : 'Fahrt gestartet – Stopp beendet sie');
    if (alarmOn() && nativeHas('exitAlarm') && S().exitAlarmV < 2) { settings.set({ exitAlarmV: 2 }); nativeCall('notifyPermission').catch(($e) => { oops($e); }); }
    if (!S().exitTip) settings.set({ exitTip: true });
  }
  function stopNav(silent) {
    if (!nav) return;
    clearInterval(nav.timer);
    if (nav.alarmKey) nativeSync('exitAlarm', '', false);
    nav = null; clearNav(); if (!silent) hush(); voiceRoute();
    tripVeh.clear();
    // Strecke von der Karte nehmen – außer das Verbindungsfenster zeigt gerade eine Verbindung
    if (sheetOpen() && st.sel && !isCar()) drawItin(st.sel, false); else layer.clearLayers();
    document.getElementById('navBar')?.remove();
    ctx.setSymbolsHidden?.(false);   // Symbole nach der Fahrt wieder zeigen
    document.body.classList.remove('nav-on');
    document.documentElement.style.removeProperty('--navh');
    if (!silent) toast('Fahrt beendet');
  }
  // Echtzeit der nächsten Fahrten nachladen und Zeiten weiterreichen
  async function refreshRT() {
    if (!nav || document.hidden) return;
    const n = nav; n.rtAt = Date.now();
    const now = Date.now(), times = () => JSON.stringify(n.it.legs.map((l) => [l.start, l.end, l.from.track, l.to.track, l.cancelled])), was = times();
    const todo = n.it.legs.filter((l) => l.transit && l.tripId && l.end > now).slice(0, 2);
    for (const l of todo) {
      let t = null;
      try { t = await fetchTrip(l.tripId, true); } catch ($e) { oops($e); /* offline: alte Zeiten behalten */ }
      if (nav !== n || !t?.stops?.length) continue;
      const onTime = (s, sched) => sched == null || Math.abs((s.sDep ?? s.sArr ?? 0) - sched) < 180000 || Math.abs((s.sArr ?? s.sDep ?? 0) - sched) < 180000;
      const same = (p, s) => p.stopId && s.stopId === p.stopId;
      const find = (p, sched) => t.stops.find((s) => same(p, s) && onTime(s, sched)) || t.stops.find((s) => same(p, s)) || t.stops.find((s) => s.name === p.name && onTime(s, sched));
      const a = find(l.from, l.sStart), b = find(l.to, l.sEnd);
      if (a && (a.dep ?? a.arr) != null) { l.start = a.dep ?? a.arr; if (a.track) l.from.track = a.track; }
      if (b && (b.arr ?? b.dep) != null) { l.end = b.arr ?? b.dep; if (b.track) l.to.track = b.track; }
      const off = !!(t.cancelled || a?.cancelled || b?.cancelled); if (off || (a && b)) l.cancelled = off;   // ein gemeldeter Ausfall wird manchmal auch zurückgenommen
      // Wo fährt das Fahrzeug gerade? (Abschnitte der ganzen Fahrt, auch vor dem eigenen Einstieg)
      const stops = tripStops(t.stops), late = (x, y) => x != null && y != null && Math.abs(x - y) >= 30000;
      const realTime = t.realTime || l.realTime || stops.some((s) => late(s.arr, s.sArr) || late(s.dep, s.sDep));
      n.veh.set(l, { segs: tripSegments(t.pts, t.stops, { id: l.tripId, name: l.name || t.name, mode: l.mode, realTime }), stops, from: stops.indexOf(a), to: stops.indexOf(b), realTime });
      if (l === todo[0]) navTick();
      if (Array.isArray(l.stops)) for (const s of l.stops) { const x = t.stops.find((y) => y.name === s.name); if (x) { s.arr = x.arr; s.dep = x.dep; } }
    }
    if (nav !== n) return;
    // Fuß-/Radwege nach einer Fahrt verschieben sich mit deren Ankunft
    n.it.legs.forEach((l, i) => { if (!i || l.transit) return;
      // Nach einem Zwischenstopp richtet sich der Weg nach der Weiterfahrt, nicht nach der Ankunft
      const p = n.it.legs[i - 1], d = l.end - l.start, nx = n.it.legs[i + 1];
      l.start = !p.stop ? p.end : nx?.transit ? Math.max(p.end, nx.start - d) : Math.max(p.end + stayMin(p.stop) * 60000, l.start); l.end = l.start + d; });
    n.it.start = n.it.legs[0].start; n.it.end = n.it.legs[n.it.legs.length - 1].end;
    if (st.sel === n.it && sheetOpen() && !isCar() && times() !== was) render();   // das Fenster mit den Einzelheiten steht offen
    syncAlarm(); navTick();
  }
  // Fahrzeug einer Fahrt; ohne Antwort vom Server wenigstens während der eigenen Fahrt (Halte aus der Verbindung)
  function vehOf(l) {
    let v = nav.veh.get(l);
    if (!v) {
      const stops = tripStops([l.from, ...(l.stops || []), l.to]);
      v = { segs: tripSegments(l.pts, stops, { id: l.tripId || `${l.name}@${l.sStart}`, name: l.name, mode: l.mode, realTime: l.realTime }), stops, from: 0, to: stops.length - 1, realTime: l.realTime, part: true };
      nav.veh.set(l, v);
    }
    return v;
  }
  // Eigene Bahn/eigener Bus und der nächste Anschluss auf der Karte
  function navVehicles(cur, next, now) {
    const list = [];
    for (const [l, main] of [[cur, true], [next, false]]) {
      if (!l || l.cancelled) continue;
      const v = vehOf(l);
      if (!v.segs.length || (v.part && now < v.segs[0].dep)) continue;   // vor der Abfahrt ohne Daten: Ort unbekannt
      const id = String(v.segs[0].id);
      if (list.some((x) => x.id === id)) continue;   // im selben Fahrzeug sitzen bleiben
      list.push({ id, segs: v.segs, main, name: l.name, mode: l.mode, color: l.color, boardAt: Math.max(0, v.from) });
    }
    tripVeh.set(list);
    nav.vehId = list.find((x) => x.main)?.id || '';
    for (const x of list) { const p = vehiclePos(x.segs, now); if (p) ctx.vehicleTick(x.segs, p); }
  }
  // Zeile in der Leiste: wo ist das Fahrzeug, wie viele Halte noch bis zu mir bzw. nächster Halt
  function vehLine(l, now, riding) {
    if (!nav.vehId || !l || l.cancelled) return '';
    const v = nav.veh.get(l), p = v && String(v.segs[0]?.id) === nav.vehId ? vehiclePos(v.segs, now) : null;
    if (!p) return '';
    const i = v.segs.indexOf(p.seg), plan = v.realTime ? '' : ' <span class="muted">(laut Fahrplan)</span>';
    let txt = '';
    if (riding) {
      const nx = v.stops[i + (p.waiting ? 0 : 1)]; if (!nx) return '';
      const at = p.waiting ? `Hält: <b>${esc(nx.name)}</b>` : `Nächster Halt: <b>${esc(nx.name)}</b> ${fmtT(nx.arr ?? nx.dep)}`;
      txt = at + (v.stops.indexOf(nx) === v.to ? ' – <b>hier aussteigen</b>' : '') + plan;
    } else {
      const left = v.from >= 0 ? v.from - i : null;   // Halte, bis das Fahrzeug bei mir ist
      if (p.waiting && i === 0) txt = left === 0 ? `Fährt hier los (${fmtT(p.seg.dep)})` : `Steht noch am Start: <b>${esc(p.seg.from)}</b>, ab ${fmtT(p.seg.dep)}`;
      else if (left === 0 && p.waiting) txt = 'Steht an deinem Halt';
      else txt = p.waiting ? `Hält gerade: <b>${esc(p.seg.from)}</b>` : `Fährt gerade: <b>${esc(p.seg.from)}</b> → <b>${esc(p.seg.to)}</b>`;
      if (left > 0) txt += left === 1 ? ' · nächster Halt ist deiner' : ` · noch ${left} Halte bis zu dir`;
      txt += plan;
    }
    return `<button class="nav-veh" data-nav-veh aria-label="${esc(l.name || 'Fahrzeug')} auf der Karte zeigen">${ic(MODE_GLYPH[l.mode] || 'bus', 'ic sm')}<span>${txt}</span>${ic('map-pin', 'ic sm')}</button>`;
  }
  function navTick(drawOnly) {
    if (!nav) return;
    const now = Date.now(), it = nav.it, legs = it.legs;
    if (document.hidden && now <= it.end + 30 * 60000) return;   // im Hintergrund nichts zeichnen
    if (now - nav.rtAt > 60000) refreshRT();
    // Geschwindigkeit: vom Gerät, sonst aus den Positionen der letzten ~12 s
    const me = ctx.myFix();
    const h = nav.hist;
    if (me) { h.push({ lat: me.lat, lon: me.lon, t: now }); while (h.length > 2 && now - h[0].t > 12000) h.shift(); } else h.length = 0;
    let v = me && Number.isFinite(me.speed) && me.speed >= 0 ? me.speed : null;
    if (v == null && h.length >= 2) { const a = h[0], b = h[h.length - 1]; if (b.t - a.t >= 3000) v = distM(a, b) / ((b.t - a.t) / 1000); }
    const kmh = v == null ? null : v * 3.6;
    const dest = legs[legs.length - 1].to;
    const hk = haltAt(legs, now), halt = hk < 0 ? null : legs[hk], open = !!halt || legs.some((x) => x.stop && x.end > now);   // open: Zwischenstopps stehen noch aus (Start und Ziel können derselbe Ort sein)
    const arrived = (!open && me && Number.isFinite(dest.lat) && distM(me, dest) < 80) || now > it.end + 60000;
    if (now > it.end + 30 * 60000) { stopNav(true); toast('Fahrt beendet (Ankunftszeit vorbei)'); return; }
    let i = legs.findIndex((l) => l.end > now);
    if (i < 0) i = legs.length - 1;
    // schon am Halt? (GPS) → zum Warten auf die nächste Fahrt springen
    if (me && !legs[i].transit && legs[i + 1]?.transit && !legs[i].stop && !halt && Number.isFinite(legs[i].to.lat) && distM(me, legs[i].to) < 50) i++;
    const l = legs[i];
    const nextT = legs.find((x, k) => k > i && x.transit);
    const inMin = (t) => { const m = Math.round((t - now) / 60000); return m <= 0 ? 'jetzt' : `in ${m} min`; };
    // Gleis/Steig: Echtzeit, sonst laut Fahrplan
    const pl = (p) => p.track || p.sTrack || '';
    const trk = (x, p) => (pl(p) ? ` · ${platLbl(x.mode)} ${esc(pl(p))}` : '');
    const trkB = (x, p) => (pl(p) ? ` · <b class="nav-plat">${platLbl(x.mode)} ${esc(pl(p))}</b>` : '');
    const mine = arrived ? null : l.transit ? l : nextT, riding = l.transit && now >= l.start && !l.cancelled;
    // Linie hinter mir: in der Bahn nach dem Fahrzeug (läuft auch im Tunnel weiter), sonst nach dem eigenen Standort
    nav.ride = riding ? l : null; if (!halt && !arrived) { passed(l); if (!l.transit && me && !(me.acc > 80)) passed(l, me.lat, me.lon); }
    navVehicles(mine, mine && legs.find((x, k) => k > legs.indexOf(mine) && x.transit), now);
    const veh = vehLine(mine, now, mine === l && now >= l.start);
    if (drawOnly !== true) { const n = nav; replan.tick(n, { i, l, next: nextT, me, v, dir: ctx.gpsHeading?.() ?? null, now, arrived, halt, riding: l.transit && now >= l.start }); if (nav !== n || n.it !== it) return;
      speakTrip(n, { l, next: nextT, now, arrived, halt, riding: l.transit && now >= l.start });
      // In der Benachrichtigung ausgeschaltet? Standort inzwischen erlaubt?
      if (alarmOn() && nativeHas('exitAlarmState')) { if (n.alarmKey && nativeSync('exitAlarmState') === 'off') { n.alarm = false; n.alarmKey = ''; nativeSync('exitAlarm', '', false); } else if (!n.alarmKey) syncAlarm(); } }
    let step = '', sub = '', warn = '';
    if (arrived) { step = `${ic('flag', 'ic sm')} Angekommen`; const at = ctx.carSpot?.(dest); sub = esc(dest.name || 'Ziel') + (at ? ` · <b class="nav-plat">${esc(at)}</b>` : ''); }
    else if (halt) {
      const nx = l.transit ? l : nextT, go = legs[hk + 1].start;
      step = `${ic('map-pin', 'ic sm')} Zwischenstopp: ${esc(halt.stop.name)}`;
      sub = `Zeit bis ${fmtT(go)} (${inMin(go)})${nx ? ` · weiter mit ${legBadge(nx)} ab ${fmtT(nx.start)}${delayHtml(nx.start, nx.sStart)}${trk(nx, nx.from)} · ${esc(nx.from.name)}` : ''}`;
      if (nx?.cancelled) warn = `<span class="late">${esc(nx.name)} fällt aus</span>`; else if (go - now < 5 * 60000) warn = '<span class="late">Gleich weiter</span>';
    }
    else if (!l.transit) {
      const bikeLeg = l.mode === 'BIKE';
      const d = me && Number.isFinite(l.to.lat) ? distM(me, l.to) : l.dist;
      const where = l.stop ? esc(l.stop.name) : nextT ? esc(l.to.name || nextT.from.name) : 'Ziel';
      const n = legs[i + 1];
      step = `${ic(bikeLeg ? 'bike' : 'footprints', 'ic sm')} ${bikeLeg ? 'Mit dem Rad' : 'Zu Fuß'} zu ${where}${n?.transit ? trkB(n, n.from) : ''}${d != null ? ` · noch ${fmtKm(d)}` : ''}`;
      if (n?.transit) {
        sub = `${legBadge(n)} ${n.headsign ? `→ ${esc(n.headsign)} ` : ''}ab ${fmtT(n.start)}${delayHtml(n.start, n.sStart)} (${inMin(n.start)})${trk(n, n.from)}`;
        if (n.cancelled) warn = '<span class="late">fällt aus</span>';
        else if (d != null && me) {
          const need = d / Math.max(1, (n.start - now) / 1000) * 3.6, max = bikeLeg ? 25 : 6.5;
          warn = n.start <= now ? '<span class="late">Abfahrt vorbei</span>' : need > max ? `<span class="late">kaum zu schaffen (nötig ${Math.round(need)} km/h)</span>` : need > max * 0.75 ? `<span class="late">zügig – nötig ${Math.round(need)} km/h</span>` : '<span class="ontime">Zeit reicht</span>';
        }
      }
    } else if (now < l.start) {
      step = `${ic('clock', 'ic sm')} Warten auf ${legBadge(l)} ${l.headsign ? `→ ${esc(l.headsign)}` : ''}${trkB(l, l.from)}`;
      sub = `ab ${fmtT(l.start)}${delayHtml(l.start, l.sStart)} (${inMin(l.start)})${trk(l, l.from)} · ${esc(l.from.name)}`;
      if (l.cancelled) warn = '<span class="late">fällt aus</span>';
    } else {
      const left = (l.stops || []).filter((s) => (s.arr ?? s.dep ?? 0) > now).length + 1;
      step = `${ic(MODE_GLYPH[l.mode] || 'bus', 'ic sm')} ${legBadge(l)} bis ${esc(l.to.name)}${trkB(l, l.to)}`;
      sub = `an ${fmtT(l.end)}${delayHtml(l.end, l.sEnd)} (${inMin(l.end)}) · noch ${left} ${left === 1 ? 'Halt' : 'Halte'}`;
      const via = stopBetween(legs, i, nextT ? legs.indexOf(nextT) : undefined);
      if (l.cancelled) warn = '<span class="late">fällt aus</span>';
      else if (nextT?.cancelled) warn = `<span class="late">Anschluss ${esc(nextT.name)} fällt aus</span>`;
      else if (via) warn = `${ic('map-pin', 'ic sm')} Danach Zwischenstopp: ${esc(via.stop.name)}`;
      else if (nextT) {
        const walk = legs.slice(i + 1, legs.indexOf(nextT)).reduce((a, x) => a + (x.end - x.start), 0);
        const gap = Math.round((nextT.start - l.end - walk) / 60000);
        warn = gap < 0 ? `<span class="late">Anschluss ${esc(nextT.name)} gefährdet</span>` : `Umstieg: ${legBadge(nextT)} ${fmtT(nextT.start)}${delayHtml(nextT.start, nextT.sStart)}${trk(nextT, nextT.from)}${gap < 3 ? ' <span class="late">knapp</span>' : ''}`;
      }
    }
    const late = Math.round((it.end - nav.planned) / 60000);
    const b = navEl();
    const html = `<div class="nav-step">${step}</div>${sub ? `<div class="nav-sub">${sub}</div>` : ''}${warn ? `<div class="nav-sub">${warn}</div>` : ''}${veh}${replan.html(nav)}
      <div class="nav-stats"><button class="nav-eta" data-nav-share aria-label="Ankunftszeit teilen"><small>Ankunft</small><b>${fmtT(it.end)}${late > 0 ? ` <span class="late">+${late}</span>` : ''}${ic('share-2', 'ic sm')}</b></button>
        <div><small>noch</small><b>${arrived ? '–' : fmtDur(it.end - now)}</b></div>
        <div><small>Tempo</small><b>${kmh == null ? (me ? '…' : '<button class="linkbtn" data-nav-me>GPS an</button>') : `${kmh < 10 ? kmh.toFixed(1).replace('.', ',') : Math.round(kmh)} km/h`}</b></div></div>
      <div class="nav-btns pt"><button class="btn" data-nav-open aria-label="Details">${ic('list', 'ic sm')}</button><button class="btn" data-nav-me aria-label="Zu meinem Standort">${ic('navigation', 'ic sm')}</button><button class="btn${ctx.symbolsHidden?.() ? ' on' : ''}" data-nav-sym aria-label="${ctx.symbolsHidden?.() ? 'Symbole einblenden' : 'Symbole ausblenden'}" aria-pressed="${ctx.symbolsHidden?.() ? 'true' : 'false'}">${ic('layers', 'ic sm')}</button><button class="btn${soundOn() ? ' act' : ''}" data-nav-voice aria-label="Ton unterwegs: ${SOUND[soundMode()][0]}. Tippen zum Wechseln">${ic(SOUND[soundMode()][1], 'ic sm')}</button>${nativeHas('exitAlarm') ? `<button class="btn${alarmOn() ? ' act' : ''}" data-nav-bell aria-label="Ausstiegs-Wecker ${alarmOn() ? 'ausschalten' : 'einschalten'}" aria-pressed="${alarmOn()}">${ic(alarmOn() ? 'bell-ring' : 'bell', 'ic sm')}</button>` : ''}<button class="btn danger" data-nav-stop>Stopp</button></div>`;
    // nur bei Änderung neu zeichnen (spart jede Sekunde Layout-Arbeit)
    if (html === nav.html) return;
    nav.html = html; b.innerHTML = html;
    const hh = b.offsetHeight + 'px';
    if (hh !== nav.hh) { nav.hh = hh; document.documentElement.style.setProperty('--navh', hh); }
  }

  // Unterbrochene Fahrt (App wurde beendet): nachfragen statt ungefragt loslegen
  function hideResume() { const b = document.getElementById('navResume'); if (b) { b.remove(); document.body.classList.remove('nav-on'); document.documentElement.style.removeProperty('--navh'); } }
  function offerResume() {
    const o = !nav && !car.running() && pendingNav(); if (!o) return;
    hideResume();
    const b = document.createElement('div'); b.id = 'navResume'; b.className = 'nav-bar resume'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-label', 'Fahrt fortsetzen');
    b.innerHTML = `<div class="nav-step">${ic(o.kind === 'pt' ? 'train-front' : TRAVEL[o.mode]?.icon || 'navigation', 'ic sm')} Fahrt nach ${esc(o.name)} fortsetzen?</div><div class="btn-row"><button class="btn primary" data-go>${ic('navigation', 'ic sm')} Fortsetzen</button><button class="btn" data-no>Nein</button></div>`;
    b.addEventListener('click', (e) => {
      if (e.target.closest('[data-no]')) { hideResume(); clearNav(); nativeSync('exitAlarm', '', false); nativeSync('navVoice', ''); return; }
      if (!e.target.closest('[data-go]')) return;
      hideResume();
      if (o.kind === 'own') { car.resume(o); return; }
      setMode('pt'); st.sel = o.it; startNav(o.planned);
    });
    document.body.appendChild(b);
    document.body.classList.add('nav-on'); document.documentElement.style.setProperty('--navh', b.offsetHeight + 'px');
  }
  window.addEventListener('online', () => car.online());

  return {
    offerResume, setSound, setLang, toggleAlarm,
    running: () => !!nav || car.running(), center: () => (car.running() ? car.center() : ctx.followMe()),
    /** Auto, Fahrrad, zu Fuß: Die Zielführung bewegt die Karte selbst */
    guided: () => car.running(), face: () => car.face(), facing: () => car.facing(), follows: () => car.follows(),
    passed: (r, m) => car.passed(r, m), fix: () => car.fix(), ahead: (lat, lon) => car.ahead(lat, lon), snap: (lat, lon, acc) => car.snap(lat, lon, acc),
    /** Panel öffnen, optional mit Start/Ziel */
    open(opts = {}) {
      if (opts.to) { st.to = cleanPlace(opts.to); st.editTo = null; setVias([]); }
      if (opts.from) { st.from = cleanPlace(opts.from); st.editFrom = null; }
      if (opts.mode) setMode(opts.mode);
      if (opts.to || opts.from) { drop(); drawItin(null); car.clear(); }
      ctx.openPanel('routeSheet');
      if ((opts.to || opts.from) && st.from && st.to) search();
    },
    /** Name des Ziels, wenn es eine geplante oder laufende eigene Strecke gibt, zu der ein Zwischenstopp passt; sonst '' */
    lookup: (q) => lookup(q),
    /** Auftrag einer Assistenten-App: vom Standort zum Ziel suchen und die beste Strecke sofort starten. mode: car | bike | foot | transit → '' oder was nicht ging */
    async go(to, mode) {
      const x = cleanPlace(to); if (!x) return 'Das Ziel ist ungültig.';
      st.to = null; st.from = null; setMode(mode === 'transit' ? 'pt' : mode); setVias([]); drawItin(null); car.clear();   // erst leeren: Der Wechsel der Reiseart sucht sonst noch die alte Strecke
      Object.assign(st, { to: x, from: { me: true, name: 'Mein Standort' }, editTo: null, editFrom: null, when: 'now', time: '', res: null, sel: null, err: '' });
      ctx.openPanel('routeSheet'); await search();
      if (isCar()) for (let i = 0; i < 25 && car.checking(); i++) await new Promise((r) => { setTimeout(r, 200); });   // Stau und Sperrungen abwarten, höchstens 5 s
      if (st.to !== x || !sheetOpen()) return 'In All-Maps abgebrochen.';
      if (st.err) return st.err;
      if (isCar()) return car.launch();
      const it = bestItin((st.res?.itins || []).filter((q) => q.start > Date.now() - 60000), { time: st.at });
      if (!it) return 'Keine Verbindung gefunden.';
      st.sel = it; startNav(); return '';
    },
    /** Stand der laufenden Fahrt: { mode, to, at (Ankunft), … } oder null */
    status() {
      if (!nav) return car.status(); const now = Date.now(), L2 = nav.it.legs, l = L2.find((q) => q.transit && q.end > now);
      return { mode: 'transit', to: L2[L2.length - 1].to.name, at: nav.it.end, ...(l ? { ride: { line: l.name, from: l.from.name, dep: l.start, track: l.from.track, to: l.to.name, arr: l.end } } : {}) };
    },
    /** Laufende Fahrt beenden; false = es lief keine */
    end() { if (nav) { stopNav(); render(); return true; } if (!car.running()) return false; car.stop(); return true; },
    stopFor() { return car.running() ? car.target() : !nav && st.to && (isCar() ? car.has() : st.res || st.sel) ? label(st.to) : ''; },
    addStop(p) {
      const x = cleanPlace(p); if (!x) return;
      if (car.running()) { car.addStop(x); return; }
      const have = st.via.filter(Boolean); if (have.length >= maxStops()) { toast(`Höchstens ${maxStops()} Zwischenstopps`); return; }
      setVias([...have, x]); drop(); drawItin(null); car.clear(true); ctx.openPanel('routeSheet'); search();
    },
    render,
    /** Fenster geöffnet: gewählte Verbindung wieder einzeichnen */
    shown() { st.pick = null;   /* doch nicht auf der Karte gewählt */ if (isCar()) car.shown(); else if (st.sel && !nav) drawItin(st.sel, false); },
    /** Fenster geschlossen: Strecke von der Karte nehmen (eine laufende Fahrt bleibt) */
    hidden() { car.hidden(); if (nav) { if (st.sel !== nav.it && st.sel !== nav.src) drawItin(nav.it, false); } else if (!st.pick) layer.clearLayers(); },
    clear() { car.clear(); drop(); drawItin(null); },
    /** Blitzerwarner/Symbole woanders umgeschaltet: Leiste auffrischen */
    refresh: () => car.refresh(),
    /** Kompass angetippt: Norden bleibt oben */
    north: () => car.north(),
    hasRoute: () => !!st.sel,
    pickActive: () => !!st.pick,
    /** Zeichnet die laufende Reise dieses Fahrzeug schon selbst? (dann nicht noch einmal als „Bus & Bahn live“) */
    showsVehicle: (id, p) => tripVeh.has(id, p),
    /** Tippen auf die Karte wurde gerade für „Punkt wählen“ verwendet */
    justPicked: () => Date.now() - pickedAt < 400,
  };
}
