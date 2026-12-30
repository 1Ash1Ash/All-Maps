// Einstellungen, lokal auf dem Gerät gespeichert (localStorage der App).

import { oops } from './errlog.js';
import { cleanFavs } from './favdata.js';
const KEY = 'umsicht.settings.v1';

export const DEFAULTS = {
  theme: 'dark',                   // system | light | dark
  style: 'standard',               // standard | neon (Design „Neon Style“)
  baseMap: 'auto',                 // siehe BASE_MAPS (auto = passend zum Design)
  overlays: { railway: false, railSpeed: false, railElectric: false, railSignals: false, hiking: false, cycling: false, mtb: false, riding: false, slopes: false, hillshade: false, seamarks: false, crashCar: false, crashBike: false, crashFoot: false, rainAgw: false, rainExt: false, sat: false, satLabels: true }, // sat = Satellitenkarte per Schalter
  layers: {
    shops: true, food: true, health: false, money: false, fuel: false,
    toilets: false, parcel: false, recycling: false, everyday: false, services: false, tourism: false, parking: false,
    cameras: true, alpr: true, webcams: true, speedcams: true, transit: true, vehicles: true, flights: true,
    ships: false, autobahn: true, fuelprices: false, emergency: false, wifi: false, antennas: false,
    weather: false, radar: false, landvalue: false, trafficflow: false, scooters: false, cars: false, bikes: false, warnings: false, air: false, parklive: false, chargers: false, lez: false, lifts: false, radiation: false, gauges: false, quakes: false, wiki: false, photos: false, windycams: false,
  },
  custom: {},                      // eingeschaltete eigene Quellen: { id: true }
  customSources: [],               // [{ id, name, url, color, type }] (Dateiinhalt separat gespeichert)
  photoFilter: { from: '', to: '' },
  hideClosed: false,
  shopLogos: true,                 // Ladenlogos (REWE, dm …) statt der normalen Symbole
  indoorOffer: true,               // Knopf „… von innen“, wenn die Karte nah über einem Gebäude mit Innenplan steht
  camWarn: false,                  // Blitzerwarner (nur bei eingeschaltetem Standort, App im Vordergrund)
  camWarnSec: 15,                  // so viele Sekunden vor dem Blitzer melden (mindestens der Weg zum sanften Abbremsen)
  camWarnAngle: 60,
  camWarnBg: true,                 // Blitzerwarner läuft im Hintergrund weiter (nativer Standort-Dienst)
  minZoomPlaces: 15,
  maxPlaces: 2500,
  overpassUrl: 'https://overpass-api.de/api/interpreter',
  flightSources: { adsbfi: true, adsblol: false },
  flightsBlueOnly: false,          // nur Rettung/Polizei/Feuerwehr/SAR-Luftfahrzeuge
  flightRefreshSec: 10,
  tankerkoenigKey: '',
  windyKey: '',
  tomtomKey: '',
  profiles: [],                    // [{ id, name, glyph, layers, custom }] – Ebenen-Profile
  activeProfile: 'default',         // zuletzt eingeschaltetes Profil: dorthin kommen neu eingeschaltete Ebenen
  activeProfiles: [],               // alle eingeschalteten Profile (gezeigt werden die Ebenen aller zusammen); alle aus: leer und activeProfile ''
  loose: [],                        // ohne Profil von Hand eingeschaltete Ebenen (eigene Quellen als 'c:…')
  carOnly: true,                    // beim Autofahren nur das Profil „Autofahren“, andere Profile pausieren
  marks: [],                       // markierte Fahrzeuge [{ type, id, name, layer, lat, lon, t, end? }] – end: Ankunft am Ziel (Bus/Bahn)
  favs: [],                        // Favoriten [{ id, layer, name, lat, lon, t, osm, tags, note? }] (favdata.js)
  favShow: true,                   // Favoriten immer auf der Karte zeigen, auch wenn ihre Ebene aus ist
  pins: [],                        // eigene Punkte (lange gedrückt) [{ id, name, lat, lon, icon?, color?, t? }] – id „parked“ = geparktes Auto, t = seit wann, until = Parkzeit bis, lead = Minuten vorher erinnern, disc = Parkscheibe { from angekommen, set eingestellt }
  routes: [],                      // gemerkte Strecken ohne Zeit [{ id, from, to, via? }] – Ort: { name, lat, lon, stopId?, stay? (Aufenthalt in min) } oder { me: true }
  histMap: '',                     // historische Karte (siehe HIST_MAPS), '' = aus
  histOpacity: 1,
  voiceBg: true,                   // auch bei ausgeschaltetem Bildschirm ansagen (Auto, Fahrrad, zu Fuß)
  camVoice: true,                  // Blitzer ansagen (Entfernung und erlaubtes Tempo), nicht nur Ton und Nachricht
  cheeky: false,                   // Freche Sprüche in den Ansagen (Cheeky.kt)
  fuelType: 'e10',                 // Tanken unterwegs: e5 | e10 | diesel
  parkDisc: false,                 // Parkzeit: zuletzt „Parkscheibe“ (sonst „Parkschein“) gewählt
  chargeKw: 50,                    // Laden unterwegs: Mindestleistung in kW (0 = alle)
  voiceOut: 'auto',                // Ansagen über: auto | bt (Auto, Kopfhörer) | phone (Lautsprecher des Handys)
  voiceLang: 'de',                 // Sprache der Ansagen: de | en (die App selbst bleibt deutsch)
  sound: 'voice',                  // Ton unterwegs: voice (Ansagen) | tone (nur Signaltöne) | off (stumm)
  carTurn: true,                   // Auto: Karte dreht sich in Fahrtrichtung mit
  carAuto: true,                   // Profil „Autofahren“ geht mit jeder Autofahrt an
  carSet: false,                   // carOpts gilt (sonst noch nie benutzt: aktuelle Einstellungen übernehmen)
  carOpts: { sound: 'voice', camVoice: true, camWarn: false },   // Einstellungen des Profils „Autofahren“
  carBack: '',                     // solange das Profil läuft: vorheriges Profil und dessen Einstellungen (JSON)
  tour: true,                      // Tutorial nach Updates zeigen
  tourSeen: '',                    // für diese Version schon gezeigt
  camLaw: false,                   // Rechtshinweis zum Blitzerwarner bestätigt
  songTitle: false,                // Songtitel daneben (braucht die Zustimmung in Android)
  navMusic: true,                  // Musiksteuerung während einer Route
  parkIcon: '',                    // zuletzt gewähltes Symbol fürs geparkte Fahrzeug (z. B. motorbike)
  parkLast: [],                    // der Parkplatz vor dem aktuellen: [] oder [{ lat, lon, t, spot? }]
  parkAsk: true,                   // nach einer Autofahrt fragen, wo das Auto steht
  screenOn: 'nav',                 // Display bleibt an: off | nav (Zielführung) | app (immer, solange die App offen ist)
  exitAlarm: true,                 // Ausstiegs-Wecker (Bus & Bahn)
  exitAlarmV: 0,                   // 1 = einmalig auf „an“ gestellt, 2 = nach der Benachrichtigungs-Erlaubnis gefragt
  landTip: false,                  // Hinweis „Auf die Karte tippen zeigt Suche und Knöpfe“ schon gezeigt (Querformat)
  navTip: false,                   // … und im Hochformat
  exitTip: false,                  // Hinweis auf den Wecker schon gezeigt
  routeMode: 'pt',                 // Fenster „Verbindung“: pt = Bus & Bahn, car = Auto, bike = Fahrrad, foot = zu Fuß
  ferries: true,                   // Strecken und Verbindungen dürfen über Fähren führen
  vehicle: 'car',                  // Autostrecke mit: car (Auto) | moto (Motorrad) | camper (Wohnmobil)
  camper: { h: 3, w: 2.3, l: 7, t: 3.5 },   // Maße des Wohnmobils: Höhe, Breite, Länge (m), zulässiges Gewicht (t)
  breakAfter: 120,                 // Pausen-Erinnerung nach so vielen Minuten Fahrt (0 = aus)
  limitShow: true,                 // Tempolimit neben dem eigenen Tempo zeigen (Zielführung mit dem Auto)
  limitWarn: 0,                    // Ton, wenn man so viel km/h schneller ist (0 = aus)
  noMotorway: false, noToll: false,   // Autobahn / Maut meiden
  trip: { car: { use: 0, fuel: '', price: 0 }, moto: { use: 0, fuel: '', price: 0 }, camper: { use: 0, fuel: 'diesel', price: 0 } },   // Kosten der Fahrt: Verbrauch auf 100 km (0 = nicht eingetragen), Kraftstoff ('' = wie fuelType), eigener Preis (0 = aktueller)
  routeBike: { on: false, start: true, mid: true, end: true, carry: false },   // Verbindungssuche: Fahrrad einbeziehen
  watches: [],                     // Beobachtungskreise [{ id, name, lat, lon, r, cats, notify, active }]
  watchShow: true,                 // Beobachtungskreise auf der Karte zeigen
  envWarn: false,                  // Umweltwarnungen rund um den Standort
  envWarnR: 25,                    // Radius in km
  envWarnBg: true,                 // auch im Hintergrund prüfen (hält die App wach)
  envWarnCats: { weather: true, extremes: true, nina: true, quakes: true, gauges: true, radiation: true, air: true, pollen: false },
  watchBg: false,                  // auch im Hintergrund prüfen
  backupAuto: false, backupEncrypt: false, backupWithKeys: false, backupPw: '', backupLast: '',
  trackStay: 10, trackAddr: false, // eigener Verlauf: Aufenthalt ab so vielen Minuten, Adressen nachschlagen (alles andere dazu liegt in Track.kt)
  bugAuto: false, bugToken: '',    // Fehler von selbst an GitHub senden (bugsend.js); Token nur auf dem Gerät
  githubToken: '',                 // nicht mehr genutzt (Repository öffentlich); wird beim Start geleert
  updateCheck: { at: 0, latest: '', beta: false, cur: '', curBeta: false },   // cur: Version, zu der curBeta gehört
  updateBeta: false,              // auch Beta-Versionen anbieten (Standard aus)
  updateBetaV: 0,                 // Stand der einmaligen Rücksetzung des Beta-Schalters
  updateEveryH: 6, updateLater: { v: '', at: 0 },
  wikiLang: 'de',
  view: { lat: 51.1657, lon: 10.4515, zoom: 6 },
};

