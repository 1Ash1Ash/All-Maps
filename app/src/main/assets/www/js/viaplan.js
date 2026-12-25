// Zwischenstopps mit Bus & Bahn: Die Verbindungssuche von Transitous kennt Zwischenstopps nur an bestimmten Haltestellen.
// Deshalb wird Abschnitt für Abschnitt gesucht (Start → 1. Stopp → … → Ziel) und passend aneinandergehängt: Nach jedem Stopp
// geht es frühestens nach der gewünschten Aufenthaltszeit weiter. Bei „Ankunft“ wird vom Ziel aus rückwärts gesucht.
// Kennzeichen in der fertigen Verbindung: legs[k].stop = { name, lat, lon, stay } am letzten Abschnitt vor dem Stopp.
import { fetchPlan } from './sources.js';
import { cost } from './ptrank.js';

export const PT_STOPS = 3, STAYS = [0, 15, 30, 45, 60, 90, 120, 180, 240, 360, 480], STAY = 30;
const MIN = 60000, RAD = Math.PI / 180;
const distM = (a, b) => 6371000 * Math.hypot((b.lon - a.lon) * RAD * Math.cos((a.lat + b.lat) * RAD / 2), (b.lat - a.lat) * RAD);
export const stayMin = (p) => (Number.isInteger(p?.stay) && p.stay >= 0 ? p.stay : STAY);
export const stayTxt = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}${m % 60 === 30 ? '½' : ''} h${m % 60 && m % 60 !== 30 ? ` ${m % 60} min` : ''}`);
/** Umstiege zählen je Abschnitt: Am Zwischenstopp steigt man nicht um, man bleibt dort */
export function transfersOf(legs) { let n = 0, on = false; for (const l of legs) { if (l.transit) { if (on) n++; on = true; } if (l.stop) on = false; } return n; }
/** Zwischenstopps, die ab Abschnitt i noch kommen (auch solche, an denen man im selben Fahrzeug nur vorbeifährt) */
export const stopsLeft = (legs, i = 0, now = Date.now()) => legs.slice(i).flatMap((l) => [...(l.thru || []).filter((x) => x.at > now).map(({ at, ...x }) => x), ...(l.stop ? [{ ...l.stop }] : [])]);
/** Gerade am Zwischenstopp? Nummer des Abschnitts davor, sonst -1 */
export const haltAt = (legs, now) => legs.findIndex((l, k) => l.stop && l.end <= now && legs[k + 1] && legs[k + 1].start > now);
/** Halt zwischen zwei Abschnitten (Nummern) oder null */
export const stopBetween = (legs, i, k) => legs.slice(i, k).find((l) => l.stop) || null;

const whole = (legs) => ({ start: legs[0].start, end: legs[legs.length - 1].end, legs, transfers: transfersOf(legs) });
const walks = (x) => x.legs.every((l) => !l.transit);
const move = (x, dt) => (dt ? { ...x, start: x.start + dt, end: x.end + dt, legs: x.legs.map((l) => ({ ...l, start: l.start + dt, end: l.end + dt })) } : x);
const mark = (x, p) => { const legs = x.legs.slice(), l = legs[legs.length - 1]; legs[legs.length - 1] = { ...l, stop: { name: p.name || l.to.name, lat: p.lat, lon: p.lon, stay: stayMin(p), ...(p.stopId ? { stopId: p.stopId } : {}) } }; return { ...x, legs }; };
// Ohne Aufenthalt zählt der Halt selbst (sonst käme ein Fußweg vom Punkt zum Gleis dazu, und die Weiterfahrt wäre weg)
const spot = (p, exact) => ({ lat: p.lat, lon: p.lon, ...(exact && p.stopId ? { stopId: p.stopId } : {}) });

/** Nur durchfahren: Bleibt man im selben Fahrzeug, wird daraus ein Abschnitt, sonst ein normaler Umstieg (a, b = Abschnitte vor und nach dem Stopp) */
export function joinThru(a, b) {
  const l = a[a.length - 1], k = b.findIndex((x) => x.transit), f = b[k];
  if (!l?.stop || l.stop.stay || !(l.transit || l.end === l.start) || !f) return [...a, ...b];
  const { stop, ...ride } = l, thru = [...(l.thru || []), { ...stop, at: l.end }];
  if (!l.transit || !l.tripId || l.tripId !== f.tripId || f.start < l.end - MIN || b.slice(0, k).some((x) => x.stop || x.end - x.start > 2 * MIN)) return [...a.slice(0, -1), { ...ride, thru }, ...b];
  const here = { ...l.to, arr: l.end, sArr: l.sEnd, dep: f.start, sDep: f.sStart };
  return [...a.slice(0, -1), { ...ride, to: f.to, end: f.end, sEnd: f.sEnd, headsign: f.headsign || l.headsign, cancelled: l.cancelled || f.cancelled, stops: [...l.stops, here, ...f.stops], pts: [...l.pts, ...f.pts],
    ...(f.stop ? { stop: f.stop } : {}), thru: [...thru, ...(f.thru || [])] }, ...b.slice(k + 1)];
}

/** Weglassen, was später ankommt, obwohl man nicht später losfährt */
export function bestOf(list) {
  const seen = new Set();
  return list.filter((a, i) => !list.some((b, k) => k !== i && b.start >= a.start && b.end <= a.end && b.transfers <= a.transfers && (b.start > a.start || b.end < a.end || b.transfers < a.transfers || k < i)))
    .filter((a) => { const k = `${a.start}|${a.end}|${a.legs.map((l) => l.tripId || l.mode).join()}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/**
 * o: { from, to, via: [{ name, lat, lon, stopId?, stay (min) }], time (ms, null = jetzt), arriveBy, bike (siehe fetchPlan), n }
 * Ergebnis wie fetchPlan: { itins }, mit Kennzeichen .stop. Je Abschnitt eine Anfrage, selten zwei.
 */
