// Tutorial: beim ersten Start alles, nach einem Update die Neuerungen und die Einstellungen, die dazugekommen sind. Jede Frage zeigt den
// jetzigen Stand und wirkt sofort. Wird erst geladen, wenn es gezeigt wird.
// Pflege: neue Einstellung unten eintragen und mit since versehen – dann fragt das Tutorial nach dem Update danach.
import { ic } from './icons.js';
import { LAYER_BY_ID, LAYERS } from './layers.js';
import { newer } from './update.js';
import { FEATURES } from './features.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CONE = '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="18" r="3"/><path d="M8.2 13.2 4 5.6a15.5 15.5 0 0 1 16 0l-4.2 7.6"/></svg>';
const HOW = [
  [ic('layers'), 'Ebenen', 'Oben links: was auf der Karte zu sehen ist'],
  [ic('search'), 'Suche', 'Orte, Adressen, Haltestellen oder „Apotheke in Potsdam“'],
  [ic('locate-fixed'), 'Standort', 'Die Karte läuft mit dir mit, bis du sie verschiebst. Noch einmal tippen: Standort aus'],
  [CONE, 'Blickrichtung', 'Dreht die Karte dorthin, wohin du schaust. Noch einmal tippen: Norden ist oben'],
  [ic('route'), 'Weg suchen', 'Bus und Bahn, Auto, Fahrrad oder zu Fuß'],
  [ic('hand'), 'Lange auf die Karte drücken', 'Punkt speichern, beschriften oder dorthin führen lassen'],
];
const MAP = [['transit'], ['vehicles'], ['autobahn'], ['fuel'], ['signals', '1.60'], ['shops'], ['food'], ['weather'], ['flights']];

