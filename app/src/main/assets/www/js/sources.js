// Datenquellen. Jede Funktion holt Daten direkt bei der öffentlichen Quelle.

import { httpJson, httpText, openSocket } from './net.js';

// [Adresse, Name, auch als automatischer Ersatz?]
// maps.mail.ru (VK, Russland) nur bei ausdrücklicher Wahl, nie automatisch
export const OVERPASS_SERVERS = [
  ['https://overpass-api.de/api/interpreter', 'overpass-api.de (Standard, Deutschland)', true],
  ['https://overpass.private.coffee/api/interpreter', 'overpass.private.coffee (Österreich)', true],
  ['https://overpass.openstreetmap.fr/api/interpreter', 'overpass.openstreetmap.fr (Frankreich)', true],
  ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'maps.mail.ru (Russland, nur bei Auswahl)', false],
];
import { OSM_LAYERS, classifyAll } from './layers.js';

// ---------------------------------------------------------------------------
// Hilfsfunktionen
// Zahl aus fremden Daten (oder null). Verhindert, dass Text in Stil-/HTML-Werte gelangt.
export const num = (v) => {
  if (v == null || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v) => (v == null ? '' : String(v));
export function distM(aLat, aLon, bLat, bLon) {
  const R = 6371000, toR = Math.PI / 180;
  const dLat = (bLat - aLat) * toR, dLon = (bLon - aLon) * toR;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * toR) * Math.cos(bLat * toR) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function normName(s) {
  if (!s) return '';
  s = s.toLowerCase();
  if (/[^\x20-\x7e]/.test(s)) s = s.replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f’‘´]/g, '');  // Café = Cafe
  return s.replace(/['`]/g, '')                        // McDonald's = McDonalds
    .replace(/^s\s*\+\s*u\s+/, '').replace(/\bhbf\b/, 'hauptbahnhof')
    .replace(/[\s,.\-–/()]+/g, ' ')
    .replace(/\b(bahnsteig|gleis|steig|platform)\s*\w*$/, '')
    .trim();
}

// ---------------------------------------------------------------------------
// OpenStreetMap über Overpass
const overpassCool = new Map();
let overpassFails = 0; // Fehlschläge in Folge (für wachsende Wartezeit)

// Land und Bundesland der Kartenmitte (für regionale Feiertage in Öffnungszeiten).
// Eine kleine Overpass-Abfrage je ~5-km-Zelle; Ergebnis zwischengespeichert.
const regionCache = new Map();
export async function fetchRegion(lat, lon, overpassUrl) {
  const key = `${Math.round(lat * 20)},${Math.round(lon * 20)}`;
  if (regionCache.has(key)) return regionCache.get(key);
  if (!OVERPASS_SERVERS.some((x) => x[0] === overpassUrl)) overpassUrl = OVERPASS_SERVERS[0][0];
  if ((overpassCool.get(overpassUrl) || 0) > Date.now()) return null;
  const q = `[out:json][timeout:15];is_in(${lat.toFixed(4)},${lon.toFixed(4)})->.a;area.a["boundary"="administrative"]["admin_level"~"^(2|4)$"];out tags;`;
  const txt = await httpText(overpassUrl, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeoutMs: 20000 });
  let d; try { d = JSON.parse(txt); } catch { return null; }
  let cc = '', iso = '';
  for (const el of (d && Array.isArray(d.elements) ? d.elements : [])) {
    const t = el && el.tags && typeof el.tags === 'object' ? el.tags : {};
    if (t.admin_level === '2') cc = str(t['ISO3166-1:alpha2'] || t['ISO3166-1']).toLowerCase();
    if (t.admin_level === '4' && /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(str(t['ISO3166-2']))) iso = str(t['ISO3166-2']);
  }
  if (!/^[a-z]{2}$/.test(cc)) return null;
  const r = { country_code: cc, iso };
  if (regionCache.size > 300) regionCache.clear();
  regionCache.set(key, r);
  return r;
}
export async function fetchPlaces({ bbox, layerIds, overpassUrl, max }) {
  const layers = OSM_LAYERS.filter((l) => layerIds.includes(l.id));
  if (!layers.length) return [];
  const b = `${bbox.s.toFixed(5)},${bbox.w.toFixed(5)},${bbox.n.toFixed(5)},${bbox.e.toFixed(5)}`;
  const sel = layers.flatMap((l) => l.osm).map((s) => s + ';').join('');
  const q = `[out:json][timeout:25][bbox:${b}];(${sel});out tags center qt ${max};`;
  // Ausgewählter Server zuerst, bei Fehler automatisch die anderen probieren
  if (!OVERPASS_SERVERS.some((x) => x[0] === overpassUrl)) overpassUrl = OVERPASS_SERVERS[0][0];
  const urls = [overpassUrl, ...OVERPASS_SERVERS.filter((x) => x[2]).map((x) => x[0]).filter((u) => u !== overpassUrl)];
  let data = null, lastErr = null;
  for (const url of urls) for (let attempt = 0; attempt < 2 && !data; attempt++) {
    // Server, der gerade „zu viele Anfragen“ gemeldet hat, eine Weile in Ruhe lassen (Fair Use)
    const until = overpassCool.get(url) || 0;
    if (until > Date.now()) {
      if (!lastErr) { lastErr = new Error(`Server ausgelastet, neuer Versuch in ${Math.ceil((until - Date.now()) / 1000)} s`); lastErr.status = 429; }
      continue;
    }
    try {
      const txt = await httpText(url, {
        method: 'POST',
        body: 'data=' + encodeURIComponent(q),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeoutMs: 40000,
      });
      if (!txt.trimStart().startsWith('{')) {
        // Overpass meldet Störungen als HTML-Seite mit Status 200 („runtime error: … osm3s_osm_base“ = Datenbank
        // eines Rechners hinter dem Server gerade nicht bereit). Ein zweiter Versuch landet oft auf einem anderen.
        const m = /Error<\/strong>:\s*([^<]{0,160})|runtime error:\s*([^<]{0,160})/i.exec(txt);
        const err = new Error(/timeout|too busy|rate_limited/i.test(m?.[0] || '') ? 'Server ausgelastet' : 'Server-Störung');
        err.status = /rate_limited/i.test(m?.[0] || '') ? 429 : 503; err.transient = true;
        throw err;
      }
      data = JSON.parse(txt);
      if (data.remark && /error|timed out|out of memory/i.test(data.remark) && !(data.elements || []).length) {
        const err = new Error('Server überlastet'); err.status = 504; throw err;
      }
      break;
    } catch (e) {
      data = null; lastErr = e;
      if (e.status === 429) { overpassCool.set(url, Date.now() + 60000); break; }
      // Störung oder Netzfehler: nach kurzer Pause einmal wiederholen, dann nächster Server
      if (attempt === 0 && (e.transient || !e.status)) { await new Promise((res) => setTimeout(res, 1500)); continue; }
      if (e.status === 504 || e.status === 503 || e.transient) overpassCool.set(url, Date.now() + 20000);
      break;
    }
  }
  if (!data) {
    // Wann ist der erste Server wieder frei? (für automatischen neuen Versuch, mit wachsender Pause)
    overpassFails++;
    const free = Math.min(...urls.map((u) => overpassCool.get(u) || 0));
    if (lastErr) lastErr.retryIn = Math.max(free - Date.now(), Math.min(120000, 10000 * 2 ** Math.min(4, overpassFails - 1)));
    throw lastErr;
  }
  overpassFails = 0;
  const items = [];
  // Nicht mehr verarbeiten als angefragt (Schutz vor übergroßen Antworten)
  for (const el of (Array.isArray(data.elements) ? data.elements : []).slice(0, max * 3)) {
    if (!el || !el.tags || typeof el.tags !== 'object') continue;
    const lat = num(el.lat ?? el.center?.lat), lon = num(el.lon ?? el.center?.lon);
    if (lat == null || lon == null || !/^(node|way|relation)$/.test(el.type) || !/^\d+$/.test(String(el.id))) continue;
    // Tags als reine Texte übernehmen (ohne geerbte oder verschachtelte Werte)
    const tags = Object.create(null);
    for (const [k, v] of Object.entries(el.tags)) if (typeof v === 'string' || typeof v === 'number') tags[k] = String(v);
    const layer = classifyAll(tags).find((l) => layerIds.includes(l));
    if (!layer) continue;
    items.push({ id: `${el.type}/${el.id}`, osmIds: [`${el.type}/${el.id}`], layer, lat, lon, tags });
  }
  return dedupePlaces(items);
}

// Art des Objekts (für den Vergleich, ob zwei Einträge dasselbe meinen)
const kindOf = (t) => t.amenity || t.shop || t.tourism || t.healthcare || t.leisure || t.emergency || t.man_made || t.railway || t.highway || '';
// In diesen Ebenen liegen verschiedene Dinge mit gleichem Namen direkt nebeneinander (Tankstelle/Ladesäule, Auto-/Fahrradparkplatz …)
const NEED_KIND = new Set(['fuel', 'parking', 'toilets', 'services', 'everyday', 'emergency', 'parcel', 'recycling']);
const isShopFood = (l) => l === 'shops' || l === 'food';

