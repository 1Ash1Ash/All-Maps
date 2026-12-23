// Fahrspuren vor einer Kreuzung: vereinheitlichen, zeichnen und in Worte fassen. Die Angaben stammen aus OpenStreetMap
// (turn:lanes) und kommen mit der Strecke; wo keine eingetragen sind, wird nichts angezeigt.
// Eine Stelle: { at (Meter), man (1 = hier wird abgebogen), l: [[passt (0/1), 'left;straight', gewählte Richtung], …] } von links nach rechts
const DEG = { 'uturn': -180, 'sharp left': -135, 'left': -90, 'slight left': -45, 'straight': 0, 'slight right': 45, 'right': 90, 'sharp right': 135 };
const near = (dirs, want) => dirs.reduce((a, d) => (a == null || Math.abs(DEG[d] - DEG[want]) < Math.abs(DEG[a] - DEG[want]) ? d : a), null);
// Nur Schilder, die etwas aussagen: mehrere Spuren, mindestens eine passt; passen alle, müssen die Pfeile verschieden oder abbiegend sein
const pack = (lanes) => (lanes.length > 1 && lanes.length <= 12 && lanes.some((x) => x[0]) && (lanes.some((x) => !x[0]) || lanes.some((x) => x[1] && x[1] !== 'straight')) ? lanes : null);
export const allFit = (l) => l.every((x) => x[0]);
/**
 * Stelle ohne Abbiegen: welche der erlaubten Spuren wirklich passen. An geteilten Kreuzungen gilt für OSRM auch die reine Linksabbiegerspur
 * als „geradeaus befahrbar“ – dort soll man sich nicht einordnen. Kommt gleich danach ein Abbiegen (dir, in d Metern), zählen die Spuren dorthin.
 */
export function straightLanes(l, dir, d) {
  const arrows = (x) => (x[1] ? x[1].split(';') : []), sg = Math.sign(DEG[dir] || 0);
  const fit = (want) => l.map((x) => { const a = arrows(x), ok = x[0] && (want ? a.some((k) => Math.sign(DEG[k]) === want) : !a.length || a.includes('straight') || a.every((k) => Math.abs(DEG[k]) <= 45)); return [ok ? 1 : 0, x[1], ok ? near(a, want ? dir : 'straight') || '' : '']; });
  let n = sg && d < 250 ? fit(sg) : null; if (!n?.some((x) => x[0])) n = fit(0); if (!n.some((x) => x[0])) n = l;
  return pack(n);
}

/** OSRM: [{ valid, indications: ['left', …] }]; dir = Richtung des Manövers; raw: noch nicht aussortiert (für straightLanes) */
export function osrmLanes(list, dir, raw = false) {
  if (!Array.isArray(list) || list.length > 12) return null;
  const want = Object.hasOwn(DEG, dir || '') ? dir : 'straight';
  const l = list.map((x) => { const d = (Array.isArray(x?.indications) ? x.indications : []).filter((k) => Object.hasOwn(DEG, k)); return [x?.valid === true ? 1 : 0, d.join(';'), x?.valid === true ? near(d, want) || '' : '']; });
  return raw ? l : pack(l);
}
// Valhalla: Bitmasken
const BIT = [[2, 'straight'], [4, 'sharp left'], [8, 'left'], [16, 'slight left'], [32, 'slight right'], [64, 'right'], [128, 'sharp right'], [256, 'uturn']];
const names = (m) => BIT.filter(([b]) => m & b).map((x) => x[1]).sort((a, b) => DEG[a] - DEG[b]);
export function valhallaLanes(list) {
  if (!Array.isArray(list) || list.length > 12) return null;
  return pack(list.map((x) => { const on = (x?.active | 0) || (x?.valid | 0); return [on ? 1 : 0, names(x?.directions | 0).join(';'), on ? names(on)[0] || '' : '']; }));
}

