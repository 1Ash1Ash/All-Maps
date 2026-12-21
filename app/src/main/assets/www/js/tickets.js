// Fahrkarten zu Bus & Bahn: passender Link je Verkehrsmittel und Gegend.
// Fahrplandaten (GTFS) enthalten in Deutschland meist keinen Ticket-Link; deshalb:
// Deutschlandticket (Nah- und Regionalverkehr), Verkehrsverbund der Gegend, Fahrkarte bei bahn.de (von – nach),
// sonst die Links aus dem Fahrplan des Verkehrsunternehmens (v. a. im Ausland).

// Verkehrsverbünde: Kerngebiet als Kreis (Mitte, Radius km) – Kreise statt Rechtecken, damit es an Grenzen
// nicht zum falschen Verbund kommt; außerhalb gibt es nur Deutschlandticket bzw. bahn.de
const VERBUND = [
  ['HVV (Hamburg)', 'https://www.hvv.de', [[53.55, 10.0, 40]]],
  ['VBB (Berlin & Brandenburg)', 'https://www.vbb.de', [[52.52, 13.40, 45]]],
  ['MVV (München)', 'https://www.mvv-muenchen.de', [[48.14, 11.58, 40]]],
  ['VRS (Köln, Bonn)', 'https://www.vrs.de', [[50.94, 6.96, 25], [50.73, 7.10, 15]]],
  ['VRR (Rhein-Ruhr)', 'https://www.vrr.de', [[51.23, 6.78, 20], [51.46, 7.01, 20], [51.51, 7.47, 15], [51.43, 6.76, 12], [51.26, 7.15, 15]]],
  ['AVV (Aachen)', 'https://avv.de', [[50.78, 6.08, 15]]],
  ['RMV (Rhein-Main)', 'https://www.rmv.de', [[50.11, 8.68, 35], [50.03, 8.25, 12]]],
  ['VVS (Stuttgart)', 'https://www.vvs.de', [[48.78, 9.18, 30]]],
  ['KVV (Karlsruhe)', 'https://www.kvv.de', [[49.01, 8.40, 20]]],
  ['VRN (Rhein-Neckar)', 'https://www.vrn.de', [[49.49, 8.47, 25]]],
  ['RVF (Freiburg)', 'https://www.rvf.de', [[47.99, 7.85, 30]]],
  ['VVO (Dresden)', 'https://www.vvo-online.de', [[51.05, 13.74, 30]]],
  ['MDV (Leipzig, Halle)', 'https://www.mdv.de', [[51.34, 12.37, 25], [51.48, 11.97, 15]]],
  ['VGN (Nürnberg)', 'https://www.vgn.de', [[49.45, 11.08, 35]]],
  ['GVH (Hannover)', 'https://www.gvh.de', [[52.37, 9.73, 20]]],
  ['VBN (Bremen)', 'https://www.vbn.de', [[53.08, 8.80, 30]]],
  ['Wiener Linien (Wien)', 'https://www.wienerlinien.at', [[48.21, 16.37, 20]]],
];
function km(a, b, c, d) { const r = Math.PI / 180, x = (d - b) * r * Math.cos(((a + c) / 2) * r), y = (c - a) * r; return 6371 * Math.hypot(x, y); }
/** Nächster Verkehrsverbund, in dessen Kerngebiet der Punkt liegt */
export function verbundAt(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  let best = null, bd = Infinity;
  for (const v of VERBUND) for (const [a, b, r] of v[2]) { const d = km(lat, lon, a, b); if (d <= r && d < bd) { bd = d; best = v; } }
  return best;
}
const LOCAL = new Set(['TRAM', 'BUS', 'SUBWAY', 'METRO', 'SUBURBAN', 'REGIONAL_RAIL', 'REGIONAL_FAST_RAIL', 'FERRY', 'FUNICULAR', 'AERIAL_LIFT']);
const LONG = new Set(['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL']);
const RAIL = new Set(['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL', 'REGIONAL_RAIL', 'REGIONAL_FAST_RAIL', 'SUBURBAN', 'RAIL']);
const https = (u) => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : '');

/** Land aus der Fahrplan-Kennung (z. B. „de-DELFI_…“) */
export function countryOf(id) { const m = /(?:^|_)([a-z]{2})-[A-Za-z]/.exec(String(id || '')); return m ? m[1] : ''; }

