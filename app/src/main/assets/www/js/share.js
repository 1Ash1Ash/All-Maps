// Teilen: Der Text geht nur an die App, die man im Teilen-Menü des Geräts auswählt, ohne Server dazwischen.
// Ankunftszeit (ohne Standort, ohne Link), ein Ort oder einmalig der eigene Standort (Name, Adresse, Links auf Google Maps und openstreetmap.org).
import { ic } from './icons.js';
import { nativeHas, nativeSync } from './net.js';
import { oops } from './errlog.js';

const T = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' }), D = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
const BY = { pt: 'mit Bus & Bahn', car: 'mit dem Auto', bike: 'mit dem Fahrrad', foot: 'zu Fuß' };
/** mode: pt | car | bike | foot, to: Name des Ziels, at: Ankunft (ms), stops: offene Zwischenstopps, late: Minuten Verspätung */
export function etaText({ mode, to, at, stops = 0, late = 0, lines = [] }, now = Date.now()) {
  const day = new Date(at).toDateString() === new Date(now).toDateString() ? '' : ` am ${D.format(new Date(at))}`;
  return `Ich bin ${BY[mode] || 'unterwegs'}${BY[mode] ? ' unterwegs' : ''}${to ? ` nach: ${to}` : ''}${lines.length ? ` (${lines.join(', ')})` : ''}. Ankunft voraussichtlich${day} um ${T.format(new Date(at))} Uhr${late > 0 ? ` (+${late} min)` : ''}${stops ? `, ohne Aufenthalt ${stops === 1 ? 'am Zwischenstopp' : 'an den Zwischenstopps'}` : ''}.`;
}
/** Teilen-Menü öffnen. Ergebnis: false = ging nicht, 'copy' = stattdessen in die Zwischenablage kopiert */
export async function shareText(text) {
  if (nativeHas('share')) return nativeSync('share', text) !== false;
  try { if (navigator.share) { await navigator.share({ text }); return true; } } catch (e) { oops(e); if (e?.name === 'AbortError') return true; }
  try { await navigator.clipboard.writeText(text); return 'copy'; } catch ($e) { oops($e); return false; }
}

// ------------------------------------------------------------- Ort und eigener Standort
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const line = (s, max) => [...String(s ?? '').replace(/[\p{Cc}\s]+/gu, ' ').trim()].slice(0, max).join('').trim();
/** Zwei Links auf denselben Punkt, je eine Zeile, beim Teilen wird keiner davon abgerufen: Google Maps öffnen die meisten Handys gleich in der
 *  Karten-App (offizielle Form ohne Schlüssel), OpenStreetMap geht in jedem Browser. Ohne Beschriftung davor, sonst hielten ältere All-Maps sie für den Namen */
export const gmapsUrl = (lat, lon, find = '') => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(find || `${(+lat).toFixed(5)},${(+lon).toFixed(5)}`);
export const mapLinks = (lat, lon, zoom = 17) => { const a = (+lat).toFixed(5), b = (+lon).toFixed(5); return `${gmapsUrl(lat, lon)}\nhttps://www.openstreetmap.org/?mlat=${a}&mlon=${b}#map=${zoom}/${a}/${b}`; };
/** Name, Zusatz (Parkdeck), Adresse und Links, je eine Zeile. Ohne Namen und Adresse stehen die Koordinaten da */
export function placeText({ name, sub, adr, lat, lon }) {
  const n = line(name, 80), s = line(sub, 120), a = line(adr, 140), head = [n, s, a && a !== n ? a : ''].filter(Boolean);
  return [...(n || a ? head : [...head, `${(+lat).toFixed(5)}, ${(+lon).toFixed(5)}`]), mapLinks(lat, lon)].join('\n');
}
/** Die erste Zeile endet mit „:“, damit All-Maps beim Empfänger die Adresse als Namen nimmt und nicht „Ich bin hier“ */
export const meText = ({ lat, lon, acc, t, adr }) => [`Ich bin hier (${T.format(new Date(t))} Uhr${acc ? `, auf etwa ${Math.max(1, Math.round(acc))} m genau` : ''}):`, line(adr, 140), mapLinks(lat, lon)].filter(Boolean).join('\n');
/** Ort in einer anderen Karte ansehen: Karten-App des Handys, Google Maps, OpenStreetMap (osm: "node/123"). find: Name und Adresse, dann zeigt Google den Eintrag mit Bewertungen statt nur den Punkt */
export function mapBtns(name, lat, lon, { osm = '', find = '' } = {}) {
  if (!Number.isFinite(+lat) || !Number.isFinite(+lon)) return '';
  const b = (url, text) => `<button class="btn" data-ext="${esc(url)}">${text}</button>`;
  return b(`geo:${lat},${lon}?q=${lat},${lon}${name ? `(${encodeURIComponent(String(name))})` : ''}`, 'In Karten-App') + b(gmapsUrl(lat, lon, find), find ? `${ic('star', 'ic sm')} Google Maps mit Bewertungen` : 'In Google Maps') + (osm ? b('https://www.openstreetmap.org/' + osm, 'In OpenStreetMap') : '');
}
export function shareBtn(name, lat, lon, more = {}) {
  if (lat == null || lon == null || !Number.isFinite(+lat) || !Number.isFinite(+lon)) return '';
  return `<button class="btn" data-share-place="${esc(JSON.stringify({ name: line(name, 80), lat: +lat, lon: +lon, ...(more.sub ? { sub: more.sub } : {}), ...(more.adr ? { adr: more.adr } : {}) }))}">${ic('share-2', 'ic sm')} Ort teilen</button>`;
}

