// Stimme der Ansagen wählen: die des Handys oder eigene Dateien im Piper-Format (Voices.kt rechnet auf dem Handy, nichts geht ins Internet).
import { ic } from './icons.js';
import { nativeCall, nativeHas, nativeSync, openExternal } from './net.js';
import { LANGS, langAdj, voiceInfo, voiceLang } from './voice.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GET = { de: 'https://huggingface.co/rhasspy/piper-voices/tree/main/de/de_DE', en: 'https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US' };
const QUAL = { x_low: 'einfache Qualität', low: 'einfache Qualität', medium: 'mittlere Qualität', high: 'hohe Qualität' };
const TEMPO = [[0.85, 'Langsam'], [1, 'Normal'], [1.2, 'Schnell']];
let lang; const langName = (l) => { try { return (lang ||= new Intl.DisplayNames(['de'], { type: 'language' })).of(l.split(/[-_]/)[0]); } catch ($e) { oops($e); return l; } };

export function voiceList() { try { const x = JSON.parse(nativeSync('voiceList') || 'null'); return Array.isArray(x?.items) ? x : null; } catch ($e) { oops($e); return null; } }
/** Zeile unter dem Namen: woher, welche Sprache, wie groß */
export function voiceNote(v) {
  if (v.fault) return `<span class="late">Läuft auf diesem Handy nicht: ${esc(v.fault)}</span>`;
  if (v.id === 'in') return 'Spricht ohne Internet und ohne weitere App.';
  const own = !v.lang || v.lang.split(/[-_]/)[0] === voiceLang();
  return esc(['Eigene Datei', own ? '' : `für ${langName(v.lang)} gemacht, spricht ${LANGS[voiceLang()][0]} mit Akzent`, QUAL[v.quality], v.mb >= 1 ? `${Math.round(v.mb)} MB` : ''].filter(Boolean).join(' · '));
}

