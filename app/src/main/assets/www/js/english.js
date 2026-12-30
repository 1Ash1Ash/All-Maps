// Ansagen auf Englisch (Einstellung „Sprache der Ansagen“). Die App selbst bleibt deutsch: Hier stehen nur gesprochene Texte. Die Hinweise einer
// Strecke entstehen in car.js und lanes.js auf Deutsch und sind auch so gespeichert; hier bekommt jeder sein englisches Gegenstück. So lässt sich die
// Sprache auch mitten in einer Fahrt umschalten. Wer dort einen neuen Hinweis einführt, trägt ihn hier ein.
const LR = { links: 'left', rechts: 'right', linke: 'left', rechte: 'right', linken: 'left', rechten: 'right' };
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const nth = (n) => ORD[n] || `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
const low = (s) => LR[s.toLowerCase()];

/** Hinweis → [Text, Wort vor der Straße] @type {[RegExp, (m: RegExpExecArray) => string[]][]} */
const STEP = [
  [/^Losfahren$/, () => ['set off', 'on']],
  [/^Ziel (?:(links|rechts) )?erreicht$/, (m) => [`arrive at your destination${m[1] ? ` on the ${low(m[1])}` : ''}`, 'on']],
  [/^Zwischenstopp$/, () => ['stop', 'at']],
  [/^Wenden$/, () => ['make a U-turn', 'on']],
  [/^Weiter$/, () => ['continue', 'on']],
  [/^Weiter der Strecke folgen$/, () => ['continue along the route', 'on']],
  [/^Geradeaus weiter$/, () => ['continue straight', 'on']],
  [/^Abbiegen$/, () => ['turn', 'onto']],
  [/^(Links|Rechts) abbiegen$/, (m) => [`turn ${low(m[1])}`, 'onto']],
  [/^Scharf (links|rechts) abbiegen$/, (m) => [`turn sharp ${low(m[1])}`, 'onto']],
  [/^Halb (links|rechts) abbiegen$/, (m) => [`turn slightly ${low(m[1])}`, 'onto']],
  [/^Leicht (links|rechts) halten$/, (m) => [`keep ${low(m[1])}`, 'onto']],
  [/^Am Straßenende (links|rechts) abbiegen$/, (m) => [`at the end of the road, turn ${low(m[1])}`, 'onto']],
  [/^Am Straßenende weiter$/, () => ['at the end of the road, continue', 'onto']],
  [/^An der Gabelung (links|rechts) halten$/, (m) => [`at the fork, keep ${low(m[1])}`, 'onto']],
  [/^An der Gabelung geradeaus$/, () => ['at the fork, go straight', 'onto']],
  [/^(?:Nach (links|rechts) einfädeln|Einfädeln)$/, (m) => [`merge${m[1] ? ` ${low(m[1])}` : ''}`, 'onto']],
  [/^(?:(Links|Rechts) auf|Auf) die Auffahrt$/, (m) => [`take the ramp${m[1] ? ` on the ${low(m[1])}` : ''}`, 'onto']],
  [/^Ausfahrt(?: (.+?))? nehmen(?: \((links|rechts)\))?$/, (m) => [`take ${m[1] ? `exit ${m[1]}` : 'the exit'}${m[2] ? ` on the ${low(m[2])}` : ''}`, 'onto']],
  [/^Im Kreisverkehr die (\d+)\. Ausfahrt nehmen$/, (m) => [`at the roundabout, take the ${nth(+m[1])} exit`, 'onto']],
  [/^In den Kreisverkehr fahren$/, () => ['enter the roundabout', 'and leave onto']],
  [/^Am Kreisverkehr (links|rechts) abbiegen$/, (m) => [`at the roundabout, turn ${low(m[1])}`, 'onto']],
  [/^Am Kreisverkehr geradeaus$/, () => ['at the roundabout, go straight', 'onto']],
  [/^Auf die Autobahn$/, () => ['get on the highway', ',']],
  [/^Autobahn verlassen$/, () => ['leave the highway', 'onto']],
  [/^Auf die Fähre$/, () => ['board the ferry', ',']],
  [/^Fähre verlassen$/, () => ['leave the ferry', 'onto']],
  [/^Absteigen und schieben$/, () => ['get off and push your bike', 'on']],
];
// Unbekannter Hinweis (z. B. aus einer gespeicherten Strecke einer anderen Version): wenigstens die Richtung aus dem Pfeil
const ICON = { 'corner-up-left': 'turn left', 'arrow-up-left': 'keep left', 'corner-up-right': 'turn right', 'arrow-up-right': 'keep right', 'undo-2': 'make a U-turn', 'rotate-ccw': 'enter the roundabout', ship: 'board the ferry', footprints: 'get off and push your bike' };

/** Text eines Hinweises: [„turn right“, Wort vor der Straße] oder null = kein englisches Gegenstück */
export function enManeuver(text) {
  const push = /, absteigen und schieben$/.test(text), t = push ? text.replace(/, absteigen und schieben$/, '') : text;
  for (const [rx, f] of STEP) { const m = rx.exec(t); if (m) { const [a, on] = f(m); return push ? [`${a}, then get off and push your bike`, 'on'] : [a, on]; } }
  return null;
}
/** Hinweis zum Sprechen: „turn right onto Hauptstraße, toward Köln“ */
export function enStep(s) {
  const [t, on] = enManeuver(s.text || '') || [ICON[s.icon] || 'continue', 'on'];
  const way = (s.way || '').replace(/\s*\(([^)]*)\)/, ', $1');
  return `${t}${way ? `${on === ',' ? ',' : ` ${on}`} ${way}` : ''}${s.dest ? `, toward ${s.dest.replace(/, ([^,]+)$/, ' and $1')}` : ''}`;
}

const COUNT = { zwei: 'two', drei: 'three', vier: 'four', 'fünf': 'five', sechs: 'six' }, PLACE = { erste: 1, zweite: 2, dritte: 3, vierte: 4, 'fünfte': 5, sechste: 6 };
/** „Nimm eine der zwei rechten Spuren“ → „Take one of the two right lanes“ */
export function enLane(t) {
  let m = /^Nimm die (linke|rechte|mittlere) Spur$/.exec(t); if (m) return `Take the ${low(m[1]) || 'middle'} lane`;
  m = /^Nimm eine der (\S+) (linken|rechten) Spuren$/.exec(t); if (m) return `Take one of the ${COUNT[m[1]] || m[1]} ${low(m[2])} lanes`;
  if (t === 'Nimm eine der mittleren Spuren') return 'Take one of the middle lanes';
  m = /^Nimm die (\S+?)\.? Spur von links$/.exec(t); return m ? `Take the ${nth(PLACE[m[1]] || +m[1])} lane from the left` : '';
}

const WX = { 'Glatteis möglich': 'black ice possible', 'Gewitter mit Hagel': 'thunderstorm with hail', Gewitter: 'thunderstorm', 'Starker Schneefall': 'heavy snowfall', Schnee: 'snow', Starkregen: 'heavy rain', Nebel: 'fog', Regen: 'rain', 'Leichter Regen': 'light rain', Frost: 'frost' };
/** Wetterhinweis (roadwx.js) */
export function enWx(t) { const m = /^(Schwerer Sturm, Böen|Sturmböen) bis (\d+) km\/h$/.exec(t); return m ? `${m[1] === 'Sturmböen' ? 'strong gusts' : 'severe storm, gusts'} up to ${m[2]} kilometers per hour` : WX[t] || 'bad weather'; }

const MODES = { Fernverkehr: 'Long-distance train', Nachtzug: 'Night train', Regionalexpress: 'Regional express', Regionalbahn: 'Regional train', Zug: 'Train', 'Straßenbahn': 'Tram', Fernbus: 'Coach', 'Fähre': 'Ferry', Flug: 'Flight', Standseilbahn: 'Funicular', Seilbahn: 'Cable car', Sonstiges: 'Vehicle', Verkehrsmittel: 'Vehicle' };
/** Verkehrsmittel (sources.js): „Straßenbahn“ → „Tram“, „Bus“ und „S-Bahn“ bleiben */
export const enMode = (t) => MODES[t] || t;
const REST = { 'Raststätte': 'Service area', Rastplatz: 'Rest area', 'Café': 'Café', Imbiss: 'Snack bar' };
export const enRest = (t) => REST[t] || t;
/** Platz des geparkten Autos: „Ebene U1 · Platz 14“ */
export const enSpot = (t) => t.replace(/(^| · )Ebene /g, '$1level ').replace(/(^| · )Platz /g, '$1space ').replace(/ · /g, ', ');

export function enDist(m) {
  if (m < 950) return `${m < 95 ? Math.max(10, Math.round(m / 10) * 10) : m < 290 ? Math.round(m / 50) * 50 : Math.round(m / 100) * 100} meters`;
  const km = m < 9500 ? Math.round(m / 500) / 2 : Math.round(m / 1000);
  return km === 1 ? 'one kilometer' : `${km} kilometers`;
}
export function enDur(s) {
  const m = Math.max(1, Math.round(s / 60)), h = Math.floor(m / 60), r = m % 60, mi = r === 1 ? 'one minute' : `${r} minutes`;
  return !h ? mi : `${h === 1 ? 'one hour' : `${h} hours`}${r ? ` and ${mi}` : ''}`;
}
