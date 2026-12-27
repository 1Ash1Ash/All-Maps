// Tanken und Laden unterwegs: Tankstellen und Ladesäulen entlang der Strecke, mit Preis, Umweg und (wo gemeldet) freien
// Ladepunkten. Den Umweg rechnet derselbe Dienst wie die Strecke (OSRM, FOSSGIS e. V.) in einer einzigen Anfrage: Fahrzeit
// von der Strecke zur Tankstelle und zurück auf die Strecke, verglichen mit dem Weiterfahren.
import { overpass } from './overpass.js';
import { httpJson } from './net.js';
import { ic } from './icons.js';
import { fuelAlong } from './connectors.js';
import { chargerState, fetchChargers, loadTariffs, tariffOf } from './opendata.js';
import { loadHours, status } from './hours.js';
import { settings } from './settings.js';
import { oops } from './errlog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WIDE = 2000;          // so weit neben der Strecke wird gesucht (m)
const MAX = 12;             // für so viele wird der Umweg genau gerechnet
const REACH = 9000;         // Vergleichsstück der Strecke vor und nach der Tankstelle (m): dazwischen liegen genug Ausfahrten
const PART = 100000;        // längere Strecken werden abschnittsweise durchsucht (m)
const KM = Math.PI / 180;
const distM = (a, b) => 6371000 * Math.hypot((b.lon - a.lon) * KM * Math.cos((a.lat + b.lat) * KM / 2), (b.lat - a.lat) * KM);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const LATE = new Error('Kartendaten zu langsam');

