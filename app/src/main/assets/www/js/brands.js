// Schilder für Märkte und Ladenketten: eigene Schriftzüge aus Leuchtröhren-Buchstaben in den Farben der Kette.
// Bewusst keine nachgebauten Originallogos (die sind geschützt) – nur der Name, mit einem eigenen Alphabet gezeichnet.
// Neon-Design: dunkles Schild mit leuchtenden Buchstaben. Standard: farbiges Schild mit einfarbigen Buchstaben.

// Buchstabe → [Breite, Pfad], Höhe 10; kleine Buchstaben stehen auf derselben Grundlinie
const ABC = {
  A: [6, 'M0 10L3 0L6 10M1.1 6.6H4.9'], B: [5, 'M0 5H2.6A2.4 2.5 0 0 0 2.6 0H0V10H2.7A2.3 2.5 0 0 0 2.7 5'], C: [5.2, 'M5.2 1.8A2.8 3 0 0 0 2.9 0C1 0 0 2 0 5S1 10 2.9 10A2.8 3 0 0 0 5.2 8.2'],
  D: [5.4, 'M0 0V10H1.9C4.3 10 5.4 8 5.4 5S4.3 0 1.9 0Z'], E: [4.4, 'M4.4 0H0V10H4.4M0 5H3.7'], F: [4.4, 'M4.4 0H0V10M0 5H3.7'], G: [5.6, 'M5.3 1.8A2.8 3 0 0 0 2.9 0C1 0 0 2 0 5S1 10 2.9 10C4.7 10 5.5 8.6 5.5 5.4H3.3'],
  H: [5.2, 'M0 0V10M5.2 0V10M0 5H5.2'], I: [0, 'M0 0V10'], J: [3.8, 'M3.8 0V7.4A2 2.6 0 0 1 0 8'], K: [5, 'M0 0V10M4.8 0L0 6M1.7 4.1L5 10'], L: [4.2, 'M0 0V10H4.2'], M: [6.6, 'M0 10V0L3.3 6L6.6 0V10'],
  N: [5.2, 'M0 10V0L5.2 10V0'], O: [6, 'M3 0C1 0 0 2 0 5S1 10 3 10S6 8 6 5S5 0 3 0Z'], P: [4.9, 'M0 10V0H2.3A2.6 2.8 0 0 1 2.3 5.6H0'], Q: [6, 'M3 0C1 0 0 2 0 5S1 10 3 10S6 8 6 5S5 0 3 0ZM3.8 7.4L6 10.6'],
  R: [5, 'M0 10V0H2.4A2.5 2.7 0 0 1 2.4 5.4H0M2.5 5.4L5 10'], S: [5, 'M4.7 1.7C4.3 .6 3.5 0 2.5 0C1.1 0 .3 .9 .3 2.3C.3 5.6 5 4.3 5 7.5C5 9 4 10 2.5 10C1.3 10 .4 9.4 0 8.2'], T: [5.2, 'M0 0H5.2M2.6 0V10'],
  U: [5.2, 'M0 0V6.6C0 9 1 10 2.6 10S5.2 9 5.2 6.6V0'], V: [5.8, 'M0 0L2.9 10L5.8 0'], W: [8, 'M0 0L2 10L4 2.6L6 10L8 0'], X: [5.2, 'M0 0L5.2 10M5.2 0L0 10'], Y: [5.4, 'M0 0L2.7 5.2L5.4 0M2.7 5.2V10'], Z: [5, 'M0 0H5L0 10H5'],
  a: [4.2, 'M4.2 4V10M4.2 7A2.1 3 0 1 0 0 7A2.1 3 0 1 0 4.2 7'], b: [4.2, 'M0 0V10M0 7A2.1 3 0 1 1 4.2 7A2.1 3 0 1 1 0 7'], c: [3.6, 'M3.6 5A2 3 0 1 0 3.6 9'], d: [4.2, 'M4.2 0V10M4.2 7A2.1 3 0 1 0 0 7A2.1 3 0 1 0 4.2 7'], e: [4.2, 'M0 7H4.2A2.1 3 0 1 0 3.6 9.2'],
  f: [2.8, 'M2.8 .2C1.4 -.3 1 .6 1 2V10M0 4H2.6'], g: [4.2, 'M4.2 4V11C4.2 12.6 3.3 13.2 2.1 13.2C1.2 13.2 .5 12.8 .1 12M4.2 7A2.1 3 0 1 0 0 7A2.1 3 0 1 0 4.2 7'], h: [4, 'M0 0V10M0 6.6C.4 4.9 1.1 4 2.2 4C3.4 4 4 5 4 6.5V10'],
  i: [0, 'M0 4V10M0 1.2V1.3'], k: [3.8, 'M0 0V10M3.7 4L0 7.6M1.4 6.3L3.8 10'], l: [0, 'M0 0V10'], m: [6.6, 'M0 10V4M0 6.2C.4 4.7 1 4 1.9 4C2.8 4 3.3 4.8 3.3 6.2V10M3.3 6.2C3.7 4.7 4.3 4 5.2 4C6.1 4 6.6 4.8 6.6 6.2V10'],
  n: [4, 'M0 10V4M0 6.6C.4 4.9 1.1 4 2.2 4C3.4 4 4 5 4 6.5V10'], o: [4.4, 'M0 7A2.2 3 0 1 0 4.4 7A2.2 3 0 1 0 0 7'], p: [4.2, 'M0 4V13M0 7A2.1 3 0 1 1 4.2 7A2.1 3 0 1 1 0 7'], r: [2.6, 'M0 10V4M0 6.6C.3 5 1.1 4 2.6 4'],
  s: [3.4, 'M3.3 5C3 4.3 2.5 4 1.8 4C.9 4 .3 4.6 .3 5.5C.3 7.3 3.4 6.7 3.4 8.5C3.4 9.4 2.7 10 1.8 10C1 10 .3 9.6 0 8.9'], t: [2.8, 'M1 1.6V8C1 9.5 1.7 10.2 2.8 9.8M0 4H2.6'], u: [4, 'M0 4V7.5C0 9.2 .7 10 1.8 10C2.9 10 3.6 9.2 4 7.5M4 4V10'],
  w: [6, 'M0 4L1.5 10L3 5L4.5 10L6 4'], x: [3.8, 'M0 4L3.8 10M3.8 4L0 10'], y: [4.2, 'M0 4L2.2 9.8M4.2 4L1.6 12.6'], z: [3.6, 'M0 4H3.6L0 10H3.6'],
  2: [4.8, 'M.2 2.6C.2 1 1.2 0 2.5 0C3.8 0 4.7 1 4.7 2.5C4.7 4.8 .8 6.8 0 10H4.8'], '&': [5.6, 'M5.6 10L1.2 3.2C.5 1.5 1.3 0 2.7 0C4 0 4.5 1.5 3.7 2.8C3 4 .2 5 .2 7.5C.2 9 1.2 10 2.5 10C4.2 10 5.2 8.2 5.5 6'], '.': [0, 'M0 9.8V9.9'], "'": [0, 'M0 0V2'],
};
for (const [u, o, a, b] of [['Ä', 'A', 1.6, 4.4], ['Ö', 'O', 1.7, 4.3], ['Ü', 'U', 1.4, 3.8]]) ABC[u] = [ABC[o][0], `${ABC[o][1]}M${a} -2.4V-2.3M${b} -2.4V-2.3`];
for (const [u, o, a, b] of [['ä', 'a', 1, 3.2], ['ö', 'o', 1.1, 3.3], ['ü', 'u', 1, 3]]) ABC[u] = [ABC[o][0], `${ABC[o][1]}M${a} 1.2V1.3M${b} 1.2V1.3`];

