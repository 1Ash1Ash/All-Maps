// Verbindungssuche mit Bus & Bahn (Transitous): Start/Ziel frei wählbar, Abfahrt oder Ankunft,
// Fahrrad zum/vom Halt oder im Zug, frühere/spätere Verbindungen, andere Anschlüsse beim Umsteigen
// (mit Echtzeit – auch ein verspäteter Zug, den man dadurch noch bekommt) und gespeicherte Strecken.
import { fetchPlan, geocodeTT, modeInfo } from './sources.js';
import { MODE_GLYPH, ic } from './icons.js';
import { ticketOptions } from './tickets.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T_FMT = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const D_FMT = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
const fmtT = (t) => (t == null ? '' : T_FMT.format(new Date(t)));
const mins = (ms) => Math.max(0, Math.round(ms / 60000));
const fmtDur = (ms) => { const m = mins(ms); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const fmtKm = (m) => (m == null ? '' : m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
const pad = (n) => String(n).padStart(2, '0');
const localInput = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const delayMin = (t, s) => (t != null && s != null ? Math.round((t - s) / 60000) : 0);
const delayHtml = (t, s) => { const d = delayMin(t, s); return d > 0 ? ` <span class="late">+${d}</span>` : ''; };
const RAIL = /RAIL|SUBURBAN|SUBWAY|METRO/;
const platLbl = (m) => (RAIL.test(m) ? 'Gleis' : 'Steig');
const placeOk = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
const cleanPlace = (p) => (placeOk(p) || p?.me ? { name: String(p.name || '').slice(0, 120), lat: p.me ? null : +p.lat, lon: p.me ? null : +p.lon,
  ...(p.me ? { me: true } : {}), ...(typeof p.stopId === 'string' && p.stopId ? { stopId: p.stopId.slice(0, 120) } : {}) } : null);

/**
 * ctx: { map, settings, toast, openPanel, closePanelId, isOpen(id), myPos(), goToTrip(tripId, line, modeName) }
 */
export function createRouting(ctx) {
  const { map, settings, toast } = ctx;
  const S = () => settings.get();
  const st = { from: { me: true, name: 'Mein Standort' }, to: null, when: 'now', time: '', bike: { pre: false, post: false, carry: false, mid: false },
    res: null, sel: null, loading: false, err: '', seq: 0, altSeq: 0, alt: null, pick: null };
  const layer = L.layerGroup().addTo(map);
  const body = () => document.getElementById('routeBody');

  // --------------------------------------------------------------- Orte
  function resolve(p) {
    if (!p) return null;
    if (p.me) { const m = ctx.myPos(); return m ? { lat: m.lat, lon: m.lon, name: 'Mein Standort' } : null; }
    return placeOk(p) ? p : null;
  }
  const label = (p) => (!p ? '' : p.me ? 'Mein Standort' : p.name || `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`);

  // --------------------------------------------------------------- Karte
  function drawItin(it) {
    layer.clearLayers();
    if (!it) return;
    const all = [];
    for (const l of it.legs) {
      const pts = l.pts.length > 1 ? l.pts : [[l.from.lat, l.from.lon], [l.to.lat, l.to.lon]].filter((x) => Number.isFinite(x[0]));
      if (pts.length < 2) continue;
      all.push(...pts);
      if (l.transit) {
        L.polyline(pts, { color: '#000', weight: 8, opacity: 0.35, interactive: false }).addTo(layer);
        L.polyline(pts, { color: l.color, weight: 5, opacity: 0.95, interactive: false }).addTo(layer);
      } else {
        L.polyline(pts, { color: l.mode === 'BIKE' ? '#16a34a' : '#64748b', weight: 4, dashArray: l.mode === 'BIKE' ? '8 6' : '2 7', lineCap: 'round', opacity: 0.95, interactive: false }).addTo(layer);
      }
    }
    for (const l of it.legs.filter((x) => x.transit)) {
      for (const s of [l.from, l.to]) if (Number.isFinite(s.lat)) L.circleMarker([s.lat, s.lon], { radius: 5, color: '#fff', weight: 2, fillColor: l.color, fillOpacity: 1, interactive: false }).addTo(layer);
    }
    const a = it.legs[0].from, b = it.legs[it.legs.length - 1].to;
    if (Number.isFinite(a.lat)) L.circleMarker([a.lat, a.lon], { radius: 8, color: '#fff', weight: 3, fillColor: '#16a34a', fillOpacity: 1, interactive: false }).addTo(layer);
    if (Number.isFinite(b.lat)) L.circleMarker([b.lat, b.lon], { radius: 8, color: '#fff', weight: 3, fillColor: '#dc2626', fillOpacity: 1, interactive: false }).addTo(layer);
    if (all.length > 1) map.fitBounds(L.latLngBounds(all), { paddingTopLeft: [30, 90], paddingBottomRight: [30, Math.round(innerHeight * 0.5)], maxZoom: 16 });
  }

  // --------------------------------------------------------------- Suche
  // Getippter, aber nicht ausgewählter Text: ersten Treffer der Ortssuche nehmen
  async function commitEdits() {
    for (const w of ['from', 'to']) {
      const txt = (w === 'from' ? st.editFrom : st.editTo);
      if (txt == null || txt.trim() === label(st[w]).trim()) continue;
      if (txt.trim().length < 2) { st[w] = null; continue; }
      const c = map.getCenter();
      let x = null;
      try { x = (await geocodeTT(txt, { lat: c.lat, lon: c.lng }))[0]; } catch { /* offline */ }
      if (x) st[w] = { name: x.name + (x.house && !x.name.includes(x.house) ? ' ' + x.house : ''), lat: x.lat, lon: x.lon };
      else { st.err = `„${txt.trim()}“ nicht gefunden`; }
      if (w === 'from') st.editFrom = null; else st.editTo = null;
    }
  }
  async function search(cursor, dir) {
    if (!cursor && (st.editFrom != null || st.editTo != null)) { st.err = ''; await commitEdits(); if (st.err) { render(); return; } }
    const from = resolve(st.from), to = resolve(st.to);
    if (!from) { st.err = st.from?.me ? 'Standort unbekannt – Standort einschalten oder einen Start eingeben' : 'Bitte einen Start wählen'; render(); return; }
    if (!to) { st.err = 'Bitte ein Ziel wählen'; render(); return; }
    const seq = ++st.seq;
    st.loading = true; st.err = ''; st.alt = null;
    const ae = document.activeElement; if (ae && (ae.id === 'rtFrom' || ae.id === 'rtTo')) ae.blur();
    if (!cursor) { st.res = null; st.sel = null; drawItin(null); }
    render();
    const time = st.when === 'now' ? null : Date.parse(st.time);
    try {
      const r = await fetchPlan({ from, to, time: Number.isFinite(time) ? time : null, arriveBy: st.when === 'arr', bike: st.bike, cursor, n: 6 });
      if (seq !== st.seq) return;
      if (cursor && st.res) {
        // frühere/spätere an die Liste hängen
        const merged = dir === 'earlier' ? [...r.itins, ...st.res.itins] : [...st.res.itins, ...r.itins];
        const seen = new Set();
        st.res = { itins: merged.filter((it) => { const k = it.start + '|' + it.end + '|' + it.legs.map((l) => l.name).join(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 40),
          earlier: dir === 'earlier' ? r.earlier : st.res.earlier, later: dir === 'later' ? r.later : st.res.later };
      } else st.res = r;
      if (!st.res.itins.length) st.err = st.bike.carry ? 'Keine Verbindung gefunden, bei der das Fahrrad laut Fahrplan mitfahren darf. Ohne „Rad mitnehmen“ erneut suchen?' : 'Keine Verbindung gefunden.';
    } catch (e) { if (seq === st.seq) st.err = 'Verbindungssuche nicht möglich: ' + e.message; }
    if (seq !== st.seq) return;
    st.loading = false;
    render();
  }

  // Andere Anschlüsse ab einem Umstiegshalt (mit Echtzeit) – sortiert nach Ankunft am Ziel
  async function loadAlternatives(i) {
    const it = st.sel; if (!it) return;
    const prev = it.legs[i]; const to = it.legs[it.legs.length - 1].to;
    const seq = ++st.altSeq;
    st.alt = { i, loading: true, list: [] }; render();
    try {
      const from = { lat: prev.to.lat, lon: prev.to.lon, stopId: prev.to.stopId || undefined };
      // „Rad beim Umsteigen“: vom Umstiegshalt auch mit dem Rad (z. B. Leihrad) zu anderen Haltestellen
      const r = await fetchPlan({ from, to: { lat: to.lat, lon: to.lon }, time: prev.end, bike: { pre: st.bike.mid, post: st.bike.post, carry: st.bike.carry }, n: 8 });
      if (seq !== st.altSeq || st.sel !== it) return;
      const curEnd = it.end;
      const curTrip = it.legs.find((l, k) => k > i && l.transit)?.tripId;
      st.alt = { i, loading: false, list: r.itins.filter((x) => x.legs.some((l) => l.transit)).slice(0, 10)
        .map((x) => ({ x, faster: x.end < curEnd - 30000, cur: !!curTrip && x.legs.find((l) => l.transit)?.tripId === curTrip })) };
      st.alt.list.sort((a, b) => a.x.end - b.x.end || a.x.start - b.x.start);
    } catch (e) { if (seq !== st.altSeq || st.sel !== it) return; st.alt = { i, loading: false, list: [], err: e.message }; }
    render();
  }
  function takeAlternative(k) {
    const it = st.sel, a = st.alt?.list[k]; if (!it || !a) return;
    const legs = [...it.legs.slice(0, st.alt.i + 1), ...a.x.legs];
    const n = { start: legs[0].start, end: legs[legs.length - 1].end, legs, transfers: Math.max(0, legs.filter((l) => l.transit).length - 1), custom: true };
    st.sel = n; st.alt = null; drawItin(n); render();
    toast('Anschluss übernommen');
  }

  // --------------------------------------------------------------- gespeicherte Strecken
  const routes = () => S().routes || [];
  function saveRoute() {
    if (!st.from || !st.to) { toast('Erst Start und Ziel wählen'); return; }
    const f = cleanPlace(st.from), t = cleanPlace(st.to); if (!f || !t) return;
    const key = (p) => (p.me ? 'me' : `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`);
    if (routes().some((r) => key(r.from) === key(f) && key(r.to) === key(t))) { toast('Strecke ist schon gespeichert'); return; }
    if (routes().length >= 30) { toast('Höchstens 30 Strecken'); return; }
    settings.set({ routes: [...routes(), { id: Date.now().toString(36), from: f, to: t }] });
    toast('Strecke gespeichert (ohne Zeit)'); render();
  }

  // --------------------------------------------------------------- Anzeige
  function legBadge(l) {
    if (!l.transit) return `<span class="rt-walk">${ic(l.mode === 'BIKE' ? 'bike' : 'footprints', 'ic sm')}${mins(l.end - l.start)}</span>`;
    return `<span class="ln" style="background:${esc(l.color)};color:${esc(l.textColor)}">${esc(l.name || modeInfo(l.mode)[0])}</span>`;
  }
  function itinCard(it, i) {
    const first = it.legs.find((l) => l.transit);
    const d = first ? delayMin(first.start, first.sStart) : 0;
    const cancelled = it.legs.some((l) => l.cancelled);
    return `<button class="rt-it${cancelled ? ' x' : ''}" data-rt-it="${i}">
      <div class="rt-it-t"><b>${fmtT(it.start)} – ${fmtT(it.end)}</b><span>${fmtDur(it.end - it.start)} · ${it.transfers ? it.transfers + (it.transfers === 1 ? ' Umstieg' : ' Umstiege') : 'direkt'}</span></div>
      <div class="rt-legs">${it.legs.filter((l) => l.transit || mins(l.end - l.start) >= 2).map(legBadge).join('<span class="rt-arr">›</span>')}</div>
      ${first ? `<small class="muted">ab ${esc(first.from.name)}${first.from.track ? ` · ${platLbl(first.mode)} ${esc(first.from.track)}` : ''}${d > 0 ? ` · <span class="late">+${d} min</span>` : first.realTime ? ' · <span class="ontime">pünktlich</span>' : ''}${cancelled ? ' · <span class="late">fällt (teilweise) aus</span>' : ''}</small>` : ''}
    </button>`;
  }
  function itinDetail(it) {
    let h = `<button class="btn ghost rt-back" data-rt-back>${ic('arrow-left', 'ic sm')} Alle Verbindungen</button>
      <div class="rt-sum"><b>${fmtT(it.start)} – ${fmtT(it.end)}</b> · ${fmtDur(it.end - it.start)} · ${it.transfers ? it.transfers + (it.transfers === 1 ? ' Umstieg' : ' Umstiege') : 'direkt'}${new Date(it.start).toDateString() !== new Date().toDateString() ? ` · ${D_FMT.format(new Date(it.start))}` : ''}</div><div class="rt-tl">`;
    it.legs.forEach((l, i) => {
      if (!l.transit) {
        h += `<div class="rt-step walk">${ic(l.mode === 'BIKE' ? 'bike' : 'footprints', 'ic sm')} ${mins(l.end - l.start)} min ${l.mode === 'BIKE' ? 'Rad' : 'Fußweg'}${l.dist ? ` (${fmtKm(l.dist)})` : ''}${i === 0 ? '' : ''}</div>`;
        return;
      }
      const lbl = platLbl(l.mode);
      h += `<div class="rt-leg" style="--c:${esc(l.color)}">
        <div class="rt-stop"><span class="t">${fmtT(l.start)}${delayHtml(l.start, l.sStart)}</span><b>${esc(l.from.name)}</b>${l.from.track ? `<span class="plat">${lbl} ${esc(l.from.track)}${l.from.sTrack && l.from.sTrack !== l.from.track ? ` <s>${esc(l.from.sTrack)}</s>` : ''}</span>` : ''}</div>
        <div class="rt-ride">${ic(MODE_GLYPH[l.mode] || 'bus', 'ic sm')} ${legBadge(l)} ${l.headsign ? `→ ${esc(l.headsign)}` : ''}${l.cancelled ? ' <span class="late">fällt aus</span>' : ''}
          ${l.stops.length ? `<details class="stops"><summary>${l.stops.length} ${l.stops.length === 1 ? 'Halt' : 'Halte'} · ${mins(l.end - l.start)} min</summary><table class="kv">${l.stops.map((s) => `<tr><td>${fmtT(s.dep ?? s.arr)}</td><td>${esc(s.name)}</td></tr>`).join('')}</table></details>` : `<small class="muted"> · ${mins(l.end - l.start)} min</small>`}
          ${l.tripId ? `<button class="linkbtn" data-rt-trip="${i}">Fahrzeug auf der Karte</button>` : ''}
          ${l.bikes === false && st.bike.carry ? '<small class="late">Fahrrad laut Fahrplan nicht erlaubt</small>' : ''}</div>
        <div class="rt-stop"><span class="t">${fmtT(l.end)}${delayHtml(l.end, l.sEnd)}</span><b>${esc(l.to.name)}</b>${l.to.track ? `<span class="plat">${lbl} ${esc(l.to.track)}${l.to.sTrack && l.to.sTrack !== l.to.track ? ` <s>${esc(l.to.sTrack)}</s>` : ''}</span>` : ''}</div>
      </div>`;
      // Umstieg zum nächsten Verkehrsmittel
      const nextI = it.legs.findIndex((x, k) => k > i && x.transit);
      if (nextI > 0) {
        const nx = it.legs[nextI], gap = mins(nx.start - l.end);
        const tight = gap < 3;
        h += `<div class="rt-transfer${tight ? ' tight' : ''}">${ic('arrow-up-down', 'ic sm')} Umstieg: ${gap} min${tight ? ' – knapp' : ''}
          <button class="chipbtn" data-rt-alt="${i}">${ic('clock', 'ic sm')} Andere Anschlüsse ab hier</button></div>`;
        if (st.alt && st.alt.i === i) {
          h += '<div class="rt-alts">';
          if (st.alt.loading) h += '<div class="muted"><span class="spinner"></span>Suche Anschlüsse mit Echtzeit …</div>';
          else if (st.alt.err) h += `<div class="muted">Nicht verfügbar: ${esc(st.alt.err)}</div>`;
          else if (!st.alt.list.length) h += '<div class="muted">Keine anderen Anschlüsse gefunden.</div>';
          else {
            h += `<small class="muted">Ab ${esc(l.to.name)} (Ankunft ${fmtT(l.end)}), sortiert nach Ankunft am Ziel. Verspätungen sind berücksichtigt.</small>`;
            h += st.alt.list.map(({ x, faster, cur }, k) => {
              const f = x.legs.find((q) => q.transit);
              const pre = x.legs[0] !== f && x.legs[0].mode === 'BIKE' ? `<span class="rt-walk">${ic('bike', 'ic sm')}${mins(x.legs[0].end - x.legs[0].start)} min zu ${esc(f.from.name)}</span>` : '';
              return `<button class="rt-alt${faster ? ' fast' : ''}${cur ? ' cur' : ''}" data-rt-take="${k}">${pre}<span class="t">${fmtT(f.start)}${delayHtml(f.start, f.sStart)}</span>${legBadge(f)}${f.headsign ? `<small>→ ${esc(f.headsign)}</small>` : ''}<span class="d">an ${fmtT(x.end)}${cur ? ' · deine Verbindung' : faster ? ` · ${mins(it.end - x.end)} min früher` : x.end > it.end + 30000 ? ` · ${mins(x.end - it.end)} min später` : ' · gleich schnell'}</span>${f.from.track ? `<small>${platLbl(f.mode)} ${esc(f.from.track)}</small>` : ''}</button>`;
            }).join('');
          }
          h += '</div>';
        }
      }
    });
    h += '</div>';
    // Fahrkarte für die Fahrt
    const tr = it.legs.filter((l) => l.transit);
    if (tr.length) {
      const main = tr.reduce((a, b) => ((b.end - b.start) > (a.end - a.start) ? b : a));
      const anyLong = tr.find((l) => /HIGHSPEED|LONG_DISTANCE|NIGHT/.test(l.mode));
      const opts = ticketOptions({ mode: (anyLong || main).mode, agency: main.agency, id: main.tripId, lat: tr[0].from.lat, lon: tr[0].from.lon,
        from: { name: tr[0].from.name, lat: tr[0].from.lat, lon: tr[0].from.lon }, to: { name: tr[tr.length - 1].to.name, lat: tr[tr.length - 1].to.lat, lon: tr[tr.length - 1].to.lon }, when: tr[0].start });
      if (opts.length) h += `<div class="section">${ic('ticket', 'ic sm')} Fahrkarte</div><div class="tickets">${opts.map((o) => o.url ? `<button class="btn ticket" data-ext="${esc(o.url)}"><b>${esc(o.label)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</button>` : `<div class="ticket note"><b>${esc(o.label)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</div>`).join('')}</div>`;
    }
    return h + '<div class="src">Quelle: Transitous (Fahrpläne + Echtzeit). Fußwege und Radstrecken: OpenStreetMap.</div>';
  }

  function render() {
    const el = body(); if (!el) return;
    const keep = document.activeElement && el.contains(document.activeElement) ? document.activeElement.id : '';
    const caret = keep && document.activeElement.selectionStart;
    const nowIn = st.time || localInput(Date.now() + 10 * 60000);
    let h = st.sel ? `<div class="rt-compact"><span class="rt-dot a"></span><b>${esc(label(st.from))}</b><span class="rt-arr">→</span><span class="rt-dot b"></span><b>${esc(label(st.to))}</b></div>` : `<div class="rt-form">
      <div class="rt-row"><span class="rt-dot a"></span><input id="rtFrom" type="search" placeholder="Start" value="${esc(st.editFrom ?? label(st.from))}" autocomplete="off" enterkeyhint="search" maxlength="120">
        <button class="iconbtn sm" data-rt-me aria-label="Mein Standort als Start">${ic('navigation')}</button></div>
      <div class="rt-row"><span class="rt-dot b"></span><input id="rtTo" type="search" placeholder="Ziel" value="${esc(st.editTo ?? label(st.to))}" autocomplete="off" enterkeyhint="search" maxlength="120">
        <button class="iconbtn sm" data-rt-swap aria-label="Start und Ziel tauschen">${ic('arrow-up-down')}</button></div>
      <div id="rtSugg" class="rt-sugg"></div>
      <div class="seg" data-rt-when>${[['now', 'Jetzt'], ['dep', 'Abfahrt'], ['arr', 'Ankunft']].map(([v, t]) => `<button data-v="${v}" class="${st.when === v ? 'on' : ''}">${t}</button>`).join('')}</div>
      ${st.when !== 'now' ? `<input id="rtTime" type="datetime-local" value="${esc(nowIn)}">` : ''}
      <div class="rt-bike">${ic('bike', 'ic sm')}
        <button class="chipbtn${st.bike.pre ? ' on' : ''}" data-rt-bike="pre">Rad zum Start-Halt</button>
        <button class="chipbtn${st.bike.post ? ' on' : ''}" data-rt-bike="post">Rad ab Ziel-Halt</button>
        <button class="chipbtn${st.bike.mid ? ' on' : ''}" data-rt-bike="mid">Rad beim Umsteigen</button>
        <button class="chipbtn${st.bike.carry ? ' on' : ''}" data-rt-bike="carry">Rad mitnehmen</button></div>
      ${st.bike.mid ? '<small class="muted">Beim Umsteigen unter „Andere Anschlüsse ab hier“ auch Verbindungen, bei denen du mit dem Rad (z. B. Leihrad) bis zu 30 min zu einer anderen Haltestelle fährst.</small>' : ''}
      ${st.bike.carry ? '<small class="muted">Nur Verbindungen, in denen das Rad laut Fahrplan mitfahren darf – diese Angabe fehlt in vielen Fahrplänen, dann wird nichts gefunden.</small>' : ''}
      <div class="btn-row"><button class="btn primary" data-rt-go>${ic('route', 'ic sm')} Verbindungen suchen</button><button class="btn" data-rt-save>${ic('star', 'ic sm')} Strecke merken</button></div>
    </div>`;
    if (routes().length && !st.sel) {
      h += `<div class="group-title">Gemerkte Strecken</div><div class="list">${routes().map((r, i) => `<div class="row"><div class="ico">${ic('route')}</div>
        <button class="txt linkrow" data-rt-saved="${i}"><b>${esc(label(r.from))} → ${esc(label(r.to))}</b></button>
        <button class="iconbtn sm" data-rt-del="${i}" aria-label="Strecke löschen">${ic('trash-2')}</button></div>`).join('')}</div>`;
    }
    h += '<div id="rtRes">';
    if (st.err) h += `<div class="muted rt-err">${esc(st.err)}</div>`;
    if (st.sel) h += itinDetail(st.sel);
    else if (st.res?.itins.length) {
      h += `${st.res.earlier ? `<button class="btn ghost rt-more" data-rt-page="earlier">Früher</button>` : ''}`;
      h += st.res.itins.map(itinCard).join('');
      h += `${st.res.later ? `<button class="btn ghost rt-more" data-rt-page="later">Später</button>` : ''}`;
    }
    if (st.loading) h += '<div class="muted"><span class="spinner"></span>Suche Verbindungen …</div>';
    h += '</div>';
    el.innerHTML = h;
    if (keep) { const k = document.getElementById(keep); if (k) { restoring = true; k.focus(); restoring = false; try { k.setSelectionRange(caret, caret); } catch { /* datetime */ } } }
  }

  // --------------------------------------------------------------- Eingaben
  let suggT = 0, suggSeq = 0, restoring = false, pickedAt = 0, pickStart = 0;
  async function suggest(which, q) {
    const box = document.getElementById('rtSugg'); if (!box) return;
    const seq = ++suggSeq;
    const extra = which === 'from' ? `<button class="rt-sg" data-sg-me>${ic('navigation', 'ic sm')}<b>Mein Standort</b></button>` : '';
    const pick = `<button class="rt-sg" data-sg-map>${ic('map-pin', 'ic sm')}<b>Punkt auf der Karte wählen</b></button>`;
    if (q.trim().length < 2) { box.innerHTML = extra + pick; box.dataset.which = which; return; }
    const c = map.getCenter();
    let list = [];
    try { list = await geocodeTT(q, { lat: c.lat, lon: c.lng }); } catch { /* offline */ }
    if (seq !== suggSeq) return;
    box.dataset.which = which;
    st.sugg = list.slice(0, 8);
    box.innerHTML = extra + st.sugg.map((x, i) => `<button class="rt-sg" data-sg="${i}">${ic(x.type === 'STOP' ? 'bus' : x.type === 'ADDRESS' ? 'house' : 'map-pin', 'ic sm')}<b>${esc(x.name)}${x.house && !x.name.includes(x.house) ? ' ' + esc(x.house) : ''}</b><small>${esc(x.area)}</small></button>`).join('') + pick;
  }
  function setPlace(which, p) {
    if (which === 'from') { st.from = p; st.editFrom = null; } else { st.to = p; st.editTo = null; }
    st.res = null; st.sel = null; st.err = ''; drawItin(null);
    render();
    if (st.from && st.to) search();
  }

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'rtFrom' || t.id === 'rtTo') {
      const which = t.id === 'rtFrom' ? 'from' : 'to';
      if (which === 'from') st.editFrom = t.value; else st.editTo = t.value;
      clearTimeout(suggT); suggT = setTimeout(() => suggest(which, t.value), 300);
    } else if (t.id === 'rtTime') st.time = t.value;
  });
  document.addEventListener('focusin', (e) => {
    if (!restoring && (e.target.id === 'rtFrom' || e.target.id === 'rtTo')) { e.target.select?.(); suggest(e.target.id === 'rtFrom' ? 'from' : 'to', ''); }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.target.id === 'rtFrom' || e.target.id === 'rtTo') && e.key === 'Enter') {
      e.preventDefault();
      const which = e.target.id === 'rtFrom' ? 'from' : 'to';
      clearTimeout(suggT);
      if (st.sugg?.length && document.getElementById('rtSugg')?.dataset.which === which && document.getElementById('rtSugg').querySelector('[data-sg]')) { const x = st.sugg[0]; setPlace(which, { name: x.name + (x.house && !x.name.includes(x.house) ? ' ' + x.house : ''), lat: x.lat, lon: x.lon }); }
      else search();
    }
  });
  document.addEventListener('click', (e) => {
    const el = body(); if (!el || !el.contains(e.target)) return;
    const q = (s) => e.target.closest(s);
    let b;
    if (e.target.id === 'rtFrom' || e.target.id === 'rtTo') {
      const which = e.target.id === 'rtFrom' ? 'from' : 'to', box = document.getElementById('rtSugg');
      if (box && (!box.innerHTML || box.dataset.which !== which)) suggest(which, '');
    } else if ((b = q('[data-sg]'))) { const x = st.sugg?.[+b.dataset.sg]; const w = b.parentElement.dataset.which; if (x) setPlace(w, { name: x.name + (x.house && !x.name.includes(x.house) ? ' ' + x.house : ''), lat: x.lat, lon: x.lon }); }
    else if (q('[data-sg-me]')) setPlace('from', { me: true, name: 'Mein Standort' });
    else if ((b = q('[data-sg-map]'))) {
      const w = b.parentElement.dataset.which;
      st.pick = w; pickStart = Date.now(); ctx.closePanelId('routeSheet');
      toast(w === 'from' ? 'Tippe auf die Karte: Start' : 'Tippe auf die Karte: Ziel');
    } else if (q('[data-rt-me]')) setPlace('from', { me: true, name: 'Mein Standort' });
    else if (q('[data-rt-swap]')) { [st.from, st.to] = [st.to, st.from]; st.editFrom = st.editTo = null; st.res = null; st.sel = null; drawItin(null); render(); if (st.from && st.to) search(); }
    else if ((b = q('[data-rt-when] button'))) { st.when = b.dataset.v; if (st.when !== 'now' && !st.time) st.time = localInput(Date.now() + 10 * 60000); render(); }
    else if ((b = q('[data-rt-bike]'))) { const k = b.dataset.rtBike; st.bike[k] = !st.bike[k]; render(); if (k !== 'mid' && (st.res || st.sel)) search(); }
    else if (q('[data-rt-go]')) search();
    else if (q('[data-rt-save]')) saveRoute();
    else if ((b = q('[data-rt-saved]'))) { const r = routes()[+b.dataset.rtSaved]; if (r) { st.from = { ...r.from }; st.to = { ...r.to }; st.editFrom = st.editTo = null; search(); } }
    else if ((b = q('[data-rt-del]'))) { const i = +b.dataset.rtDel; settings.set({ routes: routes().filter((_, k) => k !== i) }); render(); }
    else if ((b = q('[data-rt-it]'))) { st.sel = st.res.itins[+b.dataset.rtIt]; st.alt = null; drawItin(st.sel); render(); el.scrollTop = 0; }
    else if (q('[data-rt-back]')) { st.altSeq++; st.sel = null; st.alt = null; drawItin(null); render(); }
    else if ((b = q('[data-rt-page]'))) search(st.res?.[b.dataset.rtPage], b.dataset.rtPage);
    else if ((b = q('[data-rt-alt]'))) { const i = +b.dataset.rtAlt; if (st.alt?.i === i) { st.alt = null; render(); } else loadAlternatives(i); }
    else if ((b = q('[data-rt-take]'))) takeAlternative(+b.dataset.rtTake);
    else if ((b = q('[data-rt-trip]'))) { const l = st.sel?.legs[+b.dataset.rtTrip]; if (l?.tripId) ctx.goToTrip(l.tripId, l.name, modeInfo(l.mode)[0]); }
  });
  // Punkt auf der Karte wählen
  map.on('click', (e) => {
    if (!st.pick) return;
    const w = st.pick; st.pick = null;
    if (Date.now() - pickStart > 90000) return;   // Auswahl vergessen/abgebrochen → normaler Klick
    pickedAt = Date.now();
    const p = { name: `Punkt ${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`, lat: e.latlng.lat, lon: e.latlng.lng };
    ctx.openPanel('routeSheet');
    setPlace(w, p);
  });

  return {
    /** Panel öffnen, optional mit Start/Ziel */
    open(opts = {}) {
      if (opts.to) { st.to = cleanPlace(opts.to); st.editTo = null; }
      if (opts.from) { st.from = cleanPlace(opts.from); st.editFrom = null; }
      if (opts.to || opts.from) { st.res = null; st.sel = null; st.err = ''; drawItin(null); }
      ctx.openPanel('routeSheet');
      if ((opts.to || opts.from) && st.from && st.to) search();
    },
    render,
    clear() { st.seq++; st.altSeq++; st.res = null; st.sel = null; st.alt = null; st.loading = false; drawItin(null); },
    hasRoute: () => !!st.sel,
    pickActive: () => !!st.pick,
    /** Tippen auf die Karte wurde gerade für „Punkt wählen“ verwendet */
    justPicked: () => Date.now() - pickedAt < 400,
  };
}