export async function planVia(o) {
  const via = o.via || [], P = [o.from, ...via, o.to], K = via.length, B = o.bike || {};
  if (!K) return fetchPlan(o);
  const seg = async (k, time, n) => {
    const a = P[k], b = P[k + 1], t = time ?? Date.now();
    const name = (l) => { const f = l[0].from, z = l[l.length - 1].to; if (k && (f.name === 'START' || !f.name)) f.name = a.name; if (k < K && (z.name === 'END' || !z.name)) z.name = b.name; };
    const blank = (p) => ({ name: p.name || '', lat: p.lat, lon: p.lon, stopId: '', track: '', sTrack: '', arr: null, sArr: null, dep: null, sDep: null, cancelled: false });
    if (distM(a, b) < 60) return [whole([{ mode: 'WALK', transit: false, name: '', from: blank(a), to: blank(b), start: t, end: t, sStart: null, sEnd: null, realTime: false, cancelled: false, dist: 0, dur: 0, stops: [], bikes: null, pts: [] }])];
    // Rad: am Anfang und am Ende der ganzen Reise, dazwischen höchstens auf einem ganzen Abschnitt
    const bike = { pre: !!B.pre && !k, post: !!B.post && k === K, direct: !!B.direct, carry: !!B.carry };
    const r = await fetchPlan({ from: k ? spot(a, !stayMin(a)) : a, to: k < K ? spot(b, !stayMin(b)) : b, time, arriveBy: !!o.arriveBy, bike, n });
    r.itins.forEach((x) => name(x.legs)); return r.itins.filter((x) => !x.legs.some((l) => l.cancelled));
  };
  const back = !!o.arriveBy, ks = Array.from({ length: K }, (_, i) => (back ? K - 1 - i : i + 1));
  let parts = await seg(back ? K : 0, o.time ?? null, o.n || 6);
  for (const k of ks) {
    const p = via[back ? k : k - 1], stay = stayMin(p) * MIN, next = [];
    let todo = parts.map((x) => ({ x: back ? x : mark(x, p), at: back ? x.start - stay : x.end + stay })).sort((a, b) => (back ? b.at - a.at : a.at - b.at));
    for (let tries = 0; todo.length && tries < 2 && next.length < 3; tries++) {
      const list = await seg(k, todo[0].at, 8), rest = [];
      for (const t of todo) {
        // Nur zu Fuß bzw. mit dem Rad: Beginn frei wählbar
        const fit = list.map((x) => (walks(x) ? move(x, back ? t.at - x.end : t.at - x.start) : x)).filter((x) => (back ? x.end <= t.at : x.start >= t.at))
          .map((x) => [cost(x, back), x]).sort((a, b) => a[0] - b[0] || (back ? a[1].end - b[1].end : b[1].start - a[1].start))[0]?.[1];
        if (!fit) rest.push(t); else next.push(whole(back ? joinThru(mark(fit, p).legs, t.x.legs) : joinThru(t.x.legs, fit.legs)));
      }
      if (rest.length === todo.length) break;
      todo = rest;
    }
    parts = bestOf(next);
    if (!parts.length) break;
  }
  return { itins: parts.sort((a, b) => a.start - b.start || a.end - b.end), earlier: '', later: '' };
}
