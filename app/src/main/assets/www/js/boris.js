// Bodenrichtwerte (BORIS) der Bundesländer: Grundstückswerte in €/m² als Kartenebene.
// Das bundesweite BORIS-D lässt nur die eigene Webseite zu – deshalb direkt die offenen Dienste der Länder
// (WMS-Kartenbilder, Antippen per GetFeatureInfo). Nur Länder, deren Dienste frei und kostenlos nutzbar sind.
// Bayern, Baden-Württemberg, Saarland, Schleswig-Holstein: keine offenen Dienste; Bremen, Rheinland-Pfalz,
// Sachsen-Anhalt: noch nicht eingebunden.

import { httpText } from './net.js';
import { oops } from './errlog.js';

export const BORIS_MIN_ZOOM = 12;

// Gebiet je Land grob als Rechteck (s, w, n, e) – nur um unnötige Anfragen außerhalb zu vermeiden.
// Reihenfolge = Abfragereihenfolge beim Antippen (Stadtstaaten vor dem umgebenden Land).
export const BORIS_STATES = [
  { id: 'BE', name: 'Berlin', box: [52.33, 13.08, 52.68, 13.77],
    url: 'https://gdi.berlin.de/services/wms/brw2026', layers: 'brw2026', info: 'text/plain', parse: 'kv',
    // Das Berliner Kartenbild ist eine gescannte, deckende Karte – stattdessen Zonen als Vektordaten selbst zeichnen
    vector: 'https://gdi.berlin.de/services/wfs/brw2026', vectorType: 'brw2026:brw2026_vector',
    lic: '© Geoportal Berlin / Bodenrichtwerte, dl-de/zero-2-0', portal: 'https://fbinter.stadt-berlin.de/boris/' },
  { id: 'HH', name: 'Hamburg', box: [53.39, 9.72, 53.75, 10.33],
    url: 'https://geodienste.hamburg.de/HH_WMS_Bodenrichtwerte', layers: 'lgv_brw_zonen_2026', wfs: 'https://geodienste.hamburg.de/HH_WFS_Bodenrichtwerte', year: 2026,
    lic: 'Freie und Hansestadt Hamburg, Landesbetrieb Geoinformation und Vermessung, dl-de/by-2-0', portal: 'https://geoportal-hamburg.de/boris/' },
  { id: 'BB', name: 'Brandenburg', box: [51.35, 11.26, 53.56, 14.77],
    url: 'https://isk.geobasis-bb.de/ows/boris_wms', layers: 'bbv_pg_zobau_2026,bbv_pg_zolf_2026', info: 'text/html;vendorStyle=lgb', parse: 'html',
    lic: '© GeoBasis-DE/LGB, dl-de/by-2-0', portal: 'https://www.boris-brandenburg.de/boris-bb/' },
  { id: 'MV', name: 'Mecklenburg-Vorpommern', box: [53.10, 10.59, 54.69, 14.42],
    url: 'https://www.geodaten-mv.de/dienste/bodenrichtwerte_wms', layers: 'bodenrichtwerte', info: 'text/plain', parse: 'kv',
    lic: '© GeoBasis-DE/M-V 2026, CC BY 4.0', portal: 'https://www.geoportal-mv.de/bodenrichtwerte/' },
  { id: 'NI', name: 'Niedersachsen', box: [51.29, 6.65, 53.90, 11.60],
    url: 'https://opendata.lgln.niedersachsen.de/doorman/noauth/boris_wms', layers: 'Bauland,Landwirtschaft', info: 'text/xml;subtype=gml/3.2.1', parse: 'gml',
    lic: '© LGLN, dl-de/by-2-0', portal: 'https://immobilienmarkt.niedersachsen.de/bodenrichtwerte' },
  { id: 'NW', name: 'Nordrhein-Westfalen', box: [50.32, 5.86, 52.53, 9.46],
    url: 'https://www.wms.nrw.de/boris/wms_nw_brw', layers: '20,21,17,18,14,15,11,12,8,9,5,6,2,3', query: '20,17,14,11,8,5,2', info: 'text/plain', parse: 'nw',
    lic: '© Gutachterausschüsse NRW, dl-de/zero-2-0', portal: 'https://www.boris.nrw.de' },
  { id: 'HE', name: 'Hessen', box: [49.39, 7.77, 51.66, 10.24],
    url: 'https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-maps.ows', layers: 'hboris_zonen_t,hboris_label', query: 'hboris_feature', info: 'text/plain', parse: 'kv',
    lic: '© HVBG Hessen, Bodenrichtwerte (frei nutzbar)', portal: 'https://www.boris.hessen.de/' },
  { id: 'TH', name: 'Thüringen', box: [50.20, 9.87, 51.65, 12.66],
    url: 'https://www.geoproxy.geoportal-th.de/geoproxy/services/boris/boris_wms', layers: 'BODENRICHTWERTZONE_aktuell,BODENRICHTWERTZONE_aktuell_PTO', query: 'BODENRICHTWERTZONE_aktuell', info: 'text/plain', parse: 'th',
    lic: '© GDI-Th, CC BY 4.0', portal: 'https://www.bodenrichtwerte-th.de/' },
  { id: 'SN', name: 'Sachsen', box: [50.17, 11.87, 51.69, 15.04],
    url: 'https://www.landesvermessung.sachsen.de/fp/httpproxy/svcdep/wms/boris_aktuell', layers: 'brw_akt', info: 'text/plain', parse: 'kv',
    lic: '© GeoSN, Gutachterausschüsse Sachsen (erlaubnis- und gebührenfrei)', portal: 'https://www.boris.sachsen.de/' },
];

