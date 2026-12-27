// Sicherung & Wiederherstellung: Einstellungen, Profile, Beobachtungskreise, eigene Quellen
// (mit Dateiinhalt) und Protokoll als JSON – wahlweise mit Passwort verschlüsselt
// (AES-256-GCM, Schlüssel per PBKDF2-SHA-256 aus dem Passwort abgeleitet).
import { settings } from './settings.js';
import { oops } from './errlog.js';

const SETTINGS_KEY = 'umsicht.settings.v1';
const LOG_KEY = 'allmaps.watchlog.v1';
const SRC_KEY = (id) => 'umsicht.src.' + id;
const SECRET_FIELDS = ['aisKey', 'tankerkoenigKey', 'windyKey', 'tomtomKey', 'githubToken', 'bugToken'];
const ITER = 310000;

export function backupFileName(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `All-Maps-Backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

export function buildBackup({ withKeys, version }) {
  const st = JSON.parse(JSON.stringify(settings.get()));
  st.backupPw = ''; // das Sicherungspasswort selbst nie mitsichern
  if (!withKeys) for (const k of SECRET_FIELDS) st[k] = '';
  const sources = {};
  for (const c of st.customSources || []) { const d = localStorage.getItem(SRC_KEY(c.id)); if (d) sources[c.id] = d; }
  let watchlog = [];
  try { watchlog = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); } catch ($e) { oops($e); /* leer */ }
  return { app: 'All-Maps', format: 1, created: new Date().toISOString(), version: version || '', settings: st, sources, watchlog };
}

// --- Base64 für große Daten (in Stücken, sonst Stapelüberlauf) ---
const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

async function deriveKey(pw, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptBackup(obj, pw) {
  if (!pw || pw.length < 8) throw new Error('Passwort muss mindestens 8 Zeichen haben');
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(pw, salt, ITER);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj))));
  return { app: 'All-Maps', format: 1, encrypted: true, cipher: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: ITER, created: obj.created,
    salt: toB64(salt), iv: toB64(iv), data: toB64(ct) };
}

// Text einer Sicherungsdatei → Inhalt (entschlüsselt, geprüft)
export async function readBackup(text, pw) {
  let o;
  try { o = JSON.parse(text); } catch ($e) { oops($e); throw new Error('Keine gültige Sicherungsdatei'); }
  if (!o || o.app !== 'All-Maps' || o.format !== 1) throw new Error('Keine All-Maps-Sicherung');
  if (o.encrypted) {
    if (!pw) throw Object.assign(new Error('Diese Sicherung ist verschlüsselt – bitte Passwort eingeben'), { needsPw: true });
    const iter = Number.isInteger(o.iter) && o.iter >= 100000 && o.iter <= 5000000 ? o.iter : ITER;
    let plain;
    try {
      const key = await deriveKey(pw, fromB64(o.salt), iter);
      plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(o.iv) }, key, fromB64(o.data));
    } catch ($e) { oops($e); throw Object.assign(new Error('Passwort falsch oder Datei beschädigt'), { needsPw: true }); }
    try { o = JSON.parse(new TextDecoder().decode(plain)); } catch ($e) { oops($e); throw new Error('Datei beschädigt'); }
    if (!o || o.app !== 'All-Maps' || o.format !== 1) throw new Error('Keine All-Maps-Sicherung');
  }
  if (!o.settings || typeof o.settings !== 'object' || Array.isArray(o.settings)) throw new Error('Sicherung enthält keine Einstellungen');
  return o;
}

// Sicherung übernehmen; vorhandene Schlüssel bleiben, wenn die Sicherung keine enthält. Danach neu laden.
export function applyBackup(o) {
  const cur = settings.get();
  const st = { ...o.settings };
  for (const k of SECRET_FIELDS) if (!st[k]) st[k] = cur[k] || '';
  st.backupPw = cur.backupPw || '';
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(st)); // wird beim Laden geprüft und bereinigt
  const ids = new Set((Array.isArray(st.customSources) ? st.customSources : []).map((c) => c && c.id).filter((id) => typeof id === 'string' && /^[a-z0-9]+$/i.test(id)));
  for (const [id, data] of Object.entries(o.sources && typeof o.sources === 'object' ? o.sources : {})) {
    if (ids.has(id) && typeof data === 'string' && data.length < 30e6) { try { localStorage.setItem(SRC_KEY(id), data); } catch ($e) { oops($e); /* zu groß */ } }
  }
  if (Array.isArray(o.watchlog)) {
    const log = o.watchlog.filter((e) => e && typeof e === 'object' && Number.isFinite(e.t) && typeof e.title === 'string').slice(-5000)
      .map((e) => ({ t: e.t, w: String(e.w || ''), wn: String(e.wn || ''), k: String(e.k || ''), ev: String(e.ev || ''), title: e.title.slice(0, 200), text: String(e.text || '').slice(0, 500), lat: +e.lat || null, lon: +e.lon || null }));
    try { localStorage.setItem(LOG_KEY, JSON.stringify(log)); } catch ($e) { oops($e); /* zu groß */ }
  }
  location.reload();
}
