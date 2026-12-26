// Fehler direkt aus der App an GitHub senden, ohne Browser: von selbst (Schalter in den Einstellungen) oder auf Knopfdruck.
// Nötig ist ein GitHub-Token des Nutzers, der nur Issues dieses einen Projekts anlegen darf. Er bleibt auf dem Gerät und geht nur an api.github.com.
// Jeder Fehler wird je Version einmal gemeldet; gibt es ihn dort schon, kommt nur ein Kommentar dazu.
import { errors, isBug, oops } from './errlog.js';
import { REPO, buildAuto, wideHost } from './bugreport.js';
import { httpJson } from './net.js';

const API = `https://api.github.com/repos/${REPO}/issues`, KEY = 'allmaps.bugsend.v1';
const PER_DAY = 10, GAP = 30000, DAY = 86400000;
/** Seite bei GitHub, auf der alles Nötige schon eingetragen ist; nur das Projekt muss man dort noch auswählen */
export const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new?name=All-Maps%20Fehlermeldungen&description=Darf%20nur%20Fehlermeldungen%20bei%20All-Maps%20anlegen&expires_in=365&issues=write';
export const okToken = (t) => /^(github_pat_|gh[pousr]_)[A-Za-z0-9_]{20,250}$/.test(String(t || '').trim());

/** Zustand: sent { Kennung: { v, nr, t } }, day/n: heute gesendet, wait: nicht vor dieser Zeit, bad: Störung in Worten, stop: erst nach neuem Token weiter */
let st = null;
function state() {
  if (st) return st;
  try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { oops(e); }
  if (!st || typeof st !== 'object' || !st.sent || typeof st.sent !== 'object') st = { sent: {}, day: '', n: 0, wait: 0, bad: '', stop: false };
  return st;
}
const save = () => { const k = Object.keys(st.sent); if (k.length > 200) for (const x of k.sort((a, b) => st.sent[a].t - st.sent[b].t).slice(0, k.length - 200)) delete st.sent[x]; try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { oops(e); } };
const done = (e) => state().sent[e.f]?.v === e.v;
export const sentNr = (e) => (done(e) ? state().sent[e.f].nr : 0);
export const sendState = () => ({ ...state(), count: Object.keys(state().sent).length });
/** Neuer Token: frühere Störungen vergessen */
export function resetSend() { Object.assign(state(), { wait: 0, bad: '', stop: false }); known = null; save(); }

function api(token, url, body) {
  return httpJson(url, { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : null, timeoutMs: 20000,
    headers: { Authorization: 'Bearer ' + token.trim(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) } });
}
const WHY = { 401: 'Der Token ist ungültig oder abgelaufen', 403: 'Der Token darf bei All-Maps keine Issues anlegen', 404: 'Der Token gilt nicht für das Projekt All-Maps', 410: 'Issues sind bei GitHub ausgeschaltet', 422: 'GitHub hat die Meldung nicht angenommen', 429: 'GitHub bittet um eine Pause' };
const limited = (e) => e.status === 429 || (e.status === 403 && /rate limit|abuse/i.test(e.body || ''));
const why = (e) => (limited(e) ? WHY[429] : WHY[e.status]) || e.message || 'GitHub ist nicht erreichbar';

/** Eine Meldung sofort anlegen (Knopf „Direkt senden“, Testmeldung). Ergebnis: Nummer; Fehler: Error mit verständlichem Text */
export async function sendNow(token, title, body, labels = ['bug']) {
  try { const r = await api(token, API, { title: String(title).replace(/\s+/g, ' ').trim().slice(0, 200), body, labels }); if (!Number.isInteger(r?.number)) throw new Error('GitHub hat nicht wie erwartet geantwortet'); resetSend(); return r.number; }
  catch (e) { oops(e); throw Object.assign(new Error(why(e)), { net: true, status: e.status }); }
}

let known = null;   // Kennung → Nummer der schon vorhandenen automatischen Meldungen
async function existing(token) {
  if (known && Date.now() - known.t < 6 * 3600000) return known.m;
  const m = new Map(), list = await api(token, `${API}?labels=automatisch&state=all&per_page=100`);
  for (const x of Array.isArray(list) ? list : []) { const f = /\[([a-z0-9]{4,8})\]$/.exec(String(x?.title || '')); if (f && Number.isInteger(x.number) && !m.has(f[1])) m.set(f[1], x.number); }
  known = { t: Date.now(), m }; return m;
}

/** Was von selbst gemeldet wird: Fehler der App; Datenquellen nur, wenn ein überregionaler Dienst seit über einem Tag durchgehend ausfällt */
const due = (e) => (isBug(e) || (e.k === 'Quelle' && !e.ok && e.n >= 10 && e.t - e.a > DAY && wideHost(e.m.split(':')[0]))) && Date.now() - e.t < 14 * DAY && !done(e);
export const waiting = () => errors().filter(due).length;

let running = false, timer = 0, ctx = null;
/** c: { on(), token(), info(), done(Art, Nummer oder Störung) } */
export function initSend(c) { ctx = c; kick(20000); window.addEventListener('online', () => kick(5000)); }
/** Bald nachsehen, ob etwas zu senden ist (mehrere Fehler kurz nacheinander gehen zusammen durch) */
export function kick(ms = 12000) { if (!ctx?.on()) return; clearTimeout(timer); timer = setTimeout(run, ms); }

export async function run() {
  clearTimeout(timer); if (running || !ctx?.on()) return; const token = ctx.token(), s = state(), today = new Date().toDateString();
  if (!okToken(token) || s.stop || navigator.onLine === false) return;
  if (s.day !== today) { s.day = today; s.n = 0; }
  if (Date.now() < s.wait) { timer = setTimeout(run, Math.min(s.wait - Date.now() + 500, 3600000)); return; }
  const e = errors().filter(due).sort((a, b) => a.a - b.a)[0]; if (!e || s.n >= PER_DAY) return;
  running = true;
  try {
    const { title, body } = buildAuto(e, ctx.info()); let nr = (await existing(token)).get(e.f) || s.sent[e.f]?.nr || 0;
    if (nr) try { await api(token, `${API}/${nr}/comments`, { body: `Tritt auch in ${e.v || '?'} auf.\n\n${body}` }); }
    catch (x) { oops(x); if (x.status !== 404 && x.status !== 410) throw x; known?.m.delete(e.f); nr = 0; }   // dort inzwischen gelöscht: neu anlegen
    if (!nr) { nr = (await api(token, API, { title, body, labels: ['bug', 'automatisch'] }))?.number; if (!Number.isInteger(nr)) throw new Error('GitHub hat nicht wie erwartet geantwortet'); known?.m.set(e.f, nr); }
    s.sent[e.f] = { v: e.v, nr, t: Date.now() }; s.n++; s.bad = ''; s.fails = 0; s.wait = Date.now() + GAP; ctx.done?.('sent', nr);
  } catch (x) { oops(x);
    s.bad = why(x);
    if (x.status === 422) s.sent[e.f] = { v: e.v, nr: 0, t: Date.now() };   // diese eine Meldung nicht endlos versuchen
    else if ([401, 403, 404, 410].includes(x.status) && !limited(x)) { s.stop = true; ctx.done?.('stop', s.bad); }
    else { s.fails = Math.min(6, (s.fails || 0) + 1); s.wait = Date.now() + 5 * 60000 * 2 ** (s.fails - 1); }
    oops(x);
  } finally { running = false; save(); }
  if (!s.stop && errors().some(due)) kick(Math.max(1000, s.wait - Date.now()));
}
