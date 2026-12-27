// Alle Datenebenen. Jede Ebene kann im Menü einzeln ein- und ausgeschaltet werden.

// Reihenfolge = Reihenfolge im Menü
export const GROUPS = [
  { id: 'live', name: 'Live unterwegs' },
  { id: 'traffic', name: 'Verkehr & Straße' },
  { id: 'places', name: 'Orte & Geschäfte' },
  { id: 'infra', name: 'Notfall & Infrastruktur' },
  { id: 'cams', name: 'Kameras & Blitzer' },
  { id: 'env', name: 'Wetter & Umwelt' },
  { id: 'land', name: 'Grundstücke & Immobilien' },
  { id: 'own', name: 'Wissen & Eigene Daten' },
];

// osm: Overpass-Selektoren (werden mit der Bounding-Box kombiniert)
// minZoom: seltene Dinge (Webcams, Blitzer, …) schon weiter herausgezoomt laden; sonst gilt die Einstellung
// glyph: Symbol in Liste und Schnellleiste
// color: häufigste Farbe auf der Karte; leg: weitere Farben (Messwert, Zustand), als Legende in der Liste
export const LAYERS = [
  { id: 'vehicles', live: true, group: 'live', name: 'Bus & Bahn live', glyph: 'train-front', color: '#2563eb', desc: 'Fahrzeuge in Echtzeit (Transitous)' },
  { id: 'scooters', live: true, group: 'live', name: 'E-Scooter', glyph: 'scooter', color: '#14b8a6', desc: 'Freie Leihroller aller Anbieter mit offenen Daten (Lime, Dott, Voi, Bolt, Bird, Zeus … über GBFS/Transitous)' },
  { id: 'cars', live: true, group: 'live', name: 'Carsharing', glyph: 'car', color: '#6366f1', desc: 'Freie Leihautos und Transporter sowie Stationen mit freien Autos (Flinkster, Stadtmobil, teilAuto, Getaround, Deer … über GBFS/Transitous)' },
  { id: 'bikes', live: true, group: 'live', name: 'Leihräder', glyph: 'bike', color: '#16a34a', desc: 'Freie Leihräder, E-Bikes, Lastenräder und Stationen (nextbike, Call a Bike, Donkey, StadtRAD … über GBFS/Transitous)' },
  { id: 'flights', live: true, group: 'live', name: 'Flugzeuge', glyph: 'plane', color: '#a78bfa', leg: [['#94a3b8', 'am Boden'], ['#fbbf24', 'unter 1 km'], ['#fb923c', 'bis 4 km'], ['#38bdf8', 'bis 8 km'], ['#a78bfa', 'höher']], desc: 'Live-Positionen (ADS-B)' },
  { id: 'ships', live: true, group: 'live', name: 'Schiffe', glyph: 'ship', color: '#0891b2', leg: [['#16a34a', 'Fracht'], ['#dc2626', 'Tanker'], ['#2563eb', 'Passagiere'], ['#ea580c', 'Fischerei'], ['#c026d3', 'Segel/Yacht'], ['#0891b2', 'andere']], desc: 'Live-Positionen (AIS), wo ein Empfänger in Reichweite ist: dicht vor Norwegen und Finnland, anderswo lückenhaft. Fahrende Schiffe haben eine Spitze in Fahrtrichtung, liegende erscheinen ab Zoomstufe 11' },

  { id: 'transit', group: 'traffic', name: 'Bus & Bahn', glyph: 'bus', color: '#059669', desc: 'Haltestellen mit Live-Abfahrten',
    osm: ['node["highway"="bus_stop"]', 'nwr["railway"~"^(station|halt|tram_stop)$"]', 'nwr["public_transport"="station"]', 'nwr["amenity"~"^(ferry_terminal|bus_station)$"]'] },
  { id: 'trafficflow', live: true, group: 'traffic', name: 'Verkehrsfluss', glyph: 'car', color: '#ef4444', leg: [['#16a34a', 'frei'], ['#f59e0b', 'zähfließend'], ['#dc2626', 'Stau']], desc: 'Stau auf allen Autobahnen, dazu Straßen in Köln und Hamburg. Mit kostenlosem TomTom-Schlüssel alle Straßen' },
  { id: 'autobahn', live: true, group: 'traffic', name: 'Autobahn: Baustellen & Staus', glyph: 'construction', color: '#f59e0b', desc: 'Baustellen, Warnungen, Sperrungen (Autobahn GmbH)' },
  { id: 'cityworks', group: 'traffic', name: 'Baustellen Berlin & BW', glyph: 'construction', color: '#f59e0b', leg: [['#dc2626', 'gesperrt'], ['#f59e0b', 'Baustelle'], ['#f97316', 'Behinderung']], desc: 'Baustellen und Sperrungen in der Stadt Berlin und auf Bundes-, Landes- und Kreisstraßen in Baden-Württemberg, mit Dauer (VIZ Berlin, MobiData BW)' },
  { id: 'parklive', live: true, group: 'traffic', name: 'Parkhäuser live', glyph: 'circle-parking', color: '#16a34a', leg: [['#16a34a', 'frei'], ['#f97316', 'unter 30 %'], ['#dc2626', 'unter 10 %'], ['#64748b', 'keine Angabe oder zu']], desc: 'Freie Plätze in Parkhäusern, live (ParkenDD und ParkAPI: u. a. Karlsruhe, Stuttgart, Freiburg, Hamburg, Dresden, Nürnberg, Heidelberg, Ulm, Wiesbaden, Basel, Zürich)' },
  { id: 'signals', minZoom: 14, group: 'traffic', name: 'Ampeln', glyph: 'traffic-light', color: '#475569', desc: 'Je Kreuzung ein Symbol, auch Fußgängerampeln (OSM)',
    osm: ['node["highway"="traffic_signals"]', 'node["highway"="crossing"]["crossing"="traffic_signals"]', 'node["highway"="crossing"]["crossing:signals"="yes"]'] },
  { id: 'parking', group: 'traffic', name: 'Parken', glyph: 'circle-parking', color: '#2563eb',
    osm: ['nwr["amenity"~"^(parking|bicycle_parking|motorcycle_parking)$"]["access"!~"^(private|no|customers)$"]'] },
  { id: 'fuel', minZoom: 11, group: 'traffic', name: 'Tanken & Laden', glyph: 'fuel', color: '#eab308',
    osm: ['nwr["amenity"~"^(fuel|charging_station)$"]'] },
  { id: 'bikepark', live: true, group: 'traffic', name: 'Fahrradboxen live', glyph: 'bike', color: '#16a34a', leg: [['#16a34a', 'frei'], ['#f97316', 'unter 3 Plätze'], ['#dc2626', 'voll']], desc: 'Freie Plätze in Fahrradboxen und Fahrrad-Garagen an Bahnhöfen, bisher Baden-Württemberg und Umgebung (ParkAPI)' },
  { id: 'chargers', live: true, group: 'traffic', name: 'Ladesäulen live', glyph: 'plug-zap', color: '#16a34a', desc: 'Ist eine Säule gerade frei? Grün = frei, orange = belegt, rot = defekt, grau = keine Live-Daten (ab Zoom 13)' },
  { id: 'lez', group: 'traffic', name: 'Umweltzonen & Diesel-Fahrverbote', glyph: 'leaf', color: '#16a34a', leg: [['#16a34a', 'Umweltzone'], ['#dc2626', 'Diesel-Fahrverbot']], desc: 'Wo man eine grüne Plakette braucht oder ältere Diesel nicht fahren dürfen (Umweltbundesamt)' },
  { id: 'lifts', live: true, group: 'traffic', name: 'Aufzüge (Köln)', glyph: 'arrow-up-down', color: '#16a34a', leg: [['#16a34a', 'läuft'], ['#dc2626', 'gestört'], ['#64748b', 'keine Angabe']], desc: 'Aufzüge der KVB: rot = gerade gestört' },
  { id: 'fuelprices', live: true, group: 'traffic', name: 'Spritpreise', glyph: 'euro', color: '#16a34a', leg: [['#16a34a', 'offen'], ['#64748b', 'geschlossen']], desc: '84 deutsche Städte (5 km um die Mitte), ganz Österreich und Frankreich. Mit kostenlosem Tankerkönig-Schlüssel ganz Deutschland' },

  { id: 'shops', group: 'places', name: 'Geschäfte', glyph: 'shopping-bag', color: '#8b5cf6',
    osm: ['nwr["shop"]'] },
  { id: 'food', group: 'places', name: 'Essen & Trinken', glyph: 'utensils-crossed', color: '#f97316',
    osm: ['nwr["amenity"~"^(restaurant|cafe|fast_food|bar|pub|biergarten|ice_cream|food_court)$"]'] },
  { id: 'health', minZoom: 12, group: 'places', name: 'Gesundheit', glyph: 'pill', color: '#ef4444',
    osm: ['nwr["amenity"~"^(pharmacy|doctors|dentist|hospital|clinic|veterinary)$"]', 'nwr["healthcare"]["healthcare"!="yes"]'] },
  { id: 'money', minZoom: 12, group: 'places', name: 'Geld & Banken', glyph: 'banknote', color: '#10b981',
    osm: ['nwr["amenity"~"^(atm|bank|bureau_de_change)$"]'] },
  { id: 'toilets', minZoom: 12, group: 'places', name: 'Toiletten & Trinkwasser', glyph: 'toilet', color: '#3b82f6',
    osm: ['nwr["amenity"~"^(toilets|drinking_water)$"]'] },
  { id: 'parcel', minZoom: 12, group: 'places', name: 'Paketstationen & Paketshops', glyph: 'package', color: '#ca8a04',
    desc: 'Packstationen, Paketautomaten und Paketshops (DHL, Hermes, DPD, GLS, Amazon …)',
    osm: ['nwr["amenity"="parcel_locker"]', 'nwr["vending"~"^(parcel_pickup|parcel_mail_in)$"]', 'nwr["post_office"~"^(post_partner|bureau)$"]'] },
  { id: 'recycling', minZoom: 13, group: 'places', name: 'Recycling & Entsorgung', glyph: 'recycle', color: '#65a30d',
    desc: 'Altglas, Altkleider, Papier, Batterien, Wertstoffhöfe, Sondermüll-Annahme, Schrottplätze',
    osm: ['nwr["amenity"~"^(recycling|waste_transfer_station|waste_disposal)$"]["access"!~"^(private|no)$"]["waste"!~"^(trash|dog_excrement)$"]', 'nwr["industrial"="scrap_yard"]', 'nwr["landuse"="industrial"]["industrial"="scrap_yard"]', 'nwr["shop"="scrap"]'] },
  { id: 'everyday', minZoom: 14, group: 'places', name: 'Alltag & Nützliches', glyph: 'wrench',  color: '#0d9488',
    desc: 'Bücherschränke, Verschenkboxen, Fahrrad-Reparaturstationen, Luftpumpen, Spielplätze, Hundeauslauf, Grillplätze, Trinkwasser für Wohnmobile, Telefonzellen',
    osm: ['nwr["amenity"~"^(public_bookcase|give_box|bicycle_repair_station|compressed_air|bbq|telephone|water_point|sanitary_dump_station)$"]', 'nwr["leisure"~"^(playground|dog_park|fitness_station)$"]'] },
  { id: 'tourism', minZoom: 11, group: 'places', name: 'Freizeit & Tourismus', glyph: 'binoculars', color: '#ec4899',
    osm: ['nwr["tourism"~"^(attraction|museum|viewpoint|information|hotel|hostel|guest_house|camp_site|gallery|zoo|theme_park)$"]["information"!~"^(guidepost|route_marker|board|map)$"]', 'nwr["amenity"~"^(cinema|theatre)$"]'] },
  { id: 'services', minZoom: 12, group: 'places', name: 'Behörden, Polizei, Feuer- & Rettungswachen', glyph: 'landmark', color: '#64748b',
    osm: ['nwr["amenity"~"^(police|post_office|post_box|townhall|library|fire_station|courthouse|community_centre)$"]', 'nwr["office"="government"]', 'nwr["emergency"="ambulance_station"]'] },

  { id: 'emergency', minZoom: 12, group: 'infra', name: 'Notfall', glyph: 'heart-pulse', color: '#16a34a', desc: 'Defibrillatoren, Notrufsäulen, Sirenen',
    osm: ['nwr["emergency"~"^(defibrillator|phone|siren|assembly_point)$"]'] },
  { id: 'wifi', minZoom: 12, group: 'infra', name: 'Öffentliches WLAN', glyph: 'wifi', color: '#0ea5e9', desc: 'Orte mit kostenlosem WLAN',
    osm: ['nwr["internet_access"~"^(wlan|yes)$"]["internet_access:fee"!~"^(yes|customers)$"]'] },
  { id: 'antennas', minZoom: 11, group: 'infra', name: 'Funkmasten', glyph: 'radio-tower', color: '#a16207', desc: 'Mobilfunk- und Sendemasten (OSM)',
    osm: ['nwr["man_made"~"^(mast|tower)$"]["tower:type"="communication"]', 'nwr["communication:mobile_phone"="yes"]'] },

  { id: 'speedcams', minZoom: 9, group: 'cams', name: 'Blitzer', glyph: 'camera', color: '#e11d48', desc: 'Fest installierte Blitzer (OSM)',
    osm: ['node["highway"="speed_camera"]'] },
  { id: 'cameras', minZoom: 12, group: 'cams', name: 'Überwachungskameras', glyph: 'cctv', color: '#dc2626', desc: 'In OSM eingetragen, mit Blickrichtung',
    osm: ['nwr["man_made"="surveillance"]', 'nwr["surveillance:type"="camera"]'] },
  { id: 'alpr', minZoom: 9, group: 'cams', name: 'Kennzeichen-Scanner', glyph: 'scan-line', color: '#be123c', desc: 'ALPR, z. B. Flock (DeFlock/OSM)',
    osm: ['nwr["surveillance:type"="ALPR"]'] },
  { id: 'webcams', live: true, minZoom: 8, group: 'cams', name: 'Live-Webcams', glyph: 'webcam', color: '#7c3aed', desc: 'Öffentliche Webcams (OSM)',
    osm: ['nwr["contact:webcam"]', 'nwr["webcam"]', 'nwr["surveillance:type"="webcam"]'] },
  { id: 'dwdcams', live: true, group: 'cams', name: 'Wetterkameras', glyph: 'webcam', color: '#0369a1', desc: 'Neun Kameras des Deutschen Wetterdienstes, alle 10 Minuten ein neues Bild' },
  { id: 'windycams', live: true, group: 'cams', name: 'Webcams weltweit', glyph: 'globe', color: '#6d28d9', desc: 'Berge, Städte und Seen (foto-webcam.eu), Straßen in Spanien, Finnland und London. Mit kostenlosem Windy-Schlüssel überall' },

  { id: 'weather', live: true, group: 'env', name: 'Wetter & Warnungen', glyph: 'cloud-sun', color: '#0284c7', desc: 'DWD-Messwerte und Unwetterwarnungen (Bright Sky), weltweit Open-Meteo als Ersatz' },
  { id: 'radar', group: 'env', name: 'Regenradar', glyph: 'cloud-rain', color: '#0369a1', leg: [['#2896f0', 'leicht'], ['#143ca5', 'mäßig'], ['#ffe24a', 'ab 5 mm/h'], ['#f4512c', 'stark'], ['#7a1fb8', 'extrem']], desc: 'In Deutschland mit Vorhersage für knapp zwei Stunden (DWD), sonst aktueller Stand (RainViewer)' },
  { id: 'warnings', live: true, group: 'env', name: 'Warnungen (NINA)', glyph: 'siren', color: '#dc2626', leg: [['#ca8a04', 'Information'], ['#f97316', 'Warnung'], ['#dc2626', 'Gefahr'], ['#7f1d1d', 'extreme Gefahr']], desc: 'Amtliche Warnungen: Gefahrstoffe, Trinkwasser, Großbrände, Bombenfunde, Hochwasser, Polizei (MoWaS, KATWARN, BIWAPP)' },
  { id: 'air', group: 'env', name: 'Luftqualität & Pollen', glyph: 'wind', color: '#65a30d', leg: [['#16a34a', 'sehr gut'], ['#65a30d', 'gut'], ['#ca8a04', 'mäßig'], ['#dc2626', 'schlecht'], ['#7f1d1d', 'sehr schlecht']], desc: 'Messstationen des Umweltbundesamts, dazu Pollenflug; außerhalb Deutschlands Vorhersage (Open-Meteo/CAMS)' },
  { id: 'citizen', group: 'env', name: 'Bürger-Sensoren', glyph: 'wind', color: '#16a34a', leg: [['#16a34a', 'sehr wenig Feinstaub'], ['#65a30d', 'wenig'], ['#ca8a04', 'mäßig viel'], ['#dc2626', 'viel'], ['#7f1d1d', 'sehr viel'], ['#64748b', 'nur Lärm oder Temperatur']], desc: 'Feinstaub, Lärm und Temperatur von Tausenden privaten Messgeräten, weltweit (Sensor.Community, ab Zoom 11)' },
  { id: 'radiation', group: 'env', name: 'Radioaktivität', glyph: 'radiation', color: '#16a34a', leg: [['#16a34a', 'normal'], ['#65a30d', 'ab 0,2 µSv/h'], ['#ca8a04', 'ab 0,3'], ['#f97316', 'ab 0,5'], ['#dc2626', 'ab 1']], desc: 'Gamma-Ortsdosisleistung, rund 1700 Messsonden in Deutschland (Bundesamt für Strahlenschutz)' },
  { id: 'gauges', live: true, group: 'env', name: 'Pegelstände', glyph: 'waves', color: '#2563eb', leg: [['#2563eb', 'normal'], ['#f59e0b', 'Niedrigwasser'], ['#dc2626', 'Hochwasser'], ['#64748b', 'keine Angabe']], desc: 'Wasserstände der Flüsse (PEGELONLINE)' },
  { id: 'quakes', group: 'env', name: 'Erdbeben', glyph: 'activity', color: '#ca8a04', leg: [['#ca8a04', 'unter 4'], ['#ea580c', 'ab 4'], ['#dc2626', 'ab 5'], ['#7f1d1d', 'ab 6']], desc: 'Weltweit, letzte 7 Tage (USGS + EMSC, zusammengeführt)' },
  { id: 'events', group: 'env', name: 'Brände & Naturereignisse', glyph: 'flame', color: '#ea580c', leg: [['#f59e0b', 'schwacher Hitzepunkt'], ['#ea580c', 'heiß, Waldbrand'], ['#dc2626', 'sehr heiß, Vulkan'], ['#7c3aed', 'Sturm'], ['#0891b2', 'Eisberg']], desc: 'Hitzepunkte vom Satelliten (24 Stunden), Waldbrände, Vulkane, Stürme, weltweit (NASA)' },

  { id: 'landvalue', group: 'land', name: 'Bodenrichtwerte', glyph: 'landmark', color: '#ca8a04', desc: 'Grundstückswerte in €/m², Stand 2026 – antippen für Details (BORIS: BE, BB, HE, HH, MV, NI, NW, SN, TH)' },

  { id: 'wiki', group: 'own', name: 'Wikipedia-Artikel', glyph: 'book-open-text', color: '#475569', desc: 'Artikel mit Ortsbezug' },
  { id: 'photos', group: 'own', name: 'Meine Fotos', glyph: 'image', color: '#d946ef', desc: 'Fotos mit GPS-Daten von diesem Gerät' },
];