const ARROW = {
  'straight': 'M12 21V4M8 8l4-4 4 4', 'right': 'M12 21v-7a4 4 0 0 1 4-4h4.5M17 6l4 4-4 4', 'left': 'M12 21v-7a4 4 0 0 0-4-4H3.5M7 6l-4 4 4 4',
  'slight right': 'M12 21v-6l7-8M13 6.5h6v6', 'slight left': 'M12 21v-6L5 7M11 6.5H5v6', 'sharp right': 'M12 21V7l7 8M19.5 9.5V15.5h-6', 'sharp left': 'M12 21V7l-7 8M4.5 9.5V15.5h6',
  'uturn': 'M15 21V9a4.5 4.5 0 0 0-9 0v6M2.5 11.5 6 15l3.5-3.5',
};
const NUM = ['', 'eine', 'zwei', 'drei', 'vier', 'fünf', 'sechs'], ORD = ['', 'erste', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste'];
/** „Nimm die linke Spur“, „Nimm eine der zwei rechten Spuren“ oder '' */
export function laneText(l) {
  if (!l) return '';
  const on = l.map((x, i) => (x[0] ? i : -1)).filter((i) => i >= 0), k = on.length, a = on[0], z = on[k - 1]; if (!k || k === l.length || z - a !== k - 1) return '';
  const side = a === 0 ? 'link' : z === l.length - 1 ? 'recht' : '';
  if (side) return k === 1 ? `Nimm die ${side}e Spur` : `Nimm eine der ${NUM[k] || k} ${side}en Spuren`;
  return k > 1 ? 'Nimm eine der mittleren Spuren' : l.length === 3 ? 'Nimm die mittlere Spur' : `Nimm die ${ORD[a + 1] || `${a + 1}.`} Spur von links`;
}
/** Kurz zum Lesen: „linke Spur“, „eine der zwei rechten Spuren“, „alle Spuren“ */
export const laneShort = (l) => (allFit(l) ? (l.length === 2 ? 'beide Spuren' : 'alle Spuren') : laneText(l).replace(/^Nimm (die )?/, ''));
/** Zielführung: Pfeile mit Text, d = Meter bis dorthin; ohne Abbiegen steht „Geradeaus“ davor, weil oben schon das nächste Abbiegen steht */
export function laneSign(x, m, dist, next = Infinity) {
  if (!x) return '';
  const t = laneShort(x.l), d = x.at - m, way = x.man ? (x.at > next + 5 ? 'Danach' : '') : x.to ? 'Einordnen' : 'Geradeaus';
  return `<div class="lane-sign">${lanesHtml(x.l)}<small>${way ? `<b>${way}</b>${d > 30 ? ` in ${dist(d)}` : ''}${t ? ': ' : ''}` : ''}${way ? t : t.replace(/^./, (c) => c.toUpperCase())}</small></div>`;
}
/** Spuren als Reihe von Pfeilen: passende hell, die anderen blass */
export function lanesHtml(l) {
  if (!l) return '';
  return `<div class="lanes" role="img" aria-label="Fahrspuren: ${laneText(l) || 'passende Spuren hervorgehoben'}">${l.map(([ok, dirs, go]) => { const d = dirs ? dirs.split(';').filter((x) => ARROW[x]) : []; return `<span class="lane${ok ? ' ok' : ''}"><svg viewBox="0 0 24 24" aria-hidden="true">${(d.length ? d : ['straight']).sort((x) => (x === go ? 1 : -1)).map((x) => `<path d="${ARROW[x]}"${ok && (x === go || !go) ? ' class="on"' : ''}/>`).join('')}</svg></span>`; }).join('')}</div>`;
}
/** Nächste Stelle mit Spurangaben, die beim Tempo v (m/s) jetzt gezeigt werden soll, oder null */
export function laneAhead(list, m, v) {
  const far = v > 25 ? 1500 : v > 13 ? 600 : 300, on = v > 25 ? 1000 : v > 13 ? 400 : 250; let any = null;
  for (const x of list || []) {
    if (x.at < m - 5) continue; const d = x.at - m; if (d > far) break;
    if (allFit(x.l)) { if (d < 200) any ||= x; } else if (x.man || d < on) return x;   // wo jede Spur passt: nur kurz davor und nur, wenn nichts Wichtigeres kommt
  }
  return any;
}

// ------------------------------------------------------------- Kreisverkehr
const wrap = (x) => ((x % 360) + 540) % 360 - 180;
/**
 * Lage der Ausfahrten, so gesehen, dass man von unten hineinfährt: { n, a: [Winkel je Ausfahrt bis zur eigenen; 0 = geradeaus, 90 = rechts],
 * len: Meter im Kreis, x: Meter bis zu den Ausfahrten davor, l: 1 = Linksverkehr }. hs: Richtungen der Stücke im Kreis [{ m (Mitte), h }],
 * before/after: Fahrtrichtung vor und hinter dem Kreis, out: Ausfahrten davor [{ m, h }]
 */
export function ringOf(n, { hs = [], len = 0, before, after, out = [], left = false }) {
  if (!(n > 0 && n < 20)) return null;
  const raw = hs.reduce((q, x, i) => (i ? q + wrap(x.h - hs[i - 1].h) : 0), 0); if (Math.abs(raw) > 40) left = raw > 0;   // rechts herum gefahren: Linksverkehr
  const sg = left ? -1 : 1, turn = [0]; for (let i = 1; i < hs.length; i++) turn.push(turn[i - 1] - sg * wrap(hs[i].h - hs[i - 1].h));
  // Großer Kreis: Lage aus dem gefahrenen Bogen; kleiner Kreis: aus den Richtungen der Straßen
  const z = hs.length - 1, all = turn[z] || 0, span = z > 0 ? hs[z].m - hs[0].m : 0, arc = len >= 60 && z >= 3 && all > 30 && span > 0;
  const swept = (m) => { if (m <= hs[0].m) return (m - hs[0].m) * all / span; if (m >= hs[z].m) return all + (m - hs[z].m) * all / span; const i = hs.findIndex((x) => x.m > m), a = hs[i - 1], b = hs[i]; return turn[i - 1] + (turn[i] - turn[i - 1]) * (m - a.m) / (b.m - a.m || 1); };
  const zero = arc ? swept(0) : 0, pos = (m, h) => (arc ? 180 - (swept(m) - zero) : Number.isFinite(before) && Number.isFinite(h) ? sg * wrap(h - before) : null);
  let a = [...out.slice(0, n - 1).map((x) => pos(x.m, x.h)), pos(len, after)]; const own = a[a.length - 1];
  if (own == null) a = [n === 1 ? 90 : n === 2 ? 0 : n === 3 ? -90 : -150];
  let end = Math.max(-165, Math.min(150, a[a.length - 1])); if (n > 1 && end > 150 - 28 * (n - 1)) end = arc || n > 3 ? Math.max(-165, 150 - 28 * (n - 1)) : -165;
  // Reihenfolge und Abstand sichern (von unten rechts herum); fehlende Ausfahrten gleichmäßig verteilen
  const ok = a.length === n && a.every((x, i) => x != null && x <= 160 - 24 * i && (i === n - 1 || x >= end + 24 * (n - 1 - i)) && (!i || a[i - 1] - x >= 24));
  a = ok ? [...a.slice(0, -1), end] : Array.from({ length: n }, (_, i) => (n === 1 ? end : Math.max(end, 90) + (end - Math.max(end, 90)) * i / (n - 1)));
  if (!ok && n > 1 && end > 60) a = Array.from({ length: n }, (_, i) => 150 + (end - 150) * i / (n - 1));
  return { n, a: a.map(Math.round), len: Math.round(len), x: out.slice(0, n - 1).map((x) => Math.round(x.m)), ...(left ? { l: 1 } : {}) };
}
/** Kreisverkehr als Bild: gefahrener Weg kräftig, die anderen Ausfahrten blass, in der Mitte die Nummer der Ausfahrt */
export function ringHtml(r, cls = 'ic') {
  if (!r || !Array.isArray(r.a) || !r.a.length || !r.a.every(Number.isFinite)) return '';
  const R = 10, s = r.l ? -1 : 1, P = (g, d) => { const w = g * Math.PI / 180; return `${(22 + s * d * Math.sin(w)).toFixed(1)} ${(22 - d * Math.cos(w)).toFixed(1)}`; }, own = r.a[r.a.length - 1], n = Number(r.n) || 0;
  const head = (g) => { const w = g * Math.PI / 180, tx = 22 + s * 19.5 * Math.sin(w), ty = 22 - 19.5 * Math.cos(w), q = (d) => { const v = w + Math.PI + d; return `${(tx + s * 6 * Math.sin(v)).toFixed(1)} ${(ty - 6 * Math.cos(v)).toFixed(1)}`; }; return `M${q(0.75)}L${tx.toFixed(1)} ${ty.toFixed(1)}L${q(-0.75)}`; };
  return `<svg class="${cls} ring" viewBox="0 0 44 44" aria-hidden="true"><g class="rest"><circle cx="22" cy="22" r="${R}"/>${r.a.slice(0, -1).map((g) => `<path d="M${P(g, R)}L${P(g, 18)}"/>`).join('')}</g><path d="M22 43V32A${R} ${R} 0 ${180 - own > 180 ? 1 : 0} ${s > 0 ? 0 : 1} ${P(own, R)}L${P(own, 18.5)}"/><path d="${head(own)}"/>${n ? `<text x="22" y="26.4">${n}</text>` : ''}</svg>`;
}
/** Im Kreis (m = Stelle auf der Strecke, s = Schritt mit s.ring): wie viele Ausfahrten noch vorbeiziehen, bevor die eigene kommt */
export const ringLeft = (s, m) => Math.max(0, s.ring.n - 1 - (s.ring.x || []).filter((x) => s.at + x < m - 3).length);
export const inRing = (s, m) => !!s?.ring?.len && m >= s.at - 8 && m < s.at + s.ring.len + 4;