// Führt Mehrfacheinträge zusammen: Haltestelle = Bahnsteig + Haltepunkt + Station, Laden als Punkt UND als Gebäude,
// Bäckerei als Geschäft UND als Café, „REWE“ und „REWE City“ am selben Fleck.
export function dedupePlaces(items) {
  // Stationen zuerst, damit sie als Hauptpunkt dienen
  const rank = (it) => (it.tags.public_transport === 'station' || it.tags.railway === 'station') ? 0
    : it.tags.railway === 'halt' ? 1 : it.osmIds[0].startsWith('node') ? 2 : 3;
  items.sort((a, b) => rank(a) - rank(b));
  // Größte erlaubte Entfernung, bei der c und it dasselbe Objekt sind (0 = verschieden)
  const reach = (c, it, cn, n, ck, k) => {
    if (!n) return ck === k ? 3 : 0;
    const same = cn === n;
    if (it.layer === 'transit') return same ? 200 : 0;
    if (ck !== k && NEED_KIND.has(it.layer)) return 0;
    if (same) {
      if (c.layer !== it.layer) return 25;
      // Punkt und Gebäude desselben Ladens: Mitte des Gebäudes liegt oft weit vom Punkt weg
      return ck === k && c.id.startsWith('node') !== it.id.startsWith('node') ? 90 : 40;
    }
    const [a, b] = cn.length < n.length ? [cn, n] : [n, cn];
    return ck === k && a.length >= 4 && b.startsWith(a + ' ') ? 30 : 0;
  };
  // Raster je Namensanfang: nur Nachbarzellen vergleichen statt alle (bei vielen Objekten sonst sehr langsam)
  const buckets = new Map();
  const out = [];
  const merge = (hit, it) => {
    for (const [k, v] of Object.entries(it.tags)) if (hit.tags[k] == null || hit.tags[k] === '') hit.tags[k] = v;
    hit.osmIds.push(...it.osmIds);
    addModes(hit, it.tags);
  };
  for (const it of items) {
    const name = normName(it.tags.name), kind = kindOf(it.tags);
    const r = !name ? 3 : it.layer === 'transit' ? 200 : 90;
    const cell = r / 111000 * 1.05; // Zellgröße in Grad ≥ Radius → Nachbarzellen reichen (Längengrad bis 72° Breite)
    const cx = Math.floor(it.lat / cell), cy = Math.floor(it.lon / (cell / 0.3));
    const base = (isShopFood(it.layer) ? 'sf' : it.layer) + '|' + (name ? name.split(' ', 1)[0] : ' ' + kind) + '|';
    let hit = null, best = Infinity;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const e of buckets.get(base + (cx + dx) + ',' + (cy + dy)) || []) {
        const max = reach(e.it, it, e.name, name, e.kind, kind); if (!max) continue;
        const d = distM(e.it.lat, e.it.lon, it.lat, it.lon);
        if (d <= max && d < best) { best = d; hit = e.it; }
      }
    }
    if (hit) { merge(hit, it); continue; }
    it.modes = new Set();
    addModes(it, it.tags);
    const key = base + cx + ',' + cy, list = buckets.get(key);
    const e = { it, name, kind };
    if (list) list.push(e); else buckets.set(key, [e]);
    out.push(it);
  }
  // Namenloser Laden direkt neben einem benannten derselben Art (Gebäude ohne Namen + Punkt mit Namen)
  const CELL = 0.0002, grid = new Map(), k3 = (it, dx, dy) => `${kindOf(it.tags)}|${Math.floor(it.lat / CELL) + dx},${Math.floor(it.lon / (CELL / 0.3)) + dy}`;
  const sf = out.filter((it) => isShopFood(it.layer));
  for (const it of sf) if (it.tags.name) { const k = k3(it, 0, 0), l = grid.get(k); if (l) l.push(it); else grid.set(k, [it]); }
  const gone = new Set();
  for (const it of sf) {
    if (it.tags.name) continue;
    for (let dx = -1; dx <= 1 && !gone.has(it); dx++) for (let dy = -1; dy <= 1 && !gone.has(it); dy++) {
      const hit = (grid.get(k3(it, dx, dy)) || []).find((c) => distM(c.lat, c.lon, it.lat, it.lon) <= 12);
      if (hit) { merge(hit, it); gone.add(it); }
    }
  }
  return gone.size ? out.filter((it) => !gone.has(it)) : out;
}

function addModes(it, t) {
  if (it.layer !== 'transit') return;
  if (t.highway === 'bus_stop' || t.bus === 'yes') it.modes.add('Bus');
  if (t.railway === 'tram_stop' || t.tram === 'yes') it.modes.add('Tram');
  if (t.train === 'yes' || t.railway === 'station' || t.railway === 'halt') it.modes.add('Bahn');
  if (t.subway === 'yes' || t.station === 'subway') it.modes.add('U-Bahn');
  if (t.light_rail === 'yes' || t.station === 'light_rail') it.modes.add('S-Bahn');
  if (t.amenity === 'ferry_terminal' || t.ferry === 'yes') it.modes.add('Fähre');
}

// ---------------------------------------------------------------------------
// Flugzeuge (ADS-B). Mehrere Quellen möglich; Zusammenführung über die
// eindeutige ICAO-Transponderadresse (hex), die neueste Position gewinnt.
const FT = 0.3048, KT = 1.852;

// Rettungs-, Polizei-, Feuerwehr- und SAR-Luftfahrzeuge an Rufzeichen und Betreiber erkennen.
// Bodenfahrzeuge (Streifenwagen, RTW, Löschfahrzeuge) senden keine öffentlichen Positionsdaten.
const ROLE_CALL = [
  [/^(CHX|SAZ|HLE|LIFE|MEDIC|HEMS|CHRIS|ADAC|DRF|SAMU|RESQ|RSCU|HELIMED)(\d|$)/, 'rescue'],
  [/^(POL|BPO|NPAS|PLC|POLICE|COPTER|PIROL|EDELWEISS|LIBELLE|BUSSARD|HUMMEL|SPERBER|FALKE|ADLER)(\d|$)/, 'police'],
  [/^(FIRE|CALFIRE|CFR|FW)(\d|$)/, 'fire'],
  [/^(SAR|RESCUE|SRCH|CG|CGD|KUSTV|COASTGUARD)(\d|$)/, 'sar'],
];
const ROLE_OP = [
  [/polizei|police|politie|polis|policja|gendarmerie|carabinieri|guardia civil|bundespolizei|sheriff|constabulary/i, 'police'],
  [/feuerwehr|fire (dep|serv|brig|auth)|cal ?fire|pompiers|bomberos|vigili del fuoco/i, 'fire'],
  [/luftrettung|rettung|rescue|ambulan|air medical|medical|hems|christophorus|rega\b|drf|adac|samu|helimed|careflight|lifeflight|life flight|medevac|notarzt/i, 'rescue'],
  [/coast ?guard|küstenwache|kystvakt|search and rescue|sar\b|seenot/i, 'sar'],
];
export function flightRole(f) {
  const cs = String(f.callsign || '').toUpperCase().replace(/\s+/g, '');
  for (const [re, r] of ROLE_CALL) if (re.test(cs)) return r;
  for (const [re, r] of ROLE_OP) if (re.test(f.ownOp || '')) return r;
  return '';
}
export const ROLE_INFO = { rescue: ['Rettung', '#ef4444'], police: ['Polizei', '#3b82f6'], fire: ['Feuerwehr', '#f97316'], sar: ['Seenot-/Suchrettung', '#eab308'] };

function fromReadsb(data, srcName) {
  const now = data.now ? (data.now < 1e12 ? data.now * 1000 : data.now) : Date.now();
  // Bodenfahrzeuge und Hindernisse (ADS-B-Kategorie C…) ausblenden
  const list = data.ac || data.aircraft;
  return (Array.isArray(list) ? list.slice(0, 5000) : []).filter((a) => a && num(a.lat) != null && num(a.lon) != null && !/^C/.test(str(a.category))).map((a) => ({
    hex: str(a.hex).toLowerCase().replace('~', '').replace(/[^0-9a-z]/g, ''),
    callsign: str(a.flight).trim(),
    reg: str(a.r), type: str(a.t), desc: str(a.desc),
    lat: num(a.lat), lon: num(a.lon),
    onGround: a.alt_baro === 'ground',
    altM: typeof a.alt_baro === 'number' ? Math.round(a.alt_baro * FT) : (typeof a.alt_geom === 'number' ? Math.round(a.alt_geom * FT) : null),
    speedKmh: num(a.gs) != null ? Math.round(num(a.gs) * KT) : null,
    track: num(a.track) ?? num(a.true_heading),
    vrateMs: num(a.baro_rate) != null ? +(num(a.baro_rate) * FT / 60).toFixed(1) : null,
    squawk: str(a.squawk),
    ownOp: str(a.ownOp).slice(0, 120),
    seenAt: now - (num(a.seen_pos) ?? num(a.seen) ?? 0) * 1000,
    src: [srcName],
  })).map((f) => Object.assign(f, { role: flightRole(f) }));
}