export const LAYER_BY_ID = Object.fromEntries(LAYERS.map((l) => [l.id, l]));
export const OSM_LAYERS = LAYERS.filter((l) => l.osm);

// Liefert alle passenden Ebenen eines OSM-Objekts in Prioritätsreihenfolge.
// Angezeigt wird es nur in der ersten davon, die eingeschaltet ist; so taucht
// ein Objekt nie doppelt auf (z. B. Café mit WLAN).
export function classifyAll(t) {
  const out = [];
  // Ganze Linien (RE 6 mit WLAN und Kameras im Zug, Buslinien, Wanderwege) sind kein Ort: ihr Mittelpunkt liegt irgendwo auf der Strecke
  if (/^(route|route_master|superroute|network|boundary)$/.test(t.type || '') || t.route === 'ferry') return out;
  const a = t.amenity || '', r = t.railway || '', pt = t.public_transport;
  const st = t['surveillance:type'];
  if (t['contact:webcam'] || t.webcam || st === 'webcam') out.push('webcams');
  if (st === 'ALPR') out.push('alpr');
  // Polizeiwache, Laden oder Bank mit Kamera ist zuerst der Ort selbst, erst danach (Ebene aus) eine Kamera
  const cam = t.man_made === 'surveillance' || st === 'camera', isPlace = !!(a || t.shop || t.tourism || t.healthcare || t.office || t.leisure) && t.man_made !== 'surveillance';
  if (cam && !isPlace) out.push('cameras');
  if (t.highway === 'speed_camera') out.push('speedcams');
  if (t.highway === 'traffic_signals' || (t.highway === 'crossing' && (t.crossing === 'traffic_signals' || t['crossing:signals'] === 'yes'))) out.push('signals');
  if (/^(defibrillator|phone|siren|assembly_point)$/.test(t.emergency || '')) out.push('emergency');
  if (t.highway === 'bus_stop' || /^(station|halt|tram_stop)$/.test(r) || pt === 'station' || a === 'ferry_terminal' || a === 'bus_station') out.push('transit');
  if (/^(pharmacy|doctors|dentist|hospital|clinic|veterinary)$/.test(a) || (t.healthcare && t.healthcare !== 'yes')) out.push('health');
  if (/^(atm|bank|bureau_de_change)$/.test(a)) out.push('money');
  if (/^(fuel|charging_station)$/.test(a)) out.push('fuel');
  if (/^(toilets|drinking_water)$/.test(a)) out.push('toilets');
  if (a === 'parcel_locker' || /^(parcel_pickup|parcel_mail_in)$/.test(t.vending || '') || /^(post_partner|bureau)$/.test(t.post_office || '')) out.push('parcel');
  if (/^(restaurant|cafe|fast_food|bar|pub|biergarten|ice_cream|food_court)$/.test(a)) out.push('food');
  if (/^(police|post_office|post_box|townhall|library|fire_station|courthouse|community_centre)$/.test(a) || t.office === 'government' || t.emergency === 'ambulance_station') out.push('services');
  if ((t.tourism && !/^(guidepost|route_marker|board|map)$/.test(t.information || '')) || a === 'cinema' || a === 'theatre') out.push('tourism');
  if (/^(parking|bicycle_parking|motorcycle_parking)$/.test(a)) out.push('parking');
  if (/^(recycling|waste_transfer_station|waste_disposal)$/.test(a) || t.industrial === 'scrap_yard' || t.shop === 'scrap') out.push('recycling');
  if (/^(public_bookcase|give_box|bicycle_repair_station|compressed_air|bbq|telephone|water_point|sanitary_dump_station)$/.test(a) || /^(playground|dog_park|fitness_station)$/.test(t.leisure || '')) out.push('everyday');
  if (t.shop && !/^(vacant|no|disused|closed)$/.test(t.shop)) out.push('shops');   // leer stehende Läden sind keine Geschäfte
  if (/^(wlan|yes)$/.test(t.internet_access || '') && !/^(yes|customers)$/.test(t['internet_access:fee'] || '')) out.push('wifi');
  if ((/^(mast|tower)$/.test(t.man_made || '') && t['tower:type'] === 'communication') || t['communication:mobile_phone'] === 'yes') out.push('antennas');
  if (cam && isPlace) out.push('cameras');
  return out;
}