/** Schritte des Tutorials; c = Zugriff auf die App (siehe openTour) */
function steps(c) {
  const s = () => c.S(), sw = (id, icon, name, text, get, set, since = '1.0', color = '') => ({ t: 'sw', id, icon, name, text, get, set, since, color });
  const seg = (id, name, list, get, set, text, since = '1.0') => ({ t: 'seg', id, name, list, get, set, text, since }), opt = (k) => [() => s()[k], (v) => c.set({ [k]: v })];
  return [
    { id: 'look', icon: 'palette', title: 'Wie soll die App aussehen?', rows: [
      seg('style', 'Design', [['standard', 'Standard'], ['neon', 'Neon Style']], () => s().style, (v) => c.look({ style: v })),
      ...(s().style === 'neon' ? [] : [seg('theme', 'Helligkeit', [['dark', 'Dunkel'], ['light', 'Hell'], ['system', 'System']], () => s().theme, (v) => c.look({ theme: v }))]),
      sw('logos', 'store', 'Ladenlogos', 'Läden, Tankstellen, Fast Food und Bäckereien bekannter Ketten mit eigenem Schild auf der Karte', () => s().shopLogos, (v) => c.logos(v), '1.61')] },
    { id: 'map', icon: 'layers', title: 'Was willst du auf der Karte sehen?', text: `${LAYERS.length - MAP.length} weitere Ebenen findest du oben links unter „Ebenen“. Läden und andere Orte kannst du antippen und mit Notiz zu den Favoriten legen.`,
      rows: MAP.map(([id, since]) => { const l = LAYER_BY_ID[id]; return sw(id, l.glyph, l.name, l.desc || '', () => c.enabled(id), (v) => c.layer(id, v), since, l.color); }) },
    { id: 'way', icon: 'route', title: 'Was soll unterwegs an sein?', rows: [
      seg('sound', 'Ton unterwegs', [['voice', 'Ansagen'], ['tone', 'Töne'], ['off', 'Stumm']], () => s().sound, (v) => c.sound(v), { voice: 'Gesprochene Hinweise.', tone: 'Kurze Töne, je wichtiger desto deutlicher.', off: 'Nur die Anzeige.' }, '1.60'),
      ...(s().sound === 'voice' && c.has('speakLang') ? [seg('lang', 'Sprache der Ansagen', [['de', 'Deutsch'], ['en', 'Englisch']], () => s().voiceLang, (v) => c.lang(v), 'Gilt nur für die Stimme, die App bleibt deutsch.', '1.73')] : []),
      sw('screen', 'smartphone', 'Display bleibt beim Navi an', 'Auto, Fahrrad und zu Fuß', () => s().screenOn !== 'off', (v) => c.screen(v ? 'nav' : 'off'), '1.59'),
      sw('ferry', 'ship', 'Strecken dürfen über Fähren führen', 'Mit nächster Abfahrt, Wartezeit und Preis, wo bekannt. Umschalten geht auch bei jeder Suche', () => s().ferries, (v) => c.set({ ferries: v }), '1.64'),
      ...(c.has('exitAlarm') ? [sw('exit', 'bell-ring', 'Ausstiegs-Wecker', 'Bus und Bahn: meldet sich kurz vor jedem Aussteigen', () => s().exitAlarm, (v) => c.exit(v))] : []),
      ...(c.has('mediaKey') ? [sw('music', 'music', 'Musik steuern', 'Zurück, Pause und weiter während einer Route', () => s().navMusic, (v) => c.music(v), '1.60')] : [])] },
    { id: 'car', icon: 'car', title: 'Und beim Autofahren?', rows: [
      sw('auto', 'layers', 'Eigene Ebenen beim Autofahren', 'Mit jeder Autofahrt siehst du nur, was beim Fahren hilft, zum Beispiel Ampeln, Staus und Tankstellen', ...opt('carAuto'), '1.59'),
      sw('turn', 'compass', 'Karte dreht sich mit', 'Fahrtrichtung ist oben', ...opt('carTurn'), '1.59'),
      sw('park', 'circle-parking', 'Nach der Fahrt fragen, wo das Auto steht', '', ...opt('parkAsk'), '1.59')] },
    { id: 'ride', icon: 'gauge', title: 'Hilfe während der Fahrt', rows: [
      sw('limit', 'gauge', 'Tempolimit anzeigen', 'Neben deinem Tempo, wo OpenStreetMap es kennt. Es gilt immer das Schild an der Straße', ...opt('limitShow'), '1.62'),
      ...(s().limitShow ? [seg('limitWarn', 'Ton, wenn du zu schnell bist', [[0, 'Aus'], [5, '+5'], [10, '+10'], [20, '+20']], () => s().limitWarn, (v) => c.set({ limitWarn: +v }), 'km/h über dem Tempolimit', '1.62')] : []),
      seg('break', 'An Pausen erinnern, nach', [[0, 'Aus'], [60, '1 h'], [90, '1½ h'], [120, '2 h'], [180, '3 h']], () => s().breakAfter, (v) => c.set({ breakAfter: +v }), 'Mit Rastplätzen an der Strecke', '1.62')] },
    { id: 'cam', icon: 'camera', title: 'Blitzerwarner einschalten?', law: true, text: 'Meldet sich ein paar Sekunden vor fest installierten Blitzern mit Bild, Ton und Ansage. Er ist aus, solange du ihn nicht einschaltest.', rows: [
      seg('cam', 'Blitzerwarner', s().carAuto ? [['off', 'Aus'], ['car', 'Beim Autofahren'], ['all', 'Immer']] : [['off', 'Aus'], ['all', 'An']], () => c.cam(), (v) => c.setCam(v),
        { off: 'Keine Meldungen.', car: 'Geht mit jeder gestarteten Autofahrt an und danach wieder aus.', all: 'Meldet sich immer, wenn der Standort an ist.' }, '1.60'),
      ...(c.cam() === 'off' ? [] : [seg('sec', 'Wie viele Sekunden vorher?', c.CAM_SEC, () => s().camWarnSec, (v) => c.camSec(+v), 'Bist du zu schnell, kommt die Meldung früher, damit genug Bremsweg bleibt.', '1.60')])] },
    { id: 'news', icon: 'bell', title: 'Worüber soll die App dich informieren?', rows: [
      sw('env', 'triangle-alert', 'Umweltwarnungen', 'Benachrichtigung bei Unwetter, Hochwasser, schlechter Luft und auffälligen Messwerten in deiner Nähe. Braucht den Standort', () => s().envWarn, (v) => c.env(v)),
      ...(c.native ? [sw('beta', 'download', 'Beta-Updates', 'Neue Funktionen früher, dafür noch in Erprobung', () => s().updateBeta, (v) => c.beta(v))] : [])] },
  ];
}

