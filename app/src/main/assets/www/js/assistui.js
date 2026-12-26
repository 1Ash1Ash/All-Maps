// Assistenten-Apps (Early Access): Freigabe-Fenster, Seite in den Einstellungen und die Aufträge, die All-Maps selbst ausführt
// (Ort zeigen, Zielführung, Ebenen, Ton). Wer etwas darf, prüft Assist.kt; reine Auskünfte gibt assist.js auch bei geschlossener Karte.
import { ic } from './icons.js';
import { nativeHas, nativeSync, openExternal } from './net.js';
import { LAYER_BY_ID } from './layers.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DOC = 'https://github.com/1Ash1Ash/All-Maps/blob/main/docs/ASSISTENT.md';
/** [Freigabe, Symbol, Name, Erklärung, Farbe] */
const RIGHTS = [['search', 'search', 'Suchen und planen', 'Orte, Öffnungszeiten, Routen, Abfahrten', '#38bdf8'], ['map', 'map-pin', 'Karte bedienen', 'Orte zeigen, Zielführung starten und beenden, Ebenen und Ton schalten', '#a78bfa'],
  ['place', 'locate-fixed', 'Standort und eigene Orte', 'Wo du bist, Zuhause, Arbeit, geparktes Auto, Stand der Fahrt', '#34d399']];
/** Werkzeug → [Symbol, Text im Verlauf, Farbe] */
const DID = { search_places: ['search', 'Ort gesucht', '#38bdf8'], find_nearby: ['search', 'Umgebung durchsucht', '#38bdf8'], plan_route: ['route', 'Route geplant', '#38bdf8'], departures: ['train-front', 'Abfahrten abgerufen', '#38bdf8'], show_on_map: ['map-pin', 'Ort gezeigt', '#a78bfa'], start_navigation: ['navigation', 'Zielführung gestartet', '#a78bfa'],
  stop_navigation: ['x', 'Zielführung beendet', '#a78bfa'], set_layer: ['layers', 'Ebene geschaltet', '#a78bfa'], set_sound: ['volume-2', 'Ton umgeschaltet', '#a78bfa'], my_location: ['locate-fixed', 'Standort abgerufen', '#34d399'], saved_places: ['star', 'Eigene Orte abgerufen', '#34d399'], navigation_status: ['clock', 'Stand der Fahrt abgerufen', '#34d399'] };
const SOUNDS = { voice: 'Ansagen an', tone: 'Nur Töne', off: 'Stumm' };
export const EARLY = '<span class="beta-tag early">Early Access</span>';
const sw = (attr, on, label) => `<label class="switch"><input type="checkbox" ${attr} aria-label="${label}" ${on ? 'checked' : ''}><span></span></label>`;

