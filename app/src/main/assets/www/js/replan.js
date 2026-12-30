// Unterwegs mit Bus & Bahn: merkt, wenn man die Abfahrt verpasst hat, falsch ausgestiegen ist oder im falschen Zug sitzt,
// und rechnet ab dort neu; sucht außerdem alle paar Minuten nach schnelleren Verbindungen und bei Ausfall oder geplatztem
// Anschluss nach Ersatz. Anfragen an Transitous sparsam: normal eine alle 5–10 min, nur bei sichtbarer App.
import { fetchTrip, fetchVehicles, tripStops, vehiclePos } from './sources.js';
import { planVia, stayMin, stopsLeft, transfersOf } from './viaplan.js';
import { cost } from './ptrank.js';
import { oops } from './errlog.js';

const RAIL = /RAIL|SUBURBAN|SUBWAY|METRO|LONG_DISTANCE/, MIN = 60000, RAD = Math.PI / 180;
const distM = (a, b) => { const x = (b.lon - a.lon) * RAD * Math.cos((a.lat + b.lat) * RAD / 2), y = (b.lat - a.lat) * RAD; return 6371000 * Math.hypot(x, y); };
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-zäöüß0-9]/g, '');
const turn = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

/** Nächste Stelle einer Linie: { d (m), i, f, seg (Länge des Stücks), dir } */
export function onLine(pts, me) {
  const k = Math.cos(me.lat * RAD); let best = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = (b[1] - a[1]) * k, dy = b[0] - a[0], len = dx * dx + dy * dy;
    const f = len ? Math.min(1, Math.max(0, ((me.lon - a[1]) * k * dx + (me.lat - a[0]) * dy) / len)) : 0;
    const d = Math.hypot((me.lon - a[1]) * k - f * dx, me.lat - a[0] - f * dy) * 111320;
    if (!best || d < best.d) best = { d, i, f, seg: Math.sqrt(len) * 111320, dir: (Math.atan2(dx, dy) / RAD + 360) % 360 };
  }
  return best;
}
/** Nächster Halt der laufenden Fahrt, den man noch erreicht (stops mit Zeiten, siehe tripStops) */
export function nextStop(stops, now) { return stops.find((s) => (s.arr ?? s.dep) > now + 45000 && (s.arr ?? s.dep) != null) || null; }
const cutTo = (pts, p) => { const q = pts.length > 1 ? onLine(pts, p) : null; return q ? [...pts.slice(0, q.i + 1), [p.lat, p.lon]] : pts; };
const place = (s) => ({ name: s.name, lat: s.lat, lon: s.lon, stopId: s.stopId || '', track: s.track || '', sTrack: s.sTrack || '', arr: s.arr ?? null, sArr: s.sArr ?? null, dep: s.dep ?? null, sDep: s.sDep ?? null, cancelled: false });
const done = (legs) => ({ start: legs[0].start, end: legs[legs.length - 1].end, legs, transfers: transfersOf(legs), custom: true });
const tripKey = (legs) => legs.filter((l) => l.transit).map((l) => l.tripId || `${l.name}@${l.sStart ?? l.start}`).join('|');

/** Man sitzt in Fahrt cur; x = Verbindung ab deren Halt nx → ganze Verbindung (sitzen bleiben oder dort umsteigen) */
export function joinOnboard(past, cur, nx, x) {
  const k = x.legs.findIndex((l) => l.transit), f = x.legs[k];
  const stay = f && f.tripId && f.tripId === cur.tripId && x.legs.slice(0, k).every((l) => !l.stop?.stay && l.end - l.start < 2 * MIN);
  cur = { ...cur, stop: undefined };   // ein Zwischenstopp nach dieser Fahrt steht in der neuen Verbindung
  const before = (cur.stops || []).filter((s) => (s.arr ?? s.dep ?? 0) < (nx.arr ?? nx.dep) - 1000), atEnd = nx.name === cur.to.name && Math.abs((nx.arr ?? nx.dep) - cur.end) < 3 * MIN;
  // Haltepunkte, an denen man nur vorbeifährt: was schon hinter einem liegt, bleibt aus der alten Fahrt stehen
  const thru = [...(cur.thru || []).filter((y) => y.at < (nx.arr ?? nx.dep) - 1000), ...(stay ? [...x.legs.slice(0, k).flatMap((l) => [...(l.thru || []), ...(l.stop ? [{ ...l.stop, at: l.end }] : [])]), ...(f.thru || [])] : [])]; cur.thru = thru.length ? thru : undefined;
  if (stay) return done([...past, { ...cur, stop: f.stop, to: f.to, end: f.end, sEnd: f.sEnd, stops: [...before, place(nx), ...f.stops], pts: [...cutTo(cur.pts, nx), ...f.pts] }, ...x.legs.slice(k + 1)]);
  const here = atEnd ? cur : { ...cur, to: place(nx), end: nx.arr ?? nx.dep, sEnd: nx.sArr ?? nx.sDep ?? null, stops: before, pts: cutTo(cur.pts, nx) };
  return done([...past, here, ...x.legs]);
}