// Lesbare Bezeichnung für die Art des Objekts
export const KIND = {
  amenity: { restaurant: 'Restaurant', cafe: 'Café', fast_food: 'Imbiss', bar: 'Bar', pub: 'Kneipe', biergarten: 'Biergarten',
    ice_cream: 'Eisdiele', food_court: 'Food Court', pharmacy: 'Apotheke', doctors: 'Arztpraxis', dentist: 'Zahnarzt',
    hospital: 'Krankenhaus', clinic: 'Klinik', veterinary: 'Tierarzt', atm: 'Geldautomat', bank: 'Bank',
    bureau_de_change: 'Wechselstube', fuel: 'Tankstelle', parcel_locker: 'Paketstation', charging_station: 'Ladesäule', toilets: 'Toilette',
    drinking_water: 'Trinkwasser', police: 'Polizei', post_office: 'Post', post_box: 'Briefkasten', townhall: 'Rathaus',
    library: 'Bibliothek', fire_station: 'Feuerwehr', courthouse: 'Gericht', community_centre: 'Gemeindezentrum',
    cinema: 'Kino', theatre: 'Theater', parking: 'Parkplatz', bicycle_parking: 'Fahrradparkplatz',
    motorcycle_parking: 'Motorradparkplatz', ferry_terminal: 'Fähranleger', bus_station: 'Busbahnhof',
    recycling: 'Wertstoff-Container', waste_transfer_station: 'Wertstoffhof', waste_disposal: 'Müllsammelstelle', public_bookcase: 'Bücherschrank',
    give_box: 'Verschenkbox', bicycle_repair_station: 'Fahrrad-Reparaturstation', compressed_air: 'Luftpumpe', bbq: 'Grillplatz',
    telephone: 'Telefon', water_point: 'Trinkwasser-Zapfstelle', sanitary_dump_station: 'Entsorgungsstation (Wohnmobil)' },
  leisure: { playground: 'Spielplatz', dog_park: 'Hundeauslauf', fitness_station: 'Fitnessgeräte (draußen)' },
  shop: { supermarket: 'Supermarkt', bakery: 'Bäckerei', butcher: 'Metzgerei', convenience: 'Kiosk/Späti', clothes: 'Bekleidung',
    shoes: 'Schuhe', hairdresser: 'Friseur', kiosk: 'Kiosk', chemist: 'Drogerie', florist: 'Blumen', optician: 'Optiker',
    electronics: 'Elektronik', mobile_phone: 'Handyladen', books: 'Bücher', beverages: 'Getränke', car: 'Autohaus',
    car_repair: 'Autowerkstatt', bicycle: 'Fahrräder', hardware: 'Baumarkt/Eisenwaren', doityourself: 'Baumarkt',
    furniture: 'Möbel', jewelry: 'Schmuck', beauty: 'Kosmetik', laundry: 'Wäscherei', dry_cleaning: 'Reinigung',
    department_store: 'Kaufhaus', mall: 'Einkaufszentrum', tobacco: 'Tabak', variety_store: 'Sonderposten',
    pet: 'Tierbedarf', toys: 'Spielwaren', gift: 'Geschenke', travel_agency: 'Reisebüro', copyshop: 'Copyshop',
    tattoo: 'Tattoo', alcohol: 'Spirituosen', greengrocer: 'Obst & Gemüse', deli: 'Feinkost', confectionery: 'Süßwaren',
    sports: 'Sport', outdoor: 'Outdoor', second_hand: 'Second Hand', computer: 'Computer', stationery: 'Schreibwaren' },
  tourism: { attraction: 'Sehenswürdigkeit', museum: 'Museum', viewpoint: 'Aussichtspunkt', information: 'Information',
    hotel: 'Hotel', hostel: 'Hostel', guest_house: 'Pension', camp_site: 'Campingplatz', gallery: 'Galerie', zoo: 'Zoo',
    theme_park: 'Freizeitpark' },
  railway: { station: 'Bahnhof', halt: 'Haltepunkt', tram_stop: 'Straßenbahnhaltestelle' },
  highway: { bus_stop: 'Bushaltestelle' },
};

