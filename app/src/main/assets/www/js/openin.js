// „In Karten öffnen“ und „Teilen“ aus anderen Apps: Ort auswerten (links.js), suchen und zeigen; dazu die Einstellung „Karten-App“.
// Der Text kommt von fremden Apps: Er wird nur gelesen und gesucht, nie als Adresse geladen und nicht gespeichert.
import { ic } from './icons.js';
import { nativeHas, nativeSync } from './net.js';
import { readShared } from './links.js';
import { matchCategory, norm } from './search.js';
import { fromTT, rank, splitIn, textScore } from './finder.js';
import { distM, geocodeTT, reverseAddress } from './sources.js';
import { mapBtns } from './share.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TRAVEL = { car: 'car', motorbike: 'car', bike: 'bike', foot: 'foot', transit: 'pt' };
const HOUSE = /\p{L}\.?\s+\d{1,4}\s?[a-zA-Z]?(?:\s?[-–/]\s?\d{1,4}[a-zA-Z]?)?(?=\s*,|\s*$|\s+\d{4,5}\s)/u;

/** Ist das wirklich die gesuchte Adresse? Dieselbe Straße, und Postleitzahl oder Stadt passen */
const sameTown = (q, h) => { const m = /(\d{4,5})\s+(\p{L}[\p{L}-]+)/u.exec(q), hay = norm(`${h.title} ${h.sub || ''} ${h.raw?.zip || ''} ${h.raw?.city || ''}`); return !m || hay.includes(m[1]) || hay.split(' ').includes(norm(m[2])); };
const sameStreet = (q, h) => textScore(q.split(/,|\s\d{4,5}\s/)[0], h.title, '') >= 0.85;
/** Straße im Namen oder in der Adresse des Treffers („Neues Rathaus“, Marienplatz 8). Sonst zeigte die Karte bei unbekannten Straßen irgendeinen ähnlichen Ort */
const onStreet = (q, h) => { const w = norm(q.split(/,|\s\d{4,5}\s/)[0]).replace(/\s\d.*$/, ''), hay = norm(`${h.title} ${h.sub || ''}`); return hay.includes(w) || hay.includes(w.replace(/str$/, 'strasse')); };

