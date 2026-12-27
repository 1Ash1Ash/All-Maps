// Einstellungen → „Fehler melden“: automatisches Senden (Schalter, Token), Protokoll ansehen, selbst etwas melden
import { ic } from './icons.js';
import { KINDS, clearErrors, errors, isBug, oops, scrub } from './errlog.js';
import { REPO, buildReport, issueUrl } from './bugreport.js';
import { TOKEN_URL, kick, okToken, resetSend, sendNow, sendState, sentNr, waiting } from './bugsend.js';
import { openExternal } from './net.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WHEN = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const nr = (n) => `<button class="lnk" data-ext="https://github.com/${REPO}/issues/${n}">#${n}</button>`;

/** ctx: { s: Einstellungen, sw(attr, an) } */
export const bugHtml = ({ s, sw }) => `<div class="group-title" id="bugGroup">Fehler melden</div>
    <div class="list"><div class="row"><div class="ico">${ic('triangle-alert')}</div><div class="txt"><b>Fehler automatisch senden</b><small>Direkt aus der App an GitHub, ohne Webseite. Die Meldungen sind dort öffentlich, aber ohne Standort, Suchbegriffe, eigene Namen und Schlüssel.</small></div>${sw('id="bugAuto"', s.bugAuto)}</div></div>
    <div id="bugAutoBox"></div>
    <div class="field"><label>Fehlerprotokoll</label><small id="bugSum"></small>
      <div class="btn-row"><button class="btn" id="bugLogBtn">${ic('list', 'ic sm')} Protokoll ansehen</button><button class="btn" id="bugClear">Protokoll löschen</button></div>
      <div id="bugLog" class="bug-log hidden"></div></div>
    <div class="field"><label for="bugTitle">Selbst etwas melden: Was ist passiert?</label><input type="text" id="bugTitle" maxlength="120" placeholder="z. B. Route bleibt nach Stopp auf der Karte">
      <label for="bugDesc" style="margin-top:8px">Genauer (optional): Was hast du gemacht, was hast du erwartet?</label><textarea id="bugDesc" rows="4" maxlength="3000"></textarea>
      <small id="bugHow"></small>
      <div class="btn-row"><button class="btn primary" id="bugSend"></button><button class="btn" id="bugCopy">Text kopieren</button><button class="btn" id="bugShow">Vorschau</button></div>
      <pre id="bugPrev" class="bug-pre hidden"></pre></div>`;