// Seltenere Arten: nur für die Anzeige (die Suche nach Kategorien nutzt KIND)
const SHOP_MORE = { interior_decoration: 'Wohndeko', bag: 'Taschen', ticket: 'Tickets', watches: 'Uhren', cosmetics: 'Kosmetik', telecommunication: 'Handy & Internet', art: 'Kunst', antiques: 'Antiquitäten',
  perfumery: 'Parfümerie', chocolate: 'Schokolade', newsagent: 'Zeitschriften', photo: 'Fotoladen', pastry: 'Konditorei', cheese: 'Käse', bathroom_furnishing: 'Badausstattung', fashion_accessories: 'Mode-Accessoires',
  bookmaker: 'Wettbüro', lottery: 'Lotto', houseware: 'Haushaltswaren', household_linen: 'Heimtextilien', collector: 'Sammlerladen', massage: 'Massage', health_food: 'Reformhaus', coffee: 'Kaffee', tea: 'Tee', wine: 'Wein',
  baby_goods: 'Babybedarf', party: 'Partybedarf', fashion: 'Mode', boutique: 'Boutique', leather: 'Lederwaren', fabric: 'Stoffe', sewing: 'Nähbedarf', wool: 'Wolle', tailor: 'Schneiderei', craft: 'Bastelbedarf', frame: 'Bilderrahmen',
  music: 'Musik', musical_instrument: 'Musikinstrumente', video: 'Filme', video_games: 'Videospiele', games: 'Spiele', model: 'Modellbau', hifi: 'Hi-Fi', radiotechnics: 'Elektronikteile', electrical: 'Elektrobedarf', appliance: 'Haushaltsgeräte',
  lighting: 'Lampen', lamps: 'Lampen', kitchen: 'Küchen', bed: 'Betten', carpet: 'Teppiche', curtain: 'Gardinen', flooring: 'Bodenbeläge', tiles: 'Fliesen', paint: 'Farben', doors: 'Türen', glaziery: 'Glaserei', fireplace: 'Kamine',
  garden_centre: 'Gartencenter', garden_furniture: 'Gartenmöbel', trade: 'Fachhandel', building_materials: 'Baustoffe', tool_hire: 'Werkzeugverleih', rental: 'Verleih', locksmith: 'Schlüsseldienst', key_cutter: 'Schlüsseldienst', security: 'Sicherheitstechnik',
  car_parts: 'Autoteile', tyres: 'Reifen', motorcycle: 'Motorräder', motorcycle_repair: 'Motorradwerkstatt', caravan: 'Wohnmobile', trailer: 'Anhänger', boat: 'Boote', truck: 'Lkw', fuel: 'Brennstoffe', gas: 'Gasflaschen', scooter: 'Roller',
  medical_supply: 'Sanitätshaus', hearing_aids: 'Hörgeräte', nutrition_supplements: 'Nahrungsergänzung', herbalist: 'Kräuter', spices: 'Gewürze', pasta: 'Nudeln', seafood: 'Fisch', fishmonger: 'Fisch', dairy: 'Milchprodukte', farm: 'Hofladen',
  frozen_food: 'Tiefkühlkost', ice_cream: 'Eis', nuts: 'Nüsse', water: 'Wasser', food: 'Lebensmittel', general: 'Gemischtwaren', wholesale: 'Großhandel', charity: 'Sozialkaufhaus', pawnbroker: 'Pfandleihe', gold_buyer: 'Goldankauf', money_lender: 'Geldverleih',
  e_cigarette: 'E-Zigaretten', cannabis: 'Hanfladen', hookah: 'Shisha-Bedarf', erotic: 'Erotikladen', weapons: 'Waffen', hunting: 'Jagdbedarf', fishing: 'Angelbedarf', military_surplus: 'Militaria', golf: 'Golf', ski: 'Ski', scuba_diving: 'Tauchen', surf: 'Surfen',
  horse: 'Reitsport', equestrian: 'Reitsport', pet_grooming: 'Hundesalon', nail_salon: 'Nagelstudio', hairdresser_supply: 'Friseurbedarf', wigs: 'Perücken', piercing: 'Piercing', solarium: 'Sonnenstudio', tanning: 'Sonnenstudio', wedding: 'Brautmode',
  funeral_directors: 'Bestattungen', religion: 'Religiöser Bedarf', pyrotechnics: 'Feuerwerk', printing: 'Druckerei', printer_ink: 'Druckerpatronen', office_supplies: 'Bürobedarf', storage_rental: 'Lagerräume', outpost: 'Abholstation', pest_control: 'Schädlingsbekämpfung',
  repair: 'Reparatur', shoe_repair: 'Schuster', vacuum_cleaner: 'Staubsauger', swimming_pool: 'Pools', estate_agent: 'Immobilien', souvenir: 'Souvenirs', vacant: 'Leer stehend' };
