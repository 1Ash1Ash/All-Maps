// Quellen ohne Schlüssel (seit 1.69) für das, was früher einen brauchte. Wird erst geladen, wenn eine dieser Ebenen an ist:
// - Spritpreise in 84 deutschen Städten (InfraNode, Daten: Tankerkönig/MTS-K)
// - Verkehrslage: Stau auf den Autobahnen (Autobahn GmbH) und Straßen in Köln und Hamburg
// - Webcams: foto-webcam.eu, Straßenkameras in London (TfL), Finnland (Fintraffic) und Spanien (DGT)
// Gleiches Format wie connectors.js: { id, lat, lon, glyph, color, title, sub, badges, rows, links, src }

import { httpJson, httpJsonTwice, httpText, memo } from './net.js';
import { fetchAutobahn } from './connectors.js';
import { ROAD_BBOX } from './roadbbox.js';
import { parseEvent } from './traffic.js';
import { distM } from './sources.js';
import { oops } from './errlog.js';

const n = (v) => (v == null || v === '' ? null : Number.isFinite(+v) ? +v : null);
const s = (v, max = 160) => (v == null || typeof v === 'object' ? '' : String(v)).trim().slice(0, max);
const list = (v) => (Array.isArray(v) ? v : []);
const inBox = (b, lat, lon, pad = 0) => lat >= b.s - pad && lat <= b.n + pad && lon >= b.w - pad && lon <= b.e + pad;
const meets = (b, r) => !(r[0] > b.n || r[2] < b.s || r[1] > b.e || r[3] < b.w);   // r: [Süd, West, Nord, Ost]
const DT_FMT = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const T_FMT = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const show = (fmt, t) => (Math.abs(t) < 8e15 && t != null ? fmt.format(t) : '');

const cached = memo(80);
/** Höchstens max Aufgaben gleichzeitig; liefert { ok: [Ergebnis], bad: [Fehler] } */
async function pool(tasks, max) {
  const q = tasks.slice(), ok = [], bad = [];
  const run = async () => { for (let t; (t = q.shift());) try { ok.push(await t()); } catch (e) { oops(e); bad.push(e); } };
  await Promise.all(Array.from({ length: Math.min(max, tasks.length) }, run));
  return { ok, bad };
}