/** ctx: { get() → Einstellungen, set(o), info() → Angaben für die Meldung, version(), toast(text) } */
export function bindBug(body, ctx) {
  const $ = (id) => body.querySelector('#' + id); if (!$('bugAuto')) return;
  const token = () => ctx.get().bugToken, ready = () => okToken(token());
  const status = () => {
    const x = sendState(), w = waiting(), last = Object.values(x.sent).filter((v) => v.nr).sort((a, b) => b.t - a.t)[0];
    if (!token()) return '<span class="late">Es fehlt noch der GitHub-Token. Bis dahin sammelt die App die Fehler nur.</span>';
    if (!ready()) return '<span class="late">Das sieht nicht nach einem GitHub-Token aus. Er beginnt mit „github_pat_“.</span>';
    if (x.stop) return `<span class="late">Senden angehalten: ${esc(x.bad)}.</span>`;
    return [x.count ? `${x.count} gemeldet${last ? `, zuletzt ${nr(last.nr)} am ${WHEN.format(last.t)}` : ''}` : 'Bereit, noch nichts gemeldet', w ? `${w === 1 ? 'einer wartet' : w + ' warten'} noch` : '', x.bad ? `letzter Versuch: ${esc(x.bad)}` : ''].filter(Boolean).join(' · ') + '.';
  };
  function drawAuto() {
    const box = $('bugAutoBox'); if (!ctx.get().bugAuto) { box.innerHTML = ''; drawHow(); return; }
    box.innerHTML = `<div class="field"><label for="bugToken">GitHub-Token</label><input type="password" id="bugToken" value="${esc(token())}" placeholder="github_pat_…" autocomplete="off" spellcheck="false">
      <small id="bugState">${status()}</small>
      <details class="bug-help"${ready() ? '' : ' open'}><summary>So bekommst du ihn (einmalig)</summary><ol>
        <li>„Token erstellen“ antippen. Bei GitHub ist fast alles schon eingetragen.</li>
        <li>Unter „Repository access“ den Punkt „Only select repositories“ und dort „All-Maps“ auswählen. Unter „Permissions“ muss „Issues: Read and write“ stehen, mehr nicht.</li>
        <li>Ganz unten „Generate token“ antippen, den Token kopieren und oben einfügen.</li></ol>
        <p>Er bleibt auf diesem Handy und geht nur an GitHub. Anlegen kann ihn nur, wem das Projekt gehört oder wer dort mitarbeitet. Alle anderen melden Fehler unten über den Browser.</p></details>
      <div class="btn-row"><button class="btn" data-ext="${esc(TOKEN_URL)}">${ic('link', 'ic sm')} Token erstellen</button><button class="btn" id="bugTest"${ready() ? '' : ' disabled'}>Testmeldung senden</button></div></div>`;
    $('bugToken').onchange = (e) => { const t = e.target.value.trim(); if (t === token()) return; e.target.onchange = null; ctx.set({ bugToken: /^\w*$/.test(t) ? t : '' }); if (/\W/.test(t)) ctx.toast('Das ist kein GitHub-Token'); resetSend(); drawAuto(); kick(3000); };
    $('bugTest').onclick = (e) => direct(e.currentTarget, `[Test ${ctx.version()}] Testmeldung aus der App`, buildReport('Test der automatischen Fehlermeldung. Kann geschlossen werden.', ctx.info()), ['automatisch'], 'Testmeldung');
    drawHow();
  }
  async function direct(btn, title, text, labels, what) {
    if (btn.disabled) return false; btn.disabled = true;
    try { const n = await sendNow(token(), title, text, labels); ctx.toast(`${what} gesendet: #${n}`); kick(3000); return true; }
    catch (x) { oops(x); ctx.toast(`${what} nicht gesendet: ${x.message}`); return false; }
    finally { btn.disabled = false; if ($('bugState')) $('bugState').innerHTML = status(); }
  }
  function drawHow() {
    const d = ctx.get().bugAuto && ready();
    $('bugSend').innerHTML = d ? 'Direkt senden' : `${ic('link', 'ic sm')} Auf GitHub melden`;
    $('bugHow').textContent = (d ? 'Geht mit deinem Token direkt aus der App an GitHub und ist dort öffentlich sichtbar.' : 'Die Meldung öffnet sich als GitHub-Issue im Browser; abgeschickt wird sie erst, wenn du dort auf „Create“ tippst (GitHub-Konto nötig). Sie ist öffentlich sichtbar.')
      + ' Enthalten: App-, Android- und WebView-Version, Design, eingeschaltete Ebenen, die letzten Fehler und Schritte. Nicht enthalten: Standort, Koordinaten, Suchbegriffe, eigene Namen, Schlüssel.';
  }
  function drawLog() {
    const l = errors(), b = l.filter(isBug).length;
    $('bugSum').textContent = l.length ? `${l.length === 1 ? 'Ein Eintrag' : l.length + ' Einträge'} aus den letzten 30 Tagen, davon ${b === 1 ? 'ein Programmfehler' : (b || 'keine') + ' Programmfehler'}. Das Protokoll bleibt auf diesem Gerät.` : 'Noch keine Fehler aufgezeichnet.';
    $('bugClear').disabled = !l.length;
    if (!$('bugLog').classList.contains('hidden')) $('bugLog').innerHTML = l.map((e) => `<div class="bug-e${isBug(e) ? ' own' : ''}"><small>${WHEN.format(e.t)} · ${esc(KINDS[e.k]?.[0] || e.k)}${e.n > 1 ? ` · ${e.n}×` : ''}${e.v ? ` · ${esc(e.v)}` : ''}${e.ok ? ' · geht wieder' : ''}${sentNr(e) ? ` · gemeldet als ${nr(sentNr(e))}` : ''}</small><b>${esc(e.m)}</b>${e.s ? `<code>${esc(e.s)}</code>` : ''}</div>`).join('') || '<p class="muted">Leer</p>';
  }
  $('bugAuto').onchange = (e) => { ctx.set({ bugAuto: e.target.checked }); drawAuto(); if (e.target.checked) kick(3000); };
  $('bugLogBtn').onclick = () => { $('bugLog').classList.toggle('hidden'); drawLog(); };
  $('bugClear').onclick = () => { clearErrors(); drawLog(); ctx.toast('Protokoll gelöscht'); };
  const text = () => buildReport($('bugDesc').value, ctx.info()), title = () => scrub($('bugTitle').value).slice(0, 120) || 'Fehlerbericht';
  $('bugSend').onclick = async (e) => {
    if (!$('bugTitle').value.trim() && !$('bugDesc').value.trim()) { ctx.toast('Bitte kurz beschreiben, was passiert ist'); $('bugTitle').focus(); return; }
    const t = `[${ctx.version()}] ${title()}`;
    if (!(ctx.get().bugAuto && ready())) { openExternal(issueUrl(t, text())); return; }
    if (await direct(e.currentTarget, t, text(), ['bug'], 'Meldung')) { $('bugTitle').value = ''; $('bugDesc').value = ''; }
  };
  $('bugCopy').onclick = async () => { try { await navigator.clipboard.writeText(`${title()}\n\n${text()}`); ctx.toast('Fehlerbericht kopiert'); } catch (e) { oops(e); ctx.toast('Kopieren nicht möglich'); } };
  $('bugShow').onclick = () => { $('bugPrev').textContent = text(); $('bugPrev').classList.toggle('hidden'); };
  drawAuto(); drawLog();
}