/**
 * c: { S(), set(patch), look(patch), enabled(id), layer(id, an), sound(art), lang(l), screen(v), exit(b), music(b), cam(), setCam(v) → Promise, camSec(n), CAM_SEC, LAW (Kurztext), env(b), beta(b), has(name), native,
 * version, seen (Version des letzten Tutorials, '' = noch keines), fresh (App ganz neu), closed() }
 * → { back(): einen Schritt zurück bzw. schließen }
 */
export function openTour(c, all = false) {
  const update = !all && !!c.seen, since = (v) => !update || newer(v, c.seen);   // noch kein Tutorial gesehen, aber nicht neu: letzte normale Version vor 1.60 – alles mit Versionsangabe ist dann neu
  const news = all || c.fresh ? [] : FEATURES.flatMap(([topic, glyph, l]) => l.filter((f) => f[2] && since(f[2])).map((f) => [ic(glyph), f[0], f[1], topic]));
  // Viele Neuerungen auf einmal (von einer normalen Version zur nächsten): je Thema eine Zeile
  const brief = () => { if (news.length <= 12) return news; const m = new Map(); for (const [g, n, , t] of news) m.set(t, [g, t, (m.has(t) ? m.get(t)[2] + ', ' : '') + n]); return [...m.values()]; };
  const list = () => [{ id: 'start' }, ...steps(c).map((x) => (update ? { ...x, rows: x.rows.filter((r) => newer(r.since, c.seen)) } : x)).filter((x) => x.rows.length), { id: 'end' }];
  if (update && !news.length && list().length === 2) { c.closed(); return null; }   // reine Fehlerbehebung: nichts zu zeigen
  let at = 0, busy = false;
  const el = document.createElement('div'); el.id = 'tour'; el.className = 'pop-wrap';
  el.innerHTML = `<div class="pop tour" role="dialog" aria-modal="true" aria-labelledby="tourT"><div class="tour-body" tabindex="-1"></div>
    <div class="tour-foot"><div class="tour-dots" aria-hidden="true"></div><div class="btn-row"><button class="btn" data-t="back">Zurück</button><button class="btn primary" data-t="next">Weiter</button></div>
    <label class="tour-never"><input type="checkbox" id="tourNever"${c.S().tour ? '' : ' checked'}><span>Nach Updates nicht mehr zeigen</span></label></div></div>`;
  const info = (l) => `<div class="list">${l.map(([g, n, t]) => `<div class="row"><div class="ico">${g}</div><div class="txt"><b>${esc(n)}</b><small>${esc(t)}</small></div></div>`).join('')}</div>`;
  function row(r) {
    if (r.t === 'sw') return `<label class="row"${r.color ? ` style="--c:${r.color}"` : ''}><div class="ico">${ic(r.icon)}</div><div class="txt"><b>${esc(r.name)}</b>${r.text ? `<small>${esc(r.text)}</small>` : ''}</div><span class="switch"><input type="checkbox" data-sw="${r.id}"${r.get() ? ' checked' : ''}><span></span></span></label>`;
    const v = String(r.get()), t = typeof r.text === 'object' ? r.text?.[v] : r.text;
    return `<div class="field"><label>${esc(r.name)}</label><div class="seg" data-tseg="${r.id}">${r.list.map(([k, l]) => `<button data-v="${k}" class="${String(k) === v ? 'on' : ''}" aria-pressed="${String(k) === v}">${esc(l)}</button>`).join('')}</div>${t ? `<small>${esc(t)}</small>` : ''}</div>`;
  }
  function draw(keep = false) {
    const L = list(); at = Math.min(at, L.length - 1); const x = L[at], body = el.querySelector('.tour-body'), top = body.scrollTop, last = at === L.length - 1;
    const head = (icon, title, text) => `<div class="tour-head"><div class="pop-ico">${ic(icon)}</div><h3 id="tourT">${title}</h3></div>${text ? `<p class="muted">${text}</p>` : ''}`;
    if (x.id === 'start') {
      body.innerHTML = `<button class="iconbtn tour-x" data-t="skip" aria-label="Tutorial überspringen">${ic('x')}</button>` + (news.length
        ? head('sparkles', `Neu in ${esc(c.version)}`, L.length > 2 ? 'Danach fragt die App kurz, was du ein- oder ausschalten möchtest.' : '') + info(brief())
        : head('map', all ? 'So funktioniert All-Maps' : 'Willkommen bei All-Maps', 'Danach fragt die App kurz, was du ein- oder ausschalten möchtest. Alles lässt sich später in den Einstellungen ändern.') + info(HOW));
    } else if (x.id === 'end') {
      body.innerHTML = head('circle-check', 'Alles eingestellt', 'Ändern kannst du alles im Menü unter „Einstellungen“. Dort lässt sich auch dieses Tutorial noch einmal starten.')
        + (update ? `<div class="btn-row"><button class="btn" data-t="all">${ic('settings', 'ic sm')} Alle Fragen durchgehen</button></div>` : '');
    } else body.innerHTML = head(x.icon, esc(x.title), x.text && esc(x.text)) + (x.law ? `<div class="law">${ic('triangle-alert')}<div>${c.LAW}</div></div>` : '') + `<div class="list">${x.rows.map(row).join('')}</div>`;
    if (keep) body.scrollTop = top; else { body.scrollTop = 0; if (at) body.focus({ preventScroll: true }); }
    el.querySelector('.tour-dots').innerHTML = L.map((_, i) => `<i class="${i === at ? 'on' : ''}"></i>`).join('');
    const [b, n] = el.querySelectorAll('.tour-foot button'); b.textContent = at ? 'Zurück' : 'Überspringen'; b.dataset.t = at ? 'back' : 'skip'; n.textContent = last ? 'Fertig' : 'Weiter';
  }
  function close() { el.remove(); document.removeEventListener('keydown', key); c.closed(); }
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); api.back(); } };
  el.addEventListener('click', async (e) => {
    const g = e.target.closest('[data-tseg]'), v = g && e.target.closest('[data-v]'), t = e.target.closest('[data-t]')?.dataset.t;
    if (v) { const r = list()[at].rows.find((q) => q.id === g.dataset.tseg); if (busy || !r || String(r.get()) === v.dataset.v) return; busy = true; try { await r.set(v.dataset.v); } finally { busy = false; } if (el.isConnected) draw(true); return; }
    if (t === 'next') { if (at === list().length - 1) close(); else { at++; draw(); } } else if (t === 'back') { at--; draw(); } else if (t === 'skip') close(); else if (t === 'all') { close(); c.again(); }
  });
  el.addEventListener('change', (e) => {
    if (e.target.id === 'tourNever') { c.set({ tour: !e.target.checked }); return; }
    const k = e.target.dataset?.sw; if (k) list()[at].rows.find((r) => r.id === k)?.set(e.target.checked);
  });
  const api = { back() { if (at) { at--; draw(); } else close(); } };
  document.addEventListener('keydown', key); document.body.appendChild(el); draw();
  return api;
}
