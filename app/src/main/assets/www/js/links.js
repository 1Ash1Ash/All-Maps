// Orte aus anderen Apps: „In Karten öffnen“ (geo:, google.navigation:), Karten-Links und geteilter Text.
// Nur Auswertung des Textes, kein Abruf: Es wird nie eine Seite von Google, Apple oder Waze geladen.
// Ergebnis: { lat, lon, name?, zoom? } ein Punkt · { q, name?, near? } muss gesucht werden · { short } nur ein Kurzlink · { none } kein Ort. mode = Zielführung gewünscht
import { parseCoords, parsePlus } from './finder.js';
import { oops } from './errlog.js';

const num = '([+-]?\\d{1,3}(?:\\.\\d+)?)', PAIR = new RegExp(`^\\s*(?:loc:|geo:)?\\s*${num}\\s*[,~]\\s*${num}\\s*(?:\\((.*)\\))?\\s*$`, 's');
const dec = (s, plus = true) => { const t = plus ? String(s).replace(/\+/g, ' ') : String(s); try { return decodeURIComponent(t); } catch ($e) { oops($e); return t; } };
// eslint-disable-next-line no-control-regex -- Steuerzeichen und unsichtbare Richtungszeichen aus fremdem Text entfernen
const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim();
const nameOf = (s) => clean(s).slice(0, 80);
const at = (a, b, more = {}) => { const lat = a === '' || a == null ? NaN : +a, lon = b === '' || b == null ? NaN : +b; return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon) ? { lat, lon, ...Object.fromEntries(Object.entries(more).filter(([, v]) => v)) } : null; };
const zoomOf = (z) => { const n = Math.round(parseFloat(z)); return n >= 3 && n <= 21 ? Math.min(19, n) : 0; };
const pair = (s, more) => { const m = PAIR.exec(String(s ?? '')); return m && at(m[1], m[2], { ...more, name: nameOf(m[3]) || more?.name }); };
/** Suchtext oder Koordinaten aus einem Feld wie q= */
const place = (s, more = {}) => { const t = clean(s); if (!t) return null; return pair(t, more) || point(t, more) || { q: t.slice(0, 160), ...more }; };
const point = (t, more = {}) => { const c = parseCoords(t) || parsePlus(t, null); return c && at(c.lat, c.lon, more); };
/** Parameter von Hand lesen: Manche Apps schicken Leerzeichen und Klammern unverschlüsselt */
const params = (s) => { const o = {}; for (const p of String(s).split('&')) { const i = p.indexOf('='), k = (i < 0 ? p : p.slice(0, i)).toLowerCase(); if (k && !(k in o)) o[k] = i < 0 ? '' : p.slice(i + 1); } return o; };
/** q=9F4MGCCH+XX: Das Plus gehört hier zum Plus Code und ist kein Leerzeichen */
const field = (v) => { if (v == null) return ''; const raw = clean(dec(v, false)); return /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}(\s|\+|,|$)/i.test(raw) ? raw.replace(/^([^+]*\+[^+]*)\+/, '$1 ').replace(/\+(?=\S)/g, (x, i) => (i < 9 ? x : ' ')) : dec(v); };
const MODES = { d: 'car', driving: 'car', b: 'bike', bicycling: 'bike', l: 'motorbike', w: 'foot', walking: 'foot', r: 'transit', transit: 'transit' };