// ---------------------------------------------------------------------------
// Spritpreise. Die Quelle erlaubt Abrufe nur, wenn der Nutzer gerade etwas tut: kein Nachladen im Hintergrund, nichts auf dem
// Gerät speichern. auto = vom Zeitgeber aufgerufen → nur zeigen, was schon da ist.
const CITIES = 'berlin|Berlin|52.5200|13.4050;hamburg|Hamburg|53.5511|9.9937;muenchen|München|48.1374|11.5755;koeln|Köln|50.9375|6.9603;frankfurt-am-main|Frankfurt am Main|50.1109|8.6821;stuttgart|Stuttgart|48.7758|9.1829;duesseldorf|Düsseldorf|51.2277|6.7735;leipzig|Leipzig|51.3397|12.3731;dortmund|Dortmund|51.5136|7.4653;essen|Essen|51.4556|7.0116;bremen|Bremen|53.0793|8.8017;dresden|Dresden|51.0504|13.7373;hannover|Hannover|52.3759|9.7320;nuernberg|Nürnberg|49.4521|11.0767;duisburg|Duisburg|51.4344|6.7623;bochum|Bochum|51.4818|7.2162;wuppertal|Wuppertal|51.2562|7.1508;bielefeld|Bielefeld|52.0302|8.5325;bonn|Bonn|50.7374|7.0982;muenster|Münster|51.9607|7.6261;wiesbaden|Wiesbaden|50.0826|8.2400;kiel|Kiel|54.3233|10.1228;mainz|Mainz|49.9929|8.2473;magdeburg|Magdeburg|52.1205|11.6276;erfurt|Erfurt|50.9787|11.0328;potsdam|Potsdam|52.3906|13.0645;saarbruecken|Saarbrücken|49.2402|6.9969;schwerin|Schwerin|53.6355|11.4012;aachen|Aachen|50.7762|6.0838;augsburg|Augsburg|48.3689|10.8978;bergisch-gladbach|Bergisch Gladbach|50.9917|7.1367;bottrop|Bottrop|51.5232|6.9253;braunschweig|Braunschweig|52.2692|10.5211;bremerhaven|Bremerhaven|53.5500|8.5833;chemnitz|Chemnitz|50.8333|12.9167;cottbus|Cottbus|51.7608|14.3319;darmstadt|Darmstadt|49.8667|8.6500;erlangen|Erlangen|49.5925|11.0050;freiburg-im-breisgau|Freiburg im Breisgau|47.9950|7.8500;fuerth|Fürth|49.4783|10.9903;gelsenkirchen|Gelsenkirchen|51.5103|7.0942;goettingen|Göttingen|51.5339|9.9356;guetersloh|Gütersloh|51.9000|8.3833;hagen|Hagen|51.3594|7.4750;halle-saale|Halle (Saale)|51.4828|11.9697;hamm|Hamm|51.6814|7.8192;hanau|Hanau|50.1328|8.9169;heidelberg|Heidelberg|49.4122|8.7100;heilbronn|Heilbronn|49.1404|9.2180;herne|Herne|51.5426|7.2190;hildesheim|Hildesheim|52.1500|9.9500;ingolstadt|Ingolstadt|48.7631|11.4250;jena|Jena|50.9272|11.5864;kaiserslautern|Kaiserslautern|49.4447|7.7689;karlsruhe|Karlsruhe|49.0167|8.4000;kassel|Kassel|51.3158|9.4979;koblenz|Koblenz|50.3597|7.5978;krefeld|Krefeld|51.3333|6.5667;leverkusen|Leverkusen|51.0333|6.9833;ludwigshafen-am-rhein|Ludwigshafen am Rhein|49.4811|8.4353;luebeck|Lübeck|53.8697|10.6864;mannheim|Mannheim|49.4878|8.4661;moenchengladbach|Mönchengladbach|51.2000|6.4333;moers|Moers|51.4592|6.6197;muelheim-an-der-ruhr|Mülheim an der Ruhr|51.4275|6.8825;neuss|Neuss|51.2003|6.6939;oberhausen|Oberhausen|51.4699|6.8514;offenbach-am-main|Offenbach am Main|50.1000|8.7667;oldenburg|Oldenburg|53.1439|8.2139;osnabrueck|Osnabrück|52.2789|8.0431;paderborn|Paderborn|51.7167|8.7667;pforzheim|Pforzheim|48.8909|8.7030;recklinghausen|Recklinghausen|51.6167|7.2000;regensburg|Regensburg|49.0167|12.0833;remscheid|Remscheid|51.1799|7.1944;reutlingen|Reutlingen|48.4833|9.2167;rostock|Rostock|54.0833|12.1333;salzgitter|Salzgitter|52.1503|10.3593;siegen|Siegen|50.8756|8.0167;solingen|Solingen|51.1719|7.0847;trier|Trier|49.7557|6.6394;ulm|Ulm|48.3986|9.9911;wolfsburg|Wolfsburg|52.4231|10.7872;wuerzburg|Würzburg|49.7944|9.9294'
  .split(';').map((x) => { const [slug, name, lat, lon] = x.split('|'); return { slug, name, lat: +lat, lon: +lon }; });
const FUEL_R = 5000, FUEL_TTL = 10 * 60000;   // Umkreis je Stadt (m), so lange gilt eine Antwort
const euro = (v) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(3).replace('.', ',') + ' €' : '–');
export const cityAt = (lat, lon, pad = 0) => CITIES.find((c) => distM(c.lat, c.lon, lat, lon) <= FUEL_R + pad) || null;