function merge(base, over) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const k of Object.keys(over || {})) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    const b = base ? base[k] : undefined;
    const o = over[k];
    // Falscher Typ (z. B. beschädigter Speicher): Standardwert behalten
    if (b != null && o != null && (typeof b !== typeof o || Array.isArray(b) !== Array.isArray(o))) continue;
    if (typeof o === 'number' && !Number.isFinite(o)) continue;
    if (b != null && o == null) continue;   // leerer Wert statt Zahl/Text (beschädigter Speicher): sonst startet z. B. die Karte nicht
    out[k] = (b && typeof b === 'object' && !Array.isArray(b) && o && typeof o === 'object') ? merge(b, o) : o;
  }
  return out;
}

// Eigene Quellen nur mit gültigen Feldern übernehmen
function sanitize(st) {
  st.customSources = (st.customSources || []).filter((c) => c && typeof c === 'object' && typeof c.id === 'string' && /^[a-z0-9]+$/i.test(c.id))
    .map((c) => ({ ...c, name: String(c.name || 'Quelle'), color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#f43f5e',
      url: typeof c.url === 'string' && /^https:\/\//.test(c.url) ? c.url : undefined }));
  // Nur die Werte, die die Einstellungen anbieten (Schutz vor beschädigtem Speicher, z. B. 0 s Aktualisierung)
  const pick = (k, allowed) => { if (!allowed.includes(st[k])) st[k] = DEFAULTS[k]; };
  delete st.aisKey;   // aisstream.io: bis 1.68 der Schlüssel für Schiffe, nicht mehr gebraucht
  pick('theme', ['dark', 'light', 'system']);
  pick('style', ['standard', 'neon']);
  pick('envWarnR', [1, 5, 10, 25, 50, 100]);
  pick('minZoomPlaces', [11, 12, 13, 14, 15, 16, 17]);
  pick('maxPlaces', [1000, 2500, 5000, 10000, 20000]);
  pick('flightRefreshSec', [5, 10, 30, 60]);
  pick('wikiLang', ['de', 'en']);
  pick('voiceOut', ['auto', 'bt', 'phone']);
  pick('voiceLang', ['de', 'en']);
  pick('screenOn', ['off', 'nav', 'app']);
  pick('sound', ['voice', 'tone', 'off']);
  pick('breakAfter', [0, 60, 90, 120, 180]);
  pick('limitWarn', [0, 5, 10, 20]);
  pick('vehicle', ['car', 'moto', 'camper']);
  for (const [k, lo, hi] of [['h', 1, 4.5], ['w', 1, 3], ['l', 2, 20], ['t', 0.5, 40]]) if (!(st.camper[k] >= lo && st.camper[k] <= hi)) st.camper[k] = DEFAULTS.camper[k];
  for (const [k, t] of Object.entries(st.trip)) if (!t || typeof t !== 'object' || Array.isArray(t)) st.trip[k] = { ...DEFAULTS.trip[k] };
  for (const t of Object.values(st.trip)) { if (!(t.use >= 0 && t.use < 100)) t.use = 0; if (!(t.price >= 0 && t.price < 10)) t.price = 0; if (!['', 'e5', 'e10', 'diesel', 'strom'].includes(t.fuel)) t.fuel = ''; }
  pick('camWarnSec', [5, 10, 15, 20, 30]);
  if (!['voice', 'tone', 'off'].includes(st.carOpts.sound)) st.carOpts.sound = 'voice';
  if (st.carBack.length > 2000) st.carBack = '';
  const bools = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {})
    .filter(([k, v]) => /^[a-z0-9]{1,40}$/i.test(k) && typeof v === 'boolean'));
  st.profiles = (Array.isArray(st.profiles) ? st.profiles : []).filter((p) => p && typeof p === 'object' && typeof p.id === 'string' && /^[a-z0-9]{1,20}$/i.test(p.id))
    .slice(0, 30).map((p) => ({ id: p.id, name: String(p.name || 'Profil').slice(0, 40), glyph: typeof p.glyph === 'string' ? p.glyph.slice(0, 40) : 'star',
      layers: bools(p.layers), custom: bools(p.custom) }));
  const isProf = (id) => id === 'default' || id === 'auto' || st.profiles.some((p) => p.id === id);
  const none = st.activeProfile === '' && Array.isArray(st.activeProfiles) && !st.activeProfiles.length;   // alle Profile aus (seit 1.71)
  if (!none && !isProf(st.activeProfile)) st.activeProfile = 'default';
  st.activeProfiles = [...new Set((Array.isArray(st.activeProfiles) ? st.activeProfiles : []).filter(isProf))].slice(0, 31);
  if (!none && !st.activeProfiles.includes(st.activeProfile)) { if (st.activeProfiles.length) st.activeProfile = st.activeProfiles.at(-1); else st.activeProfiles = [st.activeProfile]; }
  st.loose = (Array.isArray(st.loose) ? st.loose : []).filter((x) => typeof x === 'string' && /^(c:)?[a-z0-9]{1,40}$/i.test(x)).slice(0, 300);
  if (typeof st.githubToken !== 'string' || st.githubToken.length > 300) st.githubToken = '';
  if (![5, 10, 15, 30].includes(st.trackStay)) st.trackStay = 10;
  if (typeof st.bugToken !== 'string' || !/^[A-Za-z0-9_]{0,260}$/.test(st.bugToken)) st.bugToken = '';
  if (typeof st.backupPw !== 'string' || st.backupPw.length > 200) st.backupPw = '';
  if (![0, 1, 3, 6, 12, 24, 48].includes(st.updateEveryH)) st.updateEveryH = 6;
  if (!st.updateLater || typeof st.updateLater.v !== 'string' || !Number.isFinite(st.updateLater.at)) st.updateLater = { v: '', at: 0 };
  const RAD = [0.5, 1, 2, 5, 10, 20, 50, 100];
  st.watches = (Array.isArray(st.watches) ? st.watches : []).filter((w) => w && typeof w === 'object' && typeof w.id === 'string' && /^[a-z0-9]{1,20}$/i.test(w.id)
    && Number.isFinite(w.lat) && Number.isFinite(w.lon) && Math.abs(w.lat) <= 85 && Math.abs(w.lon) <= 180).slice(0, 10)
    .map((w) => {
      // Zone mit selbst gesetzten Punkten: 3–60 gültige [lat, lon]
      const poly = Array.isArray(w.poly) ? w.poly.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 85 && Math.abs(p[1]) <= 180).slice(0, 60).map((p) => [p[0], p[1]]) : null;
      return { id: w.id, name: String(w.name || 'Kreis').slice(0, 40), lat: w.lat, lon: w.lon, r: RAD.includes(w.r) ? w.r : 5,
        ...(poly && poly.length >= 3 ? { poly } : {}),
        cats: bools(w.cats), notify: w.notify !== false, active: w.active !== false };
    });
  st.favs = cleanFavs(st.favs, st.marks);   // vor 1.73 „markierte“ Orte werden Favoriten
  const MT = ['flight', 'ship', 'vehicle'];
  st.marks = (Array.isArray(st.marks) ? st.marks : []).filter((m) => m && typeof m === 'object' && MT.includes(m.type)
    && (typeof m.id === 'string' || typeof m.id === 'number') && String(m.id).length <= 120).slice(0, 50)
    .map((m) => ({ type: m.type, id: String(m.id), name: String(m.name || '').slice(0, 80), layer: typeof m.layer === 'string' ? m.layer.slice(0, 30) : '',
      lat: Number.isFinite(m.lat) && Math.abs(m.lat) <= 90 ? m.lat : null, lon: Number.isFinite(m.lon) && Math.abs(m.lon) <= 180 ? m.lon : null,
      t: Number.isFinite(m.t) ? m.t : 0, ...(Number.isFinite(m.end) && m.end > 0 ? { end: m.end } : {}) }));
  // Stellplatz des geparkten Autos: { garage, level, place, note } – nur ausgefüllte Angaben
  const spotOf = (o) => { const n = {}; if (o && typeof o === 'object') for (const [k, len] of [['garage', 80], ['level', 20], ['place', 20], ['note', 80]]) { const v = typeof o[k] === 'string' ? o[k].trim().slice(0, len) : ''; if (v) n[k] = v; } return Object.keys(n).length ? { spot: n } : {}; };
  const okPos = (o) => o && Number.isFinite(o.lat) && Number.isFinite(o.lon) && Math.abs(o.lat) <= 90 && Math.abs(o.lon) <= 180;
  if (!['pt', 'car', 'bike', 'foot'].includes(st.routeMode)) st.routeMode = 'pt';
  st.pins = (Array.isArray(st.pins) ? st.pins : []).filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && /^[a-z0-9]{1,20}$/i.test(x.id) && okPos(x)).slice(0, 203)   // 200 eigene, dazu Auto, Zuhause und Arbeit
    .map((x) => ({ id: x.id, name: String(x.name || '').slice(0, 80), lat: x.lat, lon: x.lon,
      ...(typeof x.icon === 'string' && /^[a-z0-9-]{1,30}$/.test(x.icon) ? { icon: x.icon } : {}),
      ...(typeof x.color === 'string' && /^#[0-9a-f]{6}$/i.test(x.color) ? { color: x.color.toLowerCase() } : {}),
      ...(Number.isFinite(x.t) && x.t > 0 ? { t: x.t } : {}), ...(Number.isFinite(x.until) && x.until > 0 ? { until: x.until } : {}), ...([5, 10, 15, 30].includes(x.lead) ? { lead: x.lead } : {}),
      ...(x.until > 0 && x.disc?.set > 0 && x.disc.from > 0 && Number.isFinite(x.disc.set) && Number.isFinite(x.disc.from) ? { disc: { from: x.disc.from, set: x.disc.set } } : {}), ...spotOf(x.spot) }));
  if (typeof st.parkIcon !== 'string' || !/^[a-z0-9-]{0,30}$/.test(st.parkIcon)) st.parkIcon = '';
  st.parkLast = (Array.isArray(st.parkLast) ? st.parkLast : []).filter(okPos).slice(0, 1).map((x) => ({ lat: x.lat, lon: x.lon, t: x.t > 0 ? x.t : 0, ...spotOf(x.spot) }));
  const place = (o) => (o && o.me === true ? { me: true, name: 'Mein Standort' } : okPos(o) ? { name: String(o.name || '').slice(0, 120), lat: o.lat, lon: o.lon,
    ...(typeof o.stopId === 'string' && /^[\w:.-]{3,120}$/.test(o.stopId) ? { stopId: o.stopId } : {}), ...(Number.isInteger(o.stay) && o.stay >= 0 && o.stay <= 1440 ? { stay: o.stay } : {}) } : null);
  st.routes = (Array.isArray(st.routes) ? st.routes : []).filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && /^[a-z0-9]{1,20}$/i.test(r.id))
    .map((r) => { const via = (Array.isArray(r.via) ? r.via : []).map(place).filter(Boolean).slice(0, 5); return { id: r.id, from: place(r.from), to: place(r.to), ...(via.length ? { via } : {}) }; }).filter((r) => r.from && r.to).slice(0, 30);
  if (typeof st.histMap !== 'string' || st.histMap.length > 40) st.histMap = '';
  if (!(st.histOpacity >= 0.2 && st.histOpacity <= 1)) st.histOpacity = 1;
  if (Math.abs(st.view.lat) > 85 || Math.abs(st.view.lon) > 180 || st.view.zoom < 1 || st.view.zoom > 20) st.view = { ...DEFAULTS.view };
  return st;
}