const inBox = (s, lat, lon) => lat >= s.box[0] && lat <= s.box[2] && lon >= s.box[1] && lon <= s.box[3];
export const statesAt = (lat, lon) => BORIS_STATES.filter((s) => inBox(s, lat, lon));
export const statesIn = (b) => BORIS_STATES.filter((s) => !(b.n < s.box[0] || b.s > s.box[2] || b.e < s.box[1] || b.w > s.box[3]));

// Zonen als Vektordaten (nur Berlin): [{ rings: [[[lat, lon], …]], value, use }]
export const VECTOR_MIN_ZOOM = 14;
export async function vectorZones(s, b) {
  const q = new URLSearchParams({ SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: s.vectorType, COUNT: '400',
    OUTPUTFORMAT: 'application/json', SRSNAME: 'EPSG:4326', BBOX: `${b.s},${b.w},${b.n},${b.e},urn:ogc:def:crs:EPSG::4326` });
  const j = JSON.parse(await httpText(s.vector + '?' + q, { timeoutMs: 25000 }));
  const out = [];
  for (const f of arr(j?.features)) {
    const g = f?.geometry, p = f?.properties || {};
    const polys = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
    const value = n(p.brw);
    if (value == null) continue;
    for (const poly of arr(polys)) {
      const rings = arr(poly).map((r) => arr(r).filter((c) => Number.isFinite(c?.[0]) && Number.isFinite(c[1])).map(([x, y]) => [y, x])).filter((r) => r.length > 2);
      if (rings.length) out.push({ id: f.id, rings, value, use: clean(p.nutzung) });
    }
  }
  return out;
}

// Kartenebene: je Land ein WMS (512er-Kacheln = ein Viertel der Anfragen), nur innerhalb des Landes
export function borisLayers(L) {
  return BORIS_STATES.map((s) => s.vector ? null : L.tileLayer.wms(s.url, {
    layers: s.layers, styles: '', format: 'image/png', transparent: true, version: '1.3.0',
    tileSize: 512, minZoom: BORIS_MIN_ZOOM, maxZoom: 20, opacity: 0.72, zIndex: 4, updateWhenIdle: true, keepBuffer: 1,
    bounds: L.latLngBounds([s.box[0], s.box[1]], [s.box[2], s.box[3]]), className: 'boris-tiles',
    attribution: 'Bodenrichtwerte: ' + s.lic,
  }));
}