/** ctx: { me() → { lat, lon, acc, t, exact } | null, locate(), locState(), address(lat, lon), showDetail, toast, dist(lat, lon, lat, lon) } */
export function createShare(ctx) {
  let adr = null, asking = false, askedAt = 0, tick = 0, ticks = 0;   // adr: { lat, lon, text }
  const out = async (text, what) => { const r = await shareText(text); if (r === 'copy') ctx.toast(`${what} kopiert – jetzt in eine Nachricht einfügen`); else if (!r) ctx.toast('Teilen geht hier nicht'); };
  const near = (p) => adr && ctx.dist(adr.lat, adr.lon, p.lat, p.lon) < 25;
  const box = () => document.querySelector('#detailSheet.open #shareMe');   // geschlossene Fenster behalten ihren Inhalt
  function html() {
    const p = ctx.me(); if (!p) return `<div class="sos-wait">${ctx.locState() === 'off' || ticks > 45 ? 'Kein Standort. Bitte schalte am Handy den Standort ein.' : '<span class="spinner"></span> Standort wird gesucht …'}</div>`;
    const min = Math.round((Date.now() - p.t) / 60000), rough = !p.exact || p.acc > 100 || min > 1;
    return `<b class="sos-addr">${near(p) ? esc(adr.text || 'Keine Adresse gefunden') : 'Adresse wird gesucht …'}</b>
      <small class="${rough ? 'late' : 'muted'}">Auf etwa ${Math.max(1, Math.round(p.acc || 0))} m genau${min > 1 ? `, von vor ${min} min` : ''}${p.exact ? '' : '. Ein genauerer Standort wird gesucht'}</small>
      <div class="btn-row"><button class="btn primary" data-share-me>${ic('share-2', 'ic sm')} Standort teilen</button><button class="btn" data-share-copy>${ic('copy', 'ic sm')} Kopieren</button></div>`;
  }
  function draw() { const el = box(), h = el && html(); if (el && el._h !== h) { el._h = h; el.innerHTML = h; } }
  async function ask() {
    const p = ctx.me(); if (!p || asking || near(p) || document.hidden || Date.now() - askedAt < 5000) return; asking = true; askedAt = Date.now(); let text = '';   // in Fahrt höchstens alle 5 s
    try { text = await ctx.address(p.lat, p.lon); } catch ($e) { oops($e); /* ohne Adresse */ } finally { asking = false; }
    adr = { lat: p.lat, lon: p.lon, text }; draw();
  }
  function open() {
    ctx.locate(); ticks = askedAt = 0; if (adr && !adr.text) adr = null;   // beim letzten Mal keine Adresse bekommen: neu versuchen
    ctx.showDetail('Mein Standort', `<div class="sos-pos" id="shareMe"></div><div class="muted small">Verschickt wird einmal dieser Punkt mit Uhrzeit, Adresse und Links auf Google Maps und OpenStreetMap, an die App, die du auswählst. Er bewegt sich nicht mit.</div><div class="src">Adresse: Transitous/OpenStreetMap</div>`, { type: 'shareme', id: 'me' });
    draw(); ask(); clearInterval(tick); tick = setInterval(() => { if (!box()) { clearInterval(tick); return; } ticks++; draw(); ask(); }, 1000);
  }
  document.addEventListener('click', async (e) => {
    const b = e.target.closest?.('[data-share-place],[data-share-me],[data-share-copy]'); if (!b) return;
    if (b.dataset.sharePlace) {
      let p; try { p = JSON.parse(b.dataset.sharePlace); } catch ($e) { oops($e); return; }
      // Beschriftung und Adresse aus dem offenen Fenster: Beides kann nach dem Öffnen dazugekommen sein
      const typed = b.closest('#detailBody')?.querySelector('#pinName'), found = b.closest('#detailBody')?.querySelector('#pinAddr:not(.muted), #oiAddr:not(.muted)');
      await out(placeText({ ...p, name: typed ? typed.value : p.name, adr: p.adr || found?.textContent }), 'Ort'); return;
    }
    const p = ctx.me(); if (!p) { ctx.toast('Der Standort ist gerade nicht da'); return; }
    const text = meText({ ...p, adr: near(p) ? adr.text : '' });
    if (b.hasAttribute('data-share-me')) { await out(text, 'Standort'); return; }
    try { await navigator.clipboard.writeText(text); ctx.toast('Standort kopiert'); } catch ($e) { oops($e); ctx.toast('Kopieren geht hier nicht'); }
  });
  return { open, fix() { if (box()) { draw(); ask(); } } };
}
