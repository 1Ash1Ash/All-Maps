// Eigener Verlauf: aus den aufgezeichneten Punkten (Track.kt) Aufenthalte und Wege machen. Reines Rechnen, ohne Karte und ohne Netz.
const RAD = Math.PI / 180, R_STAY = 70;      // so weit darf man sich „am selben Ort“ bewegen (Meter)
export const dist = (aLat, aLon, bLat, bLon) => { const x = (bLon - aLon) * RAD * Math.cos((aLat + bLat) / 2 * RAD), y = (bLat - aLat) * RAD; return Math.sqrt(x * x + y * y) * 6371000; };

/** Inhalt der Tagesdateien lesen: { p: [{ t, lat, lon, acc, spd }], ev: [{ t, k: 's' | 'e' }], notes: [{ t, lat, lon, text }] }; Zeiten in Sekunden */
export function parseTrack(text) {
  const p = [], ev = [], notes = [];
  for (const x of String(text || '').split(';')) {
    const k = x[0], f = x.slice(1).split(','), t = +f[0]; if (!(t > 1e9)) continue;
    if (k === 's' || k === 'e') { ev.push({ t, k }); continue; }
    const lat = f[1] / 1e6, lon = f[2] / 1e6; if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) continue;
    if (k === 'p') p.push({ t, lat, lon, acc: +f[3] || 0, spd: f[4] ? f[4] / 10 : null }); else if (k === 'n') notes.push({ t, lat, lon, text: f.slice(3).join(',') });
  }
  p.sort((a, b) => a.t - b.t); ev.sort((a, b) => a.t - b.t);
  return { p: p.filter((q, i) => !i || q.t !== p[i - 1].t), ev, notes };
}

/** Ausreißer weglassen: Ungenaues neben Genauem und einzelne Sprünge, die niemand so schnell zurücklegt */
export function clean(p) {
  const good = p.filter((q) => q.acc <= 100); let g = 0;
  const near = p.filter((q) => { if (q.acc <= 100) return true; while (g < good.length && good[g].t < q.t - 180) g++; return !(good[g] && good[g].t <= q.t + 180); });
  return near.filter((q, i) => {
    const a = near[i - 1], b = near[i + 1]; if (!a || !b) return true;
    const d1 = dist(a.lat, a.lon, q.lat, q.lon), d2 = dist(q.lat, q.lon, b.lat, b.lon); if (Math.min(d1, d2) < 150 + q.acc) return true;
    return dist(a.lat, a.lon, b.lat, b.lon) > 0.4 * Math.min(d1, d2) || Math.max(d1 / (q.t - a.t), d2 / (b.t - q.t)) < 55;
  });
}

const weight = (q) => 1 / Math.max(8, q.acc || 20) ** 2;
/** Aufenthalte in einem durchgehend aufgezeichneten Stück: Stellen, an denen man mindestens min Sekunden blieb */
function findStays(p, min) {
  const out = []; let i = 0;
  while (i < p.length) {
    let { lat, lon } = p[i], w = weight(p[i]), last = i, end = p[i].t, offAt = 0, soft = false;
    for (let k = i + 1; k < p.length; k++) {
      const q = p[k], d = dist(lat, lon, q.lat, q.lon), quiet = q.t - p[k - 1].t;
      if (d <= Math.max(R_STAY, Math.min(q.acc, 130))) { const v = weight(q); lat = (lat * w + q.lat * v) / (w + v); lon = (lon * w + q.lon * v) / (w + v); w += v; last = k; end = q.t; offAt = 0; continue; }
      // Drinnen ohne Empfang: Der nächste Punkt liegt erst ein Stück weiter draußen. Bis dahin (minus Fußweg) war man hier
      if (last === k - 1 && quiet > 240 && d < 1500 && d / quiet < 0.5) { end = Math.max(end, Math.round(q.t - d / 1.4)); soft = true; break; }
      const z = p[k + 1]; if (last === k - 1 && z && z.t - p[last].t <= 900 && dist(lat, lon, z.lat, z.lon) <= R_STAY) continue;   // eine falsche Ortung, danach wieder hier
      if (!offAt) offAt = q.t; if (q.t - offAt > 150 || d > 400) break;
    }
    if (end - p[i].t >= min) { out.push({ k: 'stay', a: p[i].t, b: end, lat, lon, i, last, soft }); i = last + 1; } else i++;
  }
  // GPS-Ausflüge: kurz woanders gemeldet, aber derselbe Ort
  for (let n = 1; n < out.length; n++) {
    const x = out[n - 1], y = out[n], gap = y.a - x.b, between = y.i - x.last - 1; if (dist(x.lat, x.lon, y.lat, y.lon) > R_STAY * 1.4) continue;
    let far = 0; for (let k = x.last + 1; k < y.i; k++) far = Math.max(far, dist(x.lat, x.lon, p[k].lat, p[k].lon));
    if (gap > 180 && !(between <= 2 && gap <= 900) && !(far < 150 && gap <= 600)) continue;
    const f = (x.b - x.a) / (x.b - x.a + y.b - y.a || 1); x.lat = x.lat * f + y.lat * (1 - f); x.lon = x.lon * f + y.lon * (1 - f); x.b = y.b; x.last = y.last; x.soft = y.soft; out.splice(n--, 1);
  }
  return out;
}