const SHOPS = { ...KIND.shop, ...SHOP_MORE, yes: 'Geschäft' };
const HEALTH = { doctor: 'Arztpraxis', physiotherapist: 'Physiotherapie', psychotherapist: 'Psychotherapie', alternative: 'Heilpraxis', optometrist: 'Augenoptik', laboratory: 'Labor', midwife: 'Hebamme', podiatrist: 'Podologie',
  speech_therapist: 'Logopädie', occupational_therapist: 'Ergotherapie', rehabilitation: 'Reha', nurse: 'Pflegedienst', nursing: 'Pflege', hospice: 'Hospiz', dialysis: 'Dialyse', blood_donation: 'Blutspende', blood_bank: 'Blutbank', centre: 'Gesundheitszentrum',
  audiologist: 'Hörakustik', counselling: 'Beratung', birthing_centre: 'Geburtshaus', birthing_center: 'Geburtshaus', vaccination_centre: 'Impfzentrum', sample_collection: 'Probenentnahme', medical_imaging: 'Röntgen & Bildgebung', dentist: 'Zahnarzt', clinic: 'Klinik',
  hospital: 'Krankenhaus', pharmacy: 'Apotheke', osteopath: 'Osteopathie', dental_technician: 'Zahntechnik', dietitian: 'Ernährungsberatung', nutrition_counselling: 'Ernährungsberatung', orthopaedics: 'Orthopädietechnik', therapist: 'Therapie', veterinary: 'Tierarzt' };
