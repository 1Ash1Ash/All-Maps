// In-App-Update: neueste GitHub-Release prüfen und installieren.
// Das Repository ist öffentlich: kein Konto und kein Token nötig.
import { httpJson, httpText, isNative, nativeHas, nativeSync } from './net.js';
import { oops } from './errlog.js';

export const REPO = '1Ash1Ash/All-Maps';
const API = `https://api.github.com/repos/${REPO}/releases?per_page=30`;
// Ohne Abruflimit: Änderungsprotokoll und Download-Adresse einer Version (die GitHub-API erlaubt nur 60 Abfragen je Stunde
// und Internetadresse – im Mobilfunk teilen sich viele Leute eine)
const RAW = (ref) => `https://raw.githubusercontent.com/${REPO}/${ref}/CHANGELOG.md`;
const directUrl = (v) => `https://github.com/${REPO}/releases/download/v${v}/All-Maps.apk`;
const HEAD = /^##\s+v?([0-9]+(?:\.[0-9]+){0,3})\b(.*)$/;
/** Versionen aus dem Änderungsprotokoll: [{ version, beta }] */
export const versionsIn = (md) => String(md || '').split('\n').map((l) => HEAD.exec(l)).filter(Boolean).map((m) => ({ version: m[1], beta: /\(beta\)/i.test(m[2]) }));
// Beta = Release-Titel enthält „Beta“ (wird nach ausreichender Erprobung entfernt → normaler Release)
export const isBetaRelease = (r) => /\bbeta\b/i.test(String(r?.name || ''));

// Erstellzeit der installierten Version, z. B. „20.12.2026, 23:14:05“ (Ortszeit)
export function buildTime() {
  try {
    const v = JSON.parse(nativeSync('appVersion') || 'null');
    const d = new Date(v && v.built);
    if (isNaN(d)) return '';
    return d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch ($e) { oops($e); return ''; }
}

export function installedVersion() {
  try { const v = JSON.parse(nativeSync('appVersion') || 'null'); if (v && typeof v.name === 'string') return v.name; } catch ($e) { oops($e); /* alte App */ }
  return null;
}

// 1.10 > 1.9 (Zahl für Zahl vergleichen, nicht als Text)
export function newer(a, b) {
  const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0), pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0; }
  return false;
}

/** Neueste passende Version. beta=true: auch Beta-Versionen; sonst nur normale Releases. */
export async function fetchLatest(token, beta = true) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) headers.Authorization = 'Bearer ' + token;
  let d;
  try { d = await httpJson(API, { headers, timeoutMs: 20000 }); } catch (e) { oops(e);
    if (e.status === 404 || e.status === 401) throw new Error('Repository auf GitHub nicht erreichbar');
    if (e.status === 403 || e.status === 429) return latestFromLog(beta);
    throw e;
  }
  const ver = (r) => String(r?.tag_name || '').replace(/^v/, '');
  const list = (Array.isArray(d) ? d : []).filter((r) => r && !r.draft && !r.prerelease && /^[0-9]+(\.[0-9]+){0,3}$/.test(ver(r)))
    .sort((a, b) => (newer(ver(a), ver(b)) ? -1 : newer(ver(b), ver(a)) ? 1 : 0));
  const inst = installedVersion();
  const curRel = inst ? list.find((r) => ver(r) === inst) : null;
  d = list.find((r) => beta || !isBetaRelease(r));
  if (!d) throw new Error(list.length ? 'Noch keine normale (nicht-Beta) Version' : 'Unerwartete Antwort von GitHub');
  const tag = d.tag_name;
  const version = ver(d);
  const assets = Array.isArray(d.assets) ? d.assets : [];
  const apk = assets.find((a) => a && a.name === 'All-Maps.apk') || assets.find((a) => a && /\.apk$/i.test(String(a.name)));
  const assetUrl = apk && /^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+\/releases\/assets\/\d+$/.test(String(apk.url)) ? apk.url : null;
  let notes = typeof d.body === 'string' ? d.body.slice(0, 4000) : '';
  notes = cleanNotes(notes);
  // Alle Änderungen seit der installierten Version (auch übersprungene Updates) aus dem Änderungsprotokoll
  const cur = installedVersion();
  if (cur && newer(version, cur)) {
    try {
      const md = await httpText(RAW(encodeURIComponent(tag)), { timeoutMs: 20000 });
      const full = notesSince(md, cur, version);
      if (full) notes = full;
    } catch ($e) { oops($e); /* dann nur die Angaben der neuesten Version */ }
  }
  return { version, assetUrl: assetUrl || (apk ? directUrl(version) : null), notes, beta: isBetaRelease(d), curBeta: curRel ? isBetaRelease(curRel) : null,
    page: typeof d.html_url === 'string' && d.html_url.startsWith(`https://github.com/${REPO}/`) ? d.html_url : `https://github.com/${REPO}/releases` };
}