function rateLimitMsg(e, what) {
  if (e.status === 429) throw Object.assign(new Error(`${what}: Abruflimit erreicht, später erneut`), { status: 429 });
  throw e;
}

export const FLIGHT_SOURCES = {
  adsbfi: { name: 'adsb.fi', note: 'Ohne Anmeldung · max. 1 Abruf/Sekunde', minGapMs: 1000,
    fetch: (c, rNm) => httpJson(`https://opendata.adsb.fi/api/v2/lat/${c.lat.toFixed(4)}/lon/${c.lon.toFixed(4)}/dist/${rNm}`).then((d) => fromReadsb(d, 'adsb.fi'), (e) => rateLimitMsg(e, 'adsb.fi')) },
  adsblol: { name: 'adsb.lol', note: 'Ohne Anmeldung · max. 500 Abrufe/Tag, daher höchstens alle 3 Minuten', minGapMs: 180000,
    fetch: (c, rNm) => httpJson(`https://api.adsb.lol/v2/point/${c.lat.toFixed(4)}/${c.lon.toFixed(4)}/${rNm}`).then((d) => fromReadsb(d, 'adsb.lol'), (e) => rateLimitMsg(e, 'adsb.lol')) },
};

const flightGate = {}, flightLast = {};
export async function fetchFlights({ bbox, sources }) {
  const c = { lat: (bbox.n + bbox.s) / 2, lon: (bbox.e + bbox.w) / 2 };
  const halfDiag = distM(c.lat, c.lon, bbox.n, bbox.e);
  const rNm = Math.max(5, Math.min(250, Math.ceil(halfDiag / 1852)));  // Seemeilen
  // Faire Nutzung: Mindestabstand je Quelle, nach "zu viele Anfragen" (429) eine Pause
  const now = Date.now();
  const active = sources.filter((k) => now >= (flightGate[k] || 0));
  const results = await Promise.allSettled(sources.map((k) => {
    // Quelle gerade in der Pause: letztes Ergebnis weiterverwenden (bis 4 min alt)
    if (!active.includes(k)) {
      const last = flightLast[k];
      return Promise.resolve(last && now - last.t < 240000 ? last.list : []);
    }
    flightGate[k] = Date.now() + (FLIGHT_SOURCES[k].minGapMs || 0);
    return FLIGHT_SOURCES[k].fetch(c, rNm).then((list) => {
      flightLast[k] = { t: Date.now(), list };
      return list;
    }, (e) => {
      if (e.status === 429) flightGate[k] = Date.now() + 5 * 60000;
      throw e;
    });
  }));
  const byHex = new Map();
  const errors = [];
  results.forEach((r, i) => {
    if (r.status === 'rejected') { errors.push(r.reason.status === 429 ? r.reason.message : `${FLIGHT_SOURCES[sources[i]].name}: ${r.reason.message}`); return; }
    for (const f of r.value) {
      if (!f.hex) continue;
      const prev = byHex.get(f.hex);
      if (!prev) { byHex.set(f.hex, f); continue; }
      const [newer, older] = f.seenAt > prev.seenAt ? [f, prev] : [prev, f];
      for (const [k, v] of Object.entries(older)) if (newer[k] == null || newer[k] === '') newer[k] = v;
      newer.src = [...new Set([...prev.src, ...f.src])];
      byHex.set(f.hex, newer);
    }
  });
  const list = [...byHex.values()].filter((f) => f.lat >= bbox.s - 0.5 && f.lat <= bbox.n + 0.5 && f.lon >= bbox.w - 0.5 && f.lon <= bbox.e + 0.5);
  return { list, errors };
}