export function cityStations(json, now = Date.now()) {
  const d = json?.data, p = d?.payload, at = Date.parse(d?.retrieved_at), old = Number.isFinite(at) && now - at > 45 * 60000, out = [];
  for (const x of list(p?.stations)) {
    const lat = n(x?.lat), lon = n(x?.lon), id = s(x?.station_id, 60); if (lat == null || lon == null || !id) continue;
    const open = x.is_open === true, pr = (v) => (n(v) > 0.3 ? n(v) : null), e5 = pr(x.e5), e10 = pr(x.e10), diesel = pr(x.diesel), when = show(DT_FMT, at);
    out.push({ id: 'tk:' + id, lat, lon, glyph: 'fuel', color: open ? '#16a34a' : '#64748b', dim: !open, title: s(x.brand) || s(x.name) || 'Tankstelle', sub: s(x.name), open, p: { e5, e10, diesel },
      badges: [{ cls: open ? 'open' : 'closed', text: open ? 'Geöffnet' : 'Geschlossen' }, { cls: 'neutral', text: `E10 ${euro(e10)}` }, { cls: 'neutral', text: `Diesel ${euro(diesel)}` },
        ...(old ? [{ cls: 'unknown', text: `Stand ${when}` }] : [])],
      rows: [['Super E5', euro(e5)], ['Super E10', euro(e10)], ['Diesel', euro(diesel)], ['Adresse', [`${s(x.street)} ${s(x.house_number, 20)}`.trim(), `${s(x.post_code, 10)} ${s(x.place)}`.trim()].filter(Boolean).join(', ')], ['Stand', when ? when + ' Uhr' : '']],
      src: 'Tankerkönig (MTS-K, CC BY 4.0) über InfraNode' });
  }
  const mean = (k) => (n(p?.['avg_' + k]) > 0.3 ? n(p['avg_' + k]) : null);
  return { items: out, avg: { e5: mean('e5'), e10: mean('e10'), diesel: mean('diesel') } };
}
const cityFuel = (c, auto) => (auto && !cached.has('fuel:' + c.slug) ? Promise.resolve({ items: [], avg: {} })
  : cached('fuel:' + c.slug, FUEL_TTL, async () => {
    const j = await httpJsonTwice(`https://infranode.dev/api/v1/cities/${c.slug}/fuel-prices`);
    if (!j?.data?.payload) throw new Error('Quelle liefert gerade keine Preise');
    return cityStations(j);
  }, { keep: auto, stale: 60 * 60000 }));   // Störung: der Stand von eben ist besser als nichts (die Uhrzeit steht dabei)
async function fuelOf(cities, auto) {
  const { ok, bad } = await pool(cities.map((c) => () => cityFuel(c, auto)), 3), by = new Map();
  for (const r of ok) for (const x of r.items) by.set(x.id, x);
  if (bad.length && !ok.length) throw bad[0];
  return { items: [...by.values()], failed: bad.length > 0 };
}
/** Preise im Ausschnitt: { items, failed, covered (Mitte liegt in einem der Umkreise) } */
export async function fuelIn(b, auto = false) {
  const c = { lat: (b.s + b.n) / 2, lon: (b.w + b.e) / 2 }, near = (x) => distM(x.lat, x.lon, Math.min(b.n, Math.max(b.s, x.lat)), Math.min(b.e, Math.max(b.w, x.lon)));
  const cities = CITIES.filter((x) => near(x) <= FUEL_R).sort((x, y) => distM(x.lat, x.lon, c.lat, c.lon) - distM(y.lat, y.lon, c.lat, c.lon)).slice(0, 6);
  const covered = !!cityAt(c.lat, c.lon); if (!cities.length) return { items: [], failed: false, covered };
  return { ...await fuelOf(cities, auto), covered };
}
/** Preise in den Städten an einer Strecke (Punkte etwa alle 5 km): { items, failed, gap (Strecke führt auch durch Gegenden ohne Preise) } */
export async function fuelNear(pts) {
  const cities = CITIES.map((c) => { const at = pts.findIndex((p) => distM(c.lat, c.lon, p.lat, p.lon) <= FUEL_R + 3000); return { ...c, at }; }).filter((c) => c.at >= 0).sort((a, b) => a.at - b.at).slice(0, 10);
  const gap = pts.some((p) => !cityAt(p.lat, p.lon, 3000)); if (!cities.length) return { items: [], failed: false, gap };
  return { ...await fuelOf(cities, false).catch(($e) => (oops($e), ({ items: [], failed: true }))), gap };
}
/** Mittlere Preise der nächsten Stadt: { name, d (Meter), avg: { e5, e10, diesel } } oder null */
export async function cityMean(lat, lon, max = 150000) {
  const c = CITIES.reduce((a, x) => { const d = distM(lat, lon, x.lat, x.lon); return !a || d < a.d ? { x, d } : a; }, null); if (!c || c.d > max) return null;
  return { name: c.x.name, d: c.d, avg: (await cityFuel(c.x, false)).avg };
}
export async function cityPrice(lat, lon, fuel) { const c = await cityMean(lat, lon), v = c?.avg[fuel]; return v ? { v, name: c.name } : null; }