// Alte Einstellung „Sprachansagen an/aus“: aus = nur noch Töne (der Ton vor Blitzern kam auch bisher ohne Ansagen)
function soundOf(raw) {
  for (const o of [raw, raw.carOpts]) if (o && typeof o === 'object') { if (!o.sound) o.sound = o.voice === false ? 'tone' : 'voice'; delete o.voice; }
}

/** Gab es beim Start schon Einstellungen? Sonst ist die App ganz neu auf dem Gerät */
export const hadSettings = (() => { try { return localStorage.getItem(KEY) != null; } catch ($e) { oops($e); return false; } })();
const load = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    // Einmalig (1.49): Beta-Schalter überall auf Aus setzen; danach gilt die eigene Wahl
    if (raw && typeof raw === 'object' && raw.updateBetaV !== 1) { raw.updateBeta = false; raw.updateBetaV = 1; }
    // Einmalig (1.59): Ausstiegs-Wecker überall an; danach gilt die eigene Wahl
    if (raw && typeof raw === 'object' && !(raw.exitAlarmV > 0)) { raw.exitAlarm = true; raw.exitAlarmV = 1; }
    // Einmalig (1.60): Ampeln ins Profil „Autofahren“ aufnehmen (abwählbar)
    const cp = Array.isArray(raw?.profiles) && raw.profiles.find((p) => p?.id === 'auto'); if (cp?.layers && cp.layers.signals === undefined) cp.layers.signals = true;
    // Einmalig (1.60): Schalter „Sprachansagen“ wird zu Ansagen / Töne / Stumm
    if (raw && typeof raw === 'object' && !raw.sound) soundOf(raw);
    return sanitize(merge(DEFAULTS, raw));
  }
  catch ($e) { oops($e); return merge(DEFAULTS, {}); }
};
let state = load();

const listeners = new Set();

export const settings = {
  get: () => state,
  /** Neu vom Speicher lesen (unsichtbare Seite für Assistenten-Apps: geändert wird nur in der Karte) */
  reload() { state = load(); },
  set(patch) {
    state = merge(state, patch);
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch ($e) { oops($e); /* Speicher voll: Einstellung gilt bis zum Neustart */ }
    listeners.forEach((fn) => fn(state, patch));
  },
  onChange(fn) { listeners.add(fn); },
  reset() { localStorage.removeItem(KEY); state = merge(DEFAULTS, {}); listeners.forEach((fn) => fn(state, state)); },
};
