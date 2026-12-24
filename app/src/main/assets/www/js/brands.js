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
  v: [4, 'M0 4L2 10L4 4'], j: [1.6, 'M1.6 4V11.4C1.6 12.6 1 13 0 12.8M1.6 1.2V1.3'], '!': [0, 'M0 0V6.6M0 9.8V9.9'], 1: [2.4, 'M0 2L2.4 0V10'], 3: [4.8, 'M.2 1.8C.6 .6 1.4 0 2.4 0C3.8 0 4.6 .9 4.6 2.4C4.6 4 3.6 4.8 2 4.8C3.8 4.8 4.8 5.8 4.8 7.4C4.8 9 3.8 10 2.4 10C1.2 10 .3 9.4 0 8.2'],
  4: [4.8, 'M3.6 10V0L0 7H4.8'], 6: [4.8, 'M4.4 1C3.9 .3 3.3 0 2.7 0C1 0 0 2.4 0 6C0 8.6 .9 10 2.4 10S4.8 8.8 4.8 7C4.8 5.2 3.9 4.2 2.5 4.2S0 5.4 0 7'], 8: [4.6, 'M2.3 4.6C1.1 4.6 .4 3.6 .4 2.3S1.1 0 2.3 0S4.2 1 4.2 2.3S3.5 4.6 2.3 4.6C.9 4.6 0 5.8 0 7.3S.9 10 2.3 10S4.6 8.8 4.6 7.3S3.7 4.6 2.3 4.6Z'],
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
  // Tankstellen, Restaurants und Imbisse, Bäckereien (die ersten beiden stehen in der Karte unter „amenity“)
  T: 'fuel', F: 'fast_food restaurant cafe ice_cream food_court', Y: 'bakery pastry confectionery cafe fast_food coffee',
};
const R = '#ff3b4e', Y = '#ffe11a', B = '#3fa2ff', G = '#4be36a', O = '#ff8a1f', W = '#f4f6fb', C = '#35e6f2', P = '#ff5fc4';
// Kennung: [Zeilen (/ trennt), Warengruppen, Namen, Neon Schrift, Neon Rahmen, Standard Fläche, Standard Schrift]
// Namen: So beginnt der Name oder die Marke; ein * davor: darf auch mitten im Namen stehen. Farben je Zeile mit | getrennt
const LIST = {
  rewe: ['REWE', 'g', '*rewe', R, R, '#cc071e', '#fff'],
  edeka: ['EDEKA', 'gT', '*edeka|e center|e neukauf|e aktiv markt|e aktiv|e xpress|e express|e reichelt|nah und gut|nah gut', Y, B, '#1b5fae', '#ffe11a'],
  aldinord: ['ALDI', 'g', 'aldi nord', B, R, '#0a2a78', '#fff'], aldisued: ['ALDI', 'g', 'aldi sud', B, O, '#0a1f5c', '#fff'], aldi: ['ALDI', 'g', '*aldi', B, O, '#0a1f5c', '#fff'],
  lidl: ['LIDL', 'g', '*lidl', B, Y, '#0050aa', '#ffe11a'], penny: ['PENNY', 'g', '*penny markt|penny', R, Y, '#cd1719', '#fff'], netto: ['NETTO', 'g', 'netto', Y, R, '#ffe11a', '#d3001c'],
  kaufland: ['KAUF/LAND', 'gT', '*kaufland', R, W, '#e10915', '#fff'], norma: ['NORMA', 'g', 'norma', O, R, '#d6101b', '#ffd23f'], tegut: ['tegut', 'g', '*tegut', O, O, '#e8620c', '#fff'], hit: ['HIT', 'g', 'hit', R, W, '#e2001a', '#fff'],
  globusbau: ['GLO/BUS', 'h', 'globus', G, O, '#0a7d33', '#fff'], globus: ['GLO/BUS', 'gT', 'globus', G, O, '#0a7d33', '#fff'], marktkauf: ['MARKT/KAUF', 'gT', '*marktkauf', R, Y, '#d8121b', '#fff'], famila: ['famila', 'gT', '*famila', B, R, '#0a4ea2', '#fff'],
  combi: ['combi', 'g', 'combi', R, R, '#d8121b', '#fff'], nahkauf: ['nah/kauf', 'g', '*nahkauf', R, W, '#b5121b', '#fff'], np: ['NP', 'g', 'np', R, B, '#0a4ea2', '#fff'], diska: ['diska', 'g', 'diska', Y, R, '#d8121b', '#ffe11a'],
  alnatura: ['Alna/tura', 'g', '*alnatura', G, G, '#5a8f00', '#fff'], denns: ["denn's", 'g', 'denns|denn s|dennree', G, Y, '#3c7d22', '#fff'], biocompany: ['BIO/CO', 'g', '*bio company', G, G, '#4a8a1e', '#fff'], basicbio: ['basic', 'g', 'basic', O, G, '#e06a00', '#fff'],
  ebl: ['ebl', 'g', 'ebl', G, O, '#3c7d22', '#fff'], vollcorner: ['VOLL/CORNER', 'g', '*vollcorner', G, Y, '#3c7d22', '#fff'], reformhaus: ['REFORM/HAUS', 'g', '*reformhaus', G, W, '#00713c', '#fff'],
  metro: ['METRO', 'g', 'metro', Y, B, '#003b7e', '#ffe11a'], selgros: ['SEL/GROS', 'g', '*selgros', R, W, '#c4121b', '#fff'], hamberger: ['HAM/BERGER', 'g', 'hamberger', R, Y, '#b5121b', '#fff'], feneberg: ['FENE/BERG', 'g', '*feneberg', R, G, '#c4121b', '#fff'], vmarkt: ['V', 'gT', 'v markt', R, Y, '#d8121b', '#fff'],
  wasgau: ['WAS/GAU', 'g', '*wasgau', R, G, '#c4121b', '#fff'], mixmarkt: ['MIX/MARKT', 'g', '*mix markt', G, R, '#0a7d33', '#fff'], treff3000: ['TREFF', 'g', 'treff 3000', R, Y, '#d8121b', '#ffe11a'], cap: ['CAP', 'g', 'cap markt|cap', R, B, '#0a4ea2', '#fff'], konsum: ['KON/SUM', 'g', 'konsum', R, W, '#c4121b', '#fff'],
  jawoll: ['JA/WOLL', 'gvh', 'jawoll', R, Y, '#d8121b', '#ffe11a'], bofrost: ['bofrost', 'g', 'bofrost', B, W, '#0a4ea2', '#fff'], eismann: ['EIS/MANN', 'g', 'eismann', B, R, '#0a4ea2', '#fff'], spar: ['SPAR', 'g', 'spar|eurospar|interspar', G, R, '#00713c', '#fff'], billa: ['BILLA', 'g', 'billa', Y, R, '#ffdf00', '#d3001c'], hofer: ['HOFER', 'g', 'hofer', B, O, '#0a1f5c', '#fff'],
  migros: ['MI/GROS', 'g', 'migros', O, O, '#ff6600', '#fff'], coop: ['coop', 'g', 'coop', O, W, '#e3510b', '#fff'], carrefour: ['CARRE/FOUR', 'g', 'carrefour', B, R, '#0a4ea2', '#fff'], albertheijn: ['ah', 'g', 'albert heijn', C, C, '#0091d0', '#fff'], jumbo: ['JUMBO', 'g', 'jumbo', Y, Y, '#ffc20e', '#111'],
  hoffmann: ['HOFF/MANN', 'gb', '*getranke hoffmann', B, O, '#0a4ea2', '#fff'], trinkgut: ['trink/gut', 'gb', '*trinkgut', O, B, '#ef7d00', '#fff'], orterer: ['ORTE/RER', 'gb', '*orterer', R, Y, '#b5121b', '#fff'], fristo: ['fristo', 'gb', 'fristo', R, Y, '#d8121b', '#fff'], dursty: ['DUR/STY', 'gb', 'dursty', B, Y, '#0a4ea2', '#ffe11a'],
  dm: ['dm', 'dg', 'dm drogerie markt|dm drogeriemarkt|dm', B, Y, '#1c2f7d', '#fff'], rossmann: ['ROSS/MANN', 'dg', '*rossmann', R, W, '#c3002d', '#fff'], muller: ['Müller', 'd', 'muller', O, O, '#ee7203', '#fff'], budni: ['budni', 'dg', 'budni|budnikowsky', B, R, '#1c3f94', '#fff'], douglas: ['DOUG/LAS', 'd', '*douglas', C, C, '#101820', '#9fe8d5'],
  obi: ['OBI', 'h', 'obi', O, O, '#ff7a00', '#fff'], bauhaus: ['BAU/HAUS', 'h', 'bauhaus', R, W, '#d3001c', '#fff'], hornbach: ['HORN/BACH', 'h', '*hornbach', O, Y, '#f57c00', '#fff'], toom: ['toom', 'h', '*toom', R, W, '#d8121b', '#fff'], hagebau: ['hage/bau', 'h', '*hagebau|*hagebaumarkt', R, B, '#c4121b', '#fff'], hellweg: ['HELL/WEG', 'h', '*hellweg', B, Y, '#0a4ea2', '#ffe11a'],
  raiffeisen: ['RAIFF/EISEN', 'hgT', '*raiffeisen markt|raiffeisen', G, Y, '#00713c', '#ffe11a'], dehner: ['DEH/NER', 'hp', '*dehner', G, W, '#00713c', '#fff'], koelle: ['KÖL/LE', 'h', 'pflanzen kolle', G, R, '#3c7d22', '#fff'], sonderpreis: ['SONDER/PREIS', 'h', '*sonderpreis baumarkt', Y, R, '#d8121b', '#ffe11a'],
  mediamarkt: ['MEDIA/MARKT', 'e', '*media markt|*mediamarkt', R, R, '#df0000', '#fff'], saturn: ['SATURN', 'e', 'saturn', O, B, '#ef7d00', '#0a1f5c'], expert: ['expert', 'e', 'expert', O, R, '#e64415', '#fff'], euronics: ['EURO/NICS', 'e', '*euronics', Y, B, '#0a3a86', '#ffe11a'], telekom: ['TELE/KOM', 'e', 'telekom', P, P, '#d6006c', '#fff'], vodafone: ['VODA/FONE', 'e', 'vodafone', R, R, '#d80000', '#fff'], o2: ['O2', 'e', 'o2', B, B, '#0a3fae', '#fff'],
  ikea: ['IKEA', 'fF', 'ikea', Y, B, '#0058a3', '#ffdb00'], jysk: ['JYSK', 'f', 'jysk|danisches bettenlager', B, W, '#143c8a', '#fff'], roller: ['ROL/LER', 'f', 'roller', R, W, '#d8121b', '#fff'], poco: ['POCO', 'f', 'poco', R, Y, '#ffdd00', '#d3001c'], xxxlutz: ['XXX/LUTZ', 'f', '*xxxlutz', R, R, '#d8121b', '#fff'], hoffner: ['HÖFF/NER', 'f', '*hoffner', R, Y, '#c4121b', '#fff'], segmuller: ['SEG/MÜLLER', 'f', '*segmuller', R, W, '#c4121b', '#fff'],
  porta: ['porta', 'f', 'porta', R, B, '#c4121b', '#fff'], momax: ['mömax', 'f', 'momax', P, W, '#d6006c', '#fff'], boss: ['BOSS', 'f', 'sb mobel boss|mobel boss', Y, R, '#d8121b', '#ffe11a'], depot: ['DEPOT', 'fv', 'depot', W, W, '#2a2f38', '#fff'],
  action: ['AC/TION', 'v', 'action', B, W, '#0a5bb5', '#fff'], tedi: ['TEDi', 'v', 'tedi', Y, B, '#ffe11a', '#0a4ea2'], woolworth: ['WOOL/WORTH', 'v', '*woolworth', R, R, '#d8121b', '#fff'], kodi: ['KODi', 'v', 'kodi', R, Y, '#d8121b', '#ffe11a'], macgeiz: ['MÄC/GEIZ', 'v', 'mac geiz', Y, R, '#d8121b', '#ffe11a'], philipps: ['TP', 'vh', '*thomas philipps', R, Y, '#d8121b', '#ffe11a'],
  euroshop: ['EURO/SHOP', 'v', 'euroshop|euro shop', Y, B, '#0a4ea2', '#ffe11a'], pepco: ['PEPCO', 'vc', 'pepco', B, R, '#0a4ea2', '#fff'], nanunana: ['NANU/NANA', 'vf', 'nanu nana', O, P, '#e06a00', '#fff'], tchibo: ['Tchibo', 'tgvF', '*tchibo', Y, B, '#12294f', '#f3c55b'], flyingtiger: ['TIGER', 'v', 'flying tiger|tiger', W, W, '#1c1f26', '#fff'],
  galeria: ['GALE/RIA', 'dcfv', '*galeria', G, G, '#007a45', '#fff'], kik: ['KiK', 'cv', 'kik', R, W, '#d8121b', '#fff'], nkd: ['NKD', 'c', 'nkd', R, B, '#c4121b', '#fff'], takko: ['takko', 'c', 'takko', R, W, '#d8121b', '#fff'], ca: ['C&A', 'c', 'c a|c und a', B, R, '#0a3a86', '#fff'], hm: ['H&M', 'c', 'h m|h und m', R, R, '#d0021b', '#fff'],
  deichmann: ['DEICH/MANN', 'c', '*deichmann', G, W, '#00713c', '#fff'], primark: ['PRI/MARK', 'c', 'primark', C, C, '#0091b3', '#fff'], zara: ['ZARA', 'c', 'zara', W, W, '#1c1f26', '#fff'], tkmaxx: ['TK/MAXX', 'c', 'tk maxx', R, W, '#c4121b', '#fff'], newyorker: ['NEW/YORKER', 'c', 'new yorker', W, R, '#1c1f26', '#fff'], pundc: ['P&C', 'c', 'peek cloppenburg|peek und cloppenburg|p c', W, W, '#1c1f26', '#fff'],
  ernstings: ['ERNS/TINGS', 'c', 'ernsting s|ernstings', R, B, '#c4121b', '#fff'], decathlon: ['DECA/THLON', 'c', '*decathlon', B, B, '#3643ba', '#fff'], intersport: ['INTER/SPORT', 'c', '*intersport', B, R, '#0a3a86', '#fff'], snipes: ['SNIPES', 'c', 'snipes', O, W, '#e06a00', '#fff'],
  fressnapf: ['FRESS/NAPF', 'p', '*fressnapf', G, R, '#4a9a1e', '#fff'], futterhaus: ['FUTTER/HAUS', 'p', '*futterhaus', Y, R, '#d8121b', '#ffe11a'], zooco: ['ZOO/&Co.', 'ph', 'zoo co|zoo und co', B, G, '#0a5bb5', '#fff'],
  thalia: ['Thalia', 'k', '*thalia', G, W, '#00594a', '#fff'], hugendubel: ['HUGEN/DUBEL', 'k', '*hugendubel', R, W, '#b5121b', '#fff'], smyths: ['SMY/THS', 'k', 'smyths', B, Y, '#0a4ea2', '#ffe11a'], mcpaper: ['MC/PAPER', 'k', 'mcpaper|mc paper', R, Y, '#d8121b', '#fff'],
  fielmann: ['FIEL/MANN', 'o', '*fielmann', G, Y, '#00713c', '#fff'], apollo: ['APOLLO', 'o', 'apollo', B, C, '#0a4ea2', '#fff'],
  // Tankstellen
  aral: ['ARAL', 'T', '*aral', B, W, '#0063cb', '#fff'], shell: ['SHELL', 'T', '*shell', Y, R, '#ffd500', '#d3001c'], esso: ['ESSO', 'T', '*esso', R, B, '#1a3f94', '#fff'], total: ['TOTAL', 'T', 'totalenergies|total energies|total', R, B, '#d8121b', '#fff'], circlek: ['CIRCLE/K', 'T', 'circle k', R, O, '#d8121b', '#fff'], jet: ['JET', 'T', 'jet', Y, B, '#ffd500', '#0a3a86'], star: ['star', 'T', 'star', R, W, '#d8121b', '#fff'], orlen: ['ORLEN', 'T', 'orlen', R, W, '#d8121b', '#fff'],
  hem: ['HEM', 'T', 'hem', Y, B, '#0a4ea2', '#ffe11a'], agip: ['AGIP', 'T', 'agip', Y, R, '#ffd500', '#111'], eni: ['eni', 'T', 'eni', Y, R, '#ffd500', '#111'], avia: ['AVIA', 'T', '*avia', R, W, '#d8121b', '#fff'], omv: ['OMV', 'T', 'omv', G, B, '#0a3a86', '#7dea4f'], westfalen: ['WEST/FALEN', 'T', 'westfalen', O, W, '#e8620c', '#fff'], bft: ['bft', 'T', 'bft|freie tankstelle bft', B, R, '#0a4ea2', '#fff'], q1: ['Q1', 'T', 'q1', B, R, '#0a3a86', '#fff'],
  sprint: ['SPRINT', 'T', 'sprint', R, Y, '#d8121b', '#ffe11a'], oil: ['OIL!', 'T', 'oil', R, W, '#d8121b', '#fff'], hoyer: ['HOYER', 'T', 'hoyer', B, R, '#0a4ea2', '#fff'], classic: ['CLASSIC', 'T', 'classic', B, R, '#0a4ea2', '#fff'], team: ['team', 'T', 'team', Y, R, '#ffd500', '#d3001c'], nordoel: ['NORD/OEL', 'T', 'nordoel|nordol', B, Y, '#0a4ea2', '#ffe11a'], tamoil: ['TAM/OIL', 'T', 'tamoil', R, B, '#0a4ea2', '#fff'], sbtank: ['SB', 'T', 'sb tank|sb tankstelle', Y, B, '#0a4ea2', '#ffe11a'],
  elan: ['ELAN', 'T', 'elan', B, R, '#0a4ea2', '#fff'], ed: ['ED', 'T', 'ed', G, Y, '#00713c', '#ffe11a'], markant: ['MARK/ANT', 'T', 'markant', G, W, '#00713c', '#fff'], baywa: ['BayWa', 'Th', 'baywa', G, W, '#00713c', '#fff'], score: ['SCORE', 'T', 'score', R, B, '#0a3a86', '#fff'], allguth: ['ALL/GUTH', 'T', 'allguth', B, Y, '#0a4ea2', '#fff'], gulf: ['GULF', 'T', 'gulf', O, B, '#ef7d00', '#0a1f5c'], bp: ['BP', 'T', 'bp', G, Y, '#00713c', '#ffe11a'], q8: ['Q8', 'T', 'q8', B, Y, '#0a3a86', '#fff'], ok: ['OK', 'T', 'ok', R, W, '#d8121b', '#fff'],
  svg: ['SVG', 'T', 'svg', B, W, '#0a3a86', '#fff'], as24: ['AS24', 'T', 'as 24|as24', G, W, '#0a7d33', '#fff'], texaco: ['TEXACO', 'T', 'texaco', R, W, '#1c1f26', '#fff'], repsol: ['REP/SOL', 'T', 'repsol', O, R, '#e8620c', '#fff'], cepsa: ['CEPSA', 'T', 'cepsa|moeve', R, W, '#d8121b', '#fff'], mol: ['MOL', 'T', 'mol', R, G, '#d8121b', '#fff'], lukoil: ['LUK/OIL', 'T', 'lukoil', R, W, '#d8121b', '#fff'], migrol: ['MI/GROL', 'T', 'migrol', O, B, '#ef7d00', '#0a1f5c'], socar: ['SOCAR', 'T', 'socar', B, R, '#0a4ea2', '#fff'], avanti: ['AVANTI', 'T', 'avanti', Y, B, '#0a4ea2', '#ffe11a'],
  // Fast Food, Cafés und Restaurantketten
  mcdonalds: ['Mc/DONALDS', 'F', '*mcdonald s|*mcdonalds|mc donald s|mc donalds|mccafe', Y, R, '#b5121b', '#ffd500'], burgerking: ['BURGER/KING', 'F', '*burger king', O, R, '#c4121b', '#ffd23f'], subway: ['SUB/WAY', 'F', 'subway', G, Y, '#00713c', '#ffe11a'], kfc: ['KFC', 'F', 'kfc|kentucky fried chicken', R, W, '#b5121b', '#fff'], dominos: ['DO/MINOS', 'F', 'domino s|dominos', B, R, '#0a5bb5', '#fff'], callapizza: ['CALL A/PIZZA', 'F', 'call a pizza', R, G, '#c4121b', '#fff'],
  dunkin: ['DUN/KIN', 'FY', 'dunkin|dunkin donuts', O, P, '#ff6a13', '#fff'], burgermeister: ['BURGER/MEISTER', 'F', 'burgermeister', G, W, '#1f6b3a', '#fff'], pizzamax: ['PIZZA/MAX', 'F', 'pizza max', R, Y, '#c4121b', '#ffe11a'], deandavid: ['dean/david', 'F', 'dean david|dean und david', G, W, '#3c5a34', '#fff'], nordsee: ['NORD/SEE', 'F', 'nordsee', R, B, '#0a3a86', '#fff'], risa: ['RISA', 'F', 'risa chicken|risa', R, Y, '#c4121b', '#ffe11a'], frittenwerk: ['FRITTEN/WERK', 'F', 'frittenwerk', Y, W, '#1c1f26', '#ffd500'],
  fiveguys: ['FIVE/GUYS', 'F', 'five guys', R, W, '#c4121b', '#fff'], burgerme: ['burger/me', 'F', 'burgerme|burger me', G, O, '#2a2f38', '#9be564'], hansimglueck: ['HANS IM/GLÜCK', 'F', 'hans im gluck', G, W, '#3c5a34', '#fff'], peterpane: ['PETER/PANE', 'F', 'peter pane', G, Y, '#1f6b3a', '#fff'], losteria: ["L'OS/TERIA", 'F', 'l osteria|losteria', R, W, '#1c1f26', '#fff'], vapiano: ['VAPI/ANO', 'F', 'vapiano', R, W, '#b5121b', '#fff'], pizzahut: ['PIZZA/HUT', 'F', 'pizza hut', R, Y, '#c4121b', '#fff'], telepizza: ['TELE/PIZZA', 'F', 'telepizza', R, W, '#d8121b', '#fff'],
  smileys: ['SMI/LEYS', 'F', 'smiley s|smileys', Y, R, '#d8121b', '#ffe11a'], freddyfresh: ['FREDDY/FRESH', 'F', 'freddy fresh', G, R, '#0a7d33', '#fff'], tacobell: ['TACO/BELL', 'F', 'taco bell', P, C, '#5b2a86', '#fff'], popeyes: ['POP/EYES', 'F', 'popeyes', O, R, '#e8620c', '#fff'], wienerwald: ['WIENER/WALD', 'F', 'wienerwald', G, Y, '#1f6b3a', '#fff'], kochloeffel: ['KOCH/LÖFFEL', 'F', 'kochloffel', R, Y, '#c4121b', '#ffe11a'], curry36: ['CURRY/36', 'F', 'curry 36', R, Y, '#c4121b', '#fff'], gosch: ['GOSCH', 'F', 'gosch', R, B, '#c4121b', '#fff'], immergruen: ['immer/grün', 'F', 'immergrun', G, G, '#4a8a1e', '#fff'], pommesfreunde: ['POMMES/FREUNDE', 'F', 'pommesfreunde', Y, R, '#ffd500', '#b5121b'],
  starbucks: ['STAR/BUCKS', 'F', '*starbucks', G, W, '#00613f', '#fff'], einstein: ['EIN/STEIN', 'F', 'einstein kaffee', O, W, '#1c1f26', '#fff'], espressohouse: ['ESPRESSO/HOUSE', 'F', 'espresso house', W, R, '#1c1f26', '#fff'], coffeefellows: ['COFFEE/FELLOWS', 'F', 'coffee fellows', O, W, '#5a3a22', '#fff'], costa: ['COSTA', 'F', 'costa|costa coffee', R, W, '#6d1f3a', '#fff'], segafredo: ['SEGA/FREDO', 'F', 'segafredo', R, W, '#c4121b', '#fff'], sanfrancisco: ['SAN FRAN/CISCO', 'F', 'san francisco coffee company', R, W, '#8c1d2c', '#fff'],
  blockhouse: ['BLOCK/HOUSE', 'F', 'block house|jim block', R, W, '#b5121b', '#fff'], maredo: ['MARE/DO', 'F', 'maredo', R, O, '#8c1d2c', '#fff'], alex: ['ALEX', 'F', 'alex', R, W, '#b5121b', '#fff'], extrablatt: ['EXTRA/BLATT', 'F', 'cafe extrablatt|extrablatt', R, Y, '#b5121b', '#fff'], jannys: ['JANNYS', 'F', 'janny s|jannys', C, P, '#0091d0', '#fff'], haagendazs: ['HÄAGEN/DAZS', 'F', 'haagen dazs', O, Y, '#6d1f3a', '#f3c55b'],
  // Bäckereien (nur eindeutige Namen: „Bäckerei Müller“ gibt es hundertfach)
  steinecke: ['STEIN/ECKE', 'Y', '*steinecke', O, Y, '#b5121b', '#fff'], schaefers: ['SCHÄ/FERS', 'Y', 'schafer s|schafers', O, W, '#a8481a', '#fff'], thoben: ['THO/BEN', 'Y', '*thoben', O, R, '#8c1d2c', '#fff'], backwerk: ['BACK/WERK', 'Y', 'backwerk|back werk', G, O, '#4a8a1e', '#fff'], heberer: ['HEBE/RER', 'Y', '*heberer|wiener feinbacker|wiener feinbackerei', R, Y, '#c4121b', '#fff'], ditsch: ['DITSCH', 'Y', 'ditsch|brezelbackerei ditsch', O, R, '#c4121b', '#ffd23f'], feihl: ['FEIHL', 'Y', '*feihl', O, Y, '#a8481a', '#fff'], lecrobag: ['LE CRO/BAG', 'Y', 'le crobag', R, W, '#c4121b', '#fff'],
  kamps: ['KAMPS', 'Y', 'kamps|kamps backstube', O, R, '#c4121b', '#fff'], wiedemann: ['WIEDE/MANN', 'Y', 'backer wiedemann|wiedemann|backerei wiedemann', O, B, '#0a4ea2', '#fff'], maerkischedel: ['EDEL', 'Y', 'markisch edel', O, G, '#a8481a', '#fff'], hofpfisterei: ['HOF/PFISTER', 'Y', '*hofpfisterei', O, G, '#5a3a22', '#f3c55b'], junge: ['JUNGE', 'Y', 'junge|backerei junge|stadtbackerei junge', O, B, '#0a3a86', '#fff'], backfactory: ['BACK/FACTORY', 'Y', 'back factory|backfactory', O, R, '#e8620c', '#fff'], zeitfuerbrot: ['ZEIT FÜR/BROT', 'Y', 'zeit fur brot', W, O, '#1c1f26', '#fff'], lila: ['LILA/BÄCKER', 'Y', 'lila backer|unser heimatbacker', P, P, '#7a2a8a', '#fff'],
  kundu: ['K&U', 'Y', 'k u|k und u', R, Y, '#c4121b', '#fff'], buesch: ['BÜSCH', 'Y', 'backerei busch|busch', O, R, '#c4121b', '#fff'], oebel: ['OEBEL', 'Y', '*oebel', O, R, '#c4121b', '#fff'], merzenich: ['MERZE/NICH', 'Y', '*merzenich', R, Y, '#b5121b', '#fff'], goeken: ['GOE/KEN', 'Y', '*goeken', O, G, '#5a3a22', '#fff'], malzers: ['MAL/ZERS', 'Y', '*malzers|*malzer s', O, Y, '#a8481a', '#fff'], eifler: ['EIF/LER', 'Y', '*eifler', O, R, '#c4121b', '#fff'], ihle: ['IHLE', 'Y', '*ihle', O, Y, '#c4121b', '#fff'], rischart: ['RI/SCHART', 'Y', '*rischart', O, B, '#0a4ea2', '#fff'], sternenbaeck: ['STERNEN/BÄCK', 'Y', '*sternenback', Y, B, '#0a3a86', '#ffe11a'],
  derbeck: ['DER/BECK', 'Y', 'der beck', O, R, '#c4121b', '#fff'], goertz: ['GÖRTZ', 'Y', 'gortz|backerei gortz', O, R, '#c4121b', '#fff'], grimminger: ['GRIM/MINGER', 'Y', '*grimminger', O, G, '#5a3a22', '#fff'], allwoerden: ['ALL/WÖRDEN', 'Y', '*allworden', O, B, '#0a4ea2', '#fff'], datbackhus: ['DAT/BACKHUS', 'Y', 'dat backhus', O, W, '#a8481a', '#fff'], nurhier: ['NUR/HIER', 'Y', 'nur hier', R, W, '#c4121b', '#fff'], schueren: ['SCHÜ/REN', 'Y', 'ihr backer schuren|*schuren', G, O, '#4a8a1e', '#fff'], terbuyken: ['TER/BUYKEN', 'Y', '*terbuyken', O, R, '#8c1d2c', '#fff'], lohner: ['LOH/NERS', 'Y', '*lohner s|*lohners|die lohner s', O, R, '#c4121b', '#fff'],
};
const BRANDS = new Map(Object.entries(LIST).map(([k, v]) => [k, { t: v[0].split('/'), c: v[3], b: v[4], bg: v[5], fg: v[6], shops: new Set([...v[1]].flatMap((g) => GROUPS[g].split(' '))) }]));
// Suche: erstes Wort eines Namens → mögliche Ketten (die Reihenfolge der Liste zählt)
const FIRST = new Map(), ANY = new Map(); let nr = 0;   // ANY: Namen, die auch mitten im Text stehen dürfen
for (const [k, v] of Object.entries(LIST)) for (let a of v[2].split('|')) {
  const any = a.startsWith('*'); if (any) a = a.slice(1);
  const w = a.split(' ')[0]; if (any) { if (!ANY.has(w)) ANY.set(w, []); ANY.get(w).push([a, k, nr++]); }
  if (!FIRST.has(w)) FIRST.set(w, []); FIRST.get(w).push([a, k]);
}
const plain = (s) => { s = String(s || '').toLowerCase(); if (/^[a-z0-9]+$/.test(s)) return s; if (/[\u0080-\uffff]/.test(s)) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss'); return s.replace(/[^a-z0-9]+/g, ' ').trim(); };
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
  const am = t?.amenity, shop = AMENITY.has(am) ? am : t?.shop; if (!shop || shop === 'vacant') return '';
  const g = find(t, shop); return g || shop !== am || !t.shop || t.shop === 'yes' || t.shop === 'vacant' ? g : find(t, t.shop);   // Bäckerei mit Café: beides versuchen
}
const AMENITY = new Set([...GROUPS.T.split(' '), ...GROUPS.F.split(' ')]);
function find(t, shop) {
  for (const raw of [t.brand, t.name]) {
    if (!raw) continue; const n = plain(raw); if (!n) continue;
    for (const [a, k] of FIRST.get(n.split(' ')[0]) || []) if (has(n, a) && fits(k, shop, n, a)) return 'brand:' + k;
    // Wort für Wort nachschlagen; passen mehrere, zählt die Reihenfolge der Liste
    let hit = '', best = Infinity;
    for (let i = 0; i >= 0 && i < n.length; i = n.indexOf(' ', i) + 1 || -1) {
      const e = n.indexOf(' ', i), l = ANY.get(e < 0 ? n.slice(i) : n.slice(i, e)); if (!l) continue;
      for (const [a, k, no] of l) if (no < best && n.startsWith(a, i) && (i + a.length === n.length || n[i + a.length] === ' ') && BRANDS.get(k).shops.has(shop)) { best = no; hit = k; }
    }
    if (hit) return 'brand:' + hit;
  }
  return '';
}
// Ohne genaue Ladenart (shop=yes) nur, wenn der Name eindeutig ist
const fits = (k, shop, n, a) => (shop === 'yes' ? n === a && !/^[TFY]+$/.test(LIST[k][1]) : BRANDS.get(k).shops.has(shop));