// --- Abfrage beim Antippen ------------------------------------------------------------
const merc = (lat, lon) => [lon * 20037508.34 / 180, Math.log(Math.tan((90 + lat) * Math.PI / 360)) * 20037508.34 / Math.PI];
const arr = (v) => (Array.isArray(v) ? v : []);
const n = (v) => { const x = parseFloat(String(v ?? '').replace(/\s*EUR.*$/i, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
const clean = (v) => { const t = String(v ?? '').trim(); return t && t !== '-' && t !== 'null' && t !== 'Null' ? t : ''; };
const dateDe = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? `${m[3]}.${m[2]}.${m[1]}` : clean(v); };

// Abkürzungen der Bodenrichtwertrichtlinie (Art der Nutzung, Entwicklungszustand)
const USE = { W: 'Wohnbaufläche', WS: 'Kleinsiedlungsgebiet', WR: 'reines Wohngebiet', WA: 'allgemeines Wohngebiet', WB: 'besonderes Wohngebiet',
  M: 'gemischte Baufläche', MD: 'Dorfgebiet', MDW: 'dörfliches Wohngebiet', MI: 'Mischgebiet', MU: 'urbanes Gebiet', MK: 'Kerngebiet',
  G: 'gewerbliche Baufläche', GE: 'Gewerbegebiet', GI: 'Industriegebiet', S: 'Sonderbaufläche', SE: 'Sondergebiet Erholung', SO: 'Sondergebiet',
  LW: 'Landwirtschaft', A: 'Acker', GR: 'Grünland', EGA: 'Erwerbsgartenbau', F: 'Forst', SF: 'sonstige Fläche', GEM: 'Gemeinbedarf', KGA: 'Kleingarten' };
const DEV = { B: 'baureifes Land', R: 'Rohbauland', E: 'Bauerwartungsland', LF: 'Land- oder Forstwirtschaft', SF: 'sonstige Fläche',
  1000: 'baureifes Land', 2000: 'Rohbauland', 3000: 'Bauerwartungsland', 4000: 'Land- oder Forstwirtschaft', 5000: 'sonstige Fläche' };
const EXT = { EFH: 'Ein- und Zweifamilienhäuser', ZFH: 'Zweifamilienhäuser', MFH: 'Mehrfamilienhäuser', WGH: 'Wohn- und Geschäftshäuser',
  GH: 'Geschäftshäuser', BGH: 'Büro- und Geschäftshäuser', BH: 'Bürohäuser', LAD: 'Läden', EKZ: 'Einkaufszentren', FMZ: 'Fachmarktzentren',
  PL: 'Produktion und Logistik', WO: 'Wochenendhäuser', FEH: 'Ferienhäuser', ASB: 'bebaute Flächen im Außenbereich', KGA: 'Kleingärten' };
const extText = (c) => { const k = clean(c); return k ? (EXT[k] ? `${EXT[k]} (${k})` : k) : ''; };
const useText = (c) => { const k = clean(c); return k ? (USE[k] ? `${USE[k]} (${k})` : k) : ''; };

function entry(o) {
  const value = n(o.value);
  if (value == null) return null;
  return { value, use: clean(o.use), zone: clean(o.zone), date: dateDe(o.date), dev: clean(o.dev), place: clean(o.place),
    ga: clean(o.ga), extra: (o.extra || []).filter(([, v]) => clean(v)), doc: clean(o.doc) };
}

// „schluessel = 'wert'“ bzw. „schluessel = wert“ (MapServer, GeoServer); mehrere Objekte nacheinander
function parseKv(text) {
  const out = [];
  for (const chunk of text.split(/Feature \d+:|-{10,}/)) {
    const o = {};
    for (const m of chunk.matchAll(/^\s*([A-Za-z_][\w]*)\s*=\s*'?(.*?)'?\s*$/gm)) o[m[1].toLowerCase()] = m[2];
    if (Object.keys(o).length) out.push(o);
  }
  return out.map((o) => entry({
    value: o.brw ?? o.brwkon ?? o.bodenrichtwert_text ?? o.bodenrichtwert,
    use: o.nutzung_text ? o.nutzung_text + (o.ergaenzendenutzung_text ? ' – ' + o.ergaenzendenutzung_text : '')
      : o.nuta_klart ?? (o.class ? o.class.trim() + (o.anukuerzel ? ` (${o.anukuerzel})` : '') : o.nutzung),
    zone: o.otn ?? o.bezirk ?? '', place: o.gena ?? '',
    date: o.stichtag_txt ?? o.stag ?? o.stichtag, dev: o.entwicklungszustand_text ?? o.entw_klart ?? DEV[o.ewzkuerzel] ?? '',
    ga: o.ga_post_name ?? o.gabe ?? o.gas_name ?? '',
    extra: [['Beitragszustand', o.brz_text ?? o.beit_klart ?? o.beitragszustand ?? o.bazkuerzel], ['Geschossflächenzahl', o.wrgeschossflaechenzahl_text || o.wgfz || o.gfz || o.wgfkon],
      ['Geschosse', o.geschosszahl], ['Verfahren', o.verf_klart ?? o.verfahrensart]],
    doc: o.lumnum && /^https:/.test(o.lumnum) ? o.lumnum : (o.umrechnungstabellen ? 'https://' + o.umrechnungstabellen.replace(/^https?:\/\//, '') : ''),
  })).filter(Boolean);
}
// Thüringen: „$#$SCHLUESSEL=wert“, Objekte durch „_featuremember_“ getrennt
function parseTh(text) {
  return text.split('_featuremember_').slice(1).map((c) => {
    const o = {}; for (const m of c.matchAll(/\$#\$(\w+)=([^$]*)/g)) o[m[1]] = m[2].trim();
    return entry({ value: o.BODENRICHTWERT, use: o.NUTZUNG_ART + (o.NUTZUNG_ERGAENZUNG ? ' – ' + o.NUTZUNG_ERGAENZUNG : ''), zone: o.BODENRICHTWERTZONENAME,
      place: o.GEMEINDENAME, date: o.STICHTAG, dev: o.ENTWICKLUNGSZUSTAND, ga: o.GUTACHTERAUSSCHUSSBEZEICHNUNG,
      extra: [['Beitragszustand', o.BEITRAGSRECHTLICHERZUSTAND]] });
  }).filter(Boolean);
}
// NRW (ArcGIS): je Ebene „@name“ mit den Feldnamen, danach die Werte – alles mit „;“ getrennt.
// Freitextfelder enthalten Zeilenumbrüche, deshalb nach Anzahl der Felder statt nach Zeilen trennen.
function parseNw(text) {
  const out = [];
  for (const block of text.split(/^@/m).slice(1)) {
    // Feldnamen und Werte stehen hintereinander: Feldnamen enden mit SHAPE_Area (sonst: erstes Feld, das kein Name ist)
    const tok = block.replace(/\r?\n/g, ' ').split(';');
    tok[0] = tok[0].replace(/^brw_[a-z_]+/, ''); // Ebenenname klebt am ersten Feldnamen
    let h = tok.findIndex((t) => /^SHAPE_Area$/i.test(t.trim())) + 1;
    if (!h) h = tok.findIndex((t, k) => k > 0 && !/^[A-Za-z][A-Za-z0-9_]*$/.test(t));
    if (h <= 0) continue;
    const head = tok.slice(0, h), vals = tok.slice(h);
    for (let i = 0; i + head.length <= vals.length; i += head.length) {
      const o = Object.fromEntries(head.map((h, k) => [h, (vals[i + k] || '').trim()]));
      out.push(entry({ value: o.BRW, use: useText(o.NUTA) + (clean(o.ERGNUTA) ? ' – ' + extText(o.ERGNUTA) : ''), zone: o.ORTST, place: o.GENA, date: o.STAG,
        dev: DEV[clean(o.ENTW)] || o.ENTW, ga: o.GABE, extra: [['Geschossflächenzahl', o.GFZ], ['Geschosse', o.GEZ], ['Bauweise', o.BAUW]],
        doc: /^https:/.test(o.UDOK_URL || '') ? o.UDOK_URL : '' }));
    }
  }
  return out.filter(Boolean);
}
// Brandenburg: lesbare Tabelle (Bezeichnung | Wert) je Bodenrichtwert; wird nur ausgelesen, nie angezeigt
function parseHtml(text) {
  let doc; try { doc = new DOMParser().parseFromString(text, 'text/html'); } catch ($e) { oops($e); return []; }
  const boxes = [...doc.querySelectorAll('.brw-container')];
  return (boxes.length ? boxes : [doc.body]).map((box) => {
    const o = {};
    for (const tr of box.querySelectorAll('tr')) {
      const td = tr.querySelectorAll('td, th');
      if (td.length >= 2) { const k = td[0].textContent.trim(), v = td[1].textContent.trim(); if (k && !(k in o) && !/^nicht vorhanden/i.test(v)) o[k] = v; }
    }
    const ext = o['Ergänzung zur Art der Nutzung'];
    return entry({ value: (o.Bodenrichtwert || '').replace(/\s*€.*$/, ''), use: (o['Art der Nutzung'] || '') + (ext ? ' – ' + ext : ''), zone: o.Zonenname,
      place: [o.Gemeinde, o.Ortsteil].filter(Boolean).join(', '), date: o.Stichtag, dev: o.Entwicklungszustand, ga: o['Gutachterausschuss'],
      extra: [['Beitragszustand', o['Beitragsrechtlicher Zustand']], ['Geschossflächenzahl', o['Geschossflächenzahl'] || o['Wertrelevante Geschossflächenzahl']]] });
  }).filter(Boolean);
}
// Niedersachsen: GML nach AdV-Standard (VBORIS)
function parseGml(text) {
  let doc; try { doc = new DOMParser().parseFromString(text, 'application/xml'); } catch ($e) { oops($e); return []; }
  const out = [];
  for (const fm of doc.getElementsByTagNameNS('*', 'featureMember')) {
    const f = {}, all = fm.getElementsByTagNameNS('*', '*');
    for (const el of all) if (!el.children.length && el.textContent.trim() && !(el.localName in f)) f[el.localName] = el.textContent.trim();
    const g = fm.getElementsByTagNameNS('*', 'gemeinde')[0], gName = g ? g.getElementsByTagNameNS('*', 'name')[0]?.textContent : '';
    const ga = fm.getElementsByTagNameNS('*', 'gutachterausschuss')[0], gaName = ga ? ga.getElementsByTagNameNS('*', 'bezeichnung')[0]?.textContent : '';
    out.push(entry({ value: f.bodenrichtwert, use: useText(f.art), zone: f.bodenrichtwertzoneName, place: gName, date: f.stichtag,
      dev: DEV[f.entwicklungszustand] || f.entwicklungszustand, ga: gaName, extra: [['Geschossflächenzahl', f.geschossflaechenzahl || f.wertrelevanteGeschossflaechenzahl]] }));
  }
  return out.filter(Boolean);
}
// Hamburg: Werte nur im WFS (je Nutzungsart ein Objekt), Zone über ein winziges Rechteck um den Punkt
async function queryHamburg(s, lat, lon) {
  const d = 0.00001;
  const filter = `<fes:Filter xmlns:fes="http://www.opengis.net/fes/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:app="http://www.deegree.org/app"><fes:And><fes:BBOX><fes:ValueReference>app:geom_zone</fes:ValueReference><gml:Envelope srsName="urn:ogc:def:crs:EPSG::4326"><gml:lowerCorner>${lat - d} ${lon - d}</gml:lowerCorner><gml:upperCorner>${lat + d} ${lon + d}</gml:upperCorner></gml:Envelope></fes:BBOX><fes:PropertyIsEqualTo><fes:ValueReference>app:jahrgang</fes:ValueReference><fes:Literal>${s.year}</fes:Literal></fes:PropertyIsEqualTo></fes:And></fes:Filter>`;
  const q = new URLSearchParams({ SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'app:lgv_brw_zoniert_alle', COUNT: '24', FILTER: filter, NAMESPACES: 'xmlns(app,http://www.deegree.org/app)' });
  const text = await httpText(s.wfs + '?' + q, { timeoutMs: 20000 });
  const doc = new DOMParser().parseFromString(text, 'application/xml'), out = [], seen = new Set();
  let zone0 = null;
  for (const m of doc.getElementsByTagNameNS('*', 'lgv_brw_zoniert_alle')) {
    const g = (k) => m.getElementsByTagNameNS('*', k)[0]?.textContent || '';
    const zone = g('richtwertnummer').slice(3); // Richtwertnummer = 3 Ziffern Nutzung + Zonennummer
    if (zone0 == null) zone0 = zone;
    if (zone !== zone0 || seen.has(g('nutzung_kombiniert'))) continue; // nur die erste Zone, jede Nutzung einmal
    seen.add(g('nutzung_kombiniert'));
    out.push(entry({ value: g('richtwert_euro'), use: g('nutzung_kombiniert'), zone: [g('stadtteil'), g('strassenname')].filter(Boolean).join(', '),
      place: 'Hamburg', date: `01.01.${g('jahrgang')}`, dev: g('entwicklungszustand').replace(/^[A-Z]+\s/, ''),
      extra: [['Normgrundstück', g('grdstk_flaeche') ? g('grdstk_flaeche') + ' m²' : ''], ['Beitragszustand', g('beitragszustand')]] }));
  }
  return out.filter(Boolean);
}

async function queryWms(s, lat, lon, zoom) {
  const res = 156543.03392804097 / 2 ** zoom * 4, [x, y] = merc(lat, lon); // ±4 Bildpunkte Toleranz
  const q = new URLSearchParams({ SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetFeatureInfo', LAYERS: s.query || s.layers, QUERY_LAYERS: s.query || s.layers,
    STYLES: '', CRS: 'EPSG:3857', BBOX: [x - res * 50, y - res * 50, x + res * 50, y + res * 50].join(','), WIDTH: '101', HEIGHT: '101', I: '50', J: '50',
    INFO_FORMAT: s.info, FEATURE_COUNT: '8', FORMAT: 'image/png' });
  const text = await httpText(s.url + (s.url.includes('?') ? '&' : '?') + q, { timeoutMs: 20000 });
  if (/ServiceException/.test(text.slice(0, 600))) throw new Error('Dienst meldet einen Fehler');
  return { kv: parseKv, th: parseTh, nw: parseNw, gml: parseGml, html: parseHtml }[s.parse](text);
}

// Liefert { state, entries } für das erste Land mit Werten an dieser Stelle
export async function borisAt(lat, lon, zoom) {
  const cands = statesAt(lat, lon);
  if (!cands.length) return { state: null, entries: [] };
  let lastErr = null;
  for (const s of cands) {
    try {
      const entries = s.wfs ? await queryHamburg(s, lat, lon) : await queryWms(s, lat, lon, Math.max(zoom, BORIS_MIN_ZOOM));
      // gleiche Zone über mehrere Ebenen doppelt → zusammenfassen
      const uniq = [], k = new Set();
      for (const e of entries) { const id = [e.value, e.use, e.zone].join('|'); if (!k.has(id)) { k.add(id); uniq.push(e); } }
      uniq.sort((a, b) => b.value - a.value); // Bauland vor Acker/Wald
      if (uniq.length) return { state: s, entries: uniq.slice(0, 12) };
    } catch (e) { oops(e); lastErr = e; }
  }
  if (lastErr && cands.length === 1) throw lastErr;
  return { state: cands[0], entries: [] };
}