// Mehrere Werte mit Strichpunkt; Unbekanntes bleibt lesbar stehen
export const words = (v, names) => [...new Set(String(v || '').split(';').map((x) => x.trim()).filter(Boolean).map((x) => (Object.hasOwn(names, x.toLowerCase()) ? names[x.toLowerCase()] : x.replace(/_/g, ' '))))].join(', ');
export const SPECIALITY = { general: 'Allgemeinmedizin', general_practice: 'Allgemeinmedizin', internal: 'Innere Medizin', gynaecology: 'Frauenheilkunde', obstetrics: 'Geburtshilfe', paediatrics: 'Kinder & Jugend', orthopaedics: 'Orthopädie', dermatology: 'Haut', ophthalmology: 'Augen',
  otolaryngology: 'Hals-Nasen-Ohren', cardiology: 'Herz', neurology: 'Neurologie', psychiatry: 'Psychiatrie', child_psychiatry: 'Kinder- & Jugendpsychiatrie', psychology: 'Psychologie', psychosomatic_medicine: 'Psychosomatik', urology: 'Urologie', radiology: 'Radiologie', diagnostic_radiology: 'Radiologie', surgery: 'Chirurgie',
  trauma: 'Unfallchirurgie', emergency: 'Notfallmedizin', gastroenterology: 'Magen & Darm', pulmonology: 'Lunge', pneumology: 'Lunge', nephrology: 'Nieren', oncology: 'Krebsmedizin', haematology: 'Blut', hematology: 'Blut', endocrinology: 'Hormone', diabetology: 'Diabetes', rheumatology: 'Rheuma', allergology: 'Allergien', anaesthetics: 'Anästhesie',
  orthodontics: 'Kieferorthopädie', dental_oral_maxillo_facial_surgery: 'Kieferchirurgie', maxillofacial_surgery: 'Kieferchirurgie', endodontics: 'Wurzelbehandlung', periodontics: 'Parodontologie', implantology: 'Implantate', plastic_surgery: 'Plastische Chirurgie', vascular_surgery: 'Gefäßchirurgie', neurosurgery: 'Neurochirurgie', nuclear: 'Nuklearmedizin',
  occupational: 'Arbeitsmedizin', sports_medicine: 'Sportmedizin', acupuncture: 'Akupunktur', homeopathy: 'Homöopathie', osteopathy: 'Osteopathie', naturopathy: 'Naturheilkunde', traditional_chinese_medicine: 'Chinesische Medizin', chiropractic: 'Chiropraktik', physiotherapy: 'Physiotherapie', behavior: 'Verhaltenstherapie', depth: 'Tiefenpsychologie',
  geriatrics: 'Altersmedizin', palliative: 'Palliativmedizin', reproductive_medicine: 'Kinderwunsch', fertility: 'Kinderwunsch', vaccination: 'Impfungen', travel_medicine: 'Reisemedizin', pain_medicine: 'Schmerztherapie', phlebology: 'Venen', proctology: 'Enddarm', angiology: 'Gefäße' };