// Ersatzweg bei ausgeschöpftem Abruflimit
async function latestFromLog(beta) {
  const md = await httpText(RAW('main'), { timeoutMs: 20000 }), cur = installedVersion();
  const list = versionsIn(md).sort((a, b) => (newer(a.version, b.version) ? -1 : newer(b.version, a.version) ? 1 : 0)), d = list.find((x) => beta || !x.beta);
  if (!d) throw new Error(list.length ? 'Noch keine normale (nicht-Beta) Version' : 'Unerwartete Antwort von GitHub');
  const c = list.find((x) => x.version === cur);
  return { version: d.version, assetUrl: directUrl(d.version), notes: cur && newer(d.version, cur) ? notesSince(md, cur, d.version) : '', beta: d.beta, curBeta: c ? c.beta : null, page: `https://github.com/${REPO}/releases` };
}

let seq = 0;
const handlers = new Map();
window.__umsichtUpdate = (id, state, msg) => { const h = handlers.get(id); if (h) h(state, msg); if (state === 'done' || state === 'error' || state === 'permission') handlers.delete(id); };

export function canInstall() { return isNative && nativeHas('updateInstall'); }
/** version: für den zweiten Weg über die Download-Adresse, falls das Abruflimit den ersten sperrt */
export function install(url, version, onState) {
  const id = 'u' + (++seq), alt = version ? directUrl(version) : '';
  handlers.set(id, (state, msg) => {
    if (state === 'error' && alt && alt !== url && /HTTP (403|404|429)/.test(msg || '')) { install(alt, '', onState); return; }
    onState(state, state === 'error' && /HTTP 404/.test(msg || '') ? 'Die neue Version wird gerade noch bereitgestellt. Bitte versuche es in ein paar Minuten noch einmal.' : msg);
  });
  nativeSync('updateInstall', id, url, '');
}

// Installationshinweis aus den Release-Texten entfernen (steht nur für die GitHub-Seite drin)
function cleanNotes(t) {
  return String(t || '').split('\n').filter((l) => !/^\*\*Installieren:\*\*|^Beim ersten Mal muss/.test(l)).join('\n').trim();
}
/** Abschnitte „## x.y – Titel“ aus CHANGELOG.md für alle Versionen > installiert und ≤ neueste, neueste zuerst. */
export function notesSince(md, cur, latest) {
  const out = [];
  let keep = false;
  for (const line of String(md || '').split('\n')) {
    const m = HEAD.exec(line);
    if (m) {
      keep = newer(m[1], cur) && !newer(m[1], latest);
      if (keep) out.push(`── Version ${m[1]}${m[2].trim() ? ' ' + m[2].trim() : ''} ──`);
      continue;
    }
    if (/^#\s/.test(line)) { keep = false; continue; }
    if (keep) out.push(line.replace(/^\s*[-*]\s+/, '• '));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000);
}
