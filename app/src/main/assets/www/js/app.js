import { addNative, clearErrors, flush as flushLog, oops, setup as setupLog } from './errlog.js'; // zuerst: hält auch Fehler beim Start fest
import { bindBug, bugHtml } from './bugui.js';
import { initSend, kick as kickSend } from './bugsend.js';
import { settings, hadSettings } from './settings.js';
import { LAYERS, GROUPS, KIND, LAYER_BY_ID, OSM_LAYERS, kindLabel, classifyAll, applyLayerPalette, toneOf, recyclingList, words, CUISINE, SPECIALITY, levelsOf, levelName } from './layers.js';
import { fetchPlaces, fetchFlights, flightGap, FLIGHT_SOURCES, ShipStream, NAV_STATUS, shipTypeLabel,
  fetchDepartures, fetchVehicles, joinPlaces, joinPaced, relayer, vehiclePos, modeInfo, fetchWiki, fetchWikiSummary, searchPlaces, fetchRegion, distM,
  warmDepartures, fetchTrip, TRIP_AGE, nearestIndex, fetchPlanePhoto, ROLE_INFO, isHeli, isGyro, geocodeTT, searchCategory, fetchOsmObject, fetchOsmTags, fetchPlaceImages, stopNameWithCity, reverseAddress } from './sources.js';
import { OVERPASS_SERVERS } from './overpass.js';
import { ticketOptions } from './tickets.js';
import { createRouting } from './routing.js';
import { loadAutobahn, loadWeather, radarTileUrl, loadGauges, loadQuakes, loadFuelPrices, fuelAt, loadWorldCams,
  toGeoJSON, fetchCustomSource } from './connectors.js';
import { status as hoursStatus, week as hoursWeek, peek as hoursPeek, hoursReady, hoursValid, loadHours, setRegion, dump as hoursDump, restore as hoursRestore } from './hours.js';
import { ENV_CATS, ENV_RADII, startEnvWarn, stopEnvWarn, getEnvLog, clearEnvLog, checkEnv } from './envwarn.js';
import { createSizes, hitAt, quickDraw, SYM } from './symbols.js';
import { IconMarker, ShipMarker, glyphForTags, MODE_GLYPH, ic, iconName, setIconStyle, setSelKey, setShopLogos } from './icons.js';
import { sameGlyph } from './brands.js';
import { WATCH_CATS, RADII, getLog, clearLog, startWatchEngine, stopWatchEngine, resetWatchState, zoneGeom } from './watch.js';
import { backupFileName, buildBackup, encryptBackup, readBackup, applyBackup } from './backup.js';
import { covered, drawNow, frameLoop, resting } from './loop.js';
import { installedVersion, buildTime, newer, fetchLatest, canInstall, install as installUpdate } from './update.js';
import { fillTripTracks, fillDepartureTracks, dbStation } from './iris.js';
import { loadScooters, loadCars, loadBikes, photon } from './sharing.js';
import { groupNear, nearOf, stackTitle, bestLook } from './stack.js';
import { freeMap, initLand, tapMap } from './land.js';
import { createBases, isBase } from './bases.js';
import { createFavs } from './favs.js';
import { createTrack } from './trackui.js';
import { createAssist } from './assistui.js';
import { createOpenIn } from './openin.js';
import { createSos } from './sos.js';
import { createShare, mapBtns, shareBtn } from './share.js';
import { createMusic, songCan, songOk } from './music.js';
import { createFollow } from './follow.js';
import { createGlide } from './glide.js';
import { describe, fromNom, fromPhoton, fromTT, hitColor, hitIcon, forgetPlaces, hitLine, HIT_GROUPS, mark, matchPlaces, parseCoords, parsePlus, QUICK, rank, splitIn, textScore } from './finder.js';
import { CAM_SEC, CAM_SEC_TEXT, CAR, LAW, LAW_SHORT, carProfile, createDrive, SCREEN, SCREEN_TEXT, SOUND_TEXT } from './drive.js';
import { loadWarnings, loadAir, loadParkingLive, loadRadiation } from './envdata.js';
import { loadChargers, loadZones, loadLifts } from './opendata.js';
import { again as retryTiles, installTiles } from './tiles.js';
import { DE_IN, underLayer, stateLayer, loadBorders, hidesUnder, PHOTO, PARCELS, nasaUrl } from './mapstyles.js';
import { BORIS_STATES, borisLayers, borisAt, statesAt, statesIn, vectorZones, BORIS_MIN_ZOOM, VECTOR_MIN_ZOOM } from './boris.js';
import { norm, fuzzyScore, forgetSearch, matchCategory, suggestCategories, isLineQuery, isLongDistance, lineMatches, pinMatches } from './search.js';
import { breathe, pacer } from './pace.js';
import { findPlaces, savePlaces, clearPlacesCache, placesCacheInfo, findGeneric, saveGeneric, dropGeneric, onStorageBack } from './pcache.js';
import { camReach, camSpeech, hush, LANGS, langAdj, onText, otherLang, sampleText, say, SOUND, soundOn, tone, toneReady, voiceAvail, voiceFix, voiceInfo, voiceLang, voiceOn, voicePrepare, voiceRoute, voiceWhy, vt } from './voice.js';
import { createVoices } from './voices.js';
import { clearSavedRoutes } from './navstore.js';
import { openExternal, openRental, openViewer, httpJson, isNative, nativeCall, nativeHas, nativeSync } from './net.js';

const $ = (s) => document.querySelector(s);
const PLAIN = Object.prototype;
const esc = (s) => (s && typeof s === 'object' && Object.getPrototypeOf(s) === PLAIN ? '' : String(s ?? '')).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));   // kaputte Daten (Objekt statt Text) nicht als „[object Object]“ zeigen
const S = () => settings.get();
document.querySelectorAll('[data-ic]').forEach((el) => { el.innerHTML = ic(el.dataset.ic); });

// ---------------------------------------------------------------------------
// Design
let isDark = true;
let styleKey = '';
function applyTheme() {
  const t = S().theme;
  const style = S().style === 'neon' ? 'neon' : 'standard';
  // Neon Style ist immer dunkel
  isDark = style === 'neon' || t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  document.documentElement.dataset.style = style;
  if (style !== styleKey) {
    const first = !styleKey;
    styleKey = style;
    applyLayerPalette(style);
    setIconStyle(style);
    if (!first) restyleAll();
  }
  if (window.UmsichtNative?.setDarkBars) window.UmsichtNative.setDarkBars(isDark);
  if (typeof applyBaseMap === 'function' && map) { applyBaseMap(); indoor?.redraw(); }
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme());

// ---------------------------------------------------------------------------
// Karte
const OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const BKG_YEAR = new Date().getFullYear();
const BKG_ATTR = `© GeoBasis-DE / <a href="https://www.bkg.bund.de">BKG</a> (${BKG_YEAR}) <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>`;
const BKG_TILES = (k) => `https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_${k}/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png`;
const NRW_B = [[50.15, 5.72], [52.61, 9.6]];
const BASE_MAPS = {
  auto: { name: 'Automatisch', desc: 'Passend zum Design (Dunkel, Hell oder Neon)' },
  neon: { name: 'Neon', desc: 'Fast schwarz, graue Straßen (zum Neon Style)', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', max: 19, attr: OSM_ATTR, filter: 'neon' },
  dark: { name: 'Dunkel', desc: 'OpenStreetMap, nachtblau', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', max: 19, attr: OSM_ATTR, filter: 'dark' },
  osm: { name: 'Hell', desc: 'OpenStreetMap klassisch', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', max: 19, attr: OSM_ATTR },
  esridark: { name: 'Dunkelgrau', desc: 'Esri Canvas, sehr ruhig', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', max: 16, attr: 'Karte © Esri, HERE, Garmin, OSM' },
  oepnv: { name: 'ÖPNV-Karte', desc: 'Bus- und Bahnlinien', url: 'https://tile.memomaps.de/tilegen/{z}/{x}/{y}.png', max: 18, attr: OSM_ATTR + ', memomaps.de' },
  topo: { name: 'Topografie', desc: 'Höhenlinien, Gelände', url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', max: 17, attr: OSM_ATTR + ', SRTM, © OpenTopoMap (CC-BY-SA)', sub: 'abc' },
  sat: { name: 'Satellit', desc: 'Luftbilder (Esri)', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', max: 19, attr: 'Bilder © Esri, Maxar, Earthstar Geographics' },
  // under: Karte, die außerhalb des Gebiets darunter liegt; max kleiner als 19: darüber die Karte „hi“ (sonst OpenStreetMap)
  bmde: { name: 'basemap.de', desc: 'Amtliche Karte, nur Deutschland', url: BKG_TILES('farbe'), max: 19, attr: BKG_ATTR, under: 'osm', rects: DE_IN },
  bmgrau: { name: 'basemap.de grau', desc: 'Amtliche Karte, ruhig, nur Deutschland', url: BKG_TILES('grau'), max: 19, attr: BKG_ATTR, under: 'osm', rects: DE_IN },
  // Kürzel stammt aus der Zeit, als es nur NRW gab (steht so in gespeicherten Einstellungen)
  dopnrw: { name: 'Luftbild Deutschland', desc: 'Amtlich und sehr scharf: BB, BE, BW, BY, HE, MV, NI, NW, RP, SL, SN, TH (ab Zoom 13)', max: 19, under: 'sat', labels: true, ready: loadBorders, cover: hidesUnder(PHOTO),
    layer: (o) => stateLayer(L, PHOTO, { ...o, jpg: true, what: 'Luftbild', spare: BASE_MAPS.sat.url, minZoom: 13, bounds: L.latLngBounds([[47.2, 5.8], [54.8, 15.1]]) }),
    pv: 'https://isk.geobasis-bb.de/mapproxy/dop20c/service/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=bebb_dop20c&STYLES=&CRS=EPSG:3857&FORMAT=image/jpeg&WIDTH=320&HEIGHT=200&BBOX=1487200,6893300,1488800,6894300' },
  nasa: { name: 'Satellit von gestern', desc: 'NASA, jeden Tag neu – mit Wolken (nah: Esri)', url: nasaUrl, native: 9, max: 11, hi: 'sat', attr: 'Tagesbild: <a href="https://www.earthdata.nasa.gov/">NASA GIBS / ESDIS</a>', labels: true, pvTile: [5, 16, 10] },
};
// Beschriftung über dem Satellitenbild (Orte, Grenzen, Straßen)
const SAT_LABELS = [
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
];
// Historische Karten (amtliche Kartendienste, offene Lizenz) – nur in ihrem Gebiet, darüber gelegt
const NRW_ATTR = 'Historische Karte © GeoBasis-DE / NRW (dl-de/zero-2-0)';
const BLN_ATTR = 'Historische Karte © Geoportal Berlin / Landesarchiv Berlin (dl-de/zero-2-0)';
const HH_ATTR = 'Historische Karte © Freie und Hansestadt Hamburg, LGV (dl-de/by-2-0)';
const HH_B = [[53.385, 8.405], [53.969, 10.357]];
const HIST_MAPS = {
  nrw1840: { name: 'NRW um 1840', desc: 'Preußische Uraufnahme 1836–1850 (ab Zoom 14)', region: 'Nordrhein-Westfalen', url: 'https://www.wms.nrw.de/geobasis/wms_nw_uraufnahme', layers: 'nw_uraufnahme_rw', bounds: NRW_B, attr: NRW_ATTR, minZoom: 14, go: [51.513, 7.465] },
  nrw1900: { name: 'NRW um 1900', desc: 'Preußische Neuaufnahme 1891–1912', region: 'Nordrhein-Westfalen', url: 'https://www.wms.nrw.de/geobasis/wms_nw_neuaufnahme', layers: 'nw_neuaufnahme', bounds: NRW_B, attr: NRW_ATTR, minZoom: 12, paper: true, go: [51.513, 7.465] },
  nrw1940: { name: 'NRW 1936–1945', desc: 'Topografische Karte 1:25 000 (ab Zoom 15)', region: 'Nordrhein-Westfalen', url: 'https://www.wms.nrw.de/geobasis/wms_nw_tk25_1936-1945', layers: 'nw_tk25_1936-1945', bounds: NRW_B, attr: NRW_ATTR, minZoom: 15, go: [51.513, 7.465] },
  bln1862: { name: 'Berlin 1862', desc: 'Hobrechtplan (Bebauungsplan)', region: 'Berlin', url: 'https://gdi.berlin.de/services/wms/hobrechtplan', layers: 'hobrechtplan', bounds: [[52.478, 13.282], [52.554, 13.457]], attr: BLN_ATTR, minZoom: 11, go: [52.517, 13.39] },
  bln1910: { name: 'Berlin 1910', desc: 'Straubes Übersichtsplan (Mitte)', region: 'Berlin-Mitte', url: 'https://gdi.berlin.de/services/wms/straubeplan', layers: 'straubeplan', bounds: [[52.474, 13.294], [52.58, 13.499]], attr: BLN_ATTR, minZoom: 12, go: [52.517, 13.39] },
  ...Object.fromEntries(['1925-1930', '1930-1940', '1940-1950', '1950-1960', '1960-1970', '1970-1980', '1980-1990', '1990-2000'].map((y) => ['hh' + y.slice(0, 4),
    { name: `Hamburg ${y.replace('-', '–')}`, desc: 'Historische Karte 1:5000', region: 'Hamburg', url: 'https://geodienste.hamburg.de/HH_WMS_Historische_Karte_1_5000', layers: 'jahrgang_' + y, bounds: HH_B, attr: HH_ATTR, minZoom: 11, go: [53.55, 9.99] }])),
};
let histLayer = null, histKey = '';
function applyHistMap() {
  if (!histHook) { histHook = true; map.on('zoomend', histZoomHint); }
  const k = Object.hasOwn(HIST_MAPS, S().histMap) ? S().histMap : '';
  if (k !== histKey) {
    if (histLayer) { map.removeLayer(histLayer); histLayer = null; }
    histKey = k;
    if (k) {
      const h = HIST_MAPS[k];
      // WMS in 512er-Kacheln (ein Viertel der Anfragen), nur im Gebiet der Karte, erst laden wenn die Karte ruht
      histLayer = L.tileLayer.wms(h.url, { layers: h.layers, styles: '', format: 'image/png', transparent: true, version: '1.3.0', tileSize: 512,
        bounds: L.latLngBounds(h.bounds), minZoom: h.minZoom, maxZoom: 19, attribution: h.attr, zIndex: 2, className: 'hist-tiles' + (h.paper ? ' paper' : ''),
        updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 1 }).addTo(map);
    }
  }
  if (histLayer) histLayer.setOpacity(S().histOpacity);
  document.documentElement.toggleAttribute('data-hist', !!k);
}
let histHintShown = false, histHook = false;
function histZoomHint() {
  const h = HIST_MAPS[histKey];
  if (h && map.getZoom() < h.minZoom && L.latLngBounds(h.bounds).contains(map.getCenter()) && !histHintShown) { histHintShown = true; toast(`${h.name}: erst ab näherer Zoomstufe sichtbar`); }
  if (h && map.getZoom() >= h.minZoom) histHintShown = false;
}
function setHistMap(k) {
  settings.set({ histMap: k });
  applyHistMap();
  const h = HIST_MAPS[k];
  if (h) {
    const inside = L.latLngBounds(h.bounds).contains(map.getCenter());
    if (!inside) { map.flyTo(h.go, Math.max(13, h.minZoom), { duration: 1 }); toast(`${h.name}: nur für ${h.region} – Karte springt dorthin`); }
    else if (map.getZoom() < h.minZoom) { map.setZoom(h.minZoom); toast(`${h.name} ab näherer Zoomstufe`); }
  }
}

// Zuschaltbare Karten-Ebenen auf OpenStreetMap-Basis (durchsichtige Kacheln über dem Kartenstil)
const ORM = '© OpenRailwayMap (CC-BY-SA), Daten © OSM';
const WMT = '© waymarkedtrails.org (CC-BY-SA), Daten © OSM';
// Jahr immer mitschicken: ohne Angabe zeichnet der Dienst alle Jahre übereinander, die Farben stimmen dann nicht
const CRASH_YEAR = 2025;
const CRASH_D = `Straßen mit Unfällen mit Verletzten im Jahr ${CRASH_YEAR} (Unfallatlas, ab Zoom 10)`;
const CRASH_L = [['#331da3', 'wenige'], ['#ffe900', 'mehrere'], ['#ff0000', 'viele']];
const CRASH = (who) => ({ url: 'https://www.wms.nrw.de/wms/unfallatlas', wms: `Beteiligung_${who}_5000,Beteiligung_${who}_250`, time: `${CRASH_YEAR}-01-01T00:00:00.000Z`, min: 10, max: 19, op: 0.9, attr: 'Unfälle: <a href="https://unfallatlas.statistikportal.de/">© Statistische Ämter des Bundes und der Länder</a> (dl-de/by-2-0)' });
const RAIN_D = 'Berechnet, keine Vorhersage. Ohne Bayern und Baden-Württemberg (ab Zoom 11)';
const RAIN_L = [['#ccecff', 'ab 10 cm'], ['#6e99ff', 'ab 50 cm'], ['#0033cc', 'ab 2 m']];
const RAIN = (l) => ({ url: 'https://sgx.geodatenzentrum.de/wms_starkregen', wms: l, min: 11, max: 19, op: 0.75, attr: `Starkregen: © <a href="https://www.bkg.bund.de">BKG</a> (${BKG_YEAR}) dl-de/by-2-0, <a href="https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_hwk_srg.pdf">Datenquellen</a>` });
const NOISE_L = [['#e2f2bf', 'ab 55 dB'], ['#f3c683', 'ab 60'], ['#cd463e', 'ab 65'], ['#75085c', 'ab 70'], ['#430a4a', 'ab 75']];
const NIGHT_L = [['#a0babf', 'ab 45 dB'], ['#b8d6d1', 'ab 50'], ...NOISE_L.slice(0, 4).map(([c], i) => [c, `ab ${55 + i * 5}`])];
const UBA_ATTR = (what) => `${what}: <a href="https://www.umweltbundesamt.de/">Umweltbundesamt</a> (dl-de/by-2-0)`;
const NOISE = (l) => ({ url: 'https://datahub.uba.de/server/services/VeLa/LK/MapServer/WMSServer', wms: l, min: 10, max: 19, op: 0.7, attr: UBA_ATTR('Lärm') });
const EBA = (l) => ({ url: 'https://geoinformation.eisenbahn-bundesamt.de/wms/isophonen', wms: l, min: 10, max: 19, op: 0.7, attr: 'Bahnlärm: © <a href="https://www.eba.bund.de/">Eisenbahn-Bundesamt</a> (dl-de/by-2-0)' });
const RESERVE = (l) => ({ url: 'https://datahub.uba.de/server/services/Lu/Schutzgebiete_Deutschlands/MapServer/WMSServer', wms: l, min: 10, max: 19, op: 0.9, attr: 'Schutzgebiete: Bundesamt für Naturschutz (BfN), <a href="https://sg.geodatenzentrum.de/web_public/gdz/lizenz/geonutzv.pdf">GeoNutzV</a>' });
// grp: Überschrift, unter der die Ebene und die folgenden stehen; every: so oft neu laden (Live-Bilder)
const OVERLAYS = {
  railway: { grp: 'Bahn', name: 'Gleise & Bahnanlagen', desc: 'Strecken, Bahnhöfe, Weichen (OpenRailwayMap)', glyph: 'train-track', url: 'https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png', max: 19, attr: ORM, op: 1 },
  railSpeed: { name: 'Bahn: Höchstgeschwindigkeit', desc: 'Strecken farbig nach km/h', glyph: 'train-front', url: 'https://{s}.tiles.openrailwaymap.org/maxspeed/{z}/{x}/{y}.png', max: 19, attr: ORM, op: 1 },
  railElectric: { name: 'Bahn: Elektrifizierung', desc: 'Oberleitung, Stromschiene, Spannung', glyph: 'plug-zap', url: 'https://{s}.tiles.openrailwaymap.org/electrification/{z}/{x}/{y}.png', max: 19, attr: ORM, op: 1 },
  railSignals: { name: 'Bahn: Signale', desc: 'Signale und Zugsicherung', glyph: 'triangle-alert', url: 'https://{s}.tiles.openrailwaymap.org/signals/{z}/{x}/{y}.png', max: 19, attr: ORM, op: 1 },
  hiking: { grp: 'Wege und Gelände', name: 'Wanderwege', desc: 'Markierte Wanderrouten (Waymarked Trails)', glyph: 'footprints', url: 'https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png', max: 18, attr: WMT, op: 1 },
  cycling: { name: 'Radwege & Radrouten', desc: 'Ausgeschilderte Radrouten', glyph: 'bike', url: 'https://tile.waymarkedtrails.org/cycling/{z}/{x}/{y}.png', max: 18, attr: WMT, op: 1 },
  mtb: { name: 'Mountainbike-Strecken', desc: 'MTB-Routen', glyph: 'mountain', url: 'https://tile.waymarkedtrails.org/mtb/{z}/{x}/{y}.png', max: 18, attr: WMT, op: 1 },
  riding: { name: 'Reitwege', desc: 'Markierte Reitrouten', glyph: 'paw-print', url: 'https://tile.waymarkedtrails.org/riding/{z}/{x}/{y}.png', max: 18, attr: WMT, op: 1 },
  slopes: { name: 'Pisten & Loipen', desc: 'Wintersport-Routen', glyph: 'snowflake', url: 'https://tile.waymarkedtrails.org/slopes/{z}/{x}/{y}.png', max: 18, attr: WMT, op: 1 },
  hillshade: { name: 'Gelände (Schummerung)', desc: 'Berge und Täler plastisch; Höhenlinien: Kartenstil „Topografie“', glyph: 'mountain', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}', max: 16, attr: 'Gelände © Esri', op: 0.45, z: 2, cls: 'ovl-shade' },
  seamarks: { name: 'Seezeichen', desc: 'Tonnen, Leuchtfeuer, Häfen (OpenSeaMap)', glyph: 'ship', url: 'https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', max: 18, attr: '© OpenSeaMap (CC-BY-SA)', op: 1 },
  // Amtliche Kartendienste (wms = Ebenen des Dienstes); erst ab „min“, damit die Server nicht ganz Deutschland zeichnen müssen
  crashCar: { grp: 'Unfälle', name: 'Unfälle mit Auto', desc: CRASH_D, glyph: 'car', ...CRASH('PKW'), leg: CRASH_L },
  crashBike: { name: 'Unfälle mit Fahrrad', desc: CRASH_D, glyph: 'bike', ...CRASH('Fahrrad'), leg: CRASH_L },
  crashFoot: { name: 'Unfälle mit Fußgängern', desc: CRASH_D, glyph: 'footprints', ...CRASH('Fussgaenger'), leg: CRASH_L },
  thunder: { grp: 'Wetter und Wasser', name: 'Blitze & Gewitter', desc: 'Blitze der letzten 15 Minuten und Gewitterzellen mit Zugrichtung in Deutschland, alle 5 Minuten neu; leer, solange es nirgends gewittert (DWD)', glyph: 'cloud-lightning', url: 'https://maps.dwd.de/geoserver/dwd/wms', wms: 'dwd:Blitzdichte,dwd:Gewitterzellen', min: 5, max: 19, op: 0.8, every: 5 * 60000, attr: '© <a href="https://www.dwd.de/copyright">Deutscher Wetterdienst</a> (CC BY 4.0)', leg: [['#ffff80', 'wenige Blitze'], ['#4bc77f', 'mehr'], ['#0a9fd8', 'viele'], ['#d92bc6', 'sehr viele']] },
  rainAgw: { name: 'Starkregen: seltenes Ereignis', desc: `Wie hoch das Wasser bei einem außergewöhnlichen Starkregen steht. ${RAIN_D}`, glyph: 'cloud-rain', ...RAIN('tiefe_agw'), leg: RAIN_L },
  rainExt: { name: 'Starkregen: extrem', desc: `Wie hoch das Wasser bei extremem Starkregen steht. ${RAIN_D}`, glyph: 'cloud-rain', ...RAIN('tiefe_extrem'), leg: RAIN_L },
  noiseRoad: { grp: 'Lärm', name: 'Straßenlärm', desc: 'Durchschnitt über den ganzen Tag an großen Straßen und in Ballungsräumen (Umweltbundesamt, ab Zoom 10)', glyph: 'volume-2', ...NOISE('30,27'), leg: NOISE_L },
  noiseRoadN: { name: 'Straßenlärm nachts', desc: 'Von 22 bis 6 Uhr (Umweltbundesamt, ab Zoom 10)', glyph: 'moon', ...NOISE('29,26'), leg: [[NIGHT_L[1][0], 'ab 50 dB'], ...NIGHT_L.slice(2)] },
  noiseRail: { name: 'Bahnlärm', desc: 'Durchschnitt über den ganzen Tag, bundesweit (Eisenbahn-Bundesamt, ab Zoom 10)', glyph: 'train-front', ...EBA('isophonen_ek_lden'), leg: NOISE_L },
  noiseRailN: { name: 'Bahnlärm nachts', desc: 'Von 22 bis 6 Uhr (Eisenbahn-Bundesamt, ab Zoom 10)', glyph: 'moon', ...EBA('isophonen_ek_lnight'), leg: NIGHT_L },
  noiseAir: { name: 'Fluglärm', desc: 'Durchschnitt über den ganzen Tag an großen Flughäfen (Umweltbundesamt, ab Zoom 10)', glyph: 'plane', ...NOISE('16,13'), leg: NOISE_L },
  reserve: { grp: 'Natur und Boden', name: 'Naturschutzgebiete & Nationalparke', desc: 'Streng geschützte Gebiete in Deutschland (Bundesamt für Naturschutz, ab Zoom 10)', glyph: 'leaf', ...RESERVE('2,8,9'), leg: [['#e60000', 'Naturschutzgebiet'], ['#8400a8', 'Nationalpark'], ['#ff00c5', 'Naturmonument']] },
  landscape: { name: 'Landschaftsschutz & Naturparke', desc: 'Große Gebiete mit weniger strengen Regeln (Bundesamt für Naturschutz, ab Zoom 10)', glyph: 'trees', ...RESERVE('0,1'), leg: [['#00ffc5', 'Landschaftsschutz'], ['#a5f57a', 'Naturpark']] },
  radon: { name: 'Radon im Boden', desc: 'Wie viel Radon aus dem Boden kommen kann (Kennzahl ohne Einheit), in Kästchen von 10 km; sagt nichts über ein einzelnes Haus (Bundesamt für Strahlenschutz)', glyph: 'radiation', url: 'https://www.imis.bfs.de/ogc/opendata/ows', wms: 'opendata:radonpotential', min: 5, max: 19, op: 0.6, attr: 'Radonpotenzial: <a href="https://www.bfs.de/">Bundesamt für Strahlenschutz</a> (dl-de/by-2-0)', leg: [['#f4f4f4', 'gering'], ['#fae39d', 'ab 15'], ['#a8cdb9', 'ab 25'], ['#4c9496', 'ab 35'], ['#1f3447', 'über 50']] },
  parcels: { grp: 'Grundstücke', name: 'Grundstücksgrenzen', desc: 'Flurstücke mit Nummern aus dem amtlichen Kataster, bisher in Brandenburg, Hessen, Niedersachsen und Sachsen (ab Zoom 17)', glyph: 'ruler', states: PARCELS, min: 17, max: 19, op: 0.9, cls: 'ovl-lines' },
};
const ovlLayers = {};
const standOf = (d) => Math.floor(Date.now() / d.every);
/** Live-Bilder (Gewitter) neu laden, sobald es neue gibt – auch gleich nach der Rückkehr in die App */
function freshOverlays() {
  if (document.hidden) return;
  for (const [k, l] of Object.entries(ovlLayers)) { const d = OVERLAYS[k]; if (d.every && l.wmsParams.stand !== standOf(d)) l.setParams({ stand: standOf(d) }); }
}
function applyOverlays() {
  const o = S().overlays;
  for (const [k, d] of Object.entries(OVERLAYS)) {
    if (o[k] && !ovlLayers[k]) {
      // Leistung: Zusatzkacheln erst laden, wenn die Karte ruht (nicht bei jedem Zwischenschritt von Schieben/Zoomen),
      // und ohne Deckkraft/Mischmodus auf der ganzen Ebene – die Kacheln sind schon durchsichtig
      if (d.states) ovlLayers[k] = stateLayer(L, d.states, { what: d.name, minZoom: d.min, maxZoom: 19, opacity: d.op, zIndex: d.z || 3, className: d.cls || '' }).addTo(map);
      else if (d.wms) ovlLayers[k] = L.tileLayer.wms(d.url, { layers: d.wms, styles: '', format: 'image/png', transparent: true, version: '1.3.0', tileSize: 512, minZoom: d.min, maxZoom: d.max, ...(d.time ? { time: d.time } : {}), ...(d.every ? { stand: standOf(d) } : {}),
        attribution: d.attr, opacity: d.op, zIndex: d.z || 3, updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 1 }).addTo(map);
      else ovlLayers[k] = L.tileLayer(d.url, { maxZoom: 19, maxNativeZoom: d.max, attribution: d.attr, opacity: d.op, zIndex: d.z || 3, className: d.cls || '', subdomains: 'abc',
        updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 1 }).addTo(map);
      if (d.every) ovlLayers[k]._live = setInterval(freshOverlays, 30000);
    } else if (!o[k] && ovlLayers[k]) { clearInterval(ovlLayers[k]._live); map.removeLayer(ovlLayers[k]); delete ovlLayers[k]; }
  }
}
function setOverlay(k, on) {
  if (!Object.hasOwn(OVERLAYS, k)) return;
  settings.set({ overlays: { [k]: !!on } });
  applyOverlays();
  if (on && OVERLAYS[k].min > map.getZoom()) toast(`${OVERLAYS[k].name}: ab näherer Zoomstufe sichtbar`);
  renderChips();
  if ($('#layerSheet').classList.contains('open')) keepDetailsOpen(() => renderLayerList());
}
const ovlCount = () => Object.keys(OVERLAYS).filter((k) => S().overlays[k]).length;
const legHtml = (leg, def) => (leg ? `<small class="leg">${leg.map(([c, t]) => `<span><i style="--c:${def ? toneOf(def, c) : c}"></i>${esc(t)}</span>`).join('')}</small>` : '');
function overlayRows(attr) {
  return Object.entries(OVERLAYS).map(([k, d]) => `${d.grp ? `<div class="ovl-grp">${esc(d.grp)}</div>` : ''}<div class="row"><div class="ico">${ic(d.glyph)}</div><div class="txt"><b>${esc(d.name)}</b><small>${esc(d.desc)}</small>${S().overlays[k] ? legHtml(d.leg) : ''}</div>${sw(`${attr}="${k}"`, !!S().overlays[k])}</div>`).join('');
}

const v0 = S().view;
installTiles(L);
const renderer = L.canvas({ padding: 0.3, tolerance: 6 });
// fadeAnimation aus: Kacheln stehen sofort da statt erst nach 0,2 s Einblenden (kostet zudem bei jedem Bild Rechenzeit)
// minZoom fest: sonst springt Leaflet beim Einschalten einer Karte, die erst ab einer Zoomstufe beginnt, dorthin
const map = L.map('map', { minZoom: 0, zoomControl: false, preferCanvas: true, renderer, worldCopyJump: true, attributionControl: true, fadeAnimation: false,
  rotate: true, touchRotate: true, rotateControl: false, shiftKeyRotate: true, pitchDrag: false, bearing: 0 })
  .setView([v0.lat, v0.lon], v0.zoom);
map.attributionControl.setPrefix(false);
// Drehen mit zwei Fingern: Symbole mit Richtung (Flugzeuge, Schiffe, Blickrichtung) drehen über --bearing mit
let lastBear = '', bearSum = 0;
// Kartenwinkel ohne Sprung zwischen 359° und 0° weiterzählen: Sonst drehen sich Symbole mit weichem Übergang (Blickrichtung, Flugzeuge)
// beim Überschreiten von Norden einmal ganz im Kreis
const turnBy = (from, to) => (((to - from) % 360) + 540) % 360 - 180;
const mapBear = () => (bearSum += turnBy(bearSum, map.getBearing() || 0));
function onMapRotate() {
  const b = map.getBearing() || 0;
  // nur dort setzen, wo es gebraucht wird: am Wurzelelement müsste der Browser bei jedem Bild das Aussehen der ganzen Seite neu berechnen
  const v = mapBear().toFixed(1) + 'deg'; if (v !== lastBear) { lastBear = v; map.getPane('norotatePane')?.style.setProperty('--bearing', v); document.getElementById('btnNorth')?.style.setProperty('--bearing', v); }
  const nb = document.getElementById('btnNorth');
  if (nb) nb.classList.toggle('hidden', Math.abs(((b % 360) + 360) % 360) < 0.5 || Math.abs(((b % 360) + 360) % 360 - 360) < 0.5);
}
map.on('rotate', onMapRotate);
// Während Drehen/Zwei-Finger-Geste keine teure Arbeit (Orte neu zeichnen, Speichern …) bei jedem Bild:
// leaflet-rotate meldet bei jeder Fingerbewegung zoomend/moveend. Erst wenn die Karte ruht, ausführen.
let lastRot = 0, rotAt = 0, rotDir = 0;   // letzte Drehung: Zeit, Winkel, Richtung (+1/−1)
let rotT = 0;
map.on('rotate', () => {
  lastRot = performance.now(); const now = map.getBearing() || 0, d = turnBy(rotAt, now); if (d) { rotAt = now; rotDir = Math.sign(d); }
  // Richtungspfeile (Flugzeug, Blickrichtung) sonst mit CSS-Übergang hinterherdrehen lassen – beim Drehen sofort mitdrehen
  document.documentElement.classList.add('map-rotating');
  clearTimeout(rotT); rotT = setTimeout(() => {
    document.documentElement.classList.remove('map-rotating');
    // Nach dem Drehen (v. a. Ausrichten über den Kompass: animiert, ohne abschließendes „moveend“) die Zeichenflächen
    // neu aufbauen – sonst bleiben die Symbole um den alten Kartenwinkel verdreht stehen
    if (!map.touchGestures?._gesture) for (const r of canvases()) if (r._map) r._reset();
  }, 250);
});
// Zeichenflächen mit Symbolen und die Größe der Symbole darauf
const canvases = () => { const c = indoor?.canvas(); return c ? [c, renderer, liveRenderer, coneRenderer] : [renderer, liveRenderer, coneRenderer]; };
let indoor = null;   // Innenpläne (indoor.js), geladen beim ersten passenden Gebäude
// (alle Flächen: Nach einer Geste oder Zoom-Animation muss jede neu gezeichnet werden, sonst bleibt sie leer)
const sizes = createSizes({ map, canvases, still: () => !map.touchGestures?._gesture && !map._animatingZoom,
  // Flugzeuge, Schiffe und Fotos sind HTML: Größe über eine CSS-Variable
  onScale: (k, crowded) => { const s = map.getPane('norotatePane')?.style; s?.setProperty('--sym', Math.max(crowded ? 0.45 : 0.62, k).toFixed(2)); } });
map.on('zoom', () => sizes.toZoom());
const mapBusy = () => performance.now() - lastRot < 150 || !!map.touchGestures?._gesture;
const settleT = {};
function whenSettled(key, fn) {
  clearTimeout(settleT[key]);
  if (mapBusy()) { settleT[key] = setTimeout(() => whenSettled(key, fn), 160); return; }
  fn();
}
// Zwei-Finger-Geste: höchstens einmal pro Bild auswerten (Leaflet 1.x ruft sonst bei jedem touchmove alles neu auf)
if (map.touchGestures && !L.version.startsWith('2.')) {
  const tg = map.touchGestures, wasOn = tg.enabled();
  tg.disable();   // die ursprünglichen Funktionen sind schon angemeldet → nach dem Austauschen neu anmelden
  let lastEv = null, tickId = 0, tickAt = 0;
  tg._onTouchMove = function (e) {
    if (e && e.touches && e.touches.length === 2 && this._gesture) L.DomEvent.preventDefault(e); // Seite nicht scrollen lassen
    lastEv = e; if (!tickId && this._gesture) { tickAt = 0; tickId = requestAnimationFrame(tick); }
  };
  // Läuft während der ganzen Geste mit: So ist auch zu sehen, ob das Handy hinterherkommt
  function tick(t) {
    tickId = 0; if (!tg._gesture) return;
    const dt = tickAt ? t - tickAt : 16; tickAt = t; gaps[gapI++ % 15] = dt;
    if (fin) { finStep(t); return; }
    tickId = requestAnimationFrame(tick);
    const ev = lastEv; lastEv = null; if (ev) safeStep(ev); if (dirty && ++idle > 3) { idle = 0; freshen(true); }
  }
  // Symbole während der Geste in jedem Bild neu zeichnen: Sie bleiben aufrecht und gleich groß, statt mit der Karte zu kippen und
  // aufzublähen und am Ende zurückzuspringen. Schafft das Handy das nicht flüssig, seltener – die Lage stimmt trotzdem in jedem Bild
  const gaps = new Array(15).fill(16); let gapI = 0, drawCost = 0, every = 1, since = 0, evenAt = 0, idle = 0;
  function freshen(all) {
    const t0 = performance.now(); if (!all && ++since < every) return; since = 0; dirty = false;
    sizes.toZoom(); const goal = fin ? sizes.goal(fin.z1) : 0; for (const r of canvases()) quickDraw(r, map, goal);
    const now = performance.now(); drawCost += (now - t0 - drawCost) * 0.3;
    if (now - evenAt > 250) { evenAt = now; const lag = [...gaps].sort((a, b) => a - b)[7]; if ((lag > 25 && drawCost > 2) || drawCost > 9) every = Math.min(12, every * 2); else if (every > 1 && lag < 20 && drawCost < 6) every >>= 1; }
  }
  // Was sich in der Geste sonst ändert (fahrende Busse, neu geladene Orte), kommt mit dem nächsten Bild
  let dirty = false;
  const rdw = L.Canvas.prototype._redraw;
  L.Canvas.prototype._redraw = function () {
    // Ändert sich gerade die Symbolgröße, zeichnet deren Bewegung in diesem Bild ohnehin alles
    if (!tg._gesture && !(sizes.busy() && canvases().includes(this))) { rdw.call(this); return; }
    this._redrawRequest = null; this._redrawBounds = null; dirty = true;
  };
  const onRot = L.Canvas.prototype._onRotate;
  L.Canvas.prototype._onRotate = function () { if (!tg._gesture) onRot.call(this); };   // während der Geste zeichnet freshen()
  // Eigene Auswertung statt der von leaflet-rotate:
  // • stufenlos während der Geste (Ereignis „zoom“, alle Ebenen folgen exakt), erst beim Loslassen auf eine ganze Stufe
  // • Finger liegen nie ganz still: Beim reinen Verschieben darf ihr Zittern weder zoomen noch drehen (sonst zittern
  //   alle Symbole). Zoom und Drehung greifen deshalb erst ab einem deutlichen Weg und rasten wieder ein, sobald sich
  //   Fingerabstand bzw. -winkel ein paar Zehntelsekunden kaum ändern – jeweils ohne Sprung.
  let G = null;
  const REST_MS = 200, REST_PX = 6;
  const pts = (t) => { const a = map.mouseEventToContainerPoint(t[0]), b = map.mouseEventToContainerPoint(t[1]), dx = a.x - b.x, dy = a.y - b.y; return { mid: a.add(b)._divideBy(2), d: Math.hypot(dx, dy), a: Math.atan2(dy, dx) * 180 / Math.PI }; };
  function step(ev) {
    const t = ev.touches;
    if (!G || !t || t.length !== 2 || !tg._gesture || !(tg._zooming || tg._rotating)) return;
    const f = pts(t), now = performance.now();
    if (!(f.d > 8)) return;   // Finger (fast) auf derselben Stelle: keine sinnvolle Richtung/Größe
    const ang = G.last + ((f.a - G.last) % 360 + 540) % 360 - 180, h = G.h;
    const arc = (deg) => Math.abs(deg) * Math.PI / 180 * f.d;   // Winkel als Weg der Finger in Pixeln
    if (now - G.t > 120 && Math.abs(f.d - G.lastD) < REST_PX && arc(ang - G.last) < REST_PX) { G.zoom = G.turn = false; G.d = G.lastD; G.a = G.last; h.length = 0; }   // Finger lagen still
    G.t = now; G.last = ang; G.lastD = f.d;
    // mindestens fünf Werte behalten: Auf ausgelasteten Handys kommen nur etwa zehn Bewegungen je Sekunde an, sonst rastete nie etwas ein
    h.push({ t: now, d: f.d, a: ang }); while (h.length > 5 && now - h[0].t > REST_MS) h.shift();
    const rest = h.length > 4 && now - h[0].t > REST_MS * 0.7, span = (k) => { let lo = Infinity, hi = -Infinity; for (const x of h) { if (x[k] < lo) lo = x[k]; if (x[k] > hi) hi = x[k]; } return hi - lo; };
    let z = map.getZoom();
    if (tg.zoom) {
      if (!G.zoom) { if (Math.abs(f.d - G.d) > (G.turn ? 22 : 12)) { G.zoom = true; G.dz = z - Math.log2(f.d); } }
      else if (rest && span('d') < REST_PX) { G.zoom = false; G.d = f.d; }
      if (G.zoom) z = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), G.dz + Math.log2(f.d)));
    }
    if (tg.rotate) {
      if (!G.turn) { if (Math.abs(ang - G.a) > 6 && arc(ang - G.a) > (G.zoom ? 34 : 22)) { G.turn = true; G.da = map.getBearing() - ang; map.fire('userturn'); } }
      else if (rest && arc(span('a')) < REST_PX) { G.turn = false; G.a = ang; }
      if (G.turn) map.setBearing(ang + G.da);
    }
    if (!G.far && f.mid.distanceTo(G.m0) > 80) { G.far = true; map.fire('userpan'); }   // mit zwei Fingern verschoben, nicht nur gezoomt
    if (!G.zoom && !G.turn && G.mid && f.mid.equals(G.mid)) return;
    G.mid = f.mid;
    const off = f.mid.subtract(tg._centerPoint).rotate(-map.getBearing() * Math.PI / 180);
    tg._center = map.unproject(map.project(tg._pinchStartLatLng, z).subtract(off), z); tg._zoom = z;
    if (!tg._moved) { map._moveStart(true, false); tg._moved = true; }
    map._move(tg._center, z, { pinch: true, round: false });
    freshen();
  }
  // Loslassen: Die Karte läuft weich auf die nächste ganze Zoomstufe (scharfe Kacheln) – mit denselben Schritten wie unter den Fingern,
  // damit nichts springt. Eine neue Berührung bricht das ab und übernimmt den aktuellen Stand
  let fin = null;
  const ease = (x) => 1 - (1 - x) ** 3;
  function finStep(t) {
    const f = fin, x = f.t0 ? (t - f.t0) / f.ms : 0; f.t0 ||= t;
    if (x >= 1) { finEnd(true); return; }
    const z = f.z0 + (f.z1 - f.z0) * ease(x);
    try { tg._zoom = z; tg._center = f.at(z); map._move(tg._center, z, { pinch: true, round: false }); freshen(); } catch (err) { oops(err); fin = null; gestureReset(err); return; }
    tickId = requestAnimationFrame(tick);
  }
  /** Geste abschließen. snap: auf die ganze Zoomstufe, sonst (neue Berührung) dort stehen bleiben */
  function finEnd(snap) {
    const f = fin; fin = null; G = null; lastEv = null; if (tickId) { cancelAnimationFrame(tickId); tickId = 0; }
    delete tg._gesture; tg._zooming = tg._rotating = tg._moved = false; map.eachLayer((l) => { if (l.__uwz) { l.options.updateWhenZooming = true; l.__uwz = false; } }); if (!snap) return;
    const same = map._zoom === f.z1;
    map._move(f.at(f.z1), f.z1); if (same) map.fire('zoom');   // Lage aller Ebenen auf ganze Pixel setzen
    // Am Ende der Bewegung zeichnet Leaflet alles neu und gleich danach die richtige Symbolgröße noch einmal: einmal genügt
    const rs = canvases().filter((r) => r._map && r._ctx); for (const r of rs) r._postponeUpdatePaths = true;
    try { map._moveEnd(true); sizes.toZoom(); sizes.redraw(); } finally { for (const r of rs) r._postponeUpdatePaths = false; }
  }
  // Alle Ebenen denselben (gerundeten) Kartenursprung nehmen lassen: jede rechnet ihn sonst selbst aus der Mitte zurück
  // und landet je nach Rundung einen Pixel daneben
  const npo = map._getNewPixelOrigin;
  map._getNewPixelOrigin = function (c, z) { return tg._gesture && z !== undefined && z === this._zoom && this._pixelOrigin ? this._pixelOrigin : npo.call(this, c, z); };
  // Während der Geste nicht auf ganze Pixel runden: sonst wackeln HTML-Symbole und Kacheln um ±1 Pixel gegeneinander
  const sT = L.DomUtil.setTransform;
  L.DomUtil.setTransform = function (el, p, k, bearing, pivot) {
    if (!tg._gesture || bearing || !p) return sT.call(this, el, p, k, bearing, pivot);
    el.style.transform = `translate3d(${p.x}px,${p.y}px,0)${k ? ` scale(${k})` : ''}`;
  };
  const mu = L.Marker.prototype.update;
  L.Marker.prototype.update = function () {
    if (!tg._gesture || !this._icon || !this._map) return mu.call(this);
    this._setPos(this._map.latLngToLayerPoint(this._latlng)); return this;
  };
  function safeStep(ev) { try { step(ev); } catch (err) { oops(err); gestureReset(err); } }
  // Fehler mitten in der Geste: Geste beenden und Karte auf den letzten gültigen Stand setzen (sonst bleibt sie hängen)
  function gestureReset(err) {
    console.warn('Geste abgebrochen', err);
    delete tg._gesture; tg._zooming = false; tg._rotating = false; tg._moved = false; fin = null;
    map._animatingZoom = false;
    L.DomEvent.off(document, 'touchmove', tg._onTouchMove, tg); L.DomEvent.off(document, 'touchend touchcancel', tg._onTouchEnd, tg);
    try { map.setView(goodView.c, goodView.z, { animate: false }); } catch ($e) { oops($e); /* weiter */ }
  }
  const origStart = tg._onTouchStart;
  tg._onTouchStart = function (e) {
    const t = e?.touches;
    if (t && t.length === 2 && Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) < 12) return;
    if (fin && t?.length === 2) finEnd(false); else if (fin) return;
    try {
      origStart.call(this, e);
      if (tg._gesture && t?.length === 2) { const f = pts(t); G = { d: f.d, a: f.a, last: f.a, lastD: f.d, t: performance.now(), h: [], zoom: false, turn: false, dz: 0, da: 0, mid: f.mid, m0: f.mid }; }
    } catch (err) { oops(err); gestureReset(err); }
  };
  const origEnd = tg._onTouchEnd;
  tg._onTouchEnd = function (e) {
    if (lastEv) { const ev = lastEv; lastEv = null; safeStep(ev); }
    if (fin) return undefined;
    if (!this._gesture || !this._moved) { try { return origEnd.call(this, e); } catch (err) { oops(err); gestureReset(err); return undefined; } }
    L.DomEvent.off(document, 'touchmove', tg._onTouchMove, tg); L.DomEvent.off(document, 'touchend touchcancel', tg._onTouchEnd, tg);
    const z0 = map.getZoom(), z1 = map._limitZoom(z0), mid = G?.mid || tg._centerPoint, ll = tg._pinchStartLatLng;
    const off = mid.subtract(tg._centerPoint).rotate(-map.getBearing() * Math.PI / 180), at = ll ? (z) => map.unproject(map.project(ll, z).subtract(off), z) : () => map.getCenter();
    G = null; tg._zooming = tg._rotating = false; glideZoom(z0, z1, at, 120 + 160 * Math.min(1, Math.abs(z1 - z0) * 2));
    return undefined;
  };
  function glideZoom(z0, z1, at, ms) {
    fin = { z0, z1, at, t0: 0, ms };
    if (Math.abs(z1 - z0) < 0.002) { finEnd(true); return; }
    // Kacheln der Ziel-Zoomstufe schon jetzt anfordern, nicht erst nach der Bewegung
    const z = map._zoom; map._zoom = z1;
    try { map.eachLayer((l) => { if (l instanceof L.GridLayer && l._map && l._setView) { if (l.options.updateWhenZooming) { l.options.updateWhenZooming = false; l.__uwz = true; } l._setView(at(z1), z1, true, false); } }); } catch (err) { oops(err); console.warn('Kacheln vorab', err); } finally { map._zoom = z; }
    if (!tickId) { tickAt = 0; tickId = requestAnimationFrame(tick); }
  }
  // Zoomen per Doppeltipp, Knopf oder Sprung zu einem nahen Ort: dieselbe Bewegung. Leaflet streckt sonst die fertigen Bilder,
  // Symbole werden dabei doppelt so groß und springen am Ende zurück
  const taz = map._tryAnimatedZoom;
  map._tryAnimatedZoom = function (center, zoom, o) {
    if (fin) finEnd(false);
    if (tg._gesture || !tg.enabled() || o?.animate === false || !Number.isFinite(zoom) || Math.abs(zoom - this._zoom) > this.options.zoomAnimationThreshold || document.hidden) return taz.call(this, center, zoom, o);
    const c = L.latLng(center), z0 = this._zoom, k = 1 - 1 / this.getZoomScale(zoom, z0); if (!Number.isFinite(1 / k)) return taz.call(this, center, zoom, o);
    // Dieser Punkt des Bildschirms bleibt an seinem Platz
    const off = this.project(c, z0).subtract(this.project(this.getCenter(), z0)).divideBy(k), s = this.getSize();
    const scr = off.rotate(this.getBearing() * Math.PI / 180); if (o?.animate !== true && (Math.abs(scr.x) > s.x || Math.abs(scr.y) > s.y)) return taz.call(this, center, zoom, o);
    const ll = this.unproject(this.project(this.getCenter(), z0).add(off), z0);
    this._stop(); this._moveStart(true, !!o?.noMoveStart); tg._gesture = 'anim'; tg._moved = true;
    glideZoom(z0, zoom, (z) => (z === zoom ? c : map.unproject(map.project(ll, z).subtract(off), z)), 240); return true;
  };
  // Ein Finger auf der Karte, solange sie noch einrastet: sofort fertigstellen, damit das Verschieben am richtigen Ort beginnt
  map.getContainer().addEventListener('touchstart', (e) => { if (fin && e.touches.length === 1) finEnd(true); }, { capture: true, passive: true });
  if (wasOn) tg.enable();
}
// Letzter gültiger Kartenstand; ungültige Werte (NaN) gar nicht erst übernehmen
const goodView = { c: map.getCenter(), z: map.getZoom() };
map.on('moveend zoomend', () => { const c = map.getCenter(), z = map.getZoom(); if (Number.isFinite(c.lat) && Number.isFinite(c.lng) && Number.isFinite(z)) { goodView.c = c; goodView.z = z; } });
{
  const okLL = (c) => { try { const l = L.latLng(c); return Number.isFinite(l.lat) && Number.isFinite(l.lng); } catch ($e) { oops($e); return false; } };
  const mv = map._move;
  map._move = function (center, zoom, data, supressEvent) {
    if (!okLL(center) || (zoom != null && !Number.isFinite(zoom))) return this;
    return mv.call(this, center, zoom, data, supressEvent);
  };
  const rv = map._resetView;
  map._resetView = function (center, zoom, noMoveStart) {
    if (!okLL(center) || !Number.isFinite(zoom)) return;
    return rv.call(this, center, zoom, noMoveStart);
  };
  if (map.setBearing) { const sb = map.setBearing; map.setBearing = function (b, o) { return Number.isFinite(+b) ? sb.call(this, b, o) : this; }; }
  if (map._setBearing) { const sb2 = map._setBearing; map._setBearing = function (b, ...a) { return Number.isFinite(+b) ? sb2.call(this, b, ...a) : this; }; }
  // Kachel-Ebenen: Zoomstufe ohne Ursprung (nach ungültigem Zoom) überspringen statt bei jedem Drehen zu werfen
  const szt = L.GridLayer.prototype._setZoomTransform;
  L.GridLayer.prototype._setZoomTransform = function (level, center, zoom) { if (!level || !level.origin || !Number.isFinite(zoom)) return; 
    if (!map.touchGestures?._gesture || !L.Browser.any3d) return szt.call(this, level, center, zoom);
    const k = map.getZoomScale(zoom, level.zoom); L.DomUtil.setTransform(level.el, level.origin.multiplyBy(k).subtract(map._getNewPixelOrigin(center, zoom)), k); };
}
// Symbole beim Hineinfliegen (z. B. „Zu meinem Standort“ von weit draußen) nicht riesig aufblasen:
// Leaflet streckt die Zeichenfläche während der Animation mit. Bei großen Sprüngen kurz ausblenden,
// am Ende wird sie ohnehin scharf neu gezeichnet. Nur beim Fliegen – beim Zoomen mit den Fingern bleiben die Symbole sichtbar.
let flying = false;
{
  const ft = map.flyTo;
  map.flyTo = function (...a) { const r = ft.apply(this, a); flying = a[2]?.animate !== false && L.Browser.any3d; return r; };
  map.on('moveend', () => { flying = false; });
  const ut = L.Canvas.prototype._updateTransform;
  L.Canvas.prototype._updateTransform = function (center, zoom) {
    const r = ut.call(this, center, zoom);
    // Zwei-Finger-Verschieben ohne Zoomänderung: leaflet-rotate lässt die Zeichenfläche dann stehen
    if (this._map?.touchGestures?._gesture && zoom === this._zoom && this._topLeftPoint && this._container) L.DomUtil.setTransform(this._container, this._topLeftPoint.subtract(this._map._getNewPixelOrigin(center, zoom)), 1);
    const k = this._map && Number.isFinite(zoom) && Number.isFinite(this._zoom) ? this._map.getZoomScale(zoom, this._zoom) : 1;
    const hide = flying && k > 2.2;
    if (this._container && hide !== !!this._hiddenZoom) { this._hiddenZoom = hide; this._container.style.visibility = hide ? 'hidden' : ''; }
    return r;
  };
  // Zeichenfläche nach dem Verschieben oder Drehen: behalten und nur leeren, solange sie groß genug ist, statt sie jedes Mal neu anzulegen
  // (je Fläche etwa 15 MB, die das Handy sonst bei jeder Kartenbewegung wegwirft und neu beschafft)
  L.Canvas.prototype._update = function () {
    if (this._map._animatingZoom && this._bounds) return;
    L.Renderer.prototype._update.call(this);
    const el = this._container, x = this._ctx, k = L.Browser.retina ? 2 : 1, s = this._bounds.getSize(), w = el.width / k, h = el.height / k, turning = performance.now() - lastRot < 3000, keep = w >= s.x && h >= s.y && w * h <= (turning ? 2.4 : 1.5) * s.x * s.y;
    // Gedrehte Karte: Die nötige Größe schwankt mit dem Winkel, deshalb etwas Luft lassen. Dreht sie sich gerade (Abbiegen, zwei Finger), gleich
    // Platz für die nächsten 25 Grad: Sonst würde die Fläche mitten in der Drehung alle paar Grad neu angelegt
    let W = s.x, H = s.y; const m = this._map.getSize(), p = 1 + 2 * this.options.padding;
    if (turning && !keep) for (const g of [8, 16, 25]) { const a = ((this._map.getBearing?.() || 0) + rotDir * g) * Math.PI / 180, c = Math.abs(Math.cos(a)) * p, q = Math.abs(Math.sin(a)) * p; W = Math.max(W, m.x * c + m.y * q); H = Math.max(H, m.x * q + m.y * c); }
    const n = !this._topLeftPoint ? s : keep ? L.point(w, h) : turning || this._map.getBearing?.() ? L.point(Math.ceil(W / 96) * 96, Math.ceil(H / 96) * 96) : s;
    if (!n.equals(s)) {
      const d = n.subtract(s).divideBy(2)._floor(), c = this._bounds.min.subtract(d);
      this._bounds = L.bounds(c, c.add(n));
      // leaflet-rotate verschiebt die Fläche beim Zoomen und Drehen anhand dieser Ecke: Sie muss zur größeren Fläche passen,
      // sonst rutschen alle Symbole während der Geste zur Seite
      this._topLeft = this._map.layerPointToLatLng(c); this._topLeftPoint = this._topLeftPoint?.subtract(d);
    }
    const a = this._bounds.min; L.DomUtil.setPosition(el, a);
    if (keep) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, el.width, el.height); } else { el.width = k * n.x; el.height = k * n.y; el.style.width = n.x + 'px'; el.style.height = n.y + 'px'; }
    x.setTransform(k, 0, 0, k, -k * a.x, -k * a.y); this.fire('update');
    if (this._hiddenZoom && this._container) { this._hiddenZoom = false; this._container.style.visibility = ''; }
  };
}
document.getElementById('btnNorth').onclick = () => { routing.north(); meFollow.north(); map.setBearing(0, { animate: true, duration: 0.4 }); };
// Eigene Zeichenfläche für sich bewegende Fahrzeuge: deren Animation zeichnet dann nicht jede Sekunde
// alle Tausend Orts-Symbole darunter mit neu. Sie nimmt selbst keine Klicks an (sonst wären die Orte
// darunter nicht mehr antippbar) – Treffer werden unten von Hand geprüft.
// Eigene Ebenen müssen in den Dreh-Ebenen von leaflet-rotate liegen, sonst drehen sie beim Drehen der Karte nicht mit:
// Zeichenflächen (wie overlayPane) in rotatePane, HTML-Marker (wie markerPane) in norotatePane
map.createPane('livePane', map.getPane('rotatePane') || undefined).style.zIndex = 450;
map.createPane('stopLabelPane', map.getPane('norotatePane') || undefined).style.zIndex = 460; // Haltestellennamen über den Fahrzeugen
const liveRenderer = L.canvas({ padding: 0.3, tolerance: 6, pane: 'livePane' });
// Eigene Zeichenfläche nur für den Blitzerkegel: Drehen zeichnet dann nicht alle Orte neu.
// Eigene Ebene unter den Symbolen: Läge sie darüber, bekäme sie jeden Tipp ab und kein Symbol ließe sich mehr öffnen
map.createPane('conePane', map.getPane('rotatePane') || undefined).style.zIndex = 390;
const coneRenderer = L.canvas({ padding: 0.3, pane: 'conePane' });
// Leere Zeichenflächen ganz abmelden: Sie kosten sonst Speicher und bei jeder Kartenbewegung Zeit. Leaflet meldet sie bei Bedarf selbst wieder an
map.on('moveend', () => { for (const r of [liveRenderer, coneRenderer]) if (r._map && !r._drawFirst) setTimeout(() => { if (r._map && !r._drawFirst) map.removeLayer(r); }, 0); });
// Ein Tipp kommt auf ausgelasteten Handys erst einige Zehntelsekunden später an. Fährt oder dreht die Karte gerade mit (Abbiegen), liegt dann schon etwas
// anderes unter dem Finger. Es zählt die Stelle, die beim Antippen dort zu sehen war
{
  const seen = []; let at = 0;   // die letzten Ansichten: Zeit, Mitte, Zoomstufe, Drehung
  map.on('move rotate glide', () => { const t = performance.now(), l = seen[(at + 39) % 40], v = { t, c: map.getCenter(), z: map.getZoom(), b: map.getBearing?.() || 0 }; if (l && t - l.t < 12) { v.t = l.t; Object.assign(l, v); return; } seen[at] = v; at = (at + 1) % 40; });
  const plain = map.mouseEventToContainerPoint;
  map.mouseEventToContainerPoint = function (e) {
    const p = plain.call(this, e), t = e.timeStamp - 50, now = performance.now(); if (e.type !== 'click' || !(now - t > 90 && now - t < 2000)) return p;
    let v = null, z = false; for (const x of seen) { if (x.t <= t) { if (!v || x.t > v.t) v = x; } else if (x.z !== this._zoom) z = true; }
    if (!v || z || v.z !== this._zoom) return p;
    const was = this.project(v.c, v.z).add(p.subtract(this.getSize().divideBy(2)).rotate(-v.b * Math.PI / 180)), q = this.latLngToContainerPoint(this.unproject(was, v.z));
    return Number.isFinite(q.x) && q.distanceTo(p) > 2 ? q : p;
  };
}
function liveHit(ev) {
  if (!liveRenderer._map || !ev) return null;
  const pt = map.mouseEventToLayerPoint(ev);
  return hitAt(liveRenderer, pt);
}
{
  const baseClick = renderer._onClick;
  renderer._onClick = function (e) {
    const h = e.type === 'click' && liveHit(e);
    if (h) { if (!map._draggableMoved(h)) h.fire('click', { latlng: map.mouseEventToLatLng(e), originalEvent: e }); return; }
    if (e.type !== 'click') { baseClick.call(this, e); return; }
    const l = hitAt(this, map.mouseEventToLayerPoint(e)); this._fireEvent(l && !map._draggableMoved(l) ? [l] : false, e);
  };
}

let baseLayer = null, baseHiLayer = null, baseUnder = null, baseKey = '', radarLayer = null, satLabelLayer = null;
const baseUrl = (b) => (typeof b.url === 'function' ? b.url() : b.url || '');
function applyBaseMap() {
  let k = S().baseMap;
  if (k === 'auto' || !Object.hasOwn(BASE_MAPS, k)) k = styleKey === 'neon' ? 'neon' : isDark ? 'dark' : 'osm';
  if (S().overlays.sat) k = 'sat'; // Schalter Satellitenkarte hat Vorrang, gewählter Kartenstil bleibt gespeichert
  const b = BASE_MAPS[k], url = baseUrl(b), key = k + '|' + url;   // Adresse mit Datum (NASA): neuer Tag = neue Karte
  $('#btnSat')?.classList.toggle('active', k === 'sat');
  $('#btnSat')?.setAttribute('aria-pressed', String(k === 'sat'));
  document.documentElement.dataset.map = k;
  if (baseKey !== key) {
    for (const l of [baseLayer, baseHiLayer, baseUnder]) if (l) map.removeLayer(l);
    baseHiLayer = baseUnder = null;
    // Nie über die echte Auflösung der Kacheln hinaus vergrößern (sonst wird die Karte beim Heranzoomen unscharf):
    // höchstens bis zur letzten echten Zoomstufe der Kacheln (OpenStreetMap: 19)
    const opts = { maxZoom: b.max, attribution: b.attr, className: 'base-tiles', updateWhenIdle: false, keepBuffer: 4 };
    baseLayer = (b.layer ? b.layer({ ...opts, updateWhenIdle: true, keepBuffer: 2 }) : L.tileLayer(url, { ...opts, subdomains: b.sub || 'abc', detectRetina: false, ...(b.native ? { maxNativeZoom: b.native } : {}) })).addTo(map);
    baseLayer.bringToBack();
    // Kartenstile mit geringerer Auflösung (Dunkelgrau 16, Topografie 17, ÖPNV 18): darüber scharfe OSM-Kacheln im passenden Farbton
    if (b.max < 19) {
      const h = BASE_MAPS[b.hi || 'osm'];
      baseHiLayer = L.tileLayer(h.url, { minZoom: b.max + 1, maxZoom: 19, attribution: h.attr, className: 'base-tiles base-hi', updateWhenIdle: false, keepBuffer: 4 }).addTo(map);
      baseHiLayer.bringToBack();
    }
    // Karte nur für ein Gebiet: außerhalb scheint diese durch
    if (b.under) {
      const u = BASE_MAPS[b.under], put = () => {
        if (baseKey !== key || baseUnder) return;
        baseUnder = underLayer(L, u.url, { maxZoom: 19, attribution: u.attr, className: 'base-tiles', updateWhenIdle: false, keepBuffer: 2 }, b.cover || b.rects).addTo(map);
        baseUnder.bringToBack();
      };
      baseKey = key;
      if (b.ready) b.ready().then(put, put); else put();
    }
    map.setMaxZoom(indoor?.max() || 19);
    baseKey = key;
  }
  applyOverlays();
  const wantLabels = (k === 'sat' || b.labels) && S().overlays.satLabels;
  if (wantLabels && !satLabelLayer) {
    satLabelLayer = L.layerGroup(SAT_LABELS.map((u) => L.tileLayer(u, { maxZoom: 19, maxNativeZoom: 19, zIndex: 4, opacity: 0.9, updateWhenIdle: false, attribution: 'Beschriftung © Esri' }))).addTo(map);
  } else if (!wantLabels && satLabelLayer) { map.removeLayer(satLabelLayer); satLabelLayer = null; }
  applyHistMap();
}
function setSat(on) {
  settings.set({ overlays: { sat: !!on } });
  applyBaseMap();
  toast(on ? 'Satellitenkarte an' : 'Satellitenkarte aus');
  if ($('#layerSheet').classList.contains('open')) keepDetailsOpen(() => renderLayerList());
  if ($('#mapPage')?.classList.contains('open')) renderMapPage();
}
// App-Symbol folgt dem Design (Neon Style ↔ Standard)
function syncAppIcon(tell) {
  if (!nativeHas('appIcon')) return;
  const want = S().style === 'neon';
  if (!!nativeSync('appIconIsNeon') === want) return;
  const ok = nativeSync('appIcon', want);
  if (tell) toast(ok ? `App-Symbol: ${want ? 'Neon Style' : 'Standard'} (kann einige Sekunden dauern)` : 'App-Symbol konnte nicht geändert werden');
}
setShopLogos(S().shopLogos); applyTheme();
applyBaseMap();

map.on('moveend', () => whenSettled('view', () => {
  const c = map.getCenter();
  settings.set({ view: { lat: +c.lat.toFixed(5), lon: +c.lng.toFixed(5), zoom: map.getZoom() } });
}));

const groups = Object.fromEntries(LAYERS.map((l) => [l.id, L.layerGroup().addTo(map)]));
const customGroups = new Map();
const highlight = L.layerGroup().addTo(map);
// Verbindungssuche Bus & Bahn (eigenes Fenster „Verbindung“)
const routing = createRouting({ map, glide: { camera: (o) => glide.camera(o), on: (r) => glide.on(r) }, renderer, liveRenderer, settings, toast: (m) => toast(m), openPanel: (id) => openPanel(id), closePanelId: (id) => closePanelId(id),
  myPos: () => envPos(), posAge: () => { const p = mePos && watchId !== NAT && !mePos.old ? null : envPos(); return p?.t ? Date.now() - p.t : 0; }, posAgo: () => agoShort(envPos()?.t), goToTrip: (id, line, mode) => goToTrip(id, line, mode),
  myFix: liveFix, startLocate: () => { if (watchId == null) startLocate(false); }, followMe: () => meFollow.start(), mapMode: () => locButtons(),
  askBase: (k) => bases.ask(k), symbolsHidden: () => symbolsHidden, setSymbolsHidden: (h) => setSymbolsHidden(h),
  mapMoving: () => mapMoving,
  gpsHeading: () => (gpsDeg != null && Date.now() - gpsDegAt < 5000 ? gpsDeg : null),
  camWarn: () => !!S().camWarn, setCamWarn: (on) => setCamWarn(on), askCamWarn: (on) => askCamWarn(on), voiceChanged: () => { if (camBgOn) camBg(true); }, voiceHelp: () => voiceHelp(),
  parkCar: (p, garage) => parkCar(p, garage), carSpot: (p) => carSpot(p), openParked: () => goToPin('parked'), vehicle: () => vehicle(), parkedCar: () => S().pins.find((p) => p.id === 'parked') || null, unparkCar: () => unparkCar(),
  keepScreenOn: (on) => drive.screen(on), driving: (on, ask) => drive.driving(on, ask), closeSearch: () => { closeSearch(); drive.hide(); indoor?.close(); offerIndoor(); }, searchFrom: () => searchFrom(),
  // Fahrzeug der laufenden Reise: Details öffnen bzw. geöffnete Details und „Verfolgen“ mit der Position versorgen
  openVehicle: (segs) => showVehicle(segs),
  vehicleTick: (segs, p) => {
    const id = segs[0].id;
    if (markSet.size || follow || pendingOpen) markSeen('vehicle', id, p.lat, p.lon, () => showVehicle(segs));
    if (openDetail?.type === 'vehicle' && openDetail.id === id) updateVehicleTrack(segs);
  } });
// Profil „Autofahren“, Parkfrage nach der Fahrt, „Display bleibt an“
const drive = createDrive({ music: () => music.sync(), map, settings, activate: (ids, by) => activate(ids, by), union: (ids) => unionOf(ids), applyProfiles: () => applyProfiles(), profile: (id) => allProfiles().find((p) => p.id === id), saveProfile: (p) => settings.set({ profiles: allProfiles().map((x) => (x.id === p.id ? p : x)) }),
  setLayer: (id, on) => setLayer(id, on), setSound: (art) => routing.setSound(art), setCamWarn: (on) => setCamWarn(on), camLaw: () => camLaw(), camSec: () => { camCheck(); if (camBgOn) camBg(true); }, toast: (m) => toast(m), showDetail: (...a) => showDetail(...a), refresh: () => routing.refresh(),
  myFix: liveFix, parkCar: (p) => parkCar(p), openParked: () => goToPin('parked'), vehicle: () => vehicle(), parkedCar: () => S().pins.find((p) => p.id === 'parked') || null, busy: () => routing.running() });
drive.boot();
const meNow = () => (mePos && watchId != null ? { ...mePos, t: mePos.seen || mePos.t, exact: precise } : null);
const share = createShare({ me: meNow, locate: () => { if (watchId == null) startLocate(false); }, locState: () => locState, address: reverseAddress, showDetail: (...a) => showDetail(...a), toast: (m) => toast(m), dist: distM });
const sos = createSos({ me: meNow, last: () => { try { const x = JSON.parse(localStorage.getItem('lastFix') || 'null'); return x && Number.isFinite(x.lat) && Number.isFinite(x.lon) && x.t > 0 ? x : null; } catch ($e) { oops($e); return null; } }, locate: () => { if (watchId == null) startLocate(false); },
  server: () => S().overpassUrl, showDetail: (a, b, c) => showDetail(a, b, c), toast: (m) => toast(m), dist: (m) => fmtDist(m), hours: (t, lat, lon) => hoursStatus(t, lat, lon), loadHours });
// Assistenten-Apps auf demselben Handy (Early Access): Freigabe und Aufträge
const assist = createAssist({ toast: (m) => toast(m), routing, navQuiet: () => navQuiet(), popupOpen: () => !!document.querySelector('.pop-wrap') || tourBusy, pageOpen: () => stack.includes('assistPage'), near: () => { const c = envPos() || map.getCenter(); return { lat: c.lat, lon: c.lon ?? c.lng }; }, enabled: (id) => enabled(id), setLayer: (id, on) => setLayer(id, on),
  setSound: (v) => { settings.set({ sound: v }); toneReady(); routing.setSound(v); routing.refresh(); }, show: (r) => openHit(r), closeAll: () => { while (closeTop()); closeSearch(); } });
// Orte aus anderen Apps („In Karten öffnen“, „Teilen“)
const openIn = createOpenIn({ map, fly: (lat, lon, z) => flyAbove(lat, lon, z), routing, toast: (m) => toast(m), near: () => { const c = envPos() || map.getCenter(); return { lat: c.lat, lon: c.lon ?? c.lng }; }, closeAll: () => { while (closeTop()); closeSearch(); }, showDetail: (...a) => showDetail(...a), routeBtns: (...a) => routeBtns(...a), shareBtn, showPin: (p) => showPin(p), openHit: (r, fly) => openHit(r, fly), later: (fn, ms) => openLater(fn, ms), search: (q) => submitSearch(q), detail: () => openDetail,
  osm: async (id) => { const x = places.find((pl) => pl.id === id || pl.osmIds?.includes(id)); if (x) return x; const o = await fetchOsmObject(id, S().overpassUrl).catch(($e) => (oops($e), null)); return o && { id: o.id, osmIds: [o.id], layer: classifyAll(o.tags).find((l) => LAYER_BY_ID[l]) || 'services', lat: o.lat, lon: o.lon, tags: o.tags }; },
  openPlace: (p) => showPlace(p), highlight: (lat, lon) => new IconMarker([lat, lon], { renderer, size: 36, min: 28, glyph: PIN_DEF.icon, color: PIN_DEF.color, interactive: false }).addTo(highlight) });
const bases = createBases({ settings, dist: (m) => fmtDist(m), me: () => (mePos ? { ...mePos } : null), busy: () => routing.running(), lookup: (q) => routing.lookup(q), row: (h, q) => `${hitIcon(h, 'sm')}<b>${mark(h.title, q)}</b>${hitLine(h)}`, route: (to) => routing.open({ to, mode: S().routeMode }),
  place: (o) => drive.place(o), openPin: (id, stay) => (stay ? showPin(S().pins.find((p) => p.id === id)) : goToPin(id)), showDetail: (a, b, c) => showDetail(a, b, c), closeDetail: () => { closePanelId('detailSheet'); closePanelId('marksPage'); }, drawPins: () => { drawPins(); if (stack.includes('marksPage')) renderMarksPage(); }, toast: (m) => toast(m) });
// Während einer Fahrt: alle Symbole der Ebenen (Orte, Fahrzeuge, eigene Punkte …) aus-/einblenden.
// Strecke, eigener Standort und Ziel bleiben sichtbar.
let symbolsHidden = false;
function setSymbolsHidden(h) {
  h = !!h; if (h === symbolsHidden) return;
  symbolsHidden = h;
  const all = [...Object.values(groups), ...customGroups.values(), pinLayer, favs.layer, watchLayer, hitLayer];
  for (const g of all) { if (h) { if (map.hasLayer(g)) map.removeLayer(g); } else if (!map.hasLayer(g)) map.addLayer(g); }
}
// Strecke eines angetippten Fahrzeugs: zurückgelegt durchgezogen, noch zu fahren gestrichelt
let track = null;
let stopMerged = new Set(); // Haltestellen-Symbole, die gerade als Halt der Strecke markiert sind
function drawTrack(key, done, todo, color = '#4dabf7') {
  if (!track || track.key !== key || !highlight.hasLayer(track.done)) {
    highlight.clearLayers(); clearStopMerge();
    track = { key,
      casing: L.polyline([], { renderer, color: '#000', weight: 7, opacity: 0.3, interactive: false }).addTo(highlight),
      done: L.polyline([], { renderer, color, weight: 4, opacity: 0.95, interactive: false }).addTo(highlight),
      todo: L.polyline([], { renderer, color, weight: 3, opacity: 0.7, dashArray: '6 8', interactive: false }).addTo(highlight) };
  }
  track.casing.setLatLngs(done || []);
  track.done.setLatLngs(done || []);
  track.todo.setLatLngs(todo || []);
}
window.__map = map; window.__groups = groups; window.__showPlace = (p) => showPlace(p); // für Tests

const bboxOf = (b) => ({ s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() });
const enabled = (id) => !!S().layers[id];
// „Nur Markierte“: Ebene aus, aber einzelne markierte/angesprungene Objekte trotzdem live zeigen
const solo = { flights: new Set(), ships: new Set(), vehicles: new Set() };
const active = (id) => enabled(id) || solo[id]?.size > 0;
const showsItem = (id, key) => enabled(id) || solo[id].has(String(key));
// Größe der Symbole: stufenlos nach Zoom, und je mehr auf dem Bildschirm sind, desto kleiner werden alle (symbols.js)
function updateCrowd(first) {
  const b = map.getBounds();
  let n = 0;
  for (const p of places) if (enabled(p.layer) && b.contains([p.lat, p.lon])) n++;
  for (const id of Object.keys(GENERIC)) if (enabled(id)) for (const it of generic[id]?.items || []) if (!it.flow && Number.isFinite(it.lat) && Number.isFinite(it.lon) && b.contains([it.lat, it.lon])) n++;
  for (const f of flights) if (b.contains([f.lat, f.lon])) n++;
  n += vehMarkers.size + shipMarkers.size;
  const sz = map.getSize(), d = n / Math.max(0.5, (sz.x * sz.y) / 320000); // Symbole je Handybildschirm
  sizes.count(d, first);
}
// Standortpunkt beim Herauszoomen kleiner
function meScale() {
  const z = map.getZoom();
  document.documentElement.style.setProperty('--me-s', String(z >= 15 ? 1 : z >= 13 ? 0.85 : z >= 11 ? 0.72 : 0.62));
}

// ---------------------------------------------------------------------------
// Statuszeilen & Toast
const statuses = new Map();
const hintLabel = (key) => key === 'places' ? 'Orte' : key === 'vehicles' ? 'Bus & Bahn live'
  : LAYER_BY_ID[key.replace(/^g:/, '')]?.name || key;
function setStatus(key, text, err = false) {
  if (text) statuses.set(key, { text, err, hint: !err && /zoom/i.test(text) }); else statuses.delete(key);
  const all = [...statuses.entries()];
  // Zoom-Hinweise zu einer Zeile zusammenfassen
  const hints = all.filter(([, s]) => s.hint).map(([k]) => hintLabel(k));
  // Offline: eine Zeile statt einer Meldung pro Ebene
  const offline = all.filter(([, s]) => s.err && /keine Internetverbindung/.test(s.text));
  const rest = all.filter(([, s]) => !s.hint && !(offline.length > 1 && offline.some(([, o]) => o === s)));
  // Gleiche Fehler mehrerer Ebenen zu einer Zeile zusammenfassen („Pegel, Erdbeben: zu viele Anfragen …“)
  const groups = new Map();
  for (const [, s] of rest) {
    const m = s.err && /^(.{1,80}): (.+?)$/.exec(s.text);
    const gk = m ? 'e|' + m[2].replace(/\d+/g, '#') : 't|' + s.text + '|' + s.err;
    const g = groups.get(gk);
    if (g && m) g.names.push(m[1]); else if (!g) groups.set(gk, { s, names: m ? [m[1]] : null, msg: m ? m[2] : null });
  }
  const lines = [...groups.values()].map(({ s, names, msg }) =>
    `<div class="${s.err ? 'err' : ''}">${esc(names && names.length > 1 ? `${names.join(', ')}: ${msg}` : s.text)}</div>`);
  if (offline.length > 1) lines.unshift('<div class="err">Keine Internetverbindung – Daten werden geladen, sobald du wieder online bist</div>');
  if (hints.length) lines.push(`<div>${ic('search', 'ic sm')} Näher heranzoomen für: ${esc(hints.join(', '))}</div>`);
  $('#statusbar').innerHTML = lines.slice(-4).join('');
}
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.toggle('unit', /µ/.test(msg)); t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600 + Math.max(0, t.textContent.length - 45) * 50);   // lange Sätze länger zeigen
}

// ---------------------------------------------------------------------------
// Orte aus OpenStreetMap (Geschäfte, Kameras, Blitzer, Haltestellen, …)
// Markierungen (Zustand; Funktionen weiter unten)
const MARK_TYPES = { flight: ['Flugzeug', 'plane', 'flights', 10], ship: ['Schiff', 'ship', 'ships', 13], vehicle: ['Bus & Bahn', 'bus-front', 'vehicles', 15] };
const mkey = (type, id) => type + ':' + id;
let markSet = new Set(S().marks.map((m) => mkey(m.type, m.id)));
const markLive = new Map();      // key → { lat, lon, t } (in dieser Sitzung gesehen)
let follow = null, pendingOpen = null, markSaveT = null;
let places = [];
const favs = createFavs({ S, set: (o) => settings.set(o), map, renderer, size: () => SYM, glyph: (p) => glyphOf(p), color: (l) => (LAYER_BY_ID[l] || LAYER_BY_ID.services).color, kind: (t) => kindLabel(t), address: (t) => addressOf(t), dist: (m) => fmtDist(m), me: () => mePos,
  show: (p) => showPlace(p), shown: () => (openDetail ? openPlace : null), loaded: () => places, layerOk: (l) => Object.hasOwn(LAYER_BY_ID, l), tags: (ids) => fetchOsmTags(ids, S().overpassUrl), toast: (m) => toast(m),
  hidden: (p) => (!!indoor?.on() && indoor.hides(p)) || favCovered(p), state: (p) => { if (!hoursValid(p.st, Date.now())) { const st = hoursPeek(p.tags, p.lat, p.lon, Date.now()); if (!st) return false; p.st = st; } return true; },
  changed: () => { renderPlaces(); for (const id of [...Object.keys(FAV_LIVE), 'wiki']) if (enabled(id) && generic[id].items.length) renderGeneric(id); indoor?.refresh(); if (stack.includes('marksPage')) renderMarksPage(); }, fly: (la, lo) => flyAbove(la, lo, Math.max(map.getZoom(), 17)), later: (fn) => openLater(fn), closePage: () => closePanelId('marksPage') });
// Was davon geladen ist: Bereich, Ebenen, Stand (Zeit), ob der Server dafür schon gefragt wurde (asked), ob er abgeschnitten hat (cut)
const noPlaces = () => ({ bounds: null, ids: [], t: 0, asked: false, cut: false });
let placesLoaded = noPlaces();
let placesReq = null;      // laufende Anfrage { bounds, ids, server, max, on, ctrl } – immer nur eine gleichzeitig (Fair Use)
let placesQueued = '';     // danach noch einmal: 'normal' oder 'force'
let placesSeq = 0, placesSwitchT = 0, placesSwitchAt = 0, placesRetryT = 0, placesRetryDue = false;
const counts = {};

const PLACES_FRESH_MS = 15 * 60000; // so lange gelten gespeicherte Orte als aktuell
// Beim Start zuerst die Karte: Lesen und Zeichnen Tausender gespeicherter Orte hielte die schon geladenen Kacheln sonst auf
const mapShown = new Promise((res) => { baseLayer?.once('load', () => requestAnimationFrame(() => setTimeout(res))); setTimeout(res, 300); });
function fmtAge(t) {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 60 ? `vor ${Math.max(1, m)} min` : m < 2880 ? `vor ${Math.round(m / 60)} h` : `vor ${Math.round(m / 1440)} Tagen`;
}
// Ausgewertete Öffnungszeiten vom letzten Mal (gelten bis zum nächsten Wechsel, höchstens bis Mitternacht): spart beim Start das Laden der großen Bibliothek und das Rechnen
const WORLD = { s: -90, w: -180, n: 90, e: 180 };
const hoursBack = findGeneric('hours', WORLD, 86400000).then((r) => hoursRestore(r?.items[0])).catch(($e) => { oops($e); });
let hoursT = 0;
function keepHours() { clearTimeout(hoursT); hoursT = setTimeout(() => whenIdle(() => saveGeneric('hours', WORLD, [hoursDump()]).catch(($e) => { oops($e); }), 4000), 2500); }
const osmOn = () => OSM_LAYERS.map((l) => l.id).filter(enabled);
onStorageBack(() => { if (!placesLoaded.bounds) loadPlaces(); });   // Gerätespeicher war langsam: Gespeichertes doch noch zeigen (z. B. ohne Netz)
const degArea = (b) => (b.getNorth() - b.getSouth()) * (b.getEast() - b.getWest());
/**
 * Orte für die aktuelle Ansicht: Gespeichertes sofort zeigen, danach die aktuelle Fassung vom Server holen.
 * Sind nur Ebenen dazugekommen, werden nur diese geladen. force („Neu laden“): alles neu vom Server.
 */
async function loadPlaces(force = false) {
  clearTimeout(placesSwitchT);
  const my = ++placesSeq, on = osmOn();
  if (!on.length) { places = []; placesLoaded = noPlaces(); renderPlaces(); setStatus('places', ''); return; }
  const z = map.getZoom();
  // Seltene Ebenen (Webcams, Blitzer, …) haben eine eigene, niedrigere Mindest-Zoomstufe
  const minZ = (id) => Math.min(S().minZoomPlaces, LAYER_BY_ID[id].minZoom ?? 99);
  const ids = on.filter((id) => z >= minZ(id));
  if (!ids.length) {
    setStatus('places', `Für Orte näher heranzoomen (Stufe ${z} von ${Math.min(...on.map(minZ))})`);
    return;
  }
  const later = on.filter((id) => !ids.includes(id));
  const hint = later.length ? `Weitere Ebenen ab Stufe ${Math.min(...later.map(minZ))}: ${later.map((id) => LAYER_BY_ID[id].name).join(', ')}` : '';
  const view = map.getBounds(), shown = placesLoaded;
  const inside = !!shown.bounds?.contains(view);
  const missing = inside ? ids.filter((id) => !shown.ids.includes(id)) : ids;
  const have = inside && !missing.length;                 // die Ansicht steht schon vollständig auf der Karte
  if (!force && have && shown.asked) { setStatus('places', ''); return; }
  // Nur Ebenen dazugekommen und der Rest ist aktuell: nur die fehlenden laden (kleinere Abfrage, viel schneller)
  const add = !force && inside && missing.length > 0 && shown.asked && !shown.cut
    && Date.now() - shown.t < PLACES_FRESH_MS && degArea(shown.bounds) < 8 * degArea(view);
  const base = add ? { places, loaded: shown } : null;

  let storedAt = !force && have ? shown.t : 0;
  if (!force && !have) {
    let stored = null;
    try { stored = await findPlaces(bboxOf(view), add ? missing : ids, mapShown); await hoursBack; if (stored && !add) await warmPlaces(stored.items); } catch ($e) { oops($e); stored = null; }
    if (my !== placesSeq) return;                         // Karte oder Auswahl hat sich inzwischen geändert
    if (placesLoaded !== shown) return loadPlaces(force); // eine laufende Anfrage ist inzwischen fertig geworden
    if (stored) {
      const b = L.latLngBounds([stored.b.s, stored.b.w], [stored.b.n, stored.b.e]);
      const asked = Date.now() - stored.t < PLACES_FRESH_MS;   // gerade erst geladen: Server schonen
      if (add) {
        const o = shown.bounds;
        places = joinPlaces(places, stored.items, osmOn());
        placesLoaded = { bounds: L.latLngBounds([Math.max(o.getSouth(), b.getSouth()), Math.max(o.getWest(), b.getWest())], [Math.min(o.getNorth(), b.getNorth()), Math.min(o.getEast(), b.getEast())]),
          ids: [...shown.ids, ...missing], t: Math.min(shown.t, stored.t), asked, cut: false };
      } else {
        places = stored.items;
        placesLoaded = { bounds: b, ids, t: stored.t, asked, cut: false };
      }
      renderPlaces();
      if (asked) { setStatus('places', ''); return; }
      storedAt = stored.t;
    }
  }
  if (placesReq) {
    const r = placesReq;
    // Die laufende Anfrage bringt schon alles, was hier fehlt
    if (r.bounds.contains(view) && ids.every((id) => r.ids.includes(id)) && r.server === S().overpassUrl && r.max === S().maxPlaces) { placesQueued = ''; return; }
    placesQueued = force || placesQueued === 'force' ? 'force' : 'normal';
    // Gilt sie einem verlassenen Bereich: abbrechen, sobald die Karte kurz ruht (höchstens alle 4 s), statt sie abzuwarten
    const drop = () => { if (placesReq === r) { placesSwitchAt = Date.now(); r.ctrl.abort(); } };
    if (force) drop();
    else if (!r.bounds.contains(view)) placesSwitchT = setTimeout(drop, Math.max(600, placesSwitchAt + 4000 - Date.now()));
    return;
  }
  requestPlaces({ area: add ? shown.bounds : view.pad(0.3), want: add ? missing : ids, ids: add ? [...shown.ids, ...missing] : ids, on, base, hint, storedAt });
}

async function requestPlaces({ area, want, ids, on, base, hint, storedAt }) {
  const req = placesReq = { bounds: area, ids, server: S().overpassUrl, max: S().maxPlaces, ctrl: new AbortController() };
  const before = placesLoaded;
  placesQueued = ''; placesRetryDue = false; clearTimeout(placesRetryT);
  spin(true);
  setStatus('places', storedAt ? `Gespeicherte Orte (${fmtAge(storedAt)}) · aktualisiere …` : 'Lade Orte …');
  try {
    const got = await fetchPlaces({ bbox: bboxOf(area), layerIds: want, overpassUrl: req.server, max: req.max, signal: req.ctrl.signal });
    const list = base ? await joinPaced(base.places, got, on) : got; await warmPlaces(list);
    // Veraltete Kartendaten gelten nicht als frisch: beim nächsten Mal zeigen und trotzdem neu fragen
    const view = map.getBounds(), t = base ? base.loaded.t : Date.now() - (got.old ? PLACES_FRESH_MS : 0);
    // Zeigen – außer die Karte ist inzwischen woanders und dort stehen schon passende Orte
    if (area.contains(view) || !placesLoaded.bounds?.contains(view)) {
      const now = osmOn();
      places = now.join() === on.join() ? list : relayer(list, now);
      placesLoaded = { bounds: area, ids, t, asked: true, cut: got.cut };
      renderPlaces();
      setStatus('places', got.cut ? `Nur die ersten ${req.max} Orte geladen – für alle Orte näher heran`
        : got.old ? `Orte: Kartenserver liefert gerade nur Daten vom ${new Date(got.old).toLocaleDateString('de-DE')}` : hint);
    }
    const b = bboxOf(area);
    whenIdle(() => savePlaces(b, ids, list, !got.cut, t).catch(($e) => { oops($e); }), 4000);
    // Danach (nicht parallel, Fair Use) das Bundesland für regionale Feiertage bestimmen
    const c = view.getCenter();
    fetchRegion(c.lat, c.lng, req.server).then((r) => { if (r && setRegion(r)) renderPlaces(); }).catch(($e) => { oops($e); });
  } catch (e) { oops(e);
    if (e.aborted) return;   // die Karte ist schon woanders, unten geht es dort weiter
    before.asked = true;     // nicht bei jeder kleinen Bewegung neu fragen – der Zeitgeber versucht es wieder
    const busy = e.status === 429 || e.status === 504;
    if (e.retryIn) {
      e.message = `${busy || /ausgelastet/.test(e.message) ? 'Server ausgelastet' : 'Overpass-Server gerade gestört'}, neuer Versuch in ${Math.ceil(e.retryIn / 1000)} s`;
      placesRetryT = setTimeout(() => { if (document.hidden) placesRetryDue = true; else loadPlaces(true); }, e.retryIn + 500);
    }
    if (storedAt) { setStatus('places', `Gespeicherte Orte von ${fmtAge(storedAt)} – Server gerade nicht erreichbar`); return; }
    setStatus('places', /neuer Versuch/.test(e.message) ? `Orte: ${e.message}` : busy ? 'Orte: Overpass-Server ausgelastet, bitte gleich nochmal (↻)' : `Orte: Server nicht erreichbar (${e.message})`, true);
  } finally {
    placesReq = null; spin(false);
    if (placesQueued) { const f = placesQueued === 'force'; placesQueued = ''; loadPlaces(f); }
  }
}
/** Orts-Ebenen wurden ein-/ausgeschaltet (mehrere auf einmal werden gebündelt): neu zuordnen, zeigen, Fehlendes nachladen. */
let layersDirty = '';
function osmLayersChanged(turnedOn) {
  const first = !layersDirty;
  if (turnedOn) layersDirty = 'load'; else layersDirty ||= 'show';
  if (first) queueMicrotask(() => {
    const load = layersDirty === 'load'; layersDirty = '';
    places = relayer(places, osmOn());
    renderPlaces();
    if (load) loadPlaces();
  });
}

/** Erledigen, wenn gerade nichts anderes zu tun ist – spätestens nach `ms`. */
function whenIdle(fn, ms) { if (window.requestIdleCallback) requestIdleCallback(() => fn(), { timeout: ms }); else setTimeout(fn, Math.min(ms, 300)); }
// Arbeit in kurzen Portionen zwischen den Bildern erledigen, damit Karte und Bedienung nicht stocken.
// step() erledigt ein Stück und meldet false, wenn nichts mehr zu tun ist. Rückgabe: Funktion zum Abbrechen.
function inSlices(step, done) {
  let stop = false, waited = 0;
  const next = () => { if (window.requestIdleCallback) requestIdleCallback(tick, { timeout: 150 }); else setTimeout(tick, 16); };
  const tick = (idle) => {
    if (stop) return;
    // Während Gesten, Zoom-Animation und Flug nicht dazwischenfunken (höchstens 5 s warten)
    if ((mapBusy() || map._animatingZoom || flying) && ++waited < 32) { setTimeout(next, 160); return; }
    const end = performance.now() + Math.max(6, Math.min(12, idle?.timeRemaining?.() || 0));
    while (performance.now() < end) if (!step()) { done?.(); return; }
    if (!stop) next();
  };
  next();
  return () => { stop = true; };
}

// Öffnungszeiten auswerten kostet auf dem Handy viel Zeit. Deshalb erscheinen die Orte zuerst, danach werden ihre Zeiten
// in kurzen Portionen ausgewertet (sichtbare zuerst) und geschlossene blasser gezeichnet.
let stopHours = null;
const isClosed = (p) => p.st?.state === 'closed';
function evalHours(list) {
  stopHours?.(); stopHours = null;
  if (!list.length) return;
  let cancelled = false, stopSlices = null;
  stopHours = () => { cancelled = true; stopSlices?.(); };
  const b = map.getBounds(), near = [], far = [];
  for (const p of list) (b.contains([p.lat, p.lon]) ? near : far).push(p);
  const run = (todo, then) => {
    let i = 0, switched = false;
    const faded = [];
    stopSlices = inSlices(() => {
      const p = todo[i++];
      if (!p) return false;
      const st = hoursStatus(p.tags, p.lat, p.lon);
      if (!st) return true;
      const was = p.st, wasClosed = isClosed(p);
      p.st = st;
      if (S().hideClosed) switched ||= !was || wasClosed !== isClosed(p);
      else {
        const m = placeMarkers.get(p.__h || p.__k), o = m?.__all?.length > 1 ? stackOpacity(m) : isClosed(p) ? 0.5 : 1;
        if (m && (m.__p === p || m.__all?.includes(p)) && m.options.opacity !== o) { m.options.opacity = o; faded.push(p); }
      }
      return true;
    }, () => {
      if (switched && S().hideClosed) { renderPlaces(); return; }   // blendet um und wertet den Rest weiter aus
      // Neu zeichnen nur, wenn davon etwas zu sehen ist (außerhalb des Bildes geschieht es beim nächsten Verschieben)
      const v = map.getBounds();
      favs.fade(); if (faded.some((p) => v.contains([p.lat, p.lon]))) redrawAll();
      then?.();
    });
  };
  loadHours().then(() => { if (!cancelled) run(near, () => run(far, keepHours)); }, () => { /* Bibliothek nicht ladbar: Orte bleiben ohne Status */ });
}
// Wechsel „geöffnet/geschlossen“ auch zeigen, wenn die Karte ruhig liegt
setInterval(() => {
  if (document.hidden || !places.length) return;
  const t = Date.now();
  const due = places.filter((p) => !hoursValid(p.st, t) && enabled(p.layer));
  if (due.length) evalHours(due);
}, 60000);

// Marker werden wiederverwendet (nicht bei jedem Zoomen neu erzeugt) – spart auf dem Handy viel Rechenzeit
const placeMarkers = new Map();
// Namensschilder (ab Zoom 17) in kleinen Portionen anlegen/entfernen, damit das Zoomen nicht hängt
let labelJobs = [], labelT = 0;
function runLabelJobs() {
  if (labelT || !labelJobs.length) return;
  labelT = setTimeout(() => {
    labelT = 0;
    const labels = map.getZoom() >= 17, size = sizes.px();
    for (const m of labelJobs.splice(0, 250)) {
      const more = (m.__all?.length || 1) - 1, nm = m.__p?.tags?.name && m.__p.tags.name + (more > 0 ? ` +${more}` : '');
      if (labels && nm && m._map) { if (!m.getTooltip()) m.bindTooltip(esc(nm), { direction: 'right', offset: [size / 2, 0], className: 'plabel' }); }
      else if (m.getTooltip()) m.unbindTooltip();
    }
    runLabelJobs();
  }, 16);
}
// Orte mit gleichem Symbol am selben Fleck (drei Praxen an einem Punkt, zwei Briefkästen nebeneinander): ein Symbol mit Anzahl.
// Haltestellen haben eigene Regeln (Ringe der Strecke), Blitzer und Kameras sind schon zusammengefasst
let stackedFor = null, stackGen = 0;
const glyphOf = (p) => p.__g || (p.__g = glyphForTags(p.tags, p.layer));   // einmal je Ort bestimmen
function groupPlaces(places) {
  if (stackedFor === places) return;
  stackedFor = places;
  for (const p of places) p.__st = null;
  const g = (p) => sameGlyph(glyphOf(p));
  for (const l of groupNear(places, (p) => (p.layer === 'transit' || p.layer === 'speedcams' ? null : `${p.layer}|${g(p)}`), 6)) if (l.length > 1) { const st = { gen: 0, vis: null }; for (const p of l) p.__st = st; }
}
/** Neue Orte vor dem Zeichnen vorbereiten (Symbole, Gruppen), in kurzen Stücken */
async function warmPlaces(list) {
  const p = pacer();
  for (let i = 0; i < list.length; i++) { glyphOf(list[i]); if (!(i & 31) && p.due()) await p.rest(); }
  await breathe(); groupPlaces(list); await breathe();
}
const stackOpacity = (m) => (m.__all.every(isClosed) ? 0.5 : 1);
const placeEntry = (p) => ({ title: p.tags.name || p.tags.ref || p.tags.operator || kindLabel(p.tags), sub: [p.tags.name || p.tags.operator ? kindLabel(p.tags) : '', isClosed(p) ? 'geschlossen' : ''].filter(Boolean).join(' · '), glyph: glyphForTags(p.tags, p.layer), color: LAYER_BY_ID[p.layer]?.color, lat: p.lat, lon: p.lon, open: () => showPlace(p) });
function showPlaceStack(all) {
  const kinds = [...new Set(all.map((p) => kindLabel(p.tags)))];
  showStack(stackTitle('', all.length, kinds.length === 1 ? kinds[0] : ''), all.map(placeEntry), all[0].layer);
}
// Liste zu einem Sammel-Symbol; aus der Ansicht eines Eintrags führt „Alle … hier“ zurück
let stackFrom = null;   // { title, list, layer, key } – key = gerade daraus geöffneter Eintrag
function showStack(title, list, layer) {
  stackFrom = null;
  showDetail(title, `<div class="list stack-list">${list.map((x, i) => `<button class="row nearby-row" data-stack="${i}" style="--c:${esc(x.color)}"><div class="ico">${ic(x.glyph)}</div><div class="txt"><b>${esc(x.title)}</b><small>${esc(x.sub || '')}</small></div></button>`).join('')}</div>${routeRow(title, list[0].lat, list[0].lon)}`, { type: 'stack', id: `${layer}:${list[0].lat},${list[0].lon}`, layer });
  stackFrom = { title, list, layer, key: null };
}
$('#detailBody').addEventListener('click', (e) => {
  const b = e.target.closest('[data-stack],[data-stack-back]'), f = stackFrom; if (!b || !f) return;
  e.stopPropagation();
  if (b.hasAttribute('data-stack-back')) { showStack(f.title, f.list, f.layer); return; }
  f.key = 'opening'; f.list[+b.dataset.stack]?.open();
});
function renderPlaces() {
  updateCrowd(!placeMarkers.size); groupPlaces(places); stackGen++;
  for (const l of OSM_LAYERS) counts[l.id] = 0;
  const labels = map.getZoom() >= 17, hideClosed = S().hideClosed, inPlan = !!indoor?.on();
  const windy = enabled('windycams') ? (generic.windycams?.items || []) : [];
  const live = enabled('parklive') ? (generic.parklive?.items || []) : [];   // Parkhaus mit Live-Belegung hat Vorrang
  const chg = enabled('chargers') ? (generic.chargers?.items || []) : [];     // Ladesäule mit Live-Belegung ebenso
  const seen = new Set(), stacks = [];
  let changed = false;
  labelJobs = [];
  const now = Date.now(), unrated = [];   // Orte, deren Öffnungszeiten noch auszuwerten sind
  favs.begin();
  const on = {}; for (const l of OSM_LAYERS) on[l.id] = enabled(l.id);
  for (const p of places) {
    if (!(on[p.layer] ?? enabled(p.layer))) continue;
    if (!hoursValid(p.st, now)) { const st = hoursPeek(p.tags, p.lat, p.lon, now); if (st) p.st = st; else unrated.push(p); }
    if (hideClosed && (!p.st || isClosed(p))) continue;   // noch nicht ausgewertete erscheinen gleich danach
    if (inPlan && indoor.hides(p)) continue;               // steht im Innenplan auf seiner Etage
    // Webcam steht auch bei Windy (mit Vorschaubild) → nur einmal zeigen
    if (p.layer === 'webcams' && windy.length && windy.some((w) => Math.abs(w.lat - p.lat) < 0.002 && distM(w.lat, w.lon, p.lat, p.lon) < 150)) continue;
    if (chg.length && p.tags.amenity === 'charging_station' && chg.some((w) => Math.abs(w.lat - p.lat) < 0.0006 && distM(w.lat, w.lon, p.lat, p.lon) < 40)) continue;
    if (live.length && p.tags.amenity === 'parking' && live.some((w) => Math.abs(w.lat - p.lat) < 0.0006 && distM(w.lat, w.lon, p.lat, p.lon) < 40)) continue;
    // Schlüssel einmal pro Ort bilden (spart bei Tausenden Orten viele Zeichenketten pro Zoomschritt)
    const key = p.__k || (p.__k = p.layer + '|' + p.id), mk = p.__mk || (p.__mk = 'place:' + p.id);
    seen.add(key);
    const st = p.__st;
    if (st) {
      if (st.gen === stackGen) {   // steckt im Symbol des ersten sichtbaren Eintrags der Gruppe
        st.vis.push(p); seen.delete(key); p.__h = st.head; counts[p.layer]++;
        const f = favs.of(p); if (f) favs.drawn(f);
        continue;
      }
      st.gen = stackGen; st.vis = [p]; st.head = key; stacks.push(st);
    }
    p.__h = null;
    const opacity = isClosed(p) ? 0.5 : 1, fav = favs.of(p); if (fav) favs.drawn(fav);
    let m = placeMarkers.get(key);
    if (m && m.__p !== p) { m.__p = p; }
    if (m && !st && m.__all) { m.__all = null; m.setStack(0, null); }
    if (!m) {
      const def = LAYER_BY_ID[p.layer];
      m = new IconMarker([p.lat, p.lon], { renderer, size: SYM, key: mk, glyph: glyphOf(p), color: def.color, opacity, live: !!def.live, ring: fav ? 'mark' : null, fav: !!fav });
      m.__p = p;
      m.on('click', (ev) => { L.DomEvent.stop(ev); if (m.__all?.length > 1) showPlaceStack(m.__all); else showPlace(m.__p); });
      placeMarkers.set(key, m);
      groups[p.layer].addLayer(m); changed = true;
    } else {
      const ll = m.getLatLng();
      if (ll.lat !== p.lat || ll.lng !== p.lon) { m.options.opacity = opacity; m.setLatLng([p.lat, p.lon]); }
      else if (m.options.opacity !== opacity) { m.options.opacity = opacity; m.redraw(); }
    }
    if (m.options.fav !== !!fav) { m.options.fav = !!fav; m.options.ring = fav ? 'mark' : null; m.redraw(); }
    if ((labels && p.tags.name) ? !m.getTooltip() : !!m.getTooltip()) labelJobs.push(m);
    counts[p.layer]++;
  }
  for (const st of stacks) {   // Anzahl, Markierung und Deckkraft gelten für alle zusammen
    const m = placeMarkers.get(st.head), n = st.vis.length; if (!m) continue;
    m.__all = st.vis; m.setStack(n > 1 ? n : 0, n > 1 ? st.vis.map((p) => p.__mk) : null);
    if (n < 2) continue;
    const fav = st.vis.some((p) => favs.of(p)), o = stackOpacity(m);
    if (m.options.fav !== fav || m.options.opacity !== o) { m.options.fav = fav; m.options.ring = fav ? 'mark' : null; m.options.opacity = o; m.redraw(); }
  }
  for (const [key, m] of placeMarkers) if (!seen.has(key)) { groups[m.__p.layer].removeLayer(m); placeMarkers.delete(key); changed = true; }
  if (changed) for (const id of ['wiki', 'fuelprices']) if (enabled(id) && generic[id].items.length) renderGeneric(id);
  runLabelJobs();
  if (track?.stopMarkers || stopMerged.size) applyStopStyles();
  renderChips();
  unrated.push(...favs.draw());   // Favoriten, deren Ebene aus oder hier nicht geladen ist
  evalHours(unrated);
  if (places !== offerSeen) { offerSeen = places; offerIndoor(); }   // neue Orte geladen: Gebäude mit Innenplan dabei?
}
let offerSeen = null;
meScale();
map.on('zoomend', () => whenSettled('zoom', () => {
  meScale();
  renderPlaces();
  // übrige Ebenen im nächsten Bild: verteilt die Arbeit, das Zoomen endet ohne Hänger
  requestAnimationFrame(() => {
    const step = lineStep(map.getZoom());
    for (const id of Object.keys(GENERIC)) if (enabled(id) && generic[id].drawnStep !== step) renderGeneric(id);
    renderPhotos();
  });
}));

// ---------------------------------------------------------------------------
// Flugzeuge
const planeMarkers = new Map();
let flights = [];
let flightTimer = null, flightBusy = false;

function altColor(f) {
  if (f.role && ROLE_INFO[f.role]) return ROLE_INFO[f.role][1];
  if (f.onGround) return '#94a3b8';
  const a = f.altM ?? 0;
  if (a < 1000) return '#fbbf24';
  if (a < 4000) return '#fb923c';
  if (a < 8000) return '#38bdf8';
  return '#a78bfa';
}
const PLANE_PATH = 'M12 1.5c.9 0 1.5 1 1.5 2.2v5.4l8 4.8v2.2l-8-2.5v4.6l2.4 1.8v1.7L12 20.6l-3.9 1.1V20l2.4-1.8v-4.6l-8 2.5v-2.2l8-4.8V3.7c0-1.2.6-2.2 1.5-2.2z';
// Hubschrauber von oben: Rumpf mit Heckausleger und Heckrotor, darüber die vier Rotorblätter
const HELI_SVG = '<circle class="disc-r" cx="12" cy="9" r="8.6"/><path class="body" d="M12 2.6c2.6 0 4 2.5 4 5.9 0 3-1.1 5.3-2.6 6.3l-.4 4.7h2.7v2H8.3v-2H11l-.4-4.7C9.1 13.8 8 11.5 8 8.5c0-3.4 1.4-5.9 4-5.9z"/><path class="blade" d="M5.9 2.9 18.1 15.1M18.1 2.9 5.9 15.1"/><circle class="hub" cx="12" cy="9" r="1.7"/>';
const flyOf = (f) => (isHeli(f) ? ['helicopter', isGyro(f) ? 'Tragschrauber' : 'Hubschrauber'] : ['plane', 'Flugzeug']);
const planeShape = (f) => (isHeli(f) ? HELI_SVG : `<path d="${PLANE_PATH}"/>`);
const planeHtml = (f) => `<div class="plane${f.role ? ' role' : ''}${isHeli(f) ? ' heli' : ''}" style="color:${altColor(f)};transform:rotate(calc(${f.track ?? 0}deg + var(--bearing, 0deg)))"><svg viewBox="0 0 24 24">${planeShape(f)}</svg></div><i class="livedot"></i>`;

let flightQueued = false, flightLater = 0;
/** auto: vom Zeitgeber, nicht weil gerade jemand die Karte bewegt */
async function loadFlights(auto = false) {
  if (!active('flights')) return;
  if (flightBusy) { if (!auto) flightQueued = true; return; }   // Karte inzwischen verschoben: gleich danach noch einmal
  const srcs = Object.keys(FLIGHT_SOURCES).filter((k) => S().flightSources[k]);
  if (!srcs.length) { setStatus('flights', 'Flugzeuge: keine Quelle gewählt (Einstellungen)', true); return; }
  const gap = flightGap(srcs); if (gap) { flightLater ||= setTimeout(() => { flightLater = 0; loadFlights(); }, gap + 20); return; }
  flightBusy = true;
  try {
    // Antwortet eine zweite Quelle noch nicht: neue Flugzeuge schon zeigen, die übrigen bleiben bis zum Ergebnis stehen
    const onPart = (part) => {
      if (!active('flights')) return;
      const have = new Set(flights.map((f) => f.hex)), fresh = part.filter((f) => !have.has(f.hex));
      if (fresh.length) { flights = flights.concat(fresh); recordFlightTrails(fresh); renderFlights(); }
    };
    const { list, errors } = await fetchFlights({ bbox: bboxOf(map.getBounds()), sources: srcs, onPart });
    if (!active('flights')) return; // inzwischen ausgeschaltet
    // Störung (Funkloch, Quelle macht Pause): Bekannte Flugzeuge noch zwei Minuten zeigen statt die Karte zu leeren
    flights = errors.length === srcs.length ? flights.filter((f) => Date.now() - f.seenAt < 120000) : list;
    recordFlightTrails(list);
    renderFlights();
    setStatus('flights', errors.length ? 'Flugzeuge: ' + errors.join(' · ') : '', errors.length === srcs.length);
  } catch (e) { oops(e);
    if (active('flights')) setStatus('flights', 'Flugzeuge: ' + e.message, true);
  } finally { flightBusy = false; if (flightQueued) { flightQueued = false; loadFlights(); } }
}

// Eigene Spur je Flugzeug aus den laufenden Abrufen (falls kein Verlauf abrufbar ist)
const flightTrails = new Map();
function recordFlightTrails(list) {
  const now = Date.now();
  for (const f of list) {
    let t = flightTrails.get(f.hex);
    if (!t) flightTrails.set(f.hex, t = { pts: [] });
    t.seen = now;
    const lp = t.pts[t.pts.length - 1];
    if (!lp || lp[0] !== f.lat || lp[1] !== f.lon) { t.pts.push([f.lat, f.lon, now]); if (t.pts.length > 720) t.pts.shift(); }
  }
  for (const [k, t] of flightTrails) if (now - t.seen > 15 * 60000) flightTrails.delete(k);
}

function renderFlights() {
  const seen = new Set();
  const shown = !enabled('flights') ? flights.filter((f) => solo.flights.has(f.hex)) : S().flightsBlueOnly ? flights.filter((f) => f.role) : flights;
  const labels = shown.length <= 80 && map.getZoom() >= 8;
  for (const f of shown) {
    seen.add(f.hex);
    let m = planeMarkers.get(f.hex);
    if (!m) {
      m = L.marker([f.lat, f.lon], { icon: L.divIcon({ className: '', html: planeHtml(f), iconSize: [28, 28], iconAnchor: [14, 14] }), zIndexOffset: 1000 });
      m.on('click', () => showFlight(m.f));
      groups.flights.addLayer(m);
      planeMarkers.set(f.hex, m);
    } else {
      m.setLatLng([f.lat, f.lon]);
      const el = m.getElement()?.querySelector('.plane');
      if (el) { el.style.transform = `rotate(calc(${f.track ?? 0}deg + var(--bearing, 0deg)))`; el.style.color = altColor(f); el.classList.toggle('role', !!f.role);
        const heli = isHeli(f); if (el.classList.contains('heli') !== heli) { el.classList.toggle('heli', heli); el.firstElementChild.innerHTML = planeShape(f); } }
    }
    m.f = f;
    m.getElement()?.classList.toggle('marked', markSet.has('flight:' + f.hex));
    m.getElement()?.classList.toggle('sel', selKey === 'flight:' + f.hex);
    markSeen('flight', f.hex, f.lat, f.lon, () => showFlight(f));
    const label = (markSet.has('flight:' + f.hex) ? '★ ' : '') + esc(f.callsign || f.reg || f.hex) + '<i class="livedot inl"></i>';
    if (labels) { if (!m.getTooltip()) m.bindTooltip(label, { permanent: true, direction: 'right', offset: [12, 0], className: 'plabel' }); else m.setTooltipContent(label); }
    else if (m.getTooltip()) m.unbindTooltip();
    m.getElement()?.classList.toggle('lbl', labels); // Live-Punkt dann neben der Kennung statt am Symbol
  }
  for (const [hex, m] of planeMarkers) if (!seen.has(hex)) { groups.flights.removeLayer(m); planeMarkers.delete(hex); }
  counts.flights = shown.length; blueLight();
  renderChips();
  if (openDetail?.type === 'flight') {
    const f = flights.find((x) => x.hex === openDetail.id);
    if (f) showFlight(f, true);
  }
}

// Blaulicht: zweimal je 1,2 s umschalten statt einer Dauer-Animation, die das Bild pausenlos neu zeichnen ließe
let blueT = 0, blueOn = false;
function blueLight() {
  const some = shownRole(); if (some && !blueT) blueT = setInterval(() => { if (document.hidden || covered()) return; blueOn = !blueOn; for (const e of document.querySelectorAll('.plane.role')) e.classList.toggle('b', blueOn); }, 600);
  if (!some && blueT) { clearInterval(blueT); blueT = 0; }
}
const shownRole = () => !!document.querySelector('.plane.role');
function startFlights() {
  stopFlights();
  if (!active('flights')) return;
  loadFlights();
  flightTimer = setInterval(() => { if (!document.hidden && !resting()) loadFlights(true); }, S().flightRefreshSec * 1000);
}
function stopFlights() {
  clearInterval(flightTimer); flightTimer = null; clearTimeout(flightLater); flightLater = 0; flightQueued = false;
  groups.flights.clearLayers(); planeMarkers.clear(); flights = []; flightTrails.clear(); counts.flights = 0; setStatus('flights', '');
}

// ---------------------------------------------------------------------------
// Schiffe
const shipMarkers = new Map();
function shipColor(s) {
  const t = s.shipType;
  return toneOf(LAYER_BY_ID.ships, t >= 70 && t < 80 ? '#16a34a' : t >= 80 && t < 90 ? '#dc2626' : t >= 60 && t < 70 ? '#2563eb' : t === 36 || t === 37 ? '#c026d3' : t === 30 ? '#ea580c' : '');
}
function renderShips(ships) {
  const seen = new Set(), now = Date.now(), far = shipStream.far;
  // Nur der sichtbare Ausschnitt (mit Rand) kommt auf die Zeichenfläche
  const vb = map.getBounds().pad(0.25);
  for (const s of ships.values()) {
    if (s.lat == null || !vb.contains([s.lat, s.lon]) || !showsItem('ships', s.mmsi)) continue;
    const key = 'ship:' + s.mmsi, moving = (s.sog ?? 0) > 0.5, mark = markSet.has(key);
    if (far && !moving && !keepShip(s.mmsi)) continue;   // weit draußen nur fahrende, sonst verdecken die Häfen alles
    seen.add(s.mmsi);
    const o = { color: shipColor(s), moving, rot: moving ? s.heading ?? s.cog ?? null : null, ring: mark ? 'mark' : null, opacity: now - s.seenAt > 30 * 60000 ? 0.6 : 1 };
    let m = shipMarkers.get(s.mmsi);
    if (!m) {
      m = new ShipMarker([s.lat, s.lon], { renderer: liveRenderer, key, ...o });
      m.on('click', (ev) => { L.DomEvent.stop(ev); showShip(m.s); });
      groups.ships.addLayer(m); shipMarkers.set(s.mmsi, m);
    } else {
      if (m._latlng.lat !== s.lat || m._latlng.lng !== s.lon) m.setLatLng([s.lat, s.lon]);
      m.look(o);
    }
    m.s = s;
  }
  // Markierte/verfolgte Schiffe auch außerhalb des Ausschnitts mitführen
  for (const s of ships.values()) if (s.lat != null && (markSet.size || follow || pendingOpen)) markSeen('ship', s.mmsi, s.lat, s.lon, () => showShip(s));
  for (const [k, m] of shipMarkers) if (!seen.has(k)) { groups.ships.removeLayer(m); shipMarkers.delete(k); }
  counts.ships = seen.size;
  if (openDetail?.type === 'ship') { const s = ships.get(openDetail.id); if (s) drawShipTrack(s); }
  renderChips();
}
const keepShip = (id) => markSet.has('ship:' + id) || selKey === 'ship:' + id || solo.ships.has(String(id));
const shipStream = new ShipStream(renderShips, (msg, err) => setStatus('ships', msg, err), keepShip);
const shipView = () => ({ ...bboxOf(map.getBounds()), zoom: map.getZoom() });

let shipAttr = false;
function shipCredit(on) { if (on !== shipAttr) { shipAttr = on; map.attributionControl[on ? 'addAttribution' : 'removeAttribution']('Schiffe: <a href="https://openwaters.io/ais/">Open Waters</a>'); } }
function startShips(tell = false) { if (active('ships')) { shipCredit(true); shipStream.start(shipView(), tell); } }
function stopShips() { shipCredit(false); shipStream.stop(); groups.ships.clearLayers(); shipMarkers.clear(); counts.ships = 0; setStatus('ships', ''); }

// ---------------------------------------------------------------------------
// Bus & Bahn live (Fahrzeuge)
let vehicles = [];
const vehMarkers = new Map();
let vehTimer = null, vehAnim = null, vehReq = null, vehQueued = false, vehGen = 0, vehLoadedAt = 0, vehDropAt = 0, vehRetryT = 0, vehFails = 0;

async function loadVehicles() {
  if (!active('vehicles')) return;
  clearTimeout(vehRetryT);
  if (vehReq) {
    vehQueued = true;
    // Die laufende Anfrage gilt einem verlassenen Ausschnitt: abbrechen (höchstens alle 3 s) statt sie abzuwarten
    if (!vehReq.b.contains(map.getBounds()) && Date.now() - vehDropAt > 3000) { vehDropAt = Date.now(); vehReq.ctrl.abort(); }
    return;
  }
  if (map.getZoom() < 10) {
    setStatus('vehicles', 'Bus & Bahn live: ab Zoomstufe 10');
    vehicles = []; drawVehicles(); return;
  }
  const gen = vehGen, req = vehReq = { b: map.getBounds().pad(0.15), ctrl: new AbortController() };
  try {
    const list = await fetchVehicles(bboxOf(req.b), map.getZoom(), req.ctrl.signal);
    vehFails = 0;
    if (gen !== vehGen || !active('vehicles')) return;
    // Neue Echtzeitdaten verschieben ein Fahrzeug oft ein Stück (Verspätung neu berechnet):
    // den Unterschied über 2 Sekunden ausgleichen statt zu springen
    const now = Date.now();
    const byId = new Map(list.map((sg) => [sg[0].id, sg]));
    for (const [id, m] of vehMarkers) {
      const sg = byId.get(id), p = sg && vehiclePos(sg, now);
      if (!p || !m._latlng) continue;
      const dLat = m._latlng.lat - p.lat, dLon = m._latlng.lng - p.lon;
      m.vOff = Math.abs(dLat) + Math.abs(dLon) < 0.004 ? { dLat, dLon, t0: now } : null; // > ~300 m: lieber springen
    }
    vehicles = list; vehLoadedAt = now;
    setStatus('vehicles', '');
    drawVehicles();
  } catch (e) { oops(e);
    if (gen === vehGen && !e.aborted) {
      setStatus('vehicles', 'Bus & Bahn live: ' + e.message, true);
      // nicht erst mit dem nächsten Takt nach einer Minute
      vehRetryT = setTimeout(() => { if (!document.hidden) loadVehicles(); }, Math.min(60000, 8000 * 2 ** vehFails++));
    }
  } finally {
    vehReq = null;
    if (vehQueued) { vehQueued = false; loadVehicles(); }
  }
}

function drawVehicles() {
  const t = Date.now();
  const seen = new Set();
  const z = map.getZoom();
  const labels = z >= 14;
  const size = SYM + 2;
  const all = enabled('vehicles');
  // Nur Fahrzeuge im sichtbaren Ausschnitt (mit Rand) als Marker – spart viel Rechenzeit beim Animieren
  const vb = map.getBounds().pad(0.2);
  const minMove = 0.4 * 360 / (256 * 2 ** z); // < ~0,4 Pixel Bewegung: nicht neu zeichnen
  for (const segs of vehicles) {
    if (!all && !solo.vehicles.has(String(segs[0].id))) continue;
    const p = vehiclePos(segs, t);
    if (!p) continue;
    const id = segs[0].id;
    if (routing.showsVehicle(id, p)) continue;   // zeigt die laufende Reise schon selbst
    if (!vb.contains([p.lat, p.lon])) {
      // außerhalb: kein Marker, aber Markierung/Verfolgen/Öffnen weiter bedienen
      if (markSet.size || follow || pendingOpen) markSeen('vehicle', id, p.lat, p.lon, () => showVehicle(segs));
      continue;
    }
    seen.add(id);
    const [, color] = modeInfo(p.seg.mode);
    let m = vehMarkers.get(id);
    if (!m) {
      m = new IconMarker([p.lat, p.lon], { renderer: liveRenderer, size, min: 11, key: 'vehicle:' + id, glyph: MODE_GLYPH[p.seg.mode] || 'bus-front', color, ring: markSet.has('vehicle:' + id) ? 'mark' : '#ffffff', live: true, smooth: true });
      m.on('click', (ev) => { L.DomEvent.stop(ev); showVehicle(m.segs); });
      groups.vehicles.addLayer(m);
      vehMarkers.set(id, m);
    } else {
      const ll = m.getLatLng(), q = vehShown(m, p, t);
      if (Math.abs(ll.lat - q[0]) > minMove || Math.abs(ll.lng - q[1]) > minMove) { m.setLatLng(q); m._gt = t; }
      const ring = markSet.has('vehicle:' + id) ? 'mark' : '#ffffff';
      if (m.options.size !== size) { m.options.ring = ring; m.setStyleIcon(m.options.glyph, m.options.color, size); }
      else if (m.options.ring !== ring) { m.options.ring = ring; m.redraw(); }
    }
    m.segs = segs;
    markSeen('vehicle', id, p.lat, p.lon, () => showVehicle(segs));
    m.setLabel(labels && p.seg.name ? p.seg.name : '');
  }
  for (const [id, m] of vehMarkers) if (!seen.has(id)) { groups.vehicles.removeLayer(m); vehMarkers.delete(id); }
  counts.vehicles = seen.size;
  if (vehMarkers.size) vehGlideStart();
  if (pendingOpen?.vname && Date.now() < pendingOpen.until && pendingOpen.was === uiNow() && vehLoadedAt > pendingOpen.at0 && map.distance(map.getCenter(), [pendingOpen.lat, pendingOpen.lon]) < 1500) {
    let best = null, bd = 3000;
    for (const sg of vehicles) {
      const p = vehiclePos(sg, t); if (!p || !lineMatches(pendingOpen.vname, p.seg.name)) continue;
      const d = distM(p.lat, p.lon, pendingOpen.lat, pendingOpen.lon); if (d < bd) { bd = d; best = sg; }
    }
    if (best) { pendingOpen = null; if (!all) { solo.vehicles.add(String(best[0].id)); setTimeout(drawVehicles, 0); } setTimeout(() => showVehicle(best), 0); }
  }
  if (openDetail?.type === 'vehicle') { const segs = vehicles.find((x) => x[0].id === openDetail.id); if (segs && !routing.showsVehicle(openDetail.id)) updateVehicleTrack(segs); }
  renderChips();
}

function startVehicles() {
  stopVehicles();
  if (!active('vehicles')) return;
  loadVehicles();
  vehTimer = setInterval(() => { if (!document.hidden) loadVehicles(); }, 60000);
  vehAnim = setInterval(() => { if (!document.hidden && vehicles.length && !mapMoving && !resting()) drawVehicles(); }, 1000);
  vehGlideStart();
}
// Angezeigte Position: berechnete Position plus abklingender Ausgleich nach neuen Daten
function vehShown(m, p, t) {
  const o = m.vOff;
  if (!o) return [p.lat, p.lon];
  const k = 1 - (t - o.t0) / 2000;
  if (k <= 0) { m.vOff = null; return [p.lat, p.lon]; }
  const e = k * k * (3 - 2 * k); // weich auslaufen
  return [p.lat + o.dLat * e, p.lon + o.dLon * e];
}
// Zwischen den Sekunden-Schritten gleiten die sichtbaren Fahrzeuge flüssig weiter (statt jede Sekunde zu springen).
// Gezeichnet wird nur so oft, wie sich das schnellste Fahrzeug sichtbar bewegt – weit draußen seltener, nah dran öfter.
const vehLoop = frameLoop(vehGlide);
function vehGlideStart() { vehLoop.start(); }
function vehGlide() {
  // drawVehicles startet jede Sekunde neu, sobald es wieder etwas zu bewegen gibt
  const n = vehMarkers.size, z = map.getZoom();
  // Weit herausgezoomt oder bei Hunderten Fahrzeugen reicht der Sekunden-Schritt
  if (!n || n > 200 || z < 14 || !active('vehicles') || document.hidden || covered()) return undefined;
  if (mapMoving) return 120;
  const t = Date.now(), px = 360 / (256 * 2 ** z); let fast = 0;   // px = Grad je Bildpunkt, fast = Bildpunkte je ms
  drawNow(liveRenderer, () => { for (const m of vehMarkers.values()) {
    if (!m.segs || !m._map) continue;
    const p = vehiclePos(m.segs, t);
    if (!p) continue;
    const ll = m._latlng, q = vehShown(m, p, t), d = Math.max(Math.abs(ll.lat - q[0]) * 1.6, Math.abs(ll.lng - q[1])) / px;
    if (m._gt && t > m._gt) fast = Math.max(fast, d / (t - m._gt));
    if (d > 0.35) { m.setLatLng(q); m._gt = t; } else m._gt ??= t;   // unter etwa ⅓ Bildpunkt: nicht neu zeichnen
  } });
  return Math.min(250, Math.max(n > 100 ? 80 : 50, 0.4 / fast));
}
function stopVehicles() {
  clearInterval(vehTimer); clearInterval(vehAnim); clearTimeout(vehRetryT); vehLoop.stop();
  vehGen++; vehQueued = false; vehFails = 0; vehReq?.ctrl.abort();
  vehicles = []; groups.vehicles.clearLayers(); vehMarkers.clear(); counts.vehicles = 0; setStatus('vehicles', '');
}

// ---------------------------------------------------------------------------
// Allgemeine Konnektor-Ebenen (Autobahn, Wetter, Pegel, Erdbeben, Spritpreise, Webcams, Wikipedia)
const freeData = () => import('./freedata.js');   // Quellen seit 1.68, erst bei Bedarf
const GENERIC = {
  autobahn: { load: (b, z, part) => loadAutobahn(b, z, part), every: 5 * 60000 },
  cityworks: { load: async (b, z, part) => (await freeData()).loadCityWorks(b, z, part), every: 5 * 60000 },
  bikepark: { load: async (b, z) => (await freeData()).loadBikeParking(b, z), every: 3 * 60000 },
  dwdcams: { load: async (b) => (await freeData()).loadDwdCams(b), every: 10 * 60000 },
  citizen: { load: async (b, z) => (await freeData()).loadCitizen(b, z), every: 5 * 60000 },
  events: { load: async (b, z) => (await freeData()).loadEvents(b, z), every: 30 * 60000 },
  weather: { load: (b) => loadWeather(b), every: 10 * 60000 },
  gauges: { load: (b, z) => loadGauges(b, z), every: 15 * 60000 },
  quakes: { load: (b) => loadQuakes(b), every: 15 * 60000 },
  fuelprices: { load: (b, z, part, auto) => loadFuelPrices(b, z, S().tankerkoenigKey.trim(), auto), every: 5 * 60000, keep: false },   // Preise nie auf dem Gerät speichern
  trafficflow: { load: async (b, z, part) => (tomtomKey() ? { items: [] } : (await import('./nokey.js')).loadFlow(b, z, part)), every: 3 * 60000 },
  scooters: { load: (b, z, part) => loadScooters(b, z, part), every: 2 * 60000 },
  cars: { load: (b, z, part) => loadCars(b, z, part), every: 3 * 60000 },
  bikes: { load: (b, z, part) => loadBikes(b, z, part), every: 3 * 60000 },
  warnings: { load: (b, z, part) => loadWarnings(b, part), every: 5 * 60000 },
  air: { load: (b, z) => loadAir(b, z), every: 30 * 60000 },
  parklive: { load: (b, z, part) => loadParkingLive(b, z, part), every: 3 * 60000 },
  radiation: { load: (b, z) => loadRadiation(b, z), every: 30 * 60000 },
  chargers: { load: (b, z) => loadChargers(b, z), every: 3 * 60000 },
  lez: { load: (b, z) => loadZones(b, z), every: 0 },
  lifts: { load: (b, z) => loadLifts(b, z), every: 10 * 60000 },
  windycams: { load: (b, z) => loadWorldCams(b, z, S().windyKey.trim()), every: 10 * 60000 },
  wiki: { load: (b, z) => loadWikiItems(b, z), every: 0 },
};
const generic = Object.fromEntries(Object.keys(GENERIC).map((k) => [k, { items: [], box: null, busy: false, queued: false, timer: null, gen: 0, at: 0 }]));   // at: zuletzt erfolgreich geladen

async function loadWikiItems(b, z) {
  if (z < 9) return { items: [], note: 'Wikipedia: ab Zoomstufe 9' };
  const list = await fetchWiki({ bbox: b, lang: S().wikiLang });
  return { items: list.map((w) => ({ id: 'wp:' + w.id, lat: w.lat, lon: w.lon, glyph: 'book-open-text', color: LAYER_BY_ID.wiki.color, title: w.title, wiki: w })) };
}

/** auto: vom Zeitgeber, nicht weil gerade jemand die Karte bewegt */
async function loadGeneric(id, auto = false) {
  const g = generic[id];
  if (!enabled(id)) return;
  if (g.busy) { if (!auto) g.queued = true; return; }
  g.busy = true;
  const gen = g.gen, def = LAYER_BY_ID[id];
  const current = () => gen === g.gen && enabled(id);   // Ebene nicht inzwischen aus- oder neu eingeschaltet
  let base = g.items, box = g.box;                      // was schon auf der Karte steht und für welchen Bereich
  // Quellen mit vielen Abrufen (Autobahn, Leihfahrzeuge) melden Zwischenstände: Fertiges gleich zeigen, statt auf den
  // langsamsten zu warten. Schon Gezeigtes bleibt bis zum Ergebnis stehen; dazu kommt nur, was außerhalb davon liegt.
  let done = false, partFn = null, partT = 0, partAt = 0;
  const showPart = () => {
    partT = 0;
    if (done || !current()) return;
    partAt = performance.now();
    const have = new Set(base.map((x) => x.id));
    const fresh = partFn().filter((x) => !have.has(x.id) && !(box && x.lat >= box.s && x.lat <= box.n && x.lon >= box.w && x.lon <= box.e));
    if (fresh.length) { g.items = base.concat(fresh); renderGeneric(id); }
  };
  const part = (fn) => { partFn = fn; if (!partT && !done) partT = setTimeout(showPart, Math.max(0, partAt + 600 - performance.now())); };
  // Karte inzwischen ganz woanders: Rest nicht mehr abrufen, der neue Ausschnitt wartet schon (siehe unten)
  let gone = false;
  part.left = () => { const v = map.getBounds(), a = g.ask; return gone ||= !!g.queued && !!a && (v.getSouth() > a.n || v.getNorth() < a.s || v.getWest() > a.e || v.getEast() < a.w); };
  // Alter „näher heranzoomen“-Hinweis verschwindet sofort, nicht erst wenn das (evtl. langsame) Laden fertig ist
  if (statuses.get('g:' + id)?.hint) setStatus('g:' + id, '');
  try {
    const b = g.ask = bboxOf(map.getBounds().pad(0.2)), work = GENERIC[id].load(b, map.getZoom(), part, auto), keep = GENERIC[id].keep !== false;
    // Beim ersten Laden sofort den letzten gespeicherten Stand zeigen (Live-Daten höchstens 3 min, sonst 6 h alt),
    // die aktuelle Fassung ersetzt ihn gleich danach
    if (!base.length && keep) findGeneric(id, bboxOf(map.getBounds()), def.live ? 3 * 60000 : 6 * 3600000).then((c) => {
      if (!c || done || g.items.length || !current()) return;
      g.items = base = c.items; g.box = box = c.b;
      renderGeneric(id);
    }).catch(($e) => { oops($e); /* ohne Gerätespeicher */ });
    const r = await work;
    if (!current()) return;
    if (part.left()) return;   // evtl. unvollständig: nicht zeigen und nicht merken
    done = true;
    const items = r.items || [];
    if (!r.err) g.at = Date.now();
    if (items.length || !r.err) { g.items = items; g.box = b; }   // Störung: Bisheriges stehen lassen
    setStatus('g:' + id, r.note || '', !!r.err);
    renderGeneric(id);
    if (!r.err && items.length && keep) whenIdle(() => saveGeneric(id, b, items).catch(($e) => { oops($e); }), 4000);
  } catch (e) { oops(e);
    if (current()) setStatus('g:' + id, `${def.name}: ${e.message}`, true);
  } finally {
    done = true; clearTimeout(partT);
    g.busy = false;
    if (g.queued) { g.queued = false; loadGeneric(id); }
  }
}

function redrawAll() {
  if (!renderer._map) return;
  renderer._redrawBounds = null;
  if (!renderer._redrawRequest) renderer._redrawRequest = L.Util.requestAnimFrame(renderer._redraw, renderer);
}
const lineStep = (z) => (z >= 13 ? 2 : z >= 10 ? 1 : 0);   // ab hier ändern sich Linien (Autobahn …)
// Dasselbe Objekt steht schon als Ort auf der Karte → nicht doppelt zeigen. Der Ort zeigt Artikel bzw. Preise in seinen Details.
let dupKeyWiki = new Set(), dupFuel = [];
function collectDups() {
  dupKeyWiki = new Set(); dupFuel = [];
  if (!enabled('wiki') && !enabled('fuelprices')) return;
  for (const m of placeMarkers.values()) for (const p of m.__all || [m.__p]) {
    const t = p.tags;
    if (t.wikipedia) dupKeyWiki.add(t.wikipedia.replace(/_/g, ' ').toLowerCase());
    if (t.amenity === 'fuel') dupFuel.push(p);
  }
  for (const p of favs.onMap()) if (p.tags.wikipedia) dupKeyWiki.add(p.tags.wikipedia.replace(/_/g, ' ').toLowerCase());
}
// Live-Ebenen mit eigenem Symbol für denselben Ort (Belegung, Preis, Vorschaubild): Ein Favorit bekommt dort seinen Stern, kein zweites Symbol
const FAV_LIVE = { chargers: [(p) => p.tags.amenity === 'charging_station', 40], parklive: [(p) => p.tags.amenity === 'parking', 40], windycams: [(p) => p.layer === 'webcams', 150], fuelprices: [(p) => p.tags.amenity === 'fuel', 60] };
const favNear = (id, p, it) => FAV_LIVE[id][0](p) && Math.abs(it.lat - p.lat) < 0.002 && distM(it.lat, it.lon, p.lat, p.lon) < FAV_LIVE[id][1];
const favCovered = (p) => Object.keys(FAV_LIVE).some((id) => FAV_LIVE[id][0](p) && enabled(id) && generic[id].items.some((it) => favNear(id, p, it)));
const favUnder = (meta) => { if (meta?.type !== 'generic' || !FAV_LIVE[meta.layer]) return null; const it = generic[meta.layer].items.find((x) => x.id === meta.id); return it && favs.places().find((p) => favNear(meta.layer, p, it)) || null; };
const isDup = (id, it) => (id === 'wiki' ? !!it.wiki && dupKeyWiki.has(`${it.wiki.lang}:${it.wiki.title}`.toLowerCase())
  : id === 'fuelprices' ? dupFuel.some((p) => Math.abs(p.lat - it.lat) < 0.001 && distM(p.lat, p.lon, it.lat, it.lon) < 60) : false);

/** Verkehrslage: Linie in Ampelfarben unter den Symbolen, Antippen zeigt Straße und Stand */
function drawFlow(it, z, grp, def) {
  const open = (e) => { L.DomEvent.stop(e); showGenericItem(it, def); }, w = z >= 15 ? 7 : z >= 13 ? 6 : z >= 11 ? 5 : 4;
  const l = it.dot ? L.circleMarker([it.lat, it.lon], { renderer, radius: w, weight: 1.5, color: '#fff', fillColor: toneOf(def, it.color), fillOpacity: 0.95 })
    : L.polyline(it.lines, { renderer, color: toneOf(def, it.color), weight: w, opacity: it.flow > 1 ? 0.9 : 0.6 });
  l.on('click', open).addTo(grp); l.bringToBack();
}

function renderGeneric(id) {
  const grp = groups[id];
  grp.clearLayers();
  if (!enabled(id)) { counts[id] = 0; renderChips(); if (FAV_LIVE[id]) favs.draw(); return; }
  const fl = FAV_LIVE[id] ? favs.places().filter(FAV_LIVE[id][0]) : [];
  if (id === 'wiki' || id === 'fuelprices') collectDups();
  let shown = 0;
  generic[id].drawnStep = lineStep(map.getZoom());
  const def = LAYER_BY_ID[id];
  const z = map.getZoom();
  const spots = [];
  for (const it of generic[id].items) {
    if (!Number.isFinite(it.lat) || !Number.isFinite(it.lon) || isDup(id, it)) continue;
    if (it.flow) { drawFlow(it, z, grp, def); shown++; continue; }   // Verkehrslage: farbige Linie statt Symbol
    shown++; spots.push(it);
    const line = Array.isArray(it.line) ? it.line.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])) : null;
    if (line && line.length > 1 && z >= 10) {
      L.polyline(line, { renderer, color: toneOf(def, it.color), weight: z >= 13 ? 6 : 4, opacity: it.dim ? 0.35 : 0.75, interactive: false }).addTo(grp);
    }
    if (Array.isArray(it.area)) for (const ring of it.area) { // Warngebiet als Fläche
      if (Array.isArray(ring) && ring.length > 2) L.polygon(ring, { renderer, color: toneOf(def, it.color), weight: 1.5, opacity: 0.7, fillOpacity: 0.1, interactive: false }).addTo(grp);
    }
  }
  // Gleiches Symbol am selben Fleck: nur eins, mit Anzahl (Einträge mit eigener Größe, z. B. Messwerte, bleiben einzeln)
  const openIt = (it) => (it.wiki ? showWiki(it.wiki) : showGenericItem(it, def));
  for (const g of groupNear(spots, (it) => (it.size ? null : it.glyph || def.glyph), nearOf(id))) {
    const it = g[0], n = g.length, look = n > 1 ? bestLook(g, id) : it;
    const m = new IconMarker([it.lat, it.lon], { renderer, size: it.size || SYM, ...(it.size ? { min: 18 } : {}), key: 'generic:' + it.id, glyph: it.glyph || def.glyph, color: toneOf(def, look.color), opacity: look.dim ? 0.55 : 1, live: typeof look.live === 'boolean' ? look.live : !!def.live,
      ...(fl.length && g.some((x) => fl.some((p) => favNear(id, p, x))) ? { fav: true, ring: 'mark' } : {}), ...(n > 1 ? { count: n, keys: g.map((x) => 'generic:' + x.id) } : {}) });
    m.on('click', (ev) => { L.DomEvent.stop(ev); if (n < 2) { openIt(it); return; }
      showStack(stackTitle(id, n), g.map((x) => ({ title: x.title || def.name, sub: [x.badges?.[0]?.text, x.sub].filter(Boolean).join(' · '), glyph: x.glyph || def.glyph, color: toneOf(def, x.color), lat: x.lat, lon: x.lon, open: () => openIt(x) })), id); });
    grp.addLayer(m);
  }
  counts[id] = shown;
  renderChips();
  if (((id === 'windycams' && enabled('webcams')) || (id === 'parklive' && enabled('parking')) || (id === 'chargers' && enabled('fuel'))) && places.length) renderPlaces(); // Doppelte OSM-Webcams ausblenden
  else if (fl.length) favs.draw();
}
// Design gewechselt: Farben und Symbole aller sichtbaren Objekte neu zeichnen
function restyleAll() {
  for (const [key, m] of placeMarkers) { const def = LAYER_BY_ID[key.split('|')[0]]; if (def) m.options.color = def.color; }
  renderAllGeneric(); if (shipMarkers.size) renderShips(shipStream.ships); renderChips();
  for (const id of Object.keys(GENERIC)) if (enabled(id)) loadGeneric(id); // z. B. Autobahn-Farben (Daten kommen aus dem Zwischenspeicher)
  redrawCanvases();
  if ($('#layerSheet').classList.contains('open')) renderLayerList();
  if ($('#mapPage').classList.contains('open')) renderMapPage();
}
// Schrift „Share Tech Mono“ für Namensschilder: nach dem Laden Maße neu bestimmen
document.fonts?.ready.then(() => { if (styleKey === 'neon' && setIconStyle('standard') && setIconStyle('neon')) redrawCanvases(); });
/** Ladenlogos ein oder aus: gilt sofort auf der Karte, im Innenplan und in Listen */
function showLogos(on) {
  if (S().shopLogos !== on) settings.set({ shopLogos: on });
  if (!setShopLogos(on)) return;
  stackedFor = null; renderPlaces(); redrawCanvases(); indoor?.redraw();
}
function redrawCanvases() { for (const r of [renderer, liveRenderer]) if (r._map && r._ctx) r._redraw(); }
function renderAllGeneric() { for (const id of Object.keys(GENERIC)) if (enabled(id)) renderGeneric(id); }

function startGeneric(id) {
  stopGeneric(id);
  if (!enabled(id)) return;
  loadGeneric(id);
  if (GENERIC[id].keep === false) whenIdle(() => dropGeneric(id).catch(($e) => { oops($e); }), 8000);   // Rest aus älteren Versionen
  const every = GENERIC[id].every;
  if (every) generic[id].timer = setInterval(() => { if (!document.hidden) loadGeneric(id, true); }, every);
}
/** Zurück in der App: Die Zeitgeber haben im Hintergrund nichts geladen. Was inzwischen zu alt ist, sofort holen */
function freshGeneric() {
  for (const [id, { every }] of Object.entries(GENERIC)) if (every && enabled(id) && !generic[id].busy && Date.now() - generic[id].at > every) loadGeneric(id);
}
function stopGeneric(id) {
  clearInterval(generic[id].timer);
  generic[id].gen++; generic[id].queued = false;
  generic[id].items = []; generic[id].box = null; generic[id].at = 0; groups[id].clearLayers(); counts[id] = 0; setStatus('g:' + id, '');
}

// Regenradar: in Deutschland das Radar des Wetterdienstes mit Vorhersage (rain.js), überall sonst RainViewer
let radarTimer = null, rain = null, radarAt = 0, radarBusy = false, rainHere = false, rainBadAt = 0;
const rainSpot = () => { if (mePos && map.getBounds().pad(0.3).contains([mePos.lat, mePos.lon])) return { lat: mePos.lat, lon: mePos.lon, me: true }; const c = map.getCenter(); return { lat: c.lat, lon: c.lng, me: false }; };
function dropWorldRadar() { if (radarLayer) map.removeLayer(radarLayer); radarLayer = null; radarAt = 0; }
async function worldRadar() {
  if (radarBusy || (radarLayer && Date.now() - radarAt < 5 * 60000)) return;
  radarBusy = true;
  try {
    const r = await radarTileUrl();
    if (!enabled('radar') || rainHere) return;
    if (radarLayer) map.removeLayer(radarLayer);
    radarLayer = L.tileLayer(r.url, { opacity: 0.7, maxNativeZoom: 7, maxZoom: 20, zIndex: 5,
      attribution: 'Radar: <a href="https://www.rainviewer.com">RainViewer</a>' }).addTo(map);
    radarAt = Date.now();
    setStatus('radar', `Regenradar: Stand ${new Date(r.time).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`);
  } catch (e) { oops(e); if (enabled('radar')) setStatus('radar', 'Regenradar: ' + e.message, true); }
  finally { radarBusy = false; }
}
async function pickRadar() {
  if (!enabled('radar')) return;
  const c = map.getCenter();
  try {
    const m = await import('./rain.js');
    if (!enabled('radar')) return;
    rain ??= m.createRain({ L, map, spot: rainSpot, ok: () => { if (rainHere) { dropWorldRadar(); setStatus('radar', ''); } },
      // Wetterdienst nicht erreichbar: für zehn Minuten das weltweite Radar nehmen (ohne Vorhersage)
      failed: () => { rainBadAt = Date.now(); rainHere = false; rain.hide(); worldRadar(); } });
    rainHere = Date.now() - rainBadAt > 10 * 60000 && m.inRange(c.lat, c.lng, map.getZoom());
    if (rainHere) { rain.show(); rain.moved(); return; }
    rain.hide();
  } catch ($e) { oops($e); rainHere = false; }
  worldRadar();
}
function startRadar() {
  stopRadar();
  if (!enabled('radar')) return;
  pickRadar(); counts.radar = null; renderChips();
  map.on('moveend', pickRadar);
  radarTimer = setInterval(() => { if (!document.hidden) pickRadar(); }, 5 * 60000);
}
// Verkehrsfluss: ohne Schlüssel Linien aus offenen Quellen (nokey.js, als allgemeine Ebene), mit TomTom-Schlüssel dessen Kacheln überall
let trafficLayer = null, trafficTimer = null, freshTraffic = null;
const tomtomKey = () => { const k = S().tomtomKey.trim(); return /^[A-Za-z0-9_-]{8,100}$/.test(k) ? k : ''; };
function startTraffic() {
  stopTraffic();
  if (!enabled('trafficflow')) return;
  const key = tomtomKey(); if (!key) return;
  const url = () => `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?key=${encodeURIComponent(key)}&tileSize=256&t=${Math.floor(Date.now() / 120000)}`;
  trafficLayer = L.tileLayer(url(), { opacity: 0.85, maxZoom: 20, maxNativeZoom: 18, minZoom: 6, zIndex: 6, updateWhenIdle: false,
    attribution: 'Verkehr: <a href="https://www.tomtom.com">TomTom</a>' }).addTo(map);
  trafficLayer.on('tileerror', () => setStatus('trafficflow', 'Verkehrsfluss: Kacheln nicht ladbar (Schlüssel prüfen)', true));
  trafficLayer.on('tileload', () => setStatus('trafficflow', ''));
  counts.trafficflow = null; renderChips();
  freshTraffic = () => { const u = url(); if (!document.hidden && trafficLayer && trafficLayer._url !== u) trafficLayer.setUrl(u); };   // alle 2 Minuten aktuell
  trafficTimer = setInterval(freshTraffic, 120000);
}
function stopTraffic() { clearInterval(trafficTimer); freshTraffic = null; if (trafficLayer) map.removeLayer(trafficLayer); trafficLayer = null; setStatus('trafficflow', ''); }
// Bodenrichtwerte (BORIS der Länder): Kartenbild je Land, Antippen zeigt die Werte an dieser Stelle
let borisWms = null, borisVec = null, borisVecBox = null, borisVecSeq = 0, borisVecAttr = '', borisSeq = 0;
function startBoris() {
  stopBoris();
  if (!enabled('landvalue')) return;
  borisWms = borisLayers(L); // je Land ein Kartenbild (Berlin: null, dort Vektordaten)
  borisVec = L.layerGroup().addTo(map);
  counts.landvalue = null; syncBoris(); renderChips();
}
function stopBoris() {
  for (const l of borisWms || []) if (l) map.removeLayer(l);
  if (borisVec) map.removeLayer(borisVec);
  borisWms = null; borisVec = null; borisVecBox = null; borisVecSeq++;
  if (borisVecAttr) { map.attributionControl.removeAttribution(borisVecAttr); borisVecAttr = ''; }
  setStatus('g:landvalue', '');
}
// Nur die Länder im Bild einblenden: keine Anfragen und keine Quellenangaben für Länder außerhalb
function syncBoris() {
  if (!enabled('landvalue') || !borisWms) return;
  const b = map.getBounds(), here = statesIn({ s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() });
  const ids = new Set(here.map((s) => s.id));
  BORIS_STATES.forEach((s, i) => {
    const l = borisWms[i]; if (!l) return;
    if (ids.has(s.id) && !map.hasLayer(l)) l.addTo(map); else if (!ids.has(s.id) && map.hasLayer(l)) map.removeLayer(l);
  });
  setStatus('g:landvalue', map.getZoom() < BORIS_MIN_ZOOM ? 'Bodenrichtwerte: näher heranzoomen'
    : here.length ? '' : 'Bodenrichtwerte: hier keine offenen Daten (nur Berlin, Brandenburg, Hamburg, Hessen, Mecklenburg-Vorpommern, Niedersachsen, NRW, Sachsen, Thüringen)');
  loadBorisVectors(here.find((s) => s.vector));
}
const brwColor = (v) => v <= 50 ? '#65a30d' : v <= 200 ? '#ca8a04' : v <= 600 ? '#ea580c' : v <= 2000 ? '#dc2626' : v <= 6000 ? '#be185d' : '#7c3aed';
async function loadBorisVectors(s) {
  const attr = s ? 'Bodenrichtwerte: ' + s.lic : '';
  if (attr !== borisVecAttr) { if (borisVecAttr) map.attributionControl.removeAttribution(borisVecAttr); if (attr) map.attributionControl.addAttribution(attr); borisVecAttr = attr; }
  if (!s || map.getZoom() < VECTOR_MIN_ZOOM) { borisVec?.clearLayers(); borisVecBox = null; borisVecSeq++; return; }
  if (borisVecBox && borisVecBox.contains(map.getBounds())) return; // schon geladen
  const box = map.getBounds().pad(0.4), seq = ++borisVecSeq;
  try {
    const zones = await vectorZones(s, { s: box.getSouth(), w: box.getWest(), n: box.getNorth(), e: box.getEast() });
    if (seq !== borisVecSeq || !borisVec) return;
    borisVecBox = box; borisVec.clearLayers();
    const labels = map.getZoom() >= 15;
    for (const z of zones) {
      const c = brwColor(z.value);
      const pg = L.polygon(z.rings, { renderer, color: c, weight: 1.6, opacity: 0.9, fillColor: c, fillOpacity: 0.1, interactive: false }).addTo(borisVec);
      if (labels) L.marker(pg.getBounds().getCenter(), { interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'brw-lbl', html: `<span style="--c:${c}">${esc(z.value.toLocaleString('de-DE'))}</span>`, iconSize: [0, 0] }) }).addTo(borisVec);
    }
  } catch (e) { oops(e); if (seq === borisVecSeq) setStatus('g:landvalue', `Bodenrichtwerte ${s.name}: ${e.message}`, true); }
}
const euro = (v) => v.toLocaleString('de-DE', { minimumFractionDigits: v < 100 && v % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €/m²';
async function showBoris(ll) {
  const seq = ++borisSeq, meta = { type: 'boris', id: seq, layer: 'landvalue' };
  const pin = () => L.circleMarker(ll, { renderer, radius: 8, color: '#fff', weight: 3, fillColor: LAYER_BY_ID.landvalue.color, fillOpacity: 1, interactive: false }).addTo(highlight);
  showDetail('Bodenrichtwert', '<div class="muted" style="padding:8px 0"><span class="spinner"></span>Wird beim Gutachterausschuss abgefragt …</div>', meta);
  pin();
  let r;
  try { r = await borisAt(ll.lat, ll.lng, map.getZoom()); } catch (e) { oops(e);
    if (seq === borisSeq && openDetail?.type === 'boris') { showDetail('Bodenrichtwert', `<div class="muted">Abfrage fehlgeschlagen: ${esc(e.message)}</div>`, meta); pin(); }
    return;
  }
  if (seq !== borisSeq || openDetail?.type !== 'boris') return;
  const src = r.state ? `<div class="src">Quelle: ${esc(r.state.lic)}</div>` : '';
  if (!r.entries.length) {
    showDetail('Bodenrichtwert', `<div class="muted">An dieser Stelle ist kein Bodenrichtwert eingetragen (z. B. Straße, Gewässer oder Fläche ohne Richtwertzone).</div>${src}`, meta); pin(); return;
  }
  const [e0, ...more] = r.entries;
  let h = `<div class="kind">${ic('landmark', 'ic sm')} ${esc([r.state.name, e0.place].filter(Boolean).join(' · '))}</div>`;
  h += `<div class="brw-big">${esc(euro(e0.value))}</div>`;
  if (e0.use) h += `<div class="brw-use">${esc(e0.use)}</div>`;
  h += '<table class="kv">' + row('Lage', esc(e0.zone)) + row('Stichtag', esc(e0.date)) + row('Entwicklungszustand', esc(e0.dev))
    + e0.extra.map(([k, v]) => row(k, esc(v))).join('') + row('Gutachterausschuss', esc(e0.ga)) + '</table>';
  if (more.length) {
    h += '<div class="section">Weitere Richtwerte hier</div><div class="brw-list">'
      + more.map((e) => `<div><b>${esc(euro(e.value))}</b><span>${esc([e.use, e.zone !== e0.zone ? e.zone : ''].filter(Boolean).join(' · ') || e.dev)}</span></div>`).join('') + '</div>';
  }
  h += '<p class="muted small">Bodenrichtwerte sind durchschnittliche Lagewerte für Grundstücke ohne Gebäude – kein Verkehrswert eines einzelnen Grundstücks.</p>';
  h += `<div class="btn-row">${e0.doc ? `<button class="btn primary" data-ext="${esc(e0.doc)}">Erläuterungen</button>` : ''}<button class="btn" data-ext="${esc(r.state.portal)}">Offizielles Portal</button></div>`;
  showDetail(e0.zone || e0.place || 'Bodenrichtwert', h + src, meta);
  pin();
}
function stopRadar() { clearInterval(radarTimer); map.off('moveend', pickRadar); dropWorldRadar(); rain?.drop(); rainBadAt = 0; setStatus('radar', ''); }

// ---------------------------------------------------------------------------
// Meine Fotos (Konnektor zur Galerie des Geräts)
let photos = [];
let photosLoaded = false, photoScanning = false;
const photoUrl = (id, size = 'thumb') => `https://appassets.androidplatform.net/photo/${size}/${id}`;
window.__photoUrl = photoUrl;

function photoRange() {
  const f = S().photoFilter;
  let from = f.from ? new Date(f.from + 'T00:00:00').getTime() : 0;
  let to = f.to ? new Date(f.to + 'T23:59:59.999').getTime() : 8.64e15;
  if (!Number.isFinite(from)) from = 0;
  if (!Number.isFinite(to)) to = 8.64e15;
  // Von/Bis vertauscht eingegeben: trotzdem den gemeinten Zeitraum zeigen
  if (from > to) [from, to] = [new Date(f.to + 'T00:00:00').getTime(), new Date(f.from + 'T23:59:59.999').getTime()];
  return { from, to };
}

async function loadPhotos(force = false) {
  if (!enabled('photos')) return;
  if (!nativeHas('photosScan')) { setStatus('photos', 'Meine Fotos: nur in der Android-App verfügbar', true); return; }
  const perm = nativeSync('photosPermission');
  if (perm !== 'granted' && perm !== 'partial') {
    setStatus('photos', 'Meine Fotos: Zugriff unter Einstellungen → Konnektoren erlauben', true);
    return;
  }
  if (photosLoaded && !force) { renderPhotos(); return; }
  if (photoScanning) return; // läuft schon
  photoScanning = true;
  setStatus('photos', 'Lese GPS-Daten der Fotos …');
  try {
    const json = await nativeCall('photosScan');
    const raw = JSON.parse(json || '[]');
    // Nur vollständige Einträge (Zahlen-ID, gültige Position und Zeit)
    photos = (Array.isArray(raw) ? raw : []).filter((p) => p && /^\d+$/.test(String(p.id)) && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Number.isFinite(p.t));
    photosLoaded = true;
    const locBlocked = nativeHas('photosLocation') && !nativeSync('photosLocation');
    if (enabled('photos')) setStatus('photos', photos.length ? '' : locBlocked
      ? 'Meine Fotos: Android gibt die GPS-Daten nicht frei. Unter Konnektoren → „Zugriff erlauben“ auch den Fotostandort erlauben.'
      : 'Meine Fotos: keine Fotos mit GPS-Daten gefunden', locBlocked);
    renderPhotos();
  } catch (e) { oops(e); if (enabled('photos')) setStatus('photos', 'Meine Fotos: ' + e.message, true); }
  finally { photoScanning = false; }
}
window.__umsichtPhotosProgress = (done, total) => { if (enabled('photos')) setStatus('photos', `Lese GPS-Daten der Fotos … ${done}/${total}`); };

function filteredPhotos() {
  const { from, to } = photoRange();
  return photos.filter((p) => p.t >= from && p.t <= to);
}

const photoMarkers = new Map();   // Stapel → Marker; beim Verschieben bleiben die sichtbaren stehen (kein Flackern, kein Neuladen)
function renderPhotos() {
  if (!enabled('photos')) { groups.photos.clearLayers(); photoMarkers.clear(); counts.photos = 0; return; }
  const list = filteredPhotos();
  counts.photos = list.length;
  // Fotos, die auf dem Bildschirm dicht beieinander liegen, zu Stapeln zusammenfassen
  const cell = 56, z = map.getZoom();
  const cells = new Map();
  const vb = map.getBounds().pad(0.3); // nur sichtbarer Ausschnitt: sonst tausende Marker und Vorschaubilder
  for (const p of list) {
    if (!vb.contains([p.lat, p.lon])) continue;
    const pt = map.project([p.lat, p.lon], z);
    const k = Math.floor(pt.x / cell) + ':' + Math.floor(pt.y / cell);
    const c = cells.get(k) || [];
    c.push(p); cells.set(k, c);
  }
  const keep = new Set();
  for (const [cellKey, c] of cells) {
    c.sort((a, b) => b.t - a.t);
    const p = c[0], mk = `${z}|${cellKey}|${c.map((x) => x.id).join(',')}`;
    keep.add(mk);
    if (photoMarkers.has(mk)) continue;
    const html = `<div class="photo-pin"><img src="${esc(photoUrl(p.id))}" loading="lazy" alt="">${c.length > 1 ? `<b>${c.length}</b>` : ''}</div>`;
    const m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html, iconSize: [48, 48], iconAnchor: [24, 24] }), zIndexOffset: 500 });
    m.on('click', () => {
      if (c.length > 1 && z < 18) {
        const b = L.latLngBounds(c.map((x) => [x.lat, x.lon]));
        if (b.getNorthEast().equals(b.getSouthWest(), 1e-5)) showPhotos(c); else map.fitBounds(b.pad(0.3), { maxZoom: 19 });
      } else showPhotos(c);
    });
    groups.photos.addLayer(m); photoMarkers.set(mk, m);
  }
  for (const [k, m] of photoMarkers) if (!keep.has(k)) { groups.photos.removeLayer(m); photoMarkers.delete(k); }
  renderChips();
}

function showPhotos(list) {
  const fmt = (t) => new Date(t).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const first = list[0];
  let h = `<div class="kind">${ic('image', 'ic sm')} ${list.length > 1 ? `${list.length} Fotos an diesem Ort` : 'Foto'}</div>`;
  h += `<div class="photo-grid">${list.slice(0, 60).map((p) => `<button data-photo="${esc(p.id)}"><img src="${esc(photoUrl(p.id))}" loading="lazy" alt=""><span>${new Date(p.t).toLocaleDateString('de-DE')}</span></button>`).join('')}</div>`;
  if (list.length > 60) h += `<div class="muted">… und ${list.length - 60} weitere</div>`;
  h += '<table class="kv">';
  h += row('Aufgenommen', esc(list.length > 1 ? `${fmt(list[list.length - 1].t)} – ${fmt(first.t)}` : fmt(first.t)));
  h += row('Position', `${first.lat.toFixed(5)}, ${first.lon.toFixed(5)}`);
  if (list.length === 1) h += row('Datei', esc(first.name));
  h += '</table><div class="src">Quelle: Fotos auf diesem Gerät (GPS aus den EXIF-Daten). Nichts wird hochgeladen.</div>';
  showDetail(list.length > 1 ? 'Fotos' : (first.name || 'Foto'), h, { type: 'photos', id: first.id, layer: 'photos' });
  $('#detailBody').querySelectorAll('[data-photo]').forEach((b) => b.onclick = () => nativeSync('photosOpen', b.dataset.photo));
}

// ---------------------------------------------------------------------------
// Eigene Quellen (GeoJSON/GPX/KML/CSV per Link oder Datei)
const customData = new Map();
const SRC_KEY = (id) => 'umsicht.src.' + id;
const customOn = (id) => !!S().custom[id];

async function loadCustom(src) {
  if (!customOn(src.id)) return;
  try {
    const data = src.url ? null : localStorage.getItem(SRC_KEY(src.id));
    const gj = await fetchCustomSource({ ...src, data });
    if (!customOn(src.id)) return;   // inzwischen ausgeschaltet oder gelöscht
    customData.set(src.id, gj);
    setStatus('c:' + src.id, gj.truncated ? `${src.name}: nur die ersten 20.000 Objekte angezeigt` : '');
    renderCustom(src);
  } catch (e) { oops(e); if (customOn(src.id)) setStatus('c:' + src.id, `${src.name}: ${e.message}`, true); }
}

function renderCustom(src) {
  let grp = customGroups.get(src.id);
  if (!grp) { grp = L.layerGroup(); if (!symbolsHidden) grp.addTo(map); customGroups.set(src.id, grp); }
  grp.clearLayers();
  if (!customOn(src.id)) return;
  const gj = customData.get(src.id);
  if (!gj) return;
  L.geoJSON(gj, {
    style: () => ({ color: src.color, weight: 4, opacity: 0.85, fillOpacity: 0.15, renderer }),
    pointToLayer: (f, ll) => new IconMarker(ll, { renderer, size: SYM, glyph: src.glyph, color: src.color }),
    onEachFeature: (f, layer) => layer.on('click', (ev) => { L.DomEvent.stop(ev); showCustomFeature(src, f); }),
  }).addTo(grp);
}

function showCustomFeature(src, f) {
  const p = f.properties || {};
  const name = p.name || p.title || p.Name || src.name;
  let h = `<div class="kind">${ic(src.glyph, 'ic sm')} ${esc(src.name)}</div><table class="kv">`;
  for (const [k, v] of Object.entries(p)) {
    if (v == null || v === '' || typeof v === 'object') continue;
    const s = String(v);
    h += row(k, /^https?:\/\//.test(s) ? link(s, s.replace(/^https?:\/\//, '').slice(0, 40)) : esc(s));
  }
  h += '</table>';
  if (f.geometry?.type === 'Point') {
    const lon = +f.geometry.coordinates?.[0], lat = +f.geometry.coordinates?.[1];
    if (isFinite(lat) && isFinite(lon)) h += `<div class="btn-row">${routeBtns(name, lat, lon)}${shareBtn(name, lat, lon)}${mapBtns(name, lat, lon)}</div>`;
  }
  h += `<div class="src">Quelle: ${esc(src.url ? src.url : 'Importierte Datei')}</div>`;
  showDetail(String(name), h, { type: 'custom', id: src.id });
}

// ---------------------------------------------------------------------------
// Bewegung der Karte → Daten nachladen
let moveT, mapMoving = false;
map.on('movestart zoomstart', () => { mapMoving = true; });
map.on('moveend', () => whenSettled('move', onMoveEnd));
function onMoveEnd() {
  mapMoving = false;
  syncBoris();
  if (vehicles.length) drawVehicles();
  clearTimeout(moveT);
  moveT = setTimeout(() => {
    loadPlaces();
    if (active('flights')) loadFlights();
    if (active('vehicles')) loadVehicles();
    for (const id of Object.keys(GENERIC)) if (enabled(id)) loadGeneric(id);
    if (active('ships')) { shipStream.updateBbox(shipView()); renderShips(shipStream.ships); }
    if (enabled('photos')) renderPhotos();
  }, 120); // nur kurz bündeln (Zoom-Animation), sonst sofort laden
}

// Wieder online: alles nachladen
window.addEventListener('online', () => { if (document.hidden) placesRetryDue = true; else $('#btnRefresh').click(); });   // im Hintergrund erst bei der Rückkehr

let shipPauseT = null, shipsPaused = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    // Schiffs-Livestream im Hintergrund nach 30 s trennen (Akku, Datenvolumen)
    clearTimeout(shipPauseT);
    shipPauseT = setTimeout(() => { if (document.hidden && active('ships')) { shipsPaused = true; shipStream.pause(); } }, 30000);
    return;
  }
  clearTimeout(shipPauseT);
  if (shipsPaused) { shipsPaused = false; if (active('ships')) shipStream.resume(shipView()); }
  if (S().baseMap === 'nasa') applyBaseMap();   // neuer Tag, neues Bild
  freshOverlays(); freshGeneric(); freshTraffic?.(); if (enabled('radar')) pickRadar();
  if (active('flights')) loadFlights();
  if (active('vehicles')) loadVehicles();
  if (placesRetryDue) loadPlaces(true);
});

// ---------------------------------------------------------------------------
// Ebenen ein-/ausschalten
const SOLO_START = { flights: () => startFlights(), vehicles: () => startVehicles(), ships: () => startShips() };
const SOLO_STOP = { flights: () => stopFlights(), vehicles: () => stopVehicles(), ships: () => stopShips() };
const SOLO_DRAW = { flights: () => renderFlights(), vehicles: () => drawVehicles(), ships: () => renderShips(shipStream.ships) };
/** Ebene ist aus: nur dieses eine Objekt zeigen statt die ganze Ebene einzuschalten. */
function soloAdd(layer, key) {
  if (!solo[layer] || enabled(layer)) return;
  const first = !solo[layer].size;
  solo[layer].add(String(key));
  if (first) { SOLO_START[layer](); toast(`Nur dieses Objekt wird gezeigt – ${LAYER_BY_ID[layer].name} bleiben aus`); } else SOLO_DRAW[layer]();
  renderChips();
}
function soloDrop(layer, key) {
  if (!solo[layer]?.delete(String(key))) return;
  if (!solo[layer].size && !enabled(layer)) SOLO_STOP[layer](); else SOLO_DRAW[layer]();
  renderChips();
}
function soloClear(layer) {
  solo[layer].clear();
  if (!enabled(layer)) SOLO_STOP[layer]();
  renderChips();
}
// Mehrere Ebenen auf einmal (Profil, Gruppe): Leiste, Liste und Orte erst am Ende einmal zeichnen statt nach jeder Ebene
let bulk = 0, bulkPlaces = false;
const layerUi = () => { if (bulk) return; renderChips(); if ($('#layerSheet').classList.contains('open')) renderLayerList(); };   // geschlossen: Die Liste entsteht beim Öffnen neu
function inBulk(fn) {
  bulk++; try { fn(); } finally { if (!--bulk && bulkPlaces) { bulkPlaces = false; if (!layersDirty) renderPlaces(); } }
}
function setLayer(id, on, fromProfile = false) {
  solo[id]?.clear();
  settings.set({ layers: { [id]: on } });
  if (!fromProfile) inProfile('layers', id, on);
  if (LAYER_BY_ID[id].osm) osmLayersChanged(on);
  if (id === 'flights') on ? startFlights() : stopFlights();
  if (id === 'vehicles') on ? startVehicles() : stopVehicles();
  if (id === 'ships') on ? startShips(!fromProfile) : stopShips();
  if (id === 'radar') on ? startRadar() : stopRadar();
  if (id === 'landvalue') on ? startBoris() : stopBoris();
  if (id === 'trafficflow') on ? startTraffic() : stopTraffic();
  if (id === 'photos') { if (on) loadPhotos(); else { renderPhotos(); setStatus('photos', ''); } }
  if (GENERIC[id]) on ? startGeneric(id) : stopGeneric(id);
  if (!on && (id === 'chargers' || id === 'parklive' || id === 'windycams') && places.length) { if (bulk) bulkPlaces = true; else renderPlaces(); }   // zugehörige OSM-Orte wieder zeigen
  if (!on && FAV_LIVE[id]) favs.draw();   // Favoriten, die dort ihren Stern hatten
  layerUi();
}
// Ganze Gruppe ein/aus: beim Ausschalten merken, was an war, und genau das wieder einschalten
const GMEM_KEY = 'allmaps.groupMem.v1';
function groupMem() { try { const m = JSON.parse(localStorage.getItem(GMEM_KEY)); return m && typeof m === 'object' ? m : {}; } catch ($e) { oops($e); return {}; } }
function saveGroupMem(m) { try { localStorage.setItem(GMEM_KEY, JSON.stringify(m)); } catch ($e) { oops($e); /* voll */ } }
function setGroup(gid, on) {
  const ls = LAYERS.filter((l) => l.group === gid);
  const cs = gid === 'own' ? S().customSources : [];
  const mem = groupMem();
  if (!on) {
    mem[gid] = { l: ls.filter((l) => enabled(l.id)).map((l) => l.id), c: cs.filter((c) => customOn(c.id)).map((c) => c.id) };
    saveGroupMem(mem);
    inBulk(() => { ls.filter((l) => enabled(l.id)).forEach((l) => setLayer(l.id, false)); cs.filter((c) => customOn(c.id)).forEach((c) => setCustom(c.id, false)); });
  } else {
    const m = mem[gid];
    const ids = m?.l?.length || m?.c?.length ? m.l || [] : ls.filter((l) => l.id !== 'photos').map((l) => l.id);   // Fotos brauchen eine Erlaubnis
    inBulk(() => { ids.filter((id) => LAYER_BY_ID[id]?.group === gid && !enabled(id)).forEach((id) => setLayer(id, true)); (m?.c || []).filter((id) => cs.some((c) => c.id === id) && !customOn(id)).forEach((id) => setCustom(id, true)); });
  }
  renderChips(); keepDetailsOpen(() => renderLayerList());
}
function setCustom(id, on, fromProfile = false) {
  settings.set({ custom: { [id]: on } });
  if (!fromProfile) inProfile('custom', id, on);
  const src = S().customSources.find((s) => s.id === id);
  if (src) { if (on) loadCustom(src); else { renderCustom(src); setStatus('c:' + id, ''); } }
  layerUi();
}

// Schnellleiste: nur eingeschaltete Ebenen + Knopf für alle Ebenen
let chipsKey = '';
function renderChips() {
  const on = LAYERS.filter((l) => enabled(l.id));
  const cs = S().customSources.filter((s) => customOn(s.id));
  const box = $('#chips');
  // Gleiche Chips wie zuvor: nur die Zahlen ändern (DOM nicht ersetzen – sonst gehen Tipps während der Aktualisierung verloren)
  const ov = Object.keys(OVERLAYS).filter((k) => S().overlays[k]);
  const so = Object.keys(solo).filter((k) => !enabled(k) && solo[k].size);
  const key = on.map((l) => l.id).join(',') + '|' + cs.map((s) => s.id + s.name + s.color + s.glyph).join(',') + '|' + ov.join(',') + '|' + so.map((k) => k + solo[k].size).join(',') + '|' + (hitSet ? hitSet.name + hitSet.n : '');
  if (key === chipsKey && box.children.length) {
    for (const l of on) {
      const chip = box.querySelector(`[data-layer="${l.id}"]`);
      if (!chip) continue;
      let n = chip.querySelector('.n');
      if (counts[l.id]) {
        if (!n) { n = document.createElement('span'); n.className = 'n'; chip.querySelector('.ic.x').before(n); }
        if (n.textContent !== String(counts[l.id])) n.textContent = counts[l.id];
      } else if (n) n.remove();
    }
    return;
  }
  chipsKey = key;
  box.innerHTML = `<button class="chip add" data-open-layers>${ic('layers', 'ic g')} Ebenen <span class="n">${on.length + cs.length}</span></button>` +
    (hitSet ? `<button class="chip on" data-hits style="--c:${hitColor({ tone: 'mark' })}" aria-label="Suchtreffer ausblenden">${ic('search', 'ic g')}${esc(hitSet.name)}<span class="n">${hitSet.n}</span>${ic('x', 'ic x')}</button>` : '') +
    on.map((l) => {
      const n = counts[l.id] ? `<span class="n">${counts[l.id]}</span>` : '';
      return `<button class="chip on" data-layer="${l.id}" style="--c:${l.color}">${ic(l.glyph, 'ic g')}${esc(l.name)}${n}${ic('x', 'ic x')}</button>`;
    }).join('') +
    cs.map((s) => `<button class="chip on" data-custom="${s.id}" style="--c:${s.color}">${ic(s.glyph, 'ic g')}${esc(s.name)}${ic('x', 'ic x')}</button>`).join('') +
    so.map((k) => { const l = LAYER_BY_ID[k]; return `<button class="chip on" data-solo="${k}" style="--c:${l.color}">${ic('star', 'ic g')}${esc(l.name)}: nur ${solo[k].size === 1 ? 'eins' : solo[k].size}${ic('x', 'ic x')}</button>`; }).join('') +
    ov.map((k) => `<button class="chip on ovl" data-ovlchip="${k}" style="--c:#0ea5e9">${ic(OVERLAYS[k].glyph, 'ic g')}${esc(OVERLAYS[k].name)}${ic('x', 'ic x')}</button>`).join('');
}
$('#chips').addEventListener('click', (e) => {
  if (e.target.closest('[data-open-layers]')) { openPanel('layerSheet'); return; }
  if (e.target.closest('[data-hits]')) { clearHits(); return; }
  const sc = e.target.closest('[data-solo]');
  if (sc) { soloClear(sc.dataset.solo); toast('Ausgeblendet'); return; }
  const o = e.target.closest('[data-ovlchip]');
  if (o) { setOverlay(o.dataset.ovlchip, false); toast(`${OVERLAYS[o.dataset.ovlchip].name} ausgeblendet`); return; }
  const b = e.target.closest('[data-layer]');
  if (b) { setLayer(b.dataset.layer, false); toast(`${LAYER_BY_ID[b.dataset.layer].name} ausgeblendet`); return; }
  const c = e.target.closest('[data-custom]');
  if (c) setCustom(c.dataset.custom, false);
});

const sw = (attrs, checked) => `<label class="switch"><input type="checkbox" ${attrs} ${checked ? 'checked' : ''}><span></span></label>`;

// ---------------------------------------------------------------------------
// Profile: gespeicherte Ebenen-Auswahl mit eigenem Namen und Symbol
const PROFILE_GLYPHS = ['map', 'star', 'plane', 'train-front', 'ship', 'cctv', 'shopping-bag', 'utensils-crossed', 'cloud-sun', 'heart-pulse', 'binoculars', 'car', 'bike', 'landmark', 'tent', 'activity'];
function allProfiles() {
  const ps = S().profiles;
  const def = ps.find((p) => p.id === 'default') || { id: 'default', name: 'Standard', glyph: 'map', layers: { ...S().layers }, custom: { ...S().custom } };
  return [def, ps.find((p) => p.id === CAR) || carProfile(), ...ps.filter((p) => p.id !== 'default' && p.id !== CAR)];
}
// Zählen die ohne Profil von Hand eingeschalteten Ebenen (loose)? Ja ohne Profil – und wenn „Autofahren“ während der Fahrt nur dazugekommen ist
function withLoose(ids) { return !ids.length || (!S().carOnly && ids.join() === CAR && drive.before()?.length === 0); }
// Aktuelle Ebenen im Profil merken, wenn nur eines an ist (ohne Profil: für sich, damit sie nach einer Autofahrt wieder da sind)
function storeActiveProfile() {
  const cur = S().activeProfile, ids = S().activeProfiles; if (ids.length > 1) return;
  if (!ids.length) { settings.set({ loose: [...LAYERS.filter((l) => enabled(l.id)).map((l) => l.id), ...S().customSources.filter((c) => customOn(c.id)).map((c) => 'c:' + c.id)] }); return; }
  const loose = withLoose(ids) ? S().loose : [], own = (p, kind) => Object.fromEntries(Object.entries(S()[kind]).map(([k, v]) => [k, v && (!!p[kind][k] || !loose.includes(kind === 'custom' ? 'c:' + k : k))]));
  settings.set({ profiles: allProfiles().map((p) => (p.id === cur ? { ...p, layers: own(p, 'layers'), custom: own(p, 'custom') } : p)), ...(loose.length ? { loose: loose.filter((k) => (k.startsWith('c:') ? customOn(k.slice(2)) : enabled(k))) } : {}) });
}
// Von Hand geschaltete Ebene merken: neu eingeschaltet im zuletzt gewählten Profil, ausgeschaltet in allen, die an sind
function inProfile(kind, id, on) {
  const ids = S().activeProfiles, main = S().activeProfile;
  if (ids.length < 2) { storeActiveProfile(); return; }
  settings.set({ profiles: allProfiles().map((p) => (on ? p.id === main : ids.includes(p.id)) ? { ...p, [kind]: { ...p[kind], [id]: on } } : p) });
}
/** Ebenen mehrerer Profile zusammen; ohne Profil die von Hand eingeschalteten */
function unionOf(ids) {
  const ps = allProfiles().filter((p) => ids.includes(p.id)), loose = withLoose(ids) ? S().loose : [], any = (kind, k) => ps.some((p) => p[kind][k]) || loose.includes(kind === 'custom' ? 'c:' + k : k);
  return { layers: Object.fromEntries(LAYERS.map((l) => [l.id, any('layers', l.id)])), custom: Object.fromEntries(S().customSources.map((c) => [c.id, any('custom', c.id)])) };
}
function applyProfiles() {
  const u = unionOf(S().activeProfiles);
  inBulk(() => {
    for (const l of LAYERS) if (enabled(l.id) !== u.layers[l.id]) setLayer(l.id, u.layers[l.id], true);
    for (const c of S().customSources) if (customOn(c.id) !== u.custom[c.id]) setCustom(c.id, u.custom[c.id], true);
  });
  layerUi();
}
// Diese Profile einschalten, alle anderen aus; leer = alle aus. by: 'drive' = Autofahrt beginnt, 'back' = Autofahrt zu Ende (sonst von Hand); prev: was nach der Fahrt wieder gelten soll
function activate(ids, by = '', prev = null) {
  storeActiveProfile();
  const all = allProfiles(), was = S().activeProfiles; ids = [...new Set(ids)].filter((id) => all.some((p) => p.id === id));
  if (ids.join() === was.join()) return;
  const car = ids.includes(CAR), carWas = was.includes(CAR);
  if (!ids.length && by !== 'back') { const mem = groupMem(); mem.profiles = { l: was, v: carWas ? drive.before() : null }; saveGroupMem(mem); }   // für „wieder an“
  if (carWas && !car) drive.leave();
  settings.set({ profiles: all, activeProfiles: ids, activeProfile: ids.at(-1) || '', ...(ids.length || by === 'back' ? {} : { loose: [] }) });
  if (car && !carWas) drive.enter(prev || was, by);
  applyProfiles();
  if (by === 'drive') toast('Profil „Autofahren“ ist an');
}
/** Ein Profil an- oder abwählen; die anderen bleiben, wie sie sind */
function toggleProfile(id) {
  const ids = S().activeProfiles, name = allProfiles().find((p) => p.id === id)?.name; if (!name) return;
  const off = ids.includes(id);
  activate(off ? ids.filter((x) => x !== id) : [...ids, id]);
  const n = S().activeProfiles.length; toast(off ? `Profil „${name}“ ist aus${n ? '' : ' · kein Profil mehr an'}` : n > 1 ? `Profil „${name}“ ist dazu an · ${n} Profile zusammen` : `Profil „${name}“ ist an`);
}
/** Alle Profile aus bzw. genau die wieder an, die es zuletzt waren */
function toggleAllProfiles(on) {
  if (!on) { activate([]); toast('Alle Profile sind aus'); return; }
  const all = allProfiles(), known = (l) => (Array.isArray(l) ? l.filter((id) => all.some((p) => p.id === id)) : null), m = groupMem().profiles, v = known(m?.v);
  // Während einer Autofahrt ausgeschaltet: solange sie läuft wieder „Autofahren“, danach das, was vor der Fahrt an war
  if (v && routing.running()) activate(known(m.l), 'drive', v); else { const ids = v || known(m?.l) || []; activate(ids.length ? ids : ['default']); }
  const n = S().activeProfiles.length; toast(n > 1 ? `${n} Profile sind wieder an` : `Profil „${allProfiles().find((p) => p.id === S().activeProfile)?.name}“ ist wieder an`);
}
function profileBarHtml() {
  const ids = S().activeProfiles, ps = allProfiles(), name = (id) => esc(ps.find((p) => p.id === id)?.name || 'Standard'), car = ps.find((p) => p.id === CAR);
  const on = LAYERS.filter((l) => car.layers[l.id]).map((l) => l.name).concat(S().customSources.filter((c) => car.custom[c.id]).map((c) => c.name)), list = on.slice(0, 4).join(', ') + (on.length > 4 ? ` und ${on.length - 4} weitere` : '');
  return `<div class="group-title gsw"><span>Profile</span>${sw('data-profile-all aria-label="Profile: alle aus oder die letzten wieder an"', ids.length > 0)}</div><div class="profiles">${ps.map((p) => { const a = ids.includes(p.id);
    return `<button class="profile${a ? ' on' : ''}" data-profile="${esc(p.id)}" aria-pressed="${a}">${a ? `<i class="pon">${ic('check')}</i>` : ''}${ic(p.glyph)}<span>${esc(p.name)}</span></button>`; }).join('')}
    <button class="profile add" data-profile-new>${ic('plus')}<span>Neu</span></button></div>
    <div class="muted prof-note">${ids.length > 1 ? `${ids.length} Profile sind zusammen an. Was du unten einschaltest, merkt sich „${name(S().activeProfile)}“. Der Schalter oben macht alle aus.` : ids.length ? 'Antippen schaltet ein Profil an oder aus, auch mehrere gleichzeitig. Der Schalter oben macht alle aus.' : 'Kein Profil ist an. Was du unten einschaltest, bleibt an, bis du ein Profil antippst.'}</div>
    <div class="btn-row prof-edit">${ids.filter((id) => id !== CAR).map((id) => `<button class="btn ghost" data-profile-edit="${esc(id)}">${ic('pencil', 'ic sm')} „${name(id)}“ bearbeiten</button>`).join('')}</div>
    <div class="list"><button class="row car-card" data-profile-edit="${CAR}" style="--c:#38bdf8"><div class="ico">${ic('car')}</div><div class="txt"><b>Ebenen beim Autofahren</b><small>${on.length ? esc(list) : 'Noch keine Ebene gewählt'}</small><small>${ids.includes(CAR) ? 'Gerade an' : S().carAuto ? 'Gehen mit jeder Autofahrt von selbst an' : 'Nur von Hand (Profil „Autofahren“ antippen)'}</small></div>${ic('chevron-right', 'ic sm')}</button></div>`;
}
function editProfile(id) {
  if (id === CAR) { drive.edit(); return; }
  const p = allProfiles().find((x) => x.id === id); if (!p) return;
  let glyph = p.glyph;
  const h = `<div class="field"><label>Name</label><input type="text" id="profName" maxlength="40" value="${esc(p.name)}"></div>
    <div class="field"><label>Symbol</label><div class="glyphs">${PROFILE_GLYPHS.map((g) => `<button class="glyph${g === glyph ? ' on' : ''}" data-g="${g}">${ic(g)}</button>`).join('')}</div></div>
    <p class="muted">Die Ebenen des Profils stellst du einfach in der Ebenenliste ein, während das Profil an ist – sie werden automatisch gespeichert. Sind mehrere Profile an, kommt eine neu eingeschaltete Ebene in das zuletzt angetippte.</p>
    <div class="btn-row"><button class="btn primary" id="profSave">Speichern</button>${p.id !== 'default' ? '<button class="btn" id="profDel">Profil löschen</button>' : ''}</div>`;
  showDetail('Profil bearbeiten', h, { type: 'profile', id });
  const body = $('#detailBody');
  body.querySelectorAll('[data-g]').forEach((b) => b.onclick = () => {
    glyph = b.dataset.g; body.querySelectorAll('[data-g]').forEach((x) => x.classList.toggle('on', x === b));
  });
  $('#profSave').onclick = () => {
    const name = $('#profName').value.trim().slice(0, 40) || 'Profil';
    settings.set({ profiles: allProfiles().map((x) => (x.id === id ? { ...x, name, glyph } : x)) });
    closePanelId('detailSheet'); renderLayerList();
  };
  const del = document.getElementById('profDel');
  if (del) del.onclick = () => {
    if (S().activeProfiles.includes(id)) { const rest = S().activeProfiles.filter((x) => x !== id); activate(rest.length ? rest : ['default']); }
    settings.set({ profiles: allProfiles().filter((x) => x.id !== id) });
    closePanelId('detailSheet'); renderLayerList(); toast('Profil gelöscht');
  };
}
function newProfile() {
  storeActiveProfile();
  const id = 'p' + Date.now().toString(36);
  const n = allProfiles().length;
  // Neues Profil startet mit der aktuellen Auswahl
  settings.set({ profiles: [...allProfiles(), { id, name: `Profil ${n}`, glyph: PROFILE_GLYPHS[n % PROFILE_GLYPHS.length], layers: { ...S().layers }, custom: { ...S().custom } }] });
  activate([id]);
  editProfile(id);
}

function renderLayerList() {
  const prevOvl = document.querySelector('#layerList [data-ovlgroup]');
  const openOvl = prevOvl ? prevOvl.open : ovlCount() > 0; // beim ersten Öffnen aufgeklappt, wenn etwas an ist
  let h = profileBarHtml();
  // Karten-Ebenen von OpenStreetMap: gut sichtbar oben, mit Liste der eingeschalteten
  const onOvl = Object.keys(OVERLAYS).filter((k) => S().overlays[k]);
  h += `<details class="ovl-card"${openOvl ? ' open' : ''} data-ovlgroup><summary>
      <span class="ovl-ico">${ic('map')}</span>
      <span class="ovl-txt"><b>Karten-Ebenen</b><small>${onOvl.length ? `${onOvl.length} an: ${esc(onOvl.map((k) => OVERLAYS[k].name).join(', '))}` : 'Gleise, Wanderwege, Gewitter, Lärm, Naturschutz, Grundstücke …'}</small></span>
      <span class="ovl-n${onOvl.length ? ' on' : ''}">${onOvl.length ? onOvl.length + ' an' : 'aus'}</span>${sw('data-ovlall aria-label="Alle Karten-Ebenen ein oder aus"', onOvl.length > 0)}</summary>
    <div class="list">${overlayRows('data-ovl')}</div>
    </details>`;
  h += `<div class="group-title">Kartenansicht</div><div class="list">
    <div class="row"><div class="ico">${ic('clock')}</div><div class="txt"><b>Geschlossene ausblenden</b><small>Orte, die laut Öffnungszeiten gerade zu haben</small></div>${sw('data-opt="hideClosed"', S().hideClosed)}</div>
    <div class="row"><div class="ico">${ic('building-2')}</div><div class="txt"><b>Innenpläne anbieten</b><small>Knopf auf der Karte, wenn es für ein Einkaufszentrum oder einen Hauptbahnhof einen Plan gibt</small></div>${sw('data-opt="indoorOffer"', S().indoorOffer)}</div>
  </div>`;
  if (S().watches.length) {
    h += `<div class="list"><div class="row" style="--c:#f59e0b"><div class="ico">${ic('bell')}</div>
      <div class="txt"><b>Beobachtungskreise</b><small>${S().watches.length} Kreis${S().watches.length > 1 ? 'e' : ''} auf der Karte zeigen (Aufzeichnung läuft auch ausgeblendet)</small></div>
      ${sw('data-watchshow="1"', S().watchShow)}</div></div>`;
  }
  for (const g of GROUPS) {
    const ls = LAYERS.filter((x) => x.group === g.id);
    const gOn = ls.some((l) => enabled(l.id)) || (g.id === 'own' && S().customSources.some((c) => customOn(c.id)));
    h += `<div class="group-title gsw"><span>${esc(g.name)}</span>${sw(`data-group="${g.id}" aria-label="${esc(g.name)}: alle ein oder aus"`, gOn)}</div><div class="list">`;
    for (const l of ls) {
      const n = enabled(l.id) && counts[l.id] ? ` · ${counts[l.id]} sichtbar` : '';
      h += `<div class="row" style="--c:${l.color}"><div class="ico">${ic(l.glyph)}</div>
        <div class="txt"><b>${esc(l.name)}${l.live ? '<span class="live-tag">LIVE</span>' : ''}</b><small>${esc(l.desc || 'OpenStreetMap')}${n}</small>${enabled(l.id) ? legHtml(l.leg, l) : ''}</div>
        ${sw(`data-layer="${l.id}"`, enabled(l.id))}</div>`;
      if (l.id === 'photos' && enabled('photos')) h += photoFilterHtml();
      if (l.id === 'flights' && enabled('flights')) h += sourcesHtml('Flugzeuge', Object.entries(FLIGHT_SOURCES).map(([k, f]) => [`data-lsrc-f="${k}"`, f.name, f.note, !!S().flightSources[k]]),
        'Gleiche Flugzeuge aus mehreren Quellen werden über die ICAO-Adresse zusammengeführt (neueste Position gilt).');
      if (l.id === 'flights' && enabled('flights')) h += `<label class="srcrow"><input type="checkbox" data-fblue${S().flightsBlueOnly ? ' checked' : ''}><span><b>Nur Rettung, Polizei & Feuerwehr</b><small>Hubschrauber und Flugzeuge mit Blaulicht-Aufgaben (rot = Rettung, blau = Polizei, orange = Feuerwehr, gelb = Suchrettung). Bodenfahrzeuge senden keine öffentlichen Positionen.</small></span></label>`;
      if (l.id === 'webcams' && enabled('webcams')) h += sourcesHtml('Webcams', [
        ['data-lsrc-osm="webcams" checked disabled', 'OpenStreetMap', 'Immer dabei, solange die Ebene an ist', true],
        ['data-lsrc-layer="dwdcams"', 'Wetterkameras (DWD)', 'Neun Kameras des Wetterdienstes, ohne Schlüssel', enabled('dwdcams')],
        ['data-lsrc-layer="windycams"', 'Webcams weltweit', S().windyKey ? 'foto-webcam.eu, Spanien, Finnland, London und Windy' : 'foto-webcam.eu, Spanien, Finnland, London; mit Windy-Schlüssel überall', enabled('windycams')]],
        'Webcams, die in beiden Quellen stehen (unter 150 m Abstand), werden nur einmal gezeigt.');
    }
    if (g.id === 'own') {
      for (const s of S().customSources) {
        h += `<div class="row" style="--c:${s.color}"><div class="ico">${ic(s.glyph)}</div>
          <div class="txt"><b>${esc(s.name)}</b><small>Eigene Quelle · ${esc(s.type || (s.url ? 'Link' : 'Datei'))}</small></div>
          ${sw(`data-custom="${s.id}"`, customOn(s.id))}</div>`;
      }
      h += `<div class="row"><button class="btn ghost" data-goto="connectorsPage">${ic('plus', 'ic sm')} Konnektor oder eigene Quelle hinzufügen</button></div>`;
    }
    h += '</div>';
  }
  $('#layerList').innerHTML = h;
}

// Ausklappbare Quellenauswahl unter einer Ebene
// Liste neu zeichnen, ohne dass aufgeklappte Quellen zuklappen
function keepDetailsOpen(fn) {
  const open = [...document.querySelectorAll('#layerList details.srcs')].map((d) => d.open);
  fn();
  document.querySelectorAll('#layerList details.srcs').forEach((d, i) => { if (open[i]) d.open = true; });
}
function sourcesHtml(what, items, note) {
  const on = items.filter((x) => x[3]).length;
  return `<details class="subpanel srcs"><summary class="sub-title">Quellen für ${esc(what)} (${on} von ${items.length} aktiv)</summary>
    ${items.map(([attr, name, desc, chk]) => `<label class="srcrow"><input type="checkbox" ${attr}${chk ? ' checked' : ''}><span><b>${esc(name)}</b><small>${esc(desc || '')}</small></span></label>`).join('')}
    <small class="muted">${esc(note)}</small></details>`;
}

function photoFilterHtml() {
  const f = S().photoFilter;
  const total = photos.length, shown = photosLoaded ? filteredPhotos().length : null;
  return `<div class="subpanel">
    <div class="sub-title">Zeitraum der Fotos</div>
    <div class="daterow"><label>Von<input type="date" data-pf="from" value="${esc(f.from)}"></label><label>Bis<input type="date" data-pf="to" value="${esc(f.to)}"></label></div>
    <div class="quick">
      <button data-pq="7">7 Tage</button><button data-pq="30">30 Tage</button><button data-pq="365">1 Jahr</button><button data-pq="0">Alle</button>
    </div>
    <small class="muted">${shown == null ? 'Noch nicht eingelesen' : `${shown} von ${total} Fotos mit GPS im Zeitraum`}</small>
  </div>`;
}

$('#layerList').addEventListener('change', (e) => {
  const i = e.target;
  if (i.dataset.watchshow) { settings.set({ watchShow: i.checked }); drawWatches(); }
  if (i.dataset.profileAll !== undefined) toggleAllProfiles(i.checked);
  if (i.dataset.group) setGroup(i.dataset.group, i.checked);
  if (i.dataset.layer) setLayer(i.dataset.layer, i.checked);
  if (i.dataset.custom) setCustom(i.dataset.custom, i.checked);
  if (i.dataset.fblue !== undefined) { settings.set({ flightsBlueOnly: i.checked }); renderFlights(); }
  if (i.dataset.lsrcF) {
    settings.set({ flightSources: { [i.dataset.lsrcF]: i.checked } });
    if (enabled('flights')) startFlights();
    keepDetailsOpen(() => renderLayerList());
  }
  if (i.dataset.lsrcLayer) keepDetailsOpen(() => setLayer(i.dataset.lsrcLayer, i.checked));
  if (i.dataset.opt === 'hideClosed') { settings.set({ hideClosed: i.checked }); renderPlaces(); }
  if (i.dataset.opt === 'indoorOffer') { settings.set({ indoorOffer: i.checked }); offerNo.clear(); offerIndoor(); }
  if (i.dataset.ovl) setOverlay(i.dataset.ovl, i.checked);
  if (i.dataset.opt === 'sat') setSat(i.checked);
  if (i.dataset.opt === 'satLabels') { settings.set({ overlays: { satLabels: i.checked } }); applyBaseMap(); }
  if (i.dataset.pf) { settings.set({ photoFilter: { [i.dataset.pf]: i.value } }); renderPhotos(); renderLayerList(); }
});
$('#layerList').addEventListener('click', (e) => {
  const oa = e.target.closest('[data-ovlall]') || e.target.closest('.switch')?.querySelector('[data-ovlall]');
  if (oa) {
    // Schalter sitzt in der Kopfzeile: nicht auf-/zuklappen, selbst umschalten
    e.preventDefault();
    const on = ovlCount() > 0, mem = groupMem();
    let next;
    if (on) { mem.ovl = Object.keys(OVERLAYS).filter((k) => S().overlays[k]); next = {}; } else next = Object.fromEntries((mem.ovl || []).filter((k) => Object.hasOwn(OVERLAYS, k)).map((k) => [k, true]));
    saveGroupMem(mem);
    if (!on && !Object.keys(next).length) { oa.closest('details').open = true; toast('Karten-Ebenen unten einzeln einschalten'); return; }
    settings.set({ overlays: Object.fromEntries(Object.keys(OVERLAYS).map((k) => [k, !!next[k]])) });
    applyOverlays(); renderChips(); keepDetailsOpen(() => renderLayerList()); toast(on ? 'Karten-Ebenen ausgeschaltet' : 'Karten-Ebenen wieder eingeschaltet'); return;
  }
  const q = e.target.closest('[data-pq]');
  if (q) {
    const d = +q.dataset.pq;
    const iso = (t) => new Date(t - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    settings.set({ photoFilter: d ? { from: iso(Date.now() - d * 86400000), to: '' } : { from: '', to: '' } });
    renderPhotos(); renderLayerList();
  }
  const go = e.target.closest('[data-goto]');
  if (go) { closePanelId('layerSheet'); openPanel(go.dataset.goto); }
  const pr = e.target.closest('[data-profile]');
  if (pr) toggleProfile(pr.dataset.profile);
  if (e.target.closest('[data-profile-new]')) newProfile();
  const pe = e.target.closest('[data-profile-edit]'); if (pe) editProfile(pe.dataset.profileEdit);
});

// ---------------------------------------------------------------------------
// Panels (Menü, Sheets, Seiten) mit Zurück-Logik
const stack = [];
function openPanel(id) {
  const el = document.getElementById(id);
  if (stack.includes(id)) return;
  pendingOpen = null;   // etwas anderes geöffnet: das noch gesuchte Fahrzeug kommt nicht mehr dazwischen
  if (el.classList.contains('sheet')) [...stack].filter((x) => document.getElementById(x).classList.contains('sheet')).forEach(closePanelId);
  el.classList.toggle('over', el.classList.contains('sheet') && stack.some((x) => document.getElementById(x).classList.contains('page')));   // Fenster, das eine Seite selbst öffnet, liegt darüber
  if (id === 'layerSheet') renderLayerList();
  if (id === 'nearbySheet') { renderNearby(); watchNearby(); }
  if (id === 'settingsPage') renderSettings();
  if (id === 'mapPage') renderMapPage();
  if (id === 'aboutPage') renderAbout();
  if (id === 'watchPage') renderWatchPage();
  if (id === 'backupPage') renderBackupPage();
  if (id === 'marksPage') renderMarksPage();
  if (id === 'assistPage') assist.page();
  if (id === 'connectorsPage') renderConnectors();
  if (id === 'layerSheet' || id === 'nearbySheet') closeSearch();
  if (id === 'routeSheet') { closeSearch(); routing.render(); routing.shown(); }
  el.classList.add('open');
  stack.push(id);
  syncScrim(); meFollow.sync();
}
function closePanelId(id) {
  const i = stack.indexOf(id); if (i < 0) return;
  stack.splice(i, 1);
  const pel = document.getElementById(id);
  pel.classList.remove('open', 'peek'); pel.style.transform = '';
  if (id === 'routeSheet') routing.hidden(); if (id === 'trackPage') trackLog.closed();
  if (id === 'detailSheet') { favs.leave(); indoor?.unfocus(); openDetail = null; select(null); highlight.clearLayers(); track = null; clearStopMerge(); if (editingWatch) { editingWatch = null; watchEditMove = null; drawWatches(); } }
  syncScrim(); meFollow.sync();
}
// Was gerade offen ist. Erst nach dem Hinfliegen oder Laden geöffnete Fenster kommen nur, wenn sich daran nichts geändert hat
// und niemand „Zurück“ gedrückt hat: sonst ginge ein Fenster über dem auf, was man inzwischen macht.
let laterT = 0, osmWait = 0, osmHitSeq = 0;
const uiNow = () => `${stack.join()}|${openDetail ? `${openDetail.type}:${openDetail.id}` : ''}|${$('#searchResults').classList.contains('hidden')}`;
function openLater(fn, ms = 850) { stopLater(); const was = uiNow(); laterT = setTimeout(() => { laterT = 0; if (uiNow() === was) fn(); }, ms); }
function stopLater() { const on = !!(laterT || osmWait); clearTimeout(laterT); laterT = osmWait = 0; pendingOpen = null; ++osmHitSeq; return on; }
function closeTop() { if (!stack.length) return false; closePanelId(stack[stack.length - 1]); return true; }
function syncScrim() {
  $('#scrim').classList.toggle('show', stack.some((id) => id === 'drawer' || (id === 'layerSheet' && !$('#layerSheet').classList.contains('peek'))));
}
window.umsichtBack = () => {
  if (lawEnd) { lawEnd(); return true; }
  if (tourOpen) { tourOpen.back(); return true; }
  if (assist.back()) return true;
  if (closeParkPop() || favs.closePop()) return true;
  const waiting = stopLater();
  const sr = $('#searchResults');
  if (!sr.classList.contains('hidden')) { hideSearch(); return true; }
  if (closeTop() || waiting) return true;
  if (indoor?.on()) { indoor.close(); return true; }
  return drive.hide();
};

$('#btnMenu').onclick = () => openPanel('drawer');
$('#btnNearby').onclick = () => openPanel('nearbySheet');

// ---------------------------------------------------------------------------
// In der Nähe: alles Geladene der eingeschalteten Ebenen, nach Entfernung sortiert (zu dir, sonst zur Kartenmitte)
let nearbyFilter = null;
const DIRS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
function nearbyItems() {
  const out = [];
  for (const m of placeMarkers.values()) for (const p of m.__all || [m.__p]) {
    const def = LAYER_BY_ID[p.layer]; if (!def) continue;
    out.push({ layer: p.layer, lat: p.lat, lon: p.lon, glyph: glyphOf(p), color: def.color, title: p.tags.name || p.tags.ref || kindLabel(p.tags), sub: p.tags.name ? kindLabel(p.tags) : def.name, open: () => showPlace(p) });
  }
  for (const id of Object.keys(GENERIC)) {
    if (!enabled(id)) continue;
    const def = LAYER_BY_ID[id];
    for (const it of generic[id].items) {
      if (!Number.isFinite(it.lat) || !Number.isFinite(it.lon) || it.flow === 1) continue;   // freie Straßen sind keinen Eintrag wert
      out.push({ layer: id, lat: it.lat, lon: it.lon, glyph: it.glyph || def.glyph, color: toneOf(def, it.color), title: it.title || def.name, sub: it.sub || def.name, open: () => (it.wiki ? showWiki(it.wiki) : showGenericItem(it, def)) });
    }
  }
  for (const m of vehMarkers.values()) {
    if (!m.segs) continue;
    const s = m.segs[0], ll = m.getLatLng(), [modeName, color] = modeInfo(s.mode);
    out.push({ layer: 'vehicles', lat: ll.lat, lon: ll.lng, glyph: MODE_GLYPH[s.mode] || 'bus-front', color, title: s.name ? `${modeName} ${s.name}` : modeName, sub: s.to ? `nach ${s.to}` : modeName, open: () => showVehicle(m.segs) });
  }
  for (const m of planeMarkers.values()) {
    const f = m.f; if (!f) continue;
    out.push({ layer: 'flights', lat: f.lat, lon: f.lon, glyph: flyOf(f)[0], color: altColor(f), title: f.callsign || f.reg || String(f.hex).toUpperCase(), sub: flyOf(f)[1] + (f.onGround ? ' · am Boden' : f.altM != null ? ` · ${f.altM.toLocaleString('de-DE')} m hoch` : ''), open: () => showFlight(f) });
  }
  for (const m of shipMarkers.values()) {
    const s = m.s; if (!s) continue;
    out.push({ layer: 'ships', lat: s.lat, lon: s.lon, glyph: 'ship', color: shipColor(s), title: s.name || 'MMSI ' + s.mmsi, sub: shipTypeLabel(s.shipType) || 'Schiff', open: () => showShip(s) });
  }
  return out;
}
// Was erst nach dem Öffnen lädt, kommt dazu: nur, wenn die Liste oben steht und gerade niemand tippt (nichts rutscht unter dem Finger weg)
let nearbySig = '', nearbyTouch = 0, nearbyTimer = 0;
function nearbyState() {
  const n = {};
  for (const m of placeMarkers.values()) for (const p of m.__all || [m.__p]) n[p.layer] = (n[p.layer] || 0) + 1;
  for (const id of Object.keys(GENERIC)) if (enabled(id) && generic[id].items.length) n[id] = generic[id].items.length;
  return [!!mePos, vehMarkers.size > 0, planeMarkers.size > 0, shipMarkers.size > 0, ...Object.entries(n)].join();
}
function watchNearby() {
  clearTimeout(nearbyTimer);
  nearbyTimer = setTimeout(() => {
    if (!stack.includes('nearbySheet')) return;
    if (!document.hidden && $('#nearbyBody').scrollTop < 4 && Date.now() - nearbyTouch > 900 && nearbyState() !== nearbySig) renderNearby();
    watchNearby();
  }, 1000);
}
for (const ev of ['pointerdown', 'pointermove', 'pointerup']) $('#nearbySheet').addEventListener(ev, () => { nearbyTouch = Date.now(); }, { passive: true });
function renderNearby() {
  const body = $('#nearbyBody'); nearbySig = nearbyState();
  const fromMe = !!mePos, ref = fromMe ? mePos : (() => { const c = map.getCenter(); return { lat: c.lat, lon: c.lng }; })();
  const all = nearbyItems();
  for (const x of all) x.d = distM(ref.lat, ref.lon, x.lat, x.lon);
  all.sort((a, b) => a.d - b.d);
  const layers = [...new Set(all.map((x) => x.layer))];
  if (nearbyFilter && !layers.includes(nearbyFilter)) nearbyFilter = null;
  const list = (nearbyFilter ? all.filter((x) => x.layer === nearbyFilter) : all).slice(0, 80);
  const fmt = (d) => (d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(d < 10000 ? 1 : 0).replace('.', ',') + ' km');
  let h = `<div class="muted small" style="margin:0 0 8px">${fromMe ? 'Entfernung von deinem Standort' : 'Entfernung von der Kartenmitte (Standort aus)'} · ${all.length} Objekte geladen</div>`;
  if (layers.length > 1) {
    h += `<div class="nearby-filter"><button class="chip${nearbyFilter ? '' : ' on'}" data-nf="">Alle</button>` + layers.map((id) => { const l = LAYER_BY_ID[id]; return `<button class="chip${nearbyFilter === id ? ' on' : ''}" data-nf="${esc(id)}" style="--c:${l?.color || '#888'}">${ic(l?.glyph || 'circle', 'ic sm')}${esc(l?.name || id)}</button>`; }).join('') + '</div>';
  }
  if (!list.length) h += `<div class="muted" style="padding:12px 0">Nichts geladen. Schalte über „Ebenen“ etwas ein oder verschiebe die Karte.</div>`;
  else h += '<div class="list">' + list.map((x, i) => `<button class="row nearby-row" data-ni="${i}" style="--c:${esc(x.color)}"><div class="ico">${ic(x.glyph)}</div><div class="txt"><b>${esc(x.title)}</b><small>${esc(x.sub || '')}</small></div><div class="nearby-d">${fmt(x.d)}<small>${DIRS[Math.round(bearingTo(ref, x) / 45) % 8]}</small></div></button>`).join('') + '</div>';
  body.innerHTML = h;
  body.querySelectorAll('[data-nf]').forEach((b) => b.onclick = () => { nearbyFilter = b.dataset.nf || null; renderNearby(); });
  body.querySelectorAll('[data-ni]').forEach((b) => b.onclick = () => {
    const x = list[+b.dataset.ni]; if (!x) return;
    closePanelId('nearbySheet');
    if (!map.getBounds().pad(-0.15).contains([x.lat, x.lon])) map.setView([x.lat, x.lon], Math.max(map.getZoom(), 16), { animate: true });
    x.open();
  });
}
$('#scrim').onclick = () => { while (stack.length) closeTop(); };
document.querySelectorAll('.close, .back').forEach((b) => b.onclick = () => closePanelId(b.closest('.sheet, .page').id));
document.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => { closePanelId('drawer'); openPanel(b.dataset.open); });
map.on('click', (e) => {
  if (holdDown || Date.now() - holdUpAt < 450) return;   // Loslassen nach langem Drücken ist kein Tippen
  if (routing.justPicked()) return;                    // Tippen hat gerade Start/Ziel der Verbindung gesetzt
  const lh = liveHit(e.originalEvent);
  if (lh) { lh.fire('click', { latlng: e.latlng, originalEvent: e.originalEvent }); return; }
  // Lag etwas anderes über den Symbolen und hat den Tipp abbekommen, zählt trotzdem das Symbol unter dem Finger
  const under = renderer._map && e.originalEvent && e.originalEvent.target !== renderer._container ? hitAt(renderer, map.mouseEventToLayerPoint(e.originalEvent)) : null;
  if (under) { under.fire('click', { latlng: e.latlng, originalEvent: e.originalEvent }); return; }
  // Beim Bearbeiten eines Beobachtungskreises: Tippen auf die Karte setzt die Mitte dorthin
  if (watchEditMove && openDetail?.type === 'watch') { watchEditMove(e.latlng); return; }
  if (indoor?.tap(e.latlng.lat, e.latlng.lng)) { hideSearch(); return; }
  // Bodenrichtwerte an: Tippen fragt den Wert ab (ein offenes anderes Detailfenster schließt der erste Tipp)
  const otherOpen = stack.includes('detailSheet') && openDetail?.type !== 'boris';
  if (enabled('landvalue') && !otherOpen && map.getZoom() >= BORIS_MIN_ZOOM && statesAt(e.latlng.lat, e.latlng.lng).length) { hideSearch(); showBoris(e.latlng); return; }
  const busy = stack.length || !$('#searchResults').classList.contains('hidden');
  closePanelId('detailSheet'); hideSearch();
  if (!busy) tapMap();
});
const music = createMusic({ settings, toast: (m) => toast(m) });
const voices = createVoices({ showDetail: (...a) => showDetail(...a), closeSheet: () => closePanelId('detailSheet'), toast: (m) => toast(m), redraw: () => { if ($('#voiceInfo')) renderSettings(); }, sample: () => soundSample(document, '') });
initLand((wide) => { const k = wide ? 'landTip' : 'navTip'; if (!S()[k]) { settings.set({ [k]: true }); setTimeout(() => toast('Unterwegs ausgeblendet: Auf die Karte tippen zeigt Suche und Knöpfe'), 2500); } }, (on) => { music.show(on); if (on && routing.guided()) meFollow.end(); locButtons(); });

// Fenster ziehen: folgt dem Finger. Nach unten → eingeklappt (nur Titel sichtbar, Karte und Linie bleiben),
// aus dem eingeklappten Zustand weiter nach unten → schließen; nach oben oder Tippen auf den Titel → wieder offen.
function peekOffset(sh) {
  const head = sh.querySelector('.sheet-head'), handle = sh.querySelector('.sheet-handle');
  const visible = head.offsetHeight + (handle ? handle.offsetHeight + 9 : 0) + 6 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom')) || 0);
  return Math.max(0, sh.offsetHeight - visible);
}
function setPeek(sh, on) {
  sh.classList.toggle('peek', on);
  sh.style.transform = on ? `translateY(${peekOffset(sh)}px)` : '';
  syncScrim();
}
document.querySelectorAll('.sheet').forEach((sh) => {
  let y0 = null, base = 0, dy = 0, moved = false;
  const grab = [sh.querySelector('.sheet-handle'), sh.querySelector('.sheet-head')].filter(Boolean);
  const start = (e) => {
    if (e.target.closest('button')) return;
    y0 = e.touches[0].clientY; dy = 0; moved = false;
    base = sh.classList.contains('peek') ? peekOffset(sh) : 0;
    sh.style.transition = 'none';
  };
  const move = (e) => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (Math.abs(dy) > 6) moved = true;
    const y = Math.max(0, base + dy);
    sh.style.transform = `translateY(${y}px)`;
  };
  const end = () => {
    if (y0 == null) return;
    y0 = null; sh.style.transition = '';
    const peek = sh.classList.contains('peek');
    if (!moved) { if (peek) setPeek(sh, false); else sh.style.transform = ''; return; }
    if (peek) {
      if (dy < -40) setPeek(sh, false);
      else if (dy > 50) { setPeek(sh, false); closePanelId(sh.id); }
      else setPeek(sh, true);
    } else if (dy > 60) {
      // weit nach unten gezogen (über die eingeklappte Stellung hinaus) → schließen, sonst einklappen
      if (dy > peekOffset(sh) + 80) closePanelId(sh.id); else setPeek(sh, true);
    } else sh.style.transform = '';
  };
  // Inhalt ändert sich (z. B. Bus-Details jede Sekunde): eingeklappte Stellung nachführen
  if (window.ResizeObserver) new ResizeObserver(() => { if (sh.classList.contains('peek') && y0 == null) sh.style.transform = `translateY(${peekOffset(sh)}px)`; }).observe(sh);
  for (const g of grab) {
    g.addEventListener('touchstart', start, { passive: true });
    g.addEventListener('touchmove', move, { passive: true });
    g.addEventListener('touchend', end);
    g.addEventListener('touchcancel', end);
  }
});
document.body.addEventListener('click', (e) => {
  const v = e.target.closest('[data-view]');
  if (v) { e.preventDefault(); openViewer(v.dataset.view, v.dataset.viewTitle || ''); return; }
  const r = e.target.closest('[data-rent-app]');
  if (r) { e.preventDefault(); openRental(r.dataset.rentApp, r.dataset.rentUrl); return; }
  const a = e.target.closest('[data-ext]');
  if (a) { e.preventDefault(); openExternal(a.dataset.ext); return; }
  const g = e.target.closest('#detailSheet [data-goto], #routeSheet [data-goto]');
  if (g && /^[a-zA-Z]+Page$/.test(g.dataset.goto)) { closePanelId('detailSheet'); openPanel(g.dataset.goto); }
});

// ---------------------------------------------------------------------------
// Angetipptes Objekt hervorheben: Canvas-Symbole werden größer mit Lichthof gezeichnet,
// Flugzeuge (HTML-Marker) bekommen die Klasse "sel"
let selKey = null;
function select(key) {
  if (key === selKey) return;
  const old = selKey;
  selKey = key; setSelKey(key);
  for (const r of [renderer, liveRenderer]) {
    for (const l of Object.values(r._layers || {})) {
      const k = l.options?.key, all = l.options?.keys;
      if (k == null || (k !== old && k !== key && !(all && (all.includes(old) || all.includes(key))))) continue;
      l.redraw();
      if (k === key || all?.includes(key)) l.bringToFront();
    }
  }
  const dom = (k, on) => {
    if (!k) return;
    const [t, id] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
    const m = t === 'flight' ? planeMarkers.get(id) : null;
    m?.getElement()?.classList.toggle('sel', on);
    m?.setZIndexOffset(on ? 1500 : 1000);
  };
  dom(old, false); dom(key, true);
}
// Liegt das Objekt als Symbol auf der Karte? (sonst zeichnen manche Ansichten eine eigene Markierung)
const selVisible = (key) => [renderer, liveRenderer].some((r) => Object.values(r._layers || {}).some((l) => l.options?.key === key || l.options?.keys?.includes(key)));

// ---------------------------------------------------------------------------
// Detailansichten
let openDetail = null;
function showDetail(title, html, meta) {
  $('#detailTitle').textContent = title;
  const keepScroll = openDetail && meta && openDetail.type === meta.type && openDetail.id === meta.id;
  const sc = $('#detailBody').scrollTop;
  // Aus der Liste eines Sammel-Symbols geöffnet: Weg zurück anbieten
  const mk = meta ? `${meta.type}:${meta.id}` : '';
  if (stackFrom?.key === 'opening') stackFrom.key = mk; else if (stackFrom && stackFrom.key !== mk) stackFrom = null;
  const refocus = favs.focus(), fp = meta?.type === 'place' ? (openPlace?.id === meta.id ? openPlace : null) : favUnder(meta); openPlace = fp;
  $('#detailBody').innerHTML = (stackFrom ? `<button class="chipbtn stack-back" data-stack-back>${ic('arrow-left', 'ic sm')} Alle ${stackFrom.list.length} hier</button>` : '') + (fp ? favs.html(fp) : (favs.leave(), markBar(meta))) + layerBar(meta) + html;
  $('#detailBody').scrollTop = keepScroll ? sc : 0;
  if (!track || !meta || track.key !== meta.type + ':' + meta.id) { highlight.clearLayers(); track = null; clearStopMerge(); }
  openDetail = meta; refocus();
  select(meta && meta.id != null ? meta.type + ':' + meta.id : null);
  openPanel('detailSheet');
}
// Ebene des angetippten Objekts direkt hier ein-/ausschalten (z. B. alle Bahnhöfe)
function layerBar(meta) {
  const l = meta?.layer && LAYER_BY_ID[meta.layer];
  if (!l) return '';
  return `<div class="layer-bar" style="--c:${l.color}">${ic(l.glyph, 'ic sm')}<span>Alle „${esc(l.name)}“ auf der Karte</span>${sw('data-detail-layer', enabled(l.id))}</div>`;
}
$('#detailBody').addEventListener('change', (e) => {
  if (!e.target.matches('[data-detail-layer]') || !openDetail?.layer || !LAYER_BY_ID[openDetail.layer]) return;
  const id = openDetail.layer, on = e.target.checked;
  setLayer(id, on);
  // Ebene aus: das gerade geöffnete Live-Objekt (Bus, Flugzeug, Schiff) bleibt trotzdem sichtbar
  if (!on && solo[id] && openDetail.id != null) soloAdd(id, openDetail.id);
  toast(`${LAYER_BY_ID[id].name} ${on ? 'eingeblendet' : 'ausgeblendet'}`);
});
// Kamera ohne Bild (ausgefallen oder keine Verbindung): sagen statt eines kaputten Bildes. „error“ steigt nicht auf, deshalb beim Hinabsteigen fangen
$('#detailBody').addEventListener('error', (e) => {
  const box = e.target.matches?.('.liveimg img') && e.target.closest('.liveimg'); if (!box) return;
  const p = document.createElement('div'); p.className = 'noimg'; p.textContent = navigator.onLine === false ? 'Kein Bild: keine Verbindung' : 'Die Kamera liefert gerade kein Bild'; e.target.replaceWith(p); box.querySelector('.liveplay')?.remove();
  if (!document.querySelector('#detailBody .liveimg img')) for (const b of document.querySelectorAll('#detailBody > .badge.open')) if (b.textContent === 'Live') b.remove();   // sonst stünde „Live“ über „kein Bild“
}, true);
const row = (k, v) => v ? `<tr><td>${esc(k)}</td><td>${v}</td></tr>` : '';
const link = (url, text) => `<a href="#" data-ext="${esc(url)}">${esc(text || url)}</a>`;

function addressOf(t) {
  const l1 = [t['addr:street'] || t['addr:place'], t['addr:housenumber']].filter(Boolean).join(' ');
  const l2 = [t['addr:postcode'], t['addr:city']].filter(Boolean).join(' ');
  return [l1, l2].filter(Boolean).join(', ');
}

// „Mit Bus & Bahn hierher“ / „Von hier losfahren“ für alles mit festem Ort
const parkHere = (name, lat, lon) => `<button class="btn" data-park-here="${esc(JSON.stringify({ name: String(name || '').slice(0, 80), lat: +lat, lon: +lon }))}">${ic(vehicle().icon, 'ic sm')} ${vehicle().noun} hier geparkt</button>`;
function routeRow(name, lat, lon, extra = '', more = {}) {
  if (!Number.isFinite(+lat) || !Number.isFinite(+lon)) return '';
  const d = esc(JSON.stringify({ name: String(name || 'Ziel').slice(0, 80), lat: +lat, lon: +lon }));
  return `<div class="btn-row">${routeBtns(name, lat, lon)}<button class="btn" data-route-from="${d}">Von hier losfahren</button>${shareBtn(name, lat, lon, more)}${extra}${mapBtns(name, lat, lon)}</div>`;
}
// Vier Knöpfe „Route hierher“: Bus & Bahn, Auto, Fahrrad, zu Fuß (stehen als eigene Zeile in der Knopfreihe)
const GO_MODES = [['pt', 'train-front', 'Bus &amp; Bahn', 'Mit Bus und Bahn hierher'], ['car', 'car', 'Auto', 'Mit dem Auto hierher'], ['bike', 'bike', 'Fahrrad', 'Mit dem Fahrrad hierher'], ['foot', 'footprints', 'Zu Fuß', 'Zu Fuß hierher']];
function routeBtns(name, lat, lon) {
  const d = esc(JSON.stringify({ name: String(name || 'Ziel').slice(0, 80), lat: +lat, lon: +lon })), via = routing.stopFor();
  return `<div class="goto" role="group" aria-label="Route hierher"><small>Route hierher</small><div>${GO_MODES.map(([m, g, t, a]) => `<button class="btn primary" data-route-to="${d}" data-route-mode="${m}" aria-label="${a}">${ic(g, 'ic')}<span>${t}</span></button>`).join('')}</div>${via ? `<button class="btn" data-route-via="${d}">${ic('plus', 'ic sm')}<span><b>Als Zwischenstopp</b><small>auf dem Weg nach ${esc(via)}</small></span></button>` : ''}</div>`;
}
function showGenericItem(it, def) {
  let h = it.sub ? `<div class="kind">${ic(it.glyph || def.glyph, 'ic sm')} ${esc(it.sub)}</div>` : '';
  h += (it.badges || []).map((b) => `<span class="badge ${b.cls}${/µ/.test(b.text) ? ' unit' : ''}">${esc(b.text)}</span>`).join('');
  if (it.rent) h += `<button class="btn primary rent-btn" ${it.rent.app ? `data-rent-app="${esc(it.rent.app)}" data-rent-url="${esc(it.rent.url)}"` : `data-ext="${esc(it.rent.url)}"`}>${ic('key', 'ic sm')}<span><b>${esc(it.rent.label)}</b><small>${esc(it.rent.sub)}</small></span></button>`;
  const live = (it.links || []).find((x) => x[2] === 'view');
  const pics = it.images || (it.image ? [it.image] : []);
  h += pics.map((u, i) => `<div class="liveimg"${live ? ` data-view="${esc(live[1])}" data-view-title="${esc(it.title)}"` : ''}><img class="thumb${it.wide ? ' wide' : ''}" src="${esc(u)}" alt="${pics.length > 1 ? `Ansicht ${i + 1}` : ''}" loading="lazy" referrerpolicy="no-referrer">${live ? `<span class="liveplay">${esc(it.play || '▶ Live')}</span>` : ''}</div>`).join('');
  h += '<table class="kv">' + (it.rows || []).map(([k, v]) => row(k, v ? `<span class="pre">${esc(v)}</span>` : '')).join('') + '</table>';
  if (it.links?.length) h += `<div class="btn-row">${it.links.map(([l, u, how]) => how === 'view'
    ? `<button class="btn primary" data-view="${esc(u)}" data-view-title="${esc(it.title)}">${esc(l)}</button>`
    : `<button class="btn primary" data-ext="${esc(u)}">${esc(l)}</button>`).join('')}</div>`;
  h += routeRow(it.title, it.lat, it.lon, def.id === 'parklive' ? parkHere(it.title, it.lat, it.lon) : '', { adr: (it.rows || []).find((r) => r[0] === 'Adresse')?.[1] });
  h += `<div class="src">Quelle: ${it.srcUrl ? link(it.srcUrl, it.src) : esc(it.src || def.name)}</div>`;
  showDetail(it.title, h, { type: 'generic', id: it.id, layer: def.id });
  highlight.clearLayers();
  if (it.lines) L.polyline(it.lines, { renderer, color: '#fff', weight: 9, opacity: 0.55, interactive: false }).addTo(highlight);
  if (it.line) L.polyline(it.line, { renderer, color: '#fff', weight: 8, opacity: 0.5 }).addTo(highlight);
  if (Array.isArray(it.area)) for (const ring of it.area) L.polygon(ring, { renderer, color: '#fff', weight: 3, opacity: 0.8, fill: false, interactive: false }).addTo(highlight);
}

let openPlace = null;   // der Ort im Fenster, auch unter einem Live-Symbol (für Favorit und Notiz)
function showPlace(p) {
  let liveHtml = '';
  const t = p.tags;
  const def = LAYER_BY_ID[p.layer];
  const st = hoursStatus(t, p.lat, p.lon);   // null: Auswertung ist noch nicht geladen, wird unten nachgetragen
  const title = t.name || t.ref || kindLabel(t);
  const kindLine = [title !== kindLabel(t) ? kindLabel(t) : '', t.brand && t.brand !== t.name ? t.brand : '', t.operator && p.layer === 'alpr' ? t.operator : ''].filter(Boolean).join(' · ');
  let h = kindLine ? `<div class="kind">${ic(glyphForTags(t, p.layer), 'ic sm')} ${esc(kindLine)}</div>` : '';
  h += st ? hoursBadge(st) : '<span id="ohBadge" class="badge unknown"><span class="spinner"></span>Öffnungszeiten …</span>';
  h += '<div id="inplan"></div>';
  if (p.layer === 'transit' && p.modes?.size) h += [...p.modes].map((m) => `<span class="badge neutral">${esc(m)}</span>`).join('');
  if (t.maxspeed && p.layer === 'speedcams') h += `<span class="badge closed">${esc(t.maxspeed.replace(/;/g, ' / '))} km/h</span>`;

  h += '<table class="kv">';
  if (p.layer === 'wifi') h += wifiRows(t);
  h += row('Adresse', esc(addressOf(t)));
  { const lv = levelsOf(t); if (lv.length && p.layer !== 'transit') h += row('Etage', esc(lv.map((l) => levelName(l, indoor?.plan()?.refs)).join(' und '))); }
  const phone = t.phone || t['contact:phone'];
  // Nur echte Nummern als Link (keine Steuercodes wie *#06# aus fremden Daten)
  const telLink = (x) => { const n = x.trim().replace(/[\s./]/g, ''); return /^\+?[0-9()-]{3,24}$/.test(n) ? link('tel:' + n, x.trim()) : esc(x.trim()); };
  h += row('Telefon', phone ? phone.split(';').slice(0, 5).map(telLink).join('<br>') : '');
  const web = t.website || t['contact:website'] || t.url;
  h += row('Website', web ? link(web.startsWith('http') ? web : 'https://' + web, web.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').replace(/^(.{55}).{4,}$/, '$1…')) : '');
  const mail = t.email || t['contact:email'];
  // Nur eine schlichte Adresse als Link (keine Parameter wie ?attach= aus fremden Daten)
  const m0 = mail ? String(mail).split(';')[0].trim() : '';
  h += row('E-Mail', m0 ? (/^[^\s?&#:/<>"]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/i.test(m0) ? link('mailto:' + m0, m0) : esc(m0)) : '');
  h += row('Betreiber', esc(t.operator));
  h += row('Küche', esc(words(t.cuisine, CUISINE)));
  h += row('Rollstuhl', esc({ yes: 'Ja', limited: 'Eingeschränkt', no: 'Nein' }[t.wheelchair]));
  const PAY = { cash: 'Bar', coins: 'Münzen', debit_cards: 'EC-/Debitkarte', credit_cards: 'Kreditkarte', contactless: 'Kontaktlos',
    girocard: 'Girocard', visa: 'Visa', mastercard: 'Mastercard', maestro: 'Maestro', american_express: 'Amex', apple_pay: 'Apple Pay', google_pay: 'Google Pay', cards: 'Karte', notes: 'Scheine', app: 'App', nfc: 'Kontaktlos', v_pay: 'V Pay', visa_debit: 'Visa Debit', visa_electron: 'Visa Electron', mastercard_debit: 'Mastercard Debit', giropay: 'Giropay', account_cards: 'Kundenkarte', wechat: 'WeChat Pay', alipay: 'Alipay', bluecode: 'Bluecode', cryptocurrencies: 'Kryptowährung', bitcoin: 'Bitcoin', paypal: 'PayPal', electronic_purses: 'Geldkarte', prepaid_ticket: 'Prepaid-Ticket', meal_voucher: 'Essensgutschein', sms: 'SMS', telephone_cards: 'Telefonkarte', licence_plate: 'Kennzeichen' };
  h += row('Bezahlung', esc([...new Set(Object.keys(t).filter((k) => k.startsWith('payment:') && t[k] === 'yes').map((k) => PAY[k.slice(8)] || k.slice(8).replace(/_/g, ' ')))].join(', ')));
  if (['cameras', 'alpr', 'webcams'].includes(p.layer)) {
    h += row('Art', esc({ camera: 'Kamera', guard: 'Wachpersonal', ALPR: 'Kennzeichenerkennung (ALPR)', webcam: 'Webcam' }[t['surveillance:type']] || t['surveillance:type']));
    h += row('Bereich', esc({ public: 'Öffentlicher Raum', outdoor: 'Außenbereich (privat)', indoor: 'Innenbereich', traffic: 'Verkehr' }[t.surveillance] || t.surveillance));
    h += row('Überwacht', esc(words(t['surveillance:zone'], { town: 'Straße/Platz', parking: 'Parkplatz', traffic: 'Verkehr', shop: 'Geschäft', building: 'Gebäude', street: 'Straße', platform: 'Bahnsteig', entrance: 'Eingang', bank: 'Bank', atm: 'Geldautomat', station: 'Bahnhof', public: 'Öffentlicher Raum', area: 'Fläche', garage: 'Garage', yard: 'Hof', school: 'Schule', fuel: 'Tankstelle', gate: 'Tor', door: 'Tür' })));
    h += row('Bauform', esc({ fixed: 'Fest', dome: 'Kuppel (Dome)', panning: 'Schwenkbar' }[t['camera:type']] || t['camera:type']));
    { const d = parseDirections(t['camera:direction'] ?? t.direction); h += row('Blickrichtung', d.length ? d.map((x) => Math.round(x) + '°').join(', ') : esc(t['camera:direction'] || t.direction)); }
    h += row('Hersteller', esc(t.manufacturer || t['camera:manufacturer']));
    h += row('Montage', esc(words(t['camera:mount'], { wall: 'Wand', pole: 'Mast', ceiling: 'Decke', street_lamp: 'Straßenlaterne', street_light: 'Straßenlaterne', building: 'Gebäude', roof: 'Dach', mast: 'Mast', traffic_signals: 'Ampel', bridge: 'Brücke', doorbell: 'Türklingel', tree: 'Baum', gantry: 'Schilderbrücke' })));
    h += row('Seit', esc(t.start_date));
    const wc = t['contact:webcam'] || t.webcam;
    if (wc) {
      const u = /^https?:\/\//i.test(wc) ? wc : 'https://' + wc;
      const title = esc(t.name || 'Webcam');
      // Direktes Bild (JPG/PNG …): gleich hier zeigen und regelmäßig neu laden; sonst im Betrachter der App
      if (/^https:\/\/[^\s"'<>]+\.(jpe?g|png|gif|webp)(\?[^\s"'<>]*)?$/i.test(u)) {
        liveHtml += `<div class="liveimg" data-view="${esc(u)}" data-view-title="${title}"><img class="thumb" data-live-src="${esc(u)}" src="${esc(u)}" alt="Live-Bild" referrerpolicy="no-referrer"><span class="liveplay">▶ Live</span></div>`;
      }
      liveHtml += `<div class="btn-row"><button class="btn primary" data-view="${esc(u)}" data-view-title="${title}">Live-Bild ansehen</button></div>`;
    }
  }
  if (p.layer === 'speedcams') {
    h += row('Höchstgeschwindigkeit', t.maxspeed ? esc(t.maxspeed.replace(/;/g, ' / ')) + ' km/h' : '');
    const d = parseDirections(t['camera:direction'] ?? t.direction); h += row('Richtung', d.length ? d.map((x) => Math.round(x) + '°').join(', ') : esc(t.direction));
  }
  if (p.layer === 'signals') {
    h += row('Art', esc({ emergency: 'Nur für Feuerwehr und Rettungsdienst', ramp_meter: 'Regelt die Auffahrt', blinker: 'Blinklicht', blink_mode: 'Blinklicht' }[t.traffic_signals]));
    h += row('Knopf', esc({ yes: 'Grün auf Knopfdruck', no: 'Schaltet von selbst' }[t.button_operated]));
    h += row('Für Blinde', esc([/^(yes|walk|locate)$/.test(t['traffic_signals:sound'] || '') ? 'Ton' : '', t['traffic_signals:vibration'] === 'yes' ? 'Vibration' : ''].filter(Boolean).join(' und ')));
  }
  if (p.layer === 'emergency') {
    h += row('Zugang', esc({ yes: 'Öffentlich', customers: 'Kunden', private: 'Privat', permissive: 'Geduldet' }[t.access] || t.access));
    h += row('Standort', esc(t['defibrillator:location'] || t.description));
  }
  if (p.layer === 'antennas') {
    h += row('Netze', esc(t['communication:mobile_phone'] === 'yes' ? 'Mobilfunk' : ''));
    h += row('Höhe', t.height ? esc(t.height) + ' m' : '');
  }
  h += placeExtraRows(t, p.layer);
  h += row('Beschreibung', esc(t.description));
  h += '</table>';
  if (t.amenity === 'fuel') h += '<div class="section">Spritpreise</div><div id="fuelp"><span class="spinner"></span>Lade Preise …</div>';
  if (liveHtml) { const i = h.indexOf('<table class="kv">'); h = i < 0 ? h + liveHtml : h.slice(0, i) + liveHtml + h.slice(i); }

  if (t.opening_hours) {
    h += '<div class="section">Öffnungszeiten</div>';
    h += hoursReady() ? hoursTable(p) : '<div id="ohWeek"></div>';   // Der Status kann schon vom letzten Mal bekannt sein, der Wochenplan nicht
    h += `<div class="muted" style="margin-top:6px">OSM-Angabe: <code>${esc(t.opening_hours)}</code></div>`;
  }
  const rate = t.name && RATED.has(p.layer); if (rate) h += '<div id="reviews"></div>';
  if (p.layer === 'transit') h += '<div class="section">Abfahrten</div><div id="deps"><span class="spinner"></span>Lade Abfahrten …</div>';

  h += `<div class="btn-row">${routeBtns(p.tags.name || kindLabel(p.tags), p.lat, p.lon)}${p.layer === 'parking' && t.amenity === 'parking' ? parkHere(t.name || kindLabel(t), p.lat, p.lon) : ''}${shareBtn(t.name || kindLabel(t), p.lat, p.lon, { adr: addressOf(t) })}${mapBtns(t.name || kindLabel(t), p.lat, p.lon, { osm: p.osmIds?.[0], find: rate ? [t.name, addressOf(t) || `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`].join(', ') : '' })}</div>`;
  h += p.osmIds?.length ? `<div class="src">Quelle: OpenStreetMap${p.osmIds.length > 1 ? ` · ${p.osmIds.length} Einträge zusammengeführt` : ''}</div>` : '<div class="src">Quelle: Transitous</div>';
  openPlace = p; showDetail(title, h, { type: 'place', id: p.id, layer: p.layer });

  highlight.clearLayers();
  if (!selVisible('place:' + p.id)) L.circleMarker([p.lat, p.lon], { renderer, radius: sizes.px() / 2 + 6, color: def.color, weight: 3, fill: false }).addTo(highlight);
  if (['cameras', 'alpr', 'speedcams'].includes(p.layer)) {
    // Öffnungswinkel aus den Daten begrenzen (präparierte Riesenwerte würden die App einfrieren)
    const ang = Number(t['camera:angle']);
    for (const dir of parseDirections(t['camera:direction'] ?? t.direction)) drawCone(p.lat, p.lon, dir, Number.isFinite(ang) && ang > 0 ? Math.min(ang, 360) : 60);
  }
  if (p.layer === 'transit') loadDepartures(p);
  if (t.amenity === 'fuel') loadFuelFor(p);
  loadPlaceImages(p);
  if (rate) showReviews(p);
  showIndoor(p);
  if (!st || (t.opening_hours && !hoursReady())) {
    const fill = () => {
      if (openDetail?.type !== 'place' || openDetail.id !== p.id) return;
      const badge = $('#ohBadge'), wk = $('#ohWeek');
      if (badge) badge.outerHTML = hoursBadge(hoursStatus(t, p.lat, p.lon));
      if (wk) wk.outerHTML = hoursTable(p);
    };
    loadHours().then(fill, fill);
  }
}
// Offene Bewertungen nachladen; ohne Treffer bleibt der Platz leer
const RATED = new Set(['shops', 'food', 'tourism', 'health', 'money', 'fuel']);
async function showReviews(p) {
  try {
    const m = await import('./reviews.js'), r = await m.loadReviews(p.tags.name, p.lat, p.lon), box = $('#reviews');
    if (r && box && openDetail?.type === 'place' && openDetail.id === p.id) box.innerHTML = m.reviewsHtml(r);
  } catch ($e) { oops($e); /* Bewertungen sind optional */ }
}
// ------------------------------------------------------------- Innenpläne (Einkaufszentren, Bahnhöfe …)
// Gebäude, bei denen sich die Nachfrage lohnt: von selbst nur bei großen, die übrigen erst beim Öffnen der Details
const PLAN_AUTO = (t) => t.shop === 'mall' || t.shop === 'department_store' || t.aeroway === 'terminal' || ((t.railway === 'station' || t.public_transport === 'station') && /\bhbf\b|hauptbahnhof/i.test(t.name || ''));
const PLAN_KIND = (t) => PLAN_AUTO(t) || t.railway === 'station' || t.public_transport === 'station' || /^(hospital|university|college|library|theatre|conference_centre|exhibition_centre|townhall|events_venue)$/.test(t.amenity || '') || /^(museum|gallery)$/.test(t.tourism || '');
let indoorLoad = null;
const needIndoor = () => (indoorLoad ||= import('./indoor.js').then((m) => { indoor = m.createIndoor({ map, renderer, icon: (n) => ic(n), server: () => S().overpassUrl, openPlace: (p) => showPlace(p), fav: (p) => !!favs.of(p), closeDetail: () => closePanelId('detailSheet'), sheet: () => { const e = $('#detailSheet'); return { w: e.offsetWidth, h: e.offsetHeight }; },
  list: (title, l) => showStack(title, l, 'shops'), toast: (m2) => toast(m2), changed: () => { renderPlaces(); offerIndoor(); } }); return indoor; }).catch((e) => { oops(e); indoorLoad = null; throw e; }));
async function showIndoor(p, again = false) {
  const t = p.tags, box = $('#inplan'); if (!box || indoor?.on() && indoor.hides(p)) return;
  // Laden in einem Einkaufszentrum: dessen Plan
  const kind = PLAN_KIND(t), host = kind ? p : t.level != null ? places.find((x) => PLAN_AUTO(x.tags) && distM(x.lat, x.lon, p.lat, p.lon) < 200) : null; if (!host && t.level == null) return;
  const mine = () => $('#inplan') === box && openDetail?.type === 'place' && openDetail.id === p.id;
  const wait = kind ? setTimeout(() => { if (mine()) box.innerHTML = '<div class="muted inp"><span class="spinner"></span>Innenplan wird gesucht …</div>'; }, again ? 0 : 500) : 0;
  try {
    const m = await needIndoor(), plan = host ? await m.load(host) : await m.known(p); clearTimeout(wait); if (!mine()) return;
    if (!plan || (!kind && !m.has(plan, p))) { box.innerHTML = kind && (t.shop === 'mall' || again) ? '<div class="muted inp">In OpenStreetMap gibt es von diesem Gebäude noch keinen Innenplan.</div>' : ''; return; }
    box.innerHTML = `<button class="btn primary inp" id="inOpen">${ic('layers', 'ic')} Karte von innen${plan.levels.length > 1 ? ` · ${plan.levels.length} Etagen` : ''}</button>`;
    $('#inOpen').onclick = () => { closePanelId('detailSheet'); m.open(plan, { place: p }); };
  } catch ($e) { oops($e);
    clearTimeout(wait); if (!mine()) return;
    box.innerHTML = kind ? `<button class="btn inp" id="inOpen">${ic('refresh-cw', 'ic')} Innenplan gerade nicht abrufbar – nochmal versuchen</button>` : ''; const b = $('#inOpen'); if (b) b.onclick = () => showIndoor(p, true);
  }
}
// Nah über einem großen Gebäude: Innenplan anbieten, wenn es einen gibt
const inOffer = document.createElement('div'); inOffer.id = 'inOffer'; inOffer.className = 'hidden'; document.body.append(inOffer); L.DomEvent.disableClickPropagation(inOffer);
let offerT = 0, offerSeq = 0, offerFor = null; const offerNo = new Set(), offerErr = new Map();
function offerIndoor() {
  clearTimeout(offerT); const seq = ++offerSeq, c = map.getCenter();
  const show = (o) => { offerFor = o; inOffer.classList.toggle('hidden', !o); document.body.classList.toggle('indoor-offer', !!o); };
  const want = S().indoorOffer && !indoor?.on() && map.getZoom() >= 17 && !navQuiet() && !symbolsHidden; let host = null, best = 260;
  if (want) for (const p of places) if (PLAN_AUTO(p.tags)) { const d = distM(p.lat, p.lon, c.lat, c.lng); if (d < best && !offerNo.has(p.id)) { best = d; host = p; } }
  if (!host) { show(null); return; } if (offerFor?.host.id === host.id) return; show(null); if (Date.now() - (offerErr.get(host.id) || 0) < 300000) return;
  offerT = setTimeout(async () => {
    try {
      const m = await needIndoor(), plan = await m.load(host); if (seq !== offerSeq || m.on() || navQuiet()) return; if (!plan) { offerNo.add(host.id); return; }
      inOffer.innerHTML = `<button type="button" data-o="go">${ic('layers')}<span>${esc(plan.name)} von innen</span></button><button type="button" data-o="x" aria-label="Nicht mehr anbieten">${ic('x')}</button>`; show({ host, plan });
    } catch ($e) { oops($e); offerErr.set(host.id, Date.now()); }
  }, 900);
}
inOffer.addEventListener('click', (e) => { const b = e.target.closest('[data-o]'), o = offerFor; if (!b || !o) return; if (b.dataset.o === 'x') { offerNo.add(o.host.id); offerIndoor(); return; } closePanelId('detailSheet'); closeSearch(); indoor.open(o.plan); });
map.on('moveend', () => whenSettled('indoor', () => { indoor?.away(); indoor?.arrange(); offerIndoor(); }));
function hoursBadge(st) { return st?.text ? `<span class="badge ${st.state}">● ${esc(st.text)}</span>` : ''; }
function hoursTable(p) {
  const wk = hoursWeek(p.tags, p.lat, p.lon);
  return wk ? '<table class="kv">' + wk.map((d) => `<tr class="${d.today ? 'today' : ''}"><td>${esc(d.label)} <span class="muted">${d.date}</span></td><td>${esc(d.ranges)}</td></tr>`).join('') + '</table>' : '';
}

// Bilder zum Ort (OSM, Commons, Wikidata, Wikipedia, Panoramax) oben in die Details setzen
async function loadPlaceImages(p) {
  if (['cameras', 'alpr', 'speedcams'].includes(p.layer) && !p.tags.image && !p.tags.wikimedia_commons) return; // Straßenfotos zeigen hier nicht die Kamera
  let box = null, shown = 0;
  // Jedes Bild erscheint, sobald seine Quelle geantwortet hat; weitere kommen hinten dazu
  const show = (list) => {
    const body = $('#detailBody');
    if (list.length <= shown || openDetail?.type !== 'place' || openDetail.id !== p.id) return;
    if (!box) { box = document.createElement('div'); box.className = 'pimgs'; }
    if (!box.isConnected) {
      if (box.children.length || body.querySelector('.pimgs')) return;   // Details wurden inzwischen neu aufgebaut
      body.insertBefore(box, body.firstChild);
    }
    for (const x of list.slice(shown)) {
      const f = document.createElement('figure');
      if (x.page) f.dataset.ext = x.page;
      f.innerHTML = `<img src="${esc(x.src)}" alt="" loading="lazy" referrerpolicy="no-referrer"><figcaption>${esc(x.credit)}</figcaption>`;
      f.querySelector('img').onerror = () => { f.remove(); if (!box.children.length) box.remove(); };
      box.appendChild(f);
    }
    shown = list.length;
  };
  try { show(await fetchPlaceImages(p.tags, p.lat, p.lon, show)); } catch ($e) { oops($e); /* Bilder sind optional */ }
}

// Weitere Angaben aus OSM, gut lesbar (nur was eingetragen ist)
const YN = { yes: 'Ja', no: 'Nein', only: 'Nur', limited: 'Eingeschränkt', designated: 'Ja', customers: 'Für Kunden', separated: 'Getrennter Bereich', outside: 'Draußen', isolated: 'Abgetrennter Raum', pedestrian_zone: 'In der Fußgängerzone', sidewalk: 'Auf dem Gehweg', patio: 'Innenhof', terrace: 'Terrasse', parklet: 'Auf Parkplätzen', garden: 'Garten', roof: 'Dachterrasse', balcony: 'Balkon', dedicated: 'Eigene Raucherlokalität', delivery: 'Lieferung', unknown: '' };
const yn = (v) => (v == null ? '' : esc(words(v, YN)));
const FUELS = { diesel: 'Diesel', e10: 'Super E10', e5: 'Super E5', octane_95: 'Super 95', octane_98: 'Super Plus 98', octane_100: 'Super 100', lpg: 'Autogas (LPG)', cng: 'Erdgas (CNG)', lng: 'LNG', adblue: 'AdBlue', hgv_diesel: 'Lkw-Diesel', e85: 'E85', hydrogen: 'Wasserstoff', biodiesel: 'Biodiesel', HVO100: 'HVO100' };
const SOCKETS = { type2: 'Typ 2', type2_combo: 'CCS', chademo: 'CHAdeMO', schuko: 'Schuko', type2_cable: 'Typ 2 (Kabel)', tesla_supercharger: 'Tesla Supercharger', cee_blue: 'CEE blau', type1: 'Typ 1', type1_combo: 'CCS Typ 1' };
// WLAN: Name, Passwort, Kosten. „Nein“ beim Passwort nur, wenn es so eingetragen ist oder das Netz bekanntermaßen offen ist
const OPEN_WIFI = /\bfreifunk|\bbayernwlan|wifi ?@ ?db\b|wifionice|free[ _]?wifi[ _]?berlin|\bfree-key\b/i;
function wifiRows(t) {
  const a = t.internet_access;
  if (!/^(wlan|yes|wifi)$/.test(a || '')) return row('WLAN', yn({ terminal: 'Terminal' }[a] || a));
  const ssid = t['internet_access:ssid'] || t['wifi:ssid'] || '', net = [ssid, t['internet_access:operator'], t['internet_access:description'], t.network, t.name].filter(Boolean).join(' | ');
  const v = (t['internet_access:password'] ?? t['wifi:password'] ?? t['internet_access:key'] ?? '').trim(), low = v.toLowerCase();
  let pw;
  if (/^(no|none|open|nein|kein|keins|-)$/.test(low)) pw = 'Nein';
  else if (/^(yes|ja|required|ask|on_request|staff|customers|private|reception)$/.test(low) || (v && /^(no|private)$/.test(t['internet_access:access'] || ''))) pw = 'Ja – bitte vor Ort fragen';
  else if (v) pw = `<b class="wifi-pw">${esc(v.slice(0, 80))}</b>`;
  else if (OPEN_WIFI.test(net)) pw = 'Nein <small class="muted">(offenes Netz)</small>';
  else if (/\beduroam\b/i.test(net)) pw = 'Ja – Anmeldung mit Hochschul-Konto';
  else pw = '<span class="muted">Nicht eingetragen – vor Ort fragen</span>';
  return row('WLAN', 'Ja') + row('WLAN-Name', esc(ssid)) + row('Passwort', pw)
    + row('WLAN-Kosten', { no: 'Kostenlos', yes: 'Kostenpflichtig', customers: 'Kostenlos für Kunden' }[t['internet_access:fee']] || esc(t['internet_access:fee']));
}
function placeExtraRows(t, layer) {
  let h = '';
  const list = (prefix, names) => Object.keys(t).filter((k) => k.startsWith(prefix) && /^(yes|[0-9]+)$/.test(t[k]) && !k.slice(prefix.length).includes(':'))
    .map((k) => { const n = k.slice(prefix.length); return (names[n] || n.replace(/_/g, ' ')) + (/^\d+$/.test(t[k]) ? ` ×${t[k]}` : ''); }).join(', ');
  if (/^(recycling|waste_transfer_station)$/.test(t.amenity || '')) h += row('Nimmt an', esc(recyclingList(t).join(', ')));
  h += row('Kraftstoffe', esc(list('fuel:', FUELS)));
  h += row('Stecker', esc(list('socket:', SOCKETS)));
  h += row('Leistung', esc(t['charging_station:output'] || t['socket:type2_combo:output'] || ''));
  h += row('Ladepunkte', esc(t.capacity && t.amenity === 'charging_station' ? t.capacity : ''));
  h += row('Plätze', esc(t.capacity && t.amenity !== 'charging_station' ? t.capacity : ''));
  h += row('Gebühr', t.fee ? yn(t.fee) + (t.charge ? ' · ' + esc(t.charge) : '') : '');
  h += row('Draußen sitzen', yn(t.outdoor_seating));
  h += row('Zum Mitnehmen', yn(t.takeaway));
  h += row('Lieferung', yn(t.delivery));
  h += row('Drive-in', yn(t.drive_through));
  h += row('Vegetarisch', yn(t['diet:vegetarian']));
  h += row('Vegan', yn(t['diet:vegan']));
  h += row('Glutenfrei', yn(t['diet:gluten_free']));
  h += row('Rauchen', yn(t.smoking));
  if (layer !== 'wifi') h += wifiRows(t);
  h += row('Toiletten', yn(t.toilets));
  h += row('Wickeltisch', yn(t.changing_table));
  h += row('Klimaanlage', yn(t.air_conditioning));
  h += row('Waschanlage', yn(t.car_wash));
  h += row('Shop', yn(t.shop && t.amenity ? t.shop : ''));
  h += row('Fachrichtung', esc(words(t['healthcare:speciality'], SPECIALITY)));
  h += row('Rezepte', yn(t.dispensing));
  h += row('Sterne', esc(t.stars));
  h += row('Zimmer', esc(t.rooms));
  if (!levelsOf(t).length || layer === 'transit') h += row('Etage', esc(t.level));   // sonst schon oben, in Worten
  h += row('Baujahr', esc(t.start_date && !t['surveillance:type'] ? t.start_date : ''));
  h += row('Höhe', t.height && !t['communication:mobile_phone'] ? esc(t.height) + ' m' : '');
  if (t.wikipedia && /^[a-z]{2,3}:.{1,200}$/.test(t.wikipedia)) { const [lg, ...rest] = t.wikipedia.split(':'); h += row('Wikipedia', link(`https://${lg}.wikipedia.org/wiki/${encodeURIComponent(rest.join(':').replace(/ /g, '_'))}`, rest.join(':'))); }
  h += row('Stand der Angaben', esc(t.check_date || t['survey:date'] || ''));
  return h;
}

// Spritpreise zur angetippten Tankstelle (gleiche Quellen wie die Ebene „Spritpreise“)
async function loadFuelFor(p) {
  const el = document.getElementById('fuelp'), open = () => el?.isConnected && openDetail?.id === p.id; if (!el) return;   // Die Antwort gehört nur in dieses Fenster
  el.innerHTML = '<span class="spinner"></span>Lade Preise …';
  const slow = setTimeout(() => { if (open()) el.innerHTML = '<span class="spinner"></span>Die Preisquelle antwortet langsam, ich versuche es weiter …'; }, 6000);
  let r;
  try { r = await fuelAt(p.lat, p.lon, S().tankerkoenigKey.trim()); } catch (e) { oops(e);
    if (open()) { el.innerHTML = `<span class="muted">Preise gerade nicht abrufbar (${esc(e.message)})</span><div class="btn-row"><button class="btn ghost" id="fuelAgain">${ic('refresh-cw', 'ic sm')} Erneut versuchen</button></div>`; $('#fuelAgain').onclick = () => loadFuelFor(p); }
    return;
  } finally { clearTimeout(slow); }
  if (!open()) return;
  if (!r.hit) {
    el.innerHTML = `<div id="fuelMean"></div><span class="muted">${esc(r.note || 'Für diese Tankstelle liegen keine Preise vor.')}</span>` +
      (r.needKey ? '<div class="btn-row"><button class="btn ghost" data-goto="connectorsPage">Schlüssel eintragen (kostenlos)</button></div>' : '');
    const m = await r.mean, one = (v) => v.toFixed(3).replace('.', ',') + ' €', l = m ? [['E5', m.avg.e5], ['E10', m.avg.e10], ['Diesel', m.avg.diesel]].filter((x) => x[1]) : [];
    if (l.length && open()) $('#fuelMean').innerHTML = `<p>Für diese Tankstelle ist kein Preis bekannt. Durchschnitt in ${esc(m.name)} (${fmtDist(m.d)} entfernt):</p>${l.map(([k, v]) => `<span class="badge neutral">${k} ${one(v)}</span>`).join('')}`;
    return;
  }
  const rows = (r.hit.rows || []).filter(([k, v]) => v && v !== '–' && /\d/.test(String(v)) && !/^Adresse$/.test(k));
  const priced = rows.some(([, v]) => /€/.test(String(v)));
  el.innerHTML = (priced ? '' : `<p class="muted">${/E-Control/.test(r.hit.src) ? 'Kein Preis bekannt. In Österreich werden nur die günstigsten Tankstellen der Umgebung mit Preis veröffentlicht.' : 'Zurzeit keine Preise gemeldet (z. B. weil die Tankstelle gerade geschlossen hat).'}</p>`) + (r.hit.badges || []).filter((b) => !/–\s*$/.test(b.text)).map((b) => `<span class="badge ${esc(b.cls || 'neutral')}">${esc(b.text)}</span>`).join('') +
    (rows.length ? '<table class="kv">' + rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('') + '</table>' : '') +
    `<div class="src">Quelle: ${esc(r.hit.src || '')}</div>`;
}

// Richtungen aus OSM: Grad ("90"), Himmelsrichtung ("NE"/"NO") oder mehrere Werte ("90;270")
const CARD = { N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5, S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5 };
function parseDirections(v) {
  if (v == null) return [];
  return [...new Set(String(v).split(/[;,]/).slice(0, 12).map((x) => {
    const s = x.trim().toUpperCase().replace(/O/g, 'E'); // deutsch „NO“ → „NE“
    const n = s in CARD ? CARD[s] : parseFloat(s);
    return Number.isFinite(n) ? ((n % 360) + 360) % 360 : null;
  }).filter((n) => n != null))];
}

function drawCone(lat, lon, dir, angle) {
  const R = 45, pts = [[lat, lon]];
  for (let a = dir - angle / 2; a <= dir + angle / 2; a += 5) {
    const rad = a * Math.PI / 180;
    pts.push([lat + (R * Math.cos(rad)) / 111320, lon + (R * Math.sin(rad)) / (111320 * Math.cos(lat * Math.PI / 180))]);
  }
  L.polygon(pts, { renderer, color: '#f43f5e', weight: 1, fillOpacity: 0.25 }).addTo(highlight);
}

const T_FMT = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const fmtT = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : T_FMT.format(d); };

async function loadDepartures(p, el = null) {
  const box = () => { const b = document.getElementById('deps'); return !el || b === el ? b : null; };
  // Echtzeit bleibt aktuell, solange das Fenster offen ist (jede Minute; im Hintergrund erst wieder beim Zurückkommen)
  el ||= box(); const next = () => { if (el) clearTimeout(el.t); const w = setTimeout(() => { if (openDetail?.id !== p.id || !box()) return; if (document.hidden) next(); else loadDepartures(p, el); }, 60000); if (el) el.t = w; };
  try {
    const { stop, departures } = await fetchDepartures(p.lat, p.lon, p.tags.name);
    if (openDetail?.id !== p.id || !box()) return;
    const first = !el.loaded; el.loaded = Date.now(); next();
    if (!departures.length) { box().innerHTML = `<div class="muted">Keine Abfahrten in nächster Zeit (${esc(stop.name)}).</div>`; return; }
    const draw = () => { if (openDetail?.id === p.id && box()) renderDepartures(box(), stop, departures); };
    const rails = departures.some((d) => !d.platform && RAIL_MODES.has(String(d.mode)));
    if (first || !rails) draw();
    if (rails) {
      let t2 = null;
      // beim Auffrischen erst zeigen, wenn die Gleise da sind: sonst verschwänden sie jede Minute kurz
      fillDepartureTracks(stop.name, stop.id, departures, (m) => RAIL_MODES.has(String(m)), () => { if (first && !t2) t2 = setTimeout(() => { t2 = null; draw(); }, 250); }).catch(($e) => { oops($e); }).finally(() => { if (!first) draw(); });
    }
  } catch (e) { oops(e);
    if (openDetail?.id !== p.id || !box()) return;
    next(); if (!el.loaded || Date.now() - el.loaded > 10 * 60000) box().innerHTML = `<div class="muted">Abfahrten nicht verfügbar: ${esc(e.message)}</div>`;   // eine einzelne Störung: die letzten Zeiten stehen lassen
  }
}
function renderDepartures(el, stop, departures) {
  {
    el.innerHTML = `<div class="muted" style="margin-bottom:4px">Fahrplan-Haltestelle: ${esc(stop.name)}</div><table class="deps">` + departures.map((d) => {
      const delay = d.cancelled ? '<span class="late">fällt aus</span>'
        : d.delayMin == null ? '' : d.delayMin > 0 ? `<span class="late">+${d.delayMin}</span>` : '<span class="ontime">pünktlich</span>';
      return `<tr class="${d.cancelled ? 'x' : ''}${d.tripId && !d.cancelled ? ' go' : ''}" data-dep="${departures.indexOf(d)}"><td class="t">${fmtT(d.planned || d.when)}<br>${delay}</td>
        <td><span class="ln" style="background:${esc(d.color)};color:${esc(d.textColor)}" title="${esc(d.modeName)}">${esc(d.line)}</span></td>
        <td>${esc(d.direction)}<br><span class="muted">${esc(d.modeName)}${d.platform ? ' · ' + platLabel(d.mode) + ' ' + esc(d.platform) + (d.sPlatform && d.sPlatform !== d.platform ? ` <s>${esc(d.sPlatform)}</s> <b class="late">Gleiswechsel</b>` : '') : ''}</span></td></tr>`;
    }).join('') + `</table><div class="src">Tippe auf eine Abfahrt, um zu diesem Fahrzeug zu springen. Quelle: Transitous (DELFI-Fahrplan + Echtzeit) · doppelte Fahrten entfernt${departures.some((d) => d.trackSrc === 'db') ? ' · fehlende Gleise aus dem Fahrplan der Deutschen Bahn' : ''}</div>`;
    const loc = departures.find((d) => !d.cancelled && !/^(HIGHSPEED_RAIL|LONG_DISTANCE|NIGHT_RAIL|COACH)$/.test(String(d.mode)));
    if (loc && Number.isFinite(stop.lat)) el.insertAdjacentHTML('beforeend', ticketHtml(ticketOptions({ mode: loc.mode, agency: loc.agency, id: loc.tripId, lat: stop.lat, lon: stop.lon }),
      'Fahrkarte für Bus & Bahn hier') + '<div class="src">Für eine Fahrkarte bis zum Ziel: Abfahrt antippen.</div>');
    el.querySelectorAll('tr.go').forEach((tr) => tr.onclick = () => { const d = departures[+tr.dataset.dep]; if (d) goToTrip(d.tripId, d.line, d.modeName); });
  }
}

// Position einer Fahrt aus dem Fahrplan (mit Echtzeit) schätzen: zwischen letztem und nächstem Halt
function tripPos(stops, now) {
  let prev = null;
  for (const x of stops) {
    if (x.cancelled) continue;
    const a = x.arr ?? x.dep, d = x.dep ?? x.arr;
    if (a != null && a > now) {
      if (!prev) return { lat: x.lat, lon: x.lon, before: x };
      const pd = prev.dep ?? prev.arr;
      const f = Math.min(1, Math.max(0, (now - pd) / ((a - pd) || 1)));
      return { lat: prev.lat + (x.lat - prev.lat) * f, lon: prev.lon + (x.lon - prev.lon) * f };
    }
    if (d != null && d > now) return { lat: x.lat, lon: x.lon };
    prev = x;
  }
  return prev && { lat: prev.lat, lon: prev.lon, ended: true };
}
/** Von der Abfahrtstafel oder Suche zu einem bestimmten Bus/Zug springen und seine Details öffnen. */
async function goToTrip(tripId, line, modeName) {
  if (!tripId) return;
  // schon auf der Karte?
  const segs = vehicles.find((x) => String(x[0].id) === tripId);
  if (segs) { if (!enabled('vehicles')) soloAdd('vehicles', tripId); const p = vehiclePos(segs, Date.now()); if (p) map.flyTo([p.lat, p.lon], Math.max(map.getZoom(), 15), { duration: 0.7 }); showVehicle(segs); return; }
  toast(`Suche ${line || 'Fahrzeug'} …`);
  let t = null; const was = uiNow();
  try { t = await fetchTrip(tripId); } catch ($e) { oops($e); t = null; }
  if (uiNow() !== was) return;   // inzwischen geschlossen oder etwas anderes geöffnet
  if (!t?.stops?.length) { toast('Zu dieser Fahrt gibt es keine Positionsdaten'); return; }
  const pos = tripPos(t.stops, Date.now());
  if (!pos) return;
  if (pos.ended) { toast(`${line || 'Die Fahrt'} ist schon am Ziel angekommen`); return; }
  if (!enabled('vehicles')) soloAdd('vehicles', tripId);
  closePanelId('detailSheet');
  pendingOpen = { k: 'vehicle:' + tripId, until: Date.now() + 45000, vname: line, lat: pos.lat, lon: pos.lon, at0: Date.now(), was: uiNow() };
  map.flyTo([pos.lat, pos.lon], Math.max(map.getZoom(), 15), { duration: 0.9 });
  if (pos.before) toast(`${line || modeName || 'Fahrt'} fährt um ${fmtT(pos.before.dep ?? pos.before.arr)} ab ${pos.before.name}`);
}

/** Verspätung auf dem jetzigen Abschnitt als Abzeichen */
function vehDelay(s) {
  const delay = s.realTime ? Math.round((s.dep - s.schedDep) / 60000) : null;
  return delay == null ? '<span class="badge unknown">Fahrplanposition (keine Echtzeit)</span>' : delay > 0 ? `<span class="badge closed">+${delay} min</span>` : '<span class="badge open">pünktlich</span>';
}
function showVehicle(segs) {
  const p = vehiclePos(segs, Date.now()) || { seg: segs[0] };
  const s = p.seg;
  const [modeName, color] = modeInfo(s.mode);
  let h = `<div class="kind">${ic(MODE_GLYPH[s.mode] || 'bus-front', 'ic sm')} ${esc(modeName)}</div>`;
  h += `<span class="badge neutral" style="background:${color};color:#fff">${esc(s.name || modeName)}</span><span id="vdelay">${vehDelay(s)}</span>`;
  h += '<div id="vnext" class="vnext"></div>';
  h += '<div id="vstops"><div class="muted" style="margin:0 0 8px">Halte werden geladen …</div></div>';  // direkt unter dem nächsten Halt: alle Halte zum Ausklappen
  h += '<table class="kv" id="vroute"><tr><td>Strecke</td><td class="muted">wird geladen …</td></tr></table>';
  h += '<div id="vticket"></div>';
  h += '<div class="src">Quelle: Transitous (GTFS + Echtzeitdaten). Die Position ist aus Fahrplan und Echtzeit zwischen den Haltestellen berechnet. Linie: durchgezogen = schon gefahren, gestrichelt = noch zu fahren.</div>';
  showDetail(s.name ? `${modeName} ${s.name}` : modeName, h, { type: 'vehicle', id: segs[0].id, layer: 'vehicles' });
  loadVehicleTrip(segs, color);
}

let vehTrip = null;
// Gleis bei Zügen/U-Bahn, Steig (A, B, 1, 2 …) bei Bus und Tram
const RAIL_MODES = new Set(['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL', 'REGIONAL_FAST_RAIL', 'REGIONAL_RAIL', 'SUBURBAN', 'SUBWAY', 'RAIL', 'METRO']);
const platLabel = (mode) => RAIL_MODES.has(String(mode)) ? 'Gleis' : 'Steig';
function platHtml(x, lbl, small) {
  const tr = x.track || x.sTrack;
  if (!tr) return '';
  const changed = x.track && x.sTrack && x.track !== x.sTrack;
  const txt = `${lbl} ${esc(tr)}${changed ? ` <s class="muted">${esc(x.sTrack)}</s>` : ''}`;
  return small ? ` <span class="plat${changed ? ' chg' : ''}">${txt}</span>` : `<span class="plat big${changed ? ' chg' : ''}">${txt}${changed ? ' · Gleiswechsel' : ''}</span>`;
}
let vehNextKey = '';
// Haltestellen der angetippten Fahrt auf der Karte: gefahren grau, kommende in Linienfarbe, nächster Halt groß mit Namen
function drawVehicleStops() {
  if (!vehTrip?.stops?.length || !track || track.key !== 'vehicle:' + vehTrip.id) return;
  if (track.stops) highlight.removeLayer(track.stops);
  const lbl = platLabel(vehTrip.mode);
  track.stops = L.layerGroup().addTo(highlight);
  track.stopMarkers = vehTrip.stops.map((x) => {
    const tt = x.arr ?? x.dep;
    const m = L.circleMarker([x.lat, x.lon], { renderer, radius: 5, weight: 2.5, color: vehTrip.color, fillColor: '#fff', fillOpacity: 1, opacity: 1 });
    const tr = x.track || x.sTrack;
    m.bindTooltip(`<b>${esc(x.name)}</b>${tr ? ` · ${lbl} ${esc(tr)}` : ''}${tt != null ? `<br>${fmtT(tt)}` : ''}${x.cancelled ? '<br>fällt aus' : ''}`,
      { direction: 'top', offset: [0, -6], className: 'stoptip' });
    m.on('click', (ev) => { L.DomEvent.stop(ev); m.toggleTooltip(); });
    m.addTo(track.stops);
    return m;
  });
  // Namen aller Halte neben den Punkten (überlappende werden ausgeblendet, siehe layoutStopLabels)
  track.stopLabels = vehTrip.stops.map((x) => L.marker([x.lat, x.lon], {
    icon: L.divIcon({ className: 'stopname-wrap', html: `<span class="stopname">${esc(x.name)}</span>`, iconSize: [0, 0], iconAnchor: [0, 0] }),
    interactive: false, keyboard: false, pane: 'stopLabelPane',
  }).addTo(track.stops));
  track.nextIdx = -2;
  applyStopStyles();
  layoutStopLabels();
}
// Haltestellennamen so verteilen, dass sie sich nicht überdecken: nächster Halt (großes Schild) zuerst,
// dann die kommenden Halte der Reihe nach, zuletzt die schon gefahrenen. Keine Layout-Abfragen (schnell).
function layoutStopLabels() {
  if (!track?.stopLabels || !vehTrip?.stops) return;
  const n = vehTrip.stops.length, ni = track.nextIdx >= 0 ? track.nextIdx : -1;
  const order = [];
  for (let i = Math.max(0, ni); i < n; i++) order.push(i);
  for (let i = Math.max(0, ni) - 1; i >= 0; i--) order.push(i);
  const boxes = [];
  const hit = (b) => boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  if (ni >= 0) { const p = map.latLngToContainerPoint(track.stopMarkers[ni].getLatLng()); boxes.push([p.x - 90, p.y - 52, p.x + 90, p.y - 4]); }
  // Punkte selbst freihalten
  for (const m of track.stopMarkers) { const p = map.latLngToContainerPoint(m.getLatLng()); boxes.push([p.x - 5, p.y - 5, p.x + 5, p.y + 5]); }
  for (const i of order) {
    const el = track.stopLabels[i].getElement();
    if (!el) continue;
    const p = map.latLngToContainerPoint(track.stopLabels[i].getLatLng());
    const w = Math.min(220, vehTrip.stops[i].name.length * 6.3 + 12);
    const b = [p.x + 7, p.y - 9, p.x + 7 + w, p.y + 9];
    const show = i !== ni && !hit(b);
    if (show) boxes.push(b);
    el.style.display = show ? '' : 'none';
    el.classList.toggle('past', ni >= 0 && i < ni);
  }
}
{
  let lt = 0;
  map.on('zoomend', layoutStopLabels);
  map.on('rotate', () => { if (Date.now() - lt > 150) { lt = Date.now(); layoutStopLabels(); } });
  map.on('moveend', () => { if (map.getBearing && map.getBearing()) layoutStopLabels(); });
}
function styleVehicleStops(nextStop) {
  if (!track?.stopMarkers || !vehTrip?.stops) return;
  const ni = nextStop ? vehTrip.stops.indexOf(nextStop) : -1;
  if (ni === track.nextIdx) return;
  track.nextIdx = ni;
  applyStopStyles();
  layoutStopLabels();
}
// Liegt auf einem Halt der Strecke schon ein Haltestellen-Symbol (Ebene ÖPNV), wird kein eigener Punkt
// gezeichnet, sondern das Symbol selbst bekommt den Ring (nächster Halt: gelb).
function clearStopMerge() {
  for (const m of stopMerged) { m.options.stopHl = null; if (m._map) m.redraw(); }
  stopMerged = new Set();
}
function applyStopStyles() {
  if (!track?.stopMarkers || !vehTrip?.stops) { clearStopMerge(); return; }
  const ni = track.nextIdx;
  // Kandidaten: sichtbare Haltestellen-Symbole, einmal projiziert
  const z = map.getZoom(), cands = [];
  if (enabled('transit')) for (const m of placeMarkers.values()) if (m.__p.layer === 'transit' && m._map) cands.push([m, map.project(m.getLatLng(), z)]);
  const now = new Set(), maxPx = Math.max(9, sizes.px() * 0.7);
  track.stopMarkers.forEach((cm, i) => {
    const x = vehTrip.stops[i], past = ni >= 0 ? i < ni : false, isNext = i === ni;
    let sym = null;
    if (cands.length) {
      const pt = map.project(cm.getLatLng(), z);
      let bd = maxPx;
      for (const [m, q] of cands) { const d = q.distanceTo(pt); if (d < bd && !now.has(m) && distM(x.lat, x.lon, m.__p.lat, m.__p.lon) < 120) { bd = d; sym = m; } }
    }
    if (sym) {
      now.add(sym);
      const hl = { color: vehTrip.color, next: isNext, past, cancelled: !!x.cancelled };
      const o = sym.options.stopHl;
      if (!o || o.color !== hl.color || o.next !== hl.next || o.past !== hl.past || o.cancelled !== hl.cancelled) { sym.options.stopHl = hl; sym.redraw(); }
      if (isNext) sym.bringToFront();
      cm.setStyle({ opacity: 0, fillOpacity: 0 }); cm.options.interactive = false;
    } else {
      cm.options.interactive = true;
      cm.setStyle({ radius: isNext ? 8 : 5, color: x.cancelled ? '#ef4444' : past ? '#94a3b8' : vehTrip.color, fillColor: isNext ? '#facc15' : '#fff', opacity: past ? 0.7 : 1, fillOpacity: past ? 0.6 : 1 });
    }
    const tt = cm.getTooltip();
    if (tt) tt.options.offset = [0, sym ? -(sym.px() / 2 + 6) : isNext ? -9 : -6];
    if (isNext) { if (tt) tt.options.permanent = true; cm.closeTooltip(); cm.openTooltip(); if (!sym) cm.bringToFront(); }
    else if (tt?.options.permanent) { tt.options.permanent = false; cm.closeTooltip(); }
  });
  for (const m of stopMerged) if (!now.has(m)) { m.options.stopHl = null; if (m._map) m.redraw(); }
  stopMerged = now;
}
/** „Nächster Halt“ mit Gleis/Steig und Zeit – wird bei jeder Positionsänderung aktualisiert. */
function updateVehicleNext(segs) {
  const el = document.getElementById('vnext'); if (!el) return;
  const now = Date.now();
  const p = vehiclePos(segs, now);
  const seg = p?.seg || segs[0];
  let next = null, prev = null;
  if (vehTrip?.stops?.length) {
    const st = vehTrip.stops.filter((x) => !x.cancelled);
    // nächster Halt = erster, dessen Ankunft noch bevorsteht (oder an dem das Fahrzeug gerade steht)
    const i = st.findIndex((x) => (x.arr ?? x.dep ?? 0) > now - 20000 || (x.dep != null && x.dep > now));
    next = i >= 0 ? st[i] : null; prev = i > 0 ? st[i - 1] : null;
  }
  if (!next && seg) next = { name: seg.to, arr: seg.arr, sArr: seg.schedDep != null && seg.dep != null ? seg.arr - (seg.dep - seg.schedDep) : null };
  if (!prev && seg) prev = { name: seg.from };
  const at = p?.waiting || (next && next.arr != null && next.arr <= now && (next.dep ?? next.arr) > now);
  styleVehicleStops(vehTrip?.stops?.includes(next) ? next : null);
  const key = [next?.name, next?.arr, next?.track, at, prev?.name].join('|');
  if (key === vehNextKey) return;
  vehNextKey = key;
  if (!next) { el.innerHTML = ''; return; }
  const lbl = platLabel(vehTrip?.mode || seg?.mode);
  const t = next.arr ?? next.dep;
  const delay = t != null && next.sArr != null ? Math.round((t - next.sArr) / 60000) : null;
  const mins = t != null ? Math.max(0, Math.round((t - now) / 60000)) : null;
  el.innerHTML = `<div class="vnext-box"><small>${at ? 'Hält gerade an' : 'Nächster Halt'}</small>
    <b>${esc(next.name)}</b>${platHtml(next, lbl, false)}
    <small>${t != null ? `${at ? 'ab' : 'an'} ${fmtT(at ? (next.dep ?? t) : t)}${!at && mins != null ? (mins ? ` · in ${mins} min` : ' · jetzt') : ''}` : ''}${delay > 0 ? ` · <span class="late">+${delay} min</span>` : delay < 0 ? ` · ${-delay} min früher` : ''}</small>
    ${prev?.name && !at ? `<small class="muted">zuletzt: ${esc(prev.name)}</small>` : ''}</div>`;
}
async function loadVehicleTrip(segs, color) {
  const id = segs[0].id;
  vehTrip = { id, pts: segs.flatMap((x) => x.pts), stops: null, color, mode: segs[0].mode };
  vehNextKey = '';
  updateVehicleTrack(segs);
  try {
    const t = await fetchTrip(id);
    if (openDetail?.type !== 'vehicle' || openDetail.id !== id) return;
    if (!t) { noStops(); return; }
    vehTrip = { id, pts: t.pts, stops: t.stops, color, mode: t.mode || segs[0].mode, at: Date.now(), key: stopsKey(t.stops) };
    noteTripEnd(id, tripEndTime(t.stops));
    vehNextKey = '';
    updateVehicleTrack(vehicles.find((x) => x[0].id === id) || segs);
    drawVehicleStops();
    updateVehicleNext(vehicles.find((x) => x[0].id === id) || segs);
    const rt = document.getElementById('vroute');
    if (rt) rt.innerHTML = (t.headsign && t.headsign !== t.tripTo ? row('Richtung', esc(t.headsign)) : '') + row('Von', esc(t.tripFrom)) + row('Nach', esc(t.tripTo));
    renderVehStops(t);
    renderTickets(document.getElementById('vticket'), t, segs[0]);
    // Fahrplan ohne Gleise (v. a. Regionalzüge): bei der Bahn nachschlagen
    if (RAIL_MODES.has(String(vehTrip.mode)) && t.stops.some((x) => !x.track && !x.sTrack)) {
      let rt2 = null;
      const redraw = () => {
        if (rt2) return;
        rt2 = setTimeout(() => {
          rt2 = null;
          if (openDetail?.type !== 'vehicle' || openDetail.id !== id) return;
          renderVehStops(t); drawVehicleStops(); vehNextKey = '';
          updateVehicleNext(vehicles.find((x) => x[0].id === id) || segs);
        }, 250);
      };
      fillTripTracks(t.stops, t.name || segs[0].name, t.tripShort, redraw).catch(($e) => { oops($e); });
    }
  } catch ($e) { oops($e); if (openDetail?.type === 'vehicle' && openDetail.id === id) { vehTrip.failAt = Date.now(); noStops(); } }
}
const stopsKey = (l) => l.map((x) => [x.name, x.arr, x.dep, x.track, x.sTrack, x.cancelled].join('|')).join('\n');
/** Das Fenster eines Fahrzeugs steht länger offen: Zeiten, Verspätung und Gleise der Halte einmal je Minute neu holen */
async function renewVehTrip(segs) {
  const v = vehTrip; if (v.failAt && Date.now() - v.failAt > TRIP_AGE && !document.hidden) { v.failAt = 0; loadVehicleTrip(segs, v.color); return; }   // beim Öffnen gestört
  if (!v.at || v.busy || Date.now() - v.at < TRIP_AGE || document.hidden) return;
  v.busy = true;
  try {
    const t = await fetchTrip(v.id); if (vehTrip !== v || openDetail?.type !== 'vehicle' || openDetail.id !== v.id || !t?.stops.length) return;
    noteTripEnd(v.id, tripEndTime(t.stops));
    const key = stopsKey(t.stops); if (key !== v.key) { Object.assign(v, { key, pts: t.pts, stops: t.stops }); drawVehicleStops(); vehNextKey = ''; }
    renderVehStops({ stops: v.stops }); updateVehicleNext(vehicles.find((x) => x[0].id === v.id) || segs);
  } catch ($e) { oops($e); /* die letzten Zeiten bleiben stehen */ }
  finally { v.busy = false; v.at = Date.now(); }
}
function noStops() {
  const el = document.getElementById('vstops');
  if (el && !el.querySelector('details')) el.innerHTML = '<div class="muted" style="margin:0 0 8px">Halteliste für diese Fahrt zurzeit nicht verfügbar.</div>';
}
/** Ticket-Links: Deutschlandticket, Verkehrsverbund, bahn.de (nächster Halt → Ziel), Links aus dem Fahrplan */
function ticketHtml(opts, title = 'Fahrkarte') {
  if (!opts.length) return '';
  return `<div class="section">${ic('ticket', 'ic sm')} ${esc(title)}</div><div class="tickets">` + opts.map((o) => o.url
    ? `<button class="btn ticket" data-ext="${esc(o.url)}"><b>${esc(o.label)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</button>`
    : `<div class="ticket note"><b>${esc(o.label)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</div>`).join('') + '</div>';
}
async function renderTickets(el, t, seg) {
  if (!el) return;
  const now = Date.now(), last = t.stops[t.stops.length - 1] || {};
  const next = t.stops.find((x) => !x.cancelled && (x.dep ?? x.arr) != null && (x.dep ?? x.arr) > now - 60000 && x !== last);
  const at = next || t.stops[0] || {};
  const base = { mode: t.mode || seg.mode, agency: t.agency, agencyUrl: t.agencyUrl, fareUrl: t.fareUrl, routeUrl: t.routeUrl,
    id: seg.id, lat: at.lat, lon: at.lon, when: at.dep ?? at.arr };
  const ok = () => el.isConnected && openDetail?.type === 'vehicle' && openDetail.id === seg.id;
  const draw = (from, to) => { if (ok()) el.innerHTML = ticketHtml(ticketOptions({ ...base, from, to })); };
  const pt = (x) => ({ name: x.name || '', lat: x.lat, lon: x.lon });
  draw(pt(at), { ...pt(last), name: last.name || t.tripTo });
  if (!el.querySelector('[data-ext^="https://www.bahn.de/"]')) return;
  // Bahnhof der DB (EVA-Nummer) für eine fertig ausgefüllte Suche; sonst Ort ergänzen („Hauptbahnhof“ → „Stuttgart Hauptbahnhof“)
  const resolve = async (x) => {
    const name = await stopNameWithCity(x.name, x.lat, x.lon);
    const db = RAIL_MODES.has(String(base.mode)) ? await dbStation(name, x.stopId).catch(($e) => (oops($e), null)) : null;
    // nur übernehmen, wenn der DB-Bahnhof zum Ort passt (keine Verwechslung bei Namen wie „Bahnhof“)
    const w = name.toLocaleLowerCase('de').split(/[\s(,/-]+/).find((v) => v.length > 2) || '';
    return db && w && db.name.toLocaleLowerCase('de').includes(w) ? { ...pt(x), name: db.name, eva: db.eva } : { ...pt(x), name };
  };
  const [from, to] = await Promise.all([resolve(at), resolve({ ...last, name: last.name || t.tripTo })]);
  draw(from, to);
}
function renderVehStops(t) {
  const el = document.getElementById('vstops');
  if (!el) return;
  if (!t.stops.length) { noStops(); return; }
  const open = !!el.querySelector('details[open]');
  const now = Date.now(), lbl = platLabel(vehTrip?.mode);
  const db = t.stops.some((x) => x.trackSrc === 'db');
  let cur = false;
  el.innerHTML = `<details class="stops"${open ? ' open' : ''}><summary class="stops-btn">Alle Halte anzeigen (${t.stops.length})</summary><table class="kv">` + t.stops.map((x) => {
    const tt = x.dep ?? x.arr;
    const past = tt != null && tt < now - 30000;
    const here = !past && !cur && !x.cancelled; if (here) cur = true;
    return `<tr class="${past ? 'muted' : ''}${here ? ' cur' : ''}"><td>${tt != null ? fmtT(tt) : ''}</td><td>${x.cancelled ? '<s>' : ''}${esc(x.name)}${x.cancelled ? '</s>' : ''}${platHtml(x, lbl, true)}</td></tr>`;
  }).join('') + '</table>' + (db ? '<div class="src">Fehlende Gleise ergänzt aus dem Fahrplan der Deutschen Bahn</div>' : '') + '</details>';
  // beim Aufklappen zum aktuellen Halt springen (nur dann: „toggle“ kommt auch, wenn die offene Liste neu gezeichnet wird)
  const d = el.querySelector('details'); d.querySelector('summary').addEventListener('click', () => { if (!d.open) setTimeout(() => el.querySelector('tr.cur')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 0); });
}
function updateVehicleTrack(segs) {
  if (!vehTrip || openDetail?.type !== 'vehicle' || openDetail.id !== vehTrip.id) return;
  renewVehTrip(segs); updateVehicleNext(segs);
  const key = 'vehicle:' + vehTrip.id;
  const p = vehiclePos(segs, Date.now()), b = document.getElementById('vdelay'), late = vehDelay(p?.seg || segs[0]);
  if (b && b.dataset.v !== late) { b.dataset.v = late; b.innerHTML = late; }
  const pts = vehTrip.pts;
  if (!p) { drawTrack(key, null, pts, vehTrip.color); return; }
  const i = nearestIndex(pts, p.lat, p.lon), cur = [p.lat, p.lon];
  drawTrack(key, pts.slice(0, i + 1).concat([cur]), [cur].concat(pts.slice(i + 1)), vehTrip.color);
}

function showFlight(f, refresh = false) {
  const title = f.callsign || f.reg || f.hex.toUpperCase();
  let h = `<div class="kind">${ic(flyOf(f)[0], 'ic sm')} ${esc([isHeli(f) && flyOf(f)[1], f.desc || f.type, f.reg].filter(Boolean).join(' · ') || 'Luftfahrzeug')}</div>`;
  h += f.onGround ? '<span class="badge neutral">Am Boden</span>' : `<span class="badge neutral">${f.altM != null ? f.altM.toLocaleString('de-DE') + ' m' : 'Höhe ?'}</span>`;
  if (f.speedKmh != null) h += `<span class="badge neutral">${f.speedKmh} km/h</span>`;
  if (['7700', '7600', '7500'].includes(f.squawk)) h += '<span class="badge closed">Notfall-Code</span>';
  if (f.role && ROLE_INFO[f.role]) h += `<span class="badge" style="background:${ROLE_INFO[f.role][1]};color:#fff">${esc(ROLE_INFO[f.role][0])}</span>`;
  h += '<div id="fphoto"></div><div id="route"></div><table class="kv">';
  h += row('Rufzeichen', esc(f.callsign));
  h += row('Kennzeichen', esc(f.reg));
  h += row('Betreiber', esc(f.ownOp));
  h += row('Typ', esc(f.type));
  h += row('Höhe', f.altM != null ? `${f.altM.toLocaleString('de-DE')} m (${Math.round(f.altM / 0.3048).toLocaleString('de-DE')} ft)` : '');
  h += row('Geschwindigkeit', f.speedKmh != null ? `${f.speedKmh} km/h (${Math.round(f.speedKmh / 1.852)} kn)` : '');
  h += row('Kurs', f.track != null ? Math.round(f.track) + '°' : '');
  h += row('Steig-/Sinkrate', f.vrateMs ? `${f.vrateMs > 0 ? '+' : ''}${f.vrateMs} m/s` : '');
  h += row('Squawk', esc(f.squawk) + ({ '7700': ' (Notfall)', '7600': ' (Funkausfall)', '7500': ' (Entführung)' }[f.squawk] || ''));
  h += row('ICAO-Adresse', esc(f.hex.toUpperCase()));
  h += row('Position von', `vor ${Math.max(0, Math.round((Date.now() - f.seenAt) / 1000))} s`);
  h += '</table>';
  h += `<div class="src">Linie auf der Karte: geflogene Strecke, seit die App ${isHeli(f) ? `den ${flyOf(f)[1]}` : 'das Flugzeug'} sieht.</div>`;
  h += `<div class="btn-row"><button class="btn" data-ext="https://globe.adsb.lol/?icao=${esc(f.hex)}">Ganzen Verlauf auf adsb.lol</button></div>`;
  h += `<div class="src">Quelle: ${esc(f.src.join(' + '))}${f.src.length > 1 ? ' (zusammengeführt)' : ''}</div>`;
  const keep = ['route', 'fphoto'];
  const prev = refresh ? keep.map((k) => document.getElementById(k)?.innerHTML || '') : [];
  const scroll = refresh ? $('#detailBody').scrollTop : 0;
  showDetail(title, h, { type: 'flight', id: f.hex, layer: 'flights' });
  if (refresh) { // Aktualisierung: Route, Foto und Scrollposition behalten, nichts erneut abfragen
    keep.forEach((k, i) => { if (prev[i]) document.getElementById(k).innerHTML = prev[i]; });
    $('#detailBody').scrollTop = scroll;
  } else {
    if (f.callsign) loadRoute(f);
    loadPlanePhoto(f);
  }
  drawFlightTrack(f);
}

// Geflogene Strecke aus den eigenen Abrufen (seit die App das Flugzeug sieht).
// Hinweis: die Verlaufsdateien von globe.adsb.lol/airplanes.live sind nur für Menschen im Browser freigegeben.
function drawFlightTrack(f) {
  const pts = (flightTrails.get(f.hex)?.pts || []).map((p) => [p[0], p[1]]);
  const lp = pts[pts.length - 1];
  if (!lp || lp[0] !== f.lat || lp[1] !== f.lon) pts.push([f.lat, f.lon]);
  drawTrack('flight:' + f.hex, pts, null, '#4dabf7');
}
async function loadPlanePhoto(f) {
  try {
    const p = await fetchPlanePhoto(f.hex, f.reg);
    const el = document.getElementById('fphoto');
    if (!p || !el || openDetail?.type !== 'flight' || openDetail.id !== f.hex) return;
    el.innerHTML = `<img class="thumb" src="${esc(p.src)}" alt="Foto des Flugzeugs" referrerpolicy="no-referrer" loading="lazy">
      <div class="src">Foto: ${p.by ? '© ' + esc(p.by) + ' · ' : ''}<a href="#" data-ext="${esc(p.link)}">${esc(p.site)}</a></div>`;
    const img = el.querySelector('img'); if (img) img.onerror = () => { el.innerHTML = ''; };
  } catch ($e) { oops($e); /* Foto ist optional */ }
}

async function loadRoute(f) {
  try {
    const r = await httpJson('https://api.adsb.lol/api/0/routeset', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ planes: [{ callsign: f.callsign, lat: f.lat, lng: f.lon }] }),
    });
    const x = r?.[0];
    const el = document.getElementById('route');
    if (!x || !x._airports?.length || !el || openDetail?.id !== f.hex) return;
    el.innerHTML = `<div class="section">Route ${x.plausible === false ? '<span class="muted">(unsicher)</span>' : ''}</div><div>${x._airports.map((a) => `<b>${esc(a.iata || a.icao)}</b> ${esc(a.location || a.name)}`).join(' → ')}</div>`;
  } catch ($e) { oops($e); /* Route ist optional */ }
}

function showShip(s) {
  let h = `<div class="kind">${ic('ship', 'ic sm')} ${esc(shipTypeLabel(s.shipType) || 'Schiff')}</div>`;
  if (s.sog != null) h += `<span class="badge neutral">${s.sog.toFixed(1).replace('.', ',')} kn · ${Math.round(s.sog * 1.852)} km/h</span>`;
  if (s.navStatus != null && NAV_STATUS[s.navStatus]) h += `<span class="badge neutral">${esc(NAV_STATUS[s.navStatus])}</span>`;
  h += '<table class="kv">';
  h += row('Ziel', esc(s.destination));
  h += row('Kurs', s.cog != null ? Math.round(s.cog) + '°' : '');
  h += row('Rufzeichen', esc(s.callSign));
  h += row('MMSI', esc(s.mmsi));
  h += row('IMO', s.imo ? esc(s.imo) : '');
  h += row('Länge', s.length ? s.length + ' m' : '');
  h += row('Letzte Meldung', s.seenAt ? agoText(Date.now() - s.seenAt) : '');
  h += '</table>';
  h += `<div class="src">Quelle: ${link('https://openwaters.io/ais/', 'Open Waters AIS')}, Daten: ${esc(s.src || '–')}. Linie: gefahrene Strecke seit dem Öffnen der Karte.</div>`;
  showDetail(s.name || 'MMSI ' + s.mmsi, h, { type: 'ship', id: s.mmsi, layer: 'ships' });
  drawShipTrack(s);
}
function drawShipTrack(s) {
  const pts = (s.trail || []).slice(), lp = pts[pts.length - 1];
  if (s.lat != null && (!lp || lp[0] !== s.lat || lp[1] !== s.lon)) pts.push([s.lat, s.lon]);
  drawTrack('ship:' + s.mmsi, pts, null, '#22b8cf');
}

async function showWiki(w) {
  // Inhalt in einen eigenen Bereich laden – nicht den ganzen Detailbereich ersetzen, sonst verschwinden
  // „Markieren“ und der Schalter „Alle Wikipedia-Einträge auf der Karte“ gleich wieder
  showDetail(w.title, '<div id="wikiBody"><span class="spinner"></span>Lade Artikel …</div>' + routeRow(w.title, w.lat, w.lon), { type: 'wiki', id: w.id, layer: 'wiki' });
  const box = () => (openDetail?.type === 'wiki' && openDetail.id === w.id ? document.getElementById('wikiBody') : null);
  try {
    const d = (await fetchWikiSummary(w.lang, w.title)) || {};
    if (!box()) return;
    box().innerHTML = `${d.thumbnail ? `<img class="thumb" src="${esc(d.thumbnail.source)}" alt="" referrerpolicy="no-referrer">` : ''}
      <div class="kind">${esc(d.description || '')}</div><p>${esc(d.extract || '')}</p>
      ${d.content_urls?.mobile?.page ? `<div class="btn-row"><button class="btn primary" data-ext="${esc(d.content_urls.mobile.page)}">Ganzen Artikel lesen</button></div>` : ''}
      <div class="src">Quelle: Wikipedia (CC BY-SA 4.0)</div>`;
  } catch (e) { oops(e); if (box()) box().innerHTML = `<div class="muted">Fehler: ${esc(e.message)}</div>`; }
}

// ---------------------------------------------------------------------------
// Suche (Art, Reihenfolge und Doppeltes: finder.js)
let searchSeq = 0, lastSearchAt = 0, searchRes = [];
const fmtDist = (m) => m < 950 ? `${Math.round(m / 10) * 10} m` : m < 9500 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m / 1000)} km`;
// Was die Liste gerade zeigt. kind = gewählte Gruppe, open = nur Geöffnetes, all = vollständige Suche (Enter) schon gelaufen
const find = { q: '', list: [], busy: false, note: '', kind: '', open: false, all: false, cat: '' };
/** Entfernung ab dem eigenen Standort, wenn er im Bild ist, sonst ab der Kartenmitte */
function searchFrom() { const c = map.getCenter(); return mePos && map.getBounds().contains([mePos.lat, mePos.lon]) ? { lat: mePos.lat, lon: mePos.lon } : { lat: c.lat, lon: c.lng }; }
const placeHit = (pl) => { const d = describe(pl.tags); return { ...(d.layer === pl.layer ? d : { g: pl.layer === 'transit' ? 'stop' : 'poi', kind: kindLabel(pl.tags), glyph: glyphForTags(pl.tags, pl.layer), layer: pl.layer }), title: pl.tags.name || pl.tags.brand || pl.tags.operator || kindLabel(pl.tags), sub: addressOf(pl.tags) || (pl.layer === 'transit' && pl.modes?.size ? [...pl.modes].join(', ') : ''), lat: pl.lat, lon: pl.lon, zoom: 18, tags: pl.tags, osm: pl.osmIds?.[0] || '', open: () => showPlace(pl) }; };
const pinHit = (p) => ({ g: 'own', kind: p.id === 'parked' ? vehicle().kind : 'Eigener Punkt', glyph: p.icon || PIN_DEF.icon, color: p.color || PIN_DEF.color, title: p.name || 'Punkt', sub: p.id === 'parked' && spotText(p) ? spotText(p) : p.name ? '' : `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`, lat: p.lat, lon: p.lon, pin: p.id, go: () => goToPin(p.id) });
const markHit = (m) => ({ g: 'own', kind: 'Markiert', glyph: 'star', tone: 'mark', title: m.name, sub: MARK_TYPES[m.type][0], lat: m.lat, lon: m.lon, go: () => goToMark(m) });
/** Sofort-Treffer aus allem, was gerade geladen ist (Fahrzeuge, Flugzeuge, Schiffe, Orte, Markierungen). */
function localResults(q) {
  const out = [], now = Date.now(), line = isLineQuery(q), prior = line ? 40 : -4;
  const add = (o) => { if (o.score >= 0.8 && Number.isFinite(o.lat) && Number.isFinite(o.lon)) out.push(o); };
  if (/^(?:notfall|notruf|sos|hilfe|unfall|112|erste hilfe|notaufnahme|defi|defibrillator|aed)$/.test(norm(q))) { const c = searchFrom(); add({ score: 1, prior: 60, g: 'own', kind: 'Hilfe', glyph: 'siren', color: '#dc2626', title: 'Notfall', sub: 'Standort zum Vorlesen, 112, Notaufnahme, Defibrillator', lat: c.lat, lon: c.lon, sos: true, go: () => sos.open() }); }
  for (const sg of vehicles) {
    if (!showsItem('vehicles', sg[0].id)) continue;
    const p = vehiclePos(sg, now); if (!p) continue;
    const nm = p.seg.name || '', sc = lineMatches(q, nm) ? 1 : fuzzyScore(q, nm) >= 0.97 ? 0.9 : 0;
    if (sc) add({ score: sc, prior, g: 'live', kind: 'Live', glyph: MODE_GLYPH[p.seg.mode] || 'bus-front', layer: 'vehicles', title: `${modeInfo(p.seg.mode)[0]} ${nm}`, sub: `nach ${p.seg.to}`, lat: p.lat, lon: p.lon, zoom: 15, open: () => showVehicle(sg) });
  }
  for (const f of flights) if (showsItem('flights', f.hex)) add({ score: Math.max(fuzzyScore(q, f.callsign), fuzzyScore(q, f.reg), norm(q) === f.hex ? 1 : 0), prior, g: 'live', kind: 'Live', glyph: flyOf(f)[0], layer: 'flights', title: f.callsign || f.reg || f.hex, sub: f.desc || f.type || flyOf(f)[1], lat: f.lat, lon: f.lon, zoom: 11, open: () => showFlight(f) });
  if (active('ships')) for (const sh of shipStream.ships.values()) if (sh.name && sh.lat != null && showsItem('ships', sh.mmsi)) add({ score: fuzzyScore(q, sh.name), prior, g: 'live', kind: 'Live', glyph: 'ship', layer: 'ships', title: sh.name, sub: shipTypeLabel(sh.shipType) || 'Schiff', lat: sh.lat, lon: sh.lon, zoom: 13, open: () => showShip(sh) });
  // Orte: nur die besten übernehmen (bei tausenden geladenen Orten sonst zu viel für die Liste)
  const at = searchFrom(), found = [], plans = indoor?.all() || [], planned = new Set(plans.map((x) => x.e.place.id));
  for (const [sc, pl] of matchPlaces(q, places, addressOf)) {
    if (planned.size && (pl.osmIds || [pl.id]).some((id) => planned.has(id))) continue;   // steht unten mit Etage
    found.push([sc * 100 - 11 * Math.log10(1 + distM(at.lat, at.lon, pl.lat, pl.lon) / 1000), sc, pl]);
  }
  for (const [, sc, pl] of found.sort((x, y) => y[0] - x[0]).slice(0, 50)) add({ ...placeHit(pl), score: sc, prior: pl.layer === 'transit' ? 4 : 5 });
  // Läden aus geöffneten Innenplänen: „Buchladen“ → Einkaufszentrum, Erdgeschoss
  for (const { plan, e } of plans) { const sc = textScore(q, e.title, `${e.kind} ${e.x.t.brand || ''}`, `${plan.name} ${e.where}`); if (sc >= 0.8) add({ score: sc, prior: 6, ...placeHit(e.place), sub: `${plan.name}, ${e.where}`, go: () => indoor.goTo(plan, e) }); }
  for (const { p, score } of pinMatches(q, S().pins)) add({ score, prior: 25, ...pinHit(p) });
  for (const { f, score } of favs.match(q)) add({ score, prior: 25, ...favs.hit(f) });
  for (const m of S().marks) if (m.lat != null) add({ score: fuzzyScore(q, m.name), prior: 15, ...markHit(m) });
  return out;
}
/** Vorschläge oben in der Liste: passende Ebenen zum Einschalten und Arten von Orten („Apotheken in der Nähe“). */
function topSuggestions(q) {
  const out = [], at = parseCoords(q) || parsePlus(q, searchFrom());
  if (at) return [pointHit(at)];
  const inWhere = splitIn(q);
  if (inWhere && !inWhere.loose) out.push({ top: true, kind: 'Suchen', glyph: 'search', tone: 'search', title: `${inWhere.cat[0]} in ${inWhere.where}`, sub: 'Alle auf der Karte', go: () => submitSearch(q) });
  for (const [label] of suggestCategories(q)) out.push({ top: true, kind: 'In der Nähe suchen', ...catLook(label), title: `${label} in der Nähe`, sub: 'Alle im Umkreis von 5 km', go: () => submitSearch(label) });
  if (norm(q).length >= 3) {
    for (const l of LAYERS) {
      if (fuzzyScore(q, l.name) < 0.9 && !norm(l.name).split(' ').some((w) => w.startsWith(norm(q)))) continue;
      const on = enabled(l.id);
      out.push({ top: true, kind: 'Ebene', glyph: l.glyph, layer: l.id, title: `${l.name} ${on ? 'ausblenden' : 'auf der Karte zeigen'}`, sub: '', go: () => { setLayer(l.id, !on); toast(`${l.name} ${on ? 'ausgeblendet' : 'eingeblendet'}`); } });
      if (out.length >= 4) break;
    }
  }
  return out.slice(0, 4);
}
// Symbol und Farbe einer Art von Ort („Apotheke“)
function catLook(label) {
  const k = QUICK.find((x) => norm(x[0]) === norm(label)); if (k) return { glyph: k[1], layer: k[2] };
  for (const [key, vals] of Object.entries(KIND)) for (const [v, l] of Object.entries(vals)) if (l === label) { const d = describe({ [key]: v }); return { glyph: d.glyph, layer: d.layer, tone: d.tone }; }
  return { glyph: 'search', tone: 'search' };
}
const pointHit = (at) => ({ top: true, kind: 'Koordinaten', glyph: 'crosshair', tone: 'coord', title: `${at.lat.toFixed(5)}, ${at.lon.toFixed(5)}`, sub: 'Punkt auf der Karte öffnen', go: () => { flyAbove(at.lat, at.lon, Math.max(map.getZoom(), 16)); openLater(() => showPin({ lat: at.lat, lon: at.lon })); } });

function renderSearch(list, busy, note = '', o = {}) {
  if (o.q !== undefined && o.q !== find.q) { find.kind = ''; find.open = false; $('#searchResults').scrollTop = 0; }
  Object.assign(find, { list, busy, note, ...o }); if (hidAt !== searchSeq) drawSearch();
}
// Liste weggetippt, während noch gesucht wird: Späte Treffer werden nur gemerkt, sie stehen da, sobald man das Suchfeld wieder antippt
let hidAt = -1;
function hideSearch() { $('#searchResults').classList.add('hidden'); hidAt = searchSeq; }
let hoursAsked = false;
function drawSearch() {
  const box = $('#searchResults'), { q, busy, note } = find, all = rank(find.list, searchFrom(), q), hits = all.filter((r) => !r.top), n = {};
  let hours = 0, openNow = 0, wait = false;
  for (const r of hits) {
    n[r.g] = (n[r.g] || 0) + 1;
    if (r.tags?.opening_hours) { r.st = hoursStatus(r.tags, r.lat, r.lon); if (!r.st) wait = true; else { hours++; if (r.st.state === 'open') openNow++; } }
  }
  // Auswertung der Öffnungszeiten wird erst bei Bedarf geladen, danach einmal neu zeichnen
  if (wait && !hoursAsked) { hoursAsked = true; loadHours().then(() => { if (!box.classList.contains('hidden') && find.list.length) drawSearch(); }).catch(($e) => { oops($e); }); }
  if (find.kind && !n[find.kind]) find.kind = ''; if (!openNow) find.open = false;
  const groups = HIT_GROUPS.filter(([g]) => n[g]), res = all.filter((r) => (r.top ? !find.kind && !find.open : (!find.kind || r.g === find.kind) && (!find.open || r.st?.state === 'open'))).slice(0, 40), shown = res.filter((r) => !r.top).length;
  for (const r of res) if (!r.top) r.away = mePos ? distM(mePos.lat, mePos.lon, r.lat, r.lon) : r.dist;   // angezeigt wird die Entfernung von mir, sortiert nach dem Kartenausschnitt
  searchRes = res;
  // „Jetzt geöffnet“ steht von Anfang an da (grau, bis die Zeiten geladen sind), sonst verrutschen die Knöpfe unter dem Finger
  const times = n.shop || n.food || n.poi, filters = groups.length > 1 || hours ? `<div class="hit-filter" role="group" aria-label="Treffer filtern">${groups.length > 1 ? `<button data-kind="" class="${find.kind ? '' : 'on'}">Alle</button>` : ''}${times ? `<button data-opennow class="${find.open ? 'on' : ''}"${openNow ? '' : ' disabled'}>${ic('clock', 'ic sm')} Jetzt geöffnet</button>` : ''}${groups.length > 1 ? groups.map(([g, l, gl]) => `<button data-kind="${g}" class="${find.kind === g ? 'on' : ''}">${ic(gl, 'ic sm')} ${esc(l)} <i>${n[g]}</i></button>`).join('') : ''}</div>` : '';
  const old = box.querySelector('.hit-filter')?.scrollLeft || 0;
  box.classList.remove('hidden');
  box.innerHTML = filters + (res.length ? res.map((r, i) => hitRow(r, i, q)).join('') : busy ? '' : `<div class="hit-none"><b>Nichts gefunden</b><small>${find.all ? 'Prüfe die Schreibweise oder nimm weniger Wörter, z. B. „Rewe Darmstadt“.' : 'Tippe auf „Alle Treffer suchen“ für die gründliche Suche.'}</small></div>`)
    + (busy ? '<div class="hit-busy"><span class="spinner"></span>Suche weiter …</div>' : '')
    + (shown > 1 || (!find.all && q) ? `<div class="hit-foot">${!find.all && q ? `<button class="btn" data-hall>${ic('search', 'ic sm')} Alle Treffer suchen</button>` : ''}${shown > 1 ? `<button class="btn" data-hmap>${ic('map', 'ic sm')} ${shown} auf der Karte zeigen</button>` : ''}</div>` : '')
    + (note ? `<div class="hit-note">${esc(note)}</div>` : '');
  if (old) box.querySelector('.hit-filter')?.scrollTo(old, 0);
}
const hitRow = (r, i, q, del) => `<div class="hit${r.top ? ' top' : ''}"><button data-i="${i}" class="sres">${hitIcon(r)}<span class="sres-txt"><span class="hit-t">${mark(r.title, q)}</span>${hitLine(r)}${r.st?.text ? `<small class="hit-st ${r.st.state}">${esc(r.st.text)}</small>` : ''}</span>${r.top ? '' : `<span class="sres-d">${fmtDist(r.away ?? r.dist)}</span>`}</button>${r.top ? '' : del ? `<button class="hit-go" data-hdel="${i}" aria-label="${esc(r.title)} aus dem Verlauf löschen">${ic('x', 'ic sm')}</button>` : `<button class="hit-go" data-go="${i}" aria-label="Route nach ${esc(r.title)}">${ic('route')}</button>`}</div>`;
// Zuletzt gewählte Suchtreffer (nur auf dem Gerät), erscheinen beim Antippen des leeren Suchfelds
const HIST_KEY = 'searchHist';
const loadHist = () => { try { const h = JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); return Array.isArray(h) ? h.filter((x) => x && typeof x.title === 'string' && Number.isFinite(x.lat) && Number.isFinite(x.lon)) : []; } catch ($e) { oops($e); return []; } };
const saveHist = (h) => { try { localStorage.setItem(HIST_KEY, JSON.stringify(h.slice(0, 15))); } catch ($e) { oops($e); /* voll */ } };
function remember(r) {
  if (r.top || r.sos || r.g === 'live' || !Number.isFinite(r.lat) || !Number.isFinite(r.lon)) return;   // Fahrzeuge fahren weiter: ihr Ort von eben hilft nicht
  const e = { title: String(r.title).slice(0, 120), sub: String(r.sub || '').slice(0, 120), kind: r.kind || '', glyph: r.glyph || 'map-pin', g: r.g || '', lat: r.lat, lon: r.lon, zoom: r.zoom || 17, t: Date.now() };
  for (const k of ['pin', 'fav', 'layer', 'tone', 'color', 'osm']) if (typeof r[k] === 'string' && r[k]) e[k] = r[k];
  saveHist([e, ...loadHist().filter((x) => !(x.title === e.title && distM(x.lat, x.lon, e.lat, e.lon) < 150))]);
}
/** Leeres Suchfeld: Arten von Orten zum Antippen, darunter die letzten Treffer */
function showHistory() {
  const from = mePos || searchFrom(), h = loadHist(), box = $('#searchResults'), own = S().pins.length + S().favs.length + S().marks.filter((m) => m.lat != null).length;
  Object.assign(find, { q: '', list: [], busy: false, note: '', kind: '', open: false, all: false });
  // Reihenfolge wie gespeichert (neueste zuerst), nicht nach Entfernung
  searchRes = h.map((x) => { const { glyph, layer, tone, color } = x, r = { ...x, glyph: iconName(glyph), layer: LAYER_BY_ID[layer] ? layer : '', tone, color: /^#[0-9a-f]{3,8}$/i.test(color || '') ? color : '', dist: distM(from.lat, from.lon, x.lat, x.lon), kind: x.kind === 'Zuletzt' ? '' : x.kind }; if (x.pin && S().pins.some((p) => p.id === x.pin)) r.go = () => goToPin(x.pin); else if (x.fav && favs.has(x.fav)) r.go = () => favs.go(x.fav); return r; });
  box.classList.remove('hidden'); box.scrollTop = 0;
  box.innerHTML = bases.quick() + `<div class="hit-quick${h.length ? ' two' : ''}" role="group" aria-label="In der Nähe suchen">${own ? `<button data-mine>${hitIcon({ glyph: 'star', tone: 'mark' })}<span>Eigene</span></button>` : ''}${QUICK.map(([l, g, y]) => `<button data-quick="${esc(l)}">${hitIcon({ glyph: g, layer: y })}<span>${esc(l)}</span></button>`).join('')}</div>`
    + (h.length ? `<div class="hit-head"><span>Zuletzt gesucht</span><button data-hclear>Alle löschen</button></div>${searchRes.map((r, i) => hitRow(r, i, '', true)).join('')}` : '');
}
/** Hinfliegen und den Ort in den Teil der Karte rücken, der über dem Info-Fenster frei bleibt (Hochformat) */
function flyAbove(lat, lon, zoom) {
  const s = map.getSize(), up = s.y > s.x * 1.15 ? s.y * 0.22 : 0, a = (map.getBearing?.() || 0) * Math.PI / 180, z = Math.min(zoom, map.getMaxZoom());
  map.flyTo(up ? map.unproject(map.project([lat, lon], z).add([up * Math.sin(a), up * Math.cos(a)]), z) : [lat, lon], z, { duration: 0.8 });
}
/** Treffer öffnen: hinfliegen, dann mit allen Angaben zeigen */
function openHit(r, fly = true) {
  closePanelId('detailSheet');   // Angaben zum vorigen Ziel: sonst blieben sie statt der neuen stehen
  if (r.go) { r.go(); return; }
  if (fly) { if (r.bounds) map.flyToBounds(r.bounds, { maxZoom: 17, duration: 0.8 }); else flyAbove(r.lat, r.lon, Math.max(map.getZoom(), r.zoom || 17)); }
  if (r.open) openLater(r.open, fly ? 850 : 0);
  else if (r.g === 'stop' && !(r.osm && !r.modes)) {
    if (fly) warmDepartures(r.lat, r.lon, r.title);
    openLater(() => showPlace({ id: 'tt:' + r.title + r.lat, layer: 'transit', lat: r.lat, lon: r.lon, tags: { name: r.title, public_transport: 'station' }, modes: new Set() }), fly ? 850 : 0);
  }
  else if (r.osm) openOsmHit(r);
  else showAddressHit(r);
}
$('#searchResults').addEventListener('click', (ev) => {
  const at = (s) => ev.target.closest(s); let b;
  if ((b = at('[data-base]'))) { closeSearch(); bases.go(b.dataset.base); return; }
  if (at('[data-hclear]')) { localStorage.removeItem(HIST_KEY); showHistory(); return; }
  if ((b = at('[data-hdel]'))) { const r = searchRes[+b.dataset.hdel]; if (r) saveHist(loadHist().filter((x) => !(x.title === r.title && x.lat === r.lat && x.lon === r.lon))); showHistory(); return; }
  if ((b = at('[data-quick]'))) { submitSearch(b.dataset.quick); return; }
  if (at('[data-mine]')) { ++searchSeq; $('#searchInput').blur(); renderSearch([...S().favs.map((f) => ({ score: 1, ...favs.hit(f) })), ...S().pins.map((p) => ({ score: 1, ...pinHit(p) })), ...S().marks.filter((m) => m.lat != null).map((m) => ({ score: 1, ...markHit(m) }))], false, '', { q: '', all: true, cat: 'Eigene' }); return; }
  if ((b = at('[data-kind]'))) { find.kind = b.dataset.kind; drawSearch(); return; }
  if (at('[data-opennow]')) { find.open = !find.open; drawSearch(); return; }
  if (at('[data-hall]')) { submitSearch(find.q); return; }
  if (at('[data-hmap]')) { const l = searchRes.filter((r) => !r.top); closeSearch(); showHits(l, find.kind ? HIT_GROUPS.find((x) => x[0] === find.kind)[1] : find.cat || find.q || 'Treffer', true); return; }
  if ((b = at('[data-go]'))) { const r = searchRes[+b.dataset.go]; if (!r) return; closeSearch(); remember(r); routing.open({ to: { name: r.title, lat: r.lat, lon: r.lon, ...(r.raw?.stopId ? { stopId: r.raw.stopId } : {}) }, mode: S().routeMode }); return; }
  b = at('[data-i]'); const r = b && searchRes[+b.dataset.i]; if (!r) return;
  closeSearch(); remember(r); openHit(r);
});
// ------------------------------------------------------------- Treffer als Symbole auf der Karte
const hitLayer = L.layerGroup().addTo(map); let hitSet = null;
function showHits(list, name, fit) {
  hitLayer.clearLayers(); hitSet = list.length ? { name: String(name).slice(0, 40), n: list.length } : null;
  for (const r of [...list].reverse()) { const m = new IconMarker([r.lat, r.lon], { renderer, size: SYM + 6, min: 24, key: 'hit:' + (r.osm || r.title + r.lat), glyph: r.glyph || 'map-pin', color: hitColor(r), ring: 'mark' }); m.on('click', (e) => { L.DomEvent.stop(e); openHit(r, false); }); hitLayer.addLayer(m); }
  // Ausschnitt um die nahen Treffer; einzelne weit entfernte sollen nicht bis ganz Deutschland herauszoomen
  if (fit && list.length) { let near = [...list].sort((a, b) => a.dist - b.dist).slice(0, 15); const lim = Math.max(3000, 4 * near[Math.min(2, near.length - 1)].dist); near = near.filter((r) => r.dist <= lim); map.fitBounds(L.latLngBounds(near.map((r) => [r.lat, r.lon])).pad(0.15), { maxZoom: 17 }); }
  renderChips();
}
const clearHits = () => { if (hitSet) showHits([], ''); };
// Adresse, Straße oder Stadt gesucht: nach dem Hinfliegen ein kleines Fenster mit „hierher“ (Bus & Bahn oder Auto)
function showAddressHit(r) {
  openLater(() => {
    showDetail(r.title, (r.sub ? `<div class="kind">${ic(r.glyph || 'map-pin', 'ic sm')} ${esc(r.sub)}</div>` : '') + routeRow(r.title, r.lat, r.lon), { type: 'hit', id: `${r.lat},${r.lon}` });
    if (!r.bounds) L.circleMarker([r.lat, r.lon], { renderer, radius: sizes.px() / 2 + 6, color: '#4dabf7', weight: 3, fill: false }).addTo(highlight);
  });
}
// Suchtreffer (Restaurant, Laden …) direkt mit allen Angaben öffnen: erst unter den geladenen Orten suchen, sonst das Objekt nachladen
async function openOsmHit(r) {
  stopLater(); const seq = osmWait = osmHitSeq, was = uiNow(), done = () => { if (osmWait === seq) osmWait = 0; };
  let shown = null;   // vorläufige Angaben aus der Suche, solange die vollständigen noch unterwegs sind
  // Nur öffnen, wenn inzwischen nichts anderes geöffnet und das Vorläufige nicht wieder geschlossen wurde
  const free = () => seq === osmHitSeq && (shown ? openDetail === shown : uiNow() === was);
  const landed = new Promise((res) => { setTimeout(res, 850); });   // so lange fliegt die Karte dorthin
  const local = places.find((pl) => pl.id === r.osm || pl.osmIds?.includes(r.osm))
    || places.find((pl) => pl.tags.name && norm(pl.tags.name) === norm(r.title) && distM(pl.lat, pl.lon, r.lat, r.lon) < 80) || (navigator.onLine === false ? favs.place(r.osm) : null);
  if (local) { await landed; if (free()) { done(); showPlace(local); } return; }
  const preview = (state) => {
    if (!free()) return; done();
    showDetail(r.title, (r.sub ? `<div class="kind">${ic(r.glyph || 'map-pin', 'ic sm')} ${esc(r.sub)}</div>` : '') + `<div class="muted" style="padding:6px 0">${state}</div>` + routeRow(r.title, r.lat, r.lon),
      { type: 'hit', id: r.osm });
    shown = openDetail;
    L.circleMarker([r.lat, r.lon], { renderer, radius: sizes.px() / 2 + 6, color: '#4dabf7', weight: 3, fill: false }).addTo(highlight);
  };
  const load = fetchOsmObject(r.osm, S().overpassUrl).catch(($e) => (oops($e), null));
  let x = await Promise.race([Promise.all([load, landed]).then(([o]) => o), new Promise((res) => { setTimeout(res, 1100); })]);
  if (x === undefined) { preview('<span class="spinner"></span>Lade alle Angaben …'); x = await load; }
  if (!x) { preview('Weitere Angaben sind gerade nicht abrufbar.'); return; }
  const layer = classifyAll(x.tags).find((l) => LAYER_BY_ID[l]) || 'services';
  if (free()) { done(); showPlace({ id: x.id, osmIds: [x.id], layer, lat: x.lat, lon: x.lon, tags: x.tags }); }
}

let typeT = null, typeRemoteT = null, enrichT = null;
// Trefferliste schließen und laufende Suchen verwerfen (sonst öffnet eine späte Antwort die Liste wieder)
function closeSearch() {
  ++searchSeq; clearTimeout(typeT); clearTimeout(typeRemoteT); clearTimeout(enrichT); forgetSearch(); forgetPlaces();
  if (find.busy) Object.assign(find, { q: '', busy: false });   // halbe Suche verwerfen: beim nächsten Antippen des Feldes neu suchen
  $('#searchResults').classList.add('hidden');
  if (document.activeElement === $('#searchInput')) $('#searchInput').blur();
}
/** Öffnungszeiten, genaue Art und Adresse der obersten Treffer nachladen (eine Abfrage, wenn die Liste zur Ruhe gekommen ist) */
function enrichSoon(my, ms = 700) {
  clearTimeout(enrichT);
  enrichT = setTimeout(async () => {
    const live = () => my === searchSeq && !$('#searchResults').classList.contains('hidden'); if (!live()) return;
    const need = rank(find.list, searchFrom(), find.q).filter((r) => r.osm && !r.full && !r.open && /^(shop|food|poi)$/.test(r.g)).slice(0, 20); if (!need.length) return;
    let m; try { m = await fetchOsmTags(need.map((r) => r.osm), S().overpassUrl); } catch ($e) { oops($e); return; }
    let changed = false;
    for (const r of need) { const t = m.get(r.osm); if (!t) continue; r.full = changed = true; r.tags = t; const d = describe(t); if (d.kind !== 'Ort') { r.color = ''; Object.assign(r, d); } const a = addressOf(t); if (a) r.sub = a; }
    if (changed && live()) drawSearch();
  }, ms);
}
// Auch beim erneuten Antippen: Nach „Zurück“ hat das Feld noch den Fokus, dann käme kein focus-Ereignis
for (const ev of ['focus', 'click']) $('#searchInput').addEventListener(ev, () => {
  if (!$('#searchResults').classList.contains('hidden')) return; const q = $('#searchInput').value.trim();
  hidAt = -1; if (!q) showHistory(); else if (find.q === q && (find.list.length || find.busy)) drawSearch(); else if (!find.q) $('#searchInput').dispatchEvent(new Event('input'));
  whenIdle(() => { if (document.activeElement === $('#searchInput')) matchPlaces('', places, addressOf); }, 600);   // Orte aufbereiten, bevor der erste Buchstabe kommt
});
$('#searchInput').addEventListener('input', () => {
  const q = $('#searchInput').value.trim();
  clearTimeout(typeT); clearTimeout(typeRemoteT); clearTimeout(enrichT);
  const my = ++searchSeq;
  if (!q) { showHistory(); return; }
  if (q.length < 2) { $('#searchResults').classList.add('hidden'); return; }
  let base = [], point = false;
  const local = () => { base = [...topSuggestions(q), ...localResults(q)]; point = base[0]?.kind === 'Koordinaten'; };
  typeT = setTimeout(() => {
    if (my !== searchSeq) return; local();
    if (base.length) renderSearch(base, q.length >= 3 && !point, '', { q, all: point, cat: '' });
    else if (q.length < 3) $('#searchResults').classList.add('hidden');
    else if (find.q === '' || $('#searchResults').classList.contains('hidden')) renderSearch([], true, '', { q, all: false, cat: '' });   // langsames Netz: zeigen, dass gesucht wird
  }, 80);
  // Ab 3 Zeichen: Haltestellen, Orte und Adressen beim Tippen (tippfehlertolerant, nahe zuerst)
  if (q.length >= 3) typeRemoteT = setTimeout(async () => {
    if (point) return;
    const at = searchFrom(), still = () => my === searchSeq && $('#searchInput').value.trim() === q; let r = [];
    try { r = fromTT(q, (await geocodeTT(q, at)).slice(0, 25)); } catch ($e) { oops($e); /* offline: was geladen ist, steht schon da */ }
    if (!still()) return;
    if (!base.length) local();
    const weak = q.length >= 4 && ![...base, ...r].some((x) => !x.top && x.score >= 0.88);
    renderSearch([...base, ...r], weak, '', { q, all: false, cat: '' });
    if (!weak) { enrichSoon(my); return; }
    // Nichts Passendes dabei („edeka potsdam“, Postleitzahl …): zweiten Dienst fragen
    let more = []; try { more = fromPhoton(q, await photon(`/api?q=${encodeURIComponent(q.slice(0, 120))}&lat=${at.lat.toFixed(3)}&lon=${at.lon.toFixed(3)}&limit=10&lang=de`)); } catch ($e) { oops($e); /* nicht erreichbar */ }
    if (still()) { renderSearch([...base, ...r, ...more], false, '', { q, all: false, cat: '' }); enrichSoon(my); }
  }, 260);
});
function submitSearch(q) { $('#searchInput').value = q; $('#searchForm').requestSubmit(); }
$('#searchForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('#searchInput').value.trim(); if (!q) return;
  $('#searchInput').blur();
  clearTimeout(typeT); clearTimeout(typeRemoteT); clearTimeout(enrichT);
  const my = ++searchSeq, near = searchFrom(), notes = [];
  const point = parseCoords(q) || parsePlus(q, near);
  if (point) { closeSearch(); pointHit(point).go(); return; }
  let all = localResults(q), pending = 0, cat = matchCategory(q), only = null;
  let catHits = 0;   // gibt es die Art in der Nähe, helfen weit entfernte Namensgleiche nicht
  const update = () => { if (my === searchSeq) renderSearch(only || (catHits ? all.filter((r) => r.src !== 'tt' || distM(near.lat, near.lon, r.lat, r.lon) < 15000) : all), pending > 0, notes.join(' · '), { q, all: true, cat: cat?.[0] || '' }); };
  const job = (fn) => { pending++; fn().catch(($e) => { oops($e); }).finally(() => { pending--; update(); if (!pending) enrichSoon(my, 250); }); };
  // Art von Ort („Apotheke“, „Packstation“ …): alle im Umkreis, gleich auch als Symbole auf der Karte
  const category = async (c, at, where) => {
    let r; try { r = await searchCategory(c[1], at.lat, at.lon, S().overpassUrl, 5000); } catch ($e) { oops($e); notes.push(`${c[0]}: Der Kartendienst antwortet gerade nicht`); return; }
    if (my !== searchSeq) return;
    const hits = r.map((x) => ({ ...placeHit(x), g: placeHit(x).g, score: 1, prior: 6, full: true, title: x.tags.name || x.tags.brand || x.tags.operator || c[0] })), inn = where ? ` in ${where}` : '';
    notes.push(!r.length ? `${c[0]}: nichts im Umkreis von 5 km` : r.more ? `${c[0]}${inn}: die nächsten ${r.length}` : `${c[0]}${inn}: ${r.length} im Umkreis von 5 km`);
    all.push(...hits); if (!hits.length) return;
    catHits += hits.length;
    if (where) only = hits; if (where && hidAt !== searchSeq) { map.setView([at.lat, at.lon], Math.max(12, Math.min(15, map.getZoom())), { animate: false }); }
    showHits(hits, `${c[0]}${inn}`, false);
  };
  update();
  // 1) Tippfehlertolerante Suche: Haltestellen, Orte, Adressen (Transitous)
  const first = geocodeTT(q, near), unsure = cat?.[2];
  job(async () => { const r = await first; if (my === searchSeq) all.push(...fromTT(q, r)); });
  // 2) Nominatim für Städte, Straßen und alles Weitere (max. 1 Anfrage/s)
  if (!cat || unsure) job(async () => {
    const wait = lastSearchAt + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (my !== searchSeq) return;
    lastSearchAt = Date.now();
    const raw = await searchPlaces(q, bboxOf(map.getBounds()));
    if (my === searchSeq) all.push(...fromNom(q, raw));
  });
  // 3) Art von Ort in der Nähe oder in einer Stadt („Apotheke in Potsdam“)
  const inn = cat ? null : splitIn(q);
  if (cat) job(async () => {   // nur ähnlich geschrieben, und eine Stadt heißt genau so („Büchen“, nicht „Bücher“): die Stadt ist gemeint
    if (unsure && fromTT(q, await first.catch(($e) => (oops($e), []))).some((r) => r.g === 'city' && r.score >= 0.99)) { cat = null; return; }
    if (my === searchSeq) await category(cat, near);
  });
  else if (inn) job(async () => {
    const l = rank(fromTT(inn.where, await geocodeTT(inn.where, near)), near, inn.where), p = l.find((r) => r.g === 'city' && r.score >= 0.95) || (inn.loose ? null : l.find((r) => r.score >= 0.88));
    if (p && my === searchSeq) { cat = inn.cat; await category(inn.cat, p, p.title); }
  });
  // 4) Linie/Zug („ICE 175“, „RE7“, „S3“, „Bus 5“): Fahrten im weiteren Umkreis
  if (isLineQuery(q)) {
    job(async () => {
      const ld = isLongDistance(q), bus = /^(bus|\d)/i.test(q.trim()), d = ld ? 2.5 : bus ? 0.3 : 1.2;
      const list = await fetchVehicles({ s: near.lat - d, w: near.lon - d * 1.6, n: near.lat + d, e: near.lon + d * 1.6 }, ld ? 6 : bus ? 11 : 8);
      if (my !== searchSeq) return;
      const seenTrip = new Set();
      for (const sg of list) {
        const p = vehiclePos(sg, Date.now()), id = String(sg[0].id);
        if (!p || !lineMatches(q, p.seg.name) || seenTrip.has(id)) continue;
        seenTrip.add(id);
        all.push({ score: 1, prior: 40, g: 'live', kind: 'Live', glyph: MODE_GLYPH[p.seg.mode] || 'train-front', layer: 'vehicles', title: `${modeInfo(p.seg.mode)[0]} ${p.seg.name}`, sub: `${p.seg.from} → ${p.seg.to}`, lat: p.lat, lon: p.lon, go: () => goToTrip(id, p.seg.name, modeInfo(p.seg.mode)[0]) });
      }
      if (!seenTrip.size) notes.push('Keine fahrende Linie/kein Zug mit dieser Nummer in der Nähe');
    });
  }
});

// ---------------------------------------------------------------------------
// Standort
let meMarker = null, meAcc = null, watchId = null, firstFix = true, meOld = null;   // meOld: blasser Punkt am letzten Standort, solange noch gesucht wird
let locResume = false;
// Blickrichtung: Kompass (nativ, sonst Browser-Sensor); beim Fahren/Gehen zählt die GPS-Bewegungsrichtung
let compassDeg = null, compassLow = false, gpsDeg = null, gpsDegAt = 0, compassWeb = false, compassHas = true;
const ME_HTML = `<div class="me-wrap"><div class="me-dir"><div class="me-cone"></div></div><div class="me"></div></div>`;
function meHeading() {
  if (gpsDeg != null && (inCarN >= 8 || Date.now() - gpsDegAt < 4000)) return [gpsDeg, false];
  return compassDeg == null ? null : [compassDeg, compassLow];
}
// Im Fahrzeug zählt die GPS-Richtung: Kompass-Sensoren aus (spart Strom, und zwischen Blech und Motor zeigen sie ohnehin falsch).
// An der Ampel bleibt die letzte Richtung stehen; erst wer 45 s langsam ist, z. B. ausgestiegen, bekommt den Kompass zurück
let inCarN = 0, inCarAt = 0;
function compassCar(v, h) {
  const t = Date.now();
  if (v > 5 && Number.isFinite(h)) { inCarAt = t; if (inCarN < 8 && ++inCarN === 8) setCompass(false); } else if (inCarN >= 8 && t - inCarAt > 45000) { inCarN = 0; setCompass(true); } else if (inCarN < 8 && v < 2) inCarN = 0;
}
let meRot = null;
const glide = createGlide({ map,
  place(ll, head, put) {
    if (!meMarker) return;
    meMarker._latlng = L.latLng(ll); const el = meMarker._icon; if (!el || !meMarker._map) return;
    put(el);
    if (head == null) return;
    const w = el.querySelector('.me-wrap'); if (!w) return;
    if (!w.classList.contains('has-dir')) w.classList.add('has-dir');
    meRot = meRot == null ? head : meRot + ((((head - meRot) % 360) + 540) % 360 - 180);
    const tf = `rotate(${(meRot + mapBear()).toFixed(1)}deg)`, d = w.querySelector('.me-dir'); if (d._tf !== tf) { d._tf = tf; d.style.transform = tf; d.style.transitionProperty = 'opacity'; }
  },
  snap: (lat, lon, acc) => routing.snap(lat, lon, acc), passed: (r, m) => routing.passed(r, m),
  want: (o) => { const f = freeMap(map.getSize()); return L.point(f.x, f.y0 + (f.y1 - f.y0) * (o.y || 0.55)); },
  symbols: () => { for (const r of [renderer, liveRenderer]) if (r._map) r._reset(); },
  quick: () => { for (const r of canvases()) quickDraw(r, map); },
  busy: () => !!map.touchGestures?._gesture || !!map.dragging?._draggable?._moving,
});
function drawHeading() {
  const el = meMarker?.getElement()?.querySelector('.me-wrap'); if (!el) return;
  const h = meHeading();
  el.classList.toggle('has-dir', !!h);
  el.classList.toggle('low', !!h?.[1]);
  if (!h || glide.driving()) return;   // beim Fahren dreht glide.js den Zeiger in jedem Bild mit
  // kürzester Drehweg, damit der Zeiger bei 359° → 1° nicht einmal herumwirbelt
  meRot = meRot == null ? h[0] : meRot + ((((h[0] - meRot) % 360) + 540) % 360 - 180);
  const d = el.querySelector('.me-dir'); d._tf = ''; d.style.transitionProperty = ''; d.style.transform = `rotate(calc(${meRot}deg + var(--bearing, 0deg)))`;
}
window.__umsichtHeading = (deg, low) => { if (!Number.isFinite(+deg)) return; compassDeg = ((+deg % 360) + 360) % 360; compassLow = !!low; glide.look(compassDeg); drawHeading(); camConeKick(); camCheckSoon(); };
function onWebOrientation(e) {
  let a = null;
  if (Number.isFinite(e.webkitCompassHeading)) a = e.webkitCompassHeading;
  else if (e.absolute && Number.isFinite(e.alpha)) a = 360 - e.alpha;
  if (a == null) return;
  window.__umsichtHeading(a + (screen.orientation?.angle || 0), false);
}
function setCompass(on) {
  if (!on) { compassDeg = null; glide.look(null); }
  if (nativeHas('compass')) { compassHas = nativeSync('compass', !!on) !== false; return; }
  if (on && !compassWeb) { window.addEventListener('deviceorientationabsolute', onWebOrientation); compassWeb = true; }
  if (!on && compassWeb) { window.removeEventListener('deviceorientationabsolute', onWebOrientation); compassWeb = false; }
}
function stopLocate(hide = true) {
  if (watchId === NAT) nativeSync('locate', false); else if (watchId != null) navigator.geolocation.clearWatch(watchId);
  watchId = null; inCarN = 0; seekEnd(); if (hide) oldDot(null); if (precise && mePos) saveFix();
  setCompass(false);
  $('#btnLocate').classList.remove('active');
  if (hide) { const f = meFollow.facing(); meFollow.end(); if (f) map.setBearing(0, { animate: true, duration: 0.4 }); locButtons(); }
  if (hide) { if (meMarker) map.removeLayer(meMarker); if (meAcc) map.removeLayer(meAcc); meMarker = meAcc = null; meRot = null; glide.reset(); }
  mePos = null; camClear();
  if (hide) camBg(false); // Standort bewusst aus: auch im Hintergrund nicht mehr warnen
}

// ---------------------------------------------------------------------------
// Blitzerwarner: Kegel in Fahrt-/Blickrichtung, darin liegende Blitzer (OSM highway=speed_camera)
let mePos = null;
/** Standort für Zielführung und Parken: nur eine wirkliche Ortung, nicht der letzte bekannte Standort von vorhin */
function liveFix() { return mePos && !mePos.old ? { ...mePos } : null; }
const camHalf = () => Math.min(80, Math.max(10, (S().camWarnAngle || 60) / 2)); // halber Öffnungswinkel des Kegels in Grad
const cam = { from: 0, items: [], at: null, t: 0, tried: 0, busy: false, warned: new Map(), said: new Map(), cone: null, pin: null, shown: null, dir: null };
const bearingTo = (a, b) => {
  const r = Math.PI / 180, y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r);
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
  return ((Math.atan2(y, x) / r) + 360) % 360;
};
const destPoint = (p, brg, m) => {
  const r = Math.PI / 180, d = m / 6371000, la = p.lat * r, lo = p.lon * r, t = brg * r;
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(t));
  const lo2 = lo + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return [la2 / r, lo2 / r];
};
async function camLoad() {
  // Blitzer im Umkreis von ~4 km laden; erst wieder, wenn man 2,5 km weiter ist oder nach 30 min (Fair Use: höchstens 1×/min)
  const p = mePos;
  if (cam.busy || !p || Date.now() - cam.tried < 60000) return;
  if (cam.at && distM(cam.at.lat, cam.at.lon, p.lat, p.lon) < 2500 && Date.now() - cam.t < 30 * 60000) return;
  cam.busy = true; cam.tried = Date.now();
  const dLat = 4000 / 111320, dLon = dLat / Math.max(0.2, Math.cos(p.lat * Math.PI / 180));
  try {
    const items = await fetchPlaces({ bbox: { s: p.lat - dLat, n: p.lat + dLat, w: p.lon - dLon, e: p.lon + dLon }, layerIds: ['speedcams'], overpassUrl: S().overpassUrl, max: 2000 });
    cam.items = items.filter((x) => x.layer === 'speedcams' || x.tags?.highway === 'speed_camera');
    cam.at = { lat: p.lat, lon: p.lon }; cam.t = Date.now();
  } catch ($e) { oops($e); /* nächster Versuch frühestens in einer Minute */ } finally { cam.busy = false; }
  camCheck();
}
// Im Hintergrund übernimmt ein Android-Dienst (eigenes GPS, Overpass, Benachrichtigung); Start nur bei sichtbarer App
let camBgOn = false;
function camBg(on) {
  on = !!(on && S().camWarn && S().camWarnBg);
  if (!nativeHas('camWarnService') || (!on && !camBgOn)) return;
  camBgOn = on;
  nativeSync('camWarnService', on, S().camWarnSec, S().overpassUrl || '', Math.round(camHalf() * 2), camVoiceOn());
}
const camVoiceOn = () => voiceOn() && S().camVoice !== false;   // sonst nur der Warnton
let camSoonT = 0;
function camCheckSoon() { if (S().camWarn && mePos && !camSoonT) camSoonT = setTimeout(() => { camSoonT = 0; camCheck(); }, 1000); }
function camClear() {
  if (cam.cone) { map.removeLayer(cam.cone); cam.cone = null; }
  camHide();
}
// Kegel zeichnen: Spitze am Standort, Mitte in der angezeigten Richtung cam.dir
function camConeDraw() {
  if (!mePos || cam.dir == null) return;
  const p = mePos, half = camHalf(), range = camReach(S().camWarnSec, Number.isFinite(p.speed) && p.speed >= 0 ? p.speed : null, 0);
  const pts = [[p.lat, p.lon]];
  for (let i = 0; i <= 12; i++) pts.push(destPoint(p, cam.dir - half + i * half / 6, range));
  if (!cam.cone) cam.cone = L.polygon(pts, { renderer: coneRenderer, color: '#e11d48', weight: 1, opacity: 0.6, fillOpacity: 0.08, dashArray: '4 6', interactive: false }).addTo(map);
  else cam.cone.setLatLngs(pts);
}
// Richtung des Kegels gleitet in jedem Bild ein Stück zur gemessenen Richtung (statt im Sekundentakt zu springen)
let camConeTs = 0;
const camConeLoop = frameLoop((ts) => {
    const h = meHeading();
    if (!cam.cone || !h || cam.dir == null || document.hidden) return undefined;
    const diff = (((h[0] - cam.dir) % 360) + 540) % 360 - 180;
    const dt = Math.min(100, ts - camConeTs); camConeTs = ts;
    if (Math.abs(diff) < 0.4) { cam.dir = h[0]; camConeDraw(); return undefined; }
    cam.dir = (cam.dir + diff * (1 - Math.exp(-dt / 120)) + 360) % 360;
    camConeDraw();
    return 30;
});
function camConeKick() {
  if (camConeLoop.on || !cam.cone || !S().camWarn) return;
  camConeTs = performance.now(); camConeLoop.start();
}
function camHide() {
  const el = document.getElementById('camWarn'); if (el && !el.classList.contains('hidden')) { el.className = 'camwarn hidden'; el.innerHTML = ''; }
  if (cam.pin) { map.removeLayer(cam.pin); cam.pin = null; }
  cam.shown = null;
}
function camCheck() {
  if (!S().camWarn || !mePos) { camClear(); return; }
  camLoad();
  const p = mePos, h = meHeading(), v = Number.isFinite(p.speed) && p.speed >= 0 ? p.speed : null, nav = !!routing.ahead(p.lat, p.lon);
  if (nav || !h) { if (cam.cone) { map.removeLayer(cam.cone); cam.cone = null; } }   // Zielführung: Es zählt die Strecke, nicht der Kegel
  if (!nav && !h) { camHide(); return; }   // ohne Richtung kein Kegel
  const half = camHalf();
  if (!nav) {
    // Kegel auf der Karte (dreht weich zur neuen Richtung, siehe camConeKick)
    if (cam.dir == null || !cam.cone) cam.dir = h[0];
    camConeDraw(); camConeKick();
  }
  // Der nächste Blitzer voraus, in dessen Bereich man ist
  let best = null;
  for (const c of cam.items) {
    const d = distM(p.lat, p.lon, c.lat, c.lon), on = c.id === cam.shown, area = camReach(S().camWarnSec, v, +/^\d+/.exec(c.tags?.maxspeed || '')?.[0] || 0), max = on ? Math.max(area * 1.3, cam.from) : area;
    if (d > Math.max(1500, area * 2)) { cam.warned.delete(c.id); cam.said.delete(c.id); }
    if (d > max || (!on && v != null && v < 2)) continue;   // im Stehen keine neue Warnung; wer bremst oder an der Ampel steht, bleibt gewarnt
    if (nav) { const a = routing.ahead(c.lat, c.lon); if (a && a.d > -5 && a.d <= max && (!best || a.d < best.d)) best = { c, d: Math.max(0, a.d), way: a.way }; continue; }
    if (d > 40 && Math.abs(((bearingTo(p, c) - h[0]) % 360 + 540) % 360 - 180) > half) continue;
    if (!best || d < best.d) best = { c, d, way: '' };
  }
  if (!best) { camHide(); return; }   // nichts voraus: nichts anzeigen
  if (best.c.id !== cam.shown) cam.from = best.d + 60;
  const t = best.c.tags || {}, ms = /^\d+/.exec(t.maxspeed || '')?.[0], id = best.c.id, first = !cam.warned.has(id), kmh = v == null ? null : Math.round(v * 3.6), fast = !!ms && kmh != null && kmh > +ms + 3;
  const el = document.getElementById('camWarn'), cls = `camwarn alert${fast ? ' fast' : ''}`; if (el.className !== cls) el.className = cls;
  const dist = best.d < 1000 ? `${Math.round(best.d / 10) * 10} m` : `${(best.d / 1000).toFixed(1).replace('.', ',')} km`;
  const street = best.way || t['addr:street'] || t.name || 'Fest installiert';
  el.innerHTML = `${ms ? `<span class="cw-speed">${esc(ms)}</span>` : `<span class="cw-ico">${ic('camera')}</span>`}<span class="cw-txt"><b>${best.d < 25 ? 'Blitzer hier' : `Blitzer in ${v >= 3 ? `${Math.max(1, Math.round(best.d / v))} s` : dist}`}</b><small>${v >= 3 && best.d >= 25 ? `${dist} · ` : ''}${esc(street)}${ms ? ` · erlaubt ${esc(ms)}` : ''}</small></span>${kmh == null ? '' : `<span class="cw-now"><b>${kmh}</b><small>km/h</small></span>`}<i class="cw-bar" style="width:${Math.round(100 * Math.max(0, Math.min(1, 1 - best.d / cam.from)))}%"></i>`;
  if (cam.shown !== id || !cam.pin) {
    if (cam.pin) map.removeLayer(cam.pin);
    cam.pin = L.marker([best.c.lat, best.c.lon], { interactive: false, keyboard: false, zIndexOffset: 3000, icon: L.divIcon({ className: 'cam-pin', html: `<i></i><span>${ms ? esc(ms) : ic('camera')}</span>`, iconSize: [44, 44], iconAnchor: [22, 22] }) }).addTo(map);
  }
  if (first) { cam.warned.set(id, Date.now()); try { navigator.vibrate?.([250, 120, 250]); } catch ($e) { oops($e); /* egal */ } if (!(document.hidden && camBgOn)) tone(fast ? 'camNow' : 'cam'); }
  // Ansagen beim Fahren, auch ohne Zielführung. Im Hintergrund spricht der Dienst.
  if (soundOn() && !(document.hidden && camBgOn)) {
    const text = camSpeech(cam.said.get(id) || 0, best.d, v, +ms || 0);
    if (text) {
      cam.said.set(id, best.d);
      if (camVoiceOn()) setTimeout(() => { if (camVoiceOn() && S().camWarn) say(text, false, first ? '' : 'camNow'); }, first ? 850 : 0);   // erst nach dem Ton
      else if (!first) tone('camNow');   // kurz davor noch einmal, dringender
    }
  }
  cam.shown = id;
}
/** Blitzerwarner ein-/ausschalten (Einstellungen und Auto-Zielführung) */
/** Vor dem ersten Einschalten von Hand: Rechtshinweis bestätigen lassen. true = darf angehen */
function camLaw() {
  if (S().camLaw) return Promise.resolve(true);
  document.getElementById('lawPop')?.remove();
  return new Promise((res) => {
    const pop = document.createElement('div'); pop.id = 'lawPop'; pop.className = 'pop-wrap';
    pop.innerHTML = `<div class="pop" role="alertdialog" aria-modal="true" aria-labelledby="lawT" aria-describedby="lawD"><div class="tour-head"><div class="pop-ico warn">${ic('triangle-alert')}</div><h3 id="lawT">Rechtlicher Hinweis zum Blitzerwarner</h3></div>
      <p id="lawD">${LAW}</p><p class="muted">Für die Nutzung bist du selbst verantwortlich. Das hier ist keine Rechtsberatung.</p>
      <div class="btn-row"><button class="btn" data-no>Nicht einschalten</button><button class="btn primary" data-yes>Verstanden, einschalten</button></div></div>`;
    const end = (ok) => { pop.remove(); lawEnd = null; if (ok) settings.set({ camLaw: true }); res(ok); };
    lawEnd = () => end(false);
    pop.onclick = (e) => { if (e.target.closest('[data-yes]')) end(true); else if (e.target === pop || e.target.closest('[data-no]')) end(false); };
    document.body.appendChild(pop); pop.querySelector('[data-no]').focus({ preventScroll: true });
  });
}
let lawEnd = null;
async function askCamWarn(on) { if (on && !await camLaw()) return false; setCamWarn(on); return true; }
function setCamWarn(on) {
  settings.set({ camWarn: !!on });
  if (!on) { camClear(); camBg(false); return; }
  toneReady();
  if (watchId == null) meFollow.start();
  camCheck();
  if (S().camWarnBg && nativeHas('notifyPermission')) nativeCall('notifyPermission');
}
window.__glide = glide;
window.__camTest = { cam, setPos: (lat, lon, deg, speed) => { mePos = { lat, lon, speed }; gpsDeg = deg; gpsDegAt = Date.now(); camCheck(); } }; // für Tests
$('#btnLocate').onclick = () => {
  if (routing.running()) { routing.center(); return; }   // Route läuft: Karte wieder mitführen, nie den Standort ausschalten
  // Karte läuft schon mit: Standort ausschalten. Sonst hinführen und mitlaufen
  if (watchId != null && meFollow.on()) {
    // Ungeduldig getippt, während noch gesucht wird: nicht ausschalten und nicht neu anfangen
    const now = Date.now(); if (precise && now - shownAt < 3000) return;
    if (locState === 'off') { asked = true; locHelp(false); return; }
    if (!precise && (now - seekAt < 20000 || now - offAt > 5000)) { const wait = now - seekAt < 20000; if (!wait) offAt = now; if (!meMarker) firstFix = true;
      toast(wait ? 'Suche Standort …' : 'Suche noch. Noch einmal tippen schaltet den Standort aus'); return; }
    stopLocate(); try { localStorage.setItem('locOn', '0'); } catch ($e) { oops($e); /* voll */ } toast('Standort ausgeschaltet'); return;
  }
  meFollow.start();
};
// Karte läuft mit dem Standort mit und dreht sich auf Wunsch in Blickrichtung (follow.js)
const meFollow = createFollow({ map, glide, me: () => (watchId != null && meMarker ? meMarker.getLatLng() : null), locate: () => startLocate(true), heading: () => meHeading()?.[0] ?? null,
  guided: () => routing.guided(), paused: () => stack.includes('detailSheet') || stack.includes('routeSheet'), begin: () => stopFollow(), changed: () => locButtons() });
let faceT = 0;
function locButtons() {
  const l = $('#btnLocate'), f = $('#btnFace'), on = watchId != null, run = meFollow.on() || routing.follows(), face = meFollow.facing() || routing.facing();
  l.classList.toggle('follow', on && run); l.setAttribute('aria-label', on && run && !routing.running() ? 'Standort ausschalten' : on ? 'Zu meinem Standort, Karte läuft mit' : 'Mein Standort');
  f.classList.toggle('active', face); f.setAttribute('aria-pressed', face); f.setAttribute('aria-label', face ? 'Norden nach oben' : 'Karte in Blickrichtung drehen');
}
$('#btnFace').onclick = () => {
  if (routing.guided()) { routing.face(); locButtons(); return; }
  if (meFollow.facing()) { meFollow.north(); map.setBearing(0, { animate: true, duration: 0.4 }); toast('Norden ist oben'); return; }
  meFollow.start(true); toast('Karte dreht sich in Blickrichtung'); clearTimeout(faceT);
  faceT = setTimeout(() => {
    if (!meFollow.facing() || document.hidden) return; const h = meHeading();
    if (!h) toast(compassHas ? 'Blickrichtung noch nicht bekannt – Handy kurz bewegen' : 'Dieses Handy hat keinen Kompass: Die Karte dreht sich, sobald du dich bewegst');
    else if (h[1]) toast('Kompass ungenau: Handy in der Luft eine Acht schreiben');
  }, 3500);
};
// Standort schnell zeigen: 1) letzter bekannter Standort des Geräts bzw. der App (sofort), 2) grobe Ortung über
// Netz/WLAN (meist < 1 s), 3) genaue GPS-Ortung ersetzt beides. Grobe Werte werden blasser gezeichnet.
let precise = false, lastFixSaved = 0, locErrAt = 0;
function onFix(c, coarse) {
  if (coarse && precise) return; // genaue Ortung ist schon da
  oldDot(null);
  const ll = [c.latitude, c.longitude];
  if (Number.isFinite(c.heading) && Number.isFinite(c.speed) && c.speed > (compassDeg == null ? 1.5 : 2.5)) {   // zu Fuß zählt der Kompass: Man schaut nicht immer dorthin, wo man hingeht
    gpsDeg = c.heading; gpsDegAt = Date.now(); }
  if (!coarse) compassCar(c.speed, c.heading);
  if (!meMarker) {
    shownAt = Date.now();
    meAcc = L.circle(ll, { radius: c.accuracy || 50, color: '#38bdf8', weight: 1, fillOpacity: 0.1, interactive: false }).addTo(map);
    meMarker = L.marker(ll, { icon: L.divIcon({ className: '', html: ME_HTML, iconSize: [100, 100], iconAnchor: [50, 50] }), zIndexOffset: 2000, keyboard: false, interactive: false }).addTo(map);
  }
  // Punkt gleitet (glide.js); der Genauigkeitskreis folgt nur bei Meldungen und ist beim Fahren mit gutem Empfang aus
  if (!coarse) { precise = true; goodAt = Date.now(); if (seekT) seekEnd(); }
  glide.fix(c); const s = glide.shown() || ll, hideAcc = c.speed > 2 && c.accuracy < 40;
  if (hideAcc !== !!meAcc._gone) { meAcc._gone = hideAcc; meAcc.setStyle({ opacity: hideAcc ? 0 : 1, fillOpacity: hideAcc ? 0 : 0.1 }); }
  if (!hideAcc) meAcc.setLatLng(s).setRadius(c.accuracy || 50);
  meMarker.getElement()?.querySelector('.me-wrap')?.classList.toggle('approx', !precise);
  drawHeading();
  mePos = { lat: c.latitude, lon: c.longitude, speed: c.speed, acc: c.accuracy, t: Date.now(), seen: c.seen || Date.now() }; mePos.old = mePos.t - mePos.seen > 30000;
  if (!coarse) routing.fix(); sos.fix(); share.fix();
  camCheck();
  if (!camBgOn && S().camWarn && S().camWarnBg && !document.hidden) camBg(true);
  if (firstFix) { firstFix = false; meFollow.arrive(meFollow.facing() ? 14 : 16); }
  if (!$('#btnLocate').classList.contains('active')) { $('#btnLocate').classList.add('active'); locButtons(); }
  if (!coarse && Date.now() - lastFixSaved > 30000) saveFix();
}
/** Genauen Standort merken: nur auf dem Gerät, für den schnellen Start beim nächsten Mal */
function saveFix() {
  lastFixSaved = Date.now();
  try { localStorage.setItem('lastFix', JSON.stringify({ lat: +mePos.lat.toFixed(5), lon: +mePos.lon.toFixed(5), acc: Math.round(mePos.acc || 0), t: mePos.seen || mePos.t })); } catch ($e) { oops($e); /* voll */ }
}
/** Letzter Standort (höchstens einen Tag alt), solange der neue gesucht wird: blasser Punkt mit Alter. Nur zum Ansehen, nirgends als Standort benutzt */
function oldDot(p) {
  if (meOld) { map.removeLayer(meOld); meOld = null; }
  if (p) meOld = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="me-old"><div class="me"></div><small>${esc(agoShort(p.t))}</small></div>`, iconSize: [100, 60], iconAnchor: [50, 15] }), zIndexOffset: 1900, keyboard: false, interactive: false }).addTo(map);
}
// Android meldet den Standort direkt (Locator.kt). Im Browser und als Reserve: navigator.geolocation
const NAT = 'nat';
let seekAt = 0, seekT = 0, seekNet = true, tipShown = false, fineTold = false, gpsAt = 0, goodAt = 0, shownAt = 0, offAt = 0, locKeep = null, asked = false, locState = '';   // locState: letzte Antwort von Android (ok | off | ask), ask: die Frage nach der Berechtigung ist offen; asked: Knopf gedrückt, nicht nur im Hintergrund eingeschaltet
function seekText() {
  const s = Math.round((Date.now() - seekAt) / 1000);
  if (watchId == null || precise || s < 6 || routing.running() || (meMarker && s > 60)) { setStatus('locate', ''); return; }
  setStatus('locate', `Suche ${meMarker ? 'genauen ' : ''}Standort seit ${s < 90 ? s + ' s' : Math.round(s / 60) + ' min'}${s < 15 ? '' : !seekNet ? ' · drinnen hilft die Ortung über WLAN (Android-Einstellungen, Standort)' : ' · am Fenster oder draußen geht es schneller'}`);
  if (s >= (seekNet ? 25 : 10) && !meMarker) slowHelp();
}
function seekEnd() { clearInterval(seekT); seekT = 0; setStatus('locate', ''); }
window.__umsichtLoc = (x) => {
  if (x.st) locState = x.st;
  if (watchId !== NAT) return;
  if (x.st === 'denied') { toast('Standort: Berechtigung verweigert'); stopLocate(true); locHelp(true); return; }
  if (x.st === 'off') { locHelp(false); return; }
  if (x.st) { if (openDetail?.type === 'loc') closePanelId('detailSheet'); return; }
  if ('net' in x) { seekNet = x.net; if (seekNet && openDetail?.id === 'slow') closePanelId('detailSheet'); seekText(); return; }
  if (!Number.isFinite(x.lat) || !Number.isFinite(x.lon) || x.age > 20000) return;
  const now = Date.now(), net = x.src === 'net', silent = now - Math.max(gpsAt, seekAt) > 15000;
  if (net && now - gpsAt < 15000) return;   // GPS ist da und genauer
  if (!net) gpsAt = now;
  // Netz-Standort: grob, solange das GPS noch suchen kann. Schweigt es länger, zählt auch ein guter Netz-Standort (drinnen, Handy ohne GPS)
  onFix({ latitude: x.lat, longitude: x.lon, accuracy: x.acc ?? 100, speed: x.spd ?? null, heading: x.dir ?? null, seen: now - (x.age || 0) }, net && x.fine !== false && !(silent && x.acc <= 60));
  if (openDetail?.type === 'loc' && openDetail.id === 'slow') closePanelId('detailSheet');
  if (x.fine === false && asked && !fineTold && !routing.running() && nativeHas('locateSetup')) { fineTold = true; roughHelp(); }
};
/** Es dauert, und die Netz-Ortung ist am Handy aus (oder liefert nichts): einmal je Start sagen, wie es schneller geht */
function slowHelp() {
  if (tipShown || !asked || locState === 'off' || locState === 'ask' || openDetail || stack.length || document.hidden || routing.running() || localStorage.getItem('locTip') === '0' || !nativeHas('locateSetup')) return;
  tipShown = true;
  showDetail('Standort dauert länger', `<p>Dein Handy ortet gerade nur über Satelliten. Draußen dauert das meist unter einer Minute, in Gebäuden klappt es oft gar nicht.</p>
    <p><b>Schneller geht es mit WLAN und Mobilfunk.</b> ${seekNet ? 'Davon kommt an deinem Handy gerade nichts an. Sieh nach, ob es eingeschaltet ist' : 'Das ist an deinem Handy ausgeschaltet. So geht es an'}: Android-Einstellungen → Standort → Standortdienste → „Network location“ (GrapheneOS) oder „Standortgenauigkeit“ (Google).</p>
    <div class="btn-row"><button class="btn primary" id="locSet">${ic('settings', 'ic sm')} Android-Einstellungen öffnen</button><button class="btn" id="locNo">Nicht mehr zeigen</button></div>
    <div class="muted small">Die App sucht im Hintergrund weiter. Das Fenster schließt sich, sobald dein Standort da ist.</div>`, { type: 'loc', id: 'slow' });
  $('#locSet').onclick = () => nativeSync('locateSetup', false);
  $('#locNo').onclick = () => { try { localStorage.setItem('locTip', '0'); } catch ($e) { oops($e); /* voll */ } closePanelId('detailSheet'); };
}
/** Android gibt nur den ungefähren Standort heraus (auf rund zwei Kilometer genau) */
function roughHelp() {
  showDetail('Nur ungefährer Standort', `<p>Android gibt All-Maps nur deinen ungefähren Standort, auf etwa zwei Kilometer genau. Für den genauen Punkt und die Navigation: „Berechtigungen“ → „Standort“ → „Genauen Standort verwenden“ einschalten.</p>
    <div class="btn-row"><button class="btn primary" id="locSet">${ic('settings', 'ic sm')} Android-Einstellungen öffnen</button></div>`, { type: 'loc', id: 'rough' });
  $('#locSet').onclick = () => { closePanelId('detailSheet'); nativeSync('locateSetup', true); };
}
/** Standort geht nicht: sagen, woran es liegt, und die passende Android-Seite anbieten */
function locHelp(app) {
  if (!asked || routing.running() || !nativeHas('locateSetup')) { toast(app ? 'Standort: Berechtigung fehlt' : 'Der Standort ist am Handy ausgeschaltet'); return; }
  showDetail(app ? 'Standort nicht erlaubt' : 'Standort ist ausgeschaltet', `<p>${app ? 'All-Maps darf deinen Standort nicht lesen. Tippe in Android auf „Berechtigungen“ und dann auf „Standort“. Danach hier noch einmal auf den Standort-Knopf.' : 'Der Standort ist am Handy ausgeschaltet. Schalte ihn in Android ein, dann erscheint dein Punkt von selbst.'}</p>
    <div class="btn-row"><button class="btn primary" id="locSet">${ic('settings', 'ic sm')} Android-Einstellungen öffnen</button></div>`, { type: 'loc', id: app ? 'app' : 'off' });
  $('#locSet').onclick = () => { if (app) closePanelId('detailSheet'); nativeSync('locateSetup', app); };
}
function startLocate(center) {
  const nat = nativeHas('locate');
  if (!nat && !navigator.geolocation) { toast('Standort nicht verfügbar'); return; }
  // Läuft schon: nur hinführen, sobald er da ist. Ein Neustart würde die Satellitensuche von vorn beginnen lassen
  if (watchId != null) { if (center) { asked = true; if (locState === 'off') locHelp(false); else if (!meMarker) { firstFix = true; if (meOld) meFollow.peek(meOld.getLatLng()); toast('Suche Standort …'); } } return; }
  asked = !!center; firstFix = center || (meFollow.on() && !meMarker); precise = !!meMarker && !center && Date.now() - goodAt < 60000; // kurz weg gewesen: bisherige genaue Position nicht durch grobe ersetzen
  if (precise && locKeep) mePos = locKeep; locKeep = null;
  inCarN = 0; seekAt = Date.now(); gpsAt = 0; setCompass(true);
  if (center) try { localStorage.setItem('locOn', '1'); } catch ($e) { oops($e); /* voll */ }
  // 1) sofort: letzter bekannter Standort (Gerät, sonst App; höchstens 15 min alt, älter nur als blasser Punkt)
  if (!precise) {
    let last = null;
    try { const j = nativeSync('lastLocation'); last = j ? JSON.parse(j) : null; } catch ($e) { oops($e); last = null; }
    if (!last) { try { last = JSON.parse(localStorage.getItem('lastFix') || 'null'); } catch ($e) { oops($e); last = null; } }
    const age = last && Number.isFinite(last.lat) && Number.isFinite(last.lon) ? Date.now() - (last.t || 0) : Infinity;
    if (age < 15 * 60000) onFix({ latitude: last.lat, longitude: last.lon, accuracy: Math.max(last.acc || 0, 30), seen: last.t }, true);
    else if (age < 24 * 3600000 && !meMarker) { oldDot(last); if (center) meFollow.peek([last.lat, last.lon]); }
  }
  // 2) GPS und Netz gleichzeitig, direkt vom Handy
  const st = nat ? nativeSync('locate', true) : '';
  if (center && !meMarker && st !== 'off') toast('Suche Standort …');
  if (st === 'ok' && openDetail?.type === 'loc') closePanelId('detailSheet');
  locState = st;
  if (st === 'ok' || st === 'off' || st === 'ask') { watchId = NAT; if (st === 'off') setTimeout(() => { if (watchId === NAT) locHelp(false); }, 0); }
  else {
    // Browser: grobe Ortung parallel (Netz/WLAN, darf bis 2 min alt sein), dazu die genaue, laufende
    navigator.geolocation.getCurrentPosition((pos) => { if (watchId != null) onFix(pos.coords, true); }, () => {}, { enableHighAccuracy: false, maximumAge: 120000, timeout: 8000 });
    watchId = navigator.geolocation.watchPosition((pos) => onFix(pos.coords, false), (err) => {
      if (err.code !== 1 && watchId != null) {   // Zeitüberschreitung / kurz kein Signal (Tunnel, Zug): weiter versuchen
        if (Date.now() - locErrAt > 60000) { locErrAt = Date.now(); toast('Standort gerade nicht verfügbar – suche weiter'); }
        return;
      }
      toast('Standort: Berechtigung verweigert'); stopLocate(true);
    },
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
  }
  clearInterval(seekT); seekT = precise ? 0 : setInterval(seekText, 1000);
}
// Kein Standort im Hintergrund. Die Frage nach der Berechtigung verdeckt die App nur kurz: Neu anfangen würde sie wiederholen
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (watchId != null && locState !== 'ask') { locResume = true; const p = mePos; stopLocate(false); locKeep = p; } }
  else if (locResume) { locResume = false; startLocate(false); }
});

function spin(on) { $('#btnRefresh').classList.toggle('spin', on); }
$('#btnSat').onclick = () => setSat(!S().overlays.sat);
$('#btnRoute').onclick = () => routing.open();
$('#btnRefresh').onclick = () => {
  retryTiles(true); loadPlaces(true);
  if (active('flights')) loadFlights();
  if (active('vehicles')) loadVehicles();
  for (const id of Object.keys(GENERIC)) if (enabled(id)) loadGeneric(id);
  if (enabled('radar')) startRadar();
  if (enabled('landvalue')) startBoris();
  if (enabled('trafficflow')) startTraffic();
  if (enabled('photos')) loadPhotos(true);
  for (const s of S().customSources) if (customOn(s.id)) loadCustom(s);
  if (active('ships')) shipStream.refresh();
};

// ---------------------------------------------------------------------------
// Seite: Kartenstil
function renderMapPage() {
  const cur = S().baseMap;
  const preview = (b) => { const [z, x, y] = b.pvTile || [13, 4364, 2647]; return b.pv || baseUrl(b).replace('{s}', 'a').replace('{z}', z).replace('{x}', x).replace('{y}', y); };
  $('#mapPageBody').innerHTML = `<div class="mapstyles">` + Object.entries(BASE_MAPS).map(([k, b]) =>
    `<button class="mapstyle ${k === cur ? 'on' : ''}" data-map="${k}"><div class="pv ${k === 'auto' ? 'auto' : ''} ${b.filter ? 'f-' + b.filter : ''}" style="${k === 'auto' ? '' : `background-image:url('${preview(b)}')`}">${k === 'auto' ? '◐' : ''}</div>
     <div class="t">${esc(b.name)}<small>${esc(b.desc)}</small></div></button>`).join('') + '</div>' +
    `<div class="group-title">Satellitenkarte</div><div class="field"><small>Ein- und ausschalten mit dem runden Knopf rechts auf der Karte (Luftbilder von Esri World Imagery).</small></div>
     <div class="list"><div class="row"><div class="ico">${ic('map-pin')}</div><div class="txt"><b>Beschriftung auf dem Satellitenbild</b><small>Orte, Grenzen, Straßen</small></div>${sw('data-opt="satLabels"', S().overlays.satLabels)}</div></div>
     <div class="field"><small>Karten-Ebenen wie Wanderwege, Gleise oder Radrouten schaltest du im Fenster „Ebenen“ (Chip oben links).</small></div>
     <div class="group-title">Historische Karten</div>
     <div class="field"><small>Alte amtliche Karten über der heutigen Karte – nur in ihrem Gebiet. Mit dem Regler scheint die heutige Karte durch.</small></div>
     <div class="list">${[['', { name: 'Aus', desc: 'Nur die heutige Karte' }], ...Object.entries(HIST_MAPS)].map(([k, h]) => `<button class="row hist-row${(S().histMap || '') === k ? ' on' : ''}" data-hist="${k}">
       <div class="ico">${ic(k ? 'scroll' : 'map')}</div><div class="txt"><b>${esc(h.name)}</b><small>${esc(h.desc)}${h.region ? ' · ' + esc(h.region) : ''}</small></div>${(S().histMap || '') === k ? ic('check', 'ic sm') : ''}</button>`).join('')}</div>
     ${S().histMap ? `<div class="field"><label>Deckkraft der alten Karte</label><input type="range" id="histOp" min="0.2" max="1" step="0.05" value="${S().histOpacity}"></div>` : ''}`;
  $('#mapPageBody').querySelectorAll('[data-map]').forEach((b) => b.onclick = () => { settings.set({ baseMap: b.dataset.map, overlays: { sat: false } }); applyBaseMap(); renderMapPage(); });
  $('#mapPageBody').querySelectorAll('[data-hist]').forEach((b) => b.onclick = () => { setHistMap(b.dataset.hist); renderMapPage(); });
  const hop = $('#histOp'); if (hop) hop.oninput = () => { settings.set({ histOpacity: +hop.value }); applyHistMap(); };
  $('#mapPageBody').querySelectorAll('[data-opt="satLabels"]').forEach((i) => i.onchange = () => { settings.set({ overlays: { satLabels: i.checked } }); applyBaseMap(); });
}

// ---------------------------------------------------------------------------
// Seite: Konnektoren
const COLORS = ['#f43f5e', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'];
const GLYPHS = ['map-pin', 'star', 'house', 'heart', 'flag', 'pin', 'diamond', 'circle'];

function renderConnectors() {
  const s = S();
  const perm = nativeSync('photosPermission');
  const locOk = !nativeHas('photosLocation') || nativeSync('photosLocation');
  const permText = (!nativeHas('photosPermission') ? 'Nur in der Android-App' : perm === 'granted' ? 'Zugriff erlaubt' : perm === 'partial' ? 'Zugriff auf ausgewählte Fotos' : 'Kein Zugriff')
    + (perm !== 'denied' && !locOk ? ' · Fotostandort nicht freigegeben' : '');
  const keyField = (id, label, val, help) => `<div class="field"><label>${label}</label><input type="password" data-key="${id}" value="${esc(val)}" placeholder="Schlüssel einfügen" autocomplete="off"><small>${help}</small></div>`;
  $('#connectorsBody').innerHTML = `
    <p class="lead">Konnektoren verbinden weitere Daten mit der Karte. Alles bleibt auf diesem Gerät, es gibt keinen Server dazwischen.</p>

    <div class="group-title">Auf diesem Gerät</div>
    <div class="card-c">
      <div class="row"><div class="ico" style="--c:#d946ef">${ic('image')}</div><div class="txt"><b>Meine Fotos</b><small>${esc(permText)}${photosLoaded ? ` · ${photos.length} Fotos mit GPS` : ''}</small></div>${sw('data-layer="photos"', enabled('photos'))}</div>
      <small class="muted">Liest die GPS-Position aus den Fotos (EXIF) und zeigt sie auf der Karte. Der Zeitraum lässt sich im Ebenen-Menü filtern.</small>
      <div class="btn-row">
        <button class="btn primary" id="photoPerm">${perm === 'granted' ? 'Zugriff prüfen' : 'Zugriff erlauben'}</button>
        <button class="btn" id="photoScan">Neu einlesen</button>
      </div>
    </div>

    <div class="group-title">Mehr Daten mit kostenlosem Schlüssel</div>
    <div class="card-c">
      <small class="muted">Alles läuft auch ohne Schlüssel. Ein Schlüssel ergänzt nur, was es frei nicht überall gibt.</small>
      ${keyField('tomtomKey', 'Verkehrsfluss: TomTom', s.tomtomKey, `Ohne Schlüssel: Stau auf allen Autobahnen und Straßen in Köln und Hamburg. Mit Schlüssel alle Straßen. Kostenlos bei ${link('https://developer.tomtom.com/', 'developer.tomtom.com')} (2500 Kartenkacheln/Tag frei).`)}
      ${keyField('tankerkoenigKey', 'Spritpreise: Tankerkönig', s.tankerkoenigKey, `Ohne Schlüssel: 84 deutsche Städte bis 5 km um die Mitte, dazu Österreich und Frankreich. Mit Schlüssel alle Tankstellen in Deutschland. Kostenlos bei ${link('https://onboarding.tankerkoenig.de/', 'tankerkoenig.de')}.`)}
      ${keyField('windyKey', 'Webcams weltweit: Windy', s.windyKey, `Ohne Schlüssel: rund 300 Kameras in Deutschland und den Alpen, dazu die Straßen in Spanien, Finnland und London. Mit Schlüssel überall. Kostenlos bei ${link('https://api.windy.com/keys', 'api.windy.com')} (Webcams API).`)}
    </div>

    <div class="group-title">Eigene Quellen</div>
    <div class="card-c">
      ${s.customSources.length ? `<div class="list">${s.customSources.map((c) => `<div class="row"><div class="ico" style="--c:${c.color}">${ic(c.glyph)}</div>
        <div class="txt"><b>${esc(c.name)}</b><small>${esc(c.url || 'Importierte Datei')}</small></div>
        <button class="iconbtn" data-del="${c.id}" aria-label="Löschen">${ic('trash-2')}</button></div>`).join('')}</div>` : '<small class="muted">Noch keine eigenen Quellen.</small>'}
      <div class="field"><label>Name</label><input type="text" id="srcName" placeholder="z. B. Meine Lieblingsorte"></div>
      <div class="field"><label>Link (GeoJSON, GPX, KML oder CSV)</label><input type="text" id="srcUrl" placeholder="https://…" inputmode="url"></div>
      <div class="field"><label>Farbe & Symbol</label>
        <div class="swatches">${COLORS.map((c, i) => `<button data-color="${c}" class="${i === 0 ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div>
        <div class="swatches glyphs">${GLYPHS.map((g, i) => `<button data-glyph="${g}" class="${i === 0 ? 'on' : ''}">${ic(g)}</button>`).join('')}</div></div>
      <div class="btn-row">
        <button class="btn primary" id="srcAddUrl">Link hinzufügen</button>
        <button class="btn" id="srcAddFile">Datei importieren</button>
        <input type="file" id="srcFile" accept=".geojson,.json,.gpx,.kml,.csv,.txt,application/json,application/gpx+xml,application/vnd.google-earth.kml+xml,text/csv" hidden>
      </div>
      <small class="muted">Formate: GeoJSON, GPX (Wegpunkte, Tracks), KML (Punkte, Linien, Flächen), CSV mit Spalten lat/lon.</small>
    </div>`;
  const body = $('#connectorsBody');
  body.querySelectorAll('[data-layer]').forEach((i) => i.onchange = () => { setLayer(i.dataset.layer, i.checked); renderConnectors(); });
  body.querySelectorAll('[data-key]').forEach((i) => i.onchange = () => {
    settings.set({ [i.dataset.key]: i.value.trim() });
    if (i.dataset.key === 'tomtomKey' && enabled('trafficflow')) { startTraffic(); startGeneric('trafficflow'); }
    if (i.dataset.key === 'tankerkoenigKey') { if (enabled('fuelprices')) loadGeneric('fuelprices'); else if (i.value.trim()) setLayer('fuelprices', true); }
    if (i.dataset.key === 'windyKey') { if (enabled('windycams')) loadGeneric('windycams'); else if (i.value.trim()) setLayer('windycams', true); }
    toast('Gespeichert');
  });
  body.querySelector('#photoPerm').onclick = async () => {
    try {
      const r = await nativeCall('photosRequest');
      toast(r === 'granted' || r === 'partial' ? 'Zugriff erlaubt' : 'Zugriff nicht erlaubt');
      if (r === 'granted' || r === 'partial') { if (!enabled('photos')) setLayer('photos', true); else loadPhotos(true); }
      renderConnectors();
    } catch (e) { oops(e); toast(e.message); }
  };
  body.querySelector('#photoScan').onclick = () => { if (!enabled('photos')) setLayer('photos', true); else loadPhotos(true); };
  let color = COLORS[0], glyph = GLYPHS[0];
  body.querySelectorAll('[data-color]').forEach((b) => b.onclick = () => { color = b.dataset.color; body.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('on', x === b)); });
  body.querySelectorAll('[data-glyph]').forEach((b) => b.onclick = () => { glyph = b.dataset.glyph; body.querySelectorAll('[data-glyph]').forEach((x) => x.classList.toggle('on', x === b)); });
  const add = async (src, data) => {
    try {
      const gj = data != null ? toGeoJSON(data) : await fetchCustomSource(src);
      const n = gj.features.length;
      if (!n) throw new Error('Keine Objekte gefunden');
      if (data != null) {
        try { localStorage.setItem(SRC_KEY(src.id), data); } catch ($e) { oops($e); throw new Error('Datei zu groß für den Speicher'); }
      }
      settings.set({ customSources: [...S().customSources, src], custom: { [src.id]: true } });
      customData.set(src.id, gj);
      renderCustom(src); renderChips(); renderConnectors();
      // Karte auf die Quelle ausrichten
      const b = L.geoJSON(gj).getBounds();
      if (b.isValid()) map.fitBounds(b.pad(0.1), { maxZoom: 16 });
      toast(gj.truncated ? `${n} Objekte hinzugefügt (Obergrenze erreicht)` : `${n} Objekte hinzugefügt`);
    } catch (e) { oops(e); toast('Fehler: ' + e.message); }
  };
  body.querySelector('#srcAddUrl').onclick = () => {
    const url = body.querySelector('#srcUrl').value.trim();
    if (!/^https:\/\//.test(url)) { toast('Bitte einen https-Link eingeben'); return; }
    const name = body.querySelector('#srcName').value.trim() || url.replace(/^https:\/\//, '').split('/')[0];
    add({ id: 's' + Date.now().toString(36), name, url, color, glyph, type: (url.split('?')[0].split('.').pop() || '').toUpperCase() });
  };
  body.querySelector('#srcAddFile').onclick = () => body.querySelector('#srcFile').click();
  body.querySelector('#srcFile').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    // Sehr große Dateien würden den Speicher sprengen (und passen nicht in den lokalen Speicher)
    if (f.size > 4.5 * 1024 * 1024) { toast('Datei zu groß (höchstens 4,5 MB)'); return; }
    let text;
    try { text = await f.text(); } catch ($e) { oops($e); toast('Datei nicht lesbar'); return; }
    const name = body.querySelector('#srcName').value.trim() || f.name.replace(/\.[^.]+$/, '');
    add({ id: 's' + Date.now().toString(36), name, color, glyph, type: f.name.split('.').pop().toUpperCase() }, text);
  };
  body.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => {
    const id = b.dataset.del;
    localStorage.removeItem(SRC_KEY(id));
    customGroups.get(id)?.clearLayers();
    customData.delete(id);
    setStatus('c:' + id, '');
    settings.set({ customSources: S().customSources.filter((x) => x.id !== id), custom: { [id]: false } });
    renderChips(); renderConnectors();
  });
}

// ---------------------------------------------------------------------------
// Seite: Einstellungen
/** Warten, bis das Handy eine Stimme gefunden oder alle durchprobiert hat (höchstens 12 s) */
async function voiceSettled() { for (let i = 0; i < 30; i++) { await new Promise((r) => setTimeout(r, 400)); if (!/^(wait)?$/.test(voiceInfo().state || '')) break; } }
/** Sucht das Handy beim Öffnen der Einstellungen noch nach einer Stimme, steht das Ergebnis da, sobald es feststeht */
async function voiceLate(body) {
  const out = body.querySelector('#voiceInfo'), no = sampleNo; if (!out || !voiceOn() || !nativeHas('speakInfo') || !/^(wait)?$/.test(voiceInfo().state || '')) return;
  await voiceSettled(); const x = voiceInfo(); if (x.state !== 'none' || !out.isConnected || no !== sampleNo || !voiceOn()) return;
  out.innerHTML = noVoice(x); bindVoice(body);
}
/** Hörprobe (kind '' = Ansage, sonst der Ton): danach steht da, worüber sie läuft bzw. woran es liegt */
let sampleNo = 0;
async function soundSample(body, kind) {
  const no = ++sampleNo; toneReady(); hush(); voiceRoute();
  if (kind) tone(kind); else say(sampleText(), true, 'turn');
  if (!nativeHas('speakInfo')) return;
  let x = {}; for (let i = 0; i < 24; i++) { await new Promise((ok) => setTimeout(ok, 400)); x = voiceInfo(); if (kind || (x.state && x.state !== 'wait')) break; }
  const out = body.querySelector('#voiceInfo'); if (!out?.isConnected || no !== sampleNo || (!kind && !voiceOn())) return;   // inzwischen auf Töne oder stumm gestellt
  const fix = !kind && x.state === 'none' ? 'none' : x.vol === 0 ? 'mute' : '';
  out.innerHTML = fix ? (fix === 'none' ? noVoice(x) : '<span class="late">Die Medienlautstärke steht auf 0.</span> <button class="chipbtn sm" id="voiceFix">Lauter</button>')
    : esc(`Läuft über ${x.out === 'bt' ? 'Bluetooth' : 'den Lautsprecher des Handys'}${Number.isFinite(x.vol) ? `, Lautstärke ${x.vol} %` : ''}. Nichts gehört? ${x.out === 'bt' ? 'Dann unten „Handy“ wählen.' : 'Dann mit den Lautstärketasten lauter machen.'}`);
  bindVoice(body, fix);
  if (!kind) return;
  // Ton vorbei: Hat das Handy ihn wirklich abgespielt?
  await new Promise((ok) => setTimeout(ok, 1600)); const bad = voiceInfo().tone; if (!bad || no !== sampleNo || !out.isConnected) return;
  console.error(`Signalton: ${bad}`); out.innerHTML = '<span class="late">Das Handy hat den Ton nicht abgespielt. Bitte schick das über „Fehler melden“.</span>';
}
/** Zeile „keine Stimme“ mit Hilfe und, wenn das Handy die andere Sprache kann, dem Umschalten dorthin */
const noVoice = (x = voiceInfo()) => { const o = otherLang(x); return `<span class="late">${voiceWhy(x).map(esc).join(' ')}</span> ${o ? `<button class="chipbtn sm" data-voice-lang="${o}">Ansagen auf ${LANGS[o][0]}</button> ` : ''}<button class="chipbtn sm" id="voiceFix">Hilfe</button>`; };
function bindVoice(body, fix = 'none') {
  const f = body.querySelector('#voiceFix'), l = body.querySelector('#voiceInfo [data-voice-lang]');
  if (f) f.onclick = () => (fix === 'none' ? voiceHelp() : voiceFix(fix)); if (l) l.onclick = () => setLang(l.dataset.voiceLang);
}
/** Sprache der Ansagen umschalten und gleich hören lassen */
function setLang(l) { toneReady(); routing.setLang(l); if ($('#settingsBody #voiceInfo')) renderSettings(); soundSample($('#settingsBody'), ''); }
/** Keine Stimme für die eingestellte Sprache: was das Handy stattdessen hat und wie man eine bekommt */
function voiceHelp() {
  const x = voiceInfo(), ok = x.state === 'ok', adj = langAdj(), o = ok ? '' : otherLang(x), en = voiceLang() === 'en';
  showDetail(`Ansagen auf ${LANGS[voiceLang()][0]}`, `${ok ? `<p>Eine ${adj} Stimme ist da. Die Ansagen funktionieren.</p>` : `<p>${voiceWhy(x).map(esc).join('<br>')}</p>
    ${o ? `<div class="group-title">Am einfachsten</div><p>Lass dir ${LANGS[o][0] === 'Englisch' ? 'auf Englisch' : 'auf Deutsch'} ansagen, das kann dein Handy schon. Die App selbst bleibt deutsch.</p><div class="btn-row"><button class="btn primary" id="vhLang">${ic('volume-2', 'ic sm')} Ansagen auf ${LANGS[o][0]}</button></div>` : ''}
    <p>Bis eine ${adj} Stimme da ist, kommen statt der Ansagen Signaltöne.</p>
    <div class="group-title">So bekommst du eine ${adj} Stimme</div>
    <p>1. Eine Sprachausgabe installieren, die ${LANGS[voiceLang()][0]} kann. Kostenlos, ohne Google und ohne Internet unterwegs geht das mit <b>SherpaTTS</b> aus F-Droid.${en ? '' : ' Die Sprachausgabe von GrapheneOS kann bisher nur Englisch.'}</p>
    <p>2. SherpaTTS öffnen und eine ${adj} Stimme laden.</p>
    <p>3. Hierher zurückkommen. All-Maps findet die Stimme von selbst; umstellen musst du in Android nichts.</p>
    ${nativeHas('voiceImport') ? '<p>Oder ohne weitere App: eine Stimme als Datei in All-Maps laden.</p>' : ''}`}
    <div class="btn-row">${ok ? '' : `<button class="btn${o ? '' : ' primary'}" id="vhGet">${ic('download', 'ic sm')} SherpaTTS bei F-Droid</button>`}<button class="btn" id="vhTest">${ic('volume-2', 'ic sm')} ${ok ? 'Probe hören' : 'Noch einmal prüfen'}</button>${!ok && nativeHas('voiceImport') ? `<button class="btn" id="vhOwn">${ic('plus', 'ic sm')} Eigene Stimme laden</button>` : ''}${ok ? '' : '<button class="btn ghost" id="vhSet">Einstellungen der Sprachausgabe</button>'}</div>`, { type: 'voice', id: 'help' });
  const g = $('#vhGet'), st = $('#vhSet'), b = $('#vhTest'), own = $('#vhOwn');
  if (own) own.onclick = () => voices.help();
  const lg = $('#vhLang'); if (lg) lg.onclick = async () => { lg.disabled = true; setLang(o); await voiceSettled(); if (lg.isConnected) voiceHelp(); };
  if (g) g.onclick = () => openExternal('https://f-droid.org/packages/org.woheller69.ttsengine/');
  if (st) st.onclick = () => voiceFix('none');
  b.onclick = async () => {
    b.disabled = true; voicePrepare(); await voiceSettled();
    if (!b.isConnected) return; b.disabled = false;
    if (voiceInfo().state === 'ok') { say(sampleText(), true, 'turn'); if (!ok) voiceHelp(); } else toast(`Noch keine ${adj} Stimme gefunden`);
  };
}
/** Zustimmung für den Songtitel erklären */
function songHelp() {
  showDetail('Songtitel zeigen', `<p>Den Titel verrät Android nur Apps, die <b>Zugriff auf Benachrichtigungen</b> haben. All-Maps liest damit nur Titel und Interpret der laufenden Musik. Benachrichtigungen liest die App nicht, und nichts davon verlässt das Handy.</p>
    <p>1. Auf „In Android erlauben“ tippen und den Schalter bei All-Maps einschalten.</p>
    <p>2. Ist der Schalter grau („Eingeschränkte Einstellung“)? Dann in Android: Einstellungen → Apps → All-Maps → oben rechts ⋮ → „Eingeschränkte Einstellungen zulassen“, danach noch einmal versuchen.</p>
    <div class="btn-row"><button class="btn primary" id="shAsk">${ic('settings', 'ic sm')} In Android erlauben</button><button class="btn" id="shNo">Doch nicht</button></div>`, { type: 'song', id: 'help' });
  $('#shAsk').onclick = () => nativeSync('songAsk');
  $('#shNo').onclick = () => { settings.set({ songTitle: false }); music.sync(); closePanelId('detailSheet'); renderSettings(); };
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && settings.get().songTitle && $('#songSw') && songOk()) { if ($('#shAsk')) { closePanelId('detailSheet'); toast('Songtitel wird jetzt angezeigt'); } renderSettings(); music.sync(); } });
function setEnvWarn(on) {
  settings.set({ envWarn: on });
  if (on && nativeHas('notifyPermission')) nativeCall('notifyPermission');
  if (on && watchId == null && !mePos) startLocate(false);
  syncEnvWarn();
}
function renderSettings() {
  const s = S();
  const seg = (name, opts, cur) => `<div class="seg" data-seg="${name}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const link = (page, icon, name, sub) => `<button class="row golink" data-goto="${page}"><div class="ico">${ic(icon)}</div><div class="txt"><b>${name}</b><small>${sub}</small></div>${ic('chevron-right', 'ic sm')}</button>`;
  $('#settingsBody').innerHTML = `
    <div class="list set-links">${link('connectorsPage', 'plug', 'Konnektoren', 'Schlüssel, eigene Quellen, Fotos')}${link('backupPage', 'download', 'Sicherung', 'Speichern und wiederherstellen')}${nativeHas('assistState') ? link('assistPage', 'sparkles', 'Assistenten-Apps <span class="beta-tag early">Early Access</span>', 'Zugriff für KI-Assistenten auf diesem Handy') : ''}${link('aboutPage', 'info', 'Über die App &amp; Quellen', 'Version, alle Funktionen, Lizenzen')}</div>
    <div class="group-title">Darstellung</div>
    <div class="field"><label>Design</label>${seg('style', [['standard', 'Standard'], ['neon', 'Neon Style']], s.style)}
      <small>${s.style === 'neon' ? 'Neon Style: dunkle Flächen, rote und cyanfarbene Neon-Akzente, eckige Formen. Immer dunkel.' : 'Standard: das bisherige Design.'}</small></div>
    ${nativeHas('appIcon') ? '<div class="field"><small>Das App-Symbol auf dem Startbildschirm wechselt mit dem Design. Manche Startbildschirme entfernen dabei die Verknüpfung – dann die App einfach neu aus der App-Liste ziehen.</small></div>' : ''}
    ${s.style === 'neon' ? '' : `<div class="field"><label>Helligkeit</label>${seg('theme', [['dark', 'Dunkel'], ['light', 'Hell'], ['system', 'System']], s.theme)}</div>`}

    <div class="list"><div class="row"><div class="ico">${ic('store')}</div><div class="txt"><b>Ladenlogos</b><small>Läden, Tankstellen, Fast Food, Cafés und Bäckereien bekannter Ketten mit eigenem Schild. Aus: normale Symbole wie der Einkaufswagen.</small></div>${sw('id="logoSw"', s.shopLogos)}</div></div>
    <div class="field"><label>Display bleibt an</label>${seg('screenOn', SCREEN, s.screenOn)}<small>${SCREEN_TEXT[s.screenOn]}. „Immer“ gilt auch für Bus &amp; Bahn und braucht mehr Akku.</small></div>

    ${openIn.html()}

    <div class="group-title">Updates</div>
    <div id="updateBox"></div>
    <div class="group-title">Tutorial</div>
    <div class="list"><div class="row"><div class="ico">${ic('sparkles')}</div><div class="txt"><b>Nach Updates zeigen</b><small>Was neu ist, und kurze Fragen zu neuen Einstellungen.</small></div>${sw('id="tourSw"', s.tour)}</div></div>
    <div class="btn-row"><button class="btn" id="tourGo">${ic('play', 'ic sm')} Tutorial starten</button></div>

    ${bugHtml({ s, sw })}

    <div class="group-title">Orte (OpenStreetMap)</div>
    <div class="field"><label>Orte laden ab Zoomstufe</label>${seg('minZoomPlaces', [[11, '11'], [12, '12'], [13, '13'], [14, '14'], [15, '15'], [16, '16'], [17, '17']], s.minZoomPlaces)}
      <small>Kleinere Zahl = größerer Bereich, aber langsamer.</small></div>
    <div class="field"><label>Höchstzahl Orte pro Abruf</label>${seg('maxPlaces', [[1000, '1000'], [2500, '2500'], [5000, '5000'], [10000, '10 000'], [20000, '20 000']], s.maxPlaces)}<small>Mehr Orte = mehr Rechenarbeit; ein schnelles Handy schafft auch 20 000.</small></div>
    <div class="field"><label>Overpass-Server</label><select id="overpassSel">${OVERPASS_SERVERS.map(([u, l]) => `<option value="${esc(u)}" ${u === s.overpassUrl ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      <small>Fällt der Server aus, probiert die App automatisch die anderen Server in Deutschland, Österreich und Frankreich. maps.mail.ru wird nur genutzt, wenn du ihn hier auswählst.</small></div>

    <div class="group-title">Umweltwarnungen</div>
    <div class="list"><div class="row" style="--c:#f59e0b"><div class="ico">${ic('triangle-alert')}</div><div class="txt"><b>Bei auffälligen Werten warnen</b><small>Prüft alle 10 Minuten rund um deinen Standort, ob Messwerte oder amtliche Warnungen aus der Norm fallen, und meldet sich mit einer Benachrichtigung. Bus- und Bahn-Verspätungen zählen nicht dazu.</small></div>${sw('id="envWarnSw"', s.envWarn)}</div>
    ${s.envWarn && nativeHas('watchService') ? `<div class="row"><div class="ico">${ic('bell')}</div><div class="txt"><b>Auch im Hintergrund prüfen</b><small>Eine dauerhafte Benachrichtigung hält die App wach (braucht etwas mehr Akku). Die App dabei nicht aus der Übersicht wegwischen.</small></div>${sw('id="envWarnBgSw"', s.envWarnBg)}</div>` : ''}</div>
    ${s.envWarn ? `<div class="field"><label>Umkreis um deinen Standort</label>${seg('envWarnR', ENV_RADII.map((r) => [r, r + ' km']), s.envWarnR)}</div>
      <div class="list">${Object.entries(ENV_CATS).map(([k, [name, desc]]) => `<label class="srcrow"><input type="checkbox" data-envcat="${k}"${s.envWarnCats[k] ? ' checked' : ''}><span><b>${esc(name)}</b><small>${esc(desc)}</small></span></label>`).join('')}</div>
      <div class="btn-row"><button class="btn" id="envCheckBtn">Jetzt prüfen</button>${getEnvLog().length ? '<button class="btn ghost" id="envLogClear">Verlauf löschen</button>' : ''}</div>
      ${getEnvLog().length ? `<div class="sub-title">Letzte Warnungen</div><div class="list">${getEnvLog().slice(-15).reverse().map((e) => `<div class="row"><div class="ico">${ic('triangle-alert')}</div><div class="txt"><b>${esc(e.title)}</b><small>${esc(new Date(e.t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}${e.text ? ' · ' + esc(e.text) : ''}</small></div></div>`).join('')}</div>` : ''}
      <div class="field"><small>Standort: GPS bzw. letzter bekannter Standort. Quellen: DWD (Bright Sky), Open-Meteo, NINA, USGS/EMSC, PEGELONLINE, Bundesamt für Strahlenschutz, Umweltbundesamt. Es werden keine Daten über dich gesendet – nur der Ort der Abfrage.</small></div>` : ''}

    <div class="group-title">Unterwegs</div>
    <div class="btn-row"><button class="btn" id="carProfBtn">${ic('car', 'ic sm')} Profil „Autofahren“ einstellen</button></div>
    ${s.activeProfiles.includes(CAR) ? '<div class="field"><small>Das Profil „Autofahren“ ist gerade an: Ton und Blitzerwarner gelten nur dafür.</small></div>' : ''}
    <div class="field"><label>Ton unterwegs</label>${seg('sound', Object.entries(SOUND).map(([k, v]) => [k, v[0]]), s.sound)}<small>${SOUND_TEXT[s.sound]}</small></div>
    ${s.sound === 'voice' ? `<div class="field"><label>Sprache der Ansagen</label>${seg('voiceLang', Object.entries(LANGS).map(([k, v]) => [k, v[0]]), s.voiceLang)}<small>Gilt nur für die Stimme, die App bleibt deutsch.</small></div>` : ''}
    ${s.sound === 'off' ? '' : `<div class="field"><label>Probe hören</label><div class="nearby-filter">${(s.sound === 'voice' ? [['', 'Ansage']] : []).concat([['turn', 'Abbiegen'], ['now', 'Jetzt abbiegen'], ['warn', 'Stau'], ['exit', 'Aussteigen'], ['cam', 'Blitzer'], ['camNow', 'Blitzer, zu schnell']].filter((x) => s.sound === 'tone' || x[0].startsWith('cam'))).map(([k, n]) => `<button class="chipbtn" data-tone="${k}">${ic(k ? 'audio-lines' : 'volume-2', 'ic sm')} ${n}</button>`).join('')}</div>
      <small id="voiceInfo">${s.sound === 'tone' || voiceAvail() ? `Musik wird während ${s.sound === 'tone' ? 'eines Tons' : 'einer Ansage'} kurz leiser.` : noVoice()}</small></div>`}
    ${s.sound === 'voice' ? voices.html() : ''}
    <div class="list">
      ${s.sound === 'voice' && nativeHas('speakCheeky') ? `<div class="row"><div class="ico">${ic('volume-2')}</div><div class="txt"><b>Freche Sprüche</b><small>Lockere Ansagen bei Start, Ziel, Blitzern und zu hohem Tempo. Abbiegehinweise bleiben klar.</small></div>${sw('id="cheekySw"', s.cheeky)}</div>` : ''}
      ${s.sound !== 'off' && nativeHas('navVoice') ? `<div class="row"><div class="ico">${ic('smartphone')}</div><div class="txt"><b>Auch bei ausgeschaltetem Bildschirm</b><small>Auto, Fahrrad und zu Fuß: Hinweise auch, wenn der Bildschirm aus oder eine andere App offen ist. Braucht unterwegs etwas mehr Akku.</small></div>${sw('id="voiceBgSw"', s.voiceBg)}</div>` : ''}
      ${nativeHas('exitAlarm') ? `<div class="row"><div class="ico">${ic('bell-ring')}</div><div class="txt"><b>Ausstiegs-Wecker</b><small>Bus und Bahn: vibriert und meldet sich kurz vor jedem Aussteigen, auch bei ausgeschaltetem Bildschirm. Läuft nur während einer gestarteten Reise.</small></div>${sw('id="exitSw"', s.exitAlarm)}</div>` : ''}
      ${music.can() ? `<div class="row"><div class="ico">${ic('music')}</div><div class="txt"><b>Musik steuern</b><small>Während einer Route: voriger Titel, Pause, nächster Titel. Geht mit jeder Musik-App, die gerade läuft oder zuletzt lief.</small></div><label class="switch"><input type="checkbox" id="musicSw" ${s.navMusic ? 'checked' : ''}><span></span></label></div>` : ''}
      ${songCan() ? `<div class="row"><div class="ico">${ic('audio-lines')}</div><div class="txt"><b>Songtitel zeigen</b><small>${s.songTitle && !songOk() ? '<span class="late">Wartet auf deine Zustimmung in Android.</span> ' : ''}Titel und Interpret neben den Musikknöpfen.</small></div>${sw('id="songSw"', s.songTitle)}</div>` : ''}</div>
    ${s.sound !== 'off' && nativeHas('speakOut') ? `<div class="field"><label>Ton über</label>${seg('voiceOut', [['auto', 'Automatisch'], ['bt', 'Bluetooth'], ['phone', 'Handy']], s.voiceOut)}<small>Automatisch: Ist das Handy mit dem Auto verbunden, dort läuft aber gerade keine Musik vom Handy (z. B. Radio), spricht der Lautsprecher des Handys. Mit Kopfhörern im Helm besser „Bluetooth“ wählen.</small></div>` : ''}
    <div class="field"><small>Die letzten Strecken bleiben auf dem Gerät, damit eine Fahrt im Funkloch weiterläuft und sich nach einem Neustart fortsetzen lässt.</small></div>

    <div class="group-title">Blitzerwarner</div>
    <div class="list"><div class="row" style="--c:#e11d48"><div class="ico">${ic('camera')}</div><div class="txt"><b>Vor Blitzern warnen</b><small>Meldet sich ein paar Sekunden vor einem Blitzer: mit Bild, Ton, Vibration und Ansage. Bei laufender Zielführung zählen nur Blitzer an deiner Strecke. Fest installierte Blitzer aus OpenStreetMap; braucht den eingeschalteten Standort.</small></div>${sw('id="camWarnSw"', s.camWarn)}</div>
      ${s.camWarn && s.sound === 'voice' ? `<div class="row"><div class="ico">${ic('volume-2')}</div><div class="txt"><b>Blitzer ansagen</b><small>Gesprochen: Sekunden bis zum Blitzer und erlaubtes Tempo, kurz davor noch einmal. Aus: nur der Warnton.</small></div>${sw('id="camVoiceSw"', s.camVoice)}</div>` : ''}</div>
    ${s.camWarn && nativeHas('camWarnService') ? `<div class="list"><div class="row"><div class="ico">${ic('bell')}</div><div class="txt"><b>Auch im Hintergrund warnen</b><small>Bei ausgeblendeter App oder gesperrtem Bildschirm: Warnung als Benachrichtigung mit Ton und Vibration, dazu die Ansage. Läuft, bis du den Standort ausschaltest oder in der Benachrichtigung „Beenden“ tippst.</small></div>${sw('id="camWarnBgSw"', s.camWarnBg)}</div></div>` : ''}
    ${s.camWarn ? `<div class="field"><label>Wie lange vorher warnen</label>${seg('camWarnSec', CAM_SEC, s.camWarnSec)}<small>${CAM_SEC_TEXT}</small></div>
      <div class="field"><label>Breite des Kegels</label>${seg('camWarnAngle', [[30, '30°'], [60, '60°'], [90, '90°'], [120, '120°']], s.camWarnAngle)}<small>Schmal: nur Blitzer direkt voraus. Breit: auch an Kreuzungen und in Kurven, dafür eher Warnungen für Nebenstraßen.</small></div>` : ''}
    <div class="field"><small>${LAW_SHORT} Mobile Blitzer sind nicht enthalten.</small></div>

    <div class="group-title">Flugzeuge</div>
    <div class="list">${Object.entries(FLIGHT_SOURCES).map(([k, f]) => `<div class="row"><div class="ico">${ic('plane')}</div><div class="txt"><b>${esc(f.name)}</b><small>${esc(f.note)}</small></div>${sw(`data-fsrc="${k}"`, s.flightSources[k])}</div>`).join('')}</div>
    <div class="field"><small>Mehrere Quellen gleichzeitig: Doppelte Flugzeuge werden über die ICAO-Adresse zusammengeführt.</small></div>
    <div class="field"><label>Aktualisierung</label>${seg('flightRefreshSec', [[5, '5 s'], [10, '10 s'], [30, '30 s'], [60, '60 s']], s.flightRefreshSec)}</div>

    <div class="group-title">Wikipedia</div>
    <div class="field"><label>Sprache</label>${seg('wikiLang', [['de', 'Deutsch'], ['en', 'Englisch']], s.wikiLang)}</div>

    <div class="group-title">Zwischenspeicher</div>
    <div class="field"><small>Karten und Orte, die du schon einmal gesehen hast, werden auf dem Gerät gespeichert und erscheinen sofort – auch ohne Netz. Die App holt im Hintergrund die aktuelle Fassung (Orte nach 15 Minuten, Karten nach 3 Tagen). Live-Daten wie Flugzeuge, Busse oder Radar werden nicht gespeichert.</small>
      <div id="cacheInfo" class="muted" style="margin:6px 0">Wird ermittelt …</div>
      <button class="btn" id="cacheClear">Zwischenspeicher leeren</button></div>

    <div class="group-title">Daten</div>
    <div class="btn-row"><button class="btn" id="resetBtn">Einstellungen zurücksetzen</button>
      <button class="btn danger" id="wipeBtn">Alle Daten löschen</button></div>
    <small class="muted">„Alle Daten löschen“ entfernt Einstellungen, API-Schlüssel, eigene Quellen, den Foto-Zwischenspeicher und zwischengespeicherte Kartenbilder von diesem Gerät.</small>`;
  const body = $('#settingsBody');
  body.querySelectorAll('[data-goto]').forEach((b) => b.onclick = () => openPanel(b.dataset.goto));
  body.querySelectorAll('[data-seg]').forEach((g) => g.onclick = (e) => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    const key = g.dataset.seg; const num = typeof s[key] === 'number';
    settings.set({ [key]: num ? +b.dataset.v : b.dataset.v });
    if (key === 'theme' || key === 'style') applyTheme();
    if (key === 'style') syncAppIcon(true);
    if (key === 'flightRefreshSec' && enabled('flights')) startFlights();
    if (key === 'minZoomPlaces' || key === 'maxPlaces') loadPlaces(true);
    if (key === 'wikiLang') loadGeneric('wiki');
    if (key === 'envWarnR') syncKeepAlive();
    if (key === 'voiceOut') voiceRoute();
    if (key === 'voiceLang') { setLang(b.dataset.v); return; }
    if (key === 'screenOn') drive.screen();
    if (key === 'sound') { toneReady(); routing.setSound(S().sound); if (voiceOn()) say(onText(), true, 'turn'); else tone('turn'); routing.refresh(); renderSettings(); }
    if (key === 'camWarnSec' || key === 'camWarnAngle') { camCheck(); if (camBgOn) camBg(true); }
    renderSettings();
  });
  body.querySelector('#logoSw').onchange = (e) => showLogos(e.target.checked);
  const so = body.querySelector('#songSw'); if (so) so.onchange = () => { settings.set({ songTitle: so.checked }); music.sync(); if (so.checked && !songOk()) songHelp(); renderSettings(); };
  const mu = body.querySelector('#musicSw'); if (mu) mu.onchange = () => { settings.set({ navMusic: mu.checked }); music.sync(); };
  body.querySelector('#envWarnSw').onchange = (e) => {
    setEnvWarn(e.target.checked); renderSettings();
  };
  const ebg = body.querySelector('#envWarnBgSw');
  if (ebg) ebg.onchange = (e) => { settings.set({ envWarnBg: e.target.checked }); syncEnvWarn(); };
  body.querySelectorAll('[data-envcat]').forEach((i) => i.onchange = () => { settings.set({ envWarnCats: { [i.dataset.envcat]: i.checked } }); });
  const ecb = body.querySelector('#envCheckBtn');
  if (ecb) ecb.onclick = async () => {
    const pos = envPos();
    if (!pos) { toast('Kein Standort bekannt – bitte Standort einschalten'); return; }
    ecb.disabled = true; ecb.textContent = 'Prüfe …';
    const ev = await checkEnv(pos, S().envWarnR, S().envWarnCats, { all: true }).catch(($e) => (oops($e), null)), miss = (ev?.failed || []).map((k) => ENV_CATS[k][0]).join(', ');
    // Nicht prüfbar ist keine Entwarnung
    if (ev?.length) onEnvEvents(ev);
    else if (!ev || (miss && ev.failed.length >= ev.of)) toast('Prüfen ging nicht: Die Quellen sind gerade nicht erreichbar');
    else toast(miss ? `Sonst nichts Auffälliges, aber nicht prüfbar: ${miss}` : `Keine auffälligen Werte im Umkreis von ${S().envWarnR} km`);
    renderSettings();
  };
  const elc = body.querySelector('#envLogClear');
  if (elc) elc.onclick = () => { clearEnvLog(); renderSettings(); };
  bindVoice(body); voiceLate(body).catch(($e) => { oops($e); });
  voices.bind(body);
  body.querySelectorAll('[data-tone]').forEach((b) => b.onclick = () => soundSample(body, b.dataset.tone));
  const chS = body.querySelector('#cheekySw');
  if (chS) chS.onchange = (e) => { settings.set({ cheeky: e.target.checked }); voiceRoute(); say(e.target.checked ? vt('Ziel erreicht.', 'You have reached your destination.') : vt('In 300 Metern rechts abbiegen.', 'In 300 meters, turn right.'), true, 'end'); };
  const vbS = body.querySelector('#voiceBgSw');
  if (vbS) vbS.onchange = (e) => { settings.set({ voiceBg: e.target.checked }); routing.refresh(); };
  const exS = body.querySelector('#exitSw');
  if (exS) exS.onchange = () => routing.toggleAlarm(exS.checked);
  body.querySelector('#carProfBtn').onclick = () => { closePanelId('settingsPage'); drive.edit(true); };
  body.querySelector('#camWarnSw').onchange = async (e) => { await askCamWarn(e.target.checked); routing.refresh(); renderSettings(); };
  openIn.bind();
  body.querySelector('#tourSw').onchange = (e) => settings.set({ tour: e.target.checked });
  body.querySelector('#tourGo').onclick = () => { closePanelId('settingsPage'); startTour(true); };
  const cvS = body.querySelector('#camVoiceSw');
  if (cvS) cvS.onchange = (e) => { settings.set({ camVoice: e.target.checked }); if (camBgOn) camBg(true); if (e.target.checked) say(vt('Achtung, Blitzer in 12 Sekunden, erlaubt sind 50.', 'Attention, speed camera in 12 seconds, the limit is 50.'), true); };
  const bgSw = body.querySelector('#camWarnBgSw');
  if (bgSw) bgSw.onchange = (e) => {
    settings.set({ camWarnBg: e.target.checked });
    if (e.target.checked) { if (nativeHas('notifyPermission')) nativeCall('notifyPermission'); if (watchId != null) camBg(true); } else camBg(false);
  };
  renderUpdateBox();
  bindBug(body, { get: S, set: (o) => settings.set(o), info: bugInfo, version: () => installedVersion() || '?', toast });
  body.querySelector('#overpassSel').onchange = (e) => { settings.set({ overpassUrl: e.target.value }); loadPlaces(true); };
  body.querySelectorAll('[data-fsrc]').forEach((i) => i.onchange = () => { settings.set({ flightSources: { [i.dataset.fsrc]: i.checked } }); if (enabled('flights')) startFlights(); });
  // Neu laden, damit alle Ebenen sauber im neuen Zustand starten
  body.querySelector('#resetBtn').onclick = () => {
    if (!confirm('Alle Einstellungen auf Standard zurücksetzen? API-Schlüssel und eigene Quellen gehen dabei verloren.')) return;
    settings.reset(); location.reload();
  };
  const showCache = async () => {
    const el = body.querySelector('#cacheInfo'); if (!el) return;
    const p = await placesCacheInfo();
    let t = '';
    if (nativeHas('tileCacheSize')) { const n = +(await nativeCall('tileCacheSize')) || 0; t = `Karten: ${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB (höchstens 400 MB) · `; }
    el.textContent = `${t}Orte: ${p.entries} gespeicherte Ausschnitte`;
  };
  showCache();
  body.querySelector('#cacheClear').onclick = async () => {
    try { await clearPlacesCache(); } catch ($e) { oops($e); /* egal */ }
    clearSavedRoutes();
    if (nativeHas('tileCacheClear')) await nativeCall('tileCacheClear');
    toast('Zwischenspeicher geleert'); showCache();
  };
  body.querySelector('#wipeBtn').onclick = async () => {
    if (!confirm('Wirklich alle Daten der App auf diesem Gerät löschen?')) return;
    try { clearErrors(); localStorage.clear(); sessionStorage.clear(); } catch ($e) { oops($e); /* egal */ }
    try { await clearPlacesCache(); } catch ($e) { oops($e); /* egal */ }
    if (nativeHas('clearData')) nativeSync('clearData'); else location.reload();
  };
}

// ---------------------------------------------------------------------------
// Seite: Quellen & Lizenzen
const SOURCES = [
  ['Karte, Geschäfte, Öffnungszeiten, Kameras, Blitzer, Haltestellen', 'OpenStreetMap über die Overpass-API', 'ODbL 1.0', 'https://www.openstreetmap.org/copyright'],
  ['Kennzeichen-Scanner (ALPR)', 'OpenStreetMap, gesammelt u. a. vom Projekt DeFlock', 'ODbL 1.0', 'https://deflock.me/'],
  ['Abfahrten & Fahrzeuge Bus und Bahn', 'Transitous (DELFI-Sollfahrplan + Echtzeitdaten)', 'Offene Daten, gemeinnütziger Dienst', 'https://transitous.org/'],
  ['Strecken für Auto, Fahrrad und zu Fuß mit Abbiegehinweisen', 'OSRM, betrieben vom FOSSGIS e. V. (routing.openstreetmap.de), Ersatz: Transitous. Gesendet werden Start und Ziel', 'ODbL 1.0', 'https://routing.openstreetmap.de/about.html'],
  ['Fähren', 'OpenStreetMap über Overpass (Name, Dauer, Betriebszeiten, Preise), Fährpreise von den Websites der Betreiber (von Hand übernommen, ohne Gewähr), Abfahrten aus den offenen Fahrplänen bei Transitous. Strecken über oder ohne Fähre: Valhalla. Gesendet wird die Lage der Fähre bzw. die Umgebung der Strecke', 'ODbL 1.0', 'https://www.openstreetmap.org/copyright'],
  ['Umfahrung von Stau und Sperrungen (Auto)', 'Valhalla, betrieben vom FOSSGIS e. V. (valhalla1.openstreetmap.de), mit den Meldungen der Autobahn GmbH. Gesendet werden Start, Ziel und die gesperrten Stellen', 'ODbL 1.0', 'https://github.com/valhalla/valhalla'],
  ['Tempolimit, Spuren und Höhenprofil', 'Valhalla, betrieben vom FOSSGIS e. V. (valhalla1.openstreetmap.de). Gesendet wird die Strecke', 'ODbL 1.0, Höhen: SRTM u. a.', 'https://github.com/valhalla/valhalla'],
  ['Strecken für Motorrad und Wohnmobil, ohne Autobahn oder Maut', 'Valhalla (FOSSGIS e. V.). Gesendet werden Start, Ziel, Maße des Wohnmobils und die Wünsche', 'ODbL 1.0', 'https://github.com/valhalla/valhalla'],
  ['Wetter auf der Strecke', 'Open-Meteo. Gesendet werden bis zu neun gerundete Punkte der Strecke', 'CC BY 4.0', 'https://open-meteo.com/'],
  ['Rastplätze, Notaufnahmen, Defibrillatoren, Rettungspunkte', 'OpenStreetMap über Overpass, Ersatz: Photon. Gesendet wird die Umgebung der Strecke bzw. deines Standorts, beim Notfall-Fenster auch für die Adresse', 'ODbL 1.0', 'https://www.openstreetmap.org/copyright'],
  ['Adresse zu einem Punkt, auch beim Teilen des Standorts', 'Transitous mit Daten von OpenStreetMap. Gesendet wird der Punkt bzw. dein Standort', 'ODbL 1.0', 'https://transitous.org/'],
  ['Carsharing', 'Transitous (GBFS) und offene GBFS-Feeds der Anbieter (Flinkster, Stadtmobil, teilAuto, Getaround, Deer u. a., über MobiData BW)', 'jeweilige offene Lizenz der Anbieter', 'https://transitous.org/'],
  ['E-Scooter', 'GBFS-Feeds der Anbieter (Verzeichnis: MobilityData), teils über Transitous; Ortszuordnung Photon', 'Offene Daten der jeweiligen Anbieter', 'https://github.com/MobilityData/gbfs'],
  ['Leihräder', 'Transitous (GBFS) und offene GBFS-Feeds der Anbieter (nextbike, Call a Bike, Donkey Republic u. a.)', 'Offene Daten der jeweiligen Anbieter', 'https://transitous.org/'],
  ['Warnungen (NINA)', 'Bundesamt für Bevölkerungsschutz und Katastrophenhilfe: MoWaS, KATWARN, BIWAPP, Polizei, Hochwasserportal', 'Offene Daten (warnung.bund.de)', 'https://warnung.bund.de/'],
  ['Luftqualität', 'Umweltbundesamt (Messstationen, Luftqualitätsindex)', 'Datenlizenz Deutschland 2.0', 'https://luftdaten.umweltbundesamt.de/'],
  ['Luft & Pollen (Vorhersage)', 'Open-Meteo, Copernicus Atmosphere Monitoring Service', 'CC BY 4.0', 'https://open-meteo.com/'],
  ['Parkhäuser live, Parken am Ziel', 'ParkenDD (Daten der Städte und Betreiber)', 'jeweilige offene Lizenz der Städte', 'https://parkendd.de/'],
  ['Parkhäuser live, Parken am Ziel', 'ParkAPI der MobiData BW (NVBW), Daten der Städte und Betreiber', 'jeweilige offene Lizenz der Betreiber', 'https://www.mobidata-bw.de/'],
  ['Ladesäulen live', 'Open ChargePoint DataBase der MobiData BW (NVBW): Live-Daten der Betreiber und Ladesäulenregister der Bundesnetzagentur', 'jeweilige offene Lizenz der Betreiber, CC BY 4.0', 'https://www.mobidata-bw.de/'],
  ['Umweltzonen und Diesel-Fahrverbote', 'Umweltbundesamt', 'Datenlizenz Deutschland 2.0', 'https://www.umweltbundesamt.de/'],
  ['Aufzüge in Köln', 'Kölner Verkehrs-Betriebe AG', 'Datenlizenz Deutschland Zero 2.0', 'https://www.offenedaten-koeln.de/'],
  ['Karte basemap.de', '© GeoBasis-DE / BKG', 'CC BY 4.0', 'https://basemap.de/'],
  ['Starkregen-Gefahrenkarte', '© BKG, Daten der Länder', 'Datenlizenz Deutschland 2.0', 'https://gdz.bkg.bund.de/'],
  ['Luftbild NRW', 'Geobasis NRW', 'Datenlizenz Deutschland Zero 2.0', 'https://www.bezreg-koeln.nrw.de/geobasis-nrw'],
  ['Satellitenbild von gestern', 'NASA Global Imagery Browse Services (GIBS), Teil des NASA-Systems ESDIS', 'frei nutzbar', 'https://www.earthdata.nasa.gov/'],
  ['Unfälle mit Verletzten', 'Unfallatlas der Statistischen Ämter des Bundes und der Länder', 'Datenlizenz Deutschland 2.0', 'https://unfallatlas.statistikportal.de/'],
  ['Radioaktivität', 'Bundesamt für Strahlenschutz, ODL-Messnetz', 'Datenlizenz Deutschland 2.0', 'https://odlinfo.bfs.de/'],
  ['Baustellen, Staus, Sperrungen', 'Autobahn GmbH des Bundes', 'Datenlizenz Deutschland', 'https://verkehr.autobahn.de/'],
  ['Flugzeuge', 'adsb.fi, adsb.lol (ADS-B-Empfängernetze)', 'Offene Daten / jeweilige Bedingungen', 'https://adsb.fi/'],
  ['Schiffe', 'Open Waters AIS mit Daten von freiwilligen Empfängern, Kystverket, BarentsWatch und Fintraffic (bis Ende 2026 auch AISHub). Gesendet wird der Kartenausschnitt (bei Beobachtungskreisen der Kreis), direkt aus der Kartenansicht', 'ODbL 1.0, NLOD, CC BY 4.0 (je Schiff angegeben)', 'https://openwaters.io/ais/'],
  ['Schiffe in der Ostsee (Ersatz)', 'Fintraffic / digitraffic.fi', 'CC BY 4.0', 'https://www.digitraffic.fi/'],
  ['Verkehrsfluss', 'Autobahn GmbH des Bundes, Stadt Köln, Freie und Hansestadt Hamburg (BVM) über InfraNode; mit eigenem Schlüssel TomTom', 'Datenlizenz Deutschland (Köln: Zero 2.0, Hamburg: Namensnennung 2.0)', 'https://verkehr.autobahn.de/'],
  ['Wetter & Warnungen', 'Deutscher Wetterdienst über Bright Sky', 'DWD, CC BY 4.0', 'https://brightsky.dev/'],
  ['Regenradar mit Vorhersage, Blitze und Gewitter, Wetterkameras (Deutschland)', 'Deutscher Wetterdienst (Radar über Bright Sky)', 'CC BY 4.0', 'https://www.dwd.de/copyright'],
  ['Regenradar außerhalb Deutschlands', 'RainViewer', 'Nutzungsbedingungen RainViewer', 'https://www.rainviewer.com/api.html'],
  ['Luftbilder und Grundstücksgrenzen', 'Vermessungsverwaltungen der Länder BB, BE, BW, BY, HE, MV, NI, NW, RP, SL, SN, TH', 'dl-de/by-2-0, dl-de/zero-2-0 oder CC BY 4.0 (steht auf der Karte)', 'https://www.adv-online.de/'],
  ['Landesgrenzen (vereinfacht)', 'GeoBasis-DE / BKG, VG250', 'dl-de/by-2-0, Daten verändert', 'https://www.bkg.bund.de/'],
  ['Straßenlärm und Fluglärm', 'Umweltbundesamt', 'dl-de/by-2-0', 'https://gis.uba.de/maps/resources/apps/laermkartierung/index.html'],
  ['Bahnlärm', 'Eisenbahn-Bundesamt', 'dl-de/by-2-0', 'https://www.eba.bund.de/'],
  ['Schutzgebiete', 'Bundesamt für Naturschutz über Umweltbundesamt', 'GeoNutzV', 'https://www.bfn.de/'],
  ['Radon im Boden', 'Bundesamt für Strahlenschutz', 'dl-de/by-2-0', 'https://www.bfs.de/'],
  ['Baustellen und Sperrungen in Berlin', 'Digitale Plattform Stadtverkehr Berlin', 'dl-de/by-2-0', 'https://viz.berlin.de/'],
  ['Baustellen und Sperrungen in Baden-Württemberg', 'Straßenverkehrszentrale BW über MobiData BW', 'dl-de/by-2-0', 'https://www.mobidata-bw.de/'],
  ['Fahrradboxen und Fahrradparken live', 'ParkAPI (MobiData BW)', 'dl-de/by-2-0', 'https://www.mobidata-bw.de/'],
  ['Bürger-Sensoren (Feinstaub, Lärm)', 'Sensor.Community', 'DbCL 1.0', 'https://sensor.community/'],
  ['Brände und Naturereignisse', 'NASA EONET und FIRMS', 'Frei nutzbar', 'https://www.earthdata.nasa.gov/data/tools/firms'],
  ['Polarlicht-Vorhersage', 'NOAA Space Weather Prediction Center', 'Gemeinfrei', 'https://www.swpc.noaa.gov/'],
  ['Bodenrichtwerte', 'BORIS der Länder: Berlin, Brandenburg (LGB), Hamburg (LGV), Hessen (HVBG), Mecklenburg-Vorpommern, Niedersachsen (LGLN), NRW, Sachsen (GeoSN), Thüringen (GDI-Th)', 'dl-de/zero, dl-de/by 2.0, CC BY 4.0 bzw. frei nutzbar (je Land)', 'https://www.bodenrichtwerte-boris.de/'],
  ['Pegelstände', 'PEGELONLINE (WSV)', 'Datenlizenz Deutschland 2.0', 'https://www.pegelonline.wsv.de/'],
  ['Erdbeben', 'U.S. Geological Survey', 'Public Domain', 'https://earthquake.usgs.gov/'],
  ['Spritpreise in 84 deutschen Städten', 'Tankerkönig (MTS-K) über InfraNode. Gesendet wird der Name der Stadt; die Preise werden nicht gespeichert', 'CC BY 4.0', 'https://infranode.dev/'],
  ['Spritpreise überall in Deutschland', 'Tankerkönig (MTS-K), mit eigenem Schlüssel', 'CC BY 4.0', 'https://creativecommons.tankerkoenig.de/'],
  ['Spritpreise in Österreich und Frankreich', 'E-Control und prix-carburants.gouv.fr', 'Offene Daten, Licence Ouverte', 'https://www.spritpreisrechner.at/'],
  ['Webcams', 'foto-webcam.eu', 'Bilder © Betreiber, Einbindung erlaubt', 'https://www.foto-webcam.eu/'],
  ['Straßenkameras Spanien', 'Dirección General de Tráfico (DGT), ohne Katalonien und Baskenland. Bilder direkt von der DGT', 'CC BY', 'https://nap.dgt.es/'],
  ['Straßenkameras London', 'Powered by TfL Open Data. Enthält Daten von OS © Crown copyright', 'TfL Transport Data Service', 'https://tfl.gov.uk/info-for/open-data-users/'],
  ['Straßenkameras Finnland', 'Fintraffic / digitraffic.fi', 'CC BY 4.0', 'https://www.digitraffic.fi/'],
  ['Webcams weltweit', 'Windy Webcams, mit eigenem Schlüssel', 'Nutzungsbedingungen Windy', 'https://api.windy.com/webcams'],
  ['Artikel', 'Wikipedia', 'CC BY-SA 4.0', 'https://www.wikipedia.org/'],
  ['Offene Bewertungen', 'Mangrove Reviews (Open Reviews Association). Gesendet wird die Lage des angetippten Ortes, bei geänderten Bewertungen auch der Name', 'CC BY 4.0', 'https://mangrove.reviews/'],
  ['Bilder zu Orten', 'Wikimedia Commons / Wikidata', 'je Bild (meist CC BY-SA)', 'https://commons.wikimedia.org/'],
  ['Straßenfotos', 'Panoramax', 'CC BY-SA 4.0', 'https://panoramax.fr/'],
  ['Ortssuche', 'Nominatim (OpenStreetMap)', 'ODbL 1.0', 'https://nominatim.org/'],
  ['Orte aus anderen Apps', '„In Karten öffnen“ und „Teilen“: Den Text wertet das Handy selbst aus, Links werden nicht aufgerufen. Steht darin nur eine Adresse oder ein Name, geht dieser an die Ortssuche (Transitous, Nominatim, Photon)', 'wie bei den einzelnen Diensten', 'https://nominatim.org/'],
  ['Mein Verlauf', 'Bleibt verschlüsselt auf dem Handy. Nur wenn du bei einem Aufenthalt die Adresse nachschlägst oder das einschaltest, geht dessen Lage an die Adresssuche von Transitous', 'ODbL 1.0 (OpenStreetMap)', 'https://transitous.org/'],
  ['Fehlermeldungen (nur wenn eingeschaltet oder selbst gesendet)', 'GitHub, öffentliches Projekt der App. Gesendet werden Fehlertext, Stelle im Programm, letzte Schritte, Versionen von App, Android und WebView, Design und eingeschaltete Ebenen; kein Standort, keine eigenen Namen und Schlüssel', 'Nutzungsbedingungen von GitHub', 'https://github.com/1Ash1Ash/All-Maps/issues'],
  ['Assistenten-Apps (Early Access)', 'Erlaubst du einer anderen App den Zugriff, laufen ihre Suchen und Routen über dieselben Dienste wie in der Karte: Transitous, Nominatim, Photon, Overpass, FOSSGIS und Autobahn GmbH. Gesendet werden Suchtext und Koordinaten, nie der Name der App', 'wie bei den einzelnen Diensten', 'https://github.com/1Ash1Ash/All-Maps/blob/main/docs/ASSISTENT.md'],
];
function licensesHtml() {
  return `<div class="group-title">Datenquellen &amp; Lizenzen</div><div class="list">` + SOURCES.map(([what, who, lic, url]) =>
    `<div class="row"><div class="txt"><b>${esc(what)}</b><small>${esc(who)} · ${esc(lic)}</small><small>${link(url, url.replace(/^https?:\/\//, ''))}</small></div></div>`).join('') +
    `</div><div class="group-title">Bibliotheken</div><div class="list">
     <div class="row"><div class="txt"><b>Leaflet 1.9.4</b><small>BSD-2-Clause</small></div></div>
     <div class="row"><div class="txt"><b>opening_hours.js 3.16</b><small>LGPL-3.0 · Auswertung der Öffnungszeiten</small></div></div>
     <div class="row"><div class="txt"><b>SunCalc 2.1</b><small>BSD-2-Clause</small></div></div>
     <div class="row"><div class="txt"><b>leaflet-rotate 0.6.2</b><small>GPL-3.0 · Karte drehen</small></div></div>
      <div class="row"><div class="txt"><b>Rajdhani, Share Tech Mono</b><small>SIL Open Font License 1.1 · Schriften des Neon Style</small></div></div>
     <div class="row"><div class="txt"><b>Lucide-Symbole</b><small>ISC-Lizenz, lucide.dev</small></div></div>
     <div class="row"><div class="txt"><b>eSpeak NG</b><small>GPL-3.0 · Aussprache für eigene Stimmen</small></div></div>
     <div class="row"><div class="txt"><b>ONNX Runtime 1.23</b><small>MIT · rechnet eigene Stimmen auf dem Handy</small></div></div>
     <div class="row"><div class="txt"><b>OkHttp, AndroidX</b><small>Apache-2.0</small></div></div></div>
     <div class="field"><small>Quelltext der App und alle Lizenztexte: ${link('https://github.com/1Ash1Ash/All-Maps', 'github.com/1Ash1Ash/All-Maps')}</small></div>
     <div class="field"><small>Die Daten sind so vollständig, wie die Quellen es sind. Kameras und Blitzer erscheinen z. B. nur, wenn jemand sie in OpenStreetMap eingetragen hat.</small></div>`;
}
// Angaben für Fehlermeldungen (bugreport.js). own: alles, was der Nutzer selbst benannt oder gesucht hat – kommt in Meldungen nie vor
function bugInfo() {
  const s = S(), own = [...s.pins, ...s.routes.flatMap((r) => [r.from, r.to, ...(r.via || [])]), ...s.profiles, ...s.watches, ...s.marks, ...s.favs, ...s.favs.map((f) => ({ name: f.note })), ...s.customSources, ...s.pins.map((x) => ({ name: x.spot?.garage })), ...loadHist()].map((x) => String(x?.name || x?.title || x?.q || '').trim()).filter((x) => x.length > 2 && x !== 'Mein Standort');
  return { version: installedVersion() || '?', beta: curIsBeta(), build: buildTime() || '', style: s.style, base: s.baseMap,
    layers: LAYERS.filter((l) => enabled(l.id)).map((l) => l.id), nav: document.body.classList.contains('nav-on'),
    extra: isNative ? '' : 'Browser-Vorschau', own: [...new Set(own)] };
}
function openBugReport() { closePanelId('aboutPage'); openPanel('settingsPage'); setTimeout(() => document.getElementById('bugGroup')?.scrollIntoView({ block: 'start' }), 50); }

/** Liste aller Funktionen: von Hand gepflegte Themen (features.js), dazu Ebenen und Karten direkt aus dem Code */
async function renderFeatures() {
  let F; try { F = await import('./features.js'); } catch ($e) { oops($e); $('#featTitle')?.classList.add('hidden'); return; }
  const box = $('#featBox'); if (!box) return;
  const cur = installedVersion(), names = (o) => Object.values(o).map((x) => x.name || x.label).filter(Boolean).join(', ');
  const topics = [...F.FEATURES.map(([t, g, l]) => [t, g, l]),
    ['Datenebenen', 'layers', GROUPS.flatMap((g) => LAYERS.filter((l) => l.group === g.id).map((l) => [l.name, l.desc || 'OpenStreetMap', '', l.glyph]))],
    ['Kartenstile und Karten-Ebenen', 'map', [['Kartenstile', names(BASE_MAPS)], ['Karten-Ebenen', names(OVERLAYS)], ['Historische Karten', names(HIST_MAPS)]]]];
  const all = topics.reduce((n, x) => n + x[2].length, 0), fresh = topics.flatMap((x) => x[2]).filter((x) => F.isNew(x[2], cur));
  const li = ([n, d, s, g]) => `<li>${g ? ic(g, 'ic sm') : ''}<b>${esc(n)}</b>${F.isNew(s, cur) ? ' <span class="beta-tag">neu</span>' : ''}<small>${esc(d)}</small></li>`;
  const card = (t, g, l, open) => `<details class="feat"${open ? ' open' : ''}><summary>${ic(g)}<b>${esc(t)}</b><em>${l.length}</em></summary><ul>${l.map(li).join('')}</ul></details>`;
  $('#featTitle').textContent = `Alle Funktionen (${all})`;
  box.innerHTML = (fresh.length ? card('Neu', 'star', fresh.map(([n, d, , g]) => [n, d, '', g]), true) : '') + topics.map(([t, g, l]) => card(t, g, l, false)).join('');
}
function renderAbout() {
  $('#aboutBody').innerHTML = `<div style="text-align:center;padding:28px 0 8px"><div class="logo big"><svg class="logo-std" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/></svg><svg class="logo-neon" viewBox="24 24 60 60" aria-hidden="true"><rect x="24" y="24" width="60" height="60" fill="#000"/><path d="M28,28H70L80,38V80H38L28,70Z" style="fill:none;stroke:#FF3B4E;stroke-width:3"/><circle cx="54" cy="54" r="15" style="fill:none;stroke:#FF3B4E;stroke-width:3"/><path d="M54,33v9M54,66v9M33,54h9M66,54h9" style="fill:none;stroke:#FF3B4E;stroke-width:3"/><path d="M50,50h8v8h-8z" style="fill:#FF3B4E;stroke:none"/><path d="M52.5,52.5h3v3h-3z" style="fill:#000;stroke:none"/></svg></div>
    <div style="font-size:24px;font-weight:800;letter-spacing:-.02em">All-Maps</div><div class="muted">Version ${esc(installedVersion() || '1.12')}${curIsBeta() ? ' <span class="beta-tag">Beta</span>' : ''}${buildTime() ? ` · erstellt ${esc(buildTime())}` : ''} ${isNative ? '' : '(Browser-Vorschau)'}</div></div>
    <div class="btn-row" style="justify-content:center"><button class="btn" id="aboutUpd">${ic('download')} Updates (in den Einstellungen)</button><button class="btn" id="aboutBug">${ic('triangle-alert')} Fehler melden</button></div>
    <div class="list"><div class="row"><div class="txt"><b>Wie NewPipe, nur für Karten</b><small>Die App holt alle Daten direkt bei den öffentlichen Quellen ab. Es gibt keinen eigenen Server, kein Konto und keine Auswertung, wo du bist. „Mein Verlauf“ ist freiwillig und bleibt verschlüsselt auf dem Handy.</small></div></div>
    <div class="row"><div class="txt"><b>Gespeichert wird nur lokal</b><small>Einstellungen, Schlüssel, eigene Quellen und der letzte Kartenausschnitt bleiben auf dem Gerät. Fotos werden nie hochgeladen.</small></div></div>
    <div class="row"><div class="txt"><b>Doppelte Einträge</b><small>Orte und Haltestellen mit gleichem Namen in der Nähe werden zusammengeführt, ebenso Flugzeuge (ICAO-Adresse), Schiffe (MMSI), Fahrten, Abfahrten und Verkehrsmeldungen. Ein Objekt erscheint nur in einer Ebene.</small></div></div></div>
    <div class="group-title" id="featTitle">Alle Funktionen</div><div id="featBox"></div>` + licensesHtml();
  renderFeatures();
  $('#aboutUpd').onclick = openUpdates;
  $('#aboutBug').onclick = openBugReport;
}

// ---------------------------------------------------------------------------
// Beobachtungskreise
const watchLayer = L.layerGroup().addTo(map);
let editingWatch = null, watchEditMove = null;
function drawWatches() {
  watchLayer.clearLayers();
  if (!S().watchShow) return;
  for (const w of S().watches) {
    if (w.id === editingWatch) continue; // wird gerade bearbeitet: Vorschau statt altem Kreis
    const o = { renderer, color: '#f59e0b', weight: 2, opacity: w.active ? 0.9 : 0.35, dashArray: '8 6', fill: true, fillOpacity: 0.04, interactive: false };
    if (w.poly) L.polygon(w.poly, o).addTo(watchLayer);
    else L.circle([w.lat, w.lon], { ...o, radius: w.r * 1000 }).addTo(watchLayer);
  }
}
const fmtWhen = (t) => { const d = new Date(t); return (Date.now() - t < 86400000 ? '' : DAY_FMT.format(d) + ' ') + T_FMT.format(d); };
const DAY_FMT = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' });
let notifyAt = {};
// Zonenname immer aktuell aus den Einstellungen (Protokoll speichert nur den Namen zum Zeitpunkt des Ereignisses)
const zoneName = (e) => S().watches.find((x) => x.id === e.w)?.name || e.wn || 'Zone';
function onWatchEvents(evs) {
  if ($('#watchPage').classList.contains('open')) renderWatchPage();
  // Benachrichtigungen bündeln: je Kreis und Kategorie höchstens alle 2 Minuten
  const groups2 = new Map();
  for (const e of evs) {
    if (e.quiet && !e.urgent) continue;
    const w = S().watches.find((x) => x.id === e.w);
    if (!w || !w.notify) continue;
    const k = e.w + '|' + e.k;
    if (!groups2.has(k)) groups2.set(k, []);
    groups2.get(k).push(e);
  }
  for (const [k, list] of groups2) {
    const urgent = list.some((e) => e.urgent);
    if (!urgent && Date.now() - (notifyAt[k] || 0) < 120000) continue;
    notifyAt[k] = Date.now();
    const e = list[0];
    const title = `${zoneName(e)}: ${list.length > 1 ? `${list.length}× ${WATCH_CATS[e.k][0]}` : e.title}`;
    const text = list.slice(0, 6).map((x) => (list.length > 1 ? x.title + (x.text ? ' – ' + x.text : '') : x.text || (x.ev === 'new' ? 'Neu im Kreis' : 'Im Kreis'))).join('\n');
    if (nativeHas('notify')) nativeSync('notify', title, text); else toast(title);
  }
}
// Umweltwarnungen: Standort = GPS, sonst letzter bekannter (Gerät oder gespeichert, höchstens 6 Stunden alt)
function envPos() {
  if (mePos) return { lat: mePos.lat, lon: mePos.lon, t: mePos.seen };
  try { const j = JSON.parse(nativeSync('lastLocation') || 'null'); if (j && Number.isFinite(j.lat) && Number.isFinite(j.lon)) return { lat: j.lat, lon: j.lon, t: j.t }; } catch ($e) { oops($e); /* alte App */ }
  try { const f = JSON.parse(localStorage.getItem('lastFix') || 'null'); if (f && Number.isFinite(f.lat) && Date.now() - f.t < 6 * 3600000) return { lat: f.lat, lon: f.lon, t: f.t }; } catch ($e) { oops($e); /* kaputt */ }
  return null;
}
function onEnvEvents(list) {
  const urgent = list.filter((e) => e.urgent);
  const title = list.length === 1 ? `⚠ ${list[0].title}` : `⚠ ${list.length} Umweltwarnungen (${S().envWarnR} km)`;
  const text = list.slice(0, 6).map((e) => (list.length > 1 ? e.title + (e.text ? ' – ' + e.text : '') : e.text)).join('\n');
  if (nativeHas('notify')) nativeSync('notify', title, text); else toast(title);
  if (!urgent.length && !nativeHas('notify')) return;
  toast(title);
}
function syncEnvWarn() {
  if (S().envWarn) startEnvWarn({ getPos: envPos, getRadius: () => S().envWarnR, getCats: () => S().envWarnCats, onEvents: onEnvEvents });
  else stopEnvWarn();
  syncWatchEngine(true);
}
function syncWatchEngine(serviceOnly) {
  if (serviceOnly === true) { syncKeepAlive(); return; }
  drawWatches();
  const any = S().watches.some((w) => w.active);
  if (any) startWatchEngine({ getWatches: () => S().watches, onEvents: onWatchEvents });
  else stopWatchEngine();
  syncKeepAlive();
}
// Dauerhafte Benachrichtigung hält die App wach: für Beobachtungskreise und/oder Umweltwarnungen im Hintergrund
function syncKeepAlive() {
  if (!nativeHas('watchService')) return;
  const n = S().watches.filter((w) => w.active).length;
  const wOn = n > 0 && S().watchBg, eOn = S().envWarn && S().envWarnBg;
  const parts = [wOn ? `${n} ${n === 1 ? 'Kreis' : 'Kreise'} aktiv` : '', eOn ? `Umweltwarnungen (${S().envWarnR} km)` : ''].filter(Boolean);
  nativeSync('watchService', !!(wOn || eOn), parts.join(' · '));
}
function newWatch() {
  const c = map.getCenter();
  const id = 'w' + Date.now().toString(36);
  const w = { id, name: `Zone ${S().watches.length + 1}`, lat: +c.lat.toFixed(5), lon: +c.lng.toFixed(5), r: 5,
    cats: { flights: true, vehicles: true, quakes: true, warnings: true, gauges: true, ships: false }, notify: true, active: true };
  if (S().watches.length >= 10) { toast('Höchstens 10 Kreise'); return; }
  settings.set({ watches: [...S().watches, w] });
  syncWatchEngine(); editWatch(id);
}
const watchBounds = (w) => (w.poly ? L.latLngBounds(w.poly).pad(0.15) : L.latLng(w.lat, w.lon).toBounds(w.r * 2000 * 1.15));
function editWatch(id) {
  const w = S().watches.find((x) => x.id === id); if (!w) return;
  // Die Seite „Beobachtung“ liegt über dem Fenster: schließen, Zone auf der Karte zeigen, nach dem Speichern zurück
  const fromPage = stack.includes('watchPage');
  if (fromPage) closePanelId('watchPage');
  try { map.flyToBounds(watchBounds(w), { duration: 0.6 }); } catch ($e) { oops($e); /* egal */ }
  const back = () => { if (fromPage) openPanel('watchPage'); };
  let shape = w.poly ? 'poly' : 'circle';
  const h = `<div class="seg" style="margin-bottom:12px"><button data-wshape="circle">${ic('circle', 'ic sm')} Kreis</button><button data-wshape="poly">${ic('pentagon', 'ic sm')} Eigene Zone</button></div>
    <div class="watch-hint">${ic('move', 'ic sm')} <span id="wHint"></span></div>
    <div class="field"><label id="wPosL">Mitte</label><div class="muted" id="wPos"></div>
      <div class="btn-row" id="wPolyBtns"><button class="btn" id="wUndo">Letzten Punkt entfernen</button><button class="btn" id="wReset">Neu zeichnen</button></div></div>
    <div class="field"><label>Name</label><input type="text" id="wName" maxlength="40" value="${esc(w.name)}"></div>
    <div class="field" id="wRadF"><label>Radius</label>${`<div class="seg wrap">${RADII.map((r) => `<button data-wr="${r}" class="${r === w.r ? 'on' : ''}">${String(r).replace('.', ',')} km</button>`).join('')}</div>`}
      <small>Bus & Bahn nur bis 25 km Radius.</small></div>
    <div class="field"><label>Was soll aufgezeichnet werden?</label>
      ${Object.entries(WATCH_CATS).map(([k, [name, g]]) => `<label class="srcrow"><input type="checkbox" data-wc="${k}"${w.cats[k] ? ' checked' : ''}><span><b>${ic(g, 'ic sm')} ${esc(name)}</b></span></label>`).join('')}</div>
    <label class="srcrow"><input type="checkbox" id="wNotify"${w.notify ? ' checked' : ''}><span><b>Benachrichtigung aufs Handy</b><small>Neue Ereignisse melden (gebündelt, höchstens alle 2 Minuten je Art)</small></span></label>
    <label class="srcrow"><input type="checkbox" id="wActive"${w.active ? ' checked' : ''}><span><b>Aktiv</b></span></label>
    <div class="btn-row"><button class="btn primary" id="wSave">Speichern</button><button class="btn" id="wHere">Auf Kartenmitte setzen</button><button class="btn" id="wDel">Löschen</button></div>`;
  showDetail('Beobachtungszone', h, { type: 'watch', id });
  let r = w.r, pos = L.latLng(w.lat, w.lon);
  let pts = w.poly ? w.poly.map((p) => L.latLng(p[0], p[1])) : [];
  editingWatch = id; drawWatches();
  const clampLL = (ll) => L.latLng(+Math.max(-84.9, Math.min(84.9, ll.lat)).toFixed(5), +L.Util.wrapNum(ll.lng, [-180, 180], true).toFixed(5));
  const layer = L.layerGroup().addTo(highlight);
  const handleIcon = (cls, inner) => L.divIcon({ className: '', html: `<div class="${cls}">${inner}</div>`, iconSize: [40, 40], iconAnchor: [20, 20] });
  // Neu zeichnen: Kreis mit ziehbarem Mittelpunkt bzw. Vieleck mit ziehbaren Eckpunkten
  const redraw = () => {
    layer.clearLayers();
    const body = $('#detailBody');
    body.querySelectorAll('[data-wshape]').forEach((x) => x.classList.toggle('on', x.dataset.wshape === shape));
    $('#wRadF').classList.toggle('hidden', shape !== 'circle');
    $('#wPolyBtns').classList.toggle('hidden', shape !== 'poly');
    $('#wPosL').textContent = shape === 'circle' ? 'Mitte' : 'Eckpunkte';
    if (shape === 'circle') {
      $('#wHint').innerHTML = '<b>Position wählen:</b> den Punkt in der Kreismitte ziehen oder auf die Karte tippen. Fenster nach unten schieben, um mehr Karte zu sehen.';
      $('#wPos').textContent = `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`;
      const c = L.circle(pos, { radius: r * 1000, renderer, color: '#f59e0b', weight: 3, fillOpacity: 0.08, interactive: false }).addTo(layer);
      const hd = L.marker(pos, { draggable: true, autoPan: true, zIndexOffset: 3000, keyboard: false, icon: handleIcon('watch-handle', ic('move')) }).addTo(layer);
      hd.on('drag', (e) => c.setLatLng(e.target.getLatLng()));
      hd.on('dragend', (e) => { pos = clampLL(e.target.getLatLng()); redraw(); });
    } else {
      $('#wHint').innerHTML = '<b>Zone zeichnen:</b> auf die Karte tippen setzt einen neuen Eckpunkt, Eckpunkte lassen sich ziehen. Mindestens 3 Punkte.';
      $('#wPos').textContent = pts.length >= 3 ? `${pts.length} Punkte` : `${pts.length} von mindestens 3 Punkten gesetzt`;
      if (pts.length >= 2) (pts.length >= 3 ? L.polygon(pts, { renderer, color: '#f59e0b', weight: 3, fillOpacity: 0.08, interactive: false }) : L.polyline(pts, { renderer, color: '#f59e0b', weight: 3, dashArray: '6 6', interactive: false })).addTo(layer);
      pts.forEach((p, i) => {
        const m = L.marker(p, { draggable: true, autoPan: true, zIndexOffset: 3000, keyboard: false, icon: handleIcon('watch-vertex', String(i + 1)) }).addTo(layer);
        m.on('dragend', (e) => { pts[i] = clampLL(e.target.getLatLng()); redraw(); });
      });
    }
  };
  watchEditMove = (ll) => {
    if (shape === 'circle') pos = clampLL(ll);
    else if (pts.length < 60) pts.push(clampLL(ll)); else toast('Höchstens 60 Punkte');
    redraw();
  };
  const body = $('#detailBody');
  body.querySelectorAll('[data-wshape]').forEach((b) => b.onclick = () => {
    shape = b.dataset.wshape;
    // Beim ersten Wechsel zur Zone: Viereck in Größe des Kreises als Startpunkt
    if (shape === 'poly' && pts.length < 3) {
      const d = (r * 1000 * 0.7), b0 = pos.toBounds(d * 2);
      pts = [b0.getNorthWest(), b0.getNorthEast(), b0.getSouthEast(), b0.getSouthWest()].map(clampLL);
    }
    redraw();
  });
  body.querySelectorAll('[data-wr]').forEach((b) => b.onclick = () => { r = +b.dataset.wr; body.querySelectorAll('[data-wr]').forEach((x) => x.classList.toggle('on', x === b)); redraw(); });
  $('#wUndo').onclick = () => { pts.pop(); redraw(); };
  $('#wReset').onclick = () => { pts = []; redraw(); toast('Tippe auf die Karte, um Eckpunkte zu setzen'); };
  redraw();
  const save = () => {
    const cats = Object.fromEntries([...body.querySelectorAll('[data-wc]')].map((i) => [i.dataset.wc, i.checked]));
    const notify = $('#wNotify').checked;
    let geo;
    if (shape === 'poly') {
      if (pts.length < 3) { toast('Eine Zone braucht mindestens 3 Punkte'); return false; }
      const g = zoneGeom({ poly: pts.map((p) => [p.lat, p.lng]) });
      geo = { poly: pts.map((p) => [p.lat, p.lng]), lat: +g.lat.toFixed(5), lon: +g.lon.toFixed(5) };
    } else geo = { lat: pos.lat, lon: pos.lng, r, poly: undefined };
    settings.set({ watches: S().watches.map((x) => {
      if (x.id !== id) return x;
      const nx = { ...x, name: $('#wName').value.trim().slice(0, 40) || 'Zone', cats, notify, active: $('#wActive').checked, ...geo };
      if (!nx.poly) delete nx.poly;
      return nx;
    }) });
    resetWatchState(id);
    if (notify && nativeHas('notifyPermission')) nativeCall('notifyPermission').then((st) => { if (st !== 'granted') toast('Benachrichtigungen sind für All-Maps ausgeschaltet'); });
    syncWatchEngine();
    return true;
  };
  $('#wSave').onclick = () => { if (save()) { closePanelId('detailSheet'); renderWatchPage(); back(); } };
  $('#wHere').onclick = () => {
    const c = map.getCenter();
    if (shape === 'circle') { pos = clampLL(c); redraw(); }
    else if (pts.length) { // ganze Zone zur Kartenmitte verschieben
      const g = zoneGeom({ poly: pts.map((p) => [p.lat, p.lng]) });
      pts = pts.map((p) => clampLL(L.latLng(p.lat + c.lat - g.lat, p.lng + c.lng - g.lon))); redraw();
    }
    toast('Verschoben – zum Übernehmen „Speichern“ tippen');
  };
  $('#wDel').onclick = () => { settings.set({ watches: S().watches.filter((x) => x.id !== id) }); resetWatchState(id); syncWatchEngine(); closePanelId('detailSheet'); renderWatchPage(); back(); };
}
let watchFilter = '';
// Ereignisse einer Zone (oder aller) als Datei exportieren
async function exportWatchLog(fmt) {
  const lg = getLog().filter((e) => !watchFilter || e.w === watchFilter);
  if (!lg.length) { toast('Keine Ereignisse zum Exportieren'); return; }
  const zone = watchFilter ? (S().watches.find((w) => w.id === watchFilter)?.name || 'Zone') : 'alle';
  const evName = (e) => (e.ev === 'leave' ? 'verlassen' : e.ev === 'enter' ? 'betreten' : 'neu');
  const iso = (t) => new Date(t).toISOString();
  let text, mime, ext;
  if (fmt === 'csv') {
    // Felder in Anführungszeichen; Formel-Zeichen am Anfang entschärfen (CSV-Injection in Tabellenprogrammen)
    const q = (v) => { let x = String(v ?? ''); if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
    text = '\ufeff' + ['Zeit (UTC);Zeit (lokal);Zone;Art;Ereignis;Titel;Details;Breite;Länge',
      ...lg.map((e) => [iso(e.t), new Date(e.t).toLocaleString('de-DE'), zoneName(e), (WATCH_CATS[e.k] || [e.k])[0], evName(e), e.title, e.text, e.lat ?? '', e.lon ?? ''].map(q).join(';'))].join('\r\n');
    mime = 'text/csv'; ext = 'csv';
  } else {
    text = JSON.stringify({ type: 'FeatureCollection', features: lg.filter((e) => Number.isFinite(e.lat) && Number.isFinite(e.lon)).map((e) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [e.lon, e.lat] },
      properties: { time: iso(e.t), zone: zoneName(e), category: (WATCH_CATS[e.k] || [e.k])[0], event: evName(e), title: e.title, details: e.text } })) });
    mime = 'application/geo+json'; ext = 'geojson';
  }
  const name = `All-Maps-Ereignisse-${zone.replace(/[^A-Za-z0-9ÄÖÜäöüß_-]+/g, '_')}-${new Date().toISOString().slice(0, 10)}.${ext}`;
  try {
    if (nativeHas('saveFile')) { const r = await nativeCall('saveFile', name, mime, text); toast(r === 'ok' ? 'Exportiert' : r); }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime })); a.download = name; a.click(); toast('Exportiert'); }
  } catch (e) { oops(e); toast('Export fehlgeschlagen: ' + e.message); }
}
function renderWatchPage() {
  const ws = S().watches;
  const lg = getLog().filter((e) => !watchFilter || e.w === watchFilter);
  const cnt = (id) => getLog().filter((e) => e.w === id && e.ev !== 'leave').length;
  $('#watchBody').innerHTML = `<p class="muted">Setze Kreise auf der Karte. Darin wird jede Minute geprüft, was neu hineinkommt – Flugzeuge, Bus & Bahn, Schiffe, Erdbeben, Unwetterwarnungen, Hochwasser – und hier aufgezeichnet. Alles bleibt auf dem Gerät.</p>
    <div class="list">${ws.map((w) => `<div class="row"><div class="ico" style="--c:#f59e0b">${ic('bell')}</div><div class="txt"><b>${esc(w.name)}</b>
      <small>${w.poly ? `Zone (${w.poly.length} Punkte)` : String(w.r).replace('.', ',') + ' km'} · ${Object.keys(WATCH_CATS).filter((k) => w.cats[k]).map((k) => WATCH_CATS[k][0]).join(', ') || 'nichts gewählt'} · ${cnt(w.id)} Ereignisse${w.active ? '' : ' · pausiert'}</small></div>
      <button class="iconbtn sm" aria-label="Auf Karte zeigen" data-wgo="${w.id}">${ic('map')}</button><button class="iconbtn sm" aria-label="Bearbeiten" data-wedit="${w.id}">${ic('pencil')}</button></div>`).join('') || '<div class="row"><div class="txt"><small>Noch keine Kreise.</small></div></div>'}</div>
    <div class="btn-row"><button class="btn primary" id="wNew">${ic('plus', 'ic sm')} Kreis oder Zone hinzufügen</button></div>
    <label class="srcrow" style="margin-top:12px"><input type="checkbox" id="wShow"${S().watchShow ? ' checked' : ''}><span><b>Kreise auf der Karte zeigen</b><small>Zeigt, welche Flächen beobachtet werden. Ausgeblendet läuft die Aufzeichnung weiter.</small></span></label>
    <label class="srcrow" style="margin-top:4px"><input type="checkbox" id="wBg"${S().watchBg ? ' checked' : ''}><span><b>Auch im Hintergrund prüfen</b><small>Eine dauerhafte Benachrichtigung hält die App wach (braucht mehr Akku). Die App dabei nicht aus der Übersicht wegwischen.</small></span></label>
    <div class="group-title" style="margin-top:18px">Protokoll</div>
    <div class="seg wrap" style="margin-bottom:8px"><button data-wf="" class="${!watchFilter ? 'on' : ''}">Alle</button>${ws.map((w) => `<button data-wf="${w.id}" class="${watchFilter === w.id ? 'on' : ''}">${esc(w.name)}</button>`).join('')}</div>
    <table class="kv">${lg.slice(-300).reverse().map((e) => `<tr class="${e.ev === 'leave' ? 'muted' : ''}"><td>${fmtWhen(e.t)}</td><td>${ic((WATCH_CATS[e.k] || ['', 'map-pin'])[1], 'ic sm')} <b>${esc(e.title)}</b> <span class="muted">${e.ev === 'leave' ? 'hat den Kreis verlassen' : e.ev === 'enter' ? 'im Kreis' : 'neu'} · ${esc(zoneName(e))}</span>${e.text ? `<br><small>${esc(e.text)}</small>` : ''}</td></tr>`).join('') || '<tr><td class="muted">Noch keine Ereignisse.</td></tr>'}</table>
    ${lg.length > 300 ? `<small class="muted">Die neuesten 300 von ${lg.length} Einträgen.</small>` : ''}
    <div class="btn-row"><button class="btn" id="wExpCsv">${ic('download', 'ic sm')} Als CSV exportieren</button><button class="btn" id="wExpGeo">${ic('download', 'ic sm')} Als GeoJSON exportieren</button><button class="btn" id="wClear">Protokoll löschen</button></div>
    <small class="muted">Exportiert wird, was oben im Filter gewählt ist (alle oder eine Zone). CSV öffnet sich in Excel/LibreOffice, GeoJSON in Karten-Programmen.</small>`;
  $('#wNew').onclick = () => newWatch();
  $('#wShow').onchange = (e) => { settings.set({ watchShow: e.target.checked }); drawWatches(); };
  $('#wBg').onchange = (e) => { settings.set({ watchBg: e.target.checked }); if (e.target.checked && nativeHas('notifyPermission')) nativeCall('notifyPermission'); syncWatchEngine(); };
  $('#wClear').onclick = () => { clearLog(watchFilter); renderWatchPage(); };
  $('#wExpCsv').onclick = () => exportWatchLog('csv');
  $('#wExpGeo').onclick = () => exportWatchLog('geojson');
  $('#watchBody').querySelectorAll('[data-wedit]').forEach((b) => b.onclick = () => editWatch(b.dataset.wedit));
  $('#watchBody').querySelectorAll('[data-wgo]').forEach((b) => b.onclick = () => {
    const w = S().watches.find((x) => x.id === b.dataset.wgo); if (!w) return;
    closePanelId('watchPage'); map.flyToBounds(watchBounds(w), { duration: 0.7 });
  });
  $('#watchBody').querySelectorAll('[data-wf]').forEach((b) => b.onclick = () => { watchFilter = b.dataset.wf; renderWatchPage(); });
}

// ---------------------------------------------------------------------------
// Markierungen: Bewegliches (Flugzeug, Schiff, Bus/Bahn) merken, wiederfinden und verfolgen. Orte: favs.js

function setMarks(list) {
  settings.set({ marks: list });
  markSet = new Set(S().marks.map((m) => mkey(m.type, m.id)));
}
// Letzte Position merken (gesammelt alle 20 s gespeichert, nicht bei jedem Bild)
function persistMarkPos() {
  clearTimeout(markSaveT); markSaveT = null;
  if (!markLive.size) return;
  setMarks(S().marks.map((m) => { const p = markLive.get(mkey(m.type, m.id)); return p && p.t > (m.t || 0) ? { ...m, lat: p.lat, lon: p.lon, t: p.t } : m; }));
}
document.addEventListener('visibilitychange', () => { if (document.hidden && markSaveT) persistMarkPos(); });

/** Von den Zeichenfunktionen aufgerufen, wenn ein Objekt eine Position hat. */
function markSeen(type, id, lat, lon, open) {
  const k = mkey(type, id);
  if (pendingOpen && pendingOpen.k === k && Date.now() < pendingOpen.until && pendingOpen.was === uiNow() && open) { pendingOpen = null; setTimeout(open, 0); }
  if (follow && follow.k === k) { follow.seen = Date.now(); followTo(lat, lon); }
  if (!markSet.has(k)) return;
  markLive.set(k, { lat, lon, t: Date.now() });
  if (!markSaveT) markSaveT = setTimeout(persistMarkPos, 20000);
}

function followTo(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const pt = map.latLngToContainerPoint([lat, lon]), c = map.getSize().divideBy(2);
  if (pt.distanceTo(c) > 40) map.panTo([lat, lon], { animate: true, duration: 0.6 });
}
function showFollowBar() {
  const b = $('#followBar');
  b.classList.toggle('hidden', !follow);
  if (follow) b.innerHTML = `${ic('binoculars', 'ic sm')} Verfolge ${esc(follow.name)} <span class="x">${ic('x', 'ic sm')}</span>`;
}
function startFollow(type, id, name) {
  follow = { k: mkey(type, id), type, id: String(id), name: name || MARK_TYPES[type][0], seen: 0 };
  showFollowBar();
  const p = markCurrent(type, id);
  if (p) map.flyTo([p.lat, p.lon], Math.max(map.getZoom(), MARK_TYPES[type][3] - 1), { duration: 0.7 });
  const ly = MARK_TYPES[type][2];
  if (ly && !enabled(ly)) { if (solo[ly]) soloAdd(ly, id); else setLayer(ly, true); }
}
function stopFollow(msg) {
  if (!follow) return;
  follow = null; showFollowBar();
  if (msg) toast(msg);
  if (openDetail) { const bar = $('#detailBody .mark-bar'); if (bar) bar.outerHTML = markBar(openDetail); }
}
$('#followBar').onclick = () => stopFollow('Verfolgen beendet');
map.on('dragstart', () => stopFollow('Verfolgen beendet (Karte verschoben)'));

/** Aktuelle Daten eines Objekts (falls gerade geladen). */
function markCurrent(type, id) {
  id = String(id);
  if (type === 'flight') { const f = flights.find((x) => x.hex === id); return f && { lat: f.lat, lon: f.lon, open: () => showFlight(f) }; }
  if (type === 'ship') { const sh = shipStream.ships.get(id) || shipStream.ships.get(+id); return sh && sh.lat != null && { lat: sh.lat, lon: sh.lon, open: () => showShip(sh) }; }
  if (type === 'vehicle') { const sg = vehicles.find((x) => String(x[0].id) === id); const p = sg && vehiclePos(sg, Date.now()); return p && { lat: p.lat, lon: p.lon, open: () => showVehicle(sg) }; }
  return null;
}

function markBar(meta) {
  if (!meta || !MARK_TYPES[meta.type]) return '';
  const k = mkey(meta.type, meta.id), on = markSet.has(k), f = follow?.k === k;
  return `<div class="mark-bar"><button class="chipbtn${on ? ' on' : ''}" data-mark>${ic('star', 'ic sm')} ${on ? 'Markiert' : 'Markieren'}</button>`
    + `<button class="chipbtn${f ? ' on' : ''}" data-follow>${ic('binoculars', 'ic sm')} ${f ? 'Verfolgen aus' : 'Verfolgen'}</button></div>`;
}
function refreshMarkVisuals() {
  if (flights.length) renderFlights();
  if (enabled('ships')) renderShips(shipStream.ships);
  if (vehicles.length) drawVehicles();
  if ($('#marksPage').classList.contains('open')) renderMarksPage();
}
function toggleMark(meta) {
  const k = mkey(meta.type, meta.id);
  if (markSet.has(k)) {
    setMarks(S().marks.filter((m) => mkey(m.type, m.id) !== k)); markLive.delete(k);
    toast('Markierung entfernt');
  } else {
    if (S().marks.length >= 50) { toast('Höchstens 50 Markierungen'); return; }
    const cur = markCurrent(meta.type, meta.id);
    const end = meta.type === 'vehicle' ? vehicleEnd(String(meta.id)) : null;
    setMarks([...S().marks, { type: meta.type, id: String(meta.id), name: $('#detailTitle').textContent.slice(0, 80), layer: '',
      lat: cur?.lat ?? null, lon: cur?.lon ?? null, t: cur ? Date.now() : 0, ...(end ? { end } : {}) }]);
    toast('Markiert – wiederfinden unter Menü → Favoriten');
  }
  const bar = $('#detailBody .mark-bar'); if (bar) bar.outerHTML = markBar(meta);
  refreshMarkVisuals();
}
// „Mit Bus & Bahn / mit dem Auto hierher“ aus beliebigen Details
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-route-to],[data-route-from],[data-route-via]'); if (!b) return;
  let p = null; try { p = JSON.parse(b.dataset.routeTo || b.dataset.routeFrom || b.dataset.routeVia); } catch ($e) { oops($e); return; }
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return;
  if (b.dataset.routeVia) { closePanelId('detailSheet'); routing.addStop(p); return; }
  routing.open(b.dataset.routeTo ? { to: p, mode: b.dataset.routeMode } : { from: p });
});
$('#detailBody').addEventListener('click', (e) => {
  if (!openDetail) return;
  if (e.target.closest('[data-mark]')) toggleMark(openDetail);
  else if (e.target.closest('[data-follow]')) {
    if (follow?.k === mkey(openDetail.type, openDetail.id)) stopFollow('Verfolgen beendet');
    else { startFollow(openDetail.type, openDetail.id, $('#detailTitle').textContent); const bar = $('#detailBody .mark-bar'); if (bar) bar.outerHTML = markBar(openDetail); }
  }
});

/** Zu einer Markierung springen; ist das Objekt (wieder) geladen, öffnen sich seine Details. */
function goToMark(m) {
  const T = MARK_TYPES[m.type];
  const layer = T[2];
  if (!enabled(layer)) { if (solo[layer]) soloAdd(layer, m.id); else setLayer(layer, true); }
  const cur = markCurrent(m.type, m.id), live = markLive.get(mkey(m.type, m.id));
  const pos = cur || live || (m.lat != null ? { lat: m.lat, lon: m.lon } : null);
  if (!pos) { toast('Position noch unbekannt'); return; }
  closePanelId('marksPage');
  map.flyTo([pos.lat, pos.lon], Math.max(map.getZoom(), T[3]), { duration: 0.8 });
  stopLater(); if (cur) openLater(cur.open, 900);
  else { pendingOpen = { k: mkey(m.type, m.id), until: Date.now() + 30000, was: uiNow() }; toast('Letzte bekannte Position – suche aktuelle …'); }
}

// Markierte Busse/Bahnen nach Ankunft an der Endhaltestelle automatisch entfernen
const tripEndTime = (stops) => { const l = Array.isArray(stops) && stops[stops.length - 1]; const v = l && (l.arr ?? l.dep); return Number.isFinite(v) ? v : null; };
function vehicleEnd(id) {
  if (vehTrip?.id === id && vehTrip.stops) return tripEndTime(vehTrip.stops);
  return null;
}
function noteTripEnd(id, end) {
  if (!end) return;
  const k = mkey('vehicle', id);
  if (!markSet.has(k)) return;
  const ms = S().marks;
  if (ms.some((m) => mkey(m.type, m.id) === k && m.end !== end)) setMarks(ms.map((m) => (mkey(m.type, m.id) === k ? { ...m, end } : m)));
}
const TRIP_GRACE = 10 * 60000;       // nach der Ankunft (mit Echtzeit) noch kurz behalten – fängt weitere Verspätung ab
const TRIP_STALE = 16 * 3600000;     // ohne bekannte Ankunft: nach 16 h nicht mehr gesehen ist die Fahrt sicher vorbei
async function pruneEndedMarks() {
  const now = Date.now();
  const due = S().marks.filter((m) => m.type === 'vehicle' && !markCurrentLive(m) && (
    (Number.isFinite(m.end) && now > m.end + TRIP_GRACE) || (!Number.isFinite(m.end) && (m.t || 0) && now - Math.max(m.t, markLive.get(mkey(m.type, m.id))?.t || 0) > TRIP_STALE)));
  let gone = [];
  for (const m of due) {
    // Die Ankunft stammt vom letzten Öffnen, die Fahrt kann seitdem Verspätung haben: erst nachfragen, dann entfernen
    if (Number.isFinite(m.end)) {
      let t = null;
      try { t = await fetchTrip(m.id, true); } catch (e) { oops(e); if (!(e.status >= 400 && e.status < 429) && now - m.end < 6 * 3600000) continue; }   // ohne Netz: später noch einmal
      const end = t && tripEndTime(t.stops); if (end && Date.now() <= end + TRIP_GRACE) { noteTripEnd(m.id, end); continue; }
    }
    gone.push(m);
  }
  gone = gone.filter((m) => markSet.has(mkey(m.type, m.id)));   // inzwischen selbst entfernt
  if (!gone.length) return 0;
  const del = new Set(gone.map((m) => mkey(m.type, m.id)));
  setMarks(S().marks.filter((m) => !del.has(mkey(m.type, m.id))));
  for (const k of del) { markLive.delete(k); if (follow?.k === k) stopFollow(); }
  for (const m of gone) soloDrop(MARK_TYPES.vehicle[2], m.id);
  toast(gone.length === 1 ? `${gone[0].name || 'Fahrt'} hat das Ziel erreicht – Markierung entfernt` : `${gone.length} beendete Fahrten aus den Markierungen entfernt`);
  return gone.length;
}
// Fährt das Fahrzeug noch (laut Live-Daten unterwegs oder wartend)? Dann nie entfernen, auch bei Verspätung.
function markCurrentLive(m) {
  const sg = vehicles.find((x) => String(x[0].id) === String(m.id));
  if (!sg) return false;
  return !!vehiclePos(sg, Date.now());
}
let pruning = false;
async function pruneMarks() {
  if (pruning || document.hidden || !S().marks.some((m) => m.type === 'vehicle')) return;
  pruning = true;
  try { if (await pruneEndedMarks()) refreshMarkVisuals(); } catch ($e) { oops($e); } finally { pruning = false; }
}
setInterval(pruneMarks, 60000); setTimeout(pruneMarks, 4000);

function renderMarksPage() {
  const list = [...S().marks].sort((a, b) => (b.t || 0) - (a.t || 0));
  const when = (m) => {
    const k = mkey(m.type, m.id);
    if (markCurrent(m.type, m.id)) return 'gerade auf der Karte';
    const t = markLive.get(k)?.t || m.t;
    return t ? 'zuletzt gesehen ' + fmtAge(t) : 'Position unbekannt';
  };
  const rows = list.map((m, i) => `<div class="row"><div class="ico" style="--c:#facc15">${ic(MARK_TYPES[m.type][1])}</div>
      <div class="txt"><b>${esc(m.name || MARK_TYPES[m.type][0])}</b><small>${esc(MARK_TYPES[m.type][0])} · ${esc(when(m))}</small></div>
      <button class="iconbtn sm" aria-label="Zeigen" data-mgo="${i}">${ic('map')}</button>
      <button class="iconbtn sm" aria-label="Verfolgen" data-mfol="${i}">${ic('binoculars')}</button>
      <button class="iconbtn sm" aria-label="Entfernen" data-mdel="${i}">${ic('trash-2')}</button></div>`).join('');
  $('#marksBody').innerHTML = `${favs.page(sw)}
    <div class="group-title">Zuhause und Arbeit</div><div class="list">${bases.rows()}</div>
    <div class="group-title">Eigene Punkte</div><p class="muted" style="margin:0 4px 8px">Karte an einer Stelle lange gedrückt halten, um einen Punkt zu setzen und zu beschriften.</p>
    <div class="list">${S().pins.map((p, i) => `<div class="row"><div class="ico" style="--c:${esc(p.color || '#f43f5e')};color:${esc(p.color || '#f43f5e')}">${ic(p.icon || 'map-pin')}</div>
      <div class="txt"><b>${esc(p.name || 'Punkt')}</b><small>${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}</small></div>
      <button class="iconbtn sm" aria-label="Zeigen" data-pgo="${i}">${ic('map')}</button></div>`).join('') || '<div class="row"><div class="txt"><small>Noch keine Punkte.</small></div></div>'}</div>
    <div class="group-title">Flugzeuge, Schiffe, Busse und Bahnen</div><p class="muted" style="margin:0 4px 8px">Im Fenster mit ★ markieren. „Verfolgen“ hält das Objekt in der Kartenmitte, bis du die Karte verschiebst.</p>
    <div class="list">${rows || '<div class="row"><div class="txt"><small>Noch nichts markiert.</small></div></div>'}</div>`;
  $('#marksBody').querySelectorAll('[data-mgo]').forEach((b) => b.onclick = () => goToMark(list[+b.dataset.mgo]));
  $('#marksBody').querySelectorAll('[data-pgo]').forEach((b) => b.onclick = () => { const p = S().pins[+b.dataset.pgo]; if (!p) return; closePanelId('marksPage'); goToPin(p.id); });
  $('#marksBody').querySelectorAll('[data-mfol]').forEach((b) => b.onclick = () => { const m = list[+b.dataset.mfol]; closePanelId('marksPage'); startFollow(m.type, m.id, m.name); if (!markCurrent(m.type, m.id)) goToMark(m); });
  $('#marksBody').querySelectorAll('[data-mdel]').forEach((b) => b.onclick = () => {
    const m = list[+b.dataset.mdel]; const k = mkey(m.type, m.id);
    setMarks(S().marks.filter((x) => mkey(x.type, x.id) !== k)); markLive.delete(k);
    if (follow?.k === k) stopFollow();
    soloDrop(MARK_TYPES[m.type][2], m.id);
    refreshMarkVisuals(); renderMarksPage();
  });
}

// ---------------------------------------------------------------------------
// Eigene Punkte: Karte lange gedrückt halten → Koordinaten, beschriften/merken, Route hin oder von dort
const pinLayer = L.layerGroup().addTo(map);
const fmtCoord = (v, pos, neg) => { const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), sec = ((a - d) * 60 - m) * 60;
  return `${d}° ${m}′ ${sec.toFixed(1).replace('.', ',')}″ ${v >= 0 ? pos : neg}`; };
// Symbole und Farben für eigene Punkte
const PIN_ICONS = ['map-pin', 'star', 'heart', 'house', 'briefcase', 'flag', 'building-2', 'utensils', 'coffee', 'shopping-cart', 'car', 'motorbike', 'bike', 'train-front',
  'tent', 'mountain', 'camera', 'dog', 'users', 'info', 'triangle-alert', 'diamond'];
const PIN_COLORS = ['#f43f5e', '#f97316', '#facc15', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#64748b', '#111827'];
const PIN_DEF = { icon: 'map-pin', color: '#f43f5e' };
let pinDraft = { ...PIN_DEF };
// Was wird geparkt? Das Symbol des Punkts entscheidet: Mit dem Motorrad-Symbol heißt überall alles „Motorrad“. Die Wahl gilt auch fürs nächste Parken
const VEHICLE = { car: 'Auto', motorbike: 'Motorrad' };
function vehicle() { const p = S().pins.find((x) => x.id === 'parked'), icon = (p ? p.icon : S().parkIcon) === 'motorbike' ? 'motorbike' : 'car', noun = VEHICLE[icon]; return { icon, noun, name: `Mein ${noun}`, kind: `Geparktes ${noun}` }; }
function drawPins() {
  const V = vehicle(), mp = $('#menuPark'); if (mp.dataset.v !== V.icon) { mp.dataset.v = V.icon; mp.innerHTML = `<span class="mi">${ic(V.icon)}</span>${V.kind}`; }
  syncPark();
  pinLayer.clearLayers();
  for (const p of S().pins) {
    const m = new IconMarker([p.lat, p.lon], { renderer, size: SYM + 2, min: 20, key: 'pin:' + p.id, glyph: p.icon || PIN_DEF.icon, color: p.color || PIN_DEF.color });
    if (p.name) m.bindTooltip(esc(p.name) + (p.id === 'parked' && spotText(p, 'short') ? ` · ${esc(spotText(p, 'short'))}` : '') + (p.until > Date.now() ? ` · bis ${hm(p.until)}` : ''), { permanent: true, direction: 'right', offset: [12, 0], className: 'pin-label' });
    m.on('click', (ev) => { L.DomEvent.stop(ev); showPin(p); });
    m.addTo(pinLayer);
  }
}
// Parkzeit: Der Wecker des Geräts meldet sich vor Ablauf und bei Ablauf, auch wenn die App zu ist
const hm = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const dayHm = (t) => { const d = new Date(t).toDateString(), m = new Date(); m.setDate(m.getDate() + 1); return `${d === new Date().toDateString() ? '' : d === m.toDateString() ? 'morgen, ' : new Date(t).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }) + ', '}${hm(t)} Uhr`; };
let parkKey = null;
function syncPark() {
  if (!nativeHas('parkAlarm')) return;
  const p = S().pins.find((x) => x.id === 'parked'), on = p?.until > Date.now(), at = on ? spotText(p) : '', key = on ? `${p.until}|${p.lead || 10}|${at}` : '';
  if (key !== parkKey) { parkKey = key; nativeSync('parkAlarm', on ? String(p.until) : '0', p?.lead || 10, at); }
}
// Stellplatz in Tiefgarage oder Parkhaus: Ebene, Platz und Merkhilfe (GPS reicht dort nicht)
const LEVELS = ['U4', 'U3', 'U2', 'U1', 'EG', '1', '2', '3', '4', '5', '6'];
const spotText = (p, how) => { const s = p?.spot || {}; return [s.level && (LEVELS.includes(s.level) || /^-?\d{1,2}$|^U\d$/i.test(s.level) ? `Ebene ${s.level}` : s.level), s.place && `Platz ${s.place}`, how !== 'short' && s.note].filter(Boolean).join(' · '); };
/** Steht das Auto an diesem Ort? Dann Ebene und Platz als Text, sonst '' */
const carSpot = (at) => { const p = S().pins.find((x) => x.id === 'parked'); return p && Number.isFinite(at?.lat) && distM(p.lat, p.lon, at.lat, at.lon) < 80 ? spotText(p) : ''; };
let spotOpen = false;
function spotHtml(p) {
  const s = p.spot || {}, txt = spotText(p, 'short');
  if (!spotOpen) return `<label>Parkdeck und Stellplatz</label>${txt || s.note || s.garage ? `<div class="park-on spot">${ic('circle-parking', 'ic')}<span>${txt ? `<b>${esc(txt)}</b>` : ''}<small>${esc([s.garage, s.note].filter(Boolean).join(' · '))}</small></span><button class="chipbtn sm" data-spot-edit>${txt ? 'Ändern' : 'Eintragen'}</button></div>`
    : `<button class="chipbtn" data-spot-edit>${ic('plus', 'ic sm')} Ebene und Platz merken (Tiefgarage, Parkhaus)</button>`}`;
  const own = s.level && !LEVELS.includes(s.level);
  return `<label>Parkdeck und Stellplatz</label>${s.garage ? `<small class="muted">${esc(s.garage)}</small>` : ''}
    <div class="spot-lv" role="group" aria-label="Ebene">${LEVELS.map((l) => `<button data-spot-lv="${l}" class="${l === s.level ? 'on' : ''}" aria-pressed="${l === s.level}">${l}</button>`).join('')}</div>
    <div class="spot-in"><label>Andere Ebene<input type="text" id="spotLevel" maxlength="20" placeholder="z. B. Deck B" value="${esc(own ? s.level : '')}" autocomplete="off"></label><label>Stellplatz<input type="text" id="spotPlace" maxlength="20" placeholder="z. B. 143" value="${esc(s.place || '')}" autocomplete="off"></label></div>
    <div class="spot-in"><label>Merkhilfe<input type="text" id="spotNote" maxlength="80" placeholder="z. B. blaue Säule, neben dem Aufzug" value="${esc(s.note || '')}" autocomplete="off"></label></div>
    <button class="chipbtn" data-spot-done>${ic('check', 'ic sm')} Fertig</button>`;
}
function drawSpot() { const el = document.getElementById('parkSpot'), p = S().pins.find((x) => x.id === 'parked'); if (el && p) el.innerHTML = spotHtml(p); }
function setSpot(k) {
  const p = S().pins.find((x) => x.id === 'parked'); if (!p) return;
  const spot = Object.fromEntries(Object.entries({ ...p.spot, ...k }).map(([a, v]) => [a, String(v || '').trim()]).filter(([, v]) => v)), n = { ...p, spot };
  if (!Object.keys(spot).length) delete n.spot;
  settings.set({ pins: S().pins.map((x) => (x.id === 'parked' ? n : x)) }); drawPins();
}
$('#detailBody').addEventListener('click', (e) => {
  const b = e.target.closest('[data-spot-lv],[data-spot-edit],[data-spot-done],[data-park-here]'); if (!b) return;
  if (b.dataset.parkHere) {   // im Parkhaus auf der Karte: dort steht das Auto
    let g = null; try { g = JSON.parse(b.dataset.parkHere); } catch ($e) { oops($e); return; }
    parkCar(g, g.name || 'Parkhaus'); goToPin('parked'); return;
  }
  if (b.dataset.spotLv) { const p = S().pins.find((x) => x.id === 'parked'); setSpot({ level: p?.spot?.level === b.dataset.spotLv ? '' : b.dataset.spotLv }); } else spotOpen = b.hasAttribute('data-spot-edit');
  drawSpot();
});
$('#detailBody').addEventListener('input', (e) => {
  const k = { spotLevel: 'level', spotPlace: 'place', spotNote: 'note' }[e.target.id]; if (!k) return;
  setSpot({ [k]: e.target.value });
  if (k === 'level') document.querySelectorAll('[data-spot-lv].on').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
});
/** Parkhaus oder Tiefgarage an dieser Stelle (aus den geladenen Orten): Name oder '' */
function garageAt(lat, lon) {
  let best = null, name = '';
  for (const p of places) {
    if (p.layer !== 'parking' || !/^(multi-storey|underground|rooftop)$/.test(p.tags.parking || '')) continue;
    const d = distM(lat, lon, p.lat, p.lon); if (d < 70 && (best == null || d < best)) { best = d; name = p.tags.name || kindLabel(p.tags); }
  }
  return name;
}
// Parkscheibe: Zeiger auf den Strich der halben Stunde, die auf das Anhalten folgt (§ 13 Abs. 2 StVO)
const HALF_H = 1800000, discTime = (t) => Math.ceil(t / HALF_H) * HALF_H;
const discFrom = (p) => p.disc?.from || (Date.now() - p.t < 12 * 3600000 ? p.t : Date.now());   // angekommen: beim Merken, sonst jetzt
/** Bild der eingestellten Scheibe: Ankunftszeit steht oben am Pfeil */
function discSvg(t) {
  const d = new Date(t), h = d.getHours() + d.getMinutes() / 60, at = (deg, r) => [60 + r * Math.sin(deg * Math.PI / 180), 74 - r * Math.cos(deg * Math.PI / 180)].map((x) => x.toFixed(1));
  let s = '';
  for (let k = Math.ceil((h - 3) * 2); k <= (h + 3) * 2; k++) {
    const deg = (k / 2 - h) * 30, full = k % 2 === 0, [x1, y1] = at(deg, 52), [x2, y2] = at(deg, full ? 44 : 47), [tx, ty] = at(deg, 34);
    s += `<path d="M${x1} ${y1}L${x2} ${y2}"/>${full ? `<text x="${tx}" y="${ty}" transform="rotate(${deg.toFixed(1)} ${tx} ${ty})">${((k / 2 + 23) % 12) + 1}</text>` : ''}`;
  }
  return `<svg class="disc" viewBox="0 0 120 84" aria-hidden="true"><rect width="120" height="84" rx="9"/><path class="neo plate" d="M1 1h106l12 12v70H13L1 71z"/><path class="face" d="M8 74a52 52 0 0 1 104 0z"/><path class="neo ring" d="M36 74a24 24 0 0 1 48 0"/><path class="neo trim" d="M6 20V6h22M114 64v14H92"/><g>${s}</g><path class="arrow" d="M53 5h14l-7 15z"/><text class="p" x="60" y="67">P</text></svg>`;
}
let discAt = 0;        // im Fenster geänderte Ankunftszeit
let parkDisc = null;   // im Fenster gewählt: Parkscheibe (true) oder Parkschein/feste Zeit
function discHtml(p) {
  const from = discAt || discFrom(p), t = discTime(from);
  return `<div class="disc-box">${discSvg(t)}<span><b>Parkscheibe auf ${hm(t)}</b><label class="muted">angekommen <input type="time" id="discFrom" value="${hm(from)}" aria-label="Ankunftszeit"></label></span></div>
    <small class="muted">Erlaubte Parkdauer (steht auf dem Schild)</small><div class="park-set">${[[30, '30 min'], [60, '1 h'], [90, '1½ h'], [120, '2 h'], [180, '3 h'], [240, '4 h']].map(([m, x]) => `<button class="chipbtn" data-disc-for="${m}">${x}</button>`).join('')}</div>
    <small class="muted">Zählt ab der eingestellten Zeit. Aufgerundet auf die nächste halbe Stunde, wie in Deutschland vorgeschrieben. In Österreich gilt die Viertelstunde.</small>`;
}
function parkTimeHtml(p) {
  const now = Date.now(), on = p.until > now, left = Math.max(1, Math.round((p.until - now) / 60000)), lead = p.lead || 10;
  const until = on ? `<div class="park-on">${ic('alarm-clock', 'ic')}<span><b>bis ${dayHm(p.until)}</b><small>noch ${left < 60 ? `${left} min` : `${Math.floor(left / 60)} h${left % 60 ? ` ${left % 60} min` : ''}`} · Erinnerung ${p.until - lead * 60000 > now ? `um ${hm(p.until - lead * 60000)} Uhr` : 'bei Ablauf'}</small></span><button class="chipbtn sm" data-park-off>Löschen</button></div>`
    : p.until && now - p.until < 12 * 3600000 ? `<div class="park-on">${ic('alarm-clock', 'ic late')}<span><b class="late">abgelaufen um ${hm(p.until)} Uhr</b></span><button class="chipbtn sm" data-park-off>Löschen</button></div>` : '';
  const disc = parkDisc ?? !!S().parkDisc, dial = p.disc?.set && p.until && now - p.until < 12 * 3600000 ? `<div class="disc-box">${discSvg(p.disc.set)}<span><b>Parkscheibe auf ${hm(p.disc.set)}</b><small>angekommen ${hm(p.disc.from)} Uhr</small></span></div>` : '';
  return `<label>Parkzeit</label>${dial}${until}${on ? `<small class="muted">Vorher erinnern</small><div class="seg">${[5, 10, 15, 30].map((m) => `<button data-park-lead="${m}" class="${m === lead ? 'on' : ''}" aria-pressed="${m === lead}">${m} min</button>`).join('')}</div>`
    : `<div class="seg"><button data-park-mode="0" class="${disc ? '' : 'on'}" aria-pressed="${!disc}">Parkschein</button><button data-park-mode="1" class="${disc ? 'on' : ''}" aria-pressed="${disc}">Parkscheibe</button></div>${disc ? discHtml(p) : `<div class="park-set">${[[30, '30 min'], [60, '1 h'], [120, '2 h'], [180, '3 h']].map(([m, t]) => `<button class="chipbtn" data-park-for="${m}">${t}</button>`).join('')}<label class="muted">oder bis <input type="time" id="parkUntil" aria-label="Parkzeit bis"></label></div><small class="muted">Ab jetzt gerechnet. Du bekommst vorher und bei Ablauf eine Benachrichtigung.</small>`}`}`;
}
function drawParkTime() {
  const el = document.getElementById('parkTime'), p = S().pins.find((x) => x.id === 'parked');
  if (el && p) { el.innerHTML = parkTimeHtml(p); clearTimeout(drawParkTime.t); if (p.until > Date.now()) drawParkTime.t = setTimeout(drawParkTime, 20000); }
}
async function setParkTime(k) {
  const p = S().pins.find((x) => x.id === 'parked'); if (!p) return;
  const n = { ...p, ...k }; if (!n.until) delete n.until; if (!n.until || !n.disc) delete n.disc;
  settings.set({ pins: S().pins.map((x) => (x.id === 'parked' ? n : x)) }); drawPins(); drawParkTime();
  if (!n.until) { toast('Parkzeit gelöscht'); return; }
  const r = await nativeCall('notifyPermission').catch(($e) => (oops($e), 'denied'));
  if (r !== 'granted') { toast('Benachrichtigungen sind für All-Maps ausgeschaltet – ohne sie kann die App nicht erinnern'); return; }
  const at = n.until - (n.lead || 10) * 60000; toast(at > Date.now() ? `Erinnerung um ${hm(at)} Uhr` : `Erinnerung bei Ablauf um ${hm(n.until)} Uhr`);
}
$('#detailBody').addEventListener('click', (e) => {
  const b = e.target.closest('[data-park-for],[data-park-off],[data-park-lead],[data-park-mode],[data-disc-for]'); if (!b) return;
  if (b.dataset.parkMode) { parkDisc = b.dataset.parkMode === '1'; settings.set({ parkDisc }); drawParkTime(); return; }
  if (b.dataset.discFor) {
    const p = S().pins.find((x) => x.id === 'parked'); if (!p) return;
    const from = discAt || discFrom(p), set = discTime(from), until = set + b.dataset.discFor * 60000;
    if (until <= Date.now()) { toast(`Diese Parkdauer war um ${hm(until)} Uhr vorbei`); return; }
    setParkTime({ until, disc: { from, set } }); discAt = 0; return;
  }
  if (b.dataset.parkFor) setParkTime({ disc: null, until: Math.round(Date.now() / 60000) * 60000 + b.dataset.parkFor * 60000 });
  else if (b.dataset.parkLead) setParkTime({ lead: +b.dataset.parkLead });
  else setParkTime({ until: 0 });
});
$('#detailBody').addEventListener('change', (e) => {
  if (e.target.id === 'discFrom' && /^\d\d:\d\d$/.test(e.target.value)) {
    const [h, m] = e.target.value.split(':'), d = new Date(); d.setHours(+h, +m, 0, 0);
    if (d - Date.now() > 6 * 3600000) d.setDate(d.getDate() - 1);   // kurz nach Mitternacht: gemeint ist gestern Abend
    discAt = +d; drawParkTime(); return;
  }
  if (e.target.id !== 'parkUntil' || !/^\d\d:\d\d$/.test(e.target.value)) return;
  const [h, m] = e.target.value.split(':'), d = new Date(); d.setHours(+h, +m, 0, 0);
  if (d <= Date.now()) d.setDate(d.getDate() + 1);   // schon vorbei: gemeint ist morgen
  setParkTime({ until: +d, disc: null });
});
/** Geparktes Auto merken: ein eigener Punkt mit fester Kennung (es gibt nur eins) – Suche, Liste, Route und Sicherung gelten dadurch auch dafür */
function parkCar({ lat, lon }, garage) {
  discAt = 0; keepLast({ lat, lon });
  const old = S().pins.find((p) => p.id === 'parked'), g = String(garage || garageAt(lat, lon)).slice(0, 80); spotOpen = !!g;   // im Parkhaus gleich nach Ebene und Platz fragen
  settings.set({ pins: [{ id: 'parked', name: old?.name || vehicle().name, icon: old?.icon || S().parkIcon || 'car', color: old?.color || '#3b82f6', lat, lon, t: Date.now(), ...(g ? { spot: { garage: g } } : {}) }, ...S().pins.filter((p) => p.id !== 'parked')] });
  drawPins(); toast(`${vehicle().noun} gemerkt – zu finden im Menü und in der Suche`);
}
function unparkCar() { keepLast(); settings.set({ pins: S().pins.filter((p) => p.id !== 'parked') }); drawPins(); }
// Den letzten Parkplatz behalten (nur einen): falls man versehentlich neu speichert oder noch einmal dorthin will
function keepLast(to) {
  const p = S().pins.find((x) => x.id === 'parked'); if (!p || (to && distM(p.lat, p.lon, to.lat, to.lon) < 60)) return;
  settings.set({ parkLast: [{ lat: p.lat, lon: p.lon, t: p.t || 0, ...(p.spot ? { spot: p.spot } : {}) }] });
}
function parkedSince(t) {
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000), ago = m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} min` : m < 2880 ? `vor ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `vor ${Math.floor(m / 1440)} Tagen`;
  return `${new Date(t).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} Uhr (${ago})`;
}
const agoText = (ms) => { const s = Math.max(0, Math.round(ms / 1000)), m = Math.round(s / 60); return s < 90 ? `vor ${s} s` : m < 90 ? `vor ${m} min` : `vor ${Math.round(m / 60)} h`; };
const agoShort = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} min` : m < 1440 ? `vor ${Math.floor(m / 60)} h` : m < 2880 ? 'gestern' : `vor ${Math.floor(m / 1440)} Tagen`; };
const awayTxt = (p) => { if (!mePos) return ''; const d = distM(mePos.lat, mePos.lon, p.lat, p.lon); return d < 950 ? `${Math.max(10, Math.round(d / 10) * 10)} m entfernt` : `${(d / 1000).toFixed(1).replace('.', ',')} km entfernt`; };
/** Auto am eigenen Standort speichern (wartet kurz auf eine genaue Ortung) */
let parkSeq = 0;
async function parkAtMe() {
  const seq = ++parkSeq, spot = () => { const p = S().pins.find((x) => x.id === 'parked'); return p ? `${p.lat},${p.lon},${p.t}` : ''; }, was = spot();
  const good = () => mePos && !(mePos.acc > 100) && !mePos.old;   // nicht am letzten bekannten Standort von vorhin
  if (!good()) {
    if (watchId == null) startLocate(false);
    toast('Suche deinen Standort …');
    for (const end = Date.now() + 12000; Date.now() < end && !good();) await new Promise((r) => { setTimeout(r, 100); });
    if (seq !== parkSeq || spot() !== was) return;   // noch einmal gedrückt oder inzwischen anders gesetzt
  }
  if (!liveFix()) { toast(`Standort unbekannt – setze das ${vehicle().noun} auf der Karte`); drive.place(); return; }
  parkCar(mePos); goToPin('parked');
}
// Menüpunkt „Geparktes Auto“: fragen, was gemeint ist
function closeParkPop() { const p = document.getElementById('parkPop'); if (p) p.remove(); return !!p; }
function askParked() {
  closeParkPop();
  const car = S().pins.find((p) => p.id === 'parked'), last = S().parkLast[0], line = (p) => [spotText(p), p.t && agoShort(p.t), awayTxt(p)].filter(Boolean).join(' · '), V = vehicle();
  const b = (k, g, t, d, main) => `<button class="btn pk-opt${main ? ' primary' : ''}" data-pk="${k}">${ic(g, 'ic')}<span><b>${t}</b>${d ? `<small>${esc(d)}</small>` : ''}</span></button>`;
  const pop = document.createElement('div'); pop.id = 'parkPop'; pop.className = 'pop-wrap';
  pop.innerHTML = `<div class="pop" role="dialog" aria-modal="true" aria-labelledby="parkPopT"><h3 id="parkPopT">${car ? V.kind : `${V.noun} parken`}</h3><div class="pk-list">
    ${car ? b('go', 'map-pin', `Zum geparkten ${V.noun}`, line(car), true) + b('walk', 'footprints', 'Zu Fuß hinführen', '') : ''}
    ${b('here', V.icon, car ? 'Hier neu speichern' : `${V.noun} hier speichern`, car ? 'Dein Standort ersetzt den alten Parkplatz' : 'An deinem Standort', !car)}
    ${routing.running() ? '' : b('place', 'move', 'Auf der Karte setzen', '')}
    ${last ? b('last', 'undo-2', car ? 'Vorheriger Parkplatz' : 'Zum letzten Parkplatz', line(last)) : ''}
    </div><button class="btn pk-no" data-pk="">Abbrechen</button></div>`;
  pop.onclick = (e) => {
    const x = e.target.closest('[data-pk]'); if (!x) { if (e.target === pop) closeParkPop(); return; }
    closeParkPop();
    const k = x.dataset.pk;
    if (k === 'go') goToPin('parked');
    else if (k === 'walk') routing.open({ to: { name: car.name || V.name, lat: car.lat, lon: car.lon }, mode: 'foot' });
    else if (k === 'here') parkAtMe();
    else if (k === 'place') drive.place();
    else if (k === 'last') { map.flyTo([last.lat, last.lon], Math.max(map.getZoom(), 16), { duration: 0.8 }); openLater(() => showPin({ lat: last.lat, lon: last.lon, name: 'Letzter Parkplatz' })); }
  };
  document.body.appendChild(pop); pop.querySelector('.primary').focus({ preventScroll: true });
}
$('#menuSos').onclick = () => { closePanelId('drawer'); sos.open(); };
$('#menuTrack').onclick = () => { closePanelId('drawer'); trackLog.open(); };
$('#menuMe').onclick = () => { closePanelId('drawer'); share.open(); };
$('#menuPark').onclick = () => { closePanelId('drawer'); askParked(); };
function goToPin(id) {
  const p = S().pins.find((x) => x.id === id); if (!p) return;
  map.flyTo([p.lat, p.lon], Math.max(map.getZoom(), 16), { duration: 0.8 });
  openLater(() => showPin(p));
}
// Eigener Verlauf (Menü → Mein Verlauf)
const trackLog = createTrack({ map, renderer, size: () => SYM, S, set: (o) => settings.set(o), toast: (m) => toast(m), showDetail: (...a) => showDetail(...a), detail: () => openDetail, closeDetail: () => closePanelId('detailSheet'), openPage: () => openPanel('trackPage'), closePage: () => closePanelId('trackPage'),
  pageOpen: () => stack.includes('trackPage'), routeBtns, shareBtn, mapBtns, pin: (p) => showPin(p), address: reverseAddress, row, sw, fit: (b) => map.flyToBounds(b, { duration: 0.7, maxZoom: 17, paddingTopLeft: [50, Math.min(170, innerHeight * 0.3)], paddingBottomRight: [90, 45] }) });
let pinSeq = 0, lastHold = 0, holdDown = false, holdUpAt = 0;
function showPin(p) {
  const saved = p.id ? S().pins.find((x) => x.id === p.id) : null;
  const lat = +p.lat, lon = +p.lon, dec = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  const nm = saved?.name || p.name || '';
  const dest = esc(JSON.stringify({ name: (nm || `Punkt ${lat.toFixed(5)}, ${lon.toFixed(5)}`).slice(0, 80), lat, lon }));
  pinDraft = { icon: saved?.icon || PIN_DEF.icon, color: saved?.color || PIN_DEF.color };
  const look = pinDraft;
  const parked = saved?.id === 'parked', base = isBase(saved?.id), away = (parked || base) && mePos ? distM(mePos.lat, mePos.lon, lat, lon) : null;
  const h = `<div class="kind">${ic(parked ? vehicle().icon : 'map-pin', 'ic sm')} ${parked ? vehicle().kind : base ? 'Mit einem Tipp erreichbar' : saved ? 'Eigener Punkt' : 'Punkt auf der Karte'}</div>
    <table class="kv">${parked && saved.t ? row('Geparkt', esc(parkedSince(saved.t))) : ''}${away != null ? row('Entfernung', `${away < 950 ? `${Math.round(away / 10) * 10} m` : `${(away / 1000).toFixed(1).replace('.', ',')} km`} Luftlinie`) : ''}${row('Koordinaten', `<b class="sel">${esc(dec)}</b>`)}${row('Grad/Min./Sek.', esc(fmtCoord(lat, 'N', 'S') + ', ' + fmtCoord(lon, 'O', 'W')))}
      <tr><td>Adresse</td><td id="pinAddr" class="muted">wird gesucht …</td></tr></table>
    ${parked ? `<div class="btn-row">${routeBtns(saved.name || vehicle().name, lat, lon)}</div><div class="field" id="parkSpot"></div>${nativeHas('parkAlarm') ? '<div class="field" id="parkTime"></div>' : ''}` : base ? `<div class="btn-row">${routeBtns(nm, lat, lon)}<button class="btn" data-base-set="${saved.id}">${ic('move', 'ic sm')} Ort ändern</button></div>` : ''}
    <div class="btn-row"><button class="btn" data-pin-copy="${esc(dec)}">${ic('copy', 'ic sm')} Koordinaten kopieren</button>${shareBtn(nm, lat, lon, parked ? { sub: spotText(saved) } : {})}${saved ? '' : `<button class="btn" data-pin-park>${ic(vehicle().icon, 'ic sm')} ${vehicle().noun} hier geparkt</button>`}${parked || base ? '' : bases.asBtns(lat, lon)}</div>
    <div class="field"><label>Beschriftung</label><input type="text" id="pinName" maxlength="80" placeholder="z. B. Treffpunkt" value="${esc(nm)}"></div>
    <div class="field"><label>Symbol</label><div class="pin-icons" id="pinIcons">${PIN_ICONS.map((g) => `<button class="pin-ic${g === look.icon ? ' on' : ''}" data-pin-icon="${g}" aria-label="${g}" style="--pc:${look.color}">${ic(g)}</button>`).join('')}</div></div>
    <div class="field"><label>Farbe</label><div class="pin-colors" id="pinColors">${PIN_COLORS.map((c) => `<button class="pin-col${c === look.color ? ' on' : ''}" data-pin-color="${c}" style="background:${c}" aria-label="Farbe ${c}"></button>`).join('')}
      <label class="pin-col custom${PIN_COLORS.includes(look.color) ? '' : ' on'}" aria-label="Eigene Farbe" style="background:${look.color}"><input type="color" id="pinColor" value="${look.color}"></label></div></div>
    <div class="btn-row"><button class="btn primary" data-pin-save>${ic('star', 'ic sm')} ${saved ? 'Speichern' : 'Punkt merken'}</button>${saved ? `<button class="btn danger" data-pin-del>${ic('trash-2', 'ic sm')} Löschen</button>` : ''}</div>
    <div class="btn-row">${parked || base ? '' : routeBtns(nm || `Punkt ${lat.toFixed(5)}, ${lon.toFixed(5)}`, lat, lon)}<button class="btn" data-route-from="${dest}">Von hier losfahren</button>
      ${mapBtns(nm, lat, lon)}</div>
    <div class="src">Gemerkte Punkte findest du unter Menü → Favoriten. Adresse: Transitous/OpenStreetMap.</div>`;
  const id = saved ? saved.id : 'tmp' + (++pinSeq);
  showDetail(nm || 'Punkt', h, { type: 'pin', id, lat, lon });
  if (parked) { if (spotText(saved)) spotOpen = false; drawSpot(); drawParkTime(); }
  if (!saved) new IconMarker([lat, lon], { renderer, size: 36, min: 28, glyph: look.icon, color: look.color, interactive: false }).addTo(highlight);
  reverseAddress(lat, lon).then((a) => { const el = document.getElementById('pinAddr'); if (el && openDetail?.id === id) { el.textContent = a || '–'; el.classList.toggle('muted', !a); } })
    .catch(($e) => { oops($e); const el = document.getElementById('pinAddr'); if (el && openDetail?.id === id) el.textContent = '–'; });
}
function onHold(e) {
  const now = Date.now(); if (now - lastHold < 800) return; lastHold = now;   // Android meldet langes Drücken ggf. doppelt
  if (e.touch) holdDown = true;
  if (e.originalEvent) { e.originalEvent.preventDefault?.(); }
  hideSearch();
  showPin({ lat: e.latlng.lat, lon: e.latlng.lng });
}
map.on('contextmenu', onHold);
// eigene Erkennung für langes Drücken (falls die WebView kein „contextmenu“ meldet)
{
  let t = 0, sx = 0, sy = 0;
  const cont = map.getContainer();
  const cancel = () => { clearTimeout(t); t = 0; };
  cont.addEventListener('touchstart', (e) => {
    cancel(); if (e.touches.length !== 1 || e.target.closest('.leaflet-marker-icon, .leaflet-control')) return;
    const p = e.touches[0]; sx = p.clientX; sy = p.clientY;
    t = setTimeout(() => { t = 0; onHold({ touch: true, latlng: map.mouseEventToLatLng({ clientX: sx, clientY: sy }) }); }, 650);
  }, { passive: true });
  cont.addEventListener('touchmove', (e) => { const p = e.touches[0]; if (t && (!p || Math.hypot(p.clientX - sx, p.clientY - sy) > 10 || e.touches.length > 1)) cancel(); }, { passive: true });
  cont.addEventListener('touchend', () => { cancel(); if (holdDown) { holdDown = false; holdUpAt = Date.now(); } }, { passive: true });
  cont.addEventListener('touchcancel', () => { cancel(); holdDown = false; }, { passive: true });
}
$('#detailBody').addEventListener('click', async (e) => {
  if (openDetail?.type !== 'pin') return;
  const pk = e.target.closest('[data-pin-icon],[data-pin-color]');
  if (pk) { pinLook(pk.dataset.pinIcon ? { icon: pk.dataset.pinIcon } : { color: pk.dataset.pinColor }); return; }
  const b = e.target.closest('[data-pin-copy],[data-pin-save],[data-pin-del],[data-pin-park]'); if (!b) return;
  const { lat, lon } = openDetail;
  if (b.hasAttribute('data-pin-park')) { parkCar({ lat, lon }); highlight.clearLayers(); showPin(S().pins.find((x) => x.id === 'parked')); return; }
  if (b.dataset.pinCopy) {
    try { await navigator.clipboard.writeText(b.dataset.pinCopy); toast('Koordinaten kopiert'); }
    catch ($e) { oops($e); const r = document.createRange(); const el = $('#detailBody .sel'); if (el) { r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); } toast('Markiert – jetzt kopieren'); }
  } else if (b.hasAttribute('data-pin-save')) {
    const name = ($('#pinName')?.value || '').trim().slice(0, 80);
    const pins = S().pins;
    const ex = pins.find((x) => x.id === openDetail.id);
    if (!ex && pins.filter((x) => x.id !== 'parked' && !isBase(x.id)).length >= 200) { toast('Höchstens 200 Punkte'); return; }
    const p = ex ? { ...ex, name, ...pinDraft } : { id: Date.now().toString(36), name, lat, lon, ...pinDraft };
    settings.set({ pins: ex ? pins.map((x) => (x.id === ex.id ? p : x)) : [...pins, p] });
    drawPins(); highlight.clearLayers(); showPin(p); toast(ex ? 'Gespeichert' : 'Punkt gemerkt');
  } else if (b.hasAttribute('data-pin-del')) {
    if (openDetail.id === 'parked') keepLast();
    settings.set({ pins: S().pins.filter((x) => x.id !== openDetail.id) }); drawPins(); closePanelId('detailSheet'); toast('Punkt gelöscht');
  }
});
// Symbol/Farbe wählen: Auswahl und Vorschau sofort; gemerkte Punkte gleich speichern
function pinLook(ch) {
  if (openDetail?.type !== 'pin') return;
  if (ch.color && !/^#[0-9a-f]{6}$/i.test(ch.color)) return;
  if (ch.icon && !PIN_ICONS.includes(ch.icon)) return;
  Object.assign(pinDraft, ch, ch.color ? { color: ch.color.toLowerCase() } : {});
  const ex = S().pins.find((x) => x.id === openDetail.id);
  if (ex) {
    const was = vehicle(); settings.set({ pins: S().pins.map((x) => (x.id === ex.id ? { ...x, ...pinDraft } : x)), ...(ex.id === 'parked' && ch.icon ? { parkIcon: ch.icon } : {}) });
    // Auto ↔ Motorrad: Überschrift und der vorgegebene Name ziehen mit, ein eigener Name bleibt
    const v = vehicle(); if (ex.id === 'parked' && v.noun !== was.noun) {
      const own = ex.name && ex.name !== was.name; if (!own) settings.set({ pins: S().pins.map((x) => (x.id === ex.id ? { ...x, name: v.name } : x)) });
      const k = document.querySelector('#detailBody .kind'), n = $('#pinName'); if (k) k.innerHTML = `${ic(v.icon, 'ic sm')} ${v.kind}`; if (!own && n && (!n.value || n.value === was.name)) { n.value = v.name; $('#detailTitle').textContent = v.name; }
    }
    drawPins();
  }
  else { highlight.clearLayers(); new IconMarker([openDetail.lat, openDetail.lon], { renderer, size: 36, min: 28, glyph: pinDraft.icon, color: pinDraft.color, interactive: false }).addTo(highlight); }
  document.querySelectorAll('#pinIcons [data-pin-icon]').forEach((x) => { x.classList.toggle('on', x.dataset.pinIcon === pinDraft.icon); x.style.setProperty('--pc', pinDraft.color); });
  document.querySelectorAll('#pinColors [data-pin-color]').forEach((x) => x.classList.toggle('on', x.dataset.pinColor === pinDraft.color));
  const cu = document.querySelector('#pinColors .custom'); if (cu) { cu.classList.toggle('on', !PIN_COLORS.includes(pinDraft.color)); cu.style.background = pinDraft.color; }
}
$('#detailBody').addEventListener('input', (e) => { if (e.target.id === 'pinColor') pinLook({ color: e.target.value }); });
drawPins();
favs.draw();

// ---------------------------------------------------------------------------
// Sicherung (Export, Sync-Ordner, Wiederherstellen)
let backupMsg = '';
async function makeBackupText() {
  const o = buildBackup({ withKeys: S().backupWithKeys, version: installedVersion() || '' });
  return JSON.stringify(S().backupEncrypt ? await encryptBackup(o, S().backupPw) : o);
}
async function backupToFolder(auto = false) {
  if (!nativeHas('backupWrite') || !nativeSync('backupFolderName')) { if (!auto) backupMsg = 'Bitte zuerst einen Ordner wählen.'; return; }
  try {
    const r = await nativeCall('backupWrite', backupFileName(), await makeBackupText());
    if (r === 'ok') settings.set({ backupLast: new Date().toISOString() });
    backupMsg = r === 'ok' ? `Gesichert: ${backupFileName()}` : r;
  } catch (e) { oops(e); backupMsg = 'Sicherung fehlgeschlagen: ' + e.message; }
  if (auto && backupMsg && !backupMsg.startsWith('Gesichert')) toast(backupMsg);
  if ($('#backupPage').classList.contains('open')) renderBackupPage();
}
function renderBackupPage() {
  const s = S(), folder = nativeSync('backupFolderName') || '';
  const last = s.backupLast ? new Date(s.backupLast) : null;
  $('#backupBody').innerHTML = `<p class="muted">Gesichert werden Einstellungen, Profile, Ebenen, Beobachtungskreise samt Protokoll und eigene Quellen (mit Dateiinhalt).</p>
    <div class="group-title">Sync-Ordner</div>
    <div class="list"><div class="row"><div class="ico">${ic('download')}</div><div class="txt"><b>${folder ? esc(folder) : 'Kein Ordner gewählt'}</b>
      <small>In diesen Ordner schreibt die App nur ihre Sicherungen (die neuesten 10). Wähle z. B. einen Ordner, den Syncthing oder deine Cloud-App synchronisiert.${last ? ` Letzte Sicherung: ${esc(last.toLocaleString('de-DE'))}` : ''}</small></div></div></div>
    <div class="btn-row"><button class="btn" id="bkPick">${folder ? 'Anderen Ordner wählen' : 'Ordner wählen'}</button>${folder ? '<button class="btn" id="bkUnpick">Ordner entfernen</button><button class="btn primary" id="bkNow">Jetzt sichern</button>' : ''}</div>
    <label class="srcrow"><input type="checkbox" id="bkAuto"${s.backupAuto ? ' checked' : ''}><span><b>Automatisch täglich sichern</b><small>Beim Öffnen der App, höchstens einmal pro Tag</small></span></label>
    <div class="group-title">Optionen</div>
    <label class="srcrow"><input type="checkbox" id="bkEnc"${s.backupEncrypt ? ' checked' : ''}><span><b>Verschlüsseln</b><small>AES-256 mit deinem Passwort. Ohne Passwort lässt sich die Sicherung nicht wiederherstellen.</small></span></label>
    ${s.backupEncrypt ? `<div class="field"><label>Passwort (mind. 8 Zeichen)</label><input type="password" id="bkPw" value="${esc(s.backupPw)}" autocomplete="new-password" maxlength="200"><small>Bleibt nur auf diesem Gerät (für automatische Sicherungen).</small></div>` : ''}
    <label class="srcrow"><input type="checkbox" id="bkKeys"${s.backupWithKeys ? ' checked' : ''}><span><b>API-Schlüssel mitsichern</b><small>Sonst bleiben sie nur auf diesem Gerät</small></span></label>
    <div class="group-title">Export & Wiederherstellen</div>
    <div class="btn-row"><button class="btn" id="bkExport">Als Datei exportieren</button><button class="btn" id="bkImport">Sicherung wiederherstellen</button></div>
    <input type="file" id="bkFile" accept=".json,application/json" hidden>
    <div id="bkImpPw" class="field hidden"><label>Passwort der Sicherung</label><input type="password" id="bkImpPwIn" autocomplete="off"><div class="btn-row"><button class="btn primary" id="bkImpGo">Entschlüsseln & wiederherstellen</button></div></div>
    <p id="bkMsg" class="muted">${esc(backupMsg)}</p>`;
  const msg = (t) => { backupMsg = t; const el = document.getElementById('bkMsg'); if (el) el.textContent = t; };
  const pick = document.getElementById('bkPick');
  if (pick) pick.onclick = async () => {
    if (!nativeHas('backupPickFolder')) { msg('Nur in der Android-App.'); return; }
    const name = await nativeCall('backupPickFolder');
    msg(name ? `Ordner gewählt: ${name}` : 'Kein Ordner gewählt'); renderBackupPage();
  };
  const un = document.getElementById('bkUnpick'); if (un) un.onclick = () => { nativeSync('backupClearFolder'); msg('Ordner entfernt'); renderBackupPage(); };
  const now = document.getElementById('bkNow'); if (now) now.onclick = () => { msg('Sichere …'); backupToFolder(false); };
  $('#bkAuto').onchange = (e) => settings.set({ backupAuto: e.target.checked });
  $('#bkEnc').onchange = (e) => { settings.set({ backupEncrypt: e.target.checked }); renderBackupPage(); };
  const pw = document.getElementById('bkPw'); if (pw) pw.onchange = () => settings.set({ backupPw: pw.value });
  $('#bkKeys').onchange = (e) => settings.set({ backupWithKeys: e.target.checked });
  $('#bkExport').onclick = async () => {
    try {
      const text = await makeBackupText();
      if (nativeHas('backupSaveAs')) { const r = await nativeCall('backupSaveAs', backupFileName(), text); msg(r === 'ok' ? 'Exportiert.' : r); }
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = backupFileName(); a.click(); msg('Exportiert.'); }
    } catch (e) { oops(e); msg('Export fehlgeschlagen: ' + e.message); }
  };
  let fileText = '';
  const restore = async (pwIn) => {
    try {
      const o = await readBackup(fileText, pwIn);
      msg(`Sicherung vom ${new Date(o.created).toLocaleString('de-DE')} wird übernommen …`);
      setTimeout(() => applyBackup(o), 400);
    } catch (e) { oops(e);
      msg(e.message);
      if (e.needsPw) $('#bkImpPw').classList.remove('hidden');
    }
  };
  $('#bkImport').onclick = () => $('#bkFile').click();
  $('#bkFile').onchange = async (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    if (f.size > 60e6) { msg('Datei zu groß'); return; }
    fileText = await f.text();
    restore('');
  };
  $('#bkImpGo').onclick = () => restore($('#bkImpPwIn').value);
}

// ---------------------------------------------------------------------------
// Updates (GitHub-Releases)
let updateInfo = null, updateMsg = '', updateBusy = false;
// Während einer Zielführung (Auto, Bus & Bahn, Fahrrad, zu Fuß) kein Wort über Updates: weder Banner noch Fenster noch Benachrichtigung,
// und die automatische Suche ruht. Direkt nach dem Ende wird beides nachgeholt.
const navQuiet = () => routing.running() || document.body.classList.contains('nav-on');
let quietWas = null, quietT = 0;
function updateQuiet() {
  const on = navQuiet(); if (on === quietWas) return;
  const first = quietWas == null; quietWas = on; clearTimeout(quietT); if (nativeHas('updateQuiet')) nativeSync('updateQuiet', on);
  showUpdateBanner();
  if (first && !on) return;   // App-Start: darum kümmert sich der Aufruf weiter unten
  if (on) { const p = document.getElementById('updPop'); if (p && !p.querySelector('#updPopGo')?.disabled) p.remove(); return; }
  quietT = setTimeout(() => {
    if (navQuiet() || !isNative) return;
    maybeTour(); if (tourBusy) return;
    if (updateDue() || (!updateInfo && updateKnown())) checkUpdate(false); else maybeUpdatePopup();
  }, 1500);
}
const updateKnown = () => !!(S().updateCheck.latest && installedVersion() && newer(S().updateCheck.latest, installedVersion()));
function showUpdateBanner() {
  const cur = installedVersion(), latest = S().updateCheck.latest;
  const b = $('#updateBanner');
  const on = !!(cur && latest && newer(latest, cur)) && !navQuiet();
  b.classList.toggle('hidden', !on);
  if (on) b.textContent = `⬆ Update auf ${latest}${S().updateCheck.beta ? ' Beta' : ''} verfügbar`;
}
function openUpdates() { closePanelId('aboutPage'); openPanel('settingsPage'); setTimeout(() => document.getElementById('updateBox')?.scrollIntoView({ block: 'start' }), 50); }
$('#updateBanner').onclick = openUpdates;
async function checkUpdate(manual = false) {
  if (!isNative || updateBusy || (!manual && navQuiet())) return;
  updateBusy = true; updateMsg = manual ? 'Suche nach Updates …' : updateMsg; renderUpdateBox();
  const beta = !!S().updateBeta, turned = () => beta !== !!S().updateBeta;   // Beta-Schalter während der Suche umgelegt: noch einmal suchen
  try {
    const got = await fetchLatest('', beta);
    if (turned()) return;
    updateInfo = got;
    settings.set({ updateCheck: { at: Date.now(), latest: updateInfo.version, beta: !!updateInfo.beta, cur: installedVersion() || '', curBeta: updateInfo.curBeta ?? (S().updateCheck.cur === installedVersion() && S().updateCheck.curBeta) } });
    const cur = installedVersion();
    updateMsg = cur && newer(updateInfo.version, cur) ? `Version ${updateInfo.version}${updateInfo.beta ? ' Beta' : ''} ist verfügbar.` : 'Du hast die neueste Version.';
    showVersionLabel();
  } catch (e) { oops(e);
    // Fehlgeschlagen, z. B. kein Netz: in einer halben Stunde noch einmal, nicht erst nach dem ganzen Abstand
    settings.set({ updateCheck: { ...S().updateCheck, at: Date.now() - Math.max(0, S().updateEveryH * 3600000 - 1800000) } });
    updateMsg = 'Update-Prüfung: ' + e.message;
  } finally { updateBusy = false; if (turned()) checkUpdate(manual); }
  showUpdateBanner(); renderUpdateBox();
  maybeUpdatePopup();
}
/** Neuerungen anzeigen: **so** Markiertes fett statt mit Sternchen */
/** Sehr lange Texte (viele Versionen übersprungen) am Zeilenende kürzen, nicht mitten im fetten Wort */
const notesCut = (t, max = 12000) => (t.length > max ? t.slice(0, Math.max(t.lastIndexOf('\n', max), 1)).trimEnd() + '\n\n… Ältere Änderungen stehen auf GitHub.' : t);
const notesHtml = (t) => esc(t).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
function renderUpdateBox() {
  const box = document.getElementById('updateBox');
  if (!box) return;
  const cur = installedVersion();
  const avail = updateInfo && cur && newer(updateInfo.version, cur);
  box.innerHTML = `<div class="list"><div class="row"><div class="ico">${ic('download')}</div><div class="txt"><b>Updates</b>
    <small id="updateMsg">${esc(updateMsg || (isNative ? 'Wird beim Start automatisch geprüft (alle 6 Stunden).' : 'Nur in der Android-App.'))}</small></div></div></div>
    <div class="btn-row">
      ${avail && canInstall() && updateInfo.assetUrl ? `<button class="btn primary" id="btnUpdateInstall">Jetzt auf ${esc(updateInfo.version)}${updateInfo.beta ? ' Beta' : ''} aktualisieren</button>` : ''}
      ${isNative ? '<button class="btn" id="btnUpdateCheck">Nach Updates suchen</button>' : ''}
      <button class="btn" data-ext="https://github.com/${'1Ash1Ash/All-Maps'}/releases">Releases auf GitHub</button>
    </div>
    <div class="row"><div class="txt"><b>Beta-Updates</b><small>Neue Versionen erscheinen zuerst als „Beta“ (neueste Funktionen, noch in Erprobung). Erst nach gründlicher Fehlerbehebung und Leistungsverbesserung werden sie zu normalen Versionen. Aus: nur normale Versionen.</small></div>${sw('id="updBeta"', S().updateBeta)}</div>
    <div class="field"><label>Automatisch nach Updates suchen</label>
      <div class="seg wrap">${[[0, 'Nie'], [1, '1 Std.'], [3, '3 Std.'], [6, '6 Std.'], [12, '12 Std.'], [24, 'Täglich'], [48, '2 Tage']].map(([v, l]) => `<button data-uh="${v}" class="${S().updateEveryH === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      <small>Auch wenn die App geschlossen ist: Du bekommst eine Benachrichtigung, in der App ein Fenster.</small></div>
    ${avail && updateInfo.notes ? `<details class="stops" open><summary class="section">Was ist neu in ${esc(updateInfo.version)}?</summary><div class="pre muted">${notesHtml(updateInfo.notes)}</div></details>` : ''}
    <small class="muted">Das Repository ist öffentlich: Updates brauchen kein GitHub-Konto und keinen Token.</small>`;
  const chk = document.getElementById('btnUpdateCheck'); if (chk) chk.onclick = () => checkUpdate(true);
  const ins = document.getElementById('btnUpdateInstall');
  if (ins) ins.onclick = () => {
    ins.disabled = true;
    startInstall((state, msg) => {
      const el = document.getElementById('updateMsg'); if (el) el.textContent = msg;
      updateMsg = msg;
      if (state !== 'progress') { const b = document.getElementById('btnUpdateInstall'); if (b) b.disabled = false; }
    });
  };
  const ub = document.getElementById('updBeta');
  if (ub) ub.onchange = () => { settings.set({ updateBeta: ub.checked }); scheduleBgUpdate(); checkUpdate(true); };
  box.querySelectorAll('[data-uh]').forEach((b) => b.onclick = () => {
    settings.set({ updateEveryH: Number(b.dataset.uh) }); scheduleBgUpdate(); renderUpdateBox();
  });
}

// Update installieren. Vorher (falls ein Sicherungsordner gewählt ist) eine Sicherung schreiben – zur Sicherheit;
// die Daten der App bleiben bei einem Update ohnehin erhalten (gleiche App, gleicher Schlüssel).
async function startInstall(onState) {
  if (!updateInfo?.assetUrl) { onState('error', 'Keine Download-Adresse – bitte erneut nach Updates suchen.'); return; }
  if (nativeHas('backupWrite') && nativeSync('backupFolderName')) { onState('progress', 'Sichere Daten …'); await backupToFolder(true); }
  installUpdate(updateInfo.assetUrl, updateInfo.version, onState);
}

// Automatische Suche: im Hintergrund (Android, auch bei geschlossener App) und während die App offen ist
function scheduleBgUpdate() { if (isNative) { if (nativeHas('updateBeta')) nativeSync('updateBeta', !!S().updateBeta); nativeSync('updateSchedule', S().updateEveryH, ''); } }
function updateDue() { const h = S().updateEveryH; return h > 0 && Date.now() - S().updateCheck.at > h * 3600000; }

// Pop-up, wenn eine neue Version da ist („Später“ fragt erst nach dem nächsten Suchabstand wieder)
let updPopT = 0; const typing = () => !!document.activeElement?.matches?.('textarea, input[type=text], input[type=search], input:not([type])');
function maybeUpdatePopup() {
  const cur = installedVersion(); clearTimeout(updPopT);
  if (navQuiet() || tourOpen || openIn.recent() || !updateInfo || !cur || !newer(updateInfo.version, cur) || document.getElementById('updPop')) return;
  const later = S().updateLater, gap = Math.max(1, S().updateEveryH || 6) * 3600000;
  if (later.v === updateInfo.version && Date.now() - later.at < gap) return;
  if (typing()) { updPopT = setTimeout(maybeUpdatePopup, 5000); return; }   // nicht beim Schreiben einer Notiz oder beim Suchen stören
  const pop = document.createElement('div');
  pop.id = 'updPop'; pop.className = 'pop-wrap';
  pop.innerHTML = `<div class="pop" role="dialog" aria-modal="true" aria-labelledby="updPopT">
    <div class="pop-ico">${ic('download')}</div>
    <h3 id="updPopT">Update auf ${esc(updateInfo.version)}${updateInfo.beta ? ' <span class="beta-tag">Beta</span>' : ''} verfügbar</h3>
    ${updateInfo.beta ? '<p class="muted">Beta-Version: neueste Funktionen, noch in Erprobung.</p>' : ''}
    <p class="muted">Installiert ist ${esc(cur)}. Deine Einstellungen, Profile und Schlüssel bleiben erhalten.</p>
    ${updateInfo.notes ? `<div class="section">Was ist neu?</div><div class="pre muted upd-notes">${notesHtml(notesCut(updateInfo.notes))}</div>` : ''}
    <p id="updPopMsg" class="muted"></p>
    <div class="btn-row">${canInstall() && updateInfo.assetUrl ? '<button class="btn primary" id="updPopGo">Jetzt aktualisieren</button>' : ''}<button class="btn" id="updPopLater">Später</button></div>
  </div>`;
  document.body.appendChild(pop);
  const close = () => pop.remove();
  pop.querySelector('#updPopLater').onclick = () => { settings.set({ updateLater: { v: updateInfo.version, at: Date.now() } }); close(); };
  pop.onclick = (e) => { if (e.target === pop) pop.querySelector('#updPopLater').click(); };
  const go = pop.querySelector('#updPopGo');
  if (go) go.onclick = () => {
    go.disabled = true;
    startInstall((state, msg) => {
      const m = document.getElementById('updPopMsg'); if (m) m.textContent = msg;
      if (state === 'done') setTimeout(close, 1500);
      else if (state !== 'progress') go.disabled = false;
    });
  };
}

// ---------------------------------------------------------------------------
// Start
renderChips();
loadPlaces();
startFlights();
startVehicles();
startShips();
for (const id of Object.keys(GENERIC)) startGeneric(id);
if (enabled('radar')) startRadar();
if (enabled('landvalue')) startBoris();
if (enabled('trafficflow')) startTraffic();
if (enabled('photos')) loadPhotos();
for (const s of S().customSources) if (customOn(s.id)) loadCustom(s);
if (window.UmsichtNative?.ready) window.UmsichtNative.ready();
drive.screen(false);   // nach ready(): das setzt die Fenster-Einstellung zurück
routing.offerResume();
// War der Standort zuletzt an, gleich beim Öffnen suchen: Bis man auf den Knopf tippt, ist er meist schon da. Die Karte bleibt, wo sie ist, und Android wird nicht gefragt
{ const on = localStorage.getItem('locOn'); if (on === '1' || (on == null && localStorage.getItem('lastFix'))) if (watchId == null && !document.hidden && nativeHas('locateState') && nativeSync('locateState') === 'ok') startLocate(false); }
// Über die Parkzeit-Benachrichtigung geöffnet: zum geparkten Auto
assist.boot();
openIn.boot();
const fromNotice = () => { const a = nativeHas('launchAction') ? nativeSync('launchAction') : ''; if (a === 'park') goToPin('parked'); else if (a === 'track' && !stack.includes('trackPage')) { while (closeTop()); trackLog.open(); } };
fromNotice();
document.addEventListener('visibilitychange', () => { if (!document.hidden) fromNotice(); });
updateQuiet(); new MutationObserver(updateQuiet).observe(document.body, { attributes: true, attributeFilter: ['class'] });
syncWatchEngine();
if (S().envWarn) syncEnvWarn();
// Version mit Erstellzeit im Menü
// Installierte Version ist eine Beta? (aus der letzten Update-Prüfung)
function curIsBeta() { const u = S().updateCheck, v = installedVersion(); return !!v && ((u.cur === v && u.curBeta) || (u.latest === v && u.beta)); }
function showVersionLabel() {
  const v = installedVersion(); if (!v) return;
  let d = document.getElementById('verLabel');
  if (!d) { d = document.createElement('div'); d.id = 'verLabel'; $('.drawer-foot').appendChild(d); }
  d.innerHTML = `All-Maps ${esc(v)}${curIsBeta() ? ' <span class="beta-tag">Beta</span>' : ''}${buildTime() ? ' · erstellt ' + esc(buildTime()) : ''}`;
}
showVersionLabel();
// Tutorial: beim ersten Start und nach jedem Update, bis man es abwählt. Nie während einer Route oder über einem offenen Fenster
let tourOpen = null, tourBusy = false;
async function startTour(all = false) {
  if (tourOpen || tourBusy) return; tourBusy = true;
  const version = installedVersion() || '', fresh = !hadSettings;
  try {
    const { openTour } = await import('./tour.js'); if (!all && !tourFree()) return;   // beim Laden schon ein Fenster geöffnet: beim nächsten Start
    tourOpen = openTour({ S, version, fresh, seen: S().tourSeen, native: isNative, CAM_SEC, LAW: LAW_SHORT, has: nativeHas, enabled,
      set: (o) => settings.set(o), look: (o) => { settings.set(o); applyTheme(); }, layer: (id, on) => setLayer(id, on), sound: (v) => { settings.set({ sound: v }); toneReady(); routing.setSound(v); if (voiceOn()) say(onText(), true, 'turn'); else tone('turn'); }, lang: (l) => { routing.setLang(l); say(sampleText(), true, 'turn'); },
      screen: (v) => { settings.set({ screenOn: v }); drive.screen(); }, exit: (b) => routing.toggleAlarm(b), music: (b) => { settings.set({ navMusic: b }); music.sync(); },
      cam: () => drive.camMode(), setCam: async (m) => { if (m === 'off' || await camLaw()) drive.setCamMode(m); }, camSec: (n) => { settings.set({ camWarnSec: n }); camCheck(); if (camBgOn) camBg(true); },
      env: (b) => setEnvWarn(b), logos: (b) => showLogos(b), beta: (b) => { settings.set({ updateBeta: b }); scheduleBgUpdate(); },
      again: () => startTour(true), closed: () => { tourOpen = null; if (version) settings.set({ tourSeen: version }); maybeUpdatePopup(); } }, all);
  } catch (e) { oops(e); console.warn('Tutorial', e); } finally { tourBusy = false; }
}
const tourFree = () => !assist.recent() && !openIn.recent() && !navQuiet() && !stack.length && !document.hidden && $('#searchResults').classList.contains('hidden');
function maybeTour() { const v = installedVersion(); if (v && S().tour && S().tourSeen !== v && tourFree()) startTour(); }
setTimeout(maybeTour, 900);
// Fehlerprotokoll: Fehler der Android-Seite übernehmen (Abstürze, Faults.kt), auf Wunsch neue von selbst melden
function nativeFaults() { const x = nativeSync('faults'); if (!x) return; try { addNative(JSON.parse(x)); flushLog(); } catch (e) { oops(e); } nativeSync('faultsDone'); }
initSend({ on: () => S().bugAuto, token: () => S().bugToken, info: bugInfo, done: (what, x) => { if (what === 'stop' && !navQuiet()) toast(`Fehler senden angehalten: ${x}`); } });
setupLog({ onChange: () => kickSend() });
whenIdle(nativeFaults, 4000); document.addEventListener('visibilitychange', () => { if (!document.hidden) nativeFaults(); });
// Automatische tägliche Sicherung
whenIdle(() => voiceRoute(), 3000);   // Ton-Modus und Ausgabe auch den Hintergrund-Diensten sagen (Blitzerwarner ohne Route)
if (S().backupAuto && (!S().backupLast || new Date(S().backupLast).toDateString() !== new Date().toDateString())) setTimeout(() => backupToFolder(true), 6000);
if (isNative) {
  // Repository ist öffentlich: einen früher eingetragenen GitHub-Token nicht mehr aufbewahren
  if (S().githubToken) settings.set({ githubToken: '' });
  scheduleBgUpdate();
  // Beim Start: fällig oder schon bekannte neuere Version (z. B. nach Tipp auf die Benachrichtigung) → prüfen und Fenster zeigen
  if (updateDue() || updateKnown()) setTimeout(() => checkUpdate(false), 3000);
  setInterval(() => { if (!document.hidden && updateDue()) checkUpdate(false); }, 10 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && updateDue()) checkUpdate(false); });
}
