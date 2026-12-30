# All-Maps

## ⬇️ Herunterladen & installieren
**[All-Maps.apk – neueste Vollversion herunterladen (1.63)](https://github.com/1Ash1Ash/All-Maps/releases/download/v1.63/All-Maps.apk)**

[Neueste Beta laden](https://github.com/1Ash1Ash/All-Maps/releases/latest/download/All-Maps.apk) – neue Funktionen zuerst, noch in Erprobung

1. Den Link oben auf dem Handy antippen (kein GitHub-Konto nötig).
2. Die heruntergeladene Datei öffnen und „Installieren“ wählen.
3. Beim ersten Mal fragt Android, ob der Browser Apps installieren darf → einmal erlauben.

Alle Versionen mit Änderungen: [Releases](https://github.com/1Ash1Ash/All-Maps/releases). Jede Änderung am Code erzeugt automatisch eine neue APK. Neue Versionen erscheinen zuerst als **Beta**; erst nach Erprobung werden sie zur normalen Version.

Updates: Die App prüft selbst auf neue Versionen (Einstellungen → Updates) und installiert sie auf Wunsch direkt – ohne Konto und ohne Token. Beta-Versionen gibt es nur mit dem Schalter „Beta-Updates“.

Fehler melden: Einstellungen → Fehler melden öffnet ein vorausgefülltes [Issue](https://github.com/1Ash1Ash/All-Maps/issues) mit Version und den letzten Programmfehlern – ohne Standort, Suchbegriffe und Schlüssel.

Android-App: öffentliche Daten auf einer Karte. Sie funktioniert wie NewPipe: kein eigener Server, kein Konto. Alle Daten kommen direkt vom Handy aus den öffentlichen Quellen.

## Bilder
<table>
<tr>
<td width="25%" align="center"><img src="screenshots/1-karte-neon.webp" alt="Karte im Neon-Look mit Ladenschildern" width="100%"><br><sub>Karte im Neon-Look mit Ladenschildern</sub></td>
<td width="25%" align="center"><img src="screenshots/2-navigation.webp" alt="Auto-Navigation mit Spuren und Tempolimit" width="100%"><br><sub>Auto-Navigation mit Spuren und Tempolimit</sub></td>
<td width="25%" align="center"><img src="screenshots/3-fahrrad.webp" alt="Fahrrad: Höhenprofil und Wetter" width="100%"><br><sub>Fahrrad: Höhenprofil und Wetter</sub></td>
<td width="25%" align="center"><img src="screenshots/4-bus-und-bahn.webp" alt="Bus und Bahn mit Verspätungen" width="100%"><br><sub>Bus und Bahn mit Verspätungen</sub></td>
</tr>
<tr>
<td width="25%" align="center"><img src="screenshots/5-karte-von-innen.webp" alt="Einkaufszentrum von innen" width="100%"><br><sub>Einkaufszentrum von innen</sub></td>
<td width="25%" align="center"><img src="screenshots/6-laden.webp" alt="Laden mit Öffnungszeiten" width="100%"><br><sub>Laden mit Öffnungszeiten</sub></td>
<td width="25%" align="center"><img src="screenshots/7-notfall.webp" alt="Notfall: Standort, 112, Notaufnahme" width="100%"><br><sub>Notfall: Standort, 112, Notaufnahme</sub></td>
<td width="25%" align="center"><img src="screenshots/8-karte-hell.webp" alt="Helle Karte" width="100%"><br><sub>Helle Karte</sub></td>
</tr>
</table>

<sub>Beispiele aus Berlin. Karten und Orte: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende.</sub>

## Datenebenen (einzeln schaltbar)
- **Orte & Geschäfte** (OpenStreetMap/Overpass, mit Auswertung der Öffnungszeiten): Geschäfte, Essen & Trinken, Gesundheit, Geld & Banken, Tanken & Laden, Toiletten & Trinkwasser, Behörden/Post/Polizei, Freizeit & Tourismus, Parken
- **Verkehr:** Bus & Bahn mit Live-Abfahrten und Fahrzeuge in Echtzeit (Transitous), Autobahn-Baustellen, -Staus und -Sperrungen (Autobahn GmbH), Flugzeuge (adsb.fi, optional adsb.lol), Schiffe in Reichweite offener Empfänger (Open Waters mit Daten von Kystverket, BarentsWatch, Fintraffic und Freiwilligen, bis Ende 2026 auch AISHub; danach an deutschen Küsten deutlich weniger), Verkehrsfluss auf allen Autobahnen und in Köln und Hamburg (mit eigenem TomTom-Schlüssel überall), Spritpreise in 84 deutschen Städten (Tankerkönig über InfraNode; mit eigenem kostenlosem Schlüssel überall), in Österreich (E-Control) und Frankreich (prix-carburants), Ampeln (OpenStreetMap), Ladesäulen live (OCPDB/MobiData BW), freie Parkplätze (ParkenDD, ParkAPI), Fahrradboxen live (ParkAPI), Umweltzonen und Diesel-Fahrverbote (Umweltbundesamt), Baustellen in Berlin (VIZ) und Baden-Württemberg (MobiData BW), Aufzüge der KVB Köln
- **Kameras & Blitzer** (OpenStreetMap): Überwachungskameras mit Blickrichtung, Kennzeichen-Scanner (ALPR), Live-Webcams, Blitzer; Wetterkameras (DWD), Webcams (foto-webcam.eu, Transport for London, Fintraffic, DGT in Spanien; mit eigenem kostenlosem Windy-Schlüssel weltweit)
- **Notfall & Infrastruktur** (OpenStreetMap): Notfall (Defibrillatoren, Notrufsäulen, Sirenen, Sammelplätze), öffentliches WLAN, Funkmasten
- **Wetter & Umwelt:** Wetter & Warnungen (DWD über Bright Sky), Regenradar mit Vorhersage in Deutschland (DWD über Bright Sky), weltweit RainViewer, Pegelstände (PEGELONLINE), Erdbeben (USGS), Bürger-Sensoren für Feinstaub und Lärm (Sensor.Community), Brände und Naturereignisse (NASA EONET, FIRMS), Polarlicht-Vorhersage (NOAA)
- **Zusätzliche Karten:** Unfallschwerpunkte (Unfallatlas), Starkregen-Gefahr (BKG), Blitze und Gewitter (DWD), Straßen-, Bahn- und Fluglärm (UBA, Eisenbahn-Bundesamt), Naturschutzgebiete (BfN), Radon (BfS), Grundstücksgrenzen (BB, HE, NI, SN), Bahnstrecken, Wander- und Radwege u. a.; Kartenstile von OpenStreetMap, basemap.de, amtliche Luftbilder aus zwölf Bundesländern, tägliche NASA-Satellitenbilder
- **Wissen & eigene Daten:** Wikipedia-Artikel, **Meine Fotos** (GPS-Positionen der eigenen Fotos, mit Datumsfilter, nur auf dem Gerät), **eigene Quellen** (GeoJSON, GPX, KML, CSV per Datei oder HTTPS-Adresse)
- **Wege:** Verbindungen mit Bus, Bahn und Fahrrad samt Reisebegleitung (Transitous), mit Empfehlung und Hinweis auf knappe Umstiege – mit der eigenen Bahn/dem eigenen Bus live auf der Karte; unterwegs automatische Suche nach schnelleren Verbindungen und Neuplanung bei verpasstem Anschluss. Auto, Fahrrad und zu Fuß mit Abbiegehinweisen, Zielführung und Neuberechnung beim Verlassen der Strecke (OSRM des FOSSGIS e. V., Ersatz: Transitous); Autorouten umfahren Staus und Sperrungen auf Autobahnen (Autobahn GmbH, Umfahrung über Valhalla des FOSSGIS e. V.), auf Wunsch mit Blitzerwarner
- **Ansagen:** die Stimme des Handys, eigene Stimmen im Piper-Format, die ohne Internet und ohne weitere App sprechen (eSpeak NG, ONNX Runtime), oder nur Signaltöne; gesprochen auf Deutsch oder Englisch, unabhängig von der App; auf Wunsch mit frechen Sprüchen
- **Unterwegs:** Zwischenstopps, Wetter auf der Strecke (Open-Meteo), Höhenprofil für Fahrrad und zu Fuß, Zuhause und Arbeit mit einem Tipp, Ansagen oder Signaltöne nach Wichtigkeit (auch bei ausgeschaltetem Bildschirm), Musiksteuerung, Ausstiegs-Wecker für Bus & Bahn, Weiterfahren ohne Internet, Ankunftszeit teilen, Parken am Ziel
- **Fähren:** auf Wunsch eingeplant oder gemieden, mit nächsten Abfahrten und Wartezeit (offene Fahrpläne, soweit vorhanden), Dauer, Takt, Betriebszeiten (OpenStreetMap) und Preis: offizielle Preise für 35 Fähren in Deutschland (mit Stand), sonst aus OpenStreetMap, soweit bekannt; ohne Gewähr, mit Link zum Betreiber
- **Autofahren:** Auto, Motorrad oder Wohnmobil (nach Höhe, Breite, Länge und Gewicht), Autobahn oder Maut meiden, Tempolimit (OpenStreetMap), Kosten der Fahrt, Pausen-Erinnerung mit Rastplätzen, gleitende Karte in Fahrtrichtung, Spuren und Kreisverkehr-Ausfahrten (OpenStreetMap, über Valhalla), Tanken und Laden an der Strecke, eigene Ebenen beim Autofahren, Blitzerwarner mit einstellbarer Vorwarnzeit, geparktes Auto oder Motorrad mit Parkdeck, Parkscheibe und Parkzeit-Erinnerung
- **Blitzerwarner:** standardmäßig aus. In einzelnen europäischen Ländern verboten oder eingeschränkt, auch in Deutschland während der Fahrt, selbst durch Beifahrer für den Fahrer (§ 23 Abs. 1c StVO). Es gilt das Recht des Landes, in dem du fährst; die App weist vor dem Einschalten darauf hin
- **Notfall:** Standort zum Vorlesen, 112 in der Telefon-App öffnen, nächste Notaufnahme, Defibrillator, Rettungspunkt und Giftnotruf (Angaben ohne Gewähr)
- **Tutorial** beim ersten Start und nach Updates, dauerhaft abwählbar
- Die vollständige Liste aller Funktionen steht in der App unter „Über die App“
- **Suche** nach Orten, Adressen, Haltestellen und Arten von Orten (Nominatim, Photon, Transitous), mit Filtern und Öffnungszeiten
- **Favoriten:** Läden und andere Orte merken, auf Wunsch mit Notiz; mit Stern auf der Karte, auch bei ausgeschalteter Ebene und ohne Netz, und über die Suche zu finden (auch über Wörter aus der Notiz)
- **Karten von innen:** Etagen, Läden und Räume von Einkaufszentren, Bahnhöfen und anderen Gebäuden, wo sie in OpenStreetMap eingetragen sind, mit Verzeichnis und Suche
- **Bewertungen:** offene Bewertungen aus Mangrove Reviews (CC BY 4.0), wo es welche gibt
- **Schilder:** eigene, selbst gezeichnete Schriftzüge für rund 245 bekannte Märkte, Läden, Tankstellen, Schnellrestaurants und Bäckereien (abschaltbar). Die App steht in keiner Verbindung zu diesen Unternehmen; Namen und Marken gehören ihren Inhabern

## Doppelte Einträge
- Orte: gleiche Kategorie + gleicher Name in ≤ 40 m → ein Eintrag (Haltestellen: ≤ 200 m), Angaben werden kombiniert
- Blitzer: Einträge in ≤ 50 m (je Fahrtrichtung oder Spur) → ein Symbol mit allen Richtungen und Tempolimits
- Abfahrten: gleiche Fahrt (Trip-ID oder Linie + Ziel + Zeit) nur einmal
- Fahrzeuge: gleiche Fahrt aus zwei Fahrplanquellen nur einmal
- Flugzeuge: über die ICAO-Adresse, die neueste Position gewinnt
- Schiffe: über die MMSI

## Sicherheit & Datenschutz

- Kein eigener Server, kein Konto, und die App meldet niemandem, wo du bist. Alle Daten kommen direkt von den öffentlichen Quellen.
- Was die Dienste sehen: die IP-Adresse und den angefragten Kartenausschnitt bzw. dessen Mitte. Der GPS-Standort selbst wird nur gesendet, wenn du ihn als Start oder Ziel einer Route verwendest (an den Routendienst) – ist die Karte aber auf dich zentriert, entspricht die Kartenmitte ungefähr deiner Position. Für mehr Anonymität kann die ganze App über Orbot (VPN-Modus) laufen.
- Nur verschlüsselte Verbindungen (HTTPS/WSS); keine Umleitung auf unverschlüsseltes HTTP.
- Fremde Daten (OSM, Fahrpläne, Flug-/Schiffsdaten, eigene Dateien) werden geprüft und vor der Anzeige entschärft;
  zusätzlich verhindert eine Content-Security-Policy das Ausführen von eingeschleustem Code.
- Beim Öffnen eines Ladens, Restaurants oder Ausflugsziels wird dessen Lage (bei nachträglich geänderten Bewertungen auch der Name) an Mangrove Reviews gesendet, um offene Bewertungen zu finden.
- Für Karten von innen fragt die App bei Einkaufszentren, Kaufhäusern und großen Bahnhöfen, die du nah heranzoomst, den Ausschnitt des Gebäudes beim OSM-Server ab (Angebot abschaltbar); der Plan bleibt danach auf dem Gerät gespeichert.
- Links aus Daten öffnen nur Web-, Karten-, Telefon- und Mail-Apps.
- **Orte aus anderen Apps (Beta 1.66):** „In Karten öffnen“ und „Teilen“ geben All-Maps nur den Text. Er wird auf dem Handy ausgewertet, Links darin werden nicht aufgerufen. Steht nur eine Adresse oder ein Name darin, geht dieser an die Ortssuche (Transitous, Nominatim, Photon). Gespeichert wird nichts.
- **Ort oder Standort teilen (Beta 1.69):** Name, Adresse und je ein Link auf openstreetmap.org und Google Maps gehen als Text an die App, die du auswählst, ohne Server dazwischen. All-Maps ruft die Links nicht auf; erst wer sie antippt, landet bei Google oder OpenStreetMap. Dein Standort wird nur verschickt, wenn du auf „Standort teilen“ tippst, einmalig und ohne sich mitzubewegen. Für die Adresse geht der Punkt an Transitous.
- **Daten ohne Schlüssel (Beta 1.69):** Für Spritpreise in Deutschland geht der Name der Stadt an InfraNode, für Schiffe der Kartenausschnitt an Open Waters. Deutsche Spritpreise werden nicht auf dem Gerät gespeichert.
- **Assistenten-Apps (Early Access, Beta 1.65):** Andere Apps auf demselben Handy bekommen nur Zugriff, wenn du sie in All-Maps erlaubst. Der erste Versuch wird immer abgelehnt. Die Freigabe gilt für Paketname und Signatur, „Standort und eigene Orte“ ist anfangs aus. Blitzerwarner, Fotos, Schlüssel, Updates und Notruf sind gesperrt. Es gibt keinen Netzwerk-Anschluss. Anleitung für Entwickler: [docs/ASSISTENT.md](docs/ASSISTENT.md).
- **Fehlerprotokoll (Beta 1.72):** Fehler der App stehen in einem Protokoll auf dem Gerät, ohne Koordinaten, Suchbegriffe und Schlüssel. Nur mit dem Schalter „Fehler automatisch senden“ (standardmäßig aus) und einem eigenen GitHub-Token gehen Programmfehler als öffentliche Meldung an dieses Projekt; eigene Namen und regionale Dienste sind darin ersetzt. Der Token bleibt auf dem Gerät und fehlt in jeder Sicherung.
- Keine Backups und keine Übertragung beim Gerätewechsel (API-Schlüssel und Foto-Positionen bleiben auf dem Gerät).
- Standort nur bei Bedarf (war er zuletzt an, sucht die App ihn gleich beim Öffnen), im Hintergrund pausiert (Ausnahmen, einzeln abschaltbar: Blitzerwarner, Umweltwarnungen, „Mein Verlauf“, Ausstiegs-Wecker und Abbiegeansagen während einer Zielführung); „Alle Daten löschen“ in den Einstellungen.
- **Mein Verlauf (Beta 1.72, standardmäßig aus):** hält Wege und Aufenthalte fest und zeigt dabei dauerhaft eine Benachrichtigung. Gespeichert wird nur auf dem Handy, mit AES-256-GCM verschlüsselt; der Schlüssel liegt im Android-Schlüsselspeicher. Nicht enthalten in Sicherung, Fehlermeldungen und Assistenten-Schnittstelle. Adressen schlägt die App nur auf Wunsch nach, dann geht die Lage des Aufenthalts an Transitous. Eine selbst gespeicherte GPX-Datei ist unverschlüsselt.
- Sprachansagen spricht die Sprachausgabe des Handys oder eine selbst geladene Stimme; eigene Stimmen rechnen nur auf dem Gerät. Zuhause und Arbeit, Favoriten und Notizen bleiben ebenfalls dort. Das Notfall-Fenster fragt für Adresse und nächste Hilfe deinen Standort bei OpenStreetMap-Diensten ab; angerufen wird nie von selbst. Letzte Strecken, der Parkplatz des Autos und die Parkzeit bleiben auf dem Gerät. „Ankunftszeit teilen“ übergibt nur einen Text (Ziel und Uhrzeit) an die App, die du auswählst.
- Im Hintergrund werden keine Daten nachgeladen (Ausnahme: Kommst du bei laufenden Abbiegeansagen von der Strecke ab, wird eine neue abgerufen); der Schiffs-Livestream wird nach 30 s getrennt.
- Automatischer Ersatz-Server für OSM-Abfragen nur innerhalb der EU; andere Server nur bei ausdrücklicher Wahl.
- Antwortgrößen und Abrufraten sind begrenzt (Fair Use der öffentlichen Dienste).
- GitHub-Workflow mit minimalen Rechten, gepinnten Aktionen und Prüfung des Gradle-Wrappers.

Änderungen: siehe [CHANGELOG.md](CHANGELOG.md).

## Bauen
`./gradlew assembleRelease` (Android SDK nötig) oder per GitHub Actions (`.github/workflows/build.yml`). Fürs Release bündelt esbuild (npm-Paket, feste Version mit geprüfter Prüfsumme) die Oberfläche; `assembleDebug` nutzt die Quelldateien direkt.