// ---------------------------------------------------------------------------
// Schiffe (AIS) über aisstream.io (kostenloser Schlüssel nötig).
// Zusammenführung über die MMSI (eindeutige Schiffsnummer).
export class ShipStream {
  constructor(onUpdate, onStatus) {
    this.ships = new Map();
    this.onUpdate = onUpdate; this.onStatus = onStatus;
    this.sock = null; this.key = ''; this.bbox = null; this.retry = 0;
  }
  start(key, bbox) {
    this.key = key; this.bbox = bbox;
    this.startOpen();
    if (!key) { this.onStatus(this.openArea(bbox) ? '' : 'Schiffe: ohne Schlüssel nur Ostsee/Finnland (Digitraffic) – weltweit mit aisstream-Schlüssel unter Konnektoren'); return; }
    if (this.sock) { this.subscribe(); return; }
    this.onStatus('Schiffe: verbinde …');
    const s = this.sock = openSocket('wss://stream.aisstream.io/v0/stream');
    s.onopen = () => { if (this.sock !== s) return; this.retry = 0; this.subscribe(); this.onStatus(''); };
    s.onmessage = (txt) => { if (this.sock === s) this.handle(txt); };
    s.onerror = (e) => { if (this.sock === s) this.onStatus('Schiffe: Verbindungsfehler ' + (e || '')); };
    s.onclose = () => {
      if (this.sock !== s) return; // alte, bereits ersetzte Verbindung
      this.sock = null;
      if (this.key && !this.stopped) {
        const wait = Math.min(60, 5 * ++this.retry);
        this.onStatus(`Schiffe: Verbindung getrennt, neuer Versuch in ${wait}s`);
        clearTimeout(this.rt); this.rt = setTimeout(() => this.start(this.key, this.bbox), wait * 1000);
      }
    };
    this.stopped = false;
    clearInterval(this.pruneT);
    this.pruneT = setInterval(() => this.prune(), 60000);
  }
  // Schlüsselfreie Quelle: Digitraffic (Finnische Verkehrsbehörde, offene Daten, Ostsee rund um Finnland)
  openArea(b) { return b && b.n > 53.5 && b.s < 66.5 && b.e > 9 && b.w < 31; }
  startOpen() {
    clearInterval(this.openT);
    this.openStopped = false;
    const poll = async () => {
      if (this.openStopped || !this.openArea(this.bbox)) return;
      try {
        const hdr = { headers: { 'Digitraffic-User': 'All-Maps' } };
        if (!this.meta || Date.now() - this.metaAt > 3600000) {
          this.metaAt = Date.now();
          const v = await httpJson('https://meri.digitraffic.fi/api/ais/v1/vessels', hdr).catch(() => null);
          if (Array.isArray(v)) this.meta = new Map(v.filter((x) => x && num(x.mmsi)).map((x) => [num(x.mmsi), x]));
        }
        const d = await httpJson('https://meri.digitraffic.fi/api/ais/v1/locations', hdr);
        if (this.openStopped) return;
        const b = this.bbox, now = Date.now();
        for (const f of Array.isArray(d?.features) ? d.features : []) {
          const p = f && f.properties, c = f?.geometry?.coordinates;
          const mmsi = num(p?.mmsi); if (!mmsi || !Array.isArray(c)) continue;
          const lo = num(c[0]), la = num(c[1]);
          if (la == null || lo == null || la < b.s || la > b.n || lo < b.w || lo > b.e) continue;
          const ts = num(p.timestampExternal) || now;
          if (now - ts > 30 * 60000) continue;
          let sh = this.ships.get(mmsi);
          if (!sh) { if (this.ships.size >= 3000) continue; sh = { mmsi, src: ['Digitraffic'] }; }
          else if (!sh.src.includes('Digitraffic')) sh.src = [...sh.src, 'Digitraffic'];
          if (sh.seenAt && sh.seenAt > ts) { this.ships.set(mmsi, sh); continue; } // aisstream ist neuer
          const tr = sh.trail || (sh.trail = []), lp = tr[tr.length - 1];
          if (!lp || Math.abs(lp[0] - la) + Math.abs(lp[1] - lo) > 0.0002) { tr.push([la, lo]); if (tr.length > 200) tr.splice(0, tr.length - 200); }
          sh.lat = la; sh.lon = lo; sh.sog = num(p.sog); sh.cog = num(p.cog);
          sh.heading = num(p.heading) != null && num(p.heading) !== 511 ? num(p.heading) : null;
          if (num(p.navStat) != null) sh.navStatus = num(p.navStat);
          sh.seenAt = ts;
          const m = this.meta && this.meta.get(mmsi);
          if (m) {
            if (str(m.name).trim()) sh.name = str(m.name).trim();
            sh.destination = str(m.destination).trim() || sh.destination; sh.callSign = str(m.callSign).trim() || sh.callSign;
            sh.imo = num(m.imo) || sh.imo; sh.shipType = num(m.shipType) ?? sh.shipType;
            if (num(m.referencePointA) != null) sh.length = (num(m.referencePointA) || 0) + (num(m.referencePointB) || 0);
          }
          this.ships.set(mmsi, sh);
        }
        this.onUpdate(this.ships);
      } catch (e) { if (!this.key) this.onStatus('Schiffe (Digitraffic): ' + (e.message || 'Fehler')); }
    };
    poll();
    this.openT = setInterval(poll, 60000);
    clearInterval(this.pruneT);
    this.pruneT = setInterval(() => this.prune(), 60000);
  }
  updateBbox(bbox) {
    const wasOpen = this.openArea(this.bbox);
    this.bbox = bbox;
    if (!wasOpen && this.openArea(bbox) && !this.openStopped) this.startOpen();
    // Schiffe weit außerhalb des neuen Ausschnitts verwerfen, damit die Obergrenze nicht von alten Gebieten belegt bleibt
    const latPad = (bbox.n - bbox.s) * 0.5, lonPad = (bbox.e - bbox.w) * 0.5;
    let removed = false;
    for (const [k, s] of this.ships) {
      if (s.lat == null || s.lat < bbox.s - latPad || s.lat > bbox.n + latPad || s.lon < bbox.w - lonPad || s.lon > bbox.e + lonPad) { this.ships.delete(k); removed = true; }
    }
    if (removed) this.onUpdate(this.ships);
    if (this.sock) this.subscribe();
  }
  subscribe() {
    if (!this.sock || !this.bbox) return;
    const b = this.bbox;
    this.sock.send(JSON.stringify({
      APIKey: this.key,
      BoundingBoxes: [[[b.s, b.w], [b.n, b.e]]],
      FilterMessageTypes: ['PositionReport', 'StandardClassBPositionReport', 'ExtendedClassBPositionReport', 'ShipStaticData', 'StaticDataReport'],
    }));
  }
  handle(txt) {
    let m; try { m = JSON.parse(txt); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.error) { this.onStatus('Schiffe: ' + m.error); return; }
    const md = m.MetaData && typeof m.MetaData === 'object' ? m.MetaData : {};
    const mmsi = num(md.MMSI); if (!mmsi) return;
    if (!this.ships.has(mmsi) && this.ships.size >= 3000) return; // Obergrenze für Speicher und Anzeige
    const s = this.ships.get(mmsi) || { mmsi, src: ['aisstream.io'] };
    if (str(md.ShipName).trim()) s.name = str(md.ShipName).trim();
    const msg = m.Message && typeof m.Message === 'object' ? m.Message : {};
    const pos = msg.PositionReport || msg.StandardClassBPositionReport || msg.ExtendedClassBPositionReport;
    if (pos) {
      const la = num(md.latitude) ?? num(pos.Latitude), lo = num(md.longitude) ?? num(pos.Longitude);
      if (la == null || lo == null || Math.abs(la) > 90 || Math.abs(lo) > 180) return;
      s.lat = la; s.lon = lo;
      // Spur der letzten Positionen (für „gefahrene Strecke“), nur bei Bewegung > ~20 m
      const tr = s.trail || (s.trail = []), lp = tr[tr.length - 1];
      if (!lp || Math.abs(lp[0] - la) + Math.abs(lp[1] - lo) > 0.0002) { tr.push([la, lo]); if (tr.length > 200) tr.splice(0, tr.length - 200); }
      s.sog = num(pos.Sog); s.cog = num(pos.Cog); s.heading = num(pos.TrueHeading) !== 511 ? num(pos.TrueHeading) : null;
      if (num(pos.NavigationalStatus) != null) s.navStatus = num(pos.NavigationalStatus);
      s.seenAt = Date.now();
    }
    const st = msg.ShipStaticData;
    if (st) {
      s.name = str(st.Name || s.name).trim(); s.destination = str(st.Destination).trim();
      s.callSign = str(st.CallSign).trim(); s.imo = num(st.ImoNumber); s.shipType = num(st.Type);
      if (st.Dimension) s.length = (num(st.Dimension.A) || 0) + (num(st.Dimension.B) || 0);
    }
    const sd = msg.StaticDataReport;
    if (sd && sd.ReportA && sd.ReportA.Name) s.name = str(sd.ReportA.Name).trim();
    if (sd && sd.ReportB) { s.callSign = str(sd.ReportB.CallSign || s.callSign).trim(); s.shipType = num(sd.ReportB.ShipType) ?? s.shipType; }
    this.ships.set(mmsi, s);
    // Drosseln statt entprellen: bei Dauerstrom sonst nie eine Aktualisierung
    if (!this.ut) this.ut = setTimeout(() => { this.ut = null; this.onUpdate(this.ships); }, 400);
  }
  prune() {
    const cutoff = Date.now() - 20 * 60000;
    for (const [k, s] of this.ships) if (!s.seenAt || s.seenAt < cutoff) this.ships.delete(k);
    this.onUpdate(this.ships);
  }
  stop() {
    this.stopped = true; this.key = ''; this.openStopped = true; clearInterval(this.openT);
    clearTimeout(this.rt); clearInterval(this.pruneT); clearTimeout(this.ut); this.ut = null;
    if (this.sock) this.sock.close();
    this.sock = null; this.ships.clear(); this.onUpdate(this.ships);
  }
}

export const NAV_STATUS = ['In Fahrt (Maschine)', 'Vor Anker', 'Manövrierunfähig', 'Eingeschränkt manövrierfähig',
  'Tiefgangbehindert', 'Festgemacht', 'Auf Grund', 'Fischend', 'Segelnd'];

export function shipTypeLabel(t) {
  if (t == null || typeof t !== 'number') return '';
  if (t >= 70 && t < 80) return 'Frachtschiff';
  if (t >= 80 && t < 90) return 'Tanker';
  if (t >= 60 && t < 70) return 'Passagierschiff';
  if (t === 30) return 'Fischereifahrzeug';
  if (t === 31 || t === 32 || t === 52) return 'Schlepper';
  if (t === 36) return 'Segelboot';
  if (t === 37) return 'Sportboot';
  if (t === 50) return 'Lotsenboot';
  if (t === 51) return 'Rettungsfahrzeug';
  if (t === 55) return 'Behördenfahrzeug';
  if (t >= 40 && t < 50) return 'Schnellfahrzeug';
  return 'Typ ' + t;
}

// ---------------------------------------------------------------------------
// Bus & Bahn über Transitous (offener, gemeinnütziger Fahrplandienst mit
// Echtzeitdaten für Deutschland und Europa, ohne Schlüssel).
const TT = 'https://api.transitous.org/api/v1';
// Linienfarbe aus fremden Daten: nur echte Hex-Farben übernehmen
const hexColor = (c) => (/^[0-9a-f]{6}$/i.test(String(c || '')) ? '#' + c : null);

export const MODE = {
  HIGHSPEED_RAIL: ['Fernverkehr', '#ec0016'], LONG_DISTANCE: ['Fernverkehr', '#ec0016'], NIGHT_RAIL: ['Nachtzug', '#283c8c'],
  REGIONAL_FAST_RAIL: ['Regionalexpress', '#c1121f'], REGIONAL_RAIL: ['Regionalbahn', '#c1121f'], RAIL: ['Zug', '#c1121f'],
  SUBURBAN: ['S-Bahn', '#408335'], SUBWAY: ['U-Bahn', '#1455c0'], METRO: ['S-Bahn', '#408335'], TRAM: ['Straßenbahn', '#d6336c'],
  BUS: ['Bus', '#a5027d'], COACH: ['Fernbus', '#6b3fa0'], FERRY: ['Fähre', '#0b8aa3'], AIRPLANE: ['Flug', '#1f6fd1'],
  FUNICULAR: ['Standseilbahn', '#795548'], AERIAL_LIFT: ['Seilbahn', '#795548'], OTHER: ['Sonstiges', '#555555'],
};
export const modeInfo = (m) => MODE[m] || [m || 'Verkehrsmittel', '#555555'];

