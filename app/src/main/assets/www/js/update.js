// In-App-Update: neueste GitHub-Release prüfen und installieren.
// Ohne Token klappt das nur bei öffentlichem Repository; ein Token (nur Lesezugriff)
// bleibt auf dem Gerät und geht ausschließlich an api.github.com.
import { httpJson, isNative, nativeHas, nativeSync } from './net.js';

export const REPO = '1Ash1Ash/All-Maps';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;

// Erstellzeit der installierten Version, z. B. „20.12.2026, 23:14:05“ (Ortszeit)
export function buildTime() {
  try {
    const v = JSON.parse(nativeSync('appVersion') || 'null');
    const d = new Date(v && v.built);
    if (isNaN(d)) return '';
    return d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch { return ''; }
}

export function installedVersion() {
  try { const v = JSON.parse(nativeSync('appVersion') || 'null'); if (v && typeof v.name === 'string') return v.name; } catch { /* alte App */ }
  return null;
}

// 1.10 > 1.9 (Zahl für Zahl vergleichen, nicht als Text)
export function newer(a, b) {
  const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0), pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0; }
  return false;
}

export async function fetchLatest(token) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) headers.Authorization = 'Bearer ' + token;
  let d;
  try { d = await httpJson(API, { headers, timeoutMs: 20000 }); } catch (e) {
    if (e.status === 404 || e.status === 401) throw new Error(token ? 'Kein Zugriff – Token prüfen (Lesezugriff auf „Contents“ nötig)' : 'Repository ist privat – GitHub-Token eintragen');
    throw e;
  }
  const tag = typeof d?.tag_name === 'string' ? d.tag_name : '';
  const version = tag.replace(/^v/, '');
  if (!/^[0-9]+(\.[0-9]+){0,3}$/.test(version)) throw new Error('Unerwartete Antwort von GitHub');
  const assets = Array.isArray(d.assets) ? d.assets : [];
  const apk = assets.find((a) => a && a.name === 'All-Maps.apk') || assets.find((a) => a && /\.apk$/i.test(String(a.name)));
  const assetUrl = apk && /^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+\/releases\/assets\/\d+$/.test(String(apk.url)) ? apk.url : null;
  const notes = typeof d.body === 'string' ? d.body.slice(0, 4000) : '';
  return { version, assetUrl, notes, page: `https://github.com/${REPO}/releases/latest` };
}

let seq = 0;
const handlers = new Map();
window.__umsichtUpdate = (id, state, msg) => { const h = handlers.get(id); if (h) h(state, msg); if (state === 'done' || state === 'error' || state === 'permission') handlers.delete(id); };

export function canInstall() { return isNative && nativeHas('updateInstall'); }
export function install(url, token, onState) {
  const id = 'u' + (++seq);
  handlers.set(id, onState);
  nativeSync('updateInstall', id, url, token || '');
}