const pad = (n) => String(n).padStart(2, '0');
// Halt für bahn.de im üblichen Format „A=1@O=Name@X=…@Y=…@L=EVA@“ – nur damit wird die Suche gleich ausgefüllt
const hafasId = (s) => `A=1@O=${s.name}@X=${Math.round(s.lon * 1e6)}@Y=${Math.round(s.lat * 1e6)}@U=80@L=${s.eva}@`;
function bahnLink(from, to, when) {
  const e = encodeURIComponent;
  let q = `sts=true&so=${e(from.name)}&zo=${e(to.name)}&kl=2&hza=D`;
  if (from.eva && to.eva) q += `&soid=${e(hafasId(from))}&zoid=${e(hafasId(to))}`;
  const d = when ? new Date(when) : null;   // Ortszeit, wie auf bahn.de eingegeben
  if (d && !isNaN(d)) q += `&hd=${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
  return `https://www.bahn.de/buchung/fahrplan/suche#${q}`;
}

/**
 * Ticket-Möglichkeiten.
 * t: { mode, agency, agencyUrl, fareUrl, routeUrl, id (tripId/routeId), lat, lon, from, to, when }
 *   from/to: { name, lat, lon, eva? } – mit EVA-Nummer (DB-Bahnhof) wird die Suche auf bahn.de gleich ausgefüllt
 * → [{ label, sub, url }]
 */
export function ticketOptions(t) {
  const out = [];
  const vb = verbundAt(t.lat, t.lon);
  const cc = countryOf(t.id) || (vb ? (vb[1].endsWith('.at') ? 'at' : 'de') : '');
  const mode = String(t.mode || '');
  const fare = https(t.fareUrl), agUrl = https(t.agencyUrl), route = https(t.routeUrl);
  if (fare) out.push({ label: `Fahrkarten: ${t.agency || 'Verkehrsunternehmen'}`, sub: 'Tarife und Tickets laut Fahrplan', url: fare });
  if (/flix/i.test(t.agency || '')) out.push({ label: mode === 'COACH' || mode === 'BUS' ? 'FlixBus-Ticket' : 'FlixTrain-Ticket', sub: 'Nur bei Flix buchbar, Deutschlandticket gilt nicht', url: mode === 'COACH' || mode === 'BUS' ? 'https://www.flixbus.de' : 'https://www.flixtrain.de' });
  if (cc === 'de') {
    if (LOCAL.has(mode) && !/flix/i.test(t.agency || '')) out.push({ label: 'Deutschlandticket gilt', sub: 'In Bus, Tram, U-/S-Bahn und Regionalzügen in ganz Deutschland (Monatsabo)', url: 'https://deutschlandticket.de' });
    if (LONG.has(mode)) out.push({ label: 'Fernverkehr: eigene Fahrkarte nötig', sub: 'ICE/IC/EC/Nachtzug – das Deutschlandticket gilt hier nicht', url: '' });
    const v = vb;
    if (v && !LONG.has(mode) && mode !== 'COACH') out.push({ label: `Einzelfahrt: ${v[0]}`, sub: 'Tarife, Tickets und App des Verkehrsverbunds', url: v[1] });
    if (t.from?.name && t.to?.name && t.from.name !== t.to.name && (RAIL.has(mode) || !v) && !/flix/i.test(t.agency || '')) {
      const pre = !!(t.from.eva && t.to.eva);
      out.push({ label: pre ? 'Fahrkarte bei bahn.de' : 'Verbindung bei bahn.de suchen', sub: `${t.from.name} → ${t.to.name}${LONG.has(mode) ? '' : ' · auch Nahverkehrs-Tickets'}`, url: bahnLink(t.from, t.to, t.when) });
    }
  } else {
    if (cc === 'ch') out.push({ label: 'Fahrkarte bei SBB', sub: 'Gilt für Bahn, Bus und Tram in der ganzen Schweiz', url: 'https://www.sbb.ch' });
    if (cc === 'at') { const v = vb; if (v) out.push({ label: `Einzelfahrt: ${v[0]}`, sub: 'Tarife und Tickets', url: v[1] }); if (RAIL.has(mode)) out.push({ label: 'Fahrkarte bei ÖBB', sub: 'Bahn in Österreich', url: 'https://www.oebb.at' }); }
  }
  if (!fare && agUrl && !out.some((o) => o.url === agUrl)) out.push({ label: `Website: ${t.agency || 'Verkehrsunternehmen'}`, sub: 'Tarife und Tickets', url: agUrl });
  if (route && !out.some((o) => o.url === route)) out.push({ label: 'Infos zur Linie', sub: '', url: route });
  return out.slice(0, 5);
}
