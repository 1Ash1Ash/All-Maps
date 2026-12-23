// Netzwerkzugriff. In der Android-App laufen alle Anfragen über die native
// Brücke (OkHttp): kein CORS-Problem, eigener User-Agent, kein Server dazwischen.
// Im normalen Browser (Vorschau) wird fetch/WebSocket verwendet.

const native = window.UmsichtNative || null;
const pending = new Map();
let seq = 0;

window.__umsichtHttp = (id, status, body) => {
  const p = pending.get(id);
  // große Antworten liegen in der App bereit (nicht über den Haupt-Thread geschickt) – abholen, auch wenn verspätet
  if (body === null && native?.httpBody) { try { body = native.httpBody(id); } catch { body = ''; } }
  if (!p) return;
  pending.delete(id);
  clearTimeout(p.t);
  if (status <= 0) p.reject(new Error(friendly(body)));
  else p.resolve({ status, text: body });
};

// Technische Fehlermeldungen verständlich auf Deutsch
function friendly(msg) {
  const m = String(msg || '');
  if (/resolve host|no address|UnknownHost|failed to connect|ENETUNREACH|network is unreachable|Failed to fetch/i.test(m)) return 'keine Internetverbindung';
  if (/timeout|timed out/i.test(m)) return 'Zeitüberschreitung';
  if (/canceled|cancelled|abort/i.test(m)) return 'abgebrochen';
  if (/SSL|certificate|handshake/i.test(m)) return 'sichere Verbindung fehlgeschlagen';
  if (/zu groß|Nur HTTPS/i.test(m)) return m;
  return 'Netzwerkfehler';
}
const HTTP_TEXT = { 400: 'ungültige Anfrage', 401: 'Schlüssel ungültig', 403: 'Zugriff verweigert', 404: 'nicht gefunden',
  429: 'zu viele Anfragen, bitte später', 500: 'Serverfehler', 502: 'Server nicht erreichbar', 503: 'Dienst gerade nicht verfügbar', 504: 'Server antwortet nicht' };

// Dienste, die „zu viele Anfragen“ (HTTP 429) gemeldet haben, 60 s lang nicht erneut anfragen (Fair Use)
const hostCool = new Map();
const hostOf = (url) => { try { return new URL(url).host; } catch { return ''; } };

const aborted = () => Object.assign(new Error('abgebrochen'), { aborted: true });

/** signal (optional): Anfrage abbrechen, wenn die Antwort nicht mehr gebraucht wird → Fehler mit aborted = true */
export async function httpText(url, { method = 'GET', body = null, headers = {}, timeoutMs = 30000, signal = null } = {}) {
  const host = hostOf(url);
  const until = hostCool.get(host) || 0;
  if (until > Date.now()) {
    const err = new Error(`Zu viele Anfragen – Pause, neuer Versuch in ${Math.ceil((until - Date.now()) / 1000)} s`);
    err.status = 429;
    throw err;
  }
  if (signal?.aborted) throw aborted();
  let res, onAbort = null;
  if (native) {
    const id = 'h' + (++seq);
    res = await new Promise((resolve, reject) => {
      // Sicherheitsnetz: meldet die App nie zurück, hängt sonst die Funktion dauerhaft („lädt …“)
      const t = setTimeout(() => { if (pending.delete(id)) reject(new Error('Zeitüberschreitung')); }, Math.min(timeoutMs, 120000) + 15000);
      pending.set(id, { resolve, reject, t });
      onAbort = () => {
        if (!pending.delete(id)) return;
        clearTimeout(t);
        try { native.httpCancel?.(id); } catch { /* Antwort wird dann einfach verworfen */ }
        reject(aborted());
      };
      signal?.addEventListener('abort', onAbort);
      try { native.http(id, method, url, body || '', JSON.stringify(headers), timeoutMs); }
      catch (e) { clearTimeout(t); pending.delete(id); reject(new Error(friendly(e?.message))); }
    }).finally(() => signal?.removeEventListener('abort', onAbort));
  } else {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    onAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onAbort);
    try {
      const r = await fetch(url, { method, body, headers, signal: ctrl.signal });
      res = { status: r.status, text: await r.text() };
    } catch (e) { throw signal?.aborted ? aborted() : new Error(friendly(e.message)); }
    finally { clearTimeout(t); signal?.removeEventListener('abort', onAbort); }
  }
  if (res.status < 200 || res.status >= 300) {
    const err = new Error(`${HTTP_TEXT[res.status] || 'Fehler'} (HTTP ${res.status})`);
    err.status = res.status;
    if (res.status === 429 && host) hostCool.set(host, Date.now() + 60000);
    throw err;
  }
  return res.text;
}

