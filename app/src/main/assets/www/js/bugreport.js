// Fehler melden: aus dem Protokoll (errlog.js) und den Angaben des Nutzers eine Meldung bauen. Zwei Wege: vorausgefülltes GitHub-Issue im Browser
// (der Nutzer schickt es selbst ab) oder direkt aus der App (bugsend.js, nur mit eigenem Token). Die App enthält kein Token.
// Das Repository ist öffentlich: keine Koordinaten, Suchbegriffe, eigenen Namen, Schlüssel, Gerätekennung und keine Dienste, die eine Gegend verraten.
import { KINDS, errors, isBug, recentSteps, scrub } from './errlog.js';

export const REPO = '1Ash1Ash/All-Maps';
export const ISSUE_URL = `https://github.com/${REPO}/issues/new`;
// Dienste für ganz Deutschland, Europa oder die Welt. Alle anderen nennt eine Meldung nur „regionaler Dienst“: Der Name würde verraten, wo jemand wohnt
const WIDE = /(^|\.)(transitous\.org|autobahn\.de|openstreetmap\.(org|de|fr)|overpass-api\.de|private\.coffee|mail\.ru|komoot\.io|adsb\.(fi|lol)|hexdb\.io|planespotters\.net|openwaters\.io|digitraffic\.fi|dwd\.de|brightsky\.dev|warnung\.bund\.de|pegelonline\.wsv\.de|bfs\.de|uba\.de|umweltbundesamt\.de|sensor\.community|open-meteo\.com|rainviewer\.com|usgs\.gov|seismicportal\.eu|nasa\.gov|noaa\.gov|geodatenzentrum\.de|bkg\.bund\.de|basemap\.de|statistikportal\.de|parkendd\.de|mobidata-bw\.de|infranode\.dev|tankerkoenig\.de|e-control\.at|economie\.gouv\.fr|wikipedia\.org|wikidata\.org|wikimedia\.org|mangrove\.reviews|panoramax\.(xyz|fr)|windy\.com|foto-webcam\.eu|tomtom\.com|noncd\.db\.de|opentopomap\.org|waymarkedtrails\.org|openrailwaymap\.org|openseamap\.org|memomaps\.de|arcgisonline\.com|githubusercontent\.com|github\.com)$/i;
export const wideHost = (h) => WIDE.test(h);