export const CUISINE = { coffee_shop: 'Kaffee', coffee: 'Kaffee', regional: 'Regional', local: 'Regional', german: 'Deutsch', bavarian: 'Bayerisch', swabian: 'Schwäbisch', franconian: 'Fränkisch', austrian: 'Österreichisch', swiss: 'Schweizerisch', italian: 'Italienisch',
  italian_pizza: 'Pizza', pizza: 'Pizza', pasta: 'Pasta', kebab: 'Döner', doner: 'Döner', burger: 'Burger', asian: 'Asiatisch', chinese: 'Chinesisch', thai: 'Thailändisch', vietnamese: 'Vietnamesisch', japanese: 'Japanisch', korean: 'Koreanisch', sushi: 'Sushi', ramen: 'Ramen',
  indian: 'Indisch', south_indian: 'Südindisch', nepalese: 'Nepalesisch', pakistani: 'Pakistanisch', turkish: 'Türkisch', greek: 'Griechisch', spanish: 'Spanisch', portuguese: 'Portugiesisch', french: 'Französisch', mexican: 'Mexikanisch', 'tex-mex': 'Tex-Mex', american: 'Amerikanisch',
  argentinian: 'Argentinisch', brazilian: 'Brasilianisch', irish: 'Irisch', british: 'Britisch', polish: 'Polnisch', russian: 'Russisch', ukrainian: 'Ukrainisch', croatian: 'Kroatisch', balkan: 'Balkan', hungarian: 'Ungarisch', georgian: 'Georgisch', african: 'Afrikanisch', ethiopian: 'Äthiopisch',
  eritrean: 'Eritreisch', moroccan: 'Marokkanisch', lebanese: 'Libanesisch', syrian: 'Syrisch', arab: 'Arabisch', persian: 'Persisch', iranian: 'Persisch', afghan: 'Afghanisch', oriental: 'Orientalisch', middle_eastern: 'Orientalisch', israeli: 'Israelisch', mediterranean: 'Mediterran',
  european: 'Europäisch', international: 'International', hawaiian: 'Hawaiianisch', indonesian: 'Indonesisch', fine_dining: 'Gehobene Küche', steak_house: 'Steaks', steak: 'Steaks', fish: 'Fisch', seafood: 'Meeresfrüchte', fish_and_chips: 'Fish & Chips', chicken: 'Hähnchen', wings: 'Chicken Wings',
  sausage: 'Wurst', currywurst: 'Currywurst', barbecue: 'Barbecue', grill: 'Grill', friture: 'Pommes', fries: 'Pommes', pommes: 'Pommes', sandwich: 'Sandwiches', bagel: 'Bagels', salad: 'Salate', soup: 'Suppen', noodle: 'Nudeln', dumpling: 'Teigtaschen', dumplings: 'Teigtaschen', bowl: 'Bowls', poke: 'Poke Bowls',
  tapas: 'Tapas', shawarma: 'Schawarma', falafel: 'Falafel', crepe: 'Crêpes', pancake: 'Pfannkuchen', waffle: 'Waffeln', donut: 'Donuts', cake: 'Kuchen', pastry: 'Gebäck', dessert: 'Desserts', ice_cream: 'Eis', frozen_yogurt: 'Frozen Yogurt', breakfast: 'Frühstück', brunch: 'Brunch', bistro: 'Bistro',
  tea: 'Tee', bubble_tea: 'Bubble Tea', juice: 'Säfte', wine: 'Wein', beer: 'Bier', snack: 'Snacks', vegetarian: 'Vegetarisch', vegan: 'Vegan', porridge: 'Porridge', potato: 'Kartoffelgerichte', western: 'Westlich', fusion: 'Fusion', buffet: 'Buffet', tartes: 'Tartes', flammkuchen: 'Flammkuchen' };

const EM = { defibrillator: 'Defibrillator (AED)', phone: 'Notrufsäule', siren: 'Sirene', assembly_point: 'Sammelplatz', ambulance_station: 'Rettungswache' };
const CAM_AREA = { public: 'öffentlich', outdoor: 'außen', indoor: 'innen', traffic: 'Verkehr' };
const KIND_KEYS = ['railway', 'highway', 'amenity', 'tourism', 'shop', 'leisure'];
export function kindLabel(t) {
  if (t['surveillance:type'] === 'ALPR') return 'Kennzeichen-Scanner (ALPR)' + (t.manufacturer ? ' · ' + t.manufacturer : '');
  if (t['contact:webcam'] || t.webcam) return 'Webcam';
  if (t.highway === 'speed_camera') return 'Blitzer';
  if (t.highway === 'traffic_signals') return 'Ampel';
  if (t.highway === 'crossing') return 'Fußgängerampel';
  if (t.emergency && Object.hasOwn(EM, t.emergency)) return EM[t.emergency];
  if (t['tower:type'] === 'communication' || t['communication:mobile_phone'] === 'yes') return 'Funkmast';
  if (t.man_made === 'surveillance') {
    const z = Object.hasOwn(CAM_AREA, t.surveillance || '') ? CAM_AREA[t.surveillance] : '';
    return 'Überwachungskamera' + (z ? ` (${z})` : '');
  }
  if (t.amenity === 'recycling') return t.recycling_type === 'centre' ? 'Wertstoffhof' : recyclingLabel(t);
  if (t.industrial === 'scrap_yard' || t.shop === 'scrap') return 'Schrottplatz';
  for (const k of KIND_KEYS) {
    if (t[k] && Object.hasOwn(KIND[k], t[k])) return KIND[k][t[k]];
  }
  if (t.public_transport === 'station') return 'Station';
  if (t.healthcare && t.healthcare !== 'yes') { const h = words(t.healthcare, HEALTH); return Object.hasOwn(HEALTH, t.healthcare) ? h : 'Gesundheit: ' + h; }
  if (t.shop) { const w = words(t.shop, SHOPS); return /[A-ZÄÖÜ]/.test(w[0] || '') ? w : 'Geschäft: ' + w; }
  if (t.office === 'government') return 'Behörde';
  return 'Ort';
}

