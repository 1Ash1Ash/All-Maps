// Alle Funktionen der App für „Über die App“. Wird erst beim Öffnen der Seite geladen.
// Pflege: Bei jeder neuen Version hier ergänzen bzw. ändern und FEATURES_FOR auf die Version setzen – sonst bricht der Bau ab
// (Aufgabe checkFeatureList in app/build.gradle.kts). Ebenen und Kartenstile kommen von selbst aus dem Code dazu.
export const FEATURES_FOR = '1.59';

/** [Thema, Symbol, [[Funktion, Erklärung, neu seit?], …]] */
export const FEATURES = [
  ['Auto', 'car', [
    ['Zielführung', 'Nächstes Abbiegen, Ankunft, Restweg und Tempo; bis zu drei Strecken zur Wahl'],
    ['Stau und Sperrungen umfahren', 'Auf Autobahnen, auch während der Fahrt; Baustellen werden angezeigt'],
    ['Karte dreht sich mit', 'Fahrtrichtung oben, umschaltbar auf Norden oben', '1.59'],
    ['Punkt und Karte gleiten', 'Der Standort fährt gleichmäßig auf der Strecke statt zu springen', '1.59'],
    ['Spuren', 'Welche Spur passt – beim Abbiegen und beim Geradeausfahren, wo OpenStreetMap die Spuren kennt', '1.59'],
    ['Kreisverkehr', 'Bild mit deiner Ausfahrt; im Kreis zählt die App mit, wann du hinausfährst', '1.59'],
    ['Profil „Autofahren“', 'Eigene Ebenen und Einstellungen, die mit jeder Autofahrt angehen und danach wieder aus', '1.59'],
    ['Blitzerwarner', 'Meldet sich erst im Bereich eines festen Blitzers: Tempolimit, eigenes Tempo, Entfernung, Ton und Ansage, auch im Hintergrund. In Deutschland nur für Beifahrer erlaubt'],
    ['Tanken und Laden unterwegs', 'Tankstellen und Ladesäulen an der Strecke mit Preis, Umweg und freien Ladepunkten, wo gemeldet', '1.59'],
    ['Umweltzonen und Diesel-Fahrverbote', 'Hinweis, wenn die Strecke hindurchführt'],
    ['Parken am Ziel', 'Parkhäuser und Parkplätze in Laufweite, mit freien Plätzen, wo Städte sie melden; danach zu Fuß weiter'],
    ['Geparktes Auto', 'Speichern, auf der Karte setzen, zeigen oder zu Fuß hinführen, auch zum vorherigen Parkplatz; die App fragt nach jeder Autofahrt', '1.59'],
    ['Parkdeck und Stellplatz', 'Ebene, Platz und Notiz fürs Parkhaus', '1.59'],
    ['Parkzeit und Parkscheibe', 'Erinnerung vor Ablauf, auch bei geschlossener App; Parkscheibe mit richtig gerundeter Ankunftszeit', '1.59'],
  ]],
  ['Bus & Bahn', 'train-front', [
    ['Verbindungen suchen', 'Jetzt, zu einer Abfahrts- oder Ankunftszeit, früher und später'],
    ['Zwischenstopps mit Aufenthalt', 'Über andere Orte fahren', '1.59'],
    ['Fahrrad einplanen', 'Zum Halt, ab dem Ziel, beim Umsteigen oder zur Mitnahme, mit Zeitvergleich'],
    ['Gleise, Verspätungen, Ausfälle', 'Live, mit Umstiegszeit und anderen Anschlüssen'],
    ['Reisebegleitung', 'Schritt für Schritt mit Gleis, Ankunft und Restzeit'],
    ['Eigene Bahn auf der Karte', 'Live, auch wenn andere Symbole ausgeblendet sind'],
    ['Schnellere Verbindung', 'Wird unterwegs gesucht; bei verpasstem Anschluss wird neu geplant'],
    ['Ausstiegs-Wecker', 'Vibriert und meldet sich vor jedem Aussteigen; von Anfang an eingeschaltet, mit der Glocke je Fahrt aus', '1.59'],
    ['Abfahrten', 'Haltestelle antippen; ein Tipp auf die Abfahrt springt zum fahrenden Bus oder Zug'],
    ['Fahrkarten', 'Welches Ticket gilt, mit Link zum Anbieter'],
  ]],
  ['Fahrrad und zu Fuß', 'bike', [
    ['Zielführung', 'Eigene Rad- und Fußwege mit Abbiegehinweisen'],
    ['Leihräder, E-Scooter, Carsharing', 'Freie Fahrzeuge finden und direkt in der App des Anbieters öffnen'],
  ]],
  ['Jede Fahrt', 'navigation', [
    ['Sprachansagen', 'Musik wird kurz leiser; über Bluetooth oder den Lautsprecher des Handys, mit Hörprobe'],
    ['Ansagen bei ausgeschaltetem Bildschirm', 'Auto, Fahrrad und zu Fuß'],
    ['Display bleibt an', 'Beim Navi, immer oder nie – im Menü', '1.59'],
    ['Zwischenstopps', 'Bis zu fünf, auch während der Fahrt'],
    ['Neu berechnen', 'Automatisch, sobald du von der Strecke abkommst'],
    ['Weiterfahren ohne Internet', 'Läuft im Funkloch weiter und lässt sich nach einem Neustart fortsetzen'],
    ['Ankunftszeit teilen', 'Ein Tipp auf „Ankunft“; verschickt wird nur Text'],
    ['Querformat', 'Leiste an der Seite, alles Unnötige ausgeblendet; ein Tipp auf die Karte zeigt es kurz', '1.59'],
    ['Symbole ausblenden', 'Ein Knopf für eine ruhige Karte'],
    ['Strecken merken', 'Oft gefahrene Strecken mit einem Tipp suchen'],
  ]],
  ['Karte', 'map', [
    ['Karte drehen', 'Mit zwei Fingern; der Nordpfeil stellt sie zurück'],
    ['Mein Standort', 'Mit Blickrichtung und Genauigkeit'],
    ['Satellit', 'Ein Knopf für Luftbilder mit Straßennamen'],
    ['Historische Karten', 'Über die heutige gelegt, Deckkraft einstellbar'],
    ['Ebenen-Profile', 'Eigene Zusammenstellungen mit Name und Symbol'],
    ['Sammel-Symbole', 'Mehrere Dinge am selben Fleck teilen sich ein Symbol', '1.59'],
    ['In der Nähe', 'Alles Geladene nach Entfernung sortiert'],
    ['Eigene Punkte', 'Karte lange drücken: Koordinaten, Adresse, Name, Symbol und Farbe'],
    ['Markieren und Verfolgen', 'Flugzeuge, Schiffe, Busse, Bahnen und Orte im Blick behalten'],
    ['Geschlossene ausblenden', 'Nur zeigen, was gerade offen hat'],
  ]],
  ['Suche', 'search', [
    ['Orte, Adressen, Haltestellen', 'Verzeiht Tippfehler, Nahes zuerst'],
    ['Arten von Orten', 'Zum Beispiel „Apotheke“ oder „Spielplatz“ in der Nähe'],
    ['Eigene Punkte', 'Stehen in den Treffern oben'],
  ]],
  ['Details', 'info', [
    ['Öffnungszeiten', 'Offen oder zu, mit Feiertagen und Sonnenzeiten'],
    ['Bilder', 'Aus freien Quellen, mit Angabe des Fotografen'],
    ['Flugzeuge', 'Foto, Strecke und geflogener Weg; Rettung und Polizei hervorgehoben, Hubschrauber mit eigenem Symbol'],
    ['Spritpreise', 'In den Details der Tankstellen, je nach Land mit kostenlosem Schlüssel'],
    ['Öffentliches WLAN', 'Name, Kosten und Passwort, soweit eingetragen'],
  ]],
  ['Warnen und Beobachten', 'bell', [
    ['Umweltwarnungen', 'Wetter, Hochwasser, Luft, Strahlung, Beben und amtliche Warnungen rund um dich'],
    ['Beobachtungskreise', 'Melden und aufzeichnen, was im Kreis oder in einer eigenen Zone passiert; Export als Datei'],
  ]],
  ['Eigene Daten und App', 'settings', [
    ['Meine Fotos', 'Eigene Fotos auf der Karte, bleiben auf dem Gerät'],
    ['Eigene Quellen', 'GeoJSON, GPX, KML und CSV als Datei oder Adresse'],
    ['Sicherung', 'Speichern und einlesen, auf Wunsch automatisch und verschlüsselt'],
    ['Zwei Designs', 'Standard (hell, dunkel) und Neon Style, mit passendem App-Symbol'],
    ['Updates in der App', 'Suchen und installieren, auf Wunsch auch Beta-Versionen; während einer Zielführung kein Hinweis', '1.59'],
    ['Fehler melden', 'Vorausgefüllte Meldung ohne Standort und Schlüssel'],
    ['Sparsam', 'Zeichnet nur, was sich sichtbar bewegt, und ortet im Hintergrund nur so oft wie nötig', '1.59'],
    ['Alle Bildschirmgrößen', 'Kleine Handys, Falthandys, Tablets und geteilter Bildschirm', '1.59'],
    ['Kein Konto, kein Tracking', 'Alle Daten kommen direkt von den öffentlichen Quellen'],
  ]],
];

const minor = (v) => { const m = /^(\d+)\.(\d+)/.exec(v || ''); return m ? +m[1] * 1000 + +m[2] : 0; };
/** neu = mit dieser oder der vorigen Version dazugekommen */
export const isNew = (since, cur) => !!since && minor(cur || FEATURES_FOR) - minor(since) <= 1;