// ---------------------------------------------------------------------------
// Verkehrslage: { items } mit flow (1 frei, 2 zähfließend, 3 Stau) und lines ([[lat, lon], …] je Teilstück) – gezeichnet werden nur Linien
const FLOW = { 1: ['Frei', '#16a34a', 'open'], 2: ['Zähfließend', '#f59e0b', 'neutral'], 3: ['Stau', '#dc2626', 'closed'] };
const KOELN = [50.82, 6.76, 51.09, 7.17], HAMBURG = [53.39, 9.72, 53.75, 10.33];
const flowItem = (id, flow, lines, o) => { const l = lines.reduce((a, x) => (x.length > a.length ? x : a), lines[0]), m = l[l.length >> 1];
  return { id, lat: m[0], lon: m[1], glyph: 'car', color: FLOW[flow][1], flow, lines, badges: [{ cls: FLOW[flow][2], text: FLOW[flow][0] }, ...(o.badges || [])], title: o.title, sub: o.sub, rows: o.rows || [], src: o.src }; };

/** Staumeldung einer Autobahn → Stufe: Stau oder stockend = 3, dicht oder zäh = 2, keine Staumeldung = 0 */
export function jamLevel(w) {
  const t = s(w?.abnormalTrafficType, 60), v = n(w?.averageSpeed), text = list(w?.description).join('\n');
  if (/STATIONARY|QUEU/.test(t) || (v != null && v > 0 && v < 30)) return 3;
  if (/SLOW|HEAVY/.test(t) || n(w?.delayTimeValue) > 0) return 2;
  return /\bStau\b|stockender Verkehr/i.test(text) ? 3 : /zähfließend|dichter Verkehr/i.test(text) ? 2 : 0;
}
async function motorwayJams(b, zoom, part) {
  if (zoom < 8) return { items: [], note: 'Verkehrsfluss: ab Zoomstufe 8' };
  const roads = Object.entries(ROAD_BBOX).filter(([, r]) => !r || meets(b, r)).map(([k]) => k);
  if (roads.length > 20) return { items: [], note: 'Verkehrsfluss: näher heranzoomen' };
  const by = new Map(), add = (road, warnings) => {
    for (const w of warnings) {
      const lv = jamLevel(w); if (!lv) continue;
      let e = null; try { e = parseEvent(w, 'warning', road); } catch ($e) { oops($e); /* fehlerhafte Meldung überspringen */ }
      if (!e || e.future || by.has(e.id) || !e.pts.some((p) => inBox(b, p[0], p[1], 0.05))) continue;
      by.set(e.id, flowItem('flow:' + e.id, lv, [e.pts], { title: `${road}: ${e.title || 'Stau'}`, sub: e.dir, badges: e.delay ? [{ cls: 'closed', text: `+${e.delay} min` }] : [],
        rows: [['Tempo', e.slow ? `etwa ${e.slow} km/h` : ''], ['Länge', e.len > 300 ? `${(e.len / 1000).toFixed(1).replace('.', ',')} km` : ''], ['Ursache', e.why], ['Seit', e.begin ? show(DT_FMT, e.begin) + ' Uhr' : '']], src: 'Autobahn GmbH des Bundes' }));
    }
    part?.(() => [...by.values()]);
  };
  const { ok, bad } = await pool(roads.map((r) => async () => add(r, await fetchAutobahn(r, 'warning'))), 4);
  if (bad.length && !ok.length) throw bad[0];
  return { items: [...by.values()], ...(bad.length ? { note: 'Verkehrsfluss: Ein Teil der Autobahnen ist gerade nicht abrufbar' } : {}) };
}
// Köln: auslastung ist eine Bitmaske – 0 frei, 1 zähfließend, 2 Stau, 16 Messstelle ohne Daten (nicht zeichnen), 32 Hinweis steht in „link“
export function koelnFlow(json) {
  const out = [];
  for (const f of list(json?.features)) {
    const a = f?.attributes || {}, v = n(a.auslastung), id = s(a.identifier, 40); if (v == null || v & 16 || !id) continue;
    const lines = list(f.geometry?.paths).map((p) => list(p).map((c) => [n(c?.[1]), n(c?.[0])]).filter((c) => c[0] != null && c[1] != null)).filter((p) => p.length > 1); if (!lines.length) continue;
    const m = /^(.+?) - (.+)$/.exec(s(a.name, 200)), hint = v & 32 ? s(a.link) : '';
    out.push(flowItem('flow:k' + id, v & 2 ? 3 : v & 1 ? 2 : 1, lines, { title: m ? m[1] : s(a.name) || 'Straße in Köln', sub: m ? m[2] : '', rows: [['Hinweis', hint]], src: 'Stadt Köln (dl-de/zero-2-0)' }));
  }
  return out;
}
// Hamburg: nur Mittelpunkte der Straßenstücke mit zähem Verkehr oder Stau. Bei einer Störung liefert die Quelle alte Daten weiter: dann nichts zeigen
export function hamburgFlow(json, now = Date.now()) {
  const at = Date.parse(json?.data?.observed_at); if (!(now - at < 25 * 60000)) return null;
  return list(json.data.payload?.measurements).map((m, i) => {
    const lat = n(m?.lat), lon = n(m?.lon), lv = m?.state === 'gestaut' ? 3 : m?.state === 'zäh' ? 2 : 0; if (!lv || lat == null || lon == null) return null;
    return { ...flowItem(`flow:h${lat.toFixed(5)},${lon.toFixed(5)},${i}`, lv, [[[lat, lon], [lat, lon]]], { title: s(m.road_class) || 'Straße in Hamburg', sub: 'Hamburg', rows: [['Stand', show(T_FMT, at) + ' Uhr']], src: 'Freie und Hansestadt Hamburg, BVM (dl-de/by-2-0) über InfraNode' }), lines: null, dot: true };
  }).filter(Boolean);
}
export async function loadFlow(b, zoom, part) {
  const got = [], note = [], jobs = [motorwayJams(b, zoom, (fn) => part?.(() => [...got, ...fn()])).then((r) => { got.push(...r.items); if (r.note) note.push(r.note); })];
  if (zoom >= 10 && meets(b, KOELN)) jobs.push(cached('koeln', 4 * 60000, async () => koelnFlow(await httpJson('https://www.stadt-koeln.de/externe-dienste/open-data/traffic.php'))).then((l) => { got.push(...l); }));
  if (zoom >= 10 && meets(b, HAMBURG)) jobs.push(cached('hamburg', 4 * 60000, () => httpJson('https://infranode.dev/api/v1/live/hamburg/traffic-situation')).then((j) => { const l = hamburgFlow(j); if (l) got.push(...l); else note.push('Verkehrsfluss: Hamburg meldet gerade keine aktuellen Daten'); }));
  const res = await Promise.allSettled(jobs), bad = res.find((r) => r.status === 'rejected');
  if (bad && !got.length && res.every((r) => r.status === 'rejected')) throw bad.reason;
  return { items: got, note: note[0] || (bad ? 'Verkehrsfluss: Eine Quelle antwortet gerade nicht' : got.length ? '' : 'Verkehrsfluss: Hier ist auf den Autobahnen gerade kein Stau gemeldet') };
}

