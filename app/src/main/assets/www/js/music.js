// Musiksteuerung während einer Route: zurück, Wiedergabe/Pause, weiter. Bedient die App, die zuletzt Musik gespielt hat (Music.kt).
import { ic } from './icons.js';
import { nativeHas, nativeSync } from './net.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Songtitel: braucht in Android „Zugriff auf Benachrichtigungen“ */
export const songCan = () => nativeHas('songAllowed'), songOk = () => songCan() && nativeSync('songAllowed') === true;

/** ctx: { settings, toast } → { show(b): Route läuft, sync(): Einstellung geändert } */
export function createMusic({ settings, toast }) {
  let nav = false, el = null, on = false, song = null, songOn = false, waitT = 0, openT = 0;
  const can = () => nativeHas('mediaKey');
  function draw(open = false) {
    if (!el) return; clearTimeout(openT);
    const b = (k, g, t) => `<button data-mk="${k}" aria-label="${t}">${ic(g)}</button>`;
    el.classList.toggle('open', open);
    el.innerHTML = open ? `<button data-mk="open">${ic('music', 'ic sm')} Musik-App öffnen</button>` : b('prev', 'skip-back', 'Voriger Titel') + b('toggle', on ? 'pause' : 'play', on ? 'Musik anhalten' : 'Musik abspielen') + b('next', 'skip-forward', 'Nächster Titel') + (song?.t ? `<div class="song" role="status"><b>${esc(song.t)}</b>${song.a ? `<small>${esc(song.a)}</small>` : ''}</div>` : '');
    if (open) openT = setTimeout(draw, 8000);
  }
  function state(b) { on = !!b; if (on) clearTimeout(waitT); if (el && !(el.classList.contains('open') && !on)) draw(); }
  function tap(k) {
    if (k === 'open') { draw(); if (nativeSync('mediaOpen') === false) toast('Keine Musik-App gefunden'); return; }
    if (nativeSync('mediaKey', k) === false) { toast('Musiksteuerung geht auf diesem Gerät nicht'); return; }
    // Reagiert keine App (seit dem Einschalten lief noch keine Musik), hilft nur, sie selbst zu öffnen
    clearTimeout(waitT); if (k === 'toggle' && !on) waitT = setTimeout(() => { if (!on) draw(true); }, 2500);
  }
  /** Titel nur, solange die Knöpfe da sind, der Schalter an ist und Android es erlaubt */
  function songs() { const want = !!el && settings.get().songTitle && songOk(); if (want === songOn) return; songOn = want; if (!want) { song = null; if (el) draw(); } nativeSync('songWatch', want); }
  function sync() {
    bar(); if (songCan()) songs();
  }
  function bar() {
    const want = nav && can() && settings.get().navMusic; if (want === !!el) return;
    document.body.classList.toggle('has-music', want);
    if (!want) { clearTimeout(waitT); clearTimeout(openT); el.remove(); el = null; nativeSync('mediaWatch', false); return; }
    el = document.createElement('div'); el.id = 'navMusic'; el.className = 'nav-music'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Musik');
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-mk]'); if (b) tap(b.dataset.mk); });
    document.body.appendChild(el); on = nativeSync('mediaWatch', true) === true; draw();
  }
  window.__umsichtMusic = state; window.__umsichtSong = (t, a) => { song = { t: String(t || ''), a: String(a || '') }; if (el && !el.classList.contains('open')) draw(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && el && songCan()) songs(); });   // zurück aus den Android-Einstellungen
  return { can, show(b) { nav = b; sync(); }, sync };
}