/** Punkt der Strecke bei Meter m */
export function pointAt(r, m) {
  const { cum, pts } = r; let i = 0, hi = cum.length - 1; while (i < hi) { const k = (i + hi) >> 1; if (cum[k] >= m) hi = k; else i = k + 1; } if (!i) return { lat: pts[0][0], lon: pts[0][1] };
  const f = cum[i] > cum[i - 1] ? Math.max(0, (m - cum[i - 1]) / (cum[i] - cum[i - 1])) : 0;
  return { lat: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, lon: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f };
}
/** Punkte alle step Meter zwischen from und to, Anfang und Ende immer dabei */
export function sample(r, from, to, step) {
  const n = Math.max(1, Math.ceil((to - from) / step)); return Array.from({ length: n + 1 }, (_, i) => pointAt(r, from + (to - from) * i / n));
}
/** Ausschnitte entlang der Strecke mit Rand */
export function boxesAlong(r, from, to, size = 9000) {
  const n = Math.max(1, Math.ceil((to - from) / size)), out = [], pad = WIDE / 111320;
  for (let i = 0; i < n; i++) {
    const p = sample(r, from + (to - from) * i / n, from + (to - from) * (i + 1) / n, 500), la = p.map((x) => x.lat), lo = p.map((x) => x.lon), k = pad / Math.cos(la[0] * KM);
    out.push({ s: Math.min(...la) - pad, n: Math.max(...la) + pad, w: Math.min(...lo) - k, e: Math.max(...lo) + k });
  }
  return out;
}
const kwOf = (t) => {   // Höchstleistung aus OpenStreetMap („150 kW“, „22“, „11000 W“)
  let max = 0;
  for (const [k, v] of Object.entries(t)) { if (!/^(socket:.+:output|charging_station:output|maxpower)$/.test(k)) continue; for (const x of String(v).split(';')) { const m = /^\s*(\d+(?:[.,]\d+)?)\s*(kw|w|kva)?\s*$/i.exec(x); if (!m) continue; let w = parseFloat(m[1].replace(',', '.')); if (/^w$/i.test(m[2] || '') || (!m[2] && w > 1000)) w /= 1000; if (w <= 1000) max = Math.max(max, w); } }
  return max;
};
/** Orte aus OpenStreetMap vereinheitlichen */
export function fromOsm(els, kind) {
  const out = [];
  for (const e of Array.isArray(els) ? els : []) {
    const t = e?.tags || {}, lat = e?.lat ?? e?.center?.lat, lon = e?.lon ?? e?.center?.lon; if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const name = String(t.brand || t.name || t.operator || (kind === 'fuel' ? 'Tankstelle' : 'Ladesäule')).slice(0, 80);
    out.push({ id: `osm:${e.type}/${e.id}`, lat, lon, name, tags: t, price: null, open: null, ...(kind === 'fuel' ? {} : { kw: kwOf(t), all: Math.min(99, parseInt(t.capacity, 10) || 0) }), src: 'OpenStreetMap' });
  }
  return out;
}
const chargeTxt = (p) => (!p ? '' : `${p.min.toFixed(2)}${p.max - p.min >= 0.01 ? `–${p.max.toFixed(2)}` : ''} €/kWh`.replace(/\./g, ','));
/** Preis des schnellsten passenden Steckers */
function chargerPrice(x, minW) {
  let best = null; for (const e of x.evses) for (const p of e.plugs) if (p.w >= minW && p.tid && (!best || p.w > best.w)) { const t = tariffOf(p.tid); if (t) best = { w: p.w, t }; }
  return best?.t || null;
}
export function fromOcpdb(list, minKw) {
  return list.map((x) => { const c = chargerState(x, minKw * 1000); return !c.all || (c.live && c.dead === c.all) ? null : { id: 'ocp:' + x.id, lat: x.lat, lon: x.lon, name: String(x.op || x.name || 'Ladesäule').replace(/^[A-Z]{2}\*(?=\S)/, ''), raw: x, kw: c.max / 1000, all: c.all, free: c.live ? c.free : null, open: x.open ? true : null, tags: {}, src: 'MobiData BW' }; }).filter(Boolean);
}
/** Preisliste (beste Angaben zuerst) und OpenStreetMap zusammenführen: gleiche Tankstelle nur einmal */
export function mergeStations(lists, near = 90) {
  const out = [];
  for (const x of lists.flat()) {
    const o = out.find((y) => Math.abs(y.lat - x.lat) < 0.002 && distM(x, y) < near);
    if (!o) { out.push({ ...x }); continue; }
    if (o.price == null && x.price != null) Object.assign(o, { price: x.price, open: x.open });
    if (!o.tags?.opening_hours && x.tags?.opening_hours) o.tags = x.tags;
    if (o.open == null) o.open = x.open;
  }
  return out;
}
/** Günstigster und mittlerer bekannter Preis: { low, mid } oder null */
export function priceSpan(list) { const p = list.filter((x) => x.price != null && !x.shut).map((x) => x.price).sort((a, b) => a - b); return p.length ? { low: p[0], mid: p[p.length >> 1] } : null; }
/** Bewertung in Sekunden: Umweg, dazu Preis (1 € Mehrkosten zählt wie 2 min), geschlossen, belegt. Unbekannter Preis: wie der mittlere, dazu etwas für die Ungewissheit */
export function rate(x, span, kind) {
  const more = (p) => (p - span.low) * (kind === 'fuel' ? 40 : 30) * 120, cost = !span ? 0 : x.price == null ? Math.max(150, more(span.mid) + 60) : more(x.price);
  return x.detour + cost + (x.shut ? 3600 : 0) + (x.free === 0 ? 480 : 0) + (kind === 'fuel' ? 0 : Math.max(0, 150 - x.kw) * 2);
}
/** Vorauswahl: gut verteilt über den Abschnitt, nach geschätztem Umweg und Preis */
export function preselect(all, from, to, kind, max = MAX) {
  const L = priceSpan(all);
  const s = all.map((x) => ({ ...x, detour: x.off * 2.6 / (x.off < 400 ? 7 : 11) })).map((x) => ({ ...x, score: rate(x, L, kind) })).sort((a, b) => a.score - b.score);
  const third = (x) => Math.min(2, Math.floor((x.m - from) / Math.max(1, to - from) * 3)), n = [0, 0, 0], take = [];
  for (const x of s) if (n[third(x)] < max / 3) { n[third(x)]++; take.push(x); }
  for (const x of s) if (take.length < max && !take.includes(x)) take.push(x);
  return take;
}
/** Umweg in Sekunden je Ort (null = nicht erreichbar) aus einer Tabelle Fahrzeiten */
export async function detours(r, list, start, slot, signal) {
  const total = r.cum[r.cum.length - 1], c = [], f = (p) => `${(+p.lon).toFixed(6)},${(+p.lat).toFixed(6)}`;
  for (const x of list) { x.a = Math.max(start, x.m - REACH); x.b = Math.min(total, x.m + REACH); c.push(f(pointAt(r, x.a)), f(x), f(pointAt(r, x.b))); }
  const src = list.flatMap((_, i) => [3 * i, 3 * i + 1]).join(';'), dst = list.flatMap((_, i) => [3 * i + 1, 3 * i + 2]).join(';');
  await slot();
  const d = await httpJson(`https://routing.openstreetmap.de/routed-car/table/v1/driving/${c.join(';')}?sources=${src}&destinations=${dst}&annotations=duration`, { timeoutMs: 15000, signal });
  const t = d?.code === 'Ok' && Array.isArray(d.durations) ? d.durations : null; if (!t) throw new Error('kein Ergebnis');
  return list.map((_, i) => { const go = num(t[2 * i]?.[2 * i]), on = num(t[2 * i]?.[2 * i + 1]), back = num(t[2 * i + 1]?.[2 * i + 1]); return go == null || back == null || on == null ? null : Math.max(0, go + back - on); });
}