export async function fetchDepartures(lat, lon, name) {
  const cands = await httpJson(`${TT}/reverse-geocode?place=${lat},${lon}&type=STOP`);
  const stops = (Array.isArray(cands) ? cands : []).filter((c) => c && c.type === 'STOP' && typeof c.id === 'string' && num(c.lat) != null && num(c.lon) != null)
    .map((c) => ({ id: c.id, name: str(c.name), lat: num(c.lat), lon: num(c.lon) }));
  if (!stops.length) throw new Error('Keine Haltestelle im Fahrplan gefunden');
  stops.forEach((x) => { x.d = distM(lat, lon, x.lat, x.lon); });
  const n = normName(name);
  const named = n ? stops.filter((x) => x.d < 400 && (normName(x.name).includes(n) || n.includes(normName(x.name)))) : [];
  const stop = (named.length ? named : stops).sort((a, b) => a.d - b.d)[0];
  // radius: alle Steige/Bahnsteige im Umkreis von 150 m einbeziehen
  const d = await httpJson(`${TT}/stoptimes?stopId=${encodeURIComponent(stop.id)}&n=60&radius=150`);
  // Transitous kombiniert mehrere Fahrplanquellen: gleiche Fahrt nur einmal zeigen
  const seen = new Set();
  const deps = [];
  for (const x of (d && Array.isArray(d.stopTimes) ? d.stopTimes : []).slice(0, 200)) {
    if (!x || typeof x !== 'object') continue;
    const p = x.place && typeof x.place === 'object' ? x.place : {};
    const clean = (v) => { if (typeof v === 'object') return ''; v = str(v); return v && v !== '?' ? v : ''; };
    const line = clean(x.displayName) || clean(x.routeShortName) || clean(x.tripShortName) || '';
    const key1 = 't|' + str(x.tripId);
    const key2 = `${normName(line)}|${normName(str(x.headsign))}|${(str(p.scheduledDeparture) || str(p.departure)).slice(0, 16)}`;
    if ((x.tripId && seen.has(key1)) || seen.has(key2)) continue;
    if (x.tripId) seen.add(key1);
    seen.add(key2);
    const when = str(p.departure) || str(p.scheduledDeparture);
    const planned = str(p.scheduledDeparture) || when;
    if (!Number.isFinite(Date.parse(when))) continue;
    deps.push({
      line: line || '+', mode: x.mode, modeName: line ? modeInfo(x.mode)[0] : 'Zusatzfahrt (nur Echtzeit)', unnamed: !line,
      color: hexColor(x.routeColor) || modeInfo(x.mode)[1],
      textColor: hexColor(x.routeTextColor) || '#ffffff',
      direction: str(x.headsign) || str(x.tripTo?.name), agency: str(x.agencyName),
      when, planned,
      delayMin: x.realTime && when && planned ? Math.round((Date.parse(when) - Date.parse(planned)) / 60000) : null,
      platform: str(p.track) || str(p.scheduledTrack), stopName: str(p.name), stopId: str(p.stopId).slice(0, 80), tripShort: str(x.tripShortName).slice(0, 12), tripId: str(x.tripId).slice(0, 300),
      cancelled: !!(x.cancelled || x.tripCancelled || p.cancelled),
    });
  }
  deps.sort((a, b) => Date.parse(a.when) - Date.parse(b.when));
  // Zusatzfahrten ohne Linienangabe weglassen, wenn dieselbe Fahrt (Ziel, ±2 min)
  // schon aus dem Fahrplan bekannt ist
  const list = deps.filter((d) => !d.unnamed || !deps.some((o) => !o.unnamed && normName(o.direction) === normName(d.direction)
    && Math.abs(Date.parse(o.when) - Date.parse(d.when)) <= 120000));
  return { stop: { id: stop.id, name: stop.name, lat: stop.lat, lon: stop.lon }, departures: list.slice(0, 30) };
}

// Fahrzeuge live: Fahrtabschnitte im Kartenausschnitt; die Position wird
// anhand von Fahrplan/Echtzeit zwischen den Haltestellen interpoliert.
function decodePolyline(str, precision = 5) {
  let i = 0, lat = 0, lon = 0;
  const f = 10 ** precision, out = [];
  while (i < str.length) {
    for (let k = 0; k < 2; k++) {
      let shift = 0, res = 0, b;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const dlt = (res & 1) ? ~(res >> 1) : (res >> 1);
      if (k === 0) lat += dlt; else lon += dlt;
    }
    out.push([lat / f, lon / f]);
  }
  return out;
}

export async function fetchVehicles(bbox, zoom) {
  const now = Date.now();
  const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
  const segs = await httpJson(`${TT}/map/trips?min=${bbox.s.toFixed(5)},${bbox.w.toFixed(5)}&max=${bbox.n.toFixed(5)},${bbox.e.toFixed(5)}` +
    `&zoom=${Math.round(zoom)}&startTime=${iso(now)}&endTime=${iso(now + 120000)}`);
  const byTrip = new Map();
  const seenKey = new Set();
  for (const sg of Array.isArray(segs) ? segs : []) {
    const trip = sg.trips?.[0];
    if (!trip || !sg.polyline) continue;
    const v = {
      id: trip.tripId, name: trip.routeShortName || '', mode: sg.mode,
      dep: Date.parse(sg.departure), arr: Date.parse(sg.arrival),
      schedDep: Date.parse(sg.scheduledDeparture || sg.departure),
      from: sg.from?.name || '', to: sg.to?.name || '', realTime: !!sg.realTime,
      pts: decodePolyline(String(sg.polyline)).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])),
    };
    if (!v.pts.length || !Number.isFinite(v.dep) || !Number.isFinite(v.arr)) continue;
    // Gleiche Fahrt aus zwei Fahrplanquellen → nur einmal
    const key = `${normName(v.name)}|${normName(v.from)}|${normName(v.to)}|${Math.round(v.schedDep / 60000)}`;
    if (seenKey.has(key) && !byTrip.has(v.id)) continue;
    seenKey.add(key);
    const list = byTrip.get(v.id) || [];
    list.push(v);
    byTrip.set(v.id, list);
  }
  return [...byTrip.values()].map((list) => list.sort((a, b) => a.dep - b.dep));
}