// ---------------------------------------------------------------------------
// Webcams
const CAM = '#6d28d9', FW = 'https://www.foto-webcam.eu/', LONDON = [51.28, -0.52, 51.7, 0.34], FINLAND = [59.4, 19, 70.2, 31.7], SPAIN = [35.8, -9.4, 43.9, 4.4], ALPS = [35, 5, 55.6, 18];
const WIND = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'], windOf = (d) => WIND[Math.round((((d % 360) + 360) % 360) / 45) % 8];
/** Bilder dürfen frei eingebunden werden, wenn ein Tipp aufs Bild die Seite der Kamera öffnet (foto-webcam.eu, „Bilder verwenden“) */
export function fotoWebcams(json, now = Date.now()) {
  const out = [];
  for (const c of list(json?.cams)) {
    const lat = n(c?.latitude), lon = n(c?.longitude), link = s(c?.link, 200), img = s(c?.imgurl, 200), at = (n(c?.modtime) || 0) * 1000;
    // Fremde Kameras (partner) haben eigene Regeln: nur die auf foto-webcam.eu selbst
    if (lat == null || lon == null || c.partner || c.offline || c.hidden || !link.startsWith(FW) || !img.startsWith(FW)) continue;
    const dir = n(c.direction), fresh = now - at < 3 * 3600000;
    out.push({ id: 'fw:' + s(c.id, 60), lat, lon, glyph: 'webcam', color: CAM, title: s(c.title) || s(c.name), sub: 'Webcam', image: img, wide: true, play: 'Groß ansehen',
      badges: [{ cls: fresh ? 'open' : 'unknown', text: fresh ? 'Live' : `Bild von ${show(DT_FMT, at)}` }], links: [['Großes Bild und Archiv', link, 'view']],
      rows: [['Blick nach', dir != null ? windOf(dir) : ''], ['Höhe', n(c.elevation) > 0 ? `${Math.round(c.elevation)} m` : ''], ['Letztes Bild', at && !fresh ? show(DT_FMT, at) + ' Uhr' : '']], src: 'www.foto-webcam.eu', srcUrl: FW, live: fresh });
  }
  return out;
}
export function londonCams(json) {
  const out = [];
  for (const c of list(json)) {
    const lat = n(c?.lat), lon = n(c?.lon), p = Object.fromEntries(list(c?.additionalProperties).map((x) => [x?.key, s(x?.value, 300)])), ok = (u) => /^https:\/\/(s3-eu-west-1\.amazonaws\.com\/jamcams\.|([a-z0-9-]+\.)+tfl\.gov\.uk\/)/.test(u || '');
    if (lat == null || lon == null || p.available !== 'true' || !ok(p.imageUrl)) continue;
    out.push({ id: 'tfl:' + s(c.id, 60), lat, lon, glyph: 'webcam', color: CAM, title: s(c.commonName) || 'Straßenkamera', sub: 'Straßenkamera London', image: p.imageUrl, play: '▶ Video', badges: [{ cls: 'open', text: 'Live' }],
      links: ok(p.videoUrl) ? [['Kurzes Video', p.videoUrl, 'view']] : [], rows: [['Blick nach', p.view || '']], src: 'Powered by TfL Open Data', live: true });
  }
  return out;
}
export function finlandCams(json) {
  const out = [];
  for (const f of list(json?.features)) {
    const c = f?.geometry?.coordinates, lat = n(c?.[1]), lon = n(c?.[0]), p = f?.properties || {}, views = list(p.presets).filter((x) => x?.inCollection && /^C\d{5,9}$/.test(x.id)).map((x) => x.id);
    if (lat == null || lon == null || p.collectionStatus !== 'GATHERING' || !views.length) continue;
    const m = /^(vt|kt|st|yt)(\d+)_(.+)$/.exec(s(p.name)), name = (m ? m[3] : s(p.name)).replace(/_/g, ' ');
    out.push({ id: 'fi:' + s(p.id, 20), lat, lon, glyph: 'webcam', color: CAM, title: name || 'Straßenkamera', sub: 'Straßenkamera Finnland', images: views.slice(0, 4).map((v) => `https://weathercam.digitraffic.fi/${v}.jpg`),
      badges: [{ cls: 'open', text: 'Live' }], rows: [['Straße', m ? `Nummer ${+m[2]}` : '']], src: 'Fintraffic / digitraffic.fi (CC BY 4.0)', live: true });
  }
  return out;
}
const XML = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }, KLEIN = /^(de|del|la|las|el|los|y|e|i|a|o|da|do|d|l)$/;
// „CORUÑA, A“ → „A Coruña“, „SAN SEBASTIAN DE LOS REYES“ → „San Sebastian de los Reyes“; Namen in normaler Schrift bleiben
const ort = (v) => { const t = s(v, 60).replace(/^(.+), (A|O|LA|EL|LAS|LOS|ILLES|LES)$/i, '$2 $1'); return t !== t.toUpperCase() ? t : t.replace(/\p{L}+(?!\p{L}|-\d)/gu, (w, i) => { const k = w.toLowerCase(); return i && KLEIN.test(k) ? k : w[0] + k.slice(1); }); };
// Fahrtrichtung: „MEDIANA“ heißt nur, dass die Kamera auf dem Mittelstreifen steht
const RICHTUNG = { mediana: '', norte: 'Norden', sur: 'Süden', este: 'Osten', oeste: 'Westen', aeropuerto: 'Flughafen' }, ziel = (v) => { const t = ort(v); return t.length < 3 ? '' : RICHTUNG[t.toLowerCase()] ?? t; };
/** Liste der spanischen Verkehrsbehörde (DATEX II, rund 4 MB Text): gezielt nach den wenigen Feldern suchen, ein ganzer XML-Baum wäre auf dem Handy viel zu schwer */
export function spainCams(xml) {
  const out = [], at = (t, k) => { const m = new RegExp(`<(?:\\w+:)?${k}[^>]*>([^<]*)<`).exec(t); return m ? m[1].replace(/&(amp|lt|gt|quot|apos);/g, (_, x) => XML[x]).trim() : ''; };
  for (const d of String(xml ?? '').split(/<(?:\w+:)?device /).slice(1)) {
    const img = /https:\/\/etraffic\.dgt\.es\/camarasEtraffic\/(\d{1,9})\.jpg/.exec(d), lat = n(at(d, 'latitude')), lon = n(at(d, 'longitude')); if (!img || lat == null || lon == null || at(d, 'typeOfDevice') !== 'camera') continue;
    const road = s(at(d, 'roadName'), 30), km = n(at(d, 'kilometerPoint')), to = ziel(at(d, 'roadDestination')), prov = at(d, 'province').split('/')[0];
    out.push({ id: 'es:' + img[1], lat, lon, glyph: 'webcam', color: CAM, title: [road || 'Straßenkamera', km != null ? `km ${km.toLocaleString('de-DE', { maximumFractionDigits: 1 })}` : ''].filter(Boolean).join(', '), sub: 'Straßenkamera Spanien', image: img[0],
      badges: [{ cls: 'open', text: 'Live' }], rows: [['Fahrtrichtung', to], ['Provinz', ort(prov)]], src: 'Dirección General de Tráfico (DGT), CC BY', srcUrl: 'https://nap.dgt.es/', live: true });
  }
  return out;
}
// every: so oft gibt es ein neues Bild (Zeitstempel in der Adresse, sonst käme es aus dem Zwischenspeicher); ttl: so lange gilt die Liste der Kameras
const CAMS = [
  { key: 'fw', box: ALPS, zoom: 5, every: 600000, load: async () => fotoWebcams(await httpJson(FW + 'webcam/include/metadata.php')) },
  { key: 'tfl', box: LONDON, zoom: 9, every: 120000, load: async () => londonCams(await httpJson('https://api.tfl.gov.uk/Place/Type/JamCam')) },
  { key: 'fi', box: FINLAND, zoom: 7, every: 600000, load: async () => finlandCams(await httpJson('https://tie.digitraffic.fi/api/weathercam/v1/stations', { headers: { 'Digitraffic-User': 'All-Maps' } })) },
  { key: 'es', box: SPAIN, zoom: 7, every: 240000, ttl: 6 * 3600000, load: async () => spainCams(await httpText('https://nap.dgt.es/datex2/v3/dgt/DevicePublication/camaras_datex2_v37.xml', { timeoutMs: 45000 })) },
];
export async function openCams(b, zoom) {
  const use = CAMS.filter((c) => meets(b, c.box)), now = use.filter((c) => zoom >= c.zoom), res = await Promise.allSettled(now.map((c) => cached(c.key, c.ttl || 3600000, c.load)));
  const items = res.flatMap((r, i) => { if (r.status !== 'fulfilled') return []; const t = '?' + Math.floor(Date.now() / now[i].every);
    return r.value.filter((x) => inBox(b, x.lat, x.lon)).map((x) => ({ ...x, ...(x.image ? { image: x.image + t } : {}), ...(x.images ? { images: x.images.map((u) => u + t) } : {}) })); }), bad = res.find((r) => r.status === 'rejected');
  return { items, bad: bad?.reason || null, here: use.length > 0, closer: use.length > now.length };
}
