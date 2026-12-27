// Verbindungssuche für das Fenster „Verbindung“: fragt Transitous mehrfach und legt die Ergebnisse zusammen.
//  a = normale Suche, s = dieselbe mit mehr Umsteigezeit (damit neben einem knappen Anschluss auch der sichere steht), b = mit Fahrrad,
//  w = mit langen Fußwegen, nur wenn sonst lange nichts fährt (Dorf ohne Bus, aber mit Bahnhof im Nachbarort).
// Jede Suche deckt einen eigenen Zeitraum ab. Von s und b wird nur gezeigt, was in den Zeitraum von a fällt; der Rest erscheint mit „Früher“/„Später“.
// keep = immer zeigen.
import { fetchPlan } from './sources.js';
import { oops } from './errlog.js';

const SPARE = 4, HOUR = 3600000, rides = (x) => x.legs.some((l) => l.transit);
const at = (c) => { const m = /\|(\d{9,11})$/.exec(c || ''); return m ? +m[1] * 1000 : null; };

/**
 * o: { from, to, time (ms oder null = jetzt), arriveBy, carry, bike (Angaben für b oder null) }; prev + dir ('earlier' | 'later') = weiterblättern
 * → Zustand { itins, earlier, later (gibt es noch mehr?), … } zum Weiterblättern
 */
export async function ptSearch(o, prev = null, dir = '') {
  const T = prev?.T ?? o.time ?? Date.now(), old = prev?.q || {}, base = { from: o.from, to: o.to, time: o.time, arriveBy: o.arriveBy }, plain = { carry: !!o.carry };
  const kinds = { a: { ...base, n: 8, bike: plain }, s: { ...base, n: 6, bike: plain, spare: SPARE }, ...(o.bike ? { b: { ...base, n: 6, bike: o.bike } } : {}) };
  // Reicht die sichere Suche schon über den nächsten Zeitraum von a hinaus? Dann spart man sich die Anfrage
  const A = old.a, ahead = (q) => { if (!q || !A?.from || !A.to || !q.from || !q.to) return false; const span = A.to - A.from; return dir === 'later' ? q.to > A.to + span : q.from < A.from - span; };
  const todo = Object.keys(kinds).filter((k) => !dir || (old[k]?.[dir] && !(k === 's' && ahead(old.s))));
  const got = await Promise.allSettled(todo.map((k) => fetchPlan({ ...kinds[k], cursor: dir ? old[k][dir] : undefined })));
  const q = { ...old }, pool = [...(prev?.pool || [])];
  todo.forEach((k, i) => {
    const r = got[i].value; if (!r) return;
    const was = dir ? old[k] : null, earlier = dir === 'later' ? was.earlier : r.earlier, later = dir === 'earlier' ? was.later : r.later;
    q[k] = { earlier, later, from: at(earlier), to: at(later) }; pool.push(...(k === 'a' ? r.itins.map((x) => Object.assign(x, { keep: true })) : r.itins));
  });
  const bad = got.find((x) => x.status === 'rejected'); if (bad && !got.some((x) => x.value?.itins.length)) throw bad.reason;
  if (!dir) {
    const t = pool.filter(rides).map((x) => (o.arriveBy ? T - x.end : x.start - T)); if (!t.length || Math.min(...t) > HOUR) {
      const r = await fetchPlan({ ...base, n: 5, bike: plain, walk: 3600 }).catch(($e) => (oops($e), null)); if (r) pool.push(...r.itins.map((x) => Object.assign(x, { keep: true })));
    }
  }
  const { from, to } = q.a || {}, inside = (x) => { const t = o.arriveBy ? x.end : x.start; return !rides(x) || x.keep || ((!from || t >= from) && (!to || t <= to)); };
  const itins = pool.filter(inside);
  return { T, q, pool, itins: itins.length ? itins : pool, earlier: !!(q.a?.earlier || q.b?.earlier), later: !!(q.a?.later || q.b?.later) };
}