const GROUPS = {
  g: 'supermarket convenience grocery deli food health_food organic greengrocer wholesale frozen_food beverages alcohol wine department_store general variety_store discount kiosk',
  d: 'chemist cosmetics perfumery beauty department_store variety_store', h: 'doityourself hardware garden_centre trade building_materials agrarian florist paint tiles flooring',
  e: 'electronics computer mobile_phone hifi appliance telecommunication', f: 'furniture interior_decoration kitchen bed houseware department_store carpet lighting', c: 'clothes shoes fashion sports outdoor department_store boutique underwear baby_goods bag',
  v: 'variety_store general department_store discount gift stationery houseware interior_decoration clothes', p: 'pet pet_food aquatics', b: 'beverages alcohol wine', k: 'books stationery toys games gift music video_games baby_goods', o: 'optician hearing_aids', t: 'coffee tea gift department_store',
};
const R = '#ff3b4e', Y = '#ffe11a', B = '#3fa2ff', G = '#4be36a', O = '#ff8a1f', W = '#f4f6fb', C = '#35e6f2', P = '#ff5fc4';
// Kennung: [Zeilen (/ trennt), kurz (kleine Symbole), Warengruppen, Namen, Neon Schrift, Neon Rahmen, Standard Fläche, Standard Schrift]
// Namen: So beginnt der Name oder die Marke; ein * davor: darf auch mitten im Namen stehen. Farben je Zeile mit | getrennt
const LIST = {
  rewe: ['REWE', 'R', 'g', '*rewe', R, R, '#cc071e', '#fff'],
  edeka: ['EDEKA', 'E', 'g', '*edeka|e center|e neukauf|e aktiv markt|e aktiv|e xpress|e express|e reichelt|nah und gut|nah gut', Y, B, '#1b5fae', '#ffe11a'],
  aldinord: ['ALDI', 'A', 'g', 'aldi nord', B, R, '#0a2a78', '#fff'], aldisued: ['ALDI', 'A', 'g', 'aldi sud', B, O, '#0a1f5c', '#fff'], aldi: ['ALDI', 'A', 'g', '*aldi', B, O, '#0a1f5c', '#fff'],
  lidl: ['LIDL', 'L', 'g', '*lidl', B, Y, '#0050aa', '#ffe11a'], penny: ['PENNY', 'P', 'g', '*penny markt|penny', R, Y, '#cd1719', '#fff'], netto: ['NETTO', 'N', 'g', 'netto', Y, R, '#ffe11a', '#d3001c'],
  kaufland: ['KAUF/LAND', 'K', 'g', '*kaufland', R, W, '#e10915', '#fff'], norma: ['NORMA', 'N', 'g', 'norma', O, R, '#d6101b', '#ffd23f'], tegut: ['tegut', 't', 'g', '*tegut', O, O, '#e8620c', '#fff'], hit: ['HIT', 'HIT', 'g', 'hit', R, W, '#e2001a', '#fff'],
  globusbau: ['GLO/BUS', 'G', 'h', 'globus', G, O, '#0a7d33', '#fff'], globus: ['GLO/BUS', 'G', 'g', 'globus', G, O, '#0a7d33', '#fff'], marktkauf: ['MARKT/KAUF', 'M', 'g', '*marktkauf', R, Y, '#d8121b', '#fff'], famila: ['famila', 'f', 'g', '*famila', B, R, '#0a4ea2', '#fff'],
  combi: ['combi', 'c', 'g', 'combi', R, R, '#d8121b', '#fff'], nahkauf: ['nah/kauf', 'n', 'g', '*nahkauf', R, W, '#b5121b', '#fff'], np: ['NP', 'NP', 'g', 'np', R, B, '#0a4ea2', '#fff'], diska: ['diska', 'd', 'g', 'diska', Y, R, '#d8121b', '#ffe11a'],
  alnatura: ['Alna/tura', 'A', 'g', '*alnatura', G, G, '#5a8f00', '#fff'], denns: ["denn's", 'd', 'g', 'denns|denn s|dennree', G, Y, '#3c7d22', '#fff'], biocompany: ['BIO/CO', 'BC', 'g', '*bio company', G, G, '#4a8a1e', '#fff'], basicbio: ['basic', 'b', 'g', 'basic', O, G, '#e06a00', '#fff'],
  ebl: ['ebl', 'ebl', 'g', 'ebl', G, O, '#3c7d22', '#fff'], vollcorner: ['VOLL/CORNER', 'VC', 'g', '*vollcorner', G, Y, '#3c7d22', '#fff'], reformhaus: ['REFORM/HAUS', 'R', 'g', '*reformhaus', G, W, '#00713c', '#fff'],
  metro: ['METRO', 'M', 'g', 'metro', Y, B, '#003b7e', '#ffe11a'], selgros: ['SEL/GROS', 'S', 'g', '*selgros', R, W, '#c4121b', '#fff'], hamberger: ['HAM/BERGER', 'H', 'g', 'hamberger', R, Y, '#b5121b', '#fff'], feneberg: ['FENE/BERG', 'F', 'g', '*feneberg', R, G, '#c4121b', '#fff'], vmarkt: ['V', 'V', 'g', 'v markt', R, Y, '#d8121b', '#fff'],
  wasgau: ['WAS/GAU', 'W', 'g', '*wasgau', R, G, '#c4121b', '#fff'], mixmarkt: ['MIX/MARKT', 'MX', 'g', '*mix markt', G, R, '#0a7d33', '#fff'], treff3000: ['TREFF', 'T', 'g', 'treff 3000', R, Y, '#d8121b', '#ffe11a'], cap: ['CAP', 'CAP', 'g', 'cap markt|cap', R, B, '#0a4ea2', '#fff'], konsum: ['KON/SUM', 'K', 'g', 'konsum', R, W, '#c4121b', '#fff'],
  jawoll: ['JA/WOLL', 'J', 'gvh', 'jawoll', R, Y, '#d8121b', '#ffe11a'], bofrost: ['bofrost', 'b', 'g', 'bofrost', B, W, '#0a4ea2', '#fff'], eismann: ['EIS/MANN', 'E', 'g', 'eismann', B, R, '#0a4ea2', '#fff'], spar: ['SPAR', 'S', 'g', 'spar|eurospar|interspar', G, R, '#00713c', '#fff'], billa: ['BILLA', 'B', 'g', 'billa', Y, R, '#ffdf00', '#d3001c'], hofer: ['HOFER', 'H', 'g', 'hofer', B, O, '#0a1f5c', '#fff'],
  migros: ['MI/GROS', 'M', 'g', 'migros', O, O, '#ff6600', '#fff'], coop: ['coop', 'c', 'g', 'coop', O, W, '#e3510b', '#fff'], carrefour: ['CARRE/FOUR', 'C', 'g', 'carrefour', B, R, '#0a4ea2', '#fff'], albertheijn: ['ah', 'ah', 'g', 'albert heijn', C, C, '#0091d0', '#fff'], jumbo: ['JUMBO', 'J', 'g', 'jumbo', Y, Y, '#ffc20e', '#111'],
  hoffmann: ['HOFF/MANN', 'H', 'gb', '*getranke hoffmann', B, O, '#0a4ea2', '#fff'], trinkgut: ['trink/gut', 'tg', 'gb', '*trinkgut', O, B, '#ef7d00', '#fff'], orterer: ['ORTE/RER', 'O', 'gb', '*orterer', R, Y, '#b5121b', '#fff'], fristo: ['fristo', 'f', 'gb', 'fristo', R, Y, '#d8121b', '#fff'], dursty: ['DUR/STY', 'D', 'gb', 'dursty', B, Y, '#0a4ea2', '#ffe11a'],
  dm: ['dm', 'dm', 'dg', 'dm drogerie markt|dm drogeriemarkt|dm', B, Y, '#1c2f7d', '#fff'], rossmann: ['ROSS/MANN', 'R', 'dg', '*rossmann', R, W, '#c3002d', '#fff'], muller: ['Müller', 'M', 'd', 'muller', O, O, '#ee7203', '#fff'], budni: ['budni', 'b', 'dg', 'budni|budnikowsky', B, R, '#1c3f94', '#fff'], douglas: ['DOUG/LAS', 'D', 'd', '*douglas', C, C, '#101820', '#9fe8d5'],
  obi: ['OBI', 'OBI', 'h', 'obi', O, O, '#ff7a00', '#fff'], bauhaus: ['BAU/HAUS', 'B', 'h', 'bauhaus', R, W, '#d3001c', '#fff'], hornbach: ['HORN/BACH', 'H', 'h', '*hornbach', O, Y, '#f57c00', '#fff'], toom: ['toom', 't', 'h', '*toom', R, W, '#d8121b', '#fff'], hagebau: ['hage/bau', 'h', 'h', '*hagebau|*hagebaumarkt', R, B, '#c4121b', '#fff'], hellweg: ['HELL/WEG', 'H', 'h', '*hellweg', B, Y, '#0a4ea2', '#ffe11a'],
  raiffeisen: ['RAIFF/EISEN', 'R', 'hg', '*raiffeisen markt|raiffeisen', G, Y, '#00713c', '#ffe11a'], dehner: ['DEH/NER', 'D', 'hp', '*dehner', G, W, '#00713c', '#fff'], koelle: ['KÖL/LE', 'K', 'h', 'pflanzen kolle', G, R, '#3c7d22', '#fff'], sonderpreis: ['SONDER/PREIS', 'S', 'h', '*sonderpreis baumarkt', Y, R, '#d8121b', '#ffe11a'],
  mediamarkt: ['MEDIA/MARKT', 'M', 'e', '*media markt|*mediamarkt', R, R, '#df0000', '#fff'], saturn: ['SATURN', 'S', 'e', 'saturn', O, B, '#ef7d00', '#0a1f5c'], expert: ['expert', 'e', 'e', 'expert', O, R, '#e64415', '#fff'], euronics: ['EURO/NICS', 'E', 'e', '*euronics', Y, B, '#0a3a86', '#ffe11a'], telekom: ['TELE/KOM', 'T', 'e', 'telekom', P, P, '#d6006c', '#fff'], vodafone: ['VODA/FONE', 'V', 'e', 'vodafone', R, R, '#d80000', '#fff'], o2: ['O2', 'O2', 'e', 'o2', B, B, '#0a3fae', '#fff'],
  ikea: ['IKEA', 'I', 'f', 'ikea', Y, B, '#0058a3', '#ffdb00'], jysk: ['JYSK', 'J', 'f', 'jysk|danisches bettenlager', B, W, '#143c8a', '#fff'], roller: ['ROL/LER', 'R', 'f', 'roller', R, W, '#d8121b', '#fff'], poco: ['POCO', 'P', 'f', 'poco', R, Y, '#ffdd00', '#d3001c'], xxxlutz: ['XXX/LUTZ', 'XXX', 'f', '*xxxlutz', R, R, '#d8121b', '#fff'], hoffner: ['HÖFF/NER', 'H', 'f', '*hoffner', R, Y, '#c4121b', '#fff'], segmuller: ['SEG/MÜLLER', 'S', 'f', '*segmuller', R, W, '#c4121b', '#fff'],
  porta: ['porta', 'p', 'f', 'porta', R, B, '#c4121b', '#fff'], momax: ['mömax', 'm', 'f', 'momax', P, W, '#d6006c', '#fff'], boss: ['BOSS', 'B', 'f', 'sb mobel boss|mobel boss', Y, R, '#d8121b', '#ffe11a'], depot: ['DEPOT', 'D', 'fv', 'depot', W, W, '#2a2f38', '#fff'],
  action: ['AC/TION', 'A', 'v', 'action', B, W, '#0a5bb5', '#fff'], tedi: ['TEDi', 'T', 'v', 'tedi', Y, B, '#ffe11a', '#0a4ea2'], woolworth: ['WOOL/WORTH', 'W', 'v', '*woolworth', R, R, '#d8121b', '#fff'], kodi: ['KODi', 'K', 'v', 'kodi', R, Y, '#d8121b', '#ffe11a'], macgeiz: ['MÄC/GEIZ', 'M', 'v', 'mac geiz', Y, R, '#d8121b', '#ffe11a'], philipps: ['TP', 'TP', 'vh', '*thomas philipps', R, Y, '#d8121b', '#ffe11a'],
  euroshop: ['EURO/SHOP', 'E', 'v', 'euroshop|euro shop', Y, B, '#0a4ea2', '#ffe11a'], pepco: ['PEPCO', 'P', 'vc', 'pepco', B, R, '#0a4ea2', '#fff'], nanunana: ['NANU/NANA', 'N', 'vf', 'nanu nana', O, P, '#e06a00', '#fff'], tchibo: ['Tchibo', 'T', 'tgv', '*tchibo', Y, B, '#12294f', '#f3c55b'], flyingtiger: ['TIGER', 'T', 'v', 'flying tiger|tiger', W, W, '#1c1f26', '#fff'],
  galeria: ['GALE/RIA', 'G', 'dcfv', '*galeria', G, G, '#007a45', '#fff'], kik: ['KiK', 'KiK', 'cv', 'kik', R, W, '#d8121b', '#fff'], nkd: ['NKD', 'NKD', 'c', 'nkd', R, B, '#c4121b', '#fff'], takko: ['takko', 't', 'c', 'takko', R, W, '#d8121b', '#fff'], ca: ['C&A', 'C&A', 'c', 'c a|c und a', B, R, '#0a3a86', '#fff'], hm: ['H&M', 'H&M', 'c', 'h m|h und m', R, R, '#d0021b', '#fff'],
  deichmann: ['DEICH/MANN', 'D', 'c', '*deichmann', G, W, '#00713c', '#fff'], primark: ['PRI/MARK', 'P', 'c', 'primark', C, C, '#0091b3', '#fff'], zara: ['ZARA', 'Z', 'c', 'zara', W, W, '#1c1f26', '#fff'], tkmaxx: ['TK/MAXX', 'TK', 'c', 'tk maxx', R, W, '#c4121b', '#fff'], newyorker: ['NEW/YORKER', 'NY', 'c', 'new yorker', W, R, '#1c1f26', '#fff'], pundc: ['P&C', 'P&C', 'c', 'peek cloppenburg|peek und cloppenburg|p c', W, W, '#1c1f26', '#fff'],
  ernstings: ['ERNS/TINGS', 'E', 'c', 'ernsting s|ernstings', R, B, '#c4121b', '#fff'], decathlon: ['DECA/THLON', 'D', 'c', '*decathlon', B, B, '#3643ba', '#fff'], intersport: ['INTER/SPORT', 'I', 'c', '*intersport', B, R, '#0a3a86', '#fff'], snipes: ['SNIPES', 'S', 'c', 'snipes', O, W, '#e06a00', '#fff'],
  fressnapf: ['FRESS/NAPF', 'F', 'p', '*fressnapf', G, R, '#4a9a1e', '#fff'], futterhaus: ['FUTTER/HAUS', 'F', 'p', '*futterhaus', Y, R, '#d8121b', '#ffe11a'], zooco: ['ZOO/&Co.', 'Z', 'ph', 'zoo co|zoo und co', B, G, '#0a5bb5', '#fff'],
  thalia: ['Thalia', 'T', 'k', '*thalia', G, W, '#00594a', '#fff'], hugendubel: ['HUGEN/DUBEL', 'H', 'k', '*hugendubel', R, W, '#b5121b', '#fff'], smyths: ['SMY/THS', 'S', 'k', 'smyths', B, Y, '#0a4ea2', '#ffe11a'], mcpaper: ['MC/PAPER', 'MC', 'k', 'mcpaper|mc paper', R, Y, '#d8121b', '#fff'],
  fielmann: ['FIEL/MANN', 'F', 'o', '*fielmann', G, Y, '#00713c', '#fff'], apollo: ['APOLLO', 'A', 'o', 'apollo', B, C, '#0a4ea2', '#fff'],
};
const BRANDS = new Map(Object.entries(LIST).map(([k, v]) => [k, { t: v[0].split('/'), s: v[1], c: v[4], b: v[5], bg: v[6], fg: v[7], shops: new Set([...v[2]].flatMap((g) => GROUPS[g].split(' '))) }]));
// Suche: erstes Wort eines Namens → mögliche Ketten (die Reihenfolge der Liste zählt)
const FIRST = new Map(), WORDS = [];
for (const [k, v] of Object.entries(LIST)) for (let a of v[3].split('|')) {
  const any = a.startsWith('*'); if (any) { a = a.slice(1); WORDS.push([a, k]); }
  const w = a.split(' ')[0]; if (!FIRST.has(w)) FIRST.set(w, []); FIRST.get(w).push([a, k]);
}
const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
const has = (text, a) => text === a || text.startsWith(a + ' ');

