// Lange Rechenarbeit (Tausende Orte einlesen, zusammenfassen, speichern) in kurze Stücke teilen,
// damit Karte und Knöpfe dazwischen reagieren. Nachrichtenkanal statt setTimeout: ohne die Mindestpause von 4 ms.
let ch = null;
const waiting = [];
/** Einmal alles Wartende (Berührungen, nächstes Bild) vorlassen */
export function breathe() {
  if (!ch) { ch = new MessageChannel(); ch.port1.onmessage = () => waiting.shift()?.(); ch.port1.unref?.(); }
  return new Promise((r) => { waiting.push(r); ch.port2.postMessage(0); });
}
/** const p = pacer(); in der Schleife: if (p.due()) await p.rest(); */
export function pacer(ms = 8) {
  let end = performance.now() + ms;
  return { due: () => performance.now() >= end, async rest() { await breathe(); end = performance.now() + ms; } };
}
/** Arbeit, die zwischendurch yield meldet: am Stück bzw. mit Pausen */
export function runNow(gen) { for (;;) { const r = gen.next(); if (r.done) return r.value; } }
export async function runPaced(gen, p = pacer()) { for (;;) { const r = gen.next(); if (r.done) return r.value; if (p.due()) await p.rest(); } }
