// Musiksteuerung während einer Route: zurück, Wiedergabe/Pause, weiter. Bedient die App, die zuletzt Musik gespielt hat (Music.kt).
import { ic } from './icons.js';
import { nativeHas, nativeSync } from './net.js';

/** ctx: { settings, toast } → { show(b): Route läuft, sync(): Einstellung geändert } */
export function createMusic({ settings, toast }) {
  let nav = false, el = null, on = false, waitT = 0, openT = 0;
  const can = () => nativeHas('mediaKey');
  function draw(open = false) {
    if (!el) return; clearTimeout(openT);
    const b = (k, g, t) => `<button data-mk="${k}" aria-label="${t}">${ic(g)}</button>`;
    el.classList.toggle('open', open);
    el.innerHTML = open ? `<button data-mk="open">${ic('music', 'ic sm')} Musik-App öffnen</button>` : b('prev', 'skip-back', 'Voriger Titel') + b('toggle', on ? 'pause' : 'play', on ? 'Musik anhalten' : 'Musik abspielen') + b('next', 'skip-forward', 'Nächster Titel');
    if (open) openT = setTimeout(draw, 8000);
  }
  function state(b) { on = !!b; if (on) clearTimeout(waitT); if (el && !(el.classList.contains('open') && !on)) draw(); }
  function tap(k) {
    if (k === 'open') { draw(); if (nativeSync('mediaOpen') === false) toast('Keine Musik-App gefunden'); return; }
    if (nativeSync('mediaKey', k) === false) { toast('Musiksteuerung geht auf diesem Gerät nicht'); return; }
    // Reagiert keine App (seit dem Einschalten lief noch keine Musik), hilft nur, sie selbst zu öffnen
    clearTimeout(waitT); if (k === 'toggle' && !on) waitT = setTimeout(() => { if (!on) draw(true); }, 2500);
  }
  function sync() {
    const want = nav && can() && settings.get().navMusic; if (want === !!el) return;
    document.body.classList.toggle('has-music', want);
    if (!want) { clearTimeout(waitT); clearTimeout(openT); el.remove(); el = null; nativeSync('mediaWatch', false); return; }
    el = document.createElement('div'); el.id = 'navMusic'; el.className = 'nav-music'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Musik');
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-mk]'); if (b) tap(b.dataset.mk); });
    document.body.appendChild(el); on = nativeSync('mediaWatch', true) === true; draw();
  }
  window.__umsichtMusic = state;
  return { can, show(b) { nav = b; sync(); }, sync };
}