/** ctx: { toast, routing, navQuiet(), popupOpen(), pageOpen(), show(hit), near(), setLayer, enabled(id), setSound, closeAll() } */
export function createAssist(ctx) {
  const can = nativeHas('assistState'); let pop = null, asked = {}, later = 0, busy = false, lastDo = 0, note = null, noteT = 0;
  const state = () => { try { const s = JSON.parse(nativeSync('assistState') || '{}'); return { on: s.on !== false, apps: Array.isArray(s.apps) ? s.apps : [], log: Array.isArray(s.log) ? s.log : [] }; } catch ($e) { oops($e); return { on: true, apps: [], log: [] }; } };
  const save = (pkg, st, rights = {}) => { nativeSync('assistSet', pkg, st, JSON.stringify(rights)); if (ctx.pageOpen()) page(); };

  // ------------------------------------------------------------- Freigabe
  /** Fenster „… möchte All-Maps benutzen“. Ohne Antwort bleibt der Zugriff abgelehnt */
  function ask(a) {
    pop?.remove(); pop = document.createElement('div'); pop.id = 'assistPop'; pop.className = 'pop-wrap'; asked[a.pkg] = a.last;
    pop.innerHTML = `<div class="pop" role="alertdialog" aria-modal="true" aria-labelledby="asT" aria-describedby="asD"><div class="tour-head"><div class="pop-ico">${ic('sparkles')}</div><h3 id="asT">„${esc(a.name)}“ möchte All-Maps benutzen</h3></div>
      <p id="asD" class="muted">Andere App auf diesem Handy (<span class="pkg">${esc(a.pkg)}</span>). Bis du zustimmst, bekommt sie nichts. Was darf sie?</p>${a.changed ? `<p class="as-warn">${ic('triangle-alert', 'ic sm')} <span>Diese App trägt eine andere Signatur als beim letzten Mal. Erlaube sie nur, wenn du sie selbst neu installiert hast.</span></p>` : ''}
      <div class="list">${RIGHTS.map(([k, i, n, d, c]) => `<div class="row" style="--c:${c}"><div class="ico">${ic(i)}</div><div class="txt"><b>${n}</b><small>${d}</small></div>${sw(`data-r="${k}"`, a.rights?.[k], n)}</div>`).join('')}</div>
      <p class="muted small">Blitzerwarner, Schlüssel, Updates und Notruf bleiben immer gesperrt. Ändern kannst du alles in den Einstellungen unter „Assistenten-Apps“. ${EARLY}</p>
      <div class="btn-row"><button class="btn" data-no>Nicht erlauben</button><button class="btn primary" data-yes>Erlauben</button></div></div>`;
    pop.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return; const r = Object.fromEntries([...pop.querySelectorAll('[data-r]')].map((x) => [x.dataset.r, x.checked]));
      if (b.hasAttribute('data-yes')) { if (!Object.values(r).some(Boolean)) { ctx.toast('Bitte mindestens eine Freigabe einschalten oder „Nicht erlauben“ wählen'); return; } save(a.pkg, 'ok', r); ctx.toast(`„${a.name}“ darf All-Maps jetzt benutzen. Versuch es dort noch einmal`); } else { save(a.pkg, 'no'); ctx.toast(`„${a.name}“ bekommt keinen Zugriff`); }
      close(); check();
    };
    nativeSync('assistShield', true); document.body.appendChild(pop); pop.querySelector('[data-no]').focus({ preventScroll: true });
  }
  function close() { pop?.remove(); pop = null; nativeSync('assistShield', false); }
  /** Wartet eine App auf Erlaubnis? Nie während einer Fahrt und nicht über ein anderes Fenster; nach „Zurück“ erst beim nächsten Versuch der App wieder */
  function check() {
    clearTimeout(later); if (!can || document.hidden || pop) return;
    const s = state(), a = s.on && s.apps.find((x) => x.state === 'wait' && asked[x.pkg] !== x.last); if (!a) return;
    if (ctx.navQuiet() || ctx.popupOpen()) { later = setTimeout(check, 3000); return; }
    ask(a);
  }

  // ------------------------------------------------------------- Seite in den Einstellungen
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} min` : m < 1440 ? `vor ${Math.round(m / 60)} h` : `am ${new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' })}`; };
  const when = (t) => { const d = new Date(t), h = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? h : `${d.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' })} ${h}`; };
  function page() {
    const el = document.getElementById('assistBody'); if (!el) return; const s = state(), by = (k) => s.apps.filter((a) => a.state === k), wait = by('wait'), ok = by('ok'), no = by('no');
    const head = (a, sub) => `<div class="row"><div class="ico">${ic('sparkles')}</div><div class="txt"><b>${esc(a.name)}</b><small class="pkg">${esc(a.pkg)}</small><small>${sub}</small></div></div>`;
    el.innerHTML = `<div class="field"><p style="margin:0 0 6px">${EARLY}</p><small>Ein KI-Assistent auf diesem Handy kann All-Maps benutzen: Orte suchen, Routen planen, die Zielführung starten. Die Funktion ist neu und wird noch ausgebaut. Jede App wird beim ersten Mal abgelehnt, bis du sie hier erlaubst.</small></div>
      <div class="list"><div class="row"><div class="ico">${ic('plug')}</div><div class="txt"><b>Zugriff für andere Apps</b><small>${s.on ? 'Nur Apps, die du erlaubst.' : 'Aus: Alle Anfragen werden abgelehnt.'}</small></div>${sw('id="assistOn"', s.on, 'Zugriff für andere Apps')}</div></div>
      ${s.on && wait.length ? `<div class="group-title">Wartet auf deine Antwort</div>${wait.map((a) => `<div class="list">${head(a, `Hat ${ago(a.last)} angefragt und wurde abgelehnt`)}</div><div class="btn-row"><button class="btn primary" data-ask="${esc(a.pkg)}">Ansehen und entscheiden</button><button class="btn" data-no="${esc(a.pkg)}">Nicht erlauben</button></div>`).join('')}` : ''}
      ${s.on ? `<div class="group-title">Verbunden</div>${ok.length ? ok.map((a) => `<div class="list">${head(a, `Zuletzt ${ago(a.last)}`)}${RIGHTS.map(([k, i, n, d, c]) => `<div class="row" style="--c:${c}"><div class="ico">${ic(i)}</div><div class="txt"><b>${n}</b>${k === 'place' && !a.rights?.[k] ? '<small>Aus: Die App bekommt nicht zu sehen, wo du bist.</small>' : `<small>${d}</small>`}</div>${sw(`data-pkg="${esc(a.pkg)}" data-r="${k}"`, a.rights?.[k], n)}</div>`).join('')}</div>
        <div class="btn-row"><button class="btn" data-del="${esc(a.pkg)}">${ic('trash-2', 'ic sm')} Zugriff entfernen</button></div>`).join('') : '<div class="field"><small>Noch keine App. Sobald eine App das erste Mal anfragt, erscheint sie hier.</small></div>'}` : ''}
      ${no.length ? `<div class="group-title">Abgelehnt</div>${no.map((a) => `<div class="list">${head(a, `Zuletzt ${ago(a.last)}`)}</div><div class="btn-row"><button class="btn" data-ask="${esc(a.pkg)}">Doch erlauben</button><button class="btn" data-del="${esc(a.pkg)}">Vergessen</button></div>`).join('')}` : ''}
      ${s.log.length ? `<div class="group-title">Zuletzt benutzt</div><div class="list">${s.log.slice(0, 20).map((x) => { const [i, t, c] = DID[x.tool] || ['sparkles', x.tool, '#94a3b8'], a = s.apps.length > 1 && s.apps.find((q) => q.pkg === x.pkg); return `<div class="row" style="--c:${c}"><div class="ico">${ic(i)}</div><div class="txt"><b>${esc(t)}</b><small>${esc([when(x.t), x.text, a && a.name].filter(Boolean).join(' · '))}</small></div></div>`; }).join('')}</div><div class="field"><small>Diese Liste bleibt auf dem Handy und wird nach sieben Tagen gelöscht.</small></div>` : ''}
      <div class="group-title">Für Entwickler</div><div class="btn-row"><button class="btn" id="assistDoc">${ic('link', 'ic sm')} Anleitung und Kotlin-Datei</button></div>`;
  }
  document.getElementById('assistBody')?.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (b.id === 'assistDoc') openExternal(DOC);
    else if (d.ask) { const a = state().apps.find((x) => x.pkg === d.ask); if (a) ask(a); }
    else if (d.no) { save(d.no, 'no'); }
    else if (d.del) { nativeSync('assistRemove', d.del); page(); }
  });
  document.getElementById('assistBody')?.addEventListener('change', (e) => {
    const t = e.target, d = t.dataset;
    if (t.id === 'assistOn') { nativeSync('assistOn', t.checked); page(); } else if (d.pkg) save(d.pkg, 'ok', { [d.r]: t.checked });
  });

  // ------------------------------------------------------------- Aufträge
  const fail = (code, message) => Object.assign(new Error(message), { code });
  /** Karte oben: wer die Zielführung gestartet hat, mit „Abbrechen“ */
  function tell(name) {
    clearTimeout(noteT); note?.remove(); note = document.createElement('div'); note.className = 'card assist-note'; note.setAttribute('role', 'status');
    note.innerHTML = `<div class="pop-ico">${ic('sparkles')}</div><div class="txt"><b>${esc(name)}</b><span>hat die Zielführung gestartet</span></div><button class="btn">Abbrechen</button>`;
    note.querySelector('button').onclick = () => { hush(); ctx.routing.end(); }; document.body.appendChild(note); noteT = setTimeout(hush, 12000);
  }
  function hush() { clearTimeout(noteT); note?.remove(); note = null; }
  const DO = {
    async show_on_map(a, env, name) {
      const { find1, houseNote, point } = await import('./assist.js'), p = point(a.lat, a.lon), h = p ? { title: String(a.name || a.place || '').trim().slice(0, 80) || `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`, kind: 'Ort', glyph: 'map-pin', g: 'addr', zoom: 17, ...p } : await find1(a.place, ctx.near(), true);
      ctx.closeAll(); ctx.show(h); ctx.toast(`${name} zeigt: ${h.title}`); const note = !p && !h.own ? houseNote(String(a.place), h, !!env.place) : '';
      return { ...(p || env.place ? { shown: h.title, lat: h.lat, lon: h.lon } : { shown: String(a.place) }), ...(note ? { note } : {}) };   // sonst verriete der nächste Treffer, wo der Nutzer ist
    },
    async start_navigation(a, env, name) {
      const { houseNote, iso, modeOf, point, resolve } = await import('./assist.js'), p = point(a.lat, a.lon), mode = modeOf(a.mode), to = p ? { ...p, name: String(a.name || a.to || '').trim().slice(0, 80) || 'Ziel' } : await resolve(a.to || a.name, ctx.near(), true, mode === 'transit');
      ctx.closeAll(); const err = await ctx.routing.go(to, mode); if (err) throw fail('no_route', err);
      tell(name); const s = ctx.routing.status(), known = env.place && s, wrong = to.note || ''; if (wrong) ctx.toast(wrong); return { started: true, to: p || env.place ? to.name : String(a.to || a.name), mode, ...(wrong ? { note: env.place ? wrong : houseNote(String(a.to || a.name), { title: to.name, kind: to.kind, sub: to.sub }, false) } : {}), ...(known ? { arrival: iso(s.at), duration_min: Math.max(1, Math.round((s.at - Date.now()) / 60000)) } : {}) };
    },
    async stop_navigation(a, env, name) { const was = ctx.routing.end(); hush(); if (was) ctx.toast(`${name}: Zielführung beendet`); return was ? { stopped: true } : { stopped: false, message: 'Es läuft keine Zielführung.' }; },
    async set_layer(a, env, name) {
      const l = Object.hasOwn(LAYER_BY_ID, a.layer) && !/^(speedcams|photos)$/.test(a.layer) ? LAYER_BY_ID[a.layer] : null; if (!l) throw fail('unknown_layer', 'Diese Ebene gibt es nicht oder sie ist für andere Apps gesperrt.');
      const { yes } = await import('./assist.js'), on = yes(a.on); if (ctx.enabled(l.id) !== on) ctx.setLayer(l.id, on); ctx.toast(`${name}: ${l.name} ${on ? 'an' : 'aus'}`); return { layer: l.id, on };
    },
    async set_sound(a, env, name) { if (!Object.hasOwn(SOUNDS, a.mode)) throw fail('unknown_mode', 'mode muss voice, tone oder off sein.'); ctx.setSound(a.mode); ctx.toast(`${name}: ${SOUNDS[a.mode]}`); return { mode: a.mode }; },
    async navigation_status() {
      const s = ctx.routing.status(); if (!s) return { running: false }; const { iso } = await import('./assist.js'), m = Math.max(0, Math.round((s.at - Date.now()) / 60000));
      return { running: true, mode: s.mode, to: s.to, ...(s.done ? { arrived: true } : { arrival: iso(s.at), remaining_min: m }), ...(s.left != null && !s.done ? { remaining_km: +(s.left / 1000).toFixed(1) } : {}), ...(s.step ? { next: `${s.step.text}${s.step.way ? `, ${s.step.way}` : ''}`, next_in_m: Math.round(s.step.in / 10) * 10 } : {}),
        ...(s.ride ? { ride: { line: s.ride.line, from: s.ride.from, departure: iso(s.ride.dep), ...(s.ride.track ? { platform: s.ride.track } : {}), to: s.ride.to, arrival: iso(s.ride.arr) } } : {}) };
    },
  };
  /** Aufträge nacheinander abholen und ausführen */
  async function work() {
    if (!can || busy) return; busy = true;
    try {
      for (let raw; (raw = nativeSync('assistTask'));) {
        let t; try { t = JSON.parse(raw); } catch ($e) { oops($e); continue; } lastDo = Date.now();
        let r; try {
          const args = JSON.parse(t.args), env = JSON.parse(t.env); if (!Object.hasOwn(DO, t.tool)) throw fail('unknown', 'Dieses Werkzeug gibt es nicht.');
          r = { ok: true, data: await DO[t.tool](args && typeof args === 'object' ? args : {}, env, String(t.name || 'Assistent')) };
        } catch (e) { oops(e); r = { ok: false, error: e.code || 'failed', message: e.code ? e.message : 'Das hat in All-Maps nicht geklappt.' }; if (!document.hidden) ctx.toast(`${t.name}: ${r.message}`); }
        nativeSync('assistDone', t.id, JSON.stringify(r));
      }
    } finally { busy = false; }
  }
  /** Erst, wenn die ganze Oberfläche bereit ist */
  function boot() {
    if (!can) return;
    window.__umsichtAssist = () => { work(); check(); if (ctx.pageOpen()) page(); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) window.__umsichtAssist(); });
    work(); setTimeout(check, 1200);
  }
  return { page, boot, recent: () => busy || Date.now() - lastDo < 5000, back() { if (!pop) return false; close(); check(); return true; } };
}