/** ctx: { map, fly(lat, lon, zoom), routing, toast, near(), closeAll(), showDetail, routeBtns, shareBtn, showPin, openHit(hit, fly), later(fn, ms): öffnen, wenn inzwischen nichts anderes aufging, osm(id) → Ort | null, openPlace(ort), search(text), highlight(lat, lon), detail() } */
export function createOpenIn(ctx) {
  let seq = 0, last = 0;

  /** Punkt mit Namen, Adresse und Routen-Knöpfen zeigen */
  function show(p) {
    const lat = +p.lat, lon = +p.lon, dec = `${lat.toFixed(6)}, ${lon.toFixed(6)}`, title = p.name || p.adr || 'Punkt', id = `${lat.toFixed(6)},${lon.toFixed(6)}`;
    const quiet = ctx.routing.guided(); if (!quiet) ctx.fly(lat, lon, p.zoom || Math.max(ctx.map.getZoom(), 17));
    ctx.later(() => {
      ctx.showDetail(title, `<div class="kind">${ic('map-pin', 'ic sm')} Aus einer anderen App</div>${p.note ? `<div class="late oi-note">${esc(p.note)}</div>` : ''}
        <table class="kv"><tr><td>Adresse</td><td id="oiAddr"${p.adr ? '' : ' class="muted"'}>${p.adr ? esc(p.adr) : 'wird gesucht …'}</td></tr><tr><td>Koordinaten</td><td><b class="sel">${esc(dec)}</b></td></tr></table>
        <div class="btn-row">${ctx.routeBtns(title === 'Punkt' ? `Punkt ${lat.toFixed(5)}, ${lon.toFixed(5)}` : title, lat, lon)}</div>
        <div class="btn-row">${ctx.shareBtn(title === 'Punkt' ? '' : title, lat, lon, { adr: p.adr })}<button class="btn" id="oiKeep">${ic('star', 'ic sm')} Merken und beschriften</button><button class="btn" id="oiCopy">${ic('copy', 'ic sm')} Koordinaten kopieren</button>${mapBtns(title === 'Punkt' ? '' : title, lat, lon)}</div>
        <div class="src">Adresse: Transitous/OpenStreetMap</div>`, { type: 'opened', id });
      ctx.highlight(lat, lon);
      document.getElementById('oiKeep').onclick = () => ctx.showPin({ lat, lon, name: p.name || '' });
      document.getElementById('oiCopy').onclick = async () => { try { await navigator.clipboard.writeText(dec); ctx.toast('Koordinaten kopiert'); } catch ($e) { oops($e); ctx.toast(dec); } };
      if (!p.adr) reverseAddress(lat, lon).catch(($e) => (oops($e), '')).then((a) => { const el = document.getElementById('oiAddr'); if (el && ctx.detail()?.id === id) { el.textContent = a || '–'; el.classList.toggle('muted', !a); } });
    }, quiet ? 0 : 850);
  }
  /** Ziel gefunden: Bei „Navigieren“ gleich die Strecke, außer es läuft schon eine Fahrt */
  function arrive(p, mode) {
    if (mode && !ctx.routing.running()) { ctx.routing.open({ to: { name: p.name || p.adr || `Punkt ${(+p.lat).toFixed(5)}, ${(+p.lon).toFixed(5)}`, lat: p.lat, lon: p.lon }, mode: TRAVEL[mode] || 'car' }); if (p.note) ctx.toast(p.note); return; }
    show(p);
  }
  async function find(r, my) {
    const near = r.near || ctx.near(), list = () => { if (ctx.routing.running()) { ctx.toast(`„${r.q}“ wurde nicht gefunden`); return; } if (r.near) ctx.map.setView([r.near.lat, r.near.lon], Math.max(14, ctx.map.getZoom()), { animate: false }); ctx.search(r.q); };
    const adr = HOUSE.test(r.q); if (!adr && !r.mode && (r.near || matchCategory(r.q) || splitIn(r.q))) { list(); return; }   // „Restaurants“ in der Nähe: alle zeigen
    if (!adr && !r.mode && !r.name && !ctx.routing.running()) { list(); return; }   // nur ein Name: Den richtigen sucht man besser selbst aus
    ctx.toast(`Suche „${(r.name || r.q).slice(0, 40)}“ …`); let h = null, A = null;
    const quick = async (q, at) => rank(fromTT(q, await geocodeTT(q, at)), at, q);
    // Name und Adresse: Der Laden selbst wird gleich mitgesucht und geöffnet, wenn er dort bekannt ist
    const shop = adr && r.name && !r.mode ? quick(`${r.name} ${/\d{4,5}\s+(\S+)/.exec(r.q)?.[1] || ''}`.trim(), near).catch(($e) => (oops($e), [])) : null;
    try { A = await import('./assist.js'); if (adr) { h = (await quick(r.q, near))[0]; if (h && (h.g !== 'addr' || !sameStreet(r.q, h) || !sameTown(r.q, h) || A.houseNote(r.q, h))) h = null; } } catch ($e) { oops($e); h = null; }
    // Erst wenn die schnelle Suche das Haus nicht kennt, alle Dienste fragen (dauert länger)
    if (!h && my === seq) h = await Promise.race([A?.find1(r.q, near, true).catch(($e) => (oops($e), null)), new Promise((done) => { setTimeout(done, 9000, null); })]);
    if (my !== seq) return; if (!h || (adr ? !h.own && !(sameTown(r.q, h) && onStreet(r.q, h)) : (h.score ?? 1) < 0.75)) { list(); return; }
    const x = shop && (await shop).find((y) => y.osm && y.score >= 0.85 && distM(y.lat, y.lon, h.lat, h.lon) < 200); if (my !== seq) return; if (x) { ctx.openHit(x, !ctx.routing.guided()); return; }
    if (!adr && !r.mode) { ctx.openHit(h, !ctx.routing.guided()); return; }
    arrive({ lat: h.lat, lon: h.lon, name: r.name || h.title, adr: adr && !h.own ? [h.title, h.sub].filter(Boolean).join(', ') : '', note: h.own ? '' : A.houseNote(r.q, h), zoom: r.zoom }, r.mode);
  }
  async function open(text, name) {
    const my = ++seq, r = readShared(text, name); last = Date.now();
    if (r.none) { if (!/^(geo|google\.navigation):/i.test(text)) ctx.toast('In dem geteilten Text steht kein Ort'); return; }
    ctx.closeAll();
    if (r.osm) {
      ctx.toast('Ort wird geladen …'); const p = await ctx.osm(`${r.osm.type}/${r.osm.id}`); if (my !== seq) return;
      if (p) { if (!ctx.routing.guided()) ctx.fly(p.lat, p.lon, Math.max(ctx.map.getZoom(), 17)); ctx.later(() => ctx.openPlace(p), 850); } else if (r.lat != null) show(r); else ctx.toast('Der Ort lässt sich gerade nicht laden');
    } else if (r.lat != null) arrive(r, r.mode);
    else if (r.q) await find(r, my);
    else ctx.toast('In diesem Kurzlink steht kein Ort. Kopiere stattdessen die Adresse und teile sie mit All-Maps');
  }
  function pull() {
    if (!nativeHas('openedPlace')) return; const raw = nativeSync('openedPlace'); if (!raw) return;
    let o; try { o = JSON.parse(raw); } catch ($e) { oops($e); return; } open(String(o.text || ''), String(o.name || '')).catch((e) => (oops(e), console.warn('Ort aus anderer App', e)));
  }

  // ------------------------------------------------------------- Einstellungen
  const STATE = { own: 'All-Maps ist deine Karten-App: Orte aus anderen Apps öffnen sich hier.', ask: 'Android fragt jedes Mal. Tippe auf „Auswählen“, dann auf All-Maps und „Immer“.', other: 'Zurzeit öffnet eine andere App. Ändern: in den Android-Einstellungen diese App öffnen, „Standardmäßig öffnen“ zurücksetzen und dann hier auswählen.' };
  const html = () => {
    if (!nativeHas('mapsDefault')) return ''; const st = String(nativeSync('mapsDefault') || 'ask'), k = STATE[st] ? st : 'ask';
    return `<div class="group-title">Orte aus anderen Apps</div><div class="list"><div class="row"><div class="ico">${ic('map-pin')}</div><div class="txt"><b>Als Karten-App</b><small>${STATE[k]}</small></div></div></div>
      <div class="btn-row">${k === 'own' ? '' : `<button class="btn primary" id="oiPick">${ic('check', 'ic sm')} Auswählen</button>`}<button class="btn" id="oiWeb">${ic('link', 'ic sm')} Karten-Links im Web</button></div>
      <div class="field"><small>Über „Teilen“ geht es immer: Adresse oder Karten-Link teilen und All-Maps antippen. „Karten-Links im Web“ öffnet die Android-Seite, auf der du Links von Google Maps, Apple Karten und OpenStreetMap hierher leiten kannst. Kurzlinks von Google Maps enthalten keinen Ort; dann hilft nur der mitgeteilte Name.</small></div>`;
  };
  function bind() { const a = document.getElementById('oiPick'), b = document.getElementById('oiWeb'); if (a) a.onclick = () => nativeSync('pickMaps'); if (b) b.onclick = () => nativeSync('linkSettings'); }

  return {
    html, bind, open, recent: () => Date.now() - last < 6000,
    /** Erst, wenn die ganze Oberfläche bereit ist */
    boot() { window.__umsichtPlace = pull; document.addEventListener('visibilitychange', () => { if (!document.hidden) pull(); }); pull(); },
  };
}