const memo = new Map();
/** Buchstaben einer Beschriftung in einen Rahmen einpassen → je Zeile [Path2D, Breite einer Einheit] */
function lettering(lines, W0, H0, gap) {
  const rows = lines.map((s) => {
    const l = []; let x = 0, low = 10, top = /[A-ZÄÖÜbdfhklitj1-8!&'äöü]/.test(s) ? 0 : 4; for (const ch of s) { if (ch === ' ') x += 2.4; const g = ABC[ch]; if (!g) continue; l.push([g[1], x]); x += g[0] + 2.4; if (/[gpyj]/.test(ch)) low = 13; if (/[ÄÖÜ]/.test(ch)) top = -2.4; }
    return { l, w: Math.max(1, x - 2.4), top, h: low - top };
  });
  const rh = (H0 - gap * (rows.length - 1)) / rows.length, sx = Math.min(...rows.map((r) => W0 / r.w));
  return rows.map((r, i) => {
    // Lange Namen schmaler, aber nicht flacher: höchstens doppelt so hoch wie breit gestaucht; kurze nicht über die Zeile hinaus
    const kx = Math.min(sx * (rows.length > 1 ? Math.min(1.25, W0 / r.w / sx) : 1), rh / r.h * 1.15), ky = Math.min(rh / r.h, kx * 2), p = new Path2D(), x0 = -r.w * kx / 2, y0 = -H0 / 2 + i * (rh + gap) + (rh - r.h * ky) / 2 - r.top * ky;
    for (const [d, x] of r.l) p.addPath(new Path2D(d), new DOMMatrix([kx, 0, 0, ky, x0 + x * kx, y0])); return [p, kx];
  });
}
/** Schild zeichnen: g = Canvas-Kontext, px = Größe in Bildpunkten, k = Verkleinerung (1 = volle Größe), plate(x, y, s) = Plakette des Neon-Designs */
export function drawBrand(g, glyph, px, { neon, dpr, k: small, ring, mark, plate, plateColor }) {
  const id = idOf(glyph), b = BRANDS.get(id), pad = (neon ? 2 : 1.8) * small * dpr, s = px - 2 * pad, at = small * dpr, line = (w, least) => Math.max(least * dpr, w * at);
  let L = memo.get(id); if (!L) { L = lettering(b.t, 73, b.t.length > 1 ? 62 : 56, 11); memo.set(id, L); }
  const cols = (x) => x.split('|'), k = s / 100;
  g.lineJoin = 'round'; g.lineCap = 'round';
  if (neon) {
    const sh = plate(pad, pad, s); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 2 * at; g.fillStyle = plateColor; g.fill(sh);
    const rim = ring === 'mark' ? mark : ring || b.b; g.shadowColor = rim; g.shadowBlur = 4 * at; g.lineWidth = ring === 'mark' ? line(2.6, 1.6) : line(1.7, 0.9); g.strokeStyle = rim; g.stroke(sh);
  } else {
    const r = s * 0.26; g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 3 * at; g.shadowOffsetY = at; g.beginPath(); if (g.roundRect) g.roundRect(pad, pad, s, s, r); else g.rect(pad, pad, s, s); g.fillStyle = b.bg; g.fill();
    g.shadowColor = 'transparent'; g.lineWidth = ring === 'mark' ? line(3.2, 2) : line(1.6, 0.9); g.strokeStyle = ring === 'mark' ? '#facc15' : ring || 'rgba(255,255,255,.95)'; g.stroke();
  }
  g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0; g.save(); g.translate(px / 2, px / 2); g.scale(k, k);
  L.forEach(([p, w], i) => {
    const full = Math.min(8.6, Math.max(4.6, w * 2.15)), pen = Math.min(full * 1.5, Math.max(full, 0.7 * dpr / k));   // Strichstärke passend zur Breite der Buchstaben, sonst laufen sie zu; winzig etwas kräftiger
    const col = cols(neon ? b.c : b.fg)[i] || cols(neon ? b.c : b.fg)[0]; g.strokeStyle = col; g.lineWidth = pen;
    if (neon) { g.shadowColor = col; g.shadowBlur = 2.6 * at; } g.stroke(p); g.shadowColor = 'transparent';
    if (neon) { g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = pen * 0.34; g.stroke(p); }   // heller Kern wie bei einer Leuchtröhre
  });
  g.restore();
}
export const brandKeys = () => [...BRANDS.keys()];