// Symbolname eines Schilds: 'brand:rewe|shopping-cart' – hinter dem Strich das normale Symbol, falls die Ladenlogos ausgeschaltet sind
const idOf = (g) => g.slice(6).split('|')[0];
export const isBrand = (g) => typeof g === 'string' && g.startsWith('brand:') && BRANDS.has(idOf(g));
let shown = true;
/** Ladenlogos ein- oder ausschalten (Einstellungen). true = es hat sich etwas geändert */
export function setLogos(on) { const was = shown; shown = !!on; return was !== shown; }
/** Welches Symbol wird wirklich gezeichnet? */
export const shownGlyph = (g) => (shown || !isBrand(g) ? g : g.split('|')[1] || 'shopping-bag');
/** Gleiches Bild = gleicher Text: REWE und REWE Getränkemarkt zeigen dasselbe Schild und werden zusammengelegt */
export const sameGlyph = (g) => (shown && isBrand(g) ? `brand:${idOf(g)}` : shownGlyph(g));
/** Zu welcher Kette gehört der Laden? 'brand:rewe' oder ''. Nur bei passender Ladenart (die Bäckerei Müller ist keine Drogerie) */
export function brandOf(t) {
  const shop = t?.shop; if (!shop || shop === 'vacant') return '';
  for (const raw of [t.brand, t.name]) {
    if (!raw) continue; const n = plain(raw); if (!n) continue;
    for (const [a, k] of FIRST.get(n.split(' ')[0]) || []) if (has(n, a) && fits(k, shop, n, a)) return 'brand:' + k;
    const pad = ` ${n} `; for (const [a, k] of WORDS) if (pad.includes(` ${a} `) && BRANDS.get(k).shops.has(shop)) return 'brand:' + k;
  }
  return '';
}
// Ohne genaue Ladenart (shop=yes) nur, wenn der Name eindeutig ist
const fits = (k, shop, n, a) => (shop === 'yes' ? n === a : BRANDS.get(k).shops.has(shop));