/**
 * ctx: { active() → laufende Reise, vehOf(leg), bike() → Rad-Angaben für fetchPlan, apply(nav, it, text, englische Ansage), redraw(), badge(leg), fmtT, esc, plat(leg, place) }
 * tick(n, s): s = { i, l, next, me, v (m/s), now, arrived, riding }
 */
export function createReplan(ctx) {
  const fresh = (flex) => ({ flex, busy: false, at: Date.now(), brokenAt: 0, retryAt: 0, fails: 0, offer: null, skip: new Map(), bad: null, near: null, joined: false, fix: '', votes: new Map(), note: '' });

  // Nicht mehr auf der geplanten Verbindung? '' | 'missed' (Abfahrt verpasst) | 'off' (woanders unterwegs)
  function strayed(g, s) {
    const { l, me, v, now, i } = s, acc = Math.min(100, me.acc || 0), slow = v == null || v < 2.5;
    if (!l.transit || now < l.start) {
      const target = l.transit ? l.from : l.to; if (!Number.isFinite(target.lat)) return '';
      const d = distM(me, target), far = l.mode === 'BIKE' ? 1500 : 500;
      if (!g.joined && ((l.pts.length > 1 && onLine(l.pts, me).d < 300) || (Number.isFinite(l.from.lat) && distM(me, l.from) < 300))) g.joined = true;
      if (!g.near || g.near.l !== l) g.near = { l, d }; else g.near.d = Math.min(g.near.d, d);
      return (g.joined || i > 0) && d > g.near.d + far + acc ? 'off' : '';
    }
    const line = l.pts.length > 1 ? onLine(l.pts, me) : null; if (!line) return '';
    const rail = RAIL.test(l.mode), tol = Math.max(rail ? 700 : 350, line.seg * 0.35) + acc, V = ctx.vehOf(l), rt = !!(V.realTime || l.realTime);
    const p = rt ? vehiclePos(V.segs, now) : null, L = p?.seg.cum?.[p.seg.cum.length - 1] || 0;
    const lag = p ? distM(me, p) > Math.max(2500, 300 * L / Math.max(1, (p.seg.arr - p.seg.dep) / 1000)) + acc : false;
    const near = (q) => Number.isFinite(q?.lat) && distM(me, q) < (rail ? 350 : 150) + acc;
    if (slow && near(l.from) && now > l.start + (rt ? 90000 : 4 * MIN) && !(p && distM(me, p) < 400)) return 'missed';
    if (line.d <= tol) g.joined = true;
    if (!g.joined) return '';
    if (line.d > tol) return 'off';
    // Auf der Linie, aber weit weg vom Zug: schnell = anderer Zug, Schritttempo = zu Fuß; steht man an einem Halt, hat man
    // ihn verlassen. Steht man auf freier Strecke, hält der Zug wohl nur
    if (lag && now > l.start + 2 * MIN) return v > 6 || (slow && v > 0.7) ? 'off' : slow && V.stops.some(near) ? 'missed' : '';
    return '';
  }

  // In welchem Fahrzeug sitzt man? Fahrzeuge, deren Linie hier entlangführt, nach Zeitabweichung; zweimal dasselbe = sicher
  async function whichTrain(g, s) {
    const { me, now } = s, dLat = 0.02, dLon = 0.02 / Math.cos(me.lat * RAD);
    const list = await fetchVehicles({ s: me.lat - dLat, n: me.lat + dLat, w: me.lon - dLon, e: me.lon + dLon }, 14);
    let best = null;
    for (const segs of list) for (const q of segs) {
      if (q.pts.length < 2 || now < q.dep - 4 * MIN || now > q.arr + 4 * MIN) continue;
      const o = onLine(q.pts, me); if (o.d > 150 + (me.acc || 0) || (s.dir != null && turn(o.dir, s.dir) > 60)) continue;
      const all = q.pts.reduce((a, p, k) => (k ? a + Math.hypot(p[0] - q.pts[k - 1][0], (p[1] - q.pts[k - 1][1]) * Math.cos(p[0] * RAD)) : 0), 0) || 1;
      const upto = q.pts.slice(0, o.i + 1).reduce((a, p, k) => (k ? a + Math.hypot(p[0] - q.pts[k - 1][0], (p[1] - q.pts[k - 1][1]) * Math.cos(p[0] * RAD)) : 0), 0) + o.seg / 111320 * o.f;
      const off = Math.abs(now - (q.dep + (q.arr - q.dep) * Math.min(1, upto / all)));
      if (off < 4 * MIN && (!best || off < best.off)) best = { off, q };
    }
    if (!best) return null;
    const n = (g.votes.get(best.q.id) || 0) + 1; g.votes.set(best.q.id, n);
    if (n < 2) return null;
    const t = await fetchTrip(best.q.id, true); if (!t?.stops?.length) return null;
    const stops = tripStops(t.stops), nx = stops.find((x) => norm(x.name) === norm(best.q.to) && Math.abs((x.arr ?? x.dep) - best.q.arr) < 5 * MIN) || nextStop(stops, now); if (!nx) return null;
    const a = stops[Math.max(0, stops.indexOf(nx) - 1)];
    return { nx, leg: { mode: best.q.mode || t.mode, transit: true, name: best.q.name || t.name, tripShort: '', color: s.l.transit && s.l.name === best.q.name ? s.l.color : '#64748b', textColor: '#ffffff', headsign: t.headsign || t.tripTo, agency: t.agency, tripId: best.q.id,
      from: place(a), to: place(nx), start: Math.min(now - 1000, a.dep ?? a.arr), end: nx.arr ?? nx.dep, sStart: a.sDep ?? null, sEnd: nx.sArr ?? null, realTime: t.realTime, cancelled: false, dist: null, dur: null, stops: [], bikes: null, pts: best.q.pts } };
  }

  async function run(n, kind, s) {
    const g = n.rp, now = s.now; if (g.busy || now < g.retryAt) return;
    g.busy = true; g.at = now; if (kind === 'broken' || kind === 'cancelled') g.brokenAt = now;
    ctx.redraw();
    let ok = false;
    try {
      const it = n.it, { l, i, me } = s, dest = it.legs[it.legs.length - 1].to, gone = kind === 'missed' || kind === 'off';
      let from, time = now, make = (x) => done(x.legs), head = '', headEn = '';
      if (!gone && s.riding) {
        const nx = nextStop(ctx.vehOf(l).stops, now) || { ...l.to, arr: l.end };
        from = nx; time = nx.arr ?? nx.dep; make = (x) => joinOnboard(it.legs.slice(0, i), l, nx, x);
      } else if (gone && s.v > 6) {
        const t = await whichTrain(g, s); if (ctx.active() !== n) return;
        if (!t) { g.note = 'Falsche Strecke? Ich suche dein Fahrzeug …'; g.retryAt = now + 20000; ok = true; return; }
        from = t.nx; time = t.nx.arr ?? t.nx.dep; head = `Du sitzt wohl in ${t.leg.name || 'einem anderen Fahrzeug'}`; headEn = `You seem to be on ${t.leg.name || 'a different vehicle'}`; make = (x) => joinOnboard([], t.leg, t.nx, x);
      } else {
        const st = l.transit ? l.from : null;
        from = st && (!me || distM(me, st) < 250) ? st : me || (l.transit ? l.from : l.to);
        if (!me && !l.transit) time = Math.max(now, l.end);
        if (s.halt) { time = Math.max(now, s.halt.end + stayMin(s.halt.stop) * MIN); make = (x) => done([...it.legs.slice(0, i), ...x.legs]); }   // die Zeit am Zwischenstopp bleibt
      }
      const r = await planVia({ via: stopsLeft(it.legs, i), from: { lat: from.lat, lon: from.lon, stopId: from.stopId || undefined }, to: { lat: dest.lat, lon: dest.lon, stopId: dest.stopId || undefined }, time, bike: ctx.bike(), n: 5 });
      if (ctx.active() !== n || n.it !== it) return;
      ok = true; if (g.arrived) return;   // während der Anfrage angekommen
      const left = tripKey(it.legs.slice(i)), list = r.itins.filter((x) => !x.legs.some((q) => q.cancelled || (kind === 'missed' && q.tripId && q.tripId === l.tripId))).map(make)
        .filter((x) => x.end > now && !x.legs.some((q) => q.cancelled) && x.legs.every((q, k) => !k || !q.transit || q.start >= x.legs[k - 1].end - 60000)).map((x) => [cost(x), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
      const best = list[0]; if (!best) { if (gone) g.retryAt = now + 2 * MIN; return; }
      best.legs.forEach((q) => { if (q.to.name === 'END' || !q.to.name) q.to.name = q === best.legs[best.legs.length - 1] ? dest.name : q.to.name; if (q.from.name === 'START') q.from.name = 'Mein Standort'; });
      const cur = (s.riding || s.halt) && !gone ? i : 0, key = tripKey(best.legs.slice(cur)), same = key === left;
      if (gone || kind === 'cancelled') {
        if (same) { g.retryAt = now + 3 * MIN; return; }
        const t = best.legs.slice(head ? 1 : cur + (s.riding && !gone ? 1 : 0)).find((q) => q.transit);
        Object.assign(g, { bad: null, near: null, note: '', offer: null, joined: true }); g.votes.clear();
        ctx.apply(n, best, `${head || (kind === 'missed' ? 'Abfahrt verpasst' : kind === 'cancelled' ? 'Fahrt fällt aus' : 'Nicht mehr auf der Strecke')} – neue Verbindung${t ? `: ${t.name} ab ${ctx.fmtT(t.start)}` : ''}, an ${ctx.fmtT(best.end)}`,
          `${headEn || (kind === 'missed' ? 'Departure missed' : kind === 'cancelled' ? 'Your trip is cancelled' : 'You are off the planned route')}. New connection${t ? `: ${t.name} at ${ctx.fmtT(t.start)}` : ''}.`);
        return;
      }
      const gain = Math.round((it.end - best.end) / MIN);
      if (same || (kind === 'faster' && (gain < 3 || (best.transfers > it.transfers + 1 && gain < 10) || cost(it) - cost(best) < 2))) { if (!same || kind === 'faster') g.offer = null; return; }
      if (g.skip.has(key) && gain < g.skip.get(key) + 5) return;
      const alight = s.riding ? best.legs[cur] : null, t = best.legs.slice(s.riding ? cur + 1 : 0).find((q) => q.transit);
      g.offer = { it: best, key, gain, kind, alight: alight?.to || null, stay: !!alight && alight.to.name === l.to.name, t, until: alight ? alight.end - 20000 : t ? t.start - 30000 : now + 5 * MIN };
      if (g.offer.until <= now) { g.offer = null; return; }
      navigator.vibrate?.([120, 80, 120]);
    } catch ($e) { oops($e); /* später noch einmal */ } finally {
      g.busy = false; if (ok) g.fails = 0; else { g.fails++; g.retryAt = now + Math.min(5 * MIN, 30000 * 2 ** g.fails); }
      if (ctx.active() === n) ctx.redraw();
    }
  }

  function tick(n, s) {
    const g = n.rp, { me, now, l, next } = s;
    g.arrived = !!s.arrived; if (g.offer && (g.arrived || now > g.offer.until)) g.offer = null;
    if (s.arrived || document.hidden || g.busy) return;
    if (s.halt) { g.bad = null; g.near = null; g.note = ''; }   // am Zwischenstopp ist man unterwegs, wo man will
    const fix = me ? me.t ?? `${me.lat},${me.lon}` : '', isNew = fix && fix !== g.fix; g.fix = fix || g.fix;
    // Abgekommen? Erst nach mehreren Messungen über mindestens 25/40 s (GPS-Ausreißer, Tunnel)
    if (isNew && !(me.acc > 150) && !s.halt) {
      const k = strayed(g, s);
      if (!k) { g.bad = null; g.note = ''; g.votes.clear(); }
      else if (g.bad?.k !== k) g.bad = { k, t: now, c: 1 }; else g.bad.c++;
    }
    if (g.bad) {
      if (g.bad.c >= 3 && now - g.bad.t >= (g.bad.k === 'missed' ? 25000 : 40000)) run(n, g.bad.k, s);
      return;
    }
    const upcoming = l.transit && !s.riding ? l : next, off = (upcoming?.cancelled || (s.riding && l.cancelled)) && now - g.brokenAt > 3 * MIN;
    if (off) { run(n, 'cancelled', s); return; }
    if (s.riding && next && !next.cancelled) {
      const legs = n.it.legs, walk = legs.slice(s.i + 1, legs.indexOf(next)).reduce((a, x) => a + (x.end - x.start), 0);
      if (next.start < l.end + walk - 30000) { if (now - g.brokenAt > 3 * MIN) run(n, 'broken', s); return; }
    }
    // Regelmäßig nach Schnellerem sehen – während der Fahrt, beim Umsteigen und (wenn „Jetzt“ gewählt war) auch davor
    if (!s.riding && !(s.i > 0 && n.it.legs.slice(0, s.i).some((x) => x.transit)) && !(g.flex && now > n.it.start - 10 * MIN)) return;
    if (n.it.end - now < 6 * MIN || s.halt) return;
    if (s.riding && me && Number.isFinite(l.from.lat) && distM(me, l.from) < 350 && now - l.start < 4 * MIN) return;   // erst sehen, ob man wirklich mitfährt
    const wait = (s.riding && l.end - now > 60 * MIN ? 10 * MIN : 5 * MIN) * (1 + stopsLeft(n.it.legs, s.i).length);   // je Zwischenstopp eine Anfrage mehr: seltener
    if (now - g.at > wait || (s.riding && g.at < l.start && now - l.start > 45000 && now - g.at > 2 * MIN)) run(n, 'faster', s);
  }

  function html(n) {
    const g = n.rp, o = g.offer;
    if (g.busy && g.bad) return '<div class="nav-sub"><span class="spinner"></span>Neue Verbindung wird gesucht …</div>';
    if (!o) return g.note ? `<div class="nav-sub"><span class="late">${ctx.esc(g.note)}</span></div>` : '';
    const how = o.t ? `${o.alight ? (o.stay ? '' : `in <b>${ctx.esc(o.alight.name)}</b> aussteigen (${ctx.fmtT(o.alight.arr ?? o.it.legs.find((q) => q.to === o.alight)?.end)}) → `) : ''}${ctx.badge(o.t)} ab ${ctx.fmtT(o.t.start)}${ctx.plat(o.t, o.t.from)}` : o.alight ? `bis <b>${ctx.esc(o.alight.name)}</b> fahren` : 'direkt zum Ziel';
    return `<div class="nav-offer"><b>${o.kind === 'broken' ? 'Anschluss klappt nicht – besser' : `${o.gain} min schneller`}: an ${ctx.fmtT(o.it.end)}</b><span>${how}</span>
      <div><button class="btn primary" data-nav-take>Übernehmen</button><button class="btn" data-nav-skip>Nein</button></div></div>`;
  }
  function take(n) { const o = n.rp.offer; if (!o) return; Object.assign(n.rp, { offer: null, bad: null, near: null, note: '' }); ctx.apply(n, o.it, `Neue Verbindung übernommen – an ${ctx.fmtT(o.it.end)}`, 'New connection selected.'); }
  function skip(n) { const o = n.rp.offer; if (!o) return; n.rp.skip.set(o.key, o.gain); n.rp.offer = null; ctx.redraw(); }
  return { fresh, tick, html, take, skip };
}
