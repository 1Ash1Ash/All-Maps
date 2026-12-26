// Werkzeuge für Assistenten-Apps, die nur Auskunft geben: suchen, Umgebung, Route planen, Abfahrten, Standort, eigene Orte.
// Ohne Oberfläche: läuft in der unsichtbaren Seite assist.html (assisthost.js), auch wenn die Karte geschlossen ist.
// Liste mit Beschreibungen: assist/tools.json, wer was darf: Assist.kt. env = { place: Standort und eigene Orte erlaubt, me: Position }
import { settings } from './settings.js';
import { BASES, baseOf } from './bases.js';
import { matchCategory, norm, pinMatches } from './search.js';
import { describe, fromNom, fromPhoton, fromTT, parseCoords, parsePlus, rank, splitIn } from './finder.js';
import { tidy } from './ptrank.js';
import { distM, fetchDepartures, fetchOsmTags, fetchPlan, geocodeTT, modeInfo, reverseAddress, searchCategory, searchPlaces as nominatim } from './sources.js';
import { photon } from './sharing.js';
import { loadHours, status } from './hours.js';
import { effective, fetchRoutes, withTraffic } from './car.js';
import { oops } from './errlog.js';

const OSM = '© OpenStreetMap-Mitwirkende (ODbL)', TT = `Transitous, ${OSM}`;
export const fail = (code, message) => Object.assign(new Error(message), { code });
const NO_PLACE = 'Dafür bitte Koordinaten oder einen Ort angeben, oder in All-Maps „Standort und eigene Orte“ erlauben.';
const S = () => settings.get(), str = (v) => (typeof v === 'string' ? v.trim().slice(0, 200) : ''), r5 = (v) => +(+v).toFixed(5);
const int = (v, d, lo, hi) => { const n = v == null || v === '' ? NaN : Math.round(+v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
/** Kleine KI-Modelle schicken Wahrheitswerte und Zahlen gern als Text */
export const yes = (v) => v === true || v === 1 || /^(true|1|ja|yes)$/i.test(String(v ?? ''));
export const point = (lat, lon) => { if (lat == null || lon == null || lat === '' || lon === '') return null; const a = +lat, b = +lon; return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 ? { lat: a, lon: b } : null; };
const p2 = (n) => String(n).padStart(2, '0');
/** Zeit am Ort des Handys, ohne Zeitzone: „2026-05-01T18:30“ */
export const iso = (t) => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const min = (ms) => Math.max(0, Math.round(ms / 60000));

/** Wo der Nutzer ist: vom Assistenten mitgegeben, sonst nur mit Freigabe die neueste bekannte Position. null = unbekannt oder nicht erlaubt */
export function whereAmI(env, now = Date.now()) {
  const g = point(env?.me?.lat, env?.me?.lon); if (g && env.me.given) return { ...g, given: true, t: now, acc: 0 };
  if (!env?.place) return null;
  let f = null; try { const x = JSON.parse(localStorage.getItem('lastFix') || 'null'), q = point(x?.lat, x?.lon); if (q && x.t > 0) f = { ...q, t: x.t, acc: x.acc || 0 }; } catch ($e) { oops($e); /* unlesbar */ }
  const n = g && env.me.t > 0 ? { ...g, t: env.me.t, acc: env.me.acc || 0 } : null;
  return !f || n && n.t > f.t ? n : f;
}
function needMe(env) {
  const m = whereAmI(env); if (m) return m;
  throw env?.place ? fail('no_position', 'Der Standort ist nicht bekannt. All-Maps einmal öffnen und den Standort einschalten, oder einen Ort angeben.') : fail('need_position', NO_PLACE);
}

const CAR_WORD = /^(mein(em|en)? |zum |zu meinem |das |geparktes? )*(auto|parkplatz|motorrad|wohnmobil)$/;
/** Zuhause, Arbeit, geparktes Auto: So nennt sie jeder, auch wenn nichts gespeichert ist */
const STD = (q) => { const w = norm(q); return Object.keys(BASES).find((k) => BASES[k].re.test(w)) || (CAR_WORD.test(w) ? 'parked' : ''); };
/** „Zuhause“, „Arbeit“, „mein Auto“ oder ein eigener Punkt mit genau diesem Namen → { name, lat, lon, own }; undefined = nichts davon, null = noch nicht gespeichert */
export function ownPlace(q) {
  const pins = S().pins, w = norm(q); if (!w) return undefined;
  const hit = pinMatches(q, pins)[0], id = STD(q);
  const p = id ? baseOf(pins, id) : hit && norm(hit.p.name) === w ? hit.p : undefined;
  return p === undefined ? undefined : p && { name: p.name || 'Punkt', lat: p.lat, lon: p.lon, own: true };
}

const MIDDLE = { lat: 51.16, lon: 10.45 };   // Mitte Deutschlands: nur Suchrichtung, wenn nichts anderes bekannt ist
let nomAt = 0;
/** Nominatim: höchstens eine Anfrage pro Sekunde */
async function nom(q, near) { const wait = nomAt + 1100 - Date.now(); nomAt = Math.max(Date.now(), nomAt + 1100); if (wait > 0) await new Promise((r) => { setTimeout(r, wait); }); return fromNom(q, await nominatim(q, near && { s: near.lat - 0.2, n: near.lat + 0.2, w: near.lon - 0.3, e: near.lon + 0.3 })); }
/** Suche nach Text, bester Treffer zuerst; near = null: ohne Nähe */
async function find(q, near) {
  const at = near || MIDDLE, c = parseCoords(q) || (near && parsePlus(q, near)); if (c) return [{ title: `${r5(c.lat)}, ${r5(c.lon)}`, kind: 'Koordinaten', lat: c.lat, lon: c.lon, dist: near ? distM(near.lat, near.lon, c.lat, c.lon) : 0 }];
  const got = await Promise.allSettled([geocodeTT(q, at).then((l) => fromTT(q, l.slice(0, 25))), nom(q, near)]), all = got.flatMap((x) => x.value || []); let err = got.find((x) => x.reason)?.reason || null;
  if (!all.some((r) => r.score >= 0.88)) try { all.push(...fromPhoton(q, await photon(`/api?q=${encodeURIComponent(q.slice(0, 120))}&lat=${at.lat.toFixed(3)}&lon=${at.lon.toFixed(3)}&limit=10&lang=de`))); err = null; } catch (e) { oops(e); err ||= e; }
  if (!all.length && err) throw fail('network', `Suche nicht möglich: ${err.message}`);
  return rank(all, at, q);
}
const STATION = /bahnhof|\b(bhf|bf|hbf|haltestelle|station|zob|flughafen|airport)\b/i;
/** Bester Treffer. „Schloss Sanssouci Potsdam“ meint das Schloss und nicht die gleichnamige Haltestelle, außer für Bus und Bahn (stop) */
async function best(q, near, stop) {
  const l = await find(q, near), r = l[0]; if (!r || (r.score ?? 1) < 0.6) throw fail('not_found', `„${q}“ wurde nicht gefunden.`);
  if (r.g !== 'stop' || stop || STATION.test(q)) return r;
  const said = norm(q).split(' ');   // der Name des Ortes muss ganz in der Eingabe stehen („Alexanderplatz“, aber nicht „Hotel Alexanderplatz“)
  return l.find((x) => x.g !== 'stop' && distM(x.lat, x.lon, r.lat, r.lon) < 1500 && norm(x.title).split(' ').every((w) => said.includes(w))) || r;
}
/** „Torstraße 125“, gefunden ist aber nur die Straße oder ein anderes Haus: Das darf nicht still passieren. name: der Treffer darf genannt werden */
export function houseNote(q, r, name = true) {
  const n = /^(Straße|Adresse)$/.test(r.kind) && /[a-zäöüß.]\s+(\d{1,4})\s?([a-z]?)(?=\s*,|\s*$|\s+[a-zäöüß\d]{2})/i.exec(q); if (!n || new RegExp(`(^|\\D)${n[1]}\\s?${n[2]}(?![a-z\\d])`, 'i').test(`${r.title} ${r.sub || ''}`)) return '';
  return `Hausnummer ${n[1]}${n[2]} wurde nicht gefunden.${name ? ` Das Ergebnis ist „${r.title}“.` : ''}`;
}
/** Name, Adresse oder Koordinaten → ein Ort. own: eigene Orte („Zuhause“) sind erlaubt */
export async function resolve(q, near, own, stop = false) {
  q = str(q); if (!q) throw fail('missing', 'Es fehlt ein Ort.');
  const o = own || STD(q) ? ownPlace(q) : undefined;   // ohne Freigabe bleibt auch geheim, ob es einen eigenen Punkt mit diesem Namen gibt
  if (o !== undefined) { if (!own) throw fail('need_position', `„${q}“ gehört zu den eigenen Orten. ${NO_PLACE}`); if (!o) throw fail('not_saved', `„${q}“ ist in All-Maps noch nicht gespeichert.`); return o; }
  const r = await best(q, near, stop);
  return { name: r.title, lat: r.lat, lon: r.lon, kind: r.kind, sub: r.g === 'stop' ? '' : r.sub || '', stopId: r.raw?.stopId || '', g: r.g, note: houseNote(q, r) };
}

/** Dasselbe als Suchtreffer für die Karte (öffnet sich dort mit allen Angaben) */
export async function find1(q, near, own) {
  const o = own && ownPlace(str(q)); if (o) return { title: o.name, lat: o.lat, lon: o.lon, own: true, kind: 'Eigener Ort', glyph: 'star', g: 'addr', zoom: 17 };
  if (!str(q)) throw fail('missing', 'Es fehlt ein Ort.'); if (o === null) throw fail('not_saved', `„${str(q)}“ ist in All-Maps noch nicht gespeichert.`);
  return best(str(q), near);
}

const adr = (t) => [[t['addr:street'] || t['addr:place'], t['addr:housenumber']].filter(Boolean).join(' '), [t['addr:postcode'], t['addr:city']].filter(Boolean).join(' ')].filter(Boolean).join(', ');
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null));
/** Angaben zu einem Ort, so knapp wie möglich (kleine KI-Modelle haben wenig Platz) */
function card(name, kind, lat, lon, tags, near, extra = {}) {
  const t = tags || {}, st = t.opening_hours ? status(t, lat, lon) : null, tel = str(t.phone || t['contact:phone']).split(';')[0].trim(), web = str(t.website || t['contact:website']);
  return clean({ name, kind, address: adr(t) || extra.address, modes: extra.modes, lat: r5(lat), lon: r5(lon), distance_m: near ? Math.round(distM(near.lat, near.lon, lat, lon)) : null,
    open_now: st?.state === 'open' ? true : st?.state === 'closed' ? false : null, hours: st?.text || null, phone: tel, website: /^https?:\/\//i.test(web) ? web : '', wheelchair: { yes: 'ja', limited: 'teilweise', no: 'nein' }[t.wheelchair] });
}

async function searchPlaces(a, env) {
  const q = str(a.query); if (!q) throw fail('missing', 'query fehlt.');
  const near = point(a.near_lat, a.near_lon) || whereAmI(env), limit = int(a.limit, 6, 1, 20), own = env.place ? pinMatches(q, S().pins).slice(0, 5).map(({ p }) => card(p.name || 'Punkt', 'Eigener Ort', p.lat, p.lon, null, near)) : [];
  // „Apotheke in Weiterstadt“, „Apotheke“: alle dieser Art
  const inn = splitIn(q), cat = matchCategory(q);
  if (inn || (cat && !cat[2] && near)) try { return await nearby({ category: q, place: inn?.where, lat: inn ? null : near.lat, lon: inn ? null : near.lon, radius_m: 5000, limit }, env, inn ? inn.cat : cat); } catch (e) { oops(e); if (inn && !inn.loose || e.code === 'network') throw e; }
  const hits = (await find(q, near)).slice(0, limit), ids = hits.map((r) => r.osm).filter(Boolean);
  let tags = new Map(); if (ids.length) try { [tags] = await Promise.all([fetchOsmTags(ids, S().overpassUrl), loadHours()]); } catch ($e) { oops($e); /* dann ohne Öffnungszeiten */ }
  const res = hits.map((r) => card(r.title, r.kind, r.lat, r.lon, tags.get(r.osm) || r.tags, near, r.g === 'stop' ? { modes: r.sub } : { address: r.sub })).filter((x) => !own.some((o) => o.name === x.name && distM(o.lat, o.lon, x.lat, x.lon) < 150));
  return { data: { results: [...own, ...res].slice(0, limit) }, source: OSM };
}

async function nearby(a, env, kind = null) {
  const what = str(a.category); if (!what) throw fail('missing', 'category fehlt.');
  const place = str(a.place), at = point(a.lat, a.lon) || (place ? await resolve(place, whereAmI(env), env.place) : needMe(env)), limit = int(a.limit, 6, 1, 20), radius = int(a.radius_m, 3000, 100, 5000), cat = kind || matchCategory(what), openOnly = yes(a.open_now);
  await loadHours().catch(($e) => { oops($e); });
  // Keine Art, sondern der Name einer Kette oder eines Ladens („dm“): alles, was so heißt oder mit diesem Wort anfängt
  const named = `nwr[~"^(shop|amenity|leisure|tourism|office|craft|healthcare)$"~"."][~"^(brand|name)$"~"^${what.slice(0, 60).replace(/["\\]/g, '').replace(/[.*+?^${}()|[\]]/g, '\\\\$&')}([^a-zäöüß]|$)",i]`;
  let list = null, l = null; try { l = await searchCategory(cat ? cat[1] : named, at.lat, at.lon, S().overpassUrl, radius); } catch ($e) { oops($e); if (cat) throw fail('network', 'Der Kartendienst antwortet gerade nicht.'); }
  if (cat || l?.length) list = l.map((x) => { const d = describe(x.tags); return card(x.tags.name || x.tags.brand || x.tags.operator || cat?.[0] || what, d.kind === 'Ort' ? cat?.[0] || 'Ort' : d.kind, x.lat, x.lon, x.tags, at); });
  else {
    const hits = (await find(what, at)).filter((r) => (r.score ?? 1) >= 0.75 && distM(at.lat, at.lon, r.lat, r.lon) <= radius).slice(0, 20), ids = hits.map((r) => r.osm).filter(Boolean);
    let tags = new Map(); if (ids.length) try { tags = await fetchOsmTags(ids, S().overpassUrl); } catch ($e) { oops($e); /* ohne Öffnungszeiten */ }
    list = hits.map((r) => card(r.title, r.kind, r.lat, r.lon, tags.get(r.osm) || r.tags, at, r.g === 'stop' ? { modes: r.sub } : { address: r.sub })).sort((x, y) => x.distance_m - y.distance_m);
  }
  const all = list.length, unknown = openOnly ? list.filter((x) => x.open_now == null).length : 0; if (openOnly) list = list.filter((x) => x.open_now === true);
  return { data: clean({ around: at.name && !at.own ? at.name : null, radius_m: radius, results: list.slice(0, limit), more: list.length > limit ? list.length - limit : null, note: openOnly && unknown ? `Bei ${unknown} weiteren sind keine Öffnungszeiten bekannt.` : !all ? `Nichts im Umkreis von ${radius} m gefunden.` : null }), source: OSM };
}

/** „18:30“ (vorbei: morgen) oder „2026-05-01T18:30“ → ms; '' = jetzt */
export function timeOf(v, now = Date.now()) {
  v = str(v); if (!v || /^(jetzt|now)$/i.test(v)) return null;
  let m = /^(\d{1,2})[:.](\d{2})(?:\s*Uhr)?$/i.exec(v);
  if (m && +m[1] < 24 && +m[2] < 60) { const d = new Date(now); d.setHours(+m[1], +m[2], 0, 0); if (d.getTime() < now - 3600000) d.setDate(d.getDate() + 1); return d.getTime(); }
  m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(v); const t = m ? (/(Z|[+-]\d{2}:?\d{2})$/.test(v) ? Date.parse(v) : new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime()) : NaN;
  if (!Number.isFinite(t)) throw fail('bad_time', 'time bitte als „18:30“ oder „2026-05-01T18:30“ angeben.');
  return t;
}
const MODES = { car: 'car', auto: 'car', driving: 'car', bike: 'bike', bicycle: 'bike', fahrrad: 'bike', foot: 'foot', walk: 'foot', walking: 'foot', transit: 'transit', pt: 'transit', bus: 'transit', bahn: 'transit', train: 'transit' };
export const modeOf = (m, d = 'car') => MODES[String(m || '').toLowerCase()] || d;

async function planRoute(a, env) {
  const mode = modeOf(a.mode), me = whereAmI(env), hasFrom = point(a.from_lat, a.from_lon) || str(a.from), to = point(a.to_lat, a.to_lon);
  const from = point(a.from_lat, a.from_lon) || (hasFrom ? await resolve(a.from, me, env.place, mode === 'transit') : needMe(env));
  const goal = to || await resolve(a.to, hasFrom ? from : me, env.place, mode === 'transit'), names = { from: hasFrom ? from.name || `${r5(from.lat)}, ${r5(from.lon)}` : 'Standort', to: goal.name || str(a.to) || `${r5(goal.lat)}, ${r5(goal.lon)}` };
  const notes = [hasFrom && from.note, goal.note, !hasFrom && !me.given && Date.now() - me.t > 300000 && `Start ist der letzte bekannte Standort, ${min(Date.now() - me.t)} Minuten alt.`].filter(Boolean);
  const extra = { ...(goal.sub && !goal.own ? { to_address: goal.sub } : {}), ...(notes.length ? { note: notes.join(' ') } : {}) };
  if (mode === 'transit') {
    const time = timeOf(a.time), late = !!time && yes(a.arrive_by); let d; try { d = await fetchPlan({ from, to: goal, time, arriveBy: late, n: 8 }); } catch (e) { oops(e); throw fail('network', `Verbindungssuche nicht möglich: ${e.message}`); }
    const list = tidy(d.itins.filter((x) => !x.legs.some((l) => l.cancelled)), { arr: late, time: time || Date.now() }); if (!list.length) throw fail('not_found', 'Keine Verbindung gefunden.');
    list.sort((x, y) => (y.tag === 'best') - (x.tag === 'best') || (late ? y.start - x.start : x.start - y.start)); list.length = Math.min(5, list.length);   // die empfohlene zuerst; bei „Ankunft bis“ danach die späteste, die noch reicht
    return { data: { mode, ...names, ...extra, connections: list.map((it) => ({ departure: iso(it.start), arrival: iso(it.end), duration_min: min(it.end - it.start), transfers: it.transfers, ...(it.tag === 'best' ? { recommended: true } : {}), ...(it.changes?.some((c) => c.tight) ? { tight_transfer: true } : {}), legs: it.legs.map((l) => leg(l, names)).filter(Boolean) })) }, source: TT };
  }
  let list; try { list = await fetchRoutes(from, goal, { mode }); } catch (e) { oops(e); throw fail(/^Kein/.test(e.message) ? 'not_found' : 'network', e.message); }
  if (mode === 'car') try { list = await withTraffic(list, from, goal); } catch ($e) { oops($e); /* dann ohne Verkehrslage */ }
  const now = Date.now();
  return { data: { mode, ...names, ...extra, routes: list.slice(0, 3).map((r) => { const s = effective(r), bad = s === Infinity; return clean({ duration_min: Math.round((bad ? r.dur : s) / 60), distance_km: +(r.dist / 1000).toFixed(1), arrival: iso(now + (bad ? r.dur : s) * 1000), via: r.via, delay_min: r.traffic?.delay >= 60 ? Math.round(r.traffic.delay / 60) : null, blocked: bad || null,
    ferries: r.ferries?.length ? r.ferries.map((f) => f.name || 'Fähre') : null }); }), ...(list.some((r) => r.ferries?.length) ? { ferry_note: 'Wartezeit an der Fähre ist nicht eingerechnet. Abfahrten und Preise zeigt All-Maps auf der Strecke.' } : {}) }, source: mode === 'car' ? `${OSM}, Autobahn GmbH` : OSM };
}
function leg(l, n) {
  const nm = (p) => (p.name === 'START' ? n.from : p.name === 'END' ? n.to : p.name), late = (t, s) => (s && t - s >= 60000 ? min(t - s) : null);
  if (!l.transit) return l.end - l.start < 60000 ? null : { type: l.mode === 'BIKE' ? 'Fahrrad' : 'Fußweg', minutes: min(l.end - l.start), to: nm(l.to) };
  return clean({ type: modeInfo(l.mode)[0], line: l.name, direction: l.headsign || l.to?.name, from: nm(l.from), departure: iso(l.start), platform: l.from.track, delay_min: late(l.start, l.sStart), to: nm(l.to), arrival: iso(l.end), arrival_platform: l.to.track });
}

async function departures(a, env) {
  const q = str(a.stop), me = whereAmI(env), limit = int(a.limit, 8, 1, 20), lineOf = (x) => norm(String(x).replace(/\(.*\)/, '').replace(/^(linie|bus|tram|stra(ß|ss)enbahn|zug)\s+/i, '')).replace(/ /g, ''), line = lineOf(str(a.line)); let at = point(a.lat, a.lon);
  if (!at && q) { let l; try { l = fromTT(q, await geocodeTT(q, me || MIDDLE)); } catch (e) { oops(e); throw fail('network', `Abfahrten nicht möglich: ${e.message}`); } l = rank(l.filter((r) => r.g === 'stop'), me || MIDDLE, q); if (!l.length) throw fail('not_found', `Keine Haltestelle „${q}“ gefunden.`); at = { lat: l[0].lat, lon: l[0].lon, name: l[0].title }; }
  if (!at) at = needMe(env);
  let d; try { d = await fetchDepartures(at.lat, at.lon, at.name || '', line ? (x) => lineOf(x) === line : null); } catch (e) { oops(e); throw fail(/^Keine Haltestelle/.test(e.message) ? 'not_found' : 'network', e.message); }
  const now = Date.now(), list = d.departures.filter((x) => Date.parse(x.when) > now - 60000);
  return { data: { stop: d.stop.name, lat: r5(d.stop.lat), lon: r5(d.stop.lon), departures: list.slice(0, limit).map((x) => clean({ line: x.line === '+' ? '' : x.line, type: x.modeName, direction: x.direction, departure: iso(Date.parse(x.when)), in_min: min(Date.parse(x.when) - now), delay_min: x.delayMin > 0 ? x.delayMin : null, platform: x.platform, cancelled: x.cancelled || null })), ...(!list.length ? { note: line ? `Keine Abfahrten der Linie ${str(a.line)} in der nächsten Zeit.` : 'Keine Abfahrten in der nächsten Zeit.' } : {}) }, source: TT };
}

async function myLocation(a, env) {
  const m = needMe(env); let address = ''; try { address = await reverseAddress(m.lat, m.lon); } catch ($e) { oops($e); /* ohne Adresse */ }
  return { data: clean({ lat: r5(m.lat), lon: r5(m.lon), accuracy_m: m.acc ? Math.round(m.acc) : null, age_min: m.given ? null : min(Date.now() - m.t), address }), source: OSM };
}
function savedPlaces(a, env) {
  const KIND = { home: 'Zuhause', work: 'Arbeit', parked: 'Geparktes Fahrzeug' }, me = whereAmI(env);
  return { data: { places: S().pins.slice(0, 100).map((p) => clean({ name: p.name || 'Punkt', kind: KIND[p.id] || 'Eigener Punkt', lat: r5(p.lat), lon: r5(p.lon), distance_m: me ? Math.round(distM(me.lat, me.lon, p.lat, p.lon)) : null, since: p.id === 'parked' && p.t ? iso(p.t) : null,
    spot: p.id === 'parked' && p.spot ? [p.spot.garage, p.spot.level, p.spot.place, p.spot.note].filter((x) => typeof x === 'string' && x).join(', ') : null })) } };
}

const RUN = { search_places: searchPlaces, find_nearby: nearby, plan_route: planRoute, departures, my_location: myLocation, saved_places: savedPlaces };
/** Werkzeug ausführen → { ok, data, source } oder { ok: false, error, message }; wirft nie */
export async function runTool(tool, args, env) {
  try {
    if (!Object.hasOwn(RUN, tool)) throw fail('unknown', 'Dieses Werkzeug gibt es nicht.');
    const f = RUN[tool], r = await f(args && typeof args === 'object' ? args : {}, env || {}); return { ok: true, ...r };
  } catch (e) { oops(e); return { ok: false, error: e.code || 'failed', message: e.code ? e.message : 'Das hat nicht geklappt.' }; }
}