/** Weg zwischen zwei Stellen: Strecke ohne GPS-Zittern, Zeit in Bewegung, zu Fuß oder schneller */
export function measure(pts) {
  let m = 0, move = 0, hop = 0, l = pts[0]; const v = [];
  for (let i = 1; i < pts.length; i++) {
    const q = pts[i], d = dist(l.lat, l.lon, q.lat, q.lon), s = q.t - l.t; if (d < Math.max(15, Math.min(q.acc || 0, 80) * 0.8) && i < pts.length - 1) continue;
    m += d; hop = Math.max(hop, s > 120 ? d : 0); if (s > 0 && d / s > 0.4) { move += Math.min(s, d / 0.4); v.push([d / s, s]); } l = q;
  }
  v.sort((a, b) => a[0] - b[0]); const all = v.reduce((x, y) => x + y[1], 0); let at = 0, top = 0; for (const [x, s] of v) { at += s; top = x; if (at >= all * 0.9) break; }
  return { m, move, walk: top < 2.4, weak: hop > 0.5 * m && hop > 300 };   // weak: größtenteils ohne Empfang, die Linie ist geraten
}

/**
 * Alles zusammen: [{ k: 'stay', a, b, lat, lon, soft, live } | { k: 'trip', a, b, pts, m, move, walk, weak } | { k: 'gap', a, b }], zeitlich geordnet.
 * min: Aufenthalt ab so vielen Sekunden, now: Sekunden, wenn gerade aufgezeichnet wird (der letzte Aufenthalt dauert dann an), sonst 0
 */
export function analyse({ p, ev }, { min = 600, now = 0 } = {}) {
  const pts = clean(p), out = []; if (!pts.length) return out;
  // Stücke zwischen Aus- und Einschalten; ein kurzer Aussetzer zählt nicht als Lücke
  const runs = [[]]; let e = 0, off = 0;
  for (const q of pts) {
    const run = runs[runs.length - 1], prev = run[run.length - 1]; let cut = false;
    for (; e < ev.length && ev[e].t <= q.t; e++) {
      if (ev[e].k === 'e') { off = ev[e].t; continue; }
      // Von Android beendet, ohne sich abzumelden: Im Stehen liegen auch sonst bis zu 15 Minuten zwischen zwei Punkten
      if (prev && (off >= prev.t ? ev[e].t - off > 180 : ev[e].t - prev.t > 1200)) cut = true; off = 0;
    }
    if (cut) runs.push([q]); else run.push(q);
  }
  runs.forEach((r, n) => {
    if (n) { const before = runs[n - 1]; out.push({ k: 'gap', a: before[before.length - 1].t, b: r[0].t }); }
    const stays = findStays(r, min); let from = 0, prev = null;
    const trip = (to, next) => {
      const list = r.slice(from, to); if (prev) list.unshift({ t: prev.b, lat: prev.lat, lon: prev.lon, acc: 0 }); if (next) list.push({ t: next.a, lat: next.lat, lon: next.lon, acc: 0 });
      if (list.length < 2) return; const x = measure(list); if (x.m < 60 && !(prev && next)) return;
      out.push({ k: 'trip', a: list[0].t, b: list[list.length - 1].t, pts: list, ...x });
    };
    for (const s of stays) { trip(s.i, s); out.push(s); prev = s; from = s.last + 1; }
    trip(r.length, null);
  });
  const l = out[out.length - 1]; if (now && l?.k === 'stay' && now - l.b < 6 * 3600) { l.b = Math.max(l.b, now); l.live = true; l.soft = false; }
  return out;
}

/** Nur, was in den Zeitraum a … b (Sekunden) fällt. Wege über Mitternacht werden geteilt, Aufenthalte behalten ihre ganze Dauer */
export function within(list, a, b) {
  const out = [];
  for (const x of list) {
    if (x.b <= a || x.a >= b) continue;
    if (x.k !== 'trip' || (x.a >= a && x.b <= b)) { out.push(x); continue; }
    const pts = x.pts.filter((q) => q.t >= a && q.t < b); if (pts.length > 1) out.push({ ...x, a: pts[0].t, b: pts[pts.length - 1].t, pts, ...measure(pts) });
  }
  return out;
}
export const totals = (list) => list.reduce((s, x) => { if (x.k === 'stay') s.stays++; else if (x.k === 'trip') { s.m += x.m; s.move += x.move; } return s; }, { m: 0, move: 0, stays: 0 });

const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c])).replace(/\p{Cc}/gu, ' ');
const iso = (t) => new Date(t * 1000).toISOString().slice(0, 19) + 'Z';
/** GPX-Datei: Aufenthalte als Wegpunkte, Wege als Spur. name(stay) → Name des Ortes */
export function toGpx(list, title, name) {
  const c = (q) => `lat="${q.lat.toFixed(6)}" lon="${q.lon.toFixed(6)}"`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="All-Maps" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${xml(title)}</name></metadata>\n`
    + list.filter((x) => x.k === 'stay').map((s) => `<wpt ${c(s)}><time>${iso(s.a)}</time><name>${xml(name(s))}</name><desc>${iso(s.a)} – ${s.live ? 'jetzt' : iso(s.b)}, ${Math.round((s.b - s.a) / 60)} min</desc></wpt>\n`).join('')
    + `<trk><name>${xml(title)}</name>\n${list.filter((x) => x.k === 'trip').map((x) => `<trkseg>${x.pts.map((q) => `<trkpt ${c(q)}><time>${iso(q.t)}</time></trkpt>`).join('')}</trkseg>\n`).join('')}</trk>\n</gpx>\n`;
}