/**
 * Suchen. o: { r (Strecke), kind: 'fuel' | 'charge', from, to (Meter), start (ab hier fährt man), project, slot (Anfrageabstand), eta(m) → ms, signal, onNote }
 * Ergebnis: { list: [{ id, lat, lon, name, m, detour (s), exact, price, kw, free, all, shut, hours, at }], noKey, failed, more }
 * more: OpenStreetMap antwortet zäh und wird nachgereicht – onMore(Ergebnis) kommt dann noch einmal
 */
export async function findAlong(o) {
  const { r, kind, from, to, signal } = o, S = settings.get(), server = S.overpassUrl, line = sample(r, from, to, Math.max(800, (to - from) / 70)).map((p) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join(',');
  const osm = (what) => overpass(`[out:json][timeout:25];nwr["amenity"="${what}"]["access"!~"^(private|no|customers|permit|employees|residents|delivery)$"]["hgv"!="only"](around:${WIDE},${line});out center tags 600;`, { server, patience: 4000, timeoutMs: 25000, signal }).then((j) => j?.elements);
  let all = [], res = { noKey: false, failed: false }, later = null;
  if (kind === 'fuel') {
    const type = S.fuelType, prices = fuelAlong(sample(r, from, to, 5000), (S.tankerkoenigKey || '').trim());
    const maps = osm('fuel').then((e) => fromOsm(e, 'fuel').filter((x) => type !== 'diesel' || x.tags['fuel:diesel'] !== 'no'));
    // Sind genug Preise da, wartet die Liste höchstens 3,5 s auf OpenStreetMap (Öffnungszeiten, Tankstellen ohne Preis); der Rest kommt nach
    const late = prices.then((x) => (x.items.length < 5 ? new Promise(() => {}) : new Promise((_, no) => { setTimeout(no, 3500, LATE); })), () => new Promise(() => {}));
    const [P, O] = await Promise.allSettled([prices, Promise.race([maps, late])]);
    const pr = P.status === 'fulfilled' ? P.value : { items: [], failed: true };
    if (O.status === 'rejected' && (signal?.aborted || !pr.items.length)) throw O.reason;
    res = { noKey: !!pr.noKey, failed: pr.failed || O.status === 'rejected' };
    const priced = () => pr.items.map((x) => ({ id: x.id, lat: x.lat, lon: x.lon, name: x.title, price: x.p?.[type] > 0.3 ? x.p[type] : null, open: x.open, tags: {}, src: x.src }));
    all = mergeStations([priced(), O.status === 'fulfilled' ? O.value : []]);
    if (O.status === 'rejected' && O.reason === LATE && o.onMore) { res.more = true; res.failed = pr.failed; later = () => maps.then(async (m) => ({ ...res, more: false, list: await finish(mergeStations([priced(), m])) })); }
  } else {
    const min = S.chargeKw || 0, boxes = boxesAlong(r, from, to), got = [], own = new AbortController(), stop = () => own.abort(); let bad = 0, done = 0; const n = boxes.length;
    if (signal?.aborted) stop(); signal?.addEventListener('abort', stop, { once: true });
    // Antwortet die Datenbank sehr zäh, zählt nach 18 s, was bis dahin da ist
    const slow = setTimeout(() => { if (got.length > 5) { bad++; stop(); } }, 18000);
    const run = async () => { for (let b; (b = boxes.shift()) && !own.signal.aborted;) { try { got.push(...(await fetchChargers(b, 3, own.signal)).items); } catch (e) { oops(e); if (signal?.aborted) throw e; bad++; } done++; if (n > 3) o.onNote?.(`${Math.round(done / n * 100)} %`); } };
    try { await Promise.all([run(), run(), run()]); } finally { clearTimeout(slow); signal?.removeEventListener('abort', stop); }
    const seen = new Set(); all = fromOcpdb(got.filter((x) => !seen.has(x.id) && seen.add(x.id)), min);
    // Außerhalb Deutschlands (oder bei Störung) kennt die Datenbank nichts: OpenStreetMap
    const osmList = all.length < 4 ? await osm('charging_station').then((e) => fromOsm(e, 'charge').filter((x) => x.kw >= min)).catch((e) => { oops(e); if (e?.aborted || (bad && !all.length)) throw e; return []; }) : [];
    all = mergeStations([all, osmList], 60); res.failed = bad > 0;
    await Promise.race([loadTariffs(o.onPrices).catch(($e) => { oops($e); }), new Promise((ok) => { setTimeout(ok, 2500); })]);
    for (const x of all) if (x.raw) x.price = priceOf(x, min);
  }
  const first = { ...res, list: await finish(all) };
  later?.().catch(($e) => (oops($e), ({ ...first, more: false, failed: true }))).then((r) => { if (!signal?.aborted) o.onMore(r); });
  return first;

  /** Lage an der Strecke, Öffnungszeiten zur Ankunft, Umwege */
  async function finish(all) {
    all = all.map((x) => { const p = o.project(r, x.lat, x.lon, Math.max(o.start, from - WIDE), to + WIDE); return p && p.off <= WIDE * 1.3 && p.m >= o.start + (o.start ? 150 : 0) ? { ...x, m: p.m, off: p.off, at: o.eta(p.m) } : null; }).filter(Boolean);
    if (all.some((x) => x.tags?.opening_hours)) await loadHours().catch(($e) => { oops($e); });
    for (const x of all) {
      const st = x.tags?.opening_hours ? status(x.tags, x.lat, x.lon, new Date(x.at)) : null;
      x.shut = st?.state === 'closed' || ((!st || st.state === 'unknown') && x.open === false); x.hours = st?.state === 'closed' ? 'dann geschlossen' : st?.state === 'open' ? st.text.replace(/^Geöffnet · /, '').replace(/^Geöffnet$|^Rund um.*/, '24 h geöffnet') : x.open === false ? 'gerade geschlossen' : '';
    }
    const list = preselect(all, from, to, kind);
    if (list.length) try { (await detours(r, list, o.start, o.slot, signal)).forEach((d, i) => { list[i].detour = d; list[i].exact = true; }); } catch (e) { oops(e); if (e?.aborted) throw e; }
    const ok = list.filter((x) => x.detour != null), near = ok.filter((x) => x.detour <= 900);
    return near.length ? near : ok.slice(0, 5);
  }
}
function priceOf(x, min) { const t = chargerPrice(x.raw, min * 1000); x.tar = t; return t ? (t.min + t.max) / 2 + t.flat / 30 : null; }

// --------------------------------------------------------------- Oberfläche (im Fenster der Autostrecke)
/**
 * ctx: { route() → Strecke | null, pos() → gefahrene Meter, eta(m) → ms, project, slot, symbol(), map, render(), toast(), fmtKm, fmtDur, take(ort, meter), stops() → schon gewählte Zwischenstopps }
 */
export function createAlong(ctx) {
  const layer = L.layerGroup().addTo(ctx.map);
  let A = null;   // offene Suche: { kind, r, part, sort, loading, note, err, res, abort }
  const S = () => settings.get(), T_FMT = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
  const KINDS = { fuel: ['fuel', 'Tanken unterwegs', 'Tankstellen'], charge: ['plug-zap', 'Laden unterwegs', 'Ladesäulen'] };
  /** Abschnitte einer langen Strecke in Metern */
  function parts(r, start) {
    const end = r.cum[r.cum.length - 1], n = Math.max(1, Math.round((end - start) / PART)); if (end - start <= PART * 1.3) return [[start, end]];
    return Array.from({ length: n }, (_, i) => [start + i * PART, i === n - 1 ? end : start + (i + 1) * PART]);
  }
  function close(silent) { if (!A) return; A.abort.abort(); A = null; layer.clearLayers(); if (!silent) ctx.render(); }
  async function run() {
    const a = A, r = ctx.route(); if (!a || !r) return;
    a.abort?.abort(); a.abort = new AbortController(); a.r = r; a.start = ctx.pos(); a.parts = parts(r, a.start); a.part = Math.min(a.part, a.parts.length - 1);
    Object.assign(a, { loading: true, err: '', note: '', res: null, late: null }); const me = a.abort, mine = () => A === a && a.abort === me; layer.clearLayers(); ctx.render();
    try {
      const none = `Keine ${a.kind === 'fuel' ? 'Tankstelle' : S().chargeKw ? `Ladesäule ab ${S().chargeKw} kW` : 'Ladesäule'} direkt an ${a.parts.length > 1 ? 'diesem Abschnitt' : 'der Strecke'} gefunden`;
      const [from, to] = a.parts[a.part], res = await findAlong({ r, kind: a.kind, from, to, start: a.start, project: ctx.project, slot: ctx.slot, eta: ctx.eta, signal: me.signal,
        onNote: (t) => { if (mine()) { a.note = t; const el = document.getElementById('alNote'); if (el) el.textContent = t; } },
        onMore: (x) => { if (!mine()) return; a.late = x; if (!a.loading) { a.res = x; a.err = x.list.length ? '' : none; draw(); ctx.render(); } },
        onPrices: () => { if (mine() && a.res) { for (const x of a.res.list) if (x.raw) x.price = priceOf(x, S().chargeKw || 0); ctx.render(); } } });
      if (!mine()) return;
      a.res = a.late || res; if (!a.res.list.length) a.err = none;
    } catch (e) { oops(e); if (!mine()) return; a.err = `Suche gerade nicht möglich${e?.message && !/abgebrochen/.test(e.message) ? `: ${e.message}` : ''}`; }
    a.loading = false; draw(); ctx.render();
  }
  const order = () => {
    const l = [...(A.res?.list || [])], L2 = priceSpan(l);
    const by = { best: (x) => rate(x, L2, A.kind), price: (x) => (x.price ?? 99) + (x.shut ? 50 : 0), detour: (x) => x.detour + (x.shut ? 1e5 : 0) }[A.sort];
    return l.sort((x, y) => by(x) - by(y) || x.m - y.m);
  };
  function draw() { layer.clearLayers(); for (const x of A?.res?.list || []) ctx.symbol([x.lat, x.lon], KINDS[A.kind][0], x.shut || x.free === 0 ? '#64748b' : '#16a34a', 26).addTo(layer); }
  const seg = (attr, items, cur) => `<div class="seg">${items.map(([v, t]) => `<button ${attr}="${v}" class="${String(v) === String(cur) ? 'on' : ''}" aria-pressed="${String(v) === String(cur)}">${t}</button>`).join('')}</div>`;
  function row(x, i) {
    const F = A.kind === 'fuel', price = F ? (x.price == null ? '' : `${x.price.toFixed(3).replace('.', ',')} €`) : chargeTxt(x.tar), min = Math.round(x.detour / 60);
    const live = F || !x.all ? '' : x.free == null ? `${x.all} Ladepunkt${x.all === 1 ? '' : 'e'}` : `<b class="${x.free ? 'ontime' : 'late'}">${x.free} von ${x.all} frei</b>`;
    const sub = [`in ${ctx.fmtKm(Math.max(20, x.m - ctx.pos()))}`, `an\u00a0${T_FMT.format(new Date(x.at))}`, !F && x.kw ? `bis ${Math.round(x.kw)} kW` : '', live, x.hours ? `<span${x.shut ? ' class="late"' : ''}>${esc(x.hours)}</span>` : '', !F && x.tar?.flat ? `+ ${x.tar.flat.toFixed(2).replace('.', ',')} € je Vorgang` : ''].filter(Boolean);
    return `<button class="car-step al-row${x.shut ? ' off' : ''}" data-al-take="${i}">${ic(KINDS[A.kind][0], 'ic')}<span><b>${esc(x.name)}</b><small>${sub.join(' · ')}</small></span><em>${price ? `<b>${price}</b><br>` : ''}${min < 1 ? 'kein Umweg' : `${x.exact ? '' : 'ca. '}+${ctx.fmtDur(x.detour * 1000)}`}</em></button>`;
  }
  function html() {
    const r = ctx.route(); if (!r) return '';
    if (!A) return `<div class="btn-row al-open">${Object.entries(KINDS).map(([k, [g, t]]) => `<button class="btn" data-al-open="${k}">${ic(g, 'ic sm')} ${t}</button>`).join('')}</div>`;
    const F = A.kind === 'fuel', [g, t] = KINDS[A.kind], l = A.res ? order() : [], priced = l.some((x) => x.price != null); A.list = l;
    let h = `<div class="section al-head">${ic(g, 'ic sm')} ${t}<button class="iconbtn sm" data-al-close aria-label="Schließen">${ic('x')}</button></div>`
      + (F ? seg('data-al-fuel', [['e10', 'Super E10'], ['e5', 'Super E5'], ['diesel', 'Diesel']], S().fuelType) : seg('data-al-kw', [[0, 'Alle'], [50, 'ab 50 kW'], [150, 'ab 150 kW']], S().chargeKw));
    if (A.parts?.length > 1) h += `<div class="al-parts">${A.parts.map(([a, b], i) => `<button class="chipbtn sm${i === A.part ? ' on' : ''}" data-al-part="${i}" aria-pressed="${i === A.part}">${Math.round((a - A.start) / 1000)}–${Math.round((b - A.start) / 1000)} km</button>`).join('')}</div>`;
    if (A.loading) return `${h}<div class="muted"><span class="spinner"></span>Suche ${KINDS[A.kind][2]} an der Strecke … <span id="alNote">${esc(A.note)}</span></div>`;
    if (priced && l.length > 1) h += seg('data-al-sort', [['best', 'Beste Wahl'], ['price', 'Preis'], ['detour', 'Umweg']], A.sort);
    h += l.length ? `<div class="car-list pk">${l.map(row).join('')}</div>` : `<div class="muted">${esc(A.err)}</div>`;
    if (l.length) h += `<div class="muted small">Antippen: wird Zwischenstopp. ${F ? 'Preise: Tankerkönig (MTS-K; ohne Schlüssel über InfraNode), E-Control, prix-carburants.gouv.fr.' : 'Preise: Laden ohne Vertrag laut Betreiber, ohne Gewähr. Quelle: MobiData BW, Bundesnetzagentur.'} Karte: © OpenStreetMap-Mitwirkende.</div>`;
    if (A.res?.more) h += '<div class="muted small"><span class="spinner"></span>Weitere Tankstellen und Öffnungszeiten laden noch …</div>';
    else if (l.length && A.res?.failed) h += '<div class="muted small">Nicht alle Quellen haben geantwortet: Die Liste kann unvollständig sein.</div>';
    if (F && A.res?.noKey) h += `<div class="muted small">In Deutschland gibt es Preise ohne Schlüssel nur in 84 Städten. Mit dem kostenlosen Tankerkönig-Schlüssel siehst du sie überall.</div><div class="btn-row"><button class="btn ghost" data-goto="connectorsPage">Schlüssel eintragen</button></div>`;
    return h;
  }
  /** true = erledigt */
  function click(e) {
    const b = e.target.closest('[data-al-open],[data-al-close],[data-al-fuel],[data-al-kw],[data-al-part],[data-al-sort],[data-al-take]'); if (!b) return false;
    const d = b.dataset;
    if (d.alOpen) { A = { kind: d.alOpen, part: 0, sort: 'best' }; run(); } else if (b.hasAttribute('data-al-close')) close();
    else if (!A) return true;
    else if (d.alFuel) { settings.set({ fuelType: d.alFuel }); run(); } else if (d.alKw) { settings.set({ chargeKw: +d.alKw }); run(); }
    else if (d.alPart) { A.part = +d.alPart; run(); } else if (d.alSort) { A.sort = d.alSort; ctx.render(); }
    else if (d.alTake) { const x = A.list?.[+d.alTake]; if (x && A.r === ctx.route()) { close(true); ctx.take({ lat: x.lat, lon: x.lon, name: x.name }, x.m); } }
    return true;
  }
  return { html, click, close, open: () => !!A, /** Strecke gewechselt: unterwegs schließen, beim Planen neu suchen */ changed(again) { if (!A || A.r === ctx.route()) return; if (again && ctx.route()) run(); else close(true); } };
}