// Position eines Fahrzeugs zum Zeitpunkt t (oder null, wenn außerhalb)
export function vehiclePos(segments, t) {
  let seg = segments.find((s) => t >= s.dep && t <= s.arr);
  let frac;
  if (seg) frac = seg.arr > seg.dep ? (t - seg.dep) / (seg.arr - seg.dep) : 1;
  else {
    seg = segments.find((s) => s.dep > t); // wartet an der Haltestelle
    if (!seg) return null;
    frac = 0;
  }
  const pts = seg.pts;
  if (pts.length === 1) return { seg, lat: pts[0][0], lon: pts[0][1], bearing: null };
  if (!seg.cum) {
    seg.cum = [0];
    for (let i = 1; i < pts.length; i++) seg.cum.push(seg.cum[i - 1] + distM(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
  }
  const target = frac * seg.cum[seg.cum.length - 1];
  let i = 1;
  while (i < pts.length - 1 && seg.cum[i] < target) i++;
  const a = pts[i - 1], b = pts[i];
  const segLen = seg.cum[i] - seg.cum[i - 1] || 1;
  const f = Math.min(1, Math.max(0, (target - seg.cum[i - 1]) / segLen));
  const bearing = Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI;
  return { seg, lat: a[0] + (b[0] - a[0]) * f, lon: a[1] + (b[1] - a[1]) * f, bearing, waiting: frac === 0 && t < seg.dep };
}

// ---------------------------------------------------------------------------
// Wikipedia
const wikiLang = (l) => (/^[a-z]{2,3}$/.test(l) ? l : 'de');
export async function fetchWiki({ bbox, lang }) {
  lang = wikiLang(lang);
  const c = { lat: (bbox.n + bbox.s) / 2, lon: (bbox.e + bbox.w) / 2 };
  const r = Math.max(10, Math.min(10000, Math.round(distM(c.lat, c.lon, bbox.n, bbox.e))));
  const d = await httpJson(`https://${lang}.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${c.lat}|${c.lon}&gsradius=${r}&gslimit=200&format=json&origin=*`);
  const list = d && d.query && Array.isArray(d.query.geosearch) ? d.query.geosearch : [];
  return list.slice(0, 500).filter((g) => g && num(g.lat) != null && num(g.lon) != null && num(g.pageid) != null && str(g.title))
    .map((g) => ({ id: num(g.pageid), title: str(g.title), lat: num(g.lat), lon: num(g.lon), lang }));
}

export async function fetchWikiSummary(lang, title) {
  lang = wikiLang(lang);
  const d = await httpJson(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(str(title).replace(/ /g, '_'))}`);
  if (!d || typeof d !== 'object') throw new Error('ungültige Antwort vom Server');
  // Nur benötigte Felder als Text übernehmen; Bild und Link nur über HTTPS
  const httpsOr = (u) => (/^https:\/\//.test(str(u)) ? str(u) : '');
  const thumb = httpsOr(d.thumbnail && d.thumbnail.source);
  return {
    description: typeof d.description === 'string' ? d.description : '',
    extract: typeof d.extract === 'string' ? d.extract.slice(0, 5000) : '',
    thumbnail: thumb ? { source: thumb } : null,
    content_urls: { mobile: { page: httpsOr(d.content_urls && d.content_urls.mobile && d.content_urls.mobile.page) } },
  };
}

// ---------------------------------------------------------------------------
// Bilder zu Orten aus mehreren offenen Quellen: OSM-Bildangabe, Wikimedia Commons, Wikidata, Wikipedia, Panoramax
const COMMONS_FILE = (name, w = 640) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(name.replace(/^(File|Datei|Image):/i, '').replace(/ /g, '_'))}?width=${w}`;
const COMMONS_PAGE = (name) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name.replace(/^(File|Datei|Image):/i, '').replace(/ /g, '_'))}`;
const imgCache = new Map();
export async function fetchPlaceImages(tags, lat, lon) {
  const key = `${tags.wikidata || ''}|${tags.wikimedia_commons || ''}|${tags.image || ''}|${tags.wikipedia || ''}|${lat.toFixed(4)},${lon.toFixed(4)}`;
  if (imgCache.has(key)) return imgCache.get(key);
  const out = [];
  // Dasselbe Commons-Bild kommt oft doppelt (Wikidata als Special:FilePath, Wikipedia als upload-Vorschau): am Dateinamen erkennen
  const fileKey = (u) => {
    let m = /Special:FilePath\/([^?#]+)/.exec(u) || /upload\.wikimedia\.org\/.+?\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/.exec(u);
    if (!m) return u;
    try { return decodeURIComponent(m[1]).replace(/_/g, ' ').toLowerCase(); } catch { return m[1].toLowerCase(); }
  };
  const add = (src, page, credit) => {
    if (!/^https:\/\//.test(src) || out.length >= 4) return;
    const k = fileKey(src);
    if (out.some((x) => x.k === k)) return;
    out.push({ src, page: /^https:\/\//.test(page) ? page : '', credit, k });
  };
  // 1) OSM: image=… (direktes Bild oder Commons-Datei) und wikimedia_commons=File:…
  const img = str(tags.image).split(';')[0].trim();
  if (/^https:\/\/[^\s"'<>]+\.(jpe?g|png|webp)(\?[^\s"'<>]*)?$/i.test(img)) add(img, img, 'Bildangabe in OpenStreetMap');
  else if (/^(File|Datei):.+\.(jpe?g|png|webp|tiff?)$/i.test(img)) add(COMMONS_FILE(img), COMMONS_PAGE(img), 'Wikimedia Commons');
  else { const m = /commons\.wikimedia\.org\/wiki\/(File:[^?#]+\.(jpe?g|png|webp))/i.exec(img); if (m) add(COMMONS_FILE(decodeURIComponent(m[1])), COMMONS_PAGE(decodeURIComponent(m[1])), 'Wikimedia Commons'); }
  const wc = str(tags.wikimedia_commons).split(';')[0].trim();
  if (/^File:.+\.(jpe?g|png|webp|tiff?)$/i.test(wc)) add(COMMONS_FILE(wc), COMMONS_PAGE(wc), 'Wikimedia Commons');
  const jobs = [];
  let failed = false;   // Netzfehler: Ergebnis nicht merken, beim nächsten Öffnen erneut versuchen
  const miss = (e) => { if (e?.status !== 404) failed = true; return null; };
  // 2) Wikidata: Hauptbild (P18)
  const qid = /^Q\d{1,12}$/.test(str(tags.wikidata)) ? str(tags.wikidata) : '';
  if (qid) jobs.push(httpJson(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`, { timeoutMs: 12000 }).then((d) => {
    const f = d?.entities?.[qid]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (typeof f === 'string' && f.length < 300) return [COMMONS_FILE(f), COMMONS_PAGE(f), 'Wikidata / Wikimedia Commons'];
    return null;
  }).catch(miss));
  // 3) Wikipedia-Artikel des Orts: Vorschaubild
  const wp = /^([a-z]{2,3}):(.{1,200})$/.exec(str(tags.wikipedia));
  if (wp) jobs.push(httpJson(`https://${wp[1]}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wp[2].replace(/ /g, '_'))}`, { timeoutMs: 12000 }).then((d) => {
    const t = str(d?.originalimage?.source || d?.thumbnail?.source);
    return /^https:\/\/upload\.wikimedia\.org\//.test(t) && !/\.svg(\.png|$|\?)/i.test(t) ? [str(d?.thumbnail?.source) || t, str(d?.content_urls?.mobile?.page), 'Wikipedia'] : null;
  }).catch(miss));
  // 4) Panoramax: offene Straßenfotos, CC BY-SA – nur wenn eines das Objekt auch zeigt: höchstens 30 m entfernt und die
  //    Kamera blickt in Richtung des Objekts (±35°). Fotos ohne Blickrichtung werden nicht genommen.
  const dLat = 0.00027, dLon = 0.00027 / Math.max(0.2, Math.cos(lat * Math.PI / 180));
  jobs.push(httpJson(`https://api.panoramax.xyz/api/search?bbox=${(lon - dLon).toFixed(6)},${(lat - dLat).toFixed(6)},${(lon + dLon).toFixed(6)},${(lat + dLat).toFixed(6)}&limit=20`, { timeoutMs: 12000 }).then((d) => {
    let f = null, best = Infinity;
    for (const x of (Array.isArray(d?.features) ? d.features : [])) {
      if (!/^https:\/\//.test(str(x?.assets?.thumb?.href || x?.assets?.sd?.href))) continue;
      const c = x?.geometry?.coordinates, az = num(x?.properties?.['view:azimuth']);
      if (!Array.isArray(c) || num(c[0]) == null || num(c[1]) == null || az == null) continue;
      const pLat = +c[1], pLon = +c[0];
      const dy = (lat - pLat) * 111320, dx = (lon - pLon) * 111320 * Math.cos(lat * Math.PI / 180);
      const dist = Math.hypot(dx, dy);
      if (dist > 30 || dist < 2) continue;
      const brg = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
      const diff = Math.abs(((az - brg + 540) % 360) - 180);
      if (diff > 35) continue;
      const score = diff / 35 + dist / 30;
      if (score < best) { best = score; f = x; }
    }
    if (!f) return null;
    const who = str(f.properties?.['geovisio:producer'] || f.providers?.[0]?.name).slice(0, 80);
    const when = str(f.properties?.datetime).slice(0, 10);
    const id = str(f.id), col = str(f.collection);
    const page = /^[\w-]{8,64}$/.test(id) ? `https://api.panoramax.xyz/#focus=pic&pic=${id}${/^[\w-]{8,64}$/.test(col) ? '&seq=' + col : ''}` : '';
    return [str(f.assets?.sd?.href || f.assets?.thumb?.href), page, `Straßenfoto Panoramax${who ? ' · ' + who : ''}${when ? ' · ' + when.split('-').reverse().join('.') : ''} (CC BY-SA)`];
  }).catch(miss));
  for (const r of await Promise.all(jobs)) if (r) add(...r);
  if (imgCache.size > 300) imgCache.delete(imgCache.keys().next().value);
  if (!failed) imgCache.set(key, out);
  return out;
}

