// Einstellungen, lokal auf dem Gerät gespeichert (localStorage der App).

const KEY = 'umsicht.settings.v1';

export const DEFAULTS = {
  theme: 'dark',                   // system | light | dark
  baseMap: 'auto',                 // siehe BASE_MAPS (auto = passend zum Design)
  overlays: { railway: false },
  layers: {
    shops: true, food: true, health: false, money: false, fuel: false,
    toilets: false, services: false, tourism: false, parking: false,
    cameras: true, alpr: true, webcams: true, speedcams: true, transit: true, vehicles: true, flights: true,
    ships: false, autobahn: true, fuelprices: false, emergency: false, wifi: false, antennas: false,
    weather: false, radar: false, gauges: false, quakes: false, wiki: false, photos: false, windycams: false,
  },
  custom: {},                      // eingeschaltete eigene Quellen: { id: true }
  customSources: [],               // [{ id, name, url, color, type }] (Dateiinhalt separat gespeichert)
  photoFilter: { from: '', to: '' },
  hideClosed: false,
  minZoomPlaces: 15,
  maxPlaces: 2500,
  overpassUrl: 'https://overpass-api.de/api/interpreter',
  flightSources: { adsbfi: true, adsblol: false },
  flightRefreshSec: 10,
  aisKey: '',
  tankerkoenigKey: '',
  windyKey: '',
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
  pick('theme', ['dark', 'light', 'system']);
  pick('minZoomPlaces', [13, 14, 15, 16, 17]);
  pick('maxPlaces', [1000, 2500, 5000]);
  pick('flightRefreshSec', [5, 10, 30, 60]);
  pick('wikiLang', ['de', 'en']);
  if (Math.abs(st.view.lat) > 85 || Math.abs(st.view.lon) > 180 || st.view.zoom < 1 || st.view.zoom > 20) st.view = { ...DEFAULTS.view };
  return st;
}

let state = (() => {
  try { return sanitize(merge(DEFAULTS, JSON.parse(localStorage.getItem(KEY) || '{}'))); }
  catch { return merge(DEFAULTS, {}); }
})();

const listeners = new Set();

export const settings = {
  get: () => state,
  set(patch) {
    state = merge(state, patch);
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch { /* Speicher voll: Einstellung gilt bis zum Neustart */ }
    listeners.forEach((fn) => fn(state, patch));
  },
  onChange(fn) { listeners.add(fn); },
  reset() { localStorage.removeItem(KEY); state = merge(DEFAULTS, {}); listeners.forEach((fn) => fn(state, state)); },
};
