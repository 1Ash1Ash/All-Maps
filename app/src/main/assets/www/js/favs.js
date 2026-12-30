// Favoriten: Läden und andere Orte mit einem Tipp merken, dazu eine eigene Notiz. Alles bleibt auf dem Gerät (in den Einstellungen,
// also auch in der Sicherung). Ein Favorit behält seine Angaben, damit er auch ohne Netz und bei ausgeschalteter Ebene zu sehen ist.
import { IconMarker, ic } from './icons.js';
import { fuzzyScore, norm } from './search.js';
import { distM } from './sources.js';
import { oops } from './errlog.js';
import { FAV_MAX, NOTE_MAX, cleanFavs, cleanNote, keepTags } from './favdata.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const WORDS = /^(?:(?:meine?|alle) )?(?:favoriten?|lieblings(?:laden|laeden|ort|orte)|gemerkte (?:laden|laeden|orte)|notiz(?:en)?)$/;
/** Favoriten, deren Name oder Notiz zur Anfrage passt (beste zuerst). „Favoriten“ findet alle */
export function favMatches(query, favs) {
  const n = norm(query), raw = String(query || '').trim().toLowerCase(), all = WORDS.test(n), out = []; if (!raw) return out;
  for (const f of Array.isArray(favs) ? favs : []) {
    const score = Math.max(fuzzyScore(query, f.name), all ? 0.9 : 0, f.name.toLowerCase().includes(raw) ? 0.92 : 0, raw.length >= 3 && f.note && (f.note.toLowerCase().includes(raw) || (n.length >= 3 && norm(f.note).includes(n))) ? 0.88 : 0);
    if (score >= 0.8) out.push({ f, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** ctx: { S, set, map, renderer, size(), glyph(ort), color(ebene), kind(tags), address(tags), dist(meter), me(), show(ort), shown() = offener Ort, loaded() = geladene Orte, hidden(ort), state(ort), changed(), toast, fly(lat, lon), later(fn), closePage(), layerOk(id), tags(ids) } */
export function createFavs(ctx) {
  const layer = L.layerGroup().addTo(ctx.map), list = () => ctx.S().favs, dots = new Map(), seen = new Set(), fresh = new Set(), flat = new WeakMap();
  let byId = new Map(), stops = [], gen = 1, edit = null, saveT = 0, find = '';
  function index() { byId = new Map(); for (const f of list()) { byId.set(f.id, f); for (const o of f.osm) if (!byId.has(o)) byId.set(o, f); } stops = list().filter((f) => f.id.startsWith('tt:')); gen++; }
  index();

  /** Favorit zu einem Ort oder null. Steht danach am Ort, bis sich die Favoriten ändern (wird bei jedem Zeichnen für jeden Ort gefragt) */
  function of(p) {
    if (!byId.size || !p) return null; if (p.__fg === gen) return p.__fv;
    let f = byId.get(p.id) || null; if (!f) for (const o of p.osmIds || []) if ((f = byId.get(o) || null)) break;
    // Haltestellen aus dem Fahrplan haben keine OSM-Nummer: Name und Stelle vergleichen
    if (!f && p.tags?.name) for (const x of String(p.id).startsWith('tt:') ? list() : stops) if (x.layer === p.layer && Math.abs(x.lat - p.lat) < 0.001 && norm(x.name) === norm(p.tags.name) && distM(x.lat, x.lon, p.lat, p.lon) < 80) { f = x; break; }
    p.__fg = gen; p.__fv = f; return f;
  }
  /** Favorit als Ort, wie ihn das Fenster und die Karte erwarten */
  function asPlace(f) { let p = flat.get(f); if (!p) { p = { id: f.id, osmIds: f.osm, layer: ctx.layerOk(f.layer) ? f.layer : 'services', lat: f.lat, lon: f.lon, tags: f.tags, modes: new Set() }; flat.set(f, p); } return p; }
  /** note: nur eine Notiz hat sich geändert, die Karte bleibt, wie sie ist (wird beim Tippen gespeichert) */
  function save(favs, note) { ctx.set({ favs }); index(); if (!note) ctx.changed(); bar(); }

  function add(p, note = '') {
    if (of(p)) return of(p); if (list().length >= FAV_MAX) { ctx.toast(`Höchstens ${FAV_MAX} Favoriten`); return null; }
    const t = p.tags || {}, f = cleanFavs([{ id: String(p.id), layer: p.layer, name: t.name || t.brand || t.ref || ctx.kind(t), lat: p.lat, lon: p.lon, t: Date.now(), osm: p.osmIds, tags: t, note }])[0]; if (!f) return null;
    save([...list(), f]); return f;
  }
  function write(id, note) { save(list().map((f) => { if (f.id !== id) return f; const r = { ...f, note }; if (!note) delete r.note; return r; }), true); }
  function remove(f, quiet) { if (edit && of(edit.p)?.id === f.id) drop(); save(list().filter((x) => x.id !== f.id)); if (!quiet) ctx.toast('Aus den Favoriten entfernt'); }
  /** Entfernen; hängt eine Notiz daran, erst fragen */
  function askRemove(f) {
    if (!f.note) { remove(f); return; }
    closePop(); const pop = document.createElement('div'); pop.id = 'favPop'; pop.className = 'pop-wrap';
    pop.innerHTML = `<div class="pop" role="dialog" aria-modal="true" aria-labelledby="favPopT"><h3 id="favPopT">Favorit entfernen?</h3><p class="fav-q">${esc(f.name)}: Die Notiz wird mitgelöscht.</p><div class="btn-row"><button class="btn" data-fp="no">Behalten</button><button class="btn danger" data-fp="yes">${ic('trash-2', 'ic sm')} Entfernen</button></div></div>`;
    pop.onclick = (e) => { const b = e.target.closest('[data-fp]'); if (!b && e.target !== pop) return; closePop(); if (b?.dataset.fp === 'yes') remove(f); };
    document.body.append(pop); pop.querySelector('[data-fp=no]').focus({ preventScroll: true });
  }
  function closePop() { const p = document.getElementById('favPop'); p?.remove(); return !!p; }

  // ------------------------------------------------------------- Karte
  /** Vor dem Zeichnen der Orte */
  const begin = () => seen.clear();
  /** Der Ort selbst ist als Symbol da: kein zweites */
  const drawn = (f) => { seen.add(f.id); };
  /** Alle übrigen Favoriten zeichnen; gibt die zurück, deren Öffnungszeiten noch auszuwerten sind */
  function draw() {
    const keep = new Set(), open = [], names = ctx.map.getZoom() >= 17;
    if (ctx.S().favShow) for (const f of list()) {
      if (seen.has(f.id)) continue; const p = asPlace(f); if (ctx.hidden(p)) continue;
      keep.add(f.id); if (!ctx.state(p)) open.push(p);
      const glyph = ctx.glyph(p), color = ctx.color(p.layer), opacity = p.st?.state === 'closed' ? 0.5 : 1; let m = dots.get(f.id);
      if (m && (m.__f !== f || m.options.glyph !== glyph || m.options.color !== color)) { layer.removeLayer(m); m = null; }
      if (!m) {
        m = new IconMarker([f.lat, f.lon], { renderer: ctx.renderer, size: ctx.size(), key: 'place:' + f.id, glyph, color, opacity, ring: 'mark', fav: true }); m.__f = f;
        m.on('click', (e) => { L.DomEvent.stop(e); open1(f.id); }); dots.set(f.id, m); layer.addLayer(m);
      } else if (m.options.opacity !== opacity) { m.options.opacity = opacity; m.redraw(); }
      if (names !== !!m.getTooltip()) { if (names) m.bindTooltip(esc(f.name), { direction: 'right', offset: [ctx.size() / 2, 0], className: 'plabel' }); else m.unbindTooltip(); }
    }
    for (const [id, m] of dots) if (!keep.has(id)) { layer.removeLayer(m); dots.delete(id); }
    return open;
  }
  /** Öffnungszeiten sind ausgewertet: Geschlossenes blasser */
  function fade() { let any = false; for (const m of dots.values()) { const o = asPlace(m.__f).st?.state === 'closed' ? 0.5 : 1; if (m.options.opacity !== o) { m.options.opacity = o; m.redraw(); any = true; } } return any; }

  // ------------------------------------------------------------- Fenster eines Ortes
  const inner = (p) => {
    const f = of(p), on = edit && same(edit.p, p);
    return `<div class="mark-bar"><button class="chipbtn${f ? ' on' : ''}" data-fav aria-pressed="${!!f}">${ic('star', 'ic sm')} ${f ? 'Favorit' : 'Zu Favoriten'}</button>${on || f?.note ? '' : `<button class="chipbtn" data-fav-note>${ic('pencil', 'ic sm')} Notiz</button>`}</div>`
      + (on ? `<div class="field fav-edit"><label for="favText">Notiz</label><textarea id="favText" rows="3" maxlength="${NOTE_MAX}" placeholder="z. B. frische Brötchen bis 11 Uhr, Klingel hinten">${esc(edit.text)}</textarea><div class="btn-row"><button class="btn primary" data-fav-ok>Fertig</button>${f?.note ? `<button class="btn danger" data-fav-clear>${ic('trash-2', 'ic sm')} Notiz löschen</button>` : ''}</div></div>`
        : f?.note ? `<button class="fav-note" data-fav-note aria-label="Notiz ändern">${ic('pencil', 'ic sm')}<span>${esc(f.note)}</span></button>` : '');
  };
  const same = (a, b) => a.id === b.id || (of(a) && of(a) === of(b));
  /** Leiste oben im Fenster. Wird ein anderer Ort gezeigt, ist die angefangene Notiz fertig */
  const html = (p) => { if (edit && !same(edit.p, p)) leave(); return `<div id="favBox">${inner(p)}</div>`; };
  function bar() { const b = document.getElementById('favBox'), p = ctx.shown(); if (b && p && document.activeElement?.id !== 'favText') b.innerHTML = inner(p); else if (b && p) { const c = b.querySelector('[data-fav]'), f = of(p); if (c && c.classList.contains('on') !== !!f) { c.classList.toggle('on', !!f); c.setAttribute('aria-pressed', String(!!f)); c.lastChild.textContent = f ? ' Favorit' : ' Zu Favoriten'; } } }
  /** Das Fenster wird neu aufgebaut: Schreibmarke merken und danach zurücksetzen */
  function focus() { const t = document.activeElement; if (t?.id !== 'favText') return () => {}; const a = t.selectionStart, b = t.selectionEnd, y = t.scrollTop; return () => { const n = document.getElementById('favText'); if (n) { n.focus({ preventScroll: true }); n.setSelectionRange(a, b); n.scrollTop = y; } }; }
  function drop() { clearTimeout(saveT); saveT = 0; edit = null; }
  /** Getipptes speichern. Eine Notiz macht den Ort zum Favoriten; eine leere legt keinen an */
  function flush() {
    clearTimeout(saveT); saveT = 0; if (!edit) return; const note = cleanNote(edit.text), f = of(edit.p);
    if (f) { if ((f.note || '') !== note) write(f.id, note); } else if (note && !add(edit.p, note)) ctx.toast('Notiz nicht gespeichert');
  }
  /** Fenster zu oder anderer Ort: nichts geht verloren */
  function leave() { if (!edit) return; flush(); drop(); }
  function startNote(p) { edit = { p, text: of(p)?.note || '' }; bar(); const t = document.getElementById('favText'); if (t) { t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length); t.scrollIntoView({ block: 'nearest' }); } }
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('#favBox [data-fav], #favBox [data-fav-note], #favBox [data-fav-ok], #favBox [data-fav-clear]'), p = b && ctx.shown(); if (!p) return;
    if (b.hasAttribute('data-fav')) { const was = of(p); flush(); if (was) askRemove(of(p)); else if (of(p) || add(p)) ctx.toast('Zu den Favoriten hinzugefügt'); }
    else if (b.hasAttribute('data-fav-note')) startNote(p);
    else { if (b.hasAttribute('data-fav-clear') && edit) edit.text = ''; document.activeElement?.blur?.(); const had = !!of(p); flush(); drop(); bar(); if (!had && of(p)) ctx.toast('Notiz gespeichert – der Ort ist jetzt ein Favorit'); }
  });
  document.addEventListener('input', (e) => { if (e.target.id !== 'favText' || !edit) return; edit.text = e.target.value; clearTimeout(saveT); saveT = setTimeout(flush, 600); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); }); addEventListener('pagehide', flush);

  /** Favorit öffnen: den geladenen Ort, sonst die gespeicherten Angaben; mit Netz werden sie einmal je Sitzung erneuert */
  function open1(id) {
    const f = byId.get(id); if (!f) return; const p = ctx.loaded().find((x) => of(x) === f);
    ctx.show(p || asPlace(f)); if (!p) refresh(f);
  }
  async function refresh(f) {
    const id = f.osm[0]; if (!id || fresh.has(id) || navigator.onLine === false) return; fresh.add(id);
    let t = null; try { t = (await ctx.tags([id])).get(id); } catch ($e) { fresh.delete(id); oops($e); return; }
    const now = byId.get(f.id), k = t && keepTags(t); if (!now || !k || !Object.keys(k).length || JSON.stringify(k) === JSON.stringify(now.tags)) return;
    const open = ctx.shown()?.id === now.id, n = { ...now, tags: k, name: String(k.name || now.name).slice(0, 80) };
    ctx.set({ favs: list().map((x) => (x.id === n.id ? n : x)) }); index(); ctx.changed(); if (open) { if (edit?.p.id === n.id) edit.p = asPlace(n); ctx.show(asPlace(n)); }
  }
  /** Zu einem Favoriten fliegen und ihn öffnen */
  function go(id) { const f = byId.get(id); if (!f) { ctx.toast('Dieser Favorit ist gelöscht'); return; } ctx.closePage(); ctx.fly(f.lat, f.lon); ctx.later(() => open1(f.id)); }

  // ------------------------------------------------------------- Seite „Favoriten“ und Suche
  const about = (f) => { const me = ctx.me(), k = ctx.kind(f.tags); return [k !== f.name ? k : '', me ? `${ctx.dist(distM(me.lat, me.lon, f.lat, f.lon))} entfernt` : ctx.address(f.tags)].filter(Boolean).join(' · '); };
  const rows = () => {
    const l = (find.trim() ? favMatches(find, list()).map((x) => x.f) : [...list()].reverse());
    return l.map((f) => `<div class="row fav-row"><button class="fav-go" data-fav-go="${esc(f.id)}"><span class="ico" style="--c:${esc(ctx.color(f.layer))};color:${esc(ctx.color(f.layer))}">${ic(ctx.glyph(asPlace(f)))}</span><span class="txt"><b>${esc(f.name)}</b><small>${esc(about(f))}</small>${f.note ? `<span class="fav-line">${esc(f.note)}</span>` : ''}</span></button><button class="iconbtn sm" aria-label="${esc(f.name)} entfernen" data-fav-del="${esc(f.id)}">${ic('trash-2')}</button></div>`).join('')
      || `<div class="row"><div class="txt"><small>${list().length ? 'Kein Favorit passt dazu.' : 'Noch keine. Tippe einen Laden, ein Restaurant oder einen anderen Ort an, dann oben auf „Zu Favoriten“ oder „Notiz“.'}</small></div></div>`;
  };
  /** Oberer Teil der Seite. sw: Schalter der App */
  const page = (sw) => { if (!list().length) find = ''; return `<div class="group-title">Läden und andere Orte${list().length ? ` (${list().length})` : ''}</div>
    ${list().length ? `<div class="list fav-sw"><div class="row"><div class="txt"><b>Immer auf der Karte zeigen</b><small>Auch wenn ihre Ebene aus ist</small></div>${sw('data-fav-show', ctx.S().favShow)}</div></div>` : ''}
    ${list().length > 7 || find ? `<div class="field"><input type="text" id="favFind" placeholder="In Namen und Notizen suchen" autocomplete="off" maxlength="60" value="${esc(find)}" aria-label="Favoriten durchsuchen"></div>` : ''}
    <div class="list" id="favList">${rows()}</div>`; };
  document.addEventListener('input', (e) => { if (e.target.id !== 'favFind') return; find = e.target.value; const b = document.getElementById('favList'); if (b) b.innerHTML = rows(); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-fav-go],[data-fav-del]'); if (!b) return;
    if (b.dataset.favGo) go(b.dataset.favGo); else { const f = byId.get(b.dataset.favDel); if (f) askRemove(f); }
  });
  document.addEventListener('change', (e) => { if (!e.target.matches?.('[data-fav-show]')) return; ctx.set({ favShow: e.target.checked }); ctx.changed(); });

  const hit = (f) => ({ g: 'own', kind: 'Favorit', glyph: 'star', tone: 'mark', title: f.name, sub: f.note ? f.note.replace(/\s+/g, ' ').slice(0, 90) : [ctx.kind(f.tags) !== f.name ? ctx.kind(f.tags) : '', ctx.address(f.tags)].filter(Boolean).join(' · '), lat: f.lat, lon: f.lon, fav: f.id, osm: f.osm[0] || '', go: () => go(f.id) });
  return { layer, of, begin, drawn, draw, fade, html, focus, leave, closePop, go, page, reindex: index, has: (id) => byId.has(id), get: (id) => byId.get(id) || null, places: () => list().map(asPlace), onMap: () => [...dots.values()].map((m) => asPlace(m.__f)), place: (id) => { const f = byId.get(id); return f ? asPlace(f) : null; }, match: (q) => favMatches(q, list()), hit };
}