function geo(s) {
  const body = s.replace(/^geo:\/*/i, ''), i = body.indexOf('?'), head = (i < 0 ? body : body.slice(0, i)).split(';')[0], p = params(i < 0 ? '' : body.slice(i + 1).split('#')[0]);
  const c = head.split(','), here = at(c[0], c[1]), zoom = zoomOf(p.z), q = field(p.q);
  if (q) { const r = place(q, { zoom }); if (r?.q && here) r.near = here; if (r) return r; }
  return here ? { ...here, ...(zoom ? { zoom } : {}) } : { none: true };
}
function navigation(s) {
  const p = params(s.replace(/^google\.navigation:\/*\??/i, '')), mode = MODES[p.mode] || 'car', r = place(field(p.q || p.ll || p.place)); return r ? { ...r, mode } : { none: true };
}
/** Kurzlink von openstreetmap.org (/go/…): Koordinaten stecken verschachtelt darin */
function osmGo(code) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_~'; let x = 0, y = 0, n = 0, minus = 0;
  for (const c of code.replace(/@/g, '~')) { if (c === '-' || c === '=') { minus++; continue; } const v = A.indexOf(c); if (v < 0 || n >= 10) return null; for (let i = 5; i >= 0; i -= 2) { x = x * 2 + (v >> i & 1); y = y * 2 + (v >> (i - 1) & 1); } n++; }
  if (n < 3) return null; const f = 2 ** (n * 3); return at((y + 0.5) / f * 180 - 90, (x + 0.5) / f * 360 - 180, { zoom: zoomOf(n * 3 - 8 - (minus ? 3 - minus : 0)) });
}
/** Links von Organic Maps, CoMaps und Maps.me (…/o4B4pYZsRs/Name) */
function ge0(code, name) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', v = [...code].map((c) => A.indexOf(c)); if (v.length !== 10 || v.some((x) => x < 0)) return null;
  let lat = 0, lon = 0; for (const b of v.slice(1)) { lat = lat * 8 + ((b >> 5 & 1) << 2 | (b >> 3 & 1) << 1 | b >> 1 & 1); lon = lon * 8 + ((b >> 4 & 1) << 2 | (b >> 2 & 1) << 1 | b & 1); }
  lat = lat * 8 + 4; lon = lon * 8 + 4; const M = 2 ** 30; return at(lat / (M - 1) * 180 - 90, lon / M * 360 - 180, { name: nameOf(dec(name || '').replace(/_/g, ' ')), zoom: zoomOf(v[0] / 4 + 4) });
}
/** Geohash (Kurzlinks von Waze: /ul/h…) */
function geohash(h) {
  const A = '0123456789bcdefghjkmnpqrstuvwxyz', r = [[-90, 90], [-180, 180]]; let even = 1;
  for (const c of h.toLowerCase()) { const v = A.indexOf(c); if (v < 0) return null; for (let i = 4; i >= 0; i--) { const k = r[even], m = (k[0] + k[1]) / 2; k[v >> i & 1 ? 0 : 1] = m; even ^= 1; } }
  return at((r[0][0] + r[0][1]) / 2, (r[1][0] + r[1][1]) / 2);
}
const seg = (path, i) => path.split('/').filter(Boolean)[i];