// ---------------------------------------------------------------------------
// Ortssuche (Nominatim)
/** Ortssuche mit Tippfehler-Toleranz (Transitous/MOTIS): Haltestellen, Orte (POIs) und Adressen, nahe zuerst gewichtet. */
export async function geocodeTT(q, near) {
  const d = await httpJson(`${TT}/geocode?text=${encodeURIComponent(String(q).slice(0, 120))}&place=${near.lat.toFixed(4)},${near.lon.toFixed(4)}&language=de`);
  return (Array.isArray(d) ? d.slice(0, 40) : []).filter((x) => x && num(x.lat) != null && num(x.lon) != null && typeof x.name === 'string').map((x) => ({
    type: str(x.type), name: str(x.name).slice(0, 120), lat: num(x.lat), lon: num(x.lon),
    area: (Array.isArray(x.areas) ? x.areas : []).map((a) => str(a?.name)).filter(Boolean).slice(-2).reverse().join(', ').slice(0, 120),
    id: /^(node|way|relation)\/\d+$/.test(str(x.id)) ? str(x.id) : '', category: str(x.category).replace(/_\d+$/, ''), street: str(x.street), house: str(x.houseNumber), modes: Array.isArray(x.modes) ? x.modes.map(str) : [],
  }));
}
/** Fahrten (Züge, S-Bahn, Busse) in einem größeren Gebiet, um einzelne Linien/Züge zu finden. */
export async function fetchTripsWide(bbox, zoom) { return fetchVehicles(bbox, zoom); }
/** Objekte einer Art im Umkreis (z. B. alle Apotheken), nächste zuerst. */
export async function searchCategory(filter, lat, lon, overpassUrl, radiusM = 5000) {
  if (!OVERPASS_SERVERS.some((x) => x[0] === overpassUrl)) overpassUrl = OVERPASS_SERVERS[0][0];
  const q = `[out:json][timeout:20];(${filter}(around:${radiusM},${lat.toFixed(5)},${lon.toFixed(5)}););out tags center 60;`;
  const txt = await httpText(overpassUrl, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeoutMs: 25000 });
  const d = JSON.parse(txt);
  return (Array.isArray(d.elements) ? d.elements : []).map((el) => {
    const la = num(el.lat ?? el.center?.lat), lo = num(el.lon ?? el.center?.lon);
    if (la == null || lo == null || !el.tags) return null;
    const tags = Object.create(null);
    for (const [k, v] of Object.entries(el.tags)) if (typeof v === 'string') tags[k] = v;
    return { id: `${el.type}/${el.id}`, lat: la, lon: lo, tags };
  }).filter(Boolean);
}
/** Ein einzelnes OSM-Objekt („node/123“, „way/45“) mit allen Tags – für Suchtreffer, die direkt geöffnet werden. */
export async function fetchOsmObject(id, overpassUrl) {
  const m = /^(node|way|relation)\/(\d{1,15})$/.exec(str(id));
  if (!m) return null;
  if (!OVERPASS_SERVERS.some((x) => x[0] === overpassUrl)) overpassUrl = OVERPASS_SERVERS[0][0];
  const urls = [overpassUrl, ...OVERPASS_SERVERS.filter((x) => x[2]).map((x) => x[0]).filter((u) => u !== overpassUrl)];
  const q = `[out:json][timeout:10];${m[1]}(${m[2]});out tags center 1;`;
  for (const url of urls.slice(0, 3)) {
    if ((overpassCool.get(url) || 0) > Date.now()) continue;
    let d;
    try { d = JSON.parse(await httpText(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeoutMs: 12000 })); } catch { continue; }
    const el = Array.isArray(d?.elements) ? d.elements[0] : null;
    if (!el) return null;
    const la = num(el.lat ?? el.center?.lat), lo = num(el.lon ?? el.center?.lon);
    if (la == null || lo == null || !el.tags) return null;
    const tags = Object.create(null);
    for (const [k, v] of Object.entries(el.tags)) if (typeof v === 'string') tags[k] = v;
    return { id: `${el.type}/${el.id}`, lat: la, lon: lo, tags };
  }
  return null;
}
export async function searchPlaces(q, near) {
  const vb = near ? `&viewbox=${near.w},${near.n},${near.e},${near.s}` : '';
  return httpJson(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(String(q).slice(0, 200))}&format=jsonv2&limit=8&accept-language=de${vb}`);
}

// ---------------------------------------------------------------------------
// Strecken & Bilder für Detailansichten

// Gesamter Linienverlauf einer Fahrt (Bus/Bahn) samt Halten mit Zeiten
const tripCache = new Map();
export async function fetchTrip(tripId, fresh = false) {
  tripId = str(tripId);
  if (!tripId || tripId.length > 300) return null;
  if (!fresh && tripCache.has(tripId)) return tripCache.get(tripId);
  const d = await httpJson(`${TT}/trip?tripId=${encodeURIComponent(tripId)}`);
  const legs = d && Array.isArray(d.legs) ? d.legs.slice(0, 20) : [];
  let pts = [];
  const stops = [];
  const stop = (s, arrK, depK) => {
    if (!s || typeof s !== 'object' || num(s.lat) == null || num(s.lon) == null) return;
    const arr = Date.parse(str(s[arrK])), dep = Date.parse(str(s[depK]));
    const sarr = Date.parse(str(s.scheduledArrival)), sdep = Date.parse(str(s.scheduledDeparture));
    stops.push({ name: str(s.name).slice(0, 120), lat: num(s.lat), lon: num(s.lon),
      arr: Number.isFinite(arr) ? arr : null, dep: Number.isFinite(dep) ? dep : null, cancelled: !!s.cancelled,
      sArr: Number.isFinite(sarr) ? sarr : null, sDep: Number.isFinite(sdep) ? sdep : null,
      // Gleis (Bahn) bzw. Steig/Haltestellenbuchstabe (Bus, Tram) – mit geplantem Gleis, um Gleiswechsel zu zeigen
      track: (str(s.track) || str(s.scheduledTrack)).slice(0, 12), sTrack: str(s.scheduledTrack).slice(0, 12), stopId: str(s.stopId).slice(0, 80) });
  };
  for (const L0 of legs) {
    const g = L0 && L0.legGeometry;
    if (g && typeof g.points === 'string' && g.points.length < 2e6) {
      const prec = [5, 6, 7].includes(g.precision) ? g.precision : 7;
      pts = pts.concat(decodePolyline(g.points, prec).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180));
    }
    if (!stops.length) stop(L0?.from, 'arrival', 'departure');
    for (const s of Array.isArray(L0?.intermediateStops) ? L0.intermediateStops.slice(0, 500) : []) stop(s, 'arrival', 'departure');
    stop(L0?.to, 'arrival', 'departure');
  }
  // Auf höchstens ~3000 Punkte ausdünnen (Fernzüge haben >70 000) – spart Rechenzeit auf dem Handy
  if (pts.length > 3000) {
    const step = Math.ceil(pts.length / 3000), last = pts[pts.length - 1];
    pts = pts.filter((_, i) => i % step === 0);
    pts.push(last);
  }
  const L1 = legs[0] || {};
  const res = pts.length > 1 ? { pts, stops, mode: str(L1.mode), name: str(L1.displayName || L1.routeShortName).slice(0, 60), tripShort: str(L1.tripShortName).slice(0, 12), headsign: str(L1.headsign).slice(0, 120),
    tripFrom: str(L1.tripFrom?.name).slice(0, 120) || stops[0]?.name || '', tripTo: str(L1.tripTo?.name).slice(0, 120) || stops[stops.length - 1]?.name || '',
    // Verkehrsunternehmen und (falls im Fahrplan) Links zu Tarifen/Tickets – nur https
    agency: str(L1.agencyName).slice(0, 80), agencyUrl: httpsUrl(L1.agencyUrl), fareUrl: httpsUrl(L1.agencyFareUrl), routeUrl: httpsUrl(L1.routeUrl) } : null;
  tripCache.set(tripId, res);
  if (tripCache.size > 30) tripCache.delete(tripCache.keys().next().value);
  return res;
}

function httpsUrl(u) { return typeof u === 'string' && u.length < 400 && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : ''; }

// Haltestellen heißen im DELFI-Fahrplan oft nur „Hauptbahnhof“ oder „Bahnhof“ – für die Fahrkartensuche den Ort ergänzen
const cityNameCache = new Map();
export async function stopNameWithCity(name, lat, lon) {
  name = str(name).slice(0, 120);
  if (!name || num(lat) == null || num(lon) == null) return name;
  // nur Namen ohne Ort ergänzen („Hauptbahnhof“, „Bahnhof (Nord)“, „ZOB“) – „Bruxelles Midi“ o. Ä. bleibt
  if (!/^(?:S\+U\s+|S\s+|U\s+)?(?:haupt|fern|bus|nord|süd|ost|west)?(?:bahnhof|hbf|bf|zob)\b/i.test(name)) return name;
  const key = `${name}|${lat.toFixed(4)},${lon.toFixed(4)}`;
  if (cityNameCache.has(key)) return cityNameCache.get(key);
  let out = name;
  try {
    const c = await httpJson(`${TT}/reverse-geocode?place=${lat},${lon}&type=STOP`);
    const list = (Array.isArray(c) ? c : []).filter((x) => x && x.type === 'STOP' && num(x.lat) != null && num(x.lon) != null && distM(lat, lon, x.lat, x.lon) < 300);
    const areas = list[0] && Array.isArray(list[0].areas) ? list[0].areas : [];
    const city = str((areas.find((a) => a && a.default) || areas.filter((a) => a && a.adminLevel >= 6 && a.adminLevel <= 8).pop() || {}).name);
    const low = (v) => v.toLocaleLowerCase('de');
    const cityKey = low(city).split(/[\s(,/-]/)[0];
    if (cityKey.length > 1 && !low(name).includes(cityKey)) {
      // ein Name derselben Station mit Ortsangabe (z. B. „Stuttgart Hauptbahnhof“ aus den Bahn-Stammdaten)
      const core = low(name).replace(/[^a-zäöüß ]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
      const alt = list.find((x) => low(str(x.name)).includes(low(city)) && core.every((w) => low(str(x.name)).includes(w.slice(0, 4))) && distM(lat, lon, x.lat, x.lon) < 150);
      out = alt ? str(alt.name).slice(0, 120) : `${city} ${name}`;
    }
  } catch { /* Name ohne Ort */ }
  cityNameCache.set(key, out);
  if (cityNameCache.size > 100) cityNameCache.delete(cityNameCache.keys().next().value);
  return out;
}

// Index des Punkts einer Linie, der einer Position am nächsten liegt
export function nearestIndex(pts, lat, lon) {
  let best = 0, bd = Infinity;
  const k = Math.cos(lat * Math.PI / 180);
  for (let i = 0; i < pts.length; i++) {
    const dy = pts[i][0] - lat, dx = (pts[i][1] - lon) * k, d = dy * dy + dx * dx;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

// Foto eines Flugzeugs (planespotters.net, mit Namensnennung des Fotografen).
// Planespotters verlangt im User-Agent eine Kontaktadresse; ohne sie bleiben Fotos aus.
export const PHOTO_CONTACT = '';
const photoCache = new Map();
export async function fetchPlanePhoto(hex, reg) {
  hex = str(hex).toLowerCase();
  if (!/^[0-9a-f]{6}$/.test(hex)) return null;
  if (photoCache.has(hex)) return photoCache.get(hex);
  // 1) hexdb.io: frei für private Nutzung, ohne Schlüssel; Fotos gehören den Fotografen
  let res = null;
  try {
    const d = await httpJson(`https://hexdb.io/api/v2/aircraft/${hex}`, { headers: { 'User-Agent': 'All-Maps (private Android-App)' } });
    const im = d && d.images;
    const src = str(im?.full) || str(im?.thumbnail);
    if (/^https:\/\/hexdb\.io\/static\/aircraft-images\/[A-Za-z0-9._-]+\.jpe?g$/.test(src)) {
      const link = str(im.link);
      res = { src, by: str(im.photographer).slice(0, 80), site: 'hexdb.io', link: /^https:\/\/[a-z0-9.-]+\//i.test(link) ? link : 'https://hexdb.io/' };
    }
  } catch { /* nächste Quelle */ }
  // 2) planespotters.net (nur mit Kontaktangabe im User-Agent erlaubt)
  if (!res && PHOTO_CONTACT) {
    const ua = { 'User-Agent': `All-Maps/1.52 (+${PHOTO_CONTACT})` };
    const pick = (d) => {
      const p = d && Array.isArray(d.photos) ? d.photos[0] : null;
      const src = str(p?.thumbnail_large?.src) || str(p?.thumbnail?.src);
      const link = str(p?.link);
      if (!/^https:\/\/[a-z0-9.-]+\.plnspttrs\.net\//i.test(src)) return null;
      return { src, site: 'planespotters.net', link: /^https:\/\/www\.planespotters\.net\//.test(link) ? link : 'https://www.planespotters.net/',
        by: str(p.photographer).slice(0, 80) };
    };
    res = pick(await httpJson(`https://api.planespotters.net/pub/photos/hex/${hex}`, { headers: ua }).catch(() => null));
    reg = str(reg).toUpperCase();
    if (!res && /^[A-Z0-9-]{2,10}$/.test(reg)) res = pick(await httpJson(`https://api.planespotters.net/pub/photos/reg/${encodeURIComponent(reg)}`, { headers: ua }).catch(() => null));
  }
  photoCache.set(hex, res);
  if (photoCache.size > 100) photoCache.delete(photoCache.keys().next().value);
  return res;
}

// ---------------------------------------------------------------------------
// Verbindungssuche (Bus & Bahn, auf Wunsch mit Fahrrad) über Transitous/MOTIS – mit Echtzeit:
// verspätete Anschlüsse, die man dadurch noch erreicht, tauchen automatisch mit auf.
const placeParam = (p) => (p && typeof p.stopId === 'string' && /^[\w:.-]{3,120}$/.test(p.stopId) ? p.stopId
  : `${Number(p.lat).toFixed(6)},${Number(p.lon).toFixed(6)}`);
function planStop(s, arrK, depK) {
  s = s || {};
  const t = (k) => { const v = Date.parse(str(s[k])); return Number.isFinite(v) ? v : null; };
  return { name: str(s.name).slice(0, 120), lat: num(s.lat), lon: num(s.lon), stopId: str(s.stopId).slice(0, 120),
    track: (str(s.track) || str(s.scheduledTrack)).slice(0, 12), sTrack: str(s.scheduledTrack).slice(0, 12),
    arr: t(arrK), sArr: t('scheduled' + arrK[0].toUpperCase() + arrK.slice(1)), dep: t(depK), sDep: t('scheduled' + depK[0].toUpperCase() + depK.slice(1)),
    cancelled: !!s.cancelled };
}
function planLeg(l) {
  const mode = str(l.mode);
  const g = l.legGeometry;
  let pts = [];
  if (g && typeof g.points === 'string' && g.points.length < 2e6) {
    pts = decodePolyline(g.points, [5, 6, 7].includes(g.precision) ? g.precision : 7).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
    if (pts.length > 1500) { const st = Math.ceil(pts.length / 1500), last = pts[pts.length - 1]; pts = pts.filter((_, i) => i % st === 0); pts.push(last); }
  }
  const t = (k) => { const v = Date.parse(str(l[k])); return Number.isFinite(v) ? v : null; };
  const transit = !['WALK', 'BIKE', 'RENTAL', 'CAR', 'FLEX', 'ODM'].includes(mode);
  return {
    mode, transit, name: str(l.displayName || l.routeShortName).slice(0, 60), tripShort: str(l.tripShortName).slice(0, 12),
    color: transit ? (hexColor(l.routeColor) || modeInfo(mode)[1]) : null, textColor: hexColor(l.routeTextColor) || '#ffffff',
    headsign: str(l.headsign || l.tripTo?.name).slice(0, 120), agency: str(l.agencyName).slice(0, 80), tripId: str(l.tripId).slice(0, 300),
    from: planStop(l.from, 'arrival', 'departure'), to: planStop(l.to, 'arrival', 'departure'),
    start: t('startTime'), end: t('endTime'), sStart: t('scheduledStartTime'), sEnd: t('scheduledEndTime'),
    realTime: !!l.realTime, cancelled: !!(l.cancelled || l.tripCancelled), dist: num(l.distance), dur: num(l.duration),
    stops: Array.isArray(l.intermediateStops) ? l.intermediateStops.slice(0, 300).map((s) => planStop(s, 'arrival', 'departure')) : [],
    bikes: l.bikesAllowed === true ? true : l.bikesAllowed === false ? false : null, pts,
  };
}
function planItin(it) {
  const legs = (Array.isArray(it.legs) ? it.legs : []).slice(0, 40).map(planLeg).filter((l) => l.start != null && l.end != null);
  if (!legs.length) return null;
  return { start: legs[0].start, end: legs[legs.length - 1].end, legs, transfers: Math.max(0, legs.filter((l) => l.transit).length - 1) };
}
/**
 * Verbindungen suchen.
 * o: { from, to: {lat, lon, stopId?}, time (ms, optional), arriveBy, bike: { pre, post, direct, carry }, cursor, n }
 * → { itins: [...], earlier, later } (earlier/later = Seiten-Kennungen für frühere/spätere Verbindungen)
 */
export async function fetchPlan(o) {
  const q = new URLSearchParams({ fromPlace: placeParam(o.from), toPlace: placeParam(o.to), numItineraries: String(o.n || 6) });
  if (o.time) q.set('time', new Date(o.time).toISOString().replace(/\.\d+Z$/, 'Z'));
  if (o.arriveBy) q.set('arriveBy', 'true');
  const b = o.bike || {};
  // Rad bis 45 min zum/vom Halt (ca. 10 km), direkt mit dem Rad bis 2 h
  if (b.pre) { q.set('preTransitModes', 'WALK,BIKE'); q.set('maxPreTransitTime', '2700'); }
  if (b.post) { q.set('postTransitModes', 'WALK,BIKE'); q.set('maxPostTransitTime', '2700'); }
  if (b.carry) q.set('requireBikeTransport', 'true');
  if (b.pre || b.post || b.direct || b.carry) { q.set('directModes', 'WALK,BIKE'); q.set('maxDirectTime', '7200'); }
  if (o.cursor && /^[A-Z]+\|\d+$/.test(o.cursor)) q.set('pageCursor', o.cursor);
  const d = await httpJson(`${TT}/plan?${q}`, { timeoutMs: 30000 });
  const itins = [...(Array.isArray(d?.direct) ? d.direct : []), ...(Array.isArray(d?.itineraries) ? d.itineraries : [])].slice(0, 30).map(planItin).filter(Boolean);
  // gleiche Verbindung nicht doppelt
  const seen = new Set();
  const uniq = itins.filter((it) => { const k = it.start + '|' + it.end + '|' + it.legs.map((l) => l.mode + l.name).join(','); if (seen.has(k)) return false; seen.add(k); return true; });
  uniq.sort((a, b2) => a.start - b2.start || a.end - b2.end);
  return { itins: uniq, earlier: str(d?.previousPageCursor), later: str(d?.nextPageCursor) };
}

/** Nächste Adresse zu einem Punkt (für lange gedrückte Punkte) – „Straße Nr, PLZ Ort“ oder '' */
export async function reverseAddress(lat, lon) {
  const d = await httpJson(`${TT}/reverse-geocode?place=${(+lat).toFixed(6)},${(+lon).toFixed(6)}&type=ADDRESS`);
  const x = (Array.isArray(d) ? d : []).find((a) => a && num(a.lat) != null && distM(lat, lon, a.lat, a.lon) < 150);
  if (!x) return '';
  const areas = Array.isArray(x.areas) ? x.areas : [];
  const city = str((areas.find((a) => a && a.default) || areas.filter((a) => a && a.adminLevel >= 6 && a.adminLevel <= 8).pop() || {}).name);
  return [str(x.name), [str(x.zip), city].filter(Boolean).join(' ')].filter(Boolean).join(', ').slice(0, 160);
}