const memo = new Map();
/** Buchstaben einer Beschriftung in einen Rahmen einpassen → je Zeile [Path2D, Breite einer Einheit] */
function lettering(lines, W0, H0, gap) {
  const rows = lines.map((s) => {
    const l = []; let x = 0, low = 10, top = /[A-ZÄÖÜbdfhklit2&'äöü]/.test(s) ? 0 : 4; for (const ch of s) { const g = ABC[ch]; if (!g) continue; l.push([g[1], x]); x += g[0] + 2.4; if (/[gpy]/.test(ch)) low = 13; if (/[ÄÖÜ]/.test(ch)) top = -2.4; }
    return { l, w: Math.max(1, x - 2.4), top, h: low - top };
  });
  const rh = (H0 - gap * (rows.length - 1)) / rows.length, sx = Math.min(...rows.map((r) => W0 / r.w));
  return rows.map((r, i) => {
    // Lange Namen schmaler, aber nicht flacher: höchstens doppelt so hoch wie breit gestaucht; kurze nicht über die Zeile hinaus
    const kx = Math.min(sx * (rows.length > 1 ? Math.min(1.25, W0 / r.w / sx) : 1), rh / r.h * 1.15), ky = Math.min(rh / r.h, kx * 2), p = new Path2D(), x0 = -r.w * kx / 2, y0 = -H0 / 2 + i * (rh + gap) + (rh - r.h * ky) / 2 - r.top * ky;
    for (const [d, x] of r.l) p.addPath(new Path2D(d), new DOMMatrix([kx, 0, 0, ky, x0 + x * kx, y0])); return [p, kx];
  });
}
/** Schild zeichnen: g = Canvas-Kontext, shape(pad) = Plakette des Neon-Designs */
export function drawBrand(glyph, size, px, { neon, dpr, ring, mark, plate, plateColor }) {
  const b = BRANDS.get(idOf(glyph)), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = px;
  const small = size < 20, lines = small ? [b.s] : b.t, id = `${idOf(glyph)}|${small}`, pad = (neon ? (small ? 1.4 : 2) : small ? 1.2 : 1.8) * dpr, s = px - 2 * pad;
  let L = memo.get(id); if (!L) { L = lettering(lines, small ? 70 : 73, lines.length > 1 ? 62 : 56, 11); memo.set(id, L); }
  const cols = (x) => x.split('|'), k = s / 100;
  g.lineJoin = 'round'; g.lineCap = 'round';
  if (neon) {
    const sh = plate(pad, pad, s); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 2 * dpr; g.fillStyle = plateColor; g.fill(sh);
    const rim = ring === 'mark' ? mark : ring || b.b; g.shadowColor = rim; g.shadowBlur = (small ? 2 : 4) * dpr; g.lineWidth = (ring === 'mark' ? 2.6 : small ? 1.2 : 1.7) * dpr; g.strokeStyle = rim; g.stroke(sh);
  } else {
    const r = s * 0.26; g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 3 * dpr; g.shadowOffsetY = dpr; g.beginPath(); if (g.roundRect) g.roundRect(pad, pad, s, s, r); else g.rect(pad, pad, s, s); g.fillStyle = b.bg; g.fill();
    g.shadowColor = 'transparent'; g.lineWidth = (ring === 'mark' ? 3.2 : small ? 1.1 : 1.6) * dpr; g.strokeStyle = ring === 'mark' ? '#facc15' : ring || 'rgba(255,255,255,.95)'; g.stroke();
  }
  g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0; g.save(); g.translate(px / 2, px / 2); g.scale(k, k);
  L.forEach(([p, w], i) => {
    const pen = small ? Math.min(12, Math.max(8, w * 2.4)) : Math.min(8.6, Math.max(4.6, w * 2.15));   // Strichstärke passend zur Breite der Buchstaben, sonst laufen sie zu
    const col = cols(neon ? b.c : b.fg)[i] || cols(neon ? b.c : b.fg)[0]; g.strokeStyle = col; g.lineWidth = pen;
    if (neon && !small) { g.shadowColor = col; g.shadowBlur = 2.6 * dpr; } g.stroke(p); g.shadowColor = 'transparent';
    if (neon && size >= 26) { g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = pen * 0.34; g.stroke(p); }   // heller Kern wie bei einer Leuchtröhre
  });
  g.restore(); return c;
}
export const brandKeys = () => [...BRANDS.keys()];