export async function httpJson(url, opts) {
  const text = await httpText(url, opts);
  try { return JSON.parse(text); } catch { throw new Error('ungültige Antwort vom Server'); }
}

// --- WebSocket ---------------------------------------------------------------
const sockets = new Map();
window.__umsichtWs = (id, type, data) => {
  const s = sockets.get(id);
  if (!s) return;
  if (type === 'open') s.onopen && s.onopen();
  else if (type === 'message') s.onmessage && s.onmessage(data);
  else if (type === 'batch') {
    let list = [];
    try { list = JSON.parse(data); } catch { /* defekt */ }
    if (Array.isArray(list)) for (const m of list) if (s.onmessage && typeof m === 'string') s.onmessage(m);
  }
  else if (type === 'error') s.onerror && s.onerror(data);
  else if (type === 'close') { sockets.delete(id); s.onclose && s.onclose(data); }
};

export function openSocket(url) {
  const s = { onopen: null, onmessage: null, onerror: null, onclose: null };
  if (native) {
    const id = 'w' + (++seq);
    sockets.set(id, s);
    s.send = (text) => native.wsSend(id, text);
    s.close = () => native.wsClose(id);
    native.wsOpen(id, url);
  } else {
    const ws = new WebSocket(url);
    ws.onopen = () => s.onopen && s.onopen();
    ws.onmessage = async (e) => s.onmessage && s.onmessage(typeof e.data === 'string' ? e.data : await e.data.text());
    ws.onerror = () => s.onerror && s.onerror('WebSocket-Fehler');
    ws.onclose = (e) => s.onclose && s.onclose(e.reason || '');
    s.send = (t) => ws.send(t);
    s.close = () => ws.close();
  }
  return s;
}

// Nur harmlose Link-Arten nach außen geben (kein javascript:, intent:, file: …)
const SAFE_LINK = /^(https?:\/\/|geo:|tel:|mailto:)/i;
// Live-Bild/Webseite in der App ansehen (eigener, abgeschotteter Betrachter); ohne App: neuer Tab
export function openViewer(url, title = '') {
  url = String(url || '').trim();
  if (!/^https?:\/\//i.test(url)) return;
  if (native && typeof native.openViewer === 'function') native.openViewer(url, String(title).slice(0, 80));
  else window.open(url, '_blank', 'noopener');
}
/** App eines Leih-Anbieters öffnen (url = Link zum Fahrzeug, darf fehlen); nicht installiert: Play Store */
export function openRental(app, url = '') {
  if (!/^[a-z]\w*(\.\w+)+$/i.test(app || '')) { openExternal(url); return; }
  if (native && typeof native.openRental === 'function') native.openRental(app, String(url || ''));
  else openExternal('https://play.google.com/store/apps/details?id=' + app);
}
export function openExternal(url) {
  url = String(url || '').trim();
  if (!SAFE_LINK.test(url)) return;
  if (native) native.openExternal(url);
  else window.open(url, '_blank', 'noopener');
}

export const isNative = !!native;

// Allgemeiner asynchroner Aufruf der App (z. B. Fotos): Ergebnis über Rückruf
const calls = new Map();
window.__umsichtCb = (id, result) => {
  const c = calls.get(id);
  if (!c) return;
  calls.delete(id);
  c(result);
};
export function nativeCall(method, ...args) {
  if (!native || typeof native[method] !== 'function') return Promise.reject(new Error('Nur in der Android-App verfügbar'));
  const id = 'c' + (++seq);
  return new Promise((resolve) => { calls.set(id, resolve); native[method](id, ...args); });
}
export function nativeHas(method) { return !!(native && typeof native[method] === 'function'); }
/** Schlägt ein Aufruf fehl, landet das im Fehlerprotokoll; die Bedienung läuft trotzdem weiter */
export function nativeSync(method, ...args) {
  if (!nativeHas(method)) return null;
  try { return native[method](...args); } catch (e) { setTimeout(() => { throw e; }); return null; }
}