/** ctx: { showDetail, closeSheet, toast, sample(): Hörprobe, redraw(): Einstellungen neu zeichnen } → { html(), bind(body) } */
export function createVoices(ctx) {
  const can = () => nativeHas('voiceList');
  function html() {
    const x = can() && voiceList(); if (!x) return '';
    const inf = voiceInfo(), builtin = x.items.some((v) => v.id === 'in' && !v.fault), cur = x.items.find((v) => v.id === inf.own);
    const auto = inf.own === 'in' && x.pick === '' ? `Dein Handy hat keine ${langAdj()} Stimme, darum spricht die eingebaute.` : `Die Stimme deines Handys.${builtin ? ` Hat es keine ${langAdj()}, spricht die eingebaute.` : ''}`;
    const row = (id, icon, name, note, del) => `<div class="row hist-row${x.pick === id ? ' on' : ''}" role="radio" tabindex="0" aria-checked="${x.pick === id}" data-voice="${esc(id)}"><div class="ico">${ic(icon)}</div><div class="txt"><b>${esc(name)}</b><small>${note}</small></div>${x.pick === id ? ic('check', 'ic sm') : ''}${del ? `<button class="iconbtn" data-voice-del="${esc(id)}" aria-label="${esc(name)} löschen">${ic('trash-2')}</button>` : ''}</div>`;
    return `<div class="field"><label>Stimme</label><div class="list" role="radiogroup" aria-label="Stimme">${row('', 'smartphone', 'Automatisch', auto)}${x.items.map((v) => row(v.id, v.id === 'in' ? 'volume-2' : 'audio-lines', v.id === 'in' ? 'Eingebaute Stimme' : v.name, voiceNote(v), v.id !== 'in')).join('')}</div>
      <div class="nearby-filter voice-add"><button class="chipbtn" data-voice-add>${ic('plus', 'ic sm')} Eigene Stimme laden</button></div></div>
      ${cur ? `<div class="field"><label>Sprechtempo</label><div class="seg" role="group">${TEMPO.map(([v, t]) => `<button data-voice-speed="${v}" class="${Math.abs(x.speed - v) < 0.05 ? 'on' : ''}">${t}</button>`).join('')}</div></div>` : ''}
      ${cur?.speakers > 1 ? `<div class="field"><label>Sprecher</label><select data-voice-speaker>${Array.from({ length: Math.min(cur.speakers, 300) }, (_, i) => `<option value="${i}"${i === cur.speaker ? ' selected' : ''}>Sprecher ${i + 1}</option>`).join('')}</select></div>` : ''}`;
  }
  function bind(body) {
    const x = voiceList(); if (!x) return; const own = voiceInfo().own;
    const pick = (id) => { nativeSync('voicePick', id); ctx.redraw(); ctx.sample(); };
    body.querySelectorAll('[data-voice]').forEach((r) => { r.onclick = () => pick(r.dataset.voice); r.onkeydown = (e) => { if (e.target === r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); r.click(); } }; });
    body.querySelectorAll('[data-voice-del]').forEach((b) => b.onclick = (e) => {
      e.stopPropagation(); const v = x.items.find((i) => i.id === b.dataset.voiceDel);
      if (confirm(`Stimme „${v?.name}“ vom Handy löschen?`)) { nativeSync('voiceDrop', v.id); setTimeout(ctx.redraw, 250); }
    });
    body.querySelectorAll('[data-voice-speed]').forEach((b) => b.onclick = () => { nativeSync('voiceTune', own || 'in', +b.dataset.voiceSpeed, x.items.find((i) => i.id === own)?.speaker || 0); ctx.redraw(); ctx.sample(); });
    const sp = body.querySelector('[data-voice-speaker]'); if (sp) sp.onchange = () => { nativeSync('voiceTune', own, x.speed, +sp.value); ctx.sample(); };
    const add = body.querySelector('[data-voice-add]'); if (add) add.onclick = () => help();
  }
  /** Fenster „Eigene Stimme laden“. need: 'json' | 'onnx' = eine der beiden Dateien fehlt noch */
  function help(need = '', err = '') {
    const names = voiceLang() === 'en' ? 'Englische Stimmen' : 'Deutsche Stimmen';
    const rest = { json: 'Die Stimme ist da. Es fehlt noch die kleine Datei mit der Endung <b>.onnx.json</b> aus demselben Ordner.', onnx: 'Die Beschreibung ist da. Es fehlt noch die große Datei mit der Endung <b>.onnx</b> aus demselben Ordner.' }[need];
    ctx.showDetail('Eigene Stimme laden', `${err ? `<p class="late">${esc(err)}</p>` : ''}${rest ? `<p>${rest}</p>` : `<p>All-Maps kann mit fertigen Computerstimmen im <b>Piper</b>-Format sprechen. Die Stimme bleibt auf deinem Handy.</p>
      <p>1. Auf der Seite „${names}“ einen Namen und eine Qualität öffnen. „medium“ klingt gut und ist schnell genug.</p>
      <p>2. Beide Dateien herunterladen: <b>.onnx</b> und <b>.onnx.json</b>.</p>
      <p>3. Hier „Dateien auswählen“ antippen und beide markieren (die erste lange drücken).</p>
      <p><small>Nimm nur Dateien, deren Herkunft du kennst. In der Datei MODEL_CARD steht, was mit der Stimme erlaubt ist.</small></p>`}
      <div class="btn-row"><button class="btn primary" data-vo-pick>${ic('plus', 'ic sm')} ${rest ? 'Zweite Datei auswählen' : 'Dateien auswählen'}</button>${rest ? '<button class="btn" data-vo-new>Von vorn</button>' : `<button class="btn" data-vo-get>${ic('globe', 'ic sm')} ${names}</button>`}</div>`, { type: 'voice', id: 'own' });
    const q = (s) => document.querySelector(`#detailSheet ${s}`), p = q('[data-vo-pick]'), g = q('[data-vo-get]'), n = q('[data-vo-new]');
    if (g) g.onclick = () => openExternal(GET[voiceLang()]); if (n) n.onclick = () => help();
    if (p) p.onclick = async () => {
      p.disabled = true; p.textContent = 'Wird geprüft …'; let r = {};
      try { r = JSON.parse(await nativeCall('voiceImport', !!need) || '{}'); } catch ($e) { oops($e); r = { error: 'Die Datei lässt sich nicht lesen' }; }
      if (r.id) { ctx.closeSheet(); ctx.toast(`Stimme „${voiceList()?.items.find((v) => v.id === r.id)?.name || 'Eigene'}“ ist da`); ctx.redraw(); ctx.sample(); return; }
      if (!p.isConnected) { if (r.error) ctx.toast(r.error); return; }
      help(r.need || (r.error ? '' : need), r.error || '');
    };
  }
  return { html, bind, help };
}