/** Text für die Öffentlichkeit: eigene Namen (own: Liste) und regionale Dienste heraus, keine Erwähnungen */
export function publicText(v, own = []) {
  let t = scrub(v).replace(/https?:\/\/([^\s/?#'"):]+)[^\s'")]*/gi, (m, h) => (wideHost(h) ? m : '[regionaler Dienst]'));
  for (const w of own) if (w && w.length > 2) t = t.replace(new RegExp(`(?<![\\p{L}\\d])${w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?![\\p{L}\\d])`, 'giu'), '[privat]');
  return t.replace(/@(?=[a-z])/gi, (m, i) => (/[\w$)>\]]/.test(t[i - 1] || '') ? m : '@ '));
}
/** Text eines Eintrags; bei Datenquellen steht der Dienst vorn */
const entryText = (e, own) => { const m = e.k === 'Quelle' && /^([\w-]+(?:\.[\w-]+)+)(: .*)$/.exec(e.m); return m && !wideHost(m[1]) ? `[regionaler Dienst]${publicText(m[2], own)}` : publicText(e.m, own); };
const fence = (s) => s.replace(/`{3,}/g, "''");

function sysInfo() {
  const ua = navigator.userAgent || '';
  const android = (ua.match(/Android [\d.]+/) || [''])[0];
  const chrome = (ua.match(/Chrome\/(\d+)/) || ['', ''])[1];
  return [android || 'kein Android (Browser)', chrome ? `WebView/Chrome ${chrome}` : '', `Bildschirm ${screen.width}×${screen.height} @${devicePixelRatio}x`].filter(Boolean).join(' · ');
}
const ago = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 120 ? `${s} s` : s < 7200 ? `${Math.round(s / 60)} min` : s < 172800 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} Tagen`; };
const appLines = (info, v) => [`- Version: ${v || info.version || '?'}${info.beta ? ' (Beta)' : ''}${info.build && (!v || v === info.version) ? ` · erstellt ${info.build}` : ''}`, `- System: ${sysInfo()}`,
  `- Design: ${info.style || '?'} · Karte: ${info.base || '?'} · Fahrt aktiv: ${info.nav ? 'ja' : 'nein'}`, `- Ebenen an: ${(info.layers || []).join(', ') || 'keine'}`, ...(info.extra ? [`- ${publicText(info.extra, info.own).slice(0, 300)}`] : [])];
function logLines(list, own) {
  const out = [];
  for (const e of list) {
    out.push(`[vor ${ago(Date.now() - e.t)}] ${KINDS[e.k]?.[0] || e.k}${e.n > 1 ? ` ×${e.n}` : ''}${e.v ? ` (${e.v})` : ''}: ${entryText(e, own)}`);
    if (e.s && e.k !== 'Quelle') out.push(`    ${publicText(e.s, own)}`);
  }
  return fence(out.join('\n'));
}
const stepLines = (w, end) => fence(w.map(([t, s, n]) => `${ago(end - t)} davor: ${s}${n > 1 ? ` ×${n}` : ''}`).join('\n'));

/** Meldung des Nutzers. info: { version, beta, build, style, layers[], base, nav, extra, own[] } */
export function buildReport(desc, info) {
  const list = errors().slice(0, 25), lines = ['### Beschreibung', '', String(desc || '').trim().slice(0, 3000) || '_(keine Beschreibung)_', '', '### App', '', ...appLines(info), '', `### Letzte Fehler (${list.length})`, ''];
  if (list.length) lines.push('```', logLines(list, info.own), '```'); else lines.push('_keine aufgezeichnet_');
  const w = recentSteps().slice(-10); if (w.length) lines.push('', '### Letzte Schritte', '', '```', stepLines(w, Date.now()), '```');
  lines.push('', '<sub>Gesendet über „Fehler melden“ in der App. Ohne Standort, Suchbegriffe und Schlüssel.</sub>');
  return lines.join('\n');
}

/** Automatische Meldung zu einem Eintrag: { title, body }. Die Kennung [e] im Titel findet dieselbe Meldung wieder */
export function buildAuto(e, info) {
  const text = entryText(e, info.own), at = (e.s && e.k !== 'Quelle' ? e.s.split(' < ')[0] : '').split('@')[0].split(' ').pop(), rest = errors().filter((x) => x !== e && isBug(x)).slice(0, 6);
  const lines = ['### Fehler', '', '```', fence(text), '```', '', `- Art: ${KINDS[e.k]?.[0] || e.k}`, `- Aufgetreten: ${e.n}×, zuerst ${ago(Math.max(0, e.up || 0) * 1000)} nach dem Start`, ...appLines(info, e.v)];
  if (e.s && e.k !== 'Quelle') lines.push('', '### Stelle', '', '```', fence(publicText(e.s, info.own).split(' < ').join('\n')), '```');
  if (e.w?.length) lines.push('', '### Schritte davor', '', '```', stepLines(e.w, e.a), '```');
  if (rest.length) lines.push('', '### Weitere Fehler', '', '```', logLines(rest, info.own), '```');
  lines.push('', '<sub>Automatisch von der App gesendet (Einstellungen → Fehler melden). Ohne Standort, Suchbegriffe und Schlüssel.</sub>');
  return { title: `[Auto ${e.v || '?'}] ${text.slice(0, 90)}${at && at !== 'anonym' ? ` (${publicText(at, info.own).slice(0, 40)})` : ''} [${e.f}]`, body: lines.join('\n').slice(0, 30000) };
}

/** Adresse für ein vorausgefülltes Issue; zu lange Fehlerlisten werden gekürzt (Browser-/GitHub-Grenze). */
export function issueUrl(title, body) {
  const t = String(title || 'Fehlerbericht').replace(/\s+/g, ' ').trim().slice(0, 120);
  // Beim Kürzen kann ein Emoji halbiert werden – encodeURIComponent würde dann abbrechen
  const enc = (x) => encodeURIComponent(x.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, ''));
  const mk = (x) => `${ISSUE_URL}?labels=bug&title=${enc(t)}&body=${enc(x)}`;
  let n = body.length, b = body;
  while (mk(b).length > 7500 && n > 200) {
    n = Math.floor(n * 0.85);
    const cut = body.slice(0, n);
    b = cut + ((cut.match(/^```/gm) || []).length % 2 ? '\n```' : '') + '\n…(gekürzt)';   // offenen Codeblock schließen
  }
  return mk(b);
}