// Was ein Wertstoff-Container annimmt (recycling:*=yes)
export const RECYCLING = { glass: 'Glas', glass_bottles: 'Altglas', clothes: 'Altkleider', shoes: 'Schuhe', paper: 'Papier', cardboard: 'Pappe',
  plastic: 'Plastik', plastic_packaging: 'Verpackungen', cans: 'Dosen', batteries: 'Batterien', electrical_appliances: 'Elektrogeräte',
  small_appliances: 'Elektro-Kleingeräte', hazardous_waste: 'Sondermüll', green_waste: 'Grünschnitt', scrap_metal: 'Schrott', wood: 'Holz',
  cooking_oil: 'Speiseöl', engine_oil: 'Altöl', paint: 'Farben/Lacke', tyres: 'Reifen', mobile_phones: 'Handys', fluorescent_tubes: 'Leuchtstoffröhren',
  light_bulbs: 'Lampen', organic: 'Bioabfall', rubble: 'Bauschutt', furniture: 'Sperrmüll', bulky_waste: 'Sperrmüll', books: 'Bücher', cds: 'CDs',
  printer_cartridges: 'Druckerpatronen', bags: 'Taschen', corks: 'Korken', polystyrene_foam: 'Styropor', textiles: 'Textilien', aluminium: 'Aluminium', metal: 'Metall' };
export function recyclingList(t) { return Object.keys(t).filter((k) => k.startsWith('recycling:') && t[k] === 'yes').map((k) => RECYCLING[k.slice(10)] || k.slice(10).replace(/_/g, ' ')); }
function recyclingLabel(t) {
  const l = recyclingList(t);
  if (t['recycling:hazardous_waste'] === 'yes') return 'Sondermüll-Annahme';
  if (l.length === 1) return l[0] === 'Altkleider' || l[0] === 'Glas' || l[0] === 'Altglas' ? (l[0] === 'Altkleider' ? 'Altkleider-Container' : 'Altglas-Container') : `${l[0]}-Container`;
  if (l.length && l.every((x) => /glas/i.test(x))) return 'Altglas-Container';
  return 'Wertstoff-Container';
}

// Farben der Ebenen im Design „Neon Style“ (Standard-Farben stehen oben in LAYERS)
const NEON_COLORS = {
  shops: '#B18CFF', food: '#FF8A3D', health: '#FF3B4E', money: '#2BF5A0', fuel: '#FCEE0A', toilets: '#4DA3FF',
  services: '#9AA7BD', parcel: '#E8C14A', recycling: '#9BFF3D', everyday: '#2FF5D2', tourism: '#FF4FD8', parking: '#5C8DFF',
  transit: '#2FE6F2', vehicles: '#5C8DFF', scooters: '#3DFFB8', cars: '#7C8CFF', bikes: '#7CFF6B', parklive: '#39FF6A', warnings: '#FF3B4E', air: '#B6FF3B', radiation: '#39FF6A', chargers: '#39FF6A', lez: '#39FF6A', lifts: '#39FF6A', trafficflow: '#FF3B4E', autobahn: '#FF9F1C', flights: '#a78bfa',
  ships: '#22d3ee', fuelprices: '#39FF6A',
  cameras: '#FF5A3D', alpr: '#FF2E6E', webcams: '#A970FF', speedcams: '#FF3B6B', signals: '#B8C0CC', windycams: '#8F6BFF',
  emergency: '#39FF6A', wifi: '#38C8FF', antennas: '#D9A23A',
  weather: '#4FB8FF', radar: '#3D9BFF', gauges: '#5C8DFF', quakes: '#FCEE0A',
  landvalue: '#FFC93D', wiki: '#B8C0CC', photos: '#F06BFF',
};
// Farben nach Messwert oder Zustand (grün = gut … rot = schlecht), im Neon-Design leuchtend. Liste, Schnellleiste und Karte nehmen dieselben.
const NEON_VALUES = { '#16a34a': '#39FF6A', '#65a30d': '#B6FF3B', '#ca8a04': '#FCEE0A', '#f59e0b': '#FFB52E', '#f97316': '#FF8A3D', '#ea580c': '#FF8A3D', '#dc2626': '#FF3B4E', '#7f1d1d': '#FF2EA6', '#581c87': '#B14DFF', '#64748b': '#9AA7BD', '#2563eb': '#5C8DFF', '#c026d3': '#F06BFF' };
for (const l of LAYERS) l.color0 = l.color;
let neonOn = false;
/** Farbe eines Eintrags im gewählten Design. Ohne eigene Farbe oder in der Standardfarbe seiner Ebene: Farbe der Ebene. */
export const toneOf = (def, color) => (!color || color === def.color0 ? def.color : neonOn && NEON_VALUES[color] || color);
// Ebenenfarben auf das gewählte Design umstellen
export function applyLayerPalette(style) {
  neonOn = style === 'neon';
  for (const l of LAYERS) l.color = (style === 'neon' && NEON_COLORS[l.id]) || l.color0;
}

// ------------------------------------------------------------------ Etagen (OpenStreetMap „level“)
/** „0;1“, „-2-0“, „-1.5“ → [-2, -1, 0 …]; Zwischengeschosse zählen zu den Etagen darüber und darunter */
export function levelsOf(t) {
  const out = new Set();
  for (const part of `${t?.level ?? ''};${t?.repeat_on ?? ''}`.split(/[;,]/)) {
    const m = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*(?:(?:-|–|bis|to)\s*(-?\d{1,3}(?:\.\d+)?))?\s*$/.exec(part); if (!m) continue;
    const a = Math.min(+m[1], +(m[2] ?? m[1])), b = Math.max(+m[1], +(m[2] ?? m[1])); if (b - a > 60) continue;
    for (let l = Math.floor(a); l <= Math.ceil(b); l++) out.add(l + 0);
  }
  return [...out].sort((a, b) => a - b);
}
/** refs: Bezeichnungen des Gebäudes selbst (Map Etage → Name) */
export const levelName = (l, refs) => refs?.get(l) || (l === 0 ? 'Erdgeschoss' : l < 0 ? `${-l}. Untergeschoss` : `${l}. Obergeschoss`);
export const levelShort = (l, refs) => { const r = refs?.get(l); return r && r.length <= 4 ? r : l === 0 ? 'EG' : l < 0 ? `−${-l}` : String(l); };