/** Ein Link aus einer Karten-App; null = kein Karten-Link */
function web(url) {
  const m = /^https?:\/\/([^/?#]+)([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/i.exec(url); if (!m) return null;
  const host = m[1].toLowerCase().replace(/^(www|m)\./, ''), path = m[2] || '', p = params(m[3] || ''), hash = m[4] || '';
  if (/^(maps\.app\.goo\.gl|goo\.gl|g\.co|maps\.apple)$/.test(host)) return host === 'goo.gl' && !/^\/maps/.test(path) ? null : { short: true };
  if (/^(maps\.)?google\.(com?\.)?[a-z]{2,3}$/.test(host) && (host.startsWith('maps.') || /^\/maps(\/|$)/.test(path))) return google(path, p);
  if (host === 'maps.apple.com') {
    const name = nameOf(field(p.name) || (p.ll || p.coordinate ? field(p.q) : '')), more = { name, zoom: zoomOf(p.z), mode: { d: 'car', w: 'foot', r: 'transit' }[p.dirflg] };
    if (p.daddr || p.destination) return place(field(p.daddr || p.destination), { mode: more.mode || 'car' });
    return pair(field(p.coordinate || p.ll), more) || place([field(p.q), field(p.address)].filter(Boolean).join(', ')) || (/^\/p\//.test(path) ? { short: true } : pair(field(p.sll || p.center)) || { none: true });
  }
  if (/^(openstreetmap\.org|osm\.org|openstreetmap\.de)$/.test(host)) {
    const h = /map=(\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/.exec(hash), zoom = zoomOf(h?.[1] || p.zoom), go = /^\/go\/([\w~@=-]+)/.exec(path), o = /^\/(node|way|relation)\/(\d+)/.exec(path);
    if (p.to) return place(field(p.to), { mode: /foot/.test(p.engine) ? 'foot' : /bi(cycle|ke)/.test(p.engine) ? 'bike' : 'car' });
    return at(p.mlat, p.mlon, { zoom }) || (go && osmGo(go[1])) || (p.query ? place(field(p.query)) : null) || (o ? { osm: { type: o[1], id: +o[2] }, ...(h ? at(h[2], h[3]) : {}) } : null) || (h && at(h[2], h[3], { zoom })) || at(p.lat, p.lon, { zoom }) || { none: true };
  }
  if (host === 'waze.com' || host === 'ul.waze.com') {
    const h = /\/ul\/h([0-9a-z]{5,12})$/i.exec(path), mode = /^yes$/i.test(p.navigate || '') ? 'car' : ''; return pair(field(p.ll || p.to?.replace(/^ll\./i, '')), { mode }) || (h && geohash(h[1])) || place(field(p.q)) || { none: true };
  }
  if (/^(omaps\.app|comaps\.at|ge0\.me)$/.test(host)) return ge0(seg(path, 0) || '', seg(path, 1)) || { none: true };
  if (host === 'osmand.net') { const h = /^(\d+(?:\.\d+)?)\/(-?[\d.]+)\/(-?[\d.]+)/.exec(hash); return pair(field(p.pin || p.end), { name: nameOf(field(p.name)) }) || at(p.lat, p.lon, { zoom: zoomOf(p.z), name: nameOf(field(p.name)) }) || (h && at(h[2], h[3], { zoom: zoomOf(h[1]) })) || { none: true }; }
  if (/(^|\.)here\.com$/.test(host)) { const h = /\/(-?\d+\.\d+),(-?\d+\.\d+)(?:,([^/]*))?/.exec(dec(path)); return (h && at(h[1], h[2], { name: nameOf(h[3]) })) || at(...String(p.map || '').split(',')) || { short: true }; }
  if (host === 'bing.com' && /^\/maps/.test(path)) { const h = /point\.([\d.-]+)_([\d.-]+)_([^_~&]*)/.exec(dec(m[3] || '')); return (h && at(h[1], h[2], { name: nameOf(h[3]) })) || pair(field(p.cp), { zoom: zoomOf(p.lvl) }) || place(field(p.q || p.where1)) || { none: true }; }
  return null;
}
function google(path, p) {
  const all = dec(path), data = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(all), eye = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?)z)?/.exec(all), zoom = zoomOf(eye?.[3] || p.z || p.zoom), near = eye && at(eye[1], eye[2]);
  const sub = /\/maps\/(place|search|dir)(?:\/([^@]*))?/.exec(path), kind = sub?.[1], words = (sub?.[2] || '').split('/').filter((x) => x && !/^(data=|am=|@)/.test(x)), mode = MODES[p.travelmode || p.dirflg] || 'car';
  const goal = p.destination || p.daddr; if (goal) return place(field(goal), { mode });
  if (kind === 'dir') { const w = words.length > 1 ? words[words.length - 1] : ''; return w ? place(field(w), { mode }) : { none: true }; }
  const said = words[0] ? field(words[0]) : '', name = said && !pair(said) && !point(said) ? nameOf(said) : '';
  if (data) return at(data[1], data[2], { name, zoom }) || { none: true };
  const r = place(field(p.query || p.q) || said, { zoom }); if (r) { if (r.q && near) r.near = near; return r; }
  return pair(field(p.ll || p.center || p.viewpoint || p.cbll), { zoom }) || (near && { ...near, ...(zoom ? { zoom } : {}) }) || (p.cid || p.ftid ? { short: true } : { none: true });
}
/** om://, waze://, comgooglemaps:// und ähnliche */
function scheme(s) {
  const m = /^(om|cm|mapswithme|mapsme|ge0|waze|comgooglemaps|maps):(?:\/\/)?([^?]*)\??(.*)$/i.exec(s); if (!m) return null; const p = params(m[3]);
  if (/^ge0$/i.test(m[1])) return ge0(...m[2].split('/')) || { none: true };
  return pair(field(p.ll || p.center), { name: nameOf(field(p.n)), mode: /^yes$/i.test(p.navigate || '') ? 'car' : '' }) || place(field(p.daddr || p.q)) || { none: true };
}

const LINK = /^(?:am|an|auf|bei|de|dem|den|der|des|di|im|in|la|ob|van|vom|von|vor|zu|zum|zur|a\.|d\.|i\.|v\.|\d{1,2}\.)$/, CAP = /^\p{Lu}/u, ONE = /\p{L}(?:straße|strasse|str\.|weg|platz|allee|gasse|damm|ufer|ring|chaussee|markt|steig|pfad)$/iu;
/** „Torstraße 125, 10119 Berlin“ im Text finden, auch auf zwei Zeilen. Wort für Wort statt mit einem großen Muster, damit auch absichtlich lange Texte schnell durch sind */
function address(text) {
  const parts = String(text).slice(0, 4000).split(/[,\n·|]/).map((x) => x.trim());
  for (let i = 0; i + 1 < parts.length; i++) {
    const c = /^(?:[A-Z]{1,2}-)?\d{4,5}\s+(\S.{1,60})/.exec(parts[i + 1].slice(0, 80)), h = c && /^(.*\S)\s+(\d{1,4}\s?[a-zA-Z]?(?:\s?[-–/]\s?\d{1,4}[a-zA-Z]?)?)$/.exec(parts[i].slice(parts[i].lastIndexOf(':') + 1).trim().slice(-80)); if (!h) continue;
    const back = h[1].split(/\s+/).slice(-5), last = back.pop(), st = [last]; if (!/\p{L}{2}/u.test(last)) continue;
    if (!ONE.test(last)) while (back.length && (CAP.test(back[back.length - 1]) || LINK.test(back[back.length - 1]))) st.unshift(back.pop()); while (st.length > 1 && LINK.test(st[0])) st.shift();
    const city = []; for (const w of c[1].split(/\s+/).slice(0, 5)) { if (!CAP.test(w) && !(city.length && (LINK.test(w) || /^\(/.test(w)))) break; const bare = w.length > 3 ? w.replace(/[.;:!?]+$/, '') : w; city.push(bare); if (bare !== w) break; } while (city.length && LINK.test(city[city.length - 1])) city.pop();
    if (city.length) return { q: `${st.join(' ')} ${h[2]}, ${/^\S+/.exec(parts[i + 1])[0]} ${city.join(' ')}`, street: `${st.join(' ')} ${h[2]}` };
  }
  return null;
}
/** Geteilter Text: Name, Adresse, Koordinaten oder nur eine Straße; null = kein Ort erkennbar */
function words(text, subject) {
  const lines = String(text).split(/[\r\n]+/).map(clean).filter(Boolean), all = lines.join('\n');
  for (const l of lines.slice(0, 40)) { if (l.length > 160) continue; const c = point(l.replace(/^[^:]{0,24}:\s*/, '')) || point(l); if (c) { const n = lines.find((x) => x !== l && /\p{L}{3}/u.test(x)); return { ...c, ...(n ? { name: nameOf(n) } : {}) }; } }
  const inl = /(?:^|[^\d.])(-?\d{1,2}\.\d{3,15})\s*[,;/ ]\s*(-?\d{1,3}\.\d{3,15})(?![\d.])/.exec(all), c = inl && at(inl[1], inl[2]); if (c) return c;
  const plus = /(?:^|\s)([23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,3})(?=\s|,|$)/.exec(all), pc = plus && point(plus[1]); if (pc) return pc;
  const a = address(all); if (a) { const first = lines[0], head = !first.includes(a.street) && first.length <= 60 && !/[.!?:]$/.test(first) ? first : nameOf(subject); return { q: a.q, ...(head ? { name: nameOf(head) } : {}) }; }
  // Ein kurzer Text ist selbst der Suchbegriff („Café Kranzler, Kurfürstendamm“); ein Artikel oder eine Nachricht nicht
  const q = lines.join(', '); return q && q.length <= 120 && lines.length <= 3 && /\p{L}{2}/u.test(q) ? { q, ...(lines.length > 1 ? { name: nameOf(lines[0]) } : {}) } : null;
}

/** Alles, was eine andere App schickt. subject = Betreff beim Teilen (oft der Name des Ortes) */
export function readShared(text, subject = '') {
  const s = String(text ?? '').trim().slice(0, 4000), name = nameOf(subject);
  if (/^geo:/i.test(s)) return geo(s); if (/^google\.navigation:/i.test(s)) return navigation(s);
  const own = /^[a-z][a-z0-9+.-]*:\S/i.test(s) && !/^https?:/i.test(s) && !/\s/.test(s.slice(0, 20)) && scheme(s); if (own) return own;
  const urls = s.match(/(?:https?:\/\/|geo:)[^\s<>"]+/gi) || [], rest = s.replace(/(?:https?:\/\/|geo:)[^\s<>"]+/gi, '\n'); let short = false, soft = null;
  for (const u of urls) {
    const url = u.replace(/[).,;:!?'»“”]+$/, (x) => (x.startsWith(')') && u.includes('(') ? ')' : '')), r = /^geo:/i.test(url) ? geo(url) : web(url); if (!r) continue;
    if (r.lat != null || r.osm) { const n = r.name || name || (words(rest, '')?.q ? nameOf(rest.split(/[\r\n]+/).map(clean).find((l) => /\p{L}{3}/u.test(l) && l.length <= 60 && !/:$/.test(l))) : ''); return { ...r, ...(n ? { name: n } : {}) }; }
    if (r.q) soft ||= r; else if (r.short) short = true;
  }
  if (soft) return soft;
  const link = urls.length > 0, w = link && !short ? (address(rest) || (rest.length < 160 && point(clean(rest))) ? words(rest, name) : null) : words(rest, name);
  const said = short && w?.q && !w.name && /[„“"«‚‘']([^„“”"«»‚‘’']{3,60})[“”"»‘’']/.exec(w.q); if (said) w.q = said[1].trim();   // Schau dir „Café Kranzler“ an!
  if (w) return { ...w, ...(short ? { short: true } : {}) };
  if (short) return name ? { q: name, short: true } : { short: true };
  return { none: true };
}
