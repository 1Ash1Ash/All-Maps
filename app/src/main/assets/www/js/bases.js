// Zuhause und Arbeit: zwei eigene Punkte mit festen Kennungen, zu denen ein Tipp genügt. Bleiben wie alle Punkte nur auf dem Gerät.
import { ic } from './icons.js';
import { distM } from './sources.js';
import { oops } from './errlog.js';

export const BASES = {
  home: { name: 'Zuhause', icon: 'house', color: '#22c55e', ask: 'Wo ist dein Zuhause?', on: 'aufs Zuhause', there: 'Du bist schon zu Hause', re: /^(?:nach hause|zu ?hause|heim|daheim|nachhause)$/ },
  work: { name: 'Arbeit', icon: 'briefcase', color: '#f59e0b', ask: 'Wo arbeitest du?', on: 'auf die Arbeit', there: 'Du bist schon bei der Arbeit', re: /^(?:zur arbeit|arbeit|arbeitsplatz|buro|zur schule)$/ },
};
export const isBase = (id) => Object.hasOwn(BASES, id);
export const baseOf = (pins, k) => (pins || []).find((p) => p.id === k) || null;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** ctx: { settings, me(), lookup(text), row(treffer), route(ziel), place(o), openPin(id), showDetail, closeDetail, drawPins, toast, busy(), dist(meter) } */
export function createBases(ctx) {
  const S = () => ctx.settings.get(), get = (k) => baseOf(S().pins, k); let hits = [], t = 0, seq = 0, cur = '';
  /** Zwei große Knöpfe über den Suchvorschlägen */
  const quick = () => `<div class="base-quick" role="group" aria-label="Zuhause und Arbeit">${Object.entries(BASES).map(([k, b]) => { const p = get(k), me = ctx.me(); return `<button data-base="${k}" style="--c:${p?.color || b.color}"><span class="ico">${ic(p?.icon || b.icon)}</span><span><b>${esc(p?.name || b.name)}</b><small>${p ? (me ? ctx.dist(distM(me.lat, me.lon, p.lat, p.lon)) : 'Route starten') : 'Festlegen'}</small></span></button>`; }).join('')}</div>`;
  function go(k) {
    const p = get(k), me = ctx.me(); if (!p) { ask(k); return; }
    if (me && !(me.acc > 100) && distM(me.lat, me.lon, p.lat, p.lon) < 60) { ctx.toast(BASES[k].there); ctx.openPin(k); return; }
    ctx.route({ name: p.name || BASES[k].name, lat: p.lat, lon: p.lon });
  }
  function save(k, at) {
    const b = BASES[k], old = get(k); if (!b || !Number.isFinite(at?.lat) || !Number.isFinite(at?.lon)) return;
    const n = { id: k, name: old?.name || b.name, icon: old?.icon || b.icon, color: old?.color || b.color, lat: at.lat, lon: at.lon };
    ctx.settings.set({ pins: [n, ...S().pins.filter((p) => p.id !== k)] }); ctx.drawPins(); ctx.toast(`${n.name} ${old ? 'geändert' : 'gespeichert'}`); ctx.openPin(k, true);
  }
  /** Fenster „Wo ist dein Zuhause?“: Adresse, eigener Standort oder Kreuz auf der Karte */
  function ask(k) {
    const b = BASES[k]; if (!b) return; cur = k; hits = []; seq++;
    ctx.showDetail(b.ask, `<div class="field"><label for="baseQ">Adresse</label><input type="text" id="baseQ" placeholder="Straße, Hausnummer, Ort" autocomplete="off" enterkeyhint="search" maxlength="120"></div><div id="baseHits" class="rt-sugg"></div>
      <div class="btn-row">${ctx.me() ? `<button class="btn" data-base-me>${ic('navigation', 'ic sm')} Hier, wo ich gerade bin</button>` : ''}${ctx.busy() ? '' : `<button class="btn" data-base-map>${ic('map-pin', 'ic sm')} Auf der Karte wählen</button>`}</div>
      <div class="src">Bleibt nur auf diesem Handy (und in deiner Sicherung). Name, Symbol und Farbe kannst du danach ändern.</div>`, { type: 'base', id: k });
  }
  async function find(q) {
    const my = ++seq, box = () => (my === seq ? document.getElementById('baseHits') : null); if (q.trim().length < 3) { hits = []; box()?.replaceChildren(); return; }
    let l = null; try { l = await ctx.lookup(q); } catch ($e) { oops($e); /* offline */ }
    const el = box(); if (!el) return; hits = (l || []).slice(0, 6);
    el.innerHTML = hits.length ? hits.map((h, i) => `<button class="rt-sg" data-base-hit="${i}">${ctx.row(h.hit, q)}</button>`).join('') : `<div class="muted" style="padding:8px 2px">${l ? 'Nichts gefunden. Prüfe die Schreibweise oder wähle die Stelle auf der Karte.' : 'Keine Verbindung. Wähle die Stelle auf der Karte.'}</div>`;
  }
  document.addEventListener('input', (e) => { if (e.target.id === 'baseQ') { clearTimeout(t); const v = e.target.value; t = setTimeout(() => find(v), 350); } });
  document.addEventListener('keydown', (e) => { if (e.target.id === 'baseQ' && e.key === 'Enter') { clearTimeout(t); e.target.blur(); find(e.target.value); } });
  document.addEventListener('click', (e) => {
    const q = (s) => e.target.closest?.(s); let b;
    if ((b = q('[data-base-set]'))) ask(b.dataset.baseSet);
    else if ((b = q('[data-base-hit]'))) { const h = hits[+b.dataset.baseHit]; if (h) save(cur, h); }
    else if (q('[data-base-me]')) { const m = ctx.me(); if (m) save(cur, m); }
    else if (q('[data-base-map]')) { const k = cur; ctx.closeDetail(); ctx.place({ icon: BASES[k].icon, title: `Kreuz ${BASES[k].on} schieben`, ok: 'Hier speichern', at: get(k), done: (p) => save(k, p) }); }
    else if ((b = q('[data-base-as]'))) { const [k, lat, lon] = b.dataset.baseAs.split(','); save(k, { lat: +lat, lon: +lon }); }
  });
  /** Zeilen für die Seite „Markierungen“ */
  const rows = () => Object.entries(BASES).map(([k, b]) => { const p = get(k); return `<div class="row"><div class="ico" style="--c:${p?.color || b.color};color:${p?.color || b.color}">${ic(p?.icon || b.icon)}</div><div class="txt"><b>${esc(p?.name || b.name)}</b><small>${p ? 'Gespeichert' : 'Noch nicht festgelegt'}</small></div><button class="btn" data-base-set="${k}" style="flex:none">${p ? 'Ändern' : 'Festlegen'}</button></div>`; }).join('');
  /** Knöpfe im Fenster eines Punktes: als Zuhause oder Arbeit übernehmen */
  const asBtns = (lat, lon) => Object.entries(BASES).map(([k, b]) => `<button class="btn" data-base-as="${k},${lat},${lon}">${ic(b.icon, 'ic sm')} Als ${b.name}</button>`).join('');
  return { quick, go, ask, rows, asBtns };
}
