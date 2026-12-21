// Fehler melden: Die App merkt sich die letzten Fehler (nur im Speicher, nichts wird gespeichert oder gesendet)
// und baut auf Wunsch eine Meldung, die als vorausgefülltes GitHub-Issue im Browser geöffnet wird.
// Abgeschickt wird sie dort erst vom Nutzer selbst (mit eigenem GitHub-Konto) – die App enthält kein Token.
// Datenschutz: keine Koordinaten, keine Suchbegriffe, keine Schlüssel/Token, keine Gerätekennung.

export const ISSUE_URL = 'https://github.com/1Ash1Ash/All-Maps/issues/new';
const MAX = 40;
const log = [];

// Alles entfernen, was Standort, Schlüssel oder Inhalte verraten könnte
export function scrub(v) {
  return String(v ?? '')
    .replace(/(https?:\/\/[^\s?#'"]+)[?#][^\s'")]*/gi, '$1?…')        // Abfrageteil von Adressen (Schlüssel, Koordinaten)
    .replace(/\b(key|token|apikey|api_key|auth|password|secret)=\S+/gi, '$1=…')
    .replace(/-?\d{1,3}\.\d{3,}/g, '#.#')                               // Kommazahlen (Koordinaten)
    .replace(/\b[A-Za-z0-9_-]{28,}\b/g, '[…]')                          // lange Kennungen/Token
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[E-Mail]')
    .replace(/\s+/g, ' ')
    .trim();
}

function push(kind, msg, stack) {
  const text = scrub(msg).slice(0, 300);
  if (!text) return;
  const last = log[log.length - 1];
  if (last && last.text === text) { last.n++; last.t = Date.now(); return; }
  log.push({ t: Date.now(), kind, text, stack: scrub(stack || '').slice(0, 500), n: 1 });
  if (log.length > MAX) log.shift();
}

// Quelle einer Stack-Zeile auf den Dateinamen kürzen (ohne Host)
const shortStack = (s) => String(s || '').split('\n').slice(0, 4).map((l) => l.replace(/https?:\/\/[^/\s]+\//g, '').trim()).join(' | ');

if (typeof window !== 'undefined' && !window.__bugLog) {
  window.__bugLog = true;
  window.addEventListener('error', (e) => {
    if (e.target && e.target !== window) return; // Bild/Kachel nicht geladen – kein Programmfehler
    push('Fehler', e.message || 'Fehler', shortStack(e.error?.stack) || `${String(e.filename || '').replace(/^.*\//, '')}:${e.lineno}:${e.colno}`);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    push('Promise', r?.message || String(r), shortStack(r?.stack));
  });
  const ce = console.error.bind(console);
  console.error = (...a) => { try { push('console', a.map((x) => (x?.message || (typeof x === 'string' ? x : ''))).join(' ')); } catch { /* egal */ } ce(...a); };
}

export const errorCount = () => log.length;
export function noteError(where, err) { push(where, err?.message || String(err), shortStack(err?.stack)); }

function sysInfo() {
  const ua = navigator.userAgent || '';
  const android = (ua.match(/Android [\d.]+/) || [''])[0];
  const chrome = (ua.match(/Chrome\/(\d+)/) || ['', ''])[1];
  return [android || 'kein Android (Browser)', chrome ? `WebView/Chrome ${chrome}` : '', `Bildschirm ${screen.width}×${screen.height} @${devicePixelRatio}x`].filter(Boolean).join(' · ');
}

/** Meldungstext bauen. info: { version, beta, build, style, layers[], base, nav, extra } */
export function buildReport(desc, info) {
  const lines = [];
  lines.push('### Beschreibung', '', String(desc || '').trim().slice(0, 3000) || '_(keine Beschreibung)_', '');
  lines.push('### App', '',
    `- Version: ${info.version || '?'}${info.beta ? ' (Beta)' : ''}${info.build ? ` · erstellt ${info.build}` : ''}`,
    `- System: ${sysInfo()}`,
    `- Design: ${info.style || '?'} · Karte: ${info.base || '?'} · Fahrt aktiv: ${info.nav ? 'ja' : 'nein'}`,
    `- Ebenen an: ${(info.layers || []).join(', ') || 'keine'}`);
  if (info.extra) lines.push(`- ${scrub(info.extra).slice(0, 300)}`);
  lines.push('', `### Letzte Fehler (${log.length})`, '');
  if (!log.length) lines.push('_keine aufgezeichnet_');
  else {
    lines.push('```');
    for (const e of log.slice().reverse()) {
      const ago = Math.round((Date.now() - e.t) / 1000);
      lines.push(`[vor ${ago < 120 ? ago + ' s' : Math.round(ago / 60) + ' min'}] ${e.kind}${e.n > 1 ? ` ×${e.n}` : ''}: ${e.text}`);
      if (e.stack) lines.push(`    ${e.stack}`);
    }
    lines.push('```');
  }
  lines.push('', '<sub>Gesendet über „Fehler melden“ in der App. Ohne Standort, Suchbegriffe und Schlüssel.</sub>');
  return lines.join('\n');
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
