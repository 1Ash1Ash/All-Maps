// Verbindungen mit Bus & Bahn bewerten: Welche ist wirklich gut? Die Fahrplansuche liefert alles, was früher ankommt, später losfährt
// oder weniger Umstiege hat, auch sechs Umstiege für zwei gesparte Minuten oder einen Anschluss, den man kaum schafft.
// Gerechnet wird in Minuten: Ankunft, dazu Aufschläge für Umstiege, langes Laufen und das Risiko, den Anschluss zu verpassen.
const MIN = 60000;
const FAR = /HIGHSPEED|LONG_DISTANCE|NIGHT_RAIL|COACH|AIRPLANE/;
// So lange wartet man ungefähr auf die nächste Fahrt, wenn man eine verpasst (Minuten)
const MISS = { HIGHSPEED_RAIL: 50, LONG_DISTANCE: 50, NIGHT_RAIL: 120, COACH: 90, AIRPLANE: 180, FERRY: 40, REGIONAL_RAIL: 30, REGIONAL_FAST_RAIL: 30, RAIL: 30, BUS: 20, SUBURBAN: 12, METRO: 12, TRAM: 10, SUBWAY: 6 };
// Soviel Reserve braucht man nach diesem Verkehrsmittel, weil es öfter verspätet ist (Minuten)
const LATE = { HIGHSPEED_RAIL: 4, LONG_DISTANCE: 4, NIGHT_RAIL: 6, COACH: 6, AIRPLANE: 20, REGIONAL_RAIL: 2, REGIONAL_FAST_RAIL: 2, RAIL: 2, BUS: 2, FERRY: 2 };
const line = (l) => String(l.name || '').replace(/\s*\(.*\)/, '');
const walkMin = (l) => (l.end - l.start) / MIN;

/** Umstiege einer Verbindung: [{ at (Nummer der Fahrt danach), gap, walk, slack (Minuten), risk (erwarteter Zeitverlust), tight }]. pool = andere Verbindungen, um den Takt der Linie zu erkennen */
export function changes(it, pool = []) {
  const out = []; let a = null, walk = 0;
  it.legs.forEach((l, at) => {
    if (!l.transit) { walk += walkMin(l); if (l.stop) a = null; return; }
    if (a) {
      const gap = (l.start - a.end) / MIN, slack = gap - walk, want = Math.max(1, 1 + (LATE[a.mode] ?? 1) + (FAR.test(l.mode) ? 1 : 0) - (a.realTime ? 1 : 0));
      let miss = MISS[l.mode] ?? 20, next = Infinity;
      for (const x of pool) for (const q of x.legs) if (q.transit && q.mode === l.mode && q.from.name === l.from.name && line(q) === line(l) && q.start > l.start + 30000) next = Math.min(next, q.start);
      if (next < Infinity) miss = Math.min(miss * 2, (next - l.start) / MIN);
      const p = Math.min(0.6, Math.max(0, (want - slack) / want) * 0.4), risk = p * miss;
      out.push({ at, gap, walk, slack, risk, tight: risk >= 4 });
    }
    a = l.stop ? null : l; walk = 0;
  });
  return out;
}
/** Aufschlag in Minuten für Umstiege und Laufen */
export function effort(it) {
  let foot = 0; for (const l of it.legs) if (l.mode === 'WALK') foot += walkMin(l);
  return it.transfers * 4 + Math.max(0, foot - 10) * 0.35;
}
const riskOf = (it, pool) => (it.changes = changes(it, pool)).reduce((s, c) => s + c.risk, 0);
const ok = (it) => !it.legs.some((l) => l.cancelled);
/** Gesamtnote in Minuten, kleiner ist besser. arr = „Ankunft bis“: dann zählt vor allem, wie spät man losmuss */
export const score = (it, arr, risk = riskOf(it, [])) => (arr ? it.end * 0.35 - it.start : it.end - it.start * 0.35) / MIN + effort(it) + risk;

/** Unterwegs, wenn der Start feststeht: nur Ankunft (bzw. bei arr Abfahrt), Aufwand und Risiko */
export const cost = (it, arr) => (arr ? -it.start : it.end) / MIN + effort(it) + riskOf(it, []);

/** Ist a neben b überflüssig? b darf höchstens ein paar Minuten schlechter sein und muss unterm Strich besser sein. Was deutlich früher ankommt, bleibt immer stehen */
function pointless(a, b, arr) {
  const early = (a.end - b.end) / MIN, later = (b.start - a.start) / MIN, main = arr ? later : early, side = arr ? early : later;
  if (side < -0.5 || main < -Math.min(5, Math.max(3, (a.end - a.start) / MIN * 0.05)) || b.risk > a.risk + 2) return false;
  const net = main + 0.35 * side + effort(a) - effort(b) + a.risk - b.risk;
  if (main >= 0 && side >= 0 && b.transfers <= a.transfers && b.risk <= a.risk + 0.5) return net >= 0.3;   // b ist in allem mindestens gleich gut
  return net >= (a.transfers < b.transfers ? 8 : 1);
}

/**
 * Liste aufräumen und kennzeichnen. o: { arr, time (gewünschte Zeit, ms) }
 * → dieselbe Reihenfolge ohne Überflüssiges; it.tag = 'best' | 'fast' | 'few' | '' und it.changes
 */
export function tidy(list, { arr = false, time = 0 } = {}) {
  const rides = list.filter((x) => x.legs.some((l) => l.transit));
  for (const x of list) { x.risk = riskOf(x, rides); x.tag = ''; }
  const fit = (x) => ok(x) && (arr ? !time || x.end <= time + MIN : x.start >= time - MIN), note = new Map(list.map((x) => [x, score(x, arr, x.risk)]));
  const by = [...rides].sort((a, b) => note.get(a) - note.get(b)), good = by.filter(fit), kept = [];
  // Die Verbindung mit den wenigsten Umstiegen bleibt immer stehen, wenn sie nicht unsinnig lange dauert
  const len = (x) => x.end - x.start, quick = Math.min(...good.map(len)), few = good.filter((x) => len(x) <= quick * 1.6 + 10 * MIN).sort((a, b) => a.transfers - b.transfers || note.get(a) - note.get(b))[0];
  for (const x of by) if (x === few || !ok(x) || !kept.some((b) => ok(b) && !b.bike === !x.bike && pointless(x, b, arr))) kept.push(x);
  const best = good[0], fast = [...good].filter((x) => kept.includes(x)).sort(arr ? (a, b) => b.start - a.start : (a, b) => a.end - b.end)[0];
  if (best && kept.length > 1) {
    best.tag = 'best';
    if (fast && fast !== best && (arr ? fast.start - best.start : best.end - fast.end) >= 2 * MIN) fast.tag = 'fast';
    if (few && !few.tag && few.transfers < best.transfers) few.tag = 'few';
  }
  return list.filter((x) => !rides.includes(x) || kept.includes(x));
}
/** Die beste Verbindung einer Liste (für alles, was ohne Rückfrage eine auswählt) */
export function bestItin(list, o = {}) { const l = tidy(list, o); return l.find((x) => x.tag === 'best') || l.filter(ok)[0] || null; }
