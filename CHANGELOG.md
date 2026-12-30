# Änderungen

## 1.73 – Favoriten mit Notiz, Ansagen auf Englisch (Beta)
**Neu**
- **Favoriten mit Notiz:** Laden, Restaurant oder anderen Ort antippen, dann oben im Fenster „Zu Favoriten“ oder „Notiz“
  - Favoriten haben auf der Karte einen gelben Rand mit Stern. Sie bleiben zu sehen, auch wenn ihre Ebene aus ist und ohne Netz (abschaltbar)
  - Die Notiz steht im Fenster des Ortes und speichert sich beim Tippen von selbst
  - Die Suche findet Favoriten auch über Wörter aus der Notiz, und bei „Verbindung“ stehen sie als Vorschlag bereit
  - Im Menü heißt „Markierungen“ jetzt „Favoriten“: Läden und Orte mit Notiz, Zuhause und Arbeit, eigene Punkte, markierte Fahrzeuge. Orte, die du bisher markiert hattest, sind übernommen
  - Alles bleibt auf dem Handy und ist in der Sicherung enthalten
- **Sprache der Ansagen** (Einstellungen → Unterwegs): Deutsch oder Englisch, unabhängig von der App. Die App selbst bleibt deutsch, nur die Stimme spricht Englisch. Das hilft zum Beispiel bei GrapheneOS, dessen eigene Sprachausgabe bisher nur Englisch kann
  - Gilt für alle Ansagen: Abbiegen, Spuren, Blitzer, Tempolimit, Staus, Wetter, Pausen, Fähren, Bus und Bahn, Ausstiegs-Wecker und die frechen Sprüche, auch bei ausgeschaltetem Bildschirm
  - Lässt sich auch mitten in einer Fahrt umschalten
  - Kann dein Handy kein Deutsch, aber Englisch, bietet die App das Umschalten direkt an: neben der Hörprobe und in der Hilfe
  - Deutsche Straßen und Haltestellen spricht eine englische Stimme englisch aus. Damit sie nichts verschluckt, bekommt sie Umlaute, ß und Abkürzungen wie „Hbf“ ausgeschrieben
- Eigene Stimmen: Bei englischen Ansagen führt „Eigene Stimme laden“ zu den englischen Stimmen

**Behoben**
- **Symbole antippen, während die Karte mitläuft** (Fahrt oder Standort-Knopf): Kam der Tipp auf einem ausgelasteten Handy etwas später an, konnte er bis zu 90 Bildpunkte danebenliegen und das falsche oder gar kein Symbol öffnen. Der Fehler steckte in 1.72
- Die Einführung nach einem Update konnte sich über ein Fenster legen, das du direkt nach dem Start geöffnet hattest. Jetzt wartet sie bis zum nächsten Start
- Der Update-Hinweis erscheint nicht mehr, während du gerade tippst
- Ausstiegs-Wecker: Beim letzten Halt stand in der Leiste schon „Reise zu Ende“, während er noch klingelte. Jetzt steht dort „Gleich aussteigen“ mit dem Halt
- Allgemeine Verkehrsmeldungen klangen wie „Achtung, Achtung in 2 Kilometern“. Jetzt: „Achtung, Verkehrsmeldung in 2 Kilometern“. Sperrungen heißen „Sperrung“ statt „Gesperrt“
- Eigene Stimmen lasen „Köln Hbf. Hier aussteigen“ ohne Pause vor

## 1.72 – Mein Verlauf, Fehler automatisch melden, Schiffe mit Symbol (Beta)
**Neu**
- **Mein Verlauf** (Menü, anfangs aus): Die App zeichnet auf, wo du warst. Bleibst du länger an einem Ort, stehen dort Ort, Ankunft und Dauer, dazwischen die Wege mit Länge und Zeit. Läuft auch bei ausgeschaltetem Bildschirm, mit dauerhafter Benachrichtigung. Jeder Tag lässt sich auf der Karte ansehen, als GPX speichern oder löschen, auch einzelne Aufenthalte
  - Alles bleibt auf dem Handy, verschlüsselt mit AES-256; der Schlüssel liegt im Sicherheitsspeicher von Android. Auf Wunsch zusätzlich mit Fingerabdruck oder PIN geschützt. Der Verlauf fehlt absichtlich in Sicherungen, Fehlermeldungen und bei Assistenten-Apps
  - Einstellbar: Genauigkeit und Akku, ab wann ein Halt als Aufenthalt zählt, wie lange aufbewahrt wird, Adressen nachschlagen (anfangs aus)
- **Fehlerprotokoll:** Die App hält jeden Fehler fest, auch Abstürze, mit Stelle, Anzahl und den Schritten davor. Ansehen und löschen unter Einstellungen → Fehler melden
- **Fehler automatisch senden** (Schalter, anfangs aus): Neue Programmfehler gehen direkt aus der App an GitHub, ohne Webseite und ohne andere App. Nötig ist einmalig ein GitHub-Token, die App erklärt, wie du ihn bekommst. Ohne Standort, Suchbegriffe, eigene Namen und Schlüssel
- **Knopf „In Google Maps“** neben „In OpenStreetMap“ in den Ortsfenstern

**Behoben**
- **Schiffe** waren nur als Punkte zu sehen. Jetzt haben sie ein Schiffssymbol, das in Fahrtrichtung zeigt
- **Tippen während der Fahrt:** Auf ausgelasteten Handys kommt ein Tipp etwas später an. Drehte sich die Karte dabei mit, traf er daneben. Jetzt zählt die Stelle, die du beim Antippen gesehen hast
- **Am Ziel während einer Neuberechnung:** Kamst du an, während die App noch eine neue Strecke suchte, verschwand „Am Ziel“ wieder, und beim nächsten Start fragte sie, ob du die Fahrt fortsetzen willst. Das galt auch für Bus und Bahn
- **Fenster „Verbindung“ bei langsamem Netz:**
  - Getippte Orte schlägt die App erst nach. Das ist jetzt sofort zu sehen, vorher tat sich sekundenlang nichts
  - Wechseltest du die Reiseart, während noch mit dem Fahrrad verglichen wurde, hörte „Vergleiche mit dem Rad …“ nie auf
  - Ein Fahrrad, das du während der Suche dazunimmst, zählt jetzt mit. Ergebnisse zu geänderten Zwischenstopps erscheinen nicht mehr
  - Zugeklappte „Andere Anschlüsse“ gehen nicht mehr von selbst wieder auf
  - „Punkt auf der Karte wählen“ und dann doch anders entschieden: Der nächste Tipp auf die Karte setzt keinen Ort mehr
- **Suche nach Laden und Straße oder Ort:** „edeka potsdam“, „lidl leipziger straße“ oder „apotheke hauptstraße“ fand geladene Läden nicht, weil nur Wörter ganz am Anfang der Adresse zählten. Dasselbe galt für Läden, die du aus einer anderen App mit Name und Adresse öffnest
- **Bus und Bahn mit aktuellen Zeiten:** Halteliste, Verspätung und Gleise einer angetippten Fahrt blieben auf dem Stand vom ersten Öffnen, solange die App lief. Dadurch stand zum Beispiel „Hält gerade an“ bei einem Halt, den der Bus noch gar nicht erreicht hatte. Jetzt werden sie beim Öffnen neu geholt und bei offenem Fenster jede Minute aufgefrischt, ebenso die Abfahrtstafel einer Haltestelle
- **Anderer Anschluss während der Fahrt:** „Andere Anschlüsse“ änderte bei laufender Fahrt nur das Fenster. Leiste, Karte und Ausstiegs-Wecker blieben beim alten Anschluss. Jetzt geht die Fahrt mit dem gewählten Anschluss weiter, und offene Einzelheiten zeigen neue Verspätungen sofort
- **Karte nach einem Funkloch:** Kacheln, die ohne Netz nicht ankamen, blieben leer, bis man die Karte bewegte. Jetzt kommen sie von selbst nach. Bis dahin bleibt der unscharfe Ausschnitt der vorigen Zoomstufe stehen statt eines leeren Vierecks. „Aktualisieren“ holt fehlende Kacheln sofort
- **Standort im Hintergrund:** Startete Blitzerwarner, Ansage oder Ausstiegs-Wecker, während die App gerade nicht sichtbar war, lief der Dienst, bekam aber keinen Standort. Beim nächsten Öffnen der App heilt sich das jetzt selbst
- **Kaputte Antworten von Datenquellen:** Ein einzelner fehlerhafter Eintrag konnte eine ganze Ebene leeren, im schlimmsten Fall alle Symbole der Karte. Jetzt fehlt nur dieser Eintrag. Unvollständige Strecken und Verbindungen zeigt die App nicht mehr an
- Markierte Fahrten mit großer Verspätung verschwanden aus den Markierungen, bevor sie angekommen waren
- „Hier speichern“ beim geparkten Auto wartet kurz auf eine genaue Ortung. Setzt du das Auto in dieser Zeit selbst auf der Karte, bleibt es jetzt dort
- Legst du den Beta-Schalter um, während die App gerade nach Updates sucht, zählt jetzt die neue Einstellung
- Meldungen zu „Meine Fotos“ und eigenen Quellen konnten stehen bleiben, obwohl die Ebene schon aus war
- Am Abend vor der Umstellung auf Sommerzeit stand bei Abfahrten von morgen der falsche Tag
- Fotos, die auf ihre Seite bei Wikimedia Commons verweisen, fehlten im Fenster des Ortes
- Schließt du die App mit „Zurück“ und öffnest sie gleich wieder, konnten Neuberechnung der Strecke, Musikanzeige und Beobachtungskreise ausfallen
- Sehr voller Kartenspeicher wurde nicht immer aufgeräumt
- Schickt eine Messstation unerwartete Angaben, bleiben die übrigen Bürger-Sensoren jetzt sichtbar
- Der Text zu Updates brach bei vielen übersprungenen Versionen mitten im Wort ab

**Schneller**
- **Karte bei langsamem Netz:** Android holte höchstens drei bis sieben Kacheln gleichzeitig, und so lange warteten auch andere Dateien der App. Jetzt lädt die App bis zu zwölf je Kartenserver gleichzeitig, und eigene Dateien warten nicht mehr. Gemessen mit 24 Kacheln und 1,5 Sekunden Antwortzeit: erste Kachel nach rund 2 statt 5,6 Sekunden, letzte nach 3,9 statt 5,9. Was du schon weggeschoben hast, bestellt die App ab
- **Suche beim Tippen:** Bei sehr vielen geladenen Orten (Einstellung bis 20 000) rechnete die App nach jedem Buchstaben alles neu. Das dauert jetzt nur noch rund ein Zehntel so lange

## 1.71 – Tankpreise ohne Zeitüberschreitung, alle Profile auf einmal aus (Beta)
**Behoben**
- **Tankpreise: „Zeitüberschreitung“.** Im Fenster einer deutschen Tankstelle hat die App zusätzlich in Frankreich oder Österreich nachgefragt und auf beide gewartet. Antwortete dort niemand, stand der deutsche Preis erst nach 30 Sekunden da. War für die Tankstelle keiner bekannt, kam nur „Zeitüberschreitung“ statt einer Erklärung. Jetzt kennt die App die Landesgrenzen und fragt nur, wo der Preis herkommt. Direkt an der Grenze wartet sie auf das Nachbarland höchstens noch drei Sekunden
- Antwortet eine Preisquelle nach acht Sekunden nicht, folgt von selbst ein zweiter Versuch über eine neue Verbindung. Klappt auch der nicht, gibt es den Knopf „Erneut versuchen“
- Öffnest du schnell nacheinander zwei Tankstellen, kann der Preis der ersten nicht mehr im Fenster der zweiten landen
- Nach dem Wechsel zwischen WLAN und Mobilfunk oder nach einem Funkloch konnten Abrufe bis zu einer Minute lang ins Leere laufen. Das galt für alle Daten, nicht nur für Preise
- Tanken entlang der Strecke: Rund um Freiburg, Saarbrücken und Kaiserslautern fehlten die Preise ohne Schlüssel, weil die App diese Gegenden zu Frankreich zählte
- Österreich: Bei offenen Tankstellen ohne Preis stand „vielleicht geschlossen“. Richtig ist, dass dort nur die günstigsten der Umgebung mit Preis veröffentlicht werden. Das steht jetzt auch so da
- Mit eigenem Tankerkönig-Schlüssel: Antwortet Tankerkönig nicht, kommen nach fünf Sekunden die Preise der Städte ohne Schlüssel

**Neu**
- **Alle Profile auf einmal aus:** Schalter neben „Profile“ in der Ebenenliste. Noch einmal antippen schaltet genau die Profile wieder an, die vorher an waren. Auch das letzte Profil lässt sich jetzt einzeln abwählen. Was du ohne Profil einschaltest, bleibt an, bis du ein Profil antippst
- Gibt es für eine Tankstelle keinen Preis ohne Schlüssel, steht dort der Durchschnitt der nächsten Stadt mit Entfernung

## 1.70 – Symbole wieder antippbar, Google-Maps-Link, Kameras in Spanien (Beta)
**Behoben**
- **Symbole ließen sich nicht antippen**, solange der Blitzerwarner lief: Die Zeichenfläche seines roten Kegels lag durchsichtig über allen Symbolen und fing jeden Tipp ab. Das betraf auch die Vollversion 1.63
- Tippst du nach einem Suchtreffer schnell auf „Zurück“ oder öffnest etwas anderes, geht das Fenster des Treffers nicht mehr nachträglich darüber auf. Vorher konnte „Zurück“ in diesem Moment sogar die App schließen. Dasselbe gilt für Markierungen, das geparkte Auto und Bus oder Bahn aus der Abfahrtstafel
- Antwortet der Zwischenspeicher des Handys nicht (zum Beispiel, weil er beschädigt ist), lädt die App die Orte jetzt nach etwa zwei Sekunden aus dem Netz. Bisher blieb die Karte dann ganz ohne Symbole, und „Alle Daten löschen“ blieb hängen
- Tippst du die Suche weg, bevor die Treffer da sind, springt die Liste nicht mehr von selbst wieder auf. Die Treffer stehen da, sobald du das Suchfeld antippst
- Schließt du das Fenster „Verbindung“, während die Strecke noch berechnet wird, springt die Karte nicht mehr nachträglich dorthin und die Strecke bleibt nicht liegen. Beim nächsten Öffnen ist sie da
- Schiffe zeigen ihre Art in Worten statt „Typ 99“
- Liefert eine Kamera gerade kein Bild, steht das jetzt da, statt eines leeren Rahmens mit „Live“
- Geteilter Bildschirm: Während der Fahrt und mit Radarleiste liegen keine Knöpfe mehr übereinander
- Größere Tippflächen: gemerkte Strecken (die ganze Zeile zählt), Abfahrtszeiten der Fähren und unterstrichene Knöpfe

**Neu**
- **Teilen mit zwei Links:** „Ort teilen“, „Standort teilen“ und der Notfall-Text enthalten jetzt zusätzlich zum Link auf OpenStreetMap einen auf Google Maps. So öffnet ihn jeder in der App, die er hat. Die App selbst schickt dabei nichts an Google
- **Straßenkameras in Spanien:** knapp 2.000 Kameras der Verkehrsbehörde DGT in „Webcams weltweit“, ohne Schlüssel. Nicht dabei sind Katalonien, das Baskenland und die Kanaren. Einzelne Kameras liefern zeitweise kein Bild

## 1.69 – Mehr ohne Schlüssel, Ort teilen, viele Fehler behoben (Beta)
**Ohne Schlüssel und ohne Konto** (bisher brauchte man dafür einen)
- Neu: **Spritpreise** in 84 deutschen Städten bis 5 km um die Mitte, dazu in Österreich und Frankreich. Auch „Tanken unterwegs“ und die Fahrtkosten nutzen sie
- Neu: **Schiffe** mit Name, Ziel und Tempo, wo ein Empfänger in Reichweite ist. Weit herausgezoomt siehst du nur die fahrenden. **Ab 1. Januar 2027** fällt eine große Teilquelle weg: An deutschen Küsten sind dann deutlich weniger Schiffe zu sehen, vor Norwegen und Finnland bleibt es dicht
- Neu: **Verkehrsfluss**: Stau auf allen deutschen Autobahnen, dazu die Straßen in Köln und Hamburg
- Neu: **Webcams** in Deutschland und den Alpen, Straßenkameras in London und Finnland
- Die Schlüssel für Tankerkönig, TomTom und Windy sind jetzt freiwillig: Damit gibt es Spritpreise in ganz Deutschland, Verkehrsfluss auf allen Straßen und Webcams weltweit. Der Schlüssel für Schiffe entfällt

**Teilen**
- Neu: **„Ort teilen“** im Fenster eines Ortes: Name, Adresse und Karten-Link per WhatsApp, Signal oder SMS
- Neu: **„Standort teilen“** im Menü: einmalig, wo du gerade bist, mit Uhrzeit und Genauigkeit. Er bewegt sich nicht mit

**Schneller**
- Eine Route startet schneller, sobald dein Standort da ist
- Abfahrten laden schon, während die Karte zur gesuchten Haltestelle fliegt
- Leihräder, E-Scooter und Carsharing sind beim ersten Mal deutlich schneller da
- Verschiebst du die Karte, bricht die App alte Abfragen ab, statt auf sie zu warten
- „Tanken unterwegs“ zeigt die ersten Tankstellen nach wenigen Sekunden, der Rest kommt nach
- Amtliche Warnungen brauchen an einem neuen Ort 2 statt 29 Abfragen

**Behoben: Unterwegs**
- Ein bekannter Stau verschwand aus der Auto-Navigation, wenn der Verkehrsdienst kurz ausfiel
- Nach einem Funkloch dauerte eine neue Strecke bis zu einer Minute. Jetzt sind es höchstens 15 Sekunden
- Bus und Bahn: Fiel der Anschluss aus, stand das während der Fahrt nicht da. Auf dem Fußweg hieß es sogar „Zeit reicht“. Fuhr die Bahn doch, blieb „fällt aus“ stehen
- „Tanken unterwegs“: Bei langsamer Verbindung fehlten Tankstellen ganz, und Tankstellen ohne Preis standen als „Beste Wahl“ oben

**Behoben: Warnungen und Beobachten**
- War eine Quelle nicht erreichbar, sah es aus, als gäbe es keine Warnungen. Jetzt sagt die App, was fehlt. Das gilt auch für „Jetzt prüfen“
- Beobachtungskreise meldeten nach einer kurzen Störung alles als „verlassen“ und wieder „neu“
- Warnungen, Hochwasser und Erdbeben, die bei geschlossener App dazukamen, wurden nicht gemeldet
- Dasselbe Erdbeben kam doppelt, lange Warnungen alle drei Tage erneut, manche Wiederholung nachts um eins
- Wird eine Warnung hochgestuft, meldet die App das jetzt

**Behoben: Karte**
- Flugzeuge, Pegel, Erdbeben und Autobahn-Meldungen verschwanden bei einer kurzen Störung
- Der Verkehrsfluss fehlte nach dem Öffnen der App
- Kehrst du in die App zurück, lädt sie veraltete Ebenen sofort neu
- Bus und Bahn kamen nach einem Fehler erst nach einer Minute wieder
- Leihräder blieben nach einem Funkloch eine Stunde lang weg
- Karten von innen waren ganz weg, wenn nur ein Teil nicht lud

## 1.68 – Neue Datenquellen, flüssigere Karte (Beta)
**Neue Quellen** (alle ohne Schlüssel und ohne Konto)
- Neu: **Regenradar mit Vorhersage** in Deutschland: eine Stunde zurück und knapp zwei Stunden voraus, zum Abspielen oder Schieben. Darunter steht, wann es an deinem Ort anfängt oder aufhört. Im Ausland wie bisher der aktuelle Stand
- Neu: **Scharfe amtliche Luftbilder** aus zwölf Bundesländern statt nur NRW. Wo es keine gibt, kommt das normale Satellitenbild
- Neu: **Grundstücksgrenzen** in Brandenburg, Hessen, Niedersachsen und Sachsen, ganz nah herangezoomt
- Neu: **Blitze und Gewitter** in Deutschland, alle fünf Minuten neu
- Neu: **Lärmkarten** für Straße, Bahn und Flugzeuge, auch für nachts
- Neu: **Naturschutzgebiete, Nationalparke, Landschaftsschutz** und **Radon im Boden**
- Neu: **Baustellen und Sperrungen** in der Stadt Berlin und auf Landstraßen in Baden-Württemberg
- Neu: **Freie Fahrradboxen** an Bahnhöfen, bisher vor allem in Baden-Württemberg
- Neu: **Bürger-Sensoren** für Feinstaub, Lärm und Temperatur, weltweit
- Neu: **Brände und Naturereignisse** von NASA-Satelliten: Hitzepunkte, Waldbrände, Vulkane, Stürme
- Neu: **Wetterkameras** des Deutschen Wetterdienstes
- Neu: Im Wetterfenster steht die Chance auf **Polarlichter**
- Die Karten-Ebenen haben jetzt Überschriften und erklären ihre Farben. Einmal geladene Luftbilder, Lärm- und Schutzgebietskarten bleiben auf dem Gerät und sind auch ohne Netz da

**Schneller**
- Beim Verschieben und Zoomen hängt die Karte kürzer, wenn viele Orte geladen sind
- Die Karte dreht beim Abbiegen und mit zwei Fingern ruhiger
- Beim Tippen in der Suche hängt die App weniger als halb so lange, die Treffer sind dieselben
- Geladene Orte werden schneller auf dem Gerät gespeichert

**Außerdem**
- Behoben: Im Neon Style stand bei Messwerten „ΜSV/H“ statt „µSv/h“
- Zahlen im Wetterfenster und bei Erdbeben stehen jetzt mit Komma

## 1.67 – Bessere Verbindungen mit Bus und Bahn (Beta)
**Verbindungen** (überarbeitet)
- Behoben: Manchmal fehlte die beste Verbindung, manchmal stand ein Umstieg drin, der zu Fuß nicht zu schaffen war. Die Wege zwischen zwei Haltestellen wurden nur grob geschätzt. Jetzt werden sie auf der Karte berechnet
- Zusätzlich wird mit mehr Umsteigezeit gesucht. So steht neben einem knappen Anschluss auch der sichere
- Neu: **„Empfohlen“** zeigt die beste Mischung aus Ankunft, Umstiegen, Fußweg und Sicherheit der Anschlüsse. Dazu „Am schnellsten da“ und „Wenigste Umstiege“, wenn das andere Verbindungen sind
- Neu: Hinweis bei **knappen Umstiegen**, mit Zeit und Fußweg. Er kommt nur, wenn du beim Verpassen länger warten müsstest
- Überflüssiges fällt weg, zum Beispiel vier Umstiege für zwei gesparte Minuten. Verbindungen, die deutlich schneller sind oder am wenigsten Umstiege haben, bleiben immer stehen
- Fährt lange nichts, wird auch mit längerem Fußweg zum Bahnhof gesucht (bis 1 Stunde)
- Das gilt auch für Zwischenstopps, die Neuplanung unterwegs und Assistenten-Apps

**Außerdem**
- Behoben: Nach dem Ändern der Uhrzeit oder von „Abfahrt“ auf „Ankunft“ blieb die alte Liste stehen. Jetzt wird sofort neu gesucht
- Bei „Ankunft“ rollt die Liste gleich zur empfohlenen Verbindung

## 1.66 – Karten-App für andere Apps (Beta)
**Orte aus anderen Apps** (neu)
- Behoben: Bei **„In Karten öffnen“** fehlte All-Maps in der Auswahl. Jetzt steht es dort und zeigt den Ort mit Adresse und den Knöpfen für die Route
- Neu: All-Maps steht im **Teilen-Menü**. Du kannst Adressen, Koordinaten und Karten-Links schicken, auch mitten in einer Nachricht
- Versteht Links von Google Maps, Apple Karten, OpenStreetMap, Waze, Organic Maps, CoMaps, OsmAnd, HERE und Bing, dazu Plus Codes. Der Text wird nur auf dem Handy ausgewertet, die Links werden nicht aufgerufen
- Startet eine andere App die **Navigation**, öffnet sich gleich die Strecke dorthin
- In den Einstellungen unter „Orte aus anderen Apps“ legst du All-Maps als feste Karten-App fest und schaltest Karten-Links im Web ein
- Kurzlinks von Google Maps (maps.app.goo.gl) enthalten keinen Ort. Steht der Name oder die Adresse dabei, sucht All-Maps danach
- Während einer Zielführung bleibt die Fahrt an, der neue Ort lässt sich als Zwischenstopp einfügen

**Außerdem**
- Behoben: Assistenten-Apps konnten bei ausgeschaltetem Standort keinen Ort nur mit seinem Namen zeigen
- Suchtreffer stehen jetzt sichtbar über dem Info-Fenster und nicht mehr dahinter

## 1.65 – Schnittstelle für KI-Assistenten, Early Access (Beta)
**Assistenten-Apps** (neu, in den Einstellungen ganz oben)
- Neu: Ein KI-Assistent auf demselben Handy kann All-Maps benutzen: **Orte und Läden suchen, Öffnungszeiten, Routen und Verbindungen planen, Abfahrten abrufen, Orte zeigen, Zielführung starten und beenden, Ebenen und Ton schalten**
- **Jede App wird beim ersten Mal abgelehnt.** Erst wenn du sie in All-Maps erlaubst, geht es weiter. Erlaubnis gibt es in drei Teilen; „Standort und eigene Orte“ ist anfangs aus
- Du siehst, was die App zuletzt gemacht hat, und kannst den Zugriff jederzeit entziehen oder ganz ausschalten
- Trägt eine App plötzlich eine andere Signatur, fragt All-Maps neu und warnt dich
- Startet ein Assistent die Zielführung, steht oben, wer es war, mit einem Knopf zum Abbrechen
- Blitzerwarner, Fotos, Schlüssel, Updates und Notruf bleiben für andere Apps gesperrt
- Auskünfte gehen auch bei geschlossener Karte. Es gibt keinen Netzwerk-Anschluss und keinen Server: Alles läuft direkt zwischen den beiden Apps
- Für Entwickler: [Anleitung](docs/ASSISTENT.md) und eine fertige [Kotlin-Datei](docs/AllMaps.kt)
- **Early Access** heißt: Die Funktion ist neu, es fehlt noch etwas, und Namen oder Felder können sich ändern

## 1.64 – Standort schneller da, Abfahrten der Fähren auf der Strecke (Beta)
**Standort**
- War der Standort zuletzt an, sucht die App ihn jetzt **gleich beim Öffnen**. Bis du auf den Knopf tippst, ist er meist schon da
- Neu: Solange gesucht wird, zeigt die Karte sofort deinen **letzten Standort** (höchstens einen Tag alt) als blassen Punkt mit Alter, zum Beispiel „vor 3 h“. Er dient nur zur Orientierung und zählt nirgends als dein Standort
- Dauert es länger als zehn Sekunden, erklärt ein Fenster den Grund und öffnet die passende Android-Einstellung. Gerade in Gebäuden findet das Handy ohne „Network location“ (GrapheneOS) oder „Standortgenauigkeit“ (Google) oft gar nichts
- Neu: Gibt Android nur den ungefähren Standort heraus, sagt die App das und führt zur Berechtigung
- Abgesichert: Beim Öffnen und Neuladen kann die gerade gestartete Suche nicht mehr versehentlich wieder ausgehen
- Behoben: Routen ab „Mein Standort“ konnten an einem bis zu sechs Stunden alten Standort beginnen, ohne dass es dabeistand. Jetzt sucht die App erst neu und sagt dazu, wenn sie doch den letzten nehmen muss
- Behoben: Zielführung und „Hier parken“ konnten kurz einen Standort von vor einigen Minuten verwenden, bis ein neuer da war

**Fähren** (Auto, Motorrad, Wohnmobil, Fahrrad, zu Fuß)
- Neu: **Abfahrten:** Die Strecke zeigt die nächste Abfahrt, die du noch erreichst, wie lange du wartest und wann du drüben bist. Eine spätere Abfahrt kannst du antippen
- Neu: Wartezeit und Überfahrt zählen zur **Ankunftszeit** und beim Vergleich der Strecken. Musst du lange warten und bist über Land schneller, steht der Weg über Land oben
- Neu: Unterwegs stehen **Abfahrt, Wartezeit und Preis** in der Leiste. Schaffst du die Fähre nicht mehr oder fällt sie aus, sagt die App dir die nächste
- Nicht jede Fähre hat einen offenen Fahrplan. Dann rechnet die App mit dem bekannten Takt oder sagt, dass die Zeiten unbekannt sind

**Blitzerwarner**
- Der rechtliche Hinweis nennt jetzt nicht mehr nur Deutschland: In einzelnen europäischen Ländern ist ein Blitzerwarner verboten oder eingeschränkt, und es gilt immer das Recht des Landes, in dem du fährst

## 1.63 – Viele Neuerungen für unterwegs, mehr Tempo, Fehlerbehebung
Normale Version mit allem aus den Betas 1.59 bis 1.62 (Einzelheiten dort).

Neu gegenüber 1.58:
- Autofahren: Spuranzeige, Kreisverkehr mit Ausfahrt, Tempolimit, Autobahn oder Maut meiden, Motorrad und Wohnmobil, Kosten der Fahrt, Pausen-Erinnerung, Tanken und Laden unterwegs. Punkt und Karte gleiten, statt zu springen
- Blitzerwarner meldet sich so viele Sekunden vorher, wie du einstellst. Beim Autofahren gelten auf Wunsch eigene Ebenen
- Alle Wege: Ansagen, Töne oder stumm, Wetter auf der Strecke, Höhenprofil, Fähren mit Preisen, Musiksteuerung, eigene Stimmen
- Karte: Karten von innen, Schilder von rund 245 bekannten Ketten, Karte läuft mit dir mit, Knopf für die Blickrichtung, mehrere Profile gleichzeitig
- Aufgeräumtes Menü: nur noch das, was man oft braucht. Konnektoren, Sicherung, „Über die App“ und „Display bleibt an“ stehen jetzt in den Einstellungen, die ersten drei ganz oben
- Neue Suche, Zuhause und Arbeit mit einem Tipp, Notfall-Knopf, geparktes Auto mit Parkdeck und Stellplatz, Tutorial

Leistung:
- Die App startet rund ein Fünftel schneller als die letzte Beta. Trotz der vielen neuen Funktionen ist sie etwa so schnell da wie 1.58
- Ob ein Laden geöffnet hat, steht beim Start sofort da und wird nicht jedes Mal neu berechnet
- Lange Strecken und ihre Spuranzeige sind viel schneller berechnet, kein Ruckeln mehr beim Suchen und Umfahren
- Kleiner als die letzte Beta: rund 15 statt 18 MB. Gegenüber 1.58 (gut 3 MB) ist sie größer, weil die Technik für eigene Stimmen dabei ist
- Eigene Stimmen: Wiederkehrende Ansagen werden nur einmal berechnet, die nächste liegt schon bereit. So kommen sie pünktlich, auch nach langer Stille auf der Autobahn

Behoben:
- Standort: Manchmal kam er sehr spät oder gar nicht, vor allem auf Handys ohne Google-Dienste. Er kommt jetzt direkt vom Ortungsdienst des Handys, GPS und Netz gleichzeitig. Mehrmaliges Tippen startet die Suche nicht mehr von vorn. Dauert es länger, sagt die App, was hilft. Ist der Standort am Handy ausgeschaltet oder nicht erlaubt, führt ein Knopf in die richtige Android-Einstellung
- Das Menü war länger als viele Bildschirme und ließ sich nicht schieben. Quer kam man dadurch nicht an die Einstellungen
- Die Pausen-Erinnerung verlor nach einer neu berechneten Strecke Fahrzeit, und ihre Rastplätze passten dann nicht mehr
- Wer 200 eigene Punkte hatte und Zuhause, Arbeit oder das Auto speicherte, verlor dabei einen Punkt
- Das Notfall-Fenster zeigt deine Adresse auch während der Fahrt und bei langsamem Netz an und hält sie aktuell. Bisher blieb sie dann leer
- Nach einer abgebrochenen Ansage blieb die Musik manchmal leise
- Bei Orten, die rund um die Uhr offen sind, fehlte gleich nach dem Start der Wochenplan in den Details
- Im Update-Fenster standen Sternchen im Text der Neuerungen
- Das Tutorial zeigt nach dem Sprung von einer normalen Version zur nächsten alles, was neu ist

## 1.62 – Tempolimit, Motorrad und Wohnmobil, Notfall-Knopf, Zuhause und Arbeit, eigene Stimmen (Beta)
**Ansagen**
- Neu: **Eigene Stimmen laden:** fertige Computerstimmen im Piper-Format (.onnx und .onnx.json). Sie sprechen ohne Internet und ohne weitere App, auch auf Handys ohne deutsche Stimme (zum Beispiel GrapheneOS). Unter Einstellungen → Unterwegs → Stimme, dort auch das Sprechtempo. Die App wird dadurch größer (vorher gut 3 MB, jetzt rund 18 MB)
- Neu: **Freche Sprüche:** lockere Ansagen bei Start, Ziel, Blitzern und zu hohem Tempo. Standardmäßig aus; Abbiegehinweise bleiben klar

**Auto, Motorrad, Wohnmobil**
- Neu: **Tempolimit** neben deinem Tempo, wo OpenStreetMap es kennt. Auf Wunsch ein Ton, wenn du zu schnell bist
- Neu: **Autobahn meiden** und **Maut meiden**
- Neu: **Motorrad und Wohnmobil** als Fahrzeug, beim Wohnmobil passend zu Höhe, Breite, Länge und Gewicht
- Neu: **Was kostet die Fahrt?** Sprit oder Strom nach deinem Verbrauch und dem aktuellen Preis am Start, dazu der Fährpreis
- Neu: **Pausen-Erinnerung** nach zwei Stunden (einstellbar) mit Rastplätzen an der Strecke

**Alle Wege**
- Neu: **Wetter auf der Strecke** zu der Zeit, zu der du dort bist, mit Hinweis vor Starkregen, Sturm, Schnee und Glätte
- Neu: **Höhenprofil** für Fahrrad und zu Fuß
- Neu: **Songtitel** neben den Musikknöpfen (braucht deine Zustimmung in Android)
- Neu: **Zuhause und Arbeit** mit einem Tipp, in der Suche auch „nach Hause“

**Notfall und Karte**
- Neu: **Notfall** im Menü und während der Fahrt: Standort zum Vorlesen, Knopf für die 112 (öffnet nur die Telefon-App), nächste Notaufnahme, Defibrillator, Rettungspunkt und Giftnotruf
- Neu: **Schilder für Tankstellen, Schnellrestaurants, Cafés und Bäckereien**, zusammen rund 245 Ketten. Alle Schriftzüge sind selbst gezeichnet
- Behoben: Erklär-Fenster, die man aus den Einstellungen öffnet, lagen teils unsichtbar hinter der Seite
- Behoben: Die Liste „In der Nähe“ blieb leer oder unvollständig, wenn man sie öffnete, bevor alles geladen war
- Behoben: Lief die Karte mit dem Standort mit, blieb am Rand manchmal ein leerer Streifen. Jetzt lädt sie ein Stück voraus

## 1.61 – Fähren in der Routenplanung, Ansagen repariert, ruhigere Symbole, Ladenlogos abschaltbar (Beta)
- Neu: **Fähren einplanen** (Auto, Fahrrad, zu Fuß, Bus & Bahn): Die Strecke zeigt jede Fähre mit Dauer, Takt, Betriebszeiten und Preis. Für 35 Fähren in Deutschland sind die offiziellen Preise hinterlegt (mit Stand), sonst steht der Preis aus OpenStreetMap oder der Link zum Betreiber da. Mit „Fähre einplanen“ wählst du eine Fähre in der Nähe der Strecke, zum Vergleich steht eine Strecke ohne Fähre daneben
- Neu: Schalter **„Fähren erlaubt / Ohne Fähren“** bei der Verbindungssuche, für alle Reisearten. Fährt die Fähre zu deiner Zeit nicht mehr, sagt die App das und schlägt den Landweg vor
- Unterwegs: Hinweis „Auf die Fähre“ mit Preis; auf dem Wasser und in der Wartespur wird keine neue Strecke gesucht
- **Symbole werden beim Herauszoomen nur noch kleiner**: keine ausgefüllten Kästchen und keine Kurzzeichen statt der Ladenlogos mehr
- Behoben: Die Hervorhebung angetippter Objekte war an den Ecken abgeschnitten
- Behoben: **„Ansagen“ ließ sich nicht wieder einschalten**, wenn vorher „Töne“ oder „Stumm“ gewählt war, und „Probe hören“ in der Hilfe zur Stimme tat nichts. Beim Start einer Route mit Ansagen brach dadurch auch ein Teil des Starts ab (Fehler aus 1.60)
- Hörproben brechen jetzt immer ab, was gerade läuft, und sagen auch bei Tönen, wenn die Medienlautstärke auf 0 steht
- Neu: **Ladenlogos ein- und ausschalten** (Einstellungen, Darstellung). Aus: normale Symbole wie der Einkaufswagen
- Behoben (Neon Style): Am Standort-Knopf, in den Leisten der Innenpläne und an Fotos fehlte die Linie an den schrägen Ecken
- **Suche:** Nahe Treffer kommen vor gleichnamigen Haltestellen am anderen Ende der Welt, „Frankfurt Hbf“ findet zuerst den Hauptbahnhof Frankfurt. Apotheken, Museen, Hotels, Imbisse und bekannte Märkte werden öfter richtig erkannt; Namen mit „-burg“ gelten nicht mehr als Burg
- Behoben: Die Suche nach „Paris“ zeigte Parks in der Nähe statt der Stadt
- Behoben: Sehr lange Namen und Internetadressen machten das Infofenster breiter als den Bildschirm

## 1.60 – Karten von innen, neue Suche, Marktschilder, drei Ton-Modi, ruhige Karte beim Drehen (Beta)
**Einstieg**
- Neu: **Tutorial** beim ersten Start und nach Updates. Es zeigt, was neu ist, und fragt, welche Einstellungen du ein- oder ausschalten möchtest. „Nach Updates nicht mehr zeigen“ schaltet es dauerhaft ab

**Karte**
- Neu: **Karten von innen**, zum Beispiel für Einkaufszentren und große Bahnhöfe: Etage wählen, Läden und Räume antippen, im Verzeichnis nachsehen oder über die Suche finden. Den Plan gibt es überall, wo das Innere in OpenStreetMap eingetragen ist. Ein Knopf unten links bietet ihn an, abschaltbar unter Ebenen → Kartenansicht
- Neu: **Die Karte läuft mit dir mit**, sobald du den GPS-Knopf gedrückt hast, und hört erst auf, wenn du sie selbst verschiebst
- Neu: **Knopf für die Blickrichtung:** Er dreht die Karte dorthin, wohin du schaust. Noch einmal tippen: Norden ist oben
- Profile und ganze Ebenen-Gruppen schalten etwa ein Drittel schneller um
- Der Kompass gleicht jetzt den Unterschied zwischen magnetischem und echtem Norden aus
- Behoben: **Beim Zoomen und Drehen mit zwei Fingern** rutschten Symbole und Markierungen weg (Fehler aus 1.59). Sie bleiben jetzt fest an ihrer Stelle, auch bei schnellen Gesten, und die Richtungsanzeige dreht keinen ganzen Kreis mehr
- **Symbole werden beim Herauszoomen kleiner**, bei sehr vielen auf einmal noch etwas mehr
- Neu: **Schilder für über 120 Märkte und Ladenketten** auf der Karte, in der Suche und in den Details, im Neon Style als Leuchtschrift. Die Schriftzüge sind selbst gezeichnet, keine Originallogos
- Neu: Ebene **Ampeln**
- Symbole in der Ebenenliste haben dieselben Farben wie auf der Karte. Messwerte wie Radioaktivität und Luftqualität zeigen dazu ihre Farbstufen
- Neu: **Mehrere Profile gleichzeitig**, einzeln an- und abwählbar

**Suche**
- **Neu gebaut:** Jeder Treffer zeigt farbig, was er ist – Haltestelle, Laden, Adresse, Stadt und mehr –, dazu Öffnungszeit und Entfernung
- Neu: Filter, „Jetzt geöffnet“, Schnellknöpfe für häufige Arten von Orten und „Zuletzt gesucht“
- Eigene Punkte stehen oben, eine gleichnamige Haltestelle am selben Ort erscheint nicht noch einmal
- Behoben: Suchte man bei offenem Infofenster erneut, verdeckte das Fenster die unteren Treffer, und das neue Ziel öffnete sich nicht
- Neu: **Offene Bewertungen** (Mangrove Reviews) in den Details von Läden, Restaurants und Ausflugszielen, wo es welche gibt, und ein Knopf, der die Bewertungen bei Google öffnet

**Unterwegs**
- Neu: **Drei Ton-Modi** – Ansagen, nur Signaltöne oder stumm. Die Töne unterscheiden sich nach Wichtigkeit: sanft beim Abbiegen, deutlich beim Blitzer
- Behoben: Sprachausgaben wie die von GrapheneOS wurden nicht erkannt, die App verlangte trotzdem eine deutsche Stimme
- Neu: **Blitzerwarner warnt nach Zeit** statt nach Metern. Du stellst ein, wie viele Sekunden vorher; der nötige Bremsweg ist immer eingerechnet
- Neu: **Rechtlicher Hinweis vor dem Einschalten des Blitzerwarners**. Berichtigt: Bisher stand in der App, Beifahrer dürften ihn benutzen. In Deutschland ist er während der Fahrt verboten, auch wenn ein Beifahrer ihn für den Fahrer benutzt (§ 23 Abs. 1c StVO, OLG Karlsruhe 2023)
- Neu: **Musiksteuerung** in der Navigation: zurück, Pause, weiter
- Neu: **Der gefahrene Teil der Strecke verschwindet** hinter dir
- Neu: „Ebenen beim Autofahren“ steht direkt in der Ebenenliste
- Während einer Route sind Suchleiste und Knöpfe ausgeblendet; ein Tipp auf die Karte zeigt sie wieder
- Das Tempo ist größer und kräftiger
- Behoben: Die blaue Linie ruckelte, wenn man während der Fahrt auf den Standort-Knopf drückte
- Neu: Motorrad als Symbol für das geparkte Fahrzeug und für eigene Punkte

## 1.59 – Autofahren rundum neu, weniger Akku, Parken und Navigation im Querformat (Beta)
**Autofahren**
- Behoben: **keine Ansagen im Auto.** Kommt von der Sprachausgabe nichts, startet die App sie neu und nimmt sonst eine andere installierte. Bei fehlender deutscher Stimme, stummer oder sehr leiser Lautstärke steht ein Hinweis mit Knopf in der Leiste. In den Einstellungen: „Probe hören“ und die Wahl zwischen Handy-Lautsprecher und Bluetooth
- Neu: **Punkt und Karte gleiten** auf der Strecke statt zu springen, und die Karte dreht sich von Anfang an mit
- Neu: **Spuranzeige** beim Abbiegen und beim Geradeausfahren, wo OpenStreetMap die Spuren kennt, und ein Bild für den **Kreisverkehr** mit deiner Ausfahrt
- Neu: **Blitzerwarner nur im Bereich eines Blitzers**, dann groß mit Tempolimit und eigenem Tempo, Ton und gesprochener Ansage. Auf der Route zählt nur, was auf deiner Strecke liegt. In Deutschland ist die Nutzung während der Fahrt verboten (§ 23 Abs. 1c StVO)
- Neu: Profil **„Autofahren“** mit eigenen Ebenen und Einstellungen. Es geht mit jeder Autofahrt an und danach wieder aus
- Neu: **Tanken und Laden unterwegs** – Tankstellen und Ladesäulen an der Strecke mit Preis, Umweg und freien Ladepunkten, soweit gemeldet
- Neu: Ansagen bei ausgeschaltetem Bildschirm auch im Auto
- Neu: **„Display bleibt an“** im Menü: beim Navi, immer oder nie

**Parken**
- Neu: „Geparktes Auto“ fragt, was du willst: zum Auto, zu Fuß hinführen, hier neu speichern, auf der Karte setzen oder zum vorherigen Parkplatz
- Neu: Nach einer Autofahrt fragt die App, ob das Auto hier steht oder ob du es auf der Karte setzen willst
- Neu: Parkdeck, Stellplatz und Notiz fürs Parkhaus, dazu eine Parkscheibe mit richtig gerundeter Ankunftszeit

**Bus & Bahn**
- Der **Ausstiegs-Wecker** ist jetzt von Anfang an eingeschaltet, auch bei allen, die ihn noch nie benutzt haben. Die Glocke schaltet ihn für eine Fahrt aus, der Schalter in den Einstellungen dauerhaft
- Neu: Zwischenstopps mit Aufenthalt

**Weniger Akku, auf jedem Handy**
- Busse und Bahnen werden nur noch so oft gezeichnet, wie man es sieht. In der Messung sank die Rechenzeit der ruhenden Karte je nach Zoom um 60 bis 95 %
- Liegt eine Seite wie die Einstellungen über der Karte, ruht alles darunter
- Zeichenflächen werden wiederverwendet statt bei jeder Kartenbewegung neu angelegt; keine Unschärfe-Effekte und keine Dauer-Animationen mehr
- Im Hintergrund ortet die App seltener, solange du stehst oder der Ausstieg noch weit weg ist. Im Fahrzeug bleibt der Kompass aus

**Karte und Anzeige**
- **Querformat:** Leiste an der Seite, Unnötiges ausgeblendet, kein grauer Balken mehr neben der Kamera. Dazu Anpassungen für kleine Handys, Falthandys, Tablets und geteilten Bildschirm
- Mehrere Dinge am selben Fleck teilen sich ein Sammel-Symbol
- Behoben: Auf ausgelasteten Handys zitterten die Symbole beim Verschieben mit zwei Fingern noch immer
- „Parkhäuser live“ zeigt jede Quelle, sobald sie antwortet. Fällt eine aus, bleibt die andere stehen
- Hubschrauber haben ein eigenes Symbol
- E-Scooter und Leihräder: „Ausleihen“ öffnet die App des Anbieters statt einer Webseite, die es nicht mehr gibt
- **Während einer Zielführung keine Hinweise auf Updates**, auch keine Benachrichtigung. Sie kommen danach
- Neu: Liste aller Funktionen unter „Über die App“

## 1.58 – Fehlerbehebung, zuverlässigere Updates, flüssigere Zielführung
Normale Version mit allem aus den Betas 1.54 bis 1.57 (Einzelheiten dort).

**Neu gegenüber 1.53**
- Zielführung für Auto, Fahrrad und zu Fuß, dazu Bus & Bahn: mit Sprachansagen, Zwischenstopps, Neuberechnung und Weiterfahren ohne Internet
- Autorouten umfahren Staus und Sperrungen auf Autobahnen; Parken am Ziel
- Bus & Bahn: gebuchter Zug oder Bus live auf der Karte, Ausstiegs-Wecker, Suche nach schnelleren Verbindungen
- Geparktes Auto merken mit Parkzeit-Erinnerung, Ankunftszeit teilen
- Neue Ebenen und Karten, zum Beispiel Ladesäulen live, Umweltzonen, Starkregen-Gefahr und Luftbilder

**Updates**
- Bricht die Verbindung beim Herunterladen ab, versucht es die App bis zu zweimal erneut
- Die Suche nach neuen Versionen klappt auch, wenn GitHub gerade keine weiteren Anfragen annimmt. Ohne Netz sucht die App nach einer halben Stunde noch einmal
- Klarere Meldungen, wenn etwas nicht geht oder eine neue Version noch bereitgestellt wird

**Karte und Details**
- Behoben: Bahnlinien (z. B. RE 7) standen als „Überwachungskamera“ oder „WLAN“ mitten in der Landschaft
- Behoben: Leer stehende Läden erschienen als Geschäfte
- Angaben wie Küche, Art des Geschäfts, Fachrichtung oder Bezahlung stehen jetzt auf Deutsch da

**Verbindung und Zielführung**
- Behoben: Kam beim Tippen ein Ergebnis im Hintergrund an, waren Eingabe, Tastatur und Vorschläge weg
- Behoben: „Zielführung starten“ blieb stehen, obwohl schon ein neues Ziel eingegeben wurde
- Aufgeklappte Abbiegehinweise und Halte bleiben offen, wenn neue Zeiten oder die Verkehrslage dazukommen
- Die Karte läuft während der Zielführung flüssiger, Fenster und Menüs brauchen weniger Rechenleistung

**Darstellung**
- Benachrichtigungen haben ein eigenes Symbol in der Statusleiste statt eines gefüllten Kreises
- Auf schmalen Handys und mit großer Schrift wird nichts mehr abgeschnitten, Meldungen sind breiter

## 1.57 – Zwischenstopps, Ansagen bei ausgeschaltetem Bildschirm, Parkzeit-Erinnerung (Beta)
- Neu: **Zwischenstopps** für Auto, Fahrrad und zu Fuß, bis zu fünf – zum Beispiel erst tanken, dann zum Ziel. Beim Planen über „+ Zwischenstopp“, mit Ankunftszeit je Halt, umsortieren und entfernen. Auch während der Fahrt: Ort suchen oder antippen, dann „Als Zwischenstopp“. „Auslassen“ streicht den nächsten Halt, auch ohne Internet. Gemerkte Strecken behalten ihre Zwischenstopps
- Neu: **Abbiegeansagen auch bei ausgeschaltetem Bildschirm** oder in einer anderen App, für Fahrrad und zu Fuß. Eine Benachrichtigung zeigt den nächsten Schritt und die Ankunft. Wer von der Strecke abkommt, bekommt eine neue. Braucht unterwegs etwas mehr Akku; abschaltbar in den Einstellungen unter „Unterwegs“
- Neu: **Parkzeit-Erinnerung** beim geparkten Auto: 30 Minuten bis 3 Stunden oder bis zu einer Uhrzeit. Die Benachrichtigung kommt 5 bis 30 Minuten vorher und bei Ablauf, auch bei geschlossener App und nach einem Neustart des Handys. Antippen zeigt den Weg zum Auto
- Neu: **Ankunftszeit teilen** – ein Tipp auf „Ankunft“ in der Leiste, dann Messenger auswählen. Gilt für alle vier Reisearten. Verschickt wird nur der Text mit Ziel und Uhrzeit, kein Standort
- Die Suche ist jetzt auch während der Zielführung benutzbar

## 1.56 – Sprachansagen, Ausstiegs-Wecker, Parken am Ziel, sechs neue Quellen (Beta)
**Unterwegs**
- Neu: **Sprachansagen.** Auto, Fahrrad und zu Fuß: Abbiegehinweise rechtzeitig und noch einmal direkt davor, dazu Stau, Sperrung, Blitzer (bei eingeschaltetem Warner) und Ankunft. Bus & Bahn: Abfahrt mit Gleis, „Hier aussteigen“, Umstieg und neue Verbindung. Musik wird dabei kurz leiser. Aus- und einschalten mit dem Lautsprecher in der Leiste oder in den Einstellungen. Nutzt die Sprachausgabe des Handys, solange die App offen ist
- Neu: **Ausstiegs-Wecker** (Glocke in der Leiste bei Bus & Bahn, anfangs aus): vibriert und meldet sich etwa eine Minute vor jedem Aussteigen – auch bei ausgeschaltetem Bildschirm und bei Verspätung. Im Tunnel ohne Empfang nach der letzten bekannten Ankunftszeit
- Neu: **Weiterfahren ohne Internet.** Die Zielführung läuft im Funkloch weiter und rechnet neu, sobald wieder Netz da ist. Die letzten Strecken bleiben auf dem Gerät und werden ohne Netz angeboten. Wurde die App beendet, fragt sie beim nächsten Start, ob die Fahrt weitergehen soll
- Neu: **Geparktes Auto merken** – im Menü, durch langes Drücken auf die Karte oder bei der Ankunft. Zeigt, seit wann und wie weit weg es steht, und führt dorthin zurück. Fährst du dort mit der Auto-Zielführung los, wird der Merker gelöscht
- Neu: **Parken am Ziel.** Bei einer Autoroute auf Wunsch Parkhäuser und Parkplätze in Laufweite, mit freien Plätzen, wo Städte sie melden. Die Strecke führt dann zum Parkplatz und von dort zu Fuß weiter
- Autoroute: Umweltzonen und Diesel-Fahrverbote auf der Strecke werden angezeigt

**Neue Ebenen und Karten**
- **Ladesäulen live:** frei, belegt oder defekt, mit Leistung und Stecker, wo Betreiber es melden
- **Umweltzonen** und Diesel-Fahrverbote (Umweltbundesamt)
- **Starkregen-Gefahr:** wo sich bei seltenem und bei extremem Regen Wasser sammelt (BKG; noch nicht für Bayern und Baden-Württemberg)
- **Unfallschwerpunkte** für Auto, Fahrrad und Fußgänger (Unfallatlas der Statistischen Ämter)
- **Aufzüge in Köln**, defekte hervorgehoben (KVB)
- Kartenstile: **basemap.de** in Farbe und Grau, amtliche **Luftbilder NRW** (10 cm genau), **Satellitenbild von gestern** (NASA, jeden Tag neu, mit Wolken)
- **Parkhäuser live:** weitere Städte, u. a. Karlsruhe, Stuttgart und Freiburg

**Behoben**
- Nach einem Funkloch wartete die Zielführung bis zu drei Minuten mit der neuen Strecke

## 1.55 – Vier Reisearten, Stau-Umfahrung, automatisches Neuplanen (Beta)
- Neu: **Vier Reisearten.** „Route hierher“ gibt es jetzt mit Bus & Bahn, Auto, Fahrrad und zu Fuß – bei jedem Ort, Suchtreffer und eigenen Punkt; im Fenster „Verbindung“ lässt sich jederzeit wechseln. Alle vier mit Zielführung
- Neu: **Die Autoroute umfährt Staus und Sperrungen** und berücksichtigt Baustellen. Die Meldungen der Autobahn GmbH auf der Strecke werden angezeigt und eingerechnet; bei Vollsperrung oder ab etwa 5 Minuten Verzögerung wird eine Umfahrung gesucht und genommen, wenn sie schneller ist. Während der Fahrt wird alle paar Minuten neu geprüft. Gilt für Autobahnen – für andere Straßen gibt es keine freie Quelle
- Neu: **Von der Route abgekommen? Es wird neu gerechnet** – bei allen Reisearten. Bei Bus & Bahn auch, wenn der Anschluss verpasst ist, die Fahrt ausfällt oder du in der falschen Bahn sitzt: Die App erkennt, in welcher Bahn du bist, und plant von dort weiter
- Neu: **Während der Bahnfahrt** wird regelmäßig nach schnelleren Verbindungen gesucht, solange die App offen ist. Gibt es eine, erscheint ein Hinweis mit Umstieg, Gleis und Zeitgewinn – „Übernehmen“ oder „Nein“
- **Doppelte Blitzer** (oft je Fahrtrichtung oder Spur eingetragen) sind jetzt ein Symbol mit allen Richtungen und Tempolimits; der Blitzerwarner meldet sie nur noch einmal, auch im Hintergrund. Ebenso mehrere Kameras an einem Mast ohne gleiche Angaben, Fahrrad-Reparaturstationen und Wasserstellen
- **Öffentliches WLAN:** Name, Kosten und Passwort stehen dabei. Ohne Passwort steht „Nein“; ist in OpenStreetMap nichts dazu eingetragen, sagt die App das
- Behoben: Symbole zittern nicht mehr, wenn nach dem Zoomen noch zwei Finger auf der Karte liegen oder die Karte mit zwei Fingern verschoben wird

## 1.54 – Auto-Zielführung, eigene Bahn live, eigene Punkte in der Suche (Beta)
- Neu: **Mit dem Auto hierher.** Nach der Suche (auch bei Adressen und Städten), bei jedem Ort und eigenen Punkt gibt es neben „Mit Bus & Bahn“ jetzt „Mit dem Auto“; im Fenster „Verbindung“ lässt sich zwischen beidem umschalten. Bis zu drei Strecken mit Fahrzeit, Kilometern und Abbiegehinweisen
- Neu: **Zielführung im Auto** mit nächstem Abbiegen, Ankunft, Restweg und Tempo. Die Karte folgt dem Standort (nochmal auf den Pfeil tippen: Fahrtrichtung oben), beim Verfahren wird neu gerechnet, der Bildschirm bleibt an. Ohne aktuelle Verkehrslage und ohne Sprachansage
- Neu: Den **Blitzerwarner** direkt in der Zielführung ein- und ausschalten (Kamera-Knopf). In Deutschland ist er während der Fahrt verboten (§ 23 Abs. 1c StVO)
- Neu: Während einer Reise ist die **eigene Bahn oder der eigene Bus live auf der Karte** – auch wenn die Symbole ausgeblendet sind. Die Leiste zeigt, wo das Fahrzeug gerade ist und wie viele Halte es noch bis zu dir sind, unterwegs den nächsten Halt und wann du aussteigen musst. Antippen springt zum Fahrzeug; der nächste Anschluss ist ebenfalls zu sehen. Die Position ist aus Fahrplan und Echtzeit berechnet
- Suche: **Eigene gespeicherte Punkte** werden gefunden und stehen oben, auch bei Start und Ziel einer Verbindung. „Meine Punkte“ zeigt alle
- Suche: Treffer übersichtlicher in einer Zeile. Ist der Standort noch aus, wird er für „Mein Standort“ automatisch eingeschaltet

## 1.53 – Kürzere Ladezeiten, keine doppelten Container
- Start: Die Karte ist deutlich früher da – sie wartet nicht mehr auf gespeicherte Orte und Öffnungszeiten, die kommen direkt danach. Kein kurzes Aufblitzen in der falschen Farbe mehr
- Orte: Beim Einschalten einer Ebene wird nur diese geladen statt alle neu; Ausschalten und Wiedereinschalten braucht kein Internet. Schon einmal besuchte Stellen erscheinen sofort und werden danach aktualisiert
- Orte: Ist ein Kartenserver gestört, geht es sofort beim nächsten weiter; antwortet er nicht, wird nach ein paar Sekunden zusätzlich ein zweiter gefragt. Beim Weiterschieben wird die alte Anfrage abgebrochen statt abgewartet. Liefert ein Server nur veraltete Kartendaten, sagt die App das und fragt danach zuerst die anderen. Wer während einer Störung die Karte verschiebt oder neu lädt, wartet dadurch nicht mehr länger (vorher bis zu 2 Minuten)
- Flugzeuge, Schiffe, Verkehrsmeldungen, E-Scooter, Leihräder und Carsharing erscheinen, sobald die ersten Daten da sind – nicht erst, wenn die langsamste Quelle geantwortet hat
- Bilder zu Orten erscheinen einzeln, sobald sie da sind; Abfahrten an schon einmal geöffneten Haltestellen laden schneller
- Suche: Vorschläge kommen schneller; ein angetippter Treffer zeigt sofort Name und Route, die übrigen Angaben folgen
- Suche nach einer Art von Ort („Apotheke“, „Packstation“, „Spielplatz“ …) zeigt auch in Großstädten wirklich die nächsten – vorher konnten gerade die nahen fehlen
- Doppelte Symbole behoben: Mehrere Altglas-Container am selben Platz sind jetzt ein Symbol (die Details nennen alles, was dort angenommen wird). Ebenso Ladesäulen desselben Betreibers, Fahrradständer, Packstationen, Geldautomaten, Briefkästen, Spielplatzflächen und Fitnessgeräte, die direkt nebeneinander stehen. Plätze und Stecker werden dabei zusammengezählt
- Parkstreifen am Straßenrand: statt alle paar Meter ein „P“ nur noch eins je Abschnitt, wenn Straße, Gebühr und Regeln gleich sind; Behindertenplätze bleiben einzeln sichtbar
- Wertstoffhöfe erscheinen nur noch einmal und haben ein eigenes Symbol statt das eines Altkleider- oder Altglas-Containers
- Überwachungskameras: Hängen mehrere an einem Mast, zeigt das gemeinsame Symbol jetzt alle Blickrichtungen statt nur einer
- Öffnungszeiten: Angaben wie „bis Sonnenuntergang“ rechnen mit den echten Sonnenzeiten am Ort; „geöffnet/geschlossen“ wechselt auf der Karte von selbst
- Leistung: Zusammenführen doppelter Einträge und Auswerten der Öffnungszeiten viel schneller und in kleinen Portionen, damit Karte und Bedienung dabei nicht stocken

## 1.52 – Weniger Doppelungen, flüssigeres Zoomen (Beta)
- Doppelte Orte werden besser erkannt: „REWE“ und „REWE City“ am selben Fleck, „Café“ und „Cafe“, großes Gebäude und sein Punkt, Bäckerei als Geschäft und als Café, namenloser neben benanntem Eintrag, „S+U Alexanderplatz“ und „Alexanderplatz“
- Verschiedene Dinge verschwinden nicht mehr: Ladesäule neben gleichnamiger Tankstelle, Fahrrad- neben Autoparkplatz, Trinkwasser neben WC
- Wikipedia-Symbol, Spritpreis-Symbol und Parkplatz erscheinen nicht mehr zusätzlich, wenn dasselbe Objekt schon auf der Karte steht
- Leistung: Zoomen mit Live-Ebenen, eigenen Quellen und Fotos deutlich flüssiger (Symbole werden angepasst statt neu erzeugt); Fotos flackern beim Verschieben nicht mehr
- Fahrt: „Details“ zeigt die Zeiten mit Echtzeit; wer unterwegs eine andere Verbindung ansieht, hat danach wieder die laufende Fahrt auf der Karte
- Routensuche: nicht gefundene Eingaben bleiben zum Korrigieren stehen
- Beim Zoomen mit den Fingern bleiben die Symbole sichtbar
- Bilder: Logos und Karten aus Wikipedia werden nicht mehr als Foto des Orts gezeigt; nach einem Netzfehler werden Bilder beim nächsten Öffnen neu geladen
- Fehler melden: sehr lange Berichte und Emojis machen keine Probleme mehr

## 1.51 – Passende Bilder, keine doppelten Bilder, beendete Fahrten (Beta)
- Bilder zu Orten: Straßenfotos (Panoramax) nur noch, wenn die Kamera wirklich auf das Objekt blickt (höchstens 30 m entfernt, Blickrichtung ±35°); vorher kam oft ein beliebiges Foto aus der Umgebung
- Dasselbe Bild erscheint nicht mehr doppelt (z. B. einmal über Wikidata und einmal über Wikipedia)
- Markierte Busse und Bahnen werden nach Ankunft an der Endhaltestelle automatisch aus den Markierungen entfernt (mit Hinweis); Verspätungen werden berücksichtigt, solange das Fahrzeug noch fährt

## 1.50 – Fehlerbehebung, Leistung, Fehler melden (Beta)
- Neu: „Fehler melden“ (Einstellungen und Über die App) – öffnet ein vorausgefülltes GitHub-Issue mit App-Version, Systemversion, Design, Ebenen und den letzten Programmfehlern; ohne Standort, Koordinaten, Suchbegriffe und Schlüssel. Abgeschickt wird es erst von dir im Browser
- Fahrt: neuer Knopf in der Fahrtleiste blendet alle Kartensymbole aus/ein (Strecke, Standort und Ziel bleiben); nach der Fahrt kommen sie automatisch zurück
- Fahrt: Abfahrtsgleis wird auf dem Weg zum Bahnhof und beim Warten angezeigt, das Ankunftsgleis während der Fahrt, beim Umstieg das Gleis des Anschlusses; fehlt das Echtzeit-Gleis, gilt das Gleis laut Fahrplan
- Fahrt: Nach „Stopp“ verschwindet die Strecke von der Karte; beim Schließen/Öffnen des Routenfensters wird sie korrekt aus-/eingeblendet
- Start, Ziel und Halte der Strecke als richtige Symbole (auch im Neon Style), Fuß- und Radwege in Neonfarben
- Wikipedia-Artikel und andere Orte: „Mit Bus & Bahn hierher“ / „Von hier losfahren“
- Neon Style: Fahrtleiste mit abgeschrägten Ecken; Hinweise erscheinen über der Fahrtleiste
- Suche: Trefferliste schließt sich beim Antippen eines Treffers, beim Öffnen der Route und während der Fahrt zuverlässig (auch wenn eine Online-Antwort später kommt)
- „Zu meinem Standort“ von weit draußen: Symbole werden beim Hineinzoomen nicht mehr riesig aufgeblasen
- Leistung: Orte-Zeichnen schneller (zwischengespeicherte Schlüssel, Symbolbilder pro Marker), Fahrtleiste zeichnet nur bei Änderungen neu und pausiert im Hintergrund

## 1.49 – Beta-Updates standardmäßig aus (Beta)
- Der Schalter „Beta-Updates“ (Einstellungen → Updates) ist jetzt überall standardmäßig aus – auch auf bestehenden Installationen wird er einmalig ausgeschaltet. Wer neue Versionen sofort als Beta haben will, schaltet ihn ein; die Wahl bleibt danach erhalten

## 1.48 – Updates in den Einstellungen (Beta)
- Der ganze Update-Bereich (Suchen, Installieren, Beta-Updates, automatische Suche, Neuigkeiten) ist jetzt unter Einstellungen → Updates; „Über die App“ hat dafür einen Knopf, das Update-Banner öffnet direkt die Einstellungen

## 1.47 – Schalter für Beta-Updates (Beta)
- Neuer Schalter „Beta-Updates“ unter Einstellungen → Updates (auch unter Über die App): An = neue Versionen sofort als Beta, Aus = nur gründlich erprobte normale Versionen. Bei neuen Installationen standardmäßig aus; bestehende Installationen bekommen Betas weiter, bis man ihn ausschaltet

## 1.46 – Öffentliches Repository, Neon-Fotos (Beta)
- Das Repository ist jetzt öffentlich: Updates und Download brauchen kein GitHub-Konto und keinen Token mehr. Das Token-Feld ist entfernt, ein früher eingetragener Token wird vom Gerät gelöscht
- Neon-Optik auch für eigene Fotos: Foto-Markierungen auf der Karte mit rotem Rahmen und abgeschrägten Ecken, Zähler in Cyan; Foto-Raster und Vorschaubilder im selben Stil

## 1.45 – Rad-Vergleich, Fahrt starten, Miet-Links, kein Einfrieren mehr (Beta)
- Ab jetzt erscheint jede neue Version zuerst als **Beta** (neueste Funktionen, noch in Erprobung); erst nach gründlicher Fehlerbehebung und Leistungsverbesserung wird sie zur normalen Version. Unter Über die App → „Beta-Versionen erhalten“ abschaltbar (dann nur normale Versionen)
- Verbindungssuche: „Fahrrad einbeziehen“ vergleicht jetzt, ob du mit dem Rad schneller bist – am Anfang, ab einem Umstieg (statt auf den Anschluss zu warten) oder am Ende. Angezeigt wird, um wie viele Minuten das Rad schneller ist und wie lange die Strecke nur mit dem Rad dauert
- Neu: „Starten“ bei einer gewählten Verbindung – Leiste mit Ankunftszeit (inkl. Verspätung), Restzeit, aktueller Geschwindigkeit und dem nächsten Schritt („Zeit reicht“ / „zügig“ / „Anschluss gefährdet“); Echtzeit wird laufend nachgeladen; „Stopp“ beendet
- E-Scooter und Leihräder/-autos: großer Knopf „Diesen Roller mieten“ öffnet direkt dieses Fahrzeug in der App des Anbieters (wenn der Anbieter einen Link liefert, sonst die Anbieter-App)
- Gemerkte Punkte: Symbol (20 zur Auswahl) und Farbe (10 Farben oder eigene Farbe) frei wählbar
- Neon-Logo zweifarbig rot/schwarz und zentriert (auch App-Symbol)
- Einfrieren behoben: Zwei Finger am selben Punkt oder schnelles Zoomen + Drehen konnte die Karte dauerhaft blockieren – abgesichert. Große Antworten aus dem Netz blockieren die Oberfläche nicht mehr; hängende Anfragen werden nach einer Zeitgrenze abgebrochen; reagiert die Ansicht über 10 s nicht, lädt sie sich selbst neu
- GPS-Aussetzer (Tunnel, Zug) beenden die Standortanzeige nicht mehr; Öffnungszeiten-Berechnung begrenzt

## 1.44 – Verbindungssuche, eigene Punkte, historische Karten
- Neu: Verbindungssuche mit Bus & Bahn (neuer Knopf mit dem Routen-Symbol rechts über „Mein Standort“). Start und Ziel frei eingeben (Haltestelle, Adresse, Ort), „Mein Standort“ oder einen Punkt auf der Karte wählen; Start und Ziel tauschen
- Abfahrt jetzt, zu einer bestimmten Abfahrtszeit oder Ankunftszeit planen – auch Tage im Voraus; „Früher“/„Später“ lädt weitere Verbindungen
- Jede Verbindung mit Gleisen, Verspätungen (Echtzeit), Umstiegszeit („knapp“), Fußwegen, allen Halten, der Strecke auf der Karte und „Fahrzeug auf der Karte“; darunter die passende Fahrkarte
- Beim Umsteigen: „Andere Anschlüsse ab hier“ zeigt alle Anschlüsse ab dem Umstiegshalt mit Echtzeit – auch verspätete Züge, die man noch erreicht und die früher ankommen („schneller“); mit einem Tipp übernehmen
- Fahrrad einplanen: Rad zum Start-Halt, Rad ab dem Ziel-Halt, Rad beim Umsteigen (bei „Andere Anschlüsse“ werden auch Halte in Radnähe gesucht) und „Rad mitnehmen“ (nur Fahrten, in denen das Rad laut Fahrplan mitdarf – diese Angabe fehlt in vielen Gegenden noch)
- Strecken merken: oft gefahrene Strecken ohne Uhrzeit speichern (nur Start und Ziel) und mit einem Tipp neu suchen
- Neu: Karte lange gedrückt halten → Punkt mit Koordinaten (Dezimal und Grad/Min./Sek.) und Adresse; Koordinaten kopieren, beschriften und merken (rote Markierung mit Namen), mit Bus & Bahn hin- oder von dort losfahren, in einer Karten-App öffnen. Gemerkte Punkte unter Menü → Markierungen
- Neu: Historische Karten (Kartenstil → Historische Karten), über die aktuelle Karte gelegt, Deckkraft einstellbar: NRW Uraufnahme um 1840, Neuaufnahme um 1900, Topografische Karte 1936–1945; Berlin Hobrecht-Plan 1862 und Straube-Plan 1910; Hamburg 1925 bis 1990 in mehreren Jahrgängen. Liegt die Karte außerhalb, springt die Ansicht dorthin
- Verbindungssuche: Eingetippter, aber nicht ausgewählter Text wird beim Suchen automatisch gesucht; Enter startet die Suche; die Tastatur schließt beim Suchen
- Gemerkte Punkte und Strecken sind in der Sicherung enthalten

## 1.43 – Alle Halte direkt sichtbar, Wikipedia-Schalter
- Bus & Bahn: Direkt unter „Nächster Halt“ / „Hält gerade an“ gibt es jetzt den Knopf „Alle Halte anzeigen“; aufgeklappt springt die Liste zum aktuellen Halt (hervorgehoben). Lässt sich die Halteliste nicht laden, steht das dort, statt dass sie einfach fehlt
- Wikipedia-Einträge: Der Schalter „Alle Wikipedia-Artikel auf der Karte“ verschwand nach einem Augenblick wieder (der geladene Artikel hat ihn überschrieben) – er bleibt jetzt stehen

## 1.42 – Fahrkarten für Bus & Bahn
- Neu: Wer einen Bus, eine Tram oder einen Zug antippt, sieht unter „Fahrkarte“ direkt, welches Ticket man braucht, mit Link
- Nah- und Regionalverkehr in Deutschland: Hinweis „Deutschlandticket gilt“ (Link zu deutschlandticket.de) und Einzelfahrt beim Verkehrsverbund der Gegend (u. a. HVV, VBB, MVV, VRS, VRR, RMV, VVS, KVV, VRN, RVF, VVO, MDV, VGN, GVH, VBN, AVV, Wiener Linien)
- Züge: „Fahrkarte bei bahn.de“ vom nächsten Halt bis zum Ziel, die Verbindungssuche ist schon ausgefüllt (Bahnhöfe, Abfahrtszeit)
- ICE/IC/EC/Nachtzug: Hinweis, dass das Deutschlandticket nicht gilt, mit Link zu bahn.de; FlixBus/FlixTrain: Link zu Flix
- Im Ausland: Ticket- und Tarifseite des Verkehrsunternehmens aus dem Fahrplan, Schweiz SBB, Österreich ÖBB
- Haltestellen zeigen unter den Abfahrten, welches Ticket hier gilt (Deutschlandticket, Verkehrsverbund); für ein Ticket bis zum Ziel die Abfahrt antippen
- Gleise: Bahnhöfe mit Namen wie „Frankfurt (Main) Hauptbahnhof“ oder „S Ostbahnhof (Berlin)“ werden bei der Bahn jetzt gefunden, dadurch fehlen seltener Gleisangaben

## 1.41 – Umweltwarnungen, Bilder, Recycling, Spritpreise, flüssiger
- Neu: Umweltwarnungen (Einstellungen → Umweltwarnungen). Prüft alle 10 Minuten in einem einstellbaren Umkreis um deinen Standort (1–100 km) und meldet per Benachrichtigung, wenn etwas aus der Norm fällt: Unwetterwarnungen des DWD, extreme Wetterwerte (Sturmböen, Hitze, strenger Frost, Starkregen, hoher UV-Index), NINA-Warnungen (Gefahrstoffe, Großbrände, Trinkwasser …), Erdbeben, Hochwasser an Pegeln, erhöhte Radioaktivität, schlechte Luft und auf Wunsch starker Pollenflug. Jede Art einzeln abwählbar, „Jetzt prüfen“-Knopf, Verlauf der letzten Warnungen. Läuft auf Wunsch auch im Hintergrund
- Neue Ebene „Recycling & Entsorgung“: Altglas- und Altkleider-Container, Papier, Batterien, Wertstoffhöfe, Sondermüll-Annahme, Schrottplätze; in den Details steht, was angenommen wird
- Neue Ebene „Alltag & Nützliches“: Bücherschränke, Verschenkboxen, Fahrrad-Reparaturstationen, Luftpumpen, Spielplätze, Hundeauslauf, Grillplätze, Outdoor-Fitness, Telefonzellen, Wasser für Wohnmobile
- Bilder in den Ortsdetails aus mehreren offenen Quellen: Bildangabe in OpenStreetMap, Wikimedia Commons, Wikidata, Wikipedia und Straßenfotos von Panoramax (jeweils mit Quelle; Antippen öffnet das Original)
- Tankstellen zeigen in den Details ihre aktuellen Spritpreise (Österreich und Frankreich ohne Schlüssel, Deutschland mit kostenlosem Tankerkönig-Schlüssel – Knopf zum Eintragen direkt in den Details)
- Ausführlichere Details: Kraftstoffsorten, Ladestecker und Leistung, Plätze, Gebühr, draußen sitzen, zum Mitnehmen, Lieferung, vegetarisch/vegan, WLAN, Toiletten, Rollstuhl, Sterne, Stockwerk, Wikipedia-Link, Stand der Angaben u. v. m.
- Suche: Wer ein Restaurant, einen Laden o. Ä. antippt, landet nicht nur dort, sondern bekommt sofort die Details mit Öffnungszeiten
- Ebenen-Fenster: jede Gruppe hat einen Schalter, um alle ihre Ebenen auf einmal aus- und wieder einzuschalten (merkt sich, was an war); ebenso die Karten-Ebenen
- App-Symbol wechselt jetzt automatisch mit dem Design (Neon Style ↔ Standard); das Neon-Symbol hat auch eine eigene Fassung für „Designsymbole“ unter Android
- Update-Hinweise: Das Update-Fenster zeigt die Änderungen direkt an; wurden Updates übersprungen, stehen die Änderungen aller verpassten Versionen darin (bisher fehlte die Änderungsliste in den Update-Texten ganz)
- Zoomen flüssiger: nach dem Zoomen werden die Orts-Symbole in einem Durchgang statt einzeln neu gezeichnet, Namensschilder in kleinen Portionen angelegt und die übrigen Ebenen im nächsten Bild – gemessen rund halb so viel Rechenzeit, kürzerer Hänger am Ende der Geste
- Karte bleibt beim Heranzoomen scharf: Es wird nicht mehr über die echte Auflösung der Kartenkacheln hinaus vergrößert (größte Zoomstufe jetzt 19 statt unscharfer 20); Kartenstile mit geringerer Auflösung (Dunkelgrau, Topografie, ÖPNV) laden ab ihrer Grenze scharfe OpenStreetMap-Kacheln im passenden Farbton nach
- Bus & Bahn wackeln beim starken Heranzoomen nicht mehr seitlich hin und her, sondern fahren gerade auf ihrer Linie (Position wird nicht mehr auf ganze Pixel gerundet; Korrekturen der Live-Position werden weich eingeblendet)
- Overpass-Fehler „alle Server nicht erreichbar“ behoben: Server, die eine Fehlerseite statt Daten liefern, werden erkannt; die App versucht es kurz erneut, wechselt den Server (neu: overpass.openstreetmap.fr) und wartet bei Störungen schrittweise länger; verständlichere Meldung
- Neon Style: Bei „Alle“ in „In der Nähe“ fehlte die Neonlinie an der Ecke; die Schrägen an den abgeschrägten Ecken sind jetzt genauso dick wie die geraden Kanten (vorher teils bis fast doppelt so dick, v. a. bei den Symbolen in Listen)

## 1.40 – Flüssiger, neue Quellen ohne Schlüssel
- Bus & Bahn fahren jetzt gleichmäßig über die Karte, statt jede Sekunde ein Stück zu springen (ab Zoomstufe 14; weiter draußen bewegen sie sich ohnehin kaum sichtbar, das schont langsame Handys)
- Blitzerkegel dreht beim Drehen des Handys weich mit, statt verzögert nachzuspringen; er hat eine eigene Zeichenfläche, Drehen zeichnet nicht mehr alle Orte neu
- Neue Ebene „Leihräder“: freie Räder, E-Bikes, Lastenräder und Stationen (nextbike, Call a Bike, Donkey, MyRadl u. a.)
- Neue Ebene „Warnungen (NINA)“: amtliche Warnungen mit Warngebiet auf der Karte (Gefahrstoffe, Großbrände, Trinkwasser, Bombenfunde, Hochwasser, Polizei)
- Neue Ebene „Luftqualität & Pollen“: Messstationen des Umweltbundesamts mit Luftqualitätsindex und Messwerten, dazu Pollenflug; außerhalb Deutschlands Vorhersagewerte (Open-Meteo/CAMS)
- Neue Ebene „Parkhäuser live“: freie Plätze in Parkhäusern (ParkenDD, u. a. Dresden, Nürnberg, Karlsruhe, Freiburg, Heidelberg, Ulm, Wiesbaden, Basel, Zürich); Städte mit veralteten Daten werden nicht als live gezeigt
- Neue Ebene „Radioaktivität“: Messwerte der rund 1700 Sonden des Bundesamts für Strahlenschutz
- Alle neuen Quellen brauchen keinen Schlüssel und kein Konto
- Keine Meldung mehr „keine E-Scooter / keine Carsharing-Autos in der Nähe“
- Der Hinweis „näher heranzoomen“ verschwindet sofort beim Heranzoomen, nicht erst wenn die Ebene fertig geladen hat
- Carsharing-Stationen, an denen nur Fahrräder stehen, erscheinen nicht mehr als Carsharing

## 1.39 – Blitzerkegel einstellbar
- Breite des Blitzerkegels einstellbar (Einstellungen → Blitzerwarner → „Breite des Kegels“: 30°, 60°, 90° oder 120°; Standard 60° wie bisher); gilt für die Anzeige auf der Karte und für die Warnung im Hintergrund

## 1.38 – Aufgeräumt, schneller, bessere Suche, Neon-Logo
- Keine doppelten Bedienelemente mehr: Ebenen nur noch über den „Ebenen“-Chip, Satellitenkarte nur über den runden Knopf rechts, OSM-Karten-Ebenen nur im Ebenen-Fenster; „Quellen & Lizenzen“ ist jetzt Teil von „Über die App“
- Neu oben rechts: „In der Nähe“ – alles Geladene der eingeschalteten Ebenen nach Entfernung sortiert (zu dir oder zur Kartenmitte), mit Richtung und Filter je Ebene; Antippen öffnet die Details
- Standort schneller: der letzte bekannte Standort erscheint sofort, eine grobe Ortung nach Bruchteilen einer Sekunde, das genaue GPS ersetzt sie (ungefähre Position blasser)
- Quellen schneller: Datenebenen zeigen beim Start sofort ihren letzten Stand (Live-Daten bis 3 Minuten alt) und aktualisieren dann; Carsharing/E-Scooter fragen Anbieter-Verzeichnis und Transitous gleichzeitig ab
- Karten-Ebenen (Wanderwege, Gleise, Radrouten …) flüssiger: Kacheln werden erst geladen, wenn die Karte ruht (gemessen beim Ziehen 0 statt 36 Kachel-Abrufe, insgesamt rund 45 % weniger)
- Suche: Vorschläge schon beim Tippen – Haltestellen, Orte und Adressen (tippfehlertolerant, nahe zuerst), „Apotheke in der Nähe“-Vorschläge, passende Ebenen zum direkten Einschalten und die zuletzt gewählten Treffer beim Antippen des leeren Suchfelds; Ortsarten auf Deutsch
- Neon Style: eigenes App-Logo im Menü und unter „Über die App“; App-Symbol auf dem Startbildschirm umschaltbar (Einstellungen → Darstellung)

## 1.37 – Blitzerwarner im Hintergrund
- Blitzerwarner läuft auf Wunsch auch im Hintergrund (Einstellungen → „Auch im Hintergrund warnen“, standardmäßig an): ein Standort-Dienst mit dauerhafter Benachrichtigung prüft den Kegel weiter und warnt per Benachrichtigung mit Ton und Vibration, auch bei gesperrtem Bildschirm. Beenden über den Knopf in der Benachrichtigung oder durch Ausschalten des Standorts
- Neon Style: Blitzer-Anzeige und Auswahl-Rahmen von Flugzeugen/Schiffen mit durchgehender Neonlinie an den abgeschrägten Ecken

## 1.36 – Carsharing, Blitzerwarner, Auswahl hervorgehoben
- Neue Ebene „Carsharing“ (Live-Verkehr): mietbare Autos und Transporter von Stadtmobil, Flinkster, Die Grüne Flotte, naturenergie sharing, Deer u. a. (über Transitous und offene GBFS-Feeds); Stationen mit freien Fahrzeugen und Modellen, Transporter mit eigenem Symbol, Buchungs-Link
- Blitzerwarner (Einstellungen → Blitzerwarner): sucht in einem Kegel vor dir (Fahrt- bzw. Blickrichtung, Reichweite 500 m – 2,5 km) nach fest installierten Blitzern und warnt mit Anzeige, Ton und Vibration; der Kegel ist auf der Karte zu sehen
- Angetippte Orte, Fahrzeuge, Flugzeuge und Schiffe werden hervorgehoben (größer, mit Lichthof), solange ihre Details offen sind
- Bus/Bahn antippen: Liegt auf einem Halt der Strecke schon ein Haltestellen-Symbol, wird kein zusätzlicher Punkt mehr gezeichnet – das Symbol selbst bekommt den Ring in Linienfarbe, die nächste Haltestelle einen gelben
- Fehlerbehebung: Nach dem Ausrichten über den Kompass standen die Symbole verdreht

## 1.35 – Bodenrichtwerte
- Neue Ebene „Bodenrichtwerte“ (Gruppe „Grundstücke & Immobilien“): Grundstückswerte in €/m², Stand 01.01.2026, direkt von den offenen BORIS-Diensten der Länder Berlin, Brandenburg, Hamburg, Hessen, Mecklenburg-Vorpommern, Niedersachsen, Nordrhein-Westfalen, Sachsen und Thüringen
- Richtwertzonen mit Werten auf der Karte (ab Zoomstufe 12, Berlin ab 14 mit farbigen Zonen nach Preis); nur die Länder im Bild werden geladen
- Antippen zeigt den Bodenrichtwert der Stelle: Nutzung, Lage, Stichtag, Entwicklungszustand, Geschossflächenzahl, Gutachterausschuss, weitere Richtwerte (z. B. Hamburg je Nutzungsart), Link zu Erläuterungen und zum offiziellen Landesportal
- Das bundesweite BORIS-D lässt keine fremden Apps zu; Bayern, Baden-Württemberg, Saarland und Schleswig-Holstein bieten keine offenen Dienste an

## 1.34 – Neon Style: Rahmen an abgeschrägten Ecken
- Neon Style: Der leuchtende Rahmen läuft jetzt auch über die abgeschrägten Ecken (Suchleiste, Chips, Knöpfe, runde Schaltflächen rechts, Fenster, Symbole in Listen, Ebenen-Fenster) – vorher war die Schräge offen
- Neon Style: „Ebenen“-Chip und Hauptknöpfe haben keinen grauen Rand mehr, sondern einen in ihrer Farbe

## 1.33 – Elemente bleiben auf der Karte gepinnt
- Zoomen mit zwei Fingern: Flugzeuge, Schiffe, Standortpunkt und Haltestellen-Namen bleiben exakt an ihrer Stelle (sprangen vorher um bis zu 70 Pixel hin und her und erst beim Loslassen zurück). Der Zoom läuft während der Geste jetzt stufenlos und rastet erst beim Loslassen ein – auch etwas weniger Rechenlast
- Karte drehen: Richtungspfeile von Flugzeugen und Blickrichtung drehen sofort mit statt mit Verzögerung hinterherzulaufen

## 1.32 – Fehlerbehebung Karte drehen, Leistung
- Karte drehen: Bus & Bahn live und die Haltestellen-Namen drehen jetzt mit der Karte mit (blieben vorher auf der Stelle stehen)
- Karte drehen: Symbole und Beschriftungen auf der Karte bleiben aufrecht statt schräg mitzudrehen; Antippen trifft auch bei gedrehter Karte
- Flüssigeres Drehen/Zoomen mit zwei Fingern: Gesten werden höchstens einmal pro Bild ausgewertet; Orte neu zeichnen, Nachladen und Speichern der Kartenposition erst, wenn die Karte ruht (gemessen ca. 30 % weniger Rechenzeit beim Drehen)
- E-Scooter: Gebiet jedes Anbieter-Feeds wird gemerkt – große Feeds (z. B. Voi, nur Baden-Württemberg, ca. 2 MB) werden außerhalb ihres Gebiets nicht mehr bei jeder Aktualisierung geladen; Speicher für Ortszuordnungen begrenzt

## 1.31 – Designs
- Neues Design „Neon Style“, wählbar unter Einstellungen → Design (das bisherige Aussehen bleibt als „Standard“): fast schwarze Flächen, rote und cyanfarbene Neon-Akzente, eckige Formen mit abgeschrägten Ecken, Versalien und Monospace-Beschriftung (Schriften Rajdhani und Share Tech Mono, SIL OFL, in der App enthalten)
- Neon Style: Kartensymbole als dunkle Plaketten mit leuchtendem Rand in Ebenenfarbe, eigene Neon-Farben je Datenebene, rotes Quadrat für Live-Daten, eckige Namensschilder, Standortpunkt in Cyan, „LIVE“-Schild in der Ebenenliste
- Neuer Kartenstil „Neon“ (fast schwarz, graue Straßen); „Automatisch“ wählt ihn im Neon Style
- Nieselregen hat jetzt ein eigenes Wetter-Symbol

## 1.30
- Karte mit zwei Fingern drehen; Nordpfeil-Knopf erscheint bei gedrehter Karte und richtet sie wieder nach Norden aus. Flugzeuge, Schiffe und der Blickrichtungs-Kegel drehen richtig mit, Symbole und Schrift bleiben aufrecht (Erweiterung leaflet-rotate, GPL-3.0)
- Strecke von Bus/Bahn: alle Haltestellen beschriftet (überlappende Namen werden ausgeblendet, beim Hineinzoomen erscheinen mehr)
- Neue Ebene „E-Scooter“: freie Leihroller aller Anbieter mit offenen Daten (GBFS, z. B. Lime, Dott, Voi, Bolt, Bird, Zeus – über Transitous und direkt aus den Feeds), mit Akku/Reichweite falls gemeldet und Knopf „In App öffnen“; ab Zoomstufe 14
- Menüs neu sortiert: Seitenmenü in Karte / Daten / App gegliedert; Datenebenen beginnen mit „Kartenansicht“ (Satellit) und „Live unterwegs“ (Bus & Bahn live, E-Scooter, Flugzeuge, Schiffe), danach Verkehr & Straße, Orte, Notfall, Kameras, Wetter, Wissen
- Fehler aus 1.29 behoben: Bei eingeschaltetem „Bus & Bahn live“ ließen sich Orte unter der Fahrzeug-Ebene nicht antippen

## 1.29 – Leistung
- Bus & Bahn: eigene Zeichenfläche für die fahrenden Fahrzeuge – die Animation zeichnet nicht mehr jede Sekunde alle Orts-Symbole neu
- Fahrzeug-Beschriftungen direkt gezeichnet statt als HTML (kein Neu-Layout der Seite mehr pro Sekunde)
- Nur Fahrzeuge im sichtbaren Ausschnitt werden als Symbol geführt; Mini-Bewegungen unter einem Pixel werden übersprungen; keine Animation während die Karte bewegt wird
- Doppelte Orte zusammenführen per Raster statt Jeder-mit-Jedem (ca. 6× schneller bei vielen Objekten)
- Öffnungszeiten nur einmal pro Minute neu auswerten statt bei jedem Zoomen
- Gemessen (6-fach gebremste CPU, 3000 Orte + Fahrzeuge): Ruckler beim Verschieben der Karte von ca. 1,3 s auf ca. 0,2 s

## 1.28
- Mehr Gleise bei Bus & Bahn: Wo der Fahrplan (Transitous) kein Gleis kennt – v. a. Regionalzüge und S-Bahn –, werden die Gleise aus dem öffentlichen Fahrplan der Deutschen Bahn (IRIS) ergänzt, inkl. Gleiswechsel bei kommenden Halten; auch in den Abfahrtstafeln
- Viele Symbole auf dem Bildschirm: alle werden automatisch etwas kleiner (bis ca. 60 %), damit man noch etwas erkennt
- Standortpunkt wird beim Herauszoomen kleiner
- Im Detailfenster (z. B. eines Bahnhofs) die ganze Ebene direkt ein-/ausschalten („Alle … auf der Karte“); bei Bus, Flugzeug, Schiff bleibt das geöffnete Objekt dabei sichtbar

## 1.27
- Markierten Bus/Zug (auch Flugzeug/Schiff) bei ausgeschalteter Ebene zeigen: nur dieses eine Objekt erscheint, die Ebene bleibt aus (Chip „nur eins“ mit ✕ zum Ausblenden). Gilt auch für „Verfolgen“, Sprung aus den Abfahrten und Treffer der Suche
- Standortpunkt neu: blauer Punkt mit hellem Rand und blauem Richtungskegel

## 1.26
- Abfahrten: Tippen auf eine Abfahrt springt zum fahrenden Bus/Zug und öffnet ihn (in 1.25 fehlte das noch)
- Neue Suche: tippfehlertolerant (z. B. „Hauptbanhof“, „Apoteke“), findet Haltestellen, Adressen, Orte, Arten von Orten in der Nähe (Apotheke, Packstation …), fahrende Züge/Linien („ICE 1077“, „RE7“, „FlixBus 031“) sowie geladene Flugzeuge, Schiffe und Markierungen
- Beste Treffer zuerst, darunter nach Entfernung sortiert (mit Entfernungsangabe)
- Neuer Richtungszeiger am Standort: weicher Lichtkegel mit kleiner Spitze

## 1.25
- **Bus & Bahn: nächster Halt mit Gleis/Steig.** Im Detailfenster steht jetzt oben „Nächster Halt“ (bzw. „Hält gerade an“) mit Gleis (Bahn) oder Steig (Bus/Tram, z. B. Steig A/B/3), Ankunftszeit, „in X min“ und Verspätung. „Von“ und „Nach“ zeigen jetzt Start- und Endhaltestelle der Fahrt, dazu die Richtung. In „Alle Halte“ steht bei jedem Halt das Gleis/der Steig; Gleiswechsel werden orange markiert (neues Gleis, altes durchgestrichen). Abfahrtstafeln zeigen „Gleis“ bzw. „Steig“ passend zum Verkehrsmittel.
- **Haltestellen auf der Karte:** Tippst du einen Bus/eine Bahn an, werden alle Halte der Fahrt auf der Strecke als Punkte markiert – schon gefahrene grau, kommende in Linienfarbe, der nächste Halt groß in Gelb mit Namen, Gleis/Steig und Zeit. Ein Tipp auf einen Haltepunkt zeigt dessen Namen, Gleis/Steig und Zeit.

## 1.24
- **Karten-Ebenen (OpenStreetMap) besser erkennbar:** stehen jetzt als eigene, farbig abgesetzte Karte ganz oben in den Datenebenen, mit Anzeige, wie viele und welche gerade an sind, und dem Knopf „Alle Karten-Ebenen ausschalten“. Eingeschaltete Karten-Ebenen erscheinen außerdem als Chip in der Leiste oben auf der Karte; ein Tipp auf das ✕ schaltet sie ab.

## 1.23
- **Zwischenspeicher: schon gesehene Stellen erscheinen sofort.**
  - Kartenkacheln (alle Kartenstile und Karten-Ebenen) werden auf dem Gerät gespeichert, bis 400 MB (die am längsten nicht genutzten fliegen zuerst raus). Gespeicherte Kacheln erscheinen sofort und auch ohne Netz; sind sie älter als 3 Tage, holt die App im Hintergrund die neue Fassung.
  - Orte (Geschäfte, Kameras usw.) werden ebenfalls gespeichert. Kommst du wieder an dieselbe Stelle, sind sie sofort da; danach lädt die App die aktuelle Fassung und tauscht sie aus (unter 15 Minuten alt: kein neuer Abruf). Ohne Netz bleiben die gespeicherten Orte stehen.
  - „↻ Neu laden“ fragt immer den Server. Live-Daten (Flugzeuge, Busse, Radar, Verkehr) werden nicht gespeichert.
  - Einstellungen → Zwischenspeicher: Größe ansehen und leeren.
- **Markierungen:** Im Detailfenster von Flugzeugen, Schiffen, Bussen/Bahnen und Orten gibt es „★ Markieren“. Markierte Objekte bekommen einen gelben Ring. Unter Menü → Markierungen findest du sie wieder („Zeigen“ springt zur aktuellen oder letzten bekannten Position und öffnet die Details, sobald das Objekt wieder geladen ist).
- **Verfolgen:** Hält ein Flugzeug, Schiff oder einen Bus/eine Bahn in der Kartenmitte; oben steht „Verfolge …“ (antippen zum Beenden). Verschiebst du die Karte von Hand, endet das Verfolgen.

## 1.22
- **Satellitenkarte per Schalter:** Neuer Knopf rechts auf der Karte (über „Neu laden“) schaltet Luftbilder an und aus; dazu je ein Schalter unter „Datenebenen → Anzeige“ und „Kartenstil“. Der gewählte Kartenstil bleibt gespeichert und kommt beim Ausschalten zurück. Optional Beschriftung (Orte, Grenzen, Straßen) über dem Luftbild.
- **Karten-Ebenen von OpenStreetMap zum An- und Abwählen** (Datenebenen → „Karten-Ebenen“ und Kartenstil): Gleise & Bahnanlagen, Bahn-Höchstgeschwindigkeit, Elektrifizierung, Signale, Wanderwege, Radrouten, Mountainbike, Reitwege, Pisten & Loipen, Gelände-Schummerung und Seezeichen. Höhenlinien gibt es mit dem Kartenstil „Topografie“.
- **Standort zeigt die Blickrichtung:** Der Standortpunkt hat jetzt einen Zeiger mit Lichtkegel, der sich mit dem Handy dreht (Kompass). Beim Fahren oder zügigen Gehen folgt er der GPS-Fahrtrichtung. Der Kompass läuft nur, solange der Standort an ist und die App offen ist.
- **Rettung, Polizei & Feuerwehr in der Luft (live):** Rettungs-, Polizei-, Feuerwehr- und Suchrettungs-Hubschrauber/-Flugzeuge werden über ADS-B erkannt (Rufzeichen wie „Christoph“/CHX, Betreiber) und farbig mit blinkendem Ring gezeigt (rot Rettung, blau Polizei, orange Feuerwehr, gelb Suchrettung). Unter Datenebenen → Flugzeuge gibt es „Nur Rettung, Polizei & Feuerwehr“. Streifenwagen, RTW und Löschfahrzeuge am Boden senden keine öffentlichen Positionsdaten und können daher nicht angezeigt werden.
- **Rettungswachen** zusätzlich in der Ebene „Behörden, Polizei, Feuer- & Rettungswachen“.

## 1.21
- **Umbenennen wirkt überall:** Wird ein Beobachtungskreis umbenannt, zeigen Protokoll, Filter, Benachrichtigungen und der CSV-/GeoJSON-Export sofort den neuen Namen – auch für ältere Ereignisse.

## 1.20
- **Beobachtung: Kreis oder eigene Zone.** Im Editor wählst du „Kreis“ oder „Eigene Zone“. Den Kreis verschiebst du, indem du den Punkt in der Mitte ziehst oder auf die Karte tippst. Bei einer Zone setzt jedes Tippen auf die Karte einen Eckpunkt; Eckpunkte lassen sich ziehen, der letzte entfernen oder alles neu zeichnen. Geprüft wird genau innerhalb der Zone.
- **Ereignisse exportieren:** Auf der Seite „Beobachtung“ das Protokoll (alle oder eine Zone, je nach Filter) als CSV (Excel/LibreOffice) oder GeoJSON (Karten-Programme) speichern.
- **Mehr Quellen ohne Schlüssel:**
  - Spritpreise in Österreich (E-Control) und Frankreich (prix-carburants) ohne Schlüssel; Deutschland weiterhin über Tankerkönig (kostenloser Schlüssel).
  - Schiffe in der Ostsee rund um Finnland ohne Schlüssel (Digitraffic); weltweit weiter mit aisstream-Schlüssel. Beide Quellen werden zusammengeführt.
  - Erdbeben zusätzlich vom EMSC (Europa/Mittelmeer); doppelte Beben werden zusammengefasst.
  - Wetter: fällt Bright Sky/DWD aus oder bist du im Ausland, springt Open-Meteo ein.
- **Live-Punkt nur bei Live-Daten:** Baustellen, Sperrungen und geplante Meldungen haben keinen roten Punkt mehr; bei der Autobahn nur noch aktuelle Verkehrswarnungen/Staus.

## 1.19
- **Automatische Update-Suche** mit einstellbarem Abstand (Über → Updates: nie, 1, 3, 6, 12 Stunden, täglich, alle 2 Tage). Läuft auch bei geschlossener App und meldet sich dann per Benachrichtigung; in der App erscheint ein Fenster „Update verfügbar“ mit „Jetzt aktualisieren“ oder „Später“.
- **Daten bleiben beim Update erhalten** (Einstellungen, Profile, Schlüssel, Token, Beobachtungen). Ist ein Sicherungsordner gewählt, wird vor dem Update zusätzlich eine Sicherung geschrieben.
- **Beobachtungskreise ein- und ausblenden:** Schalter in „Datenebenen“ und auf der Seite „Beobachtung“. Die Aufzeichnung läuft auch ausgeblendet weiter.
- **Fix:** Der Stift zum Bearbeiten eines Beobachtungskreises öffnet den Editor jetzt sichtbar (vorher lag er hinter der Seite). Die Karte fliegt zum Kreis, nach dem Speichern geht es zurück zur Liste.
- **Animationen:** weiches Einblenden von Fenstern, Seiten und Menü, federndes Update-Fenster, Rückmeldung beim Antippen von Knöpfen, pulsierender Live-Punkt an Flugzeugen, Kartenflüge bei Suche, Standort und Beobachtungskreisen. Bei „Bewegung reduzieren“ in Android sind sie aus.
- **Fix:** Ein nach unten geschobenes Fenster (z. B. Flugzeug) springt beim Zoomen oder Aktualisieren nicht mehr hoch, sondern erst, wenn du es hochziehst.

## 1.18
- **Live-Bilder in der App:** Webcams (Windy und OpenStreetMap) öffnen jetzt in einem eigenen Betrachter innerhalb der App statt im Browser – mit Live-Player, Vollbild und Zoom. Antippen des Vorschaubilds genügt. Der Betrachter ist von der App abgeschottet (eigener Prozess, keine Verbindung zu deinen App-Daten). „Im Browser“ öffnet die Seite auf Wunsch doch extern.

## 1.17
- **Updates einrichten leicht gemacht:** Unter „Über“ steht Schritt für Schritt, wie du den GitHub-Token bekommst, mit Knopf, der die passende GitHub-Seite schon vorausgefüllt öffnet. Fehlt der Token, zeigt die Karte oben „Updates einrichten“.

## 1.16
- **Fenster einklappen statt schließen:** Ein Fenster (z. B. Bus-Details) lässt sich nach unten ziehen und bleibt dann eingeklappt am unteren Rand – Karte und Linie bleiben sichtbar. Nach oben ziehen oder auf den Titel tippen öffnet es wieder; aus der eingeklappten Stellung nach unten ziehen schließt es. Das Fenster folgt dabei dem Finger.
- **Flugzeuge:** Der rote Live-Punkt steht jetzt neben der Kennung statt am Symbol.

## 1.15
- **Flugzeugfotos** jetzt über hexdb.io (frei für private Nutzung, ohne Schlüssel). Die Fotos gehören den jeweiligen Fotografen.

## 1.14
- **Live-Punkt jetzt oben links** am Symbol.
- **Neue Ebene „Paketstationen & Paketshops“** (Packstationen, Paketautomaten, Paketshops von DHL, Hermes, DPD, GLS, Amazon …). Live-Standorte von Lieferwagen veröffentlichen die Paketdienste nicht – die lassen sich deshalb nicht anzeigen.

## 1.13
- **Live-Kennzeichnung:** Symbole mit Live-Daten (Bus & Bahn, Flugzeuge, Schiffe, Webcams, Wetterstationen, Pegel, Spritpreise, Autobahn-Meldungen) haben oben links einen kleinen roten Punkt.

## 1.12
- **Beobachtungskreise** (Menü → Beobachtung): Kreise mit 0,5–100 km Radius setzen. Jede Minute wird darin geprüft, was neu hineinkommt – Flugzeuge, Bus & Bahn, Schiffe, Erdbeben, Unwetterwarnungen, Hochwasser – und mit Uhrzeit protokolliert (auch „hat den Kreis verlassen“). Auf Wunsch kommt eine Benachrichtigung aufs Handy, gebündelt und höchstens alle 2 Minuten je Art (Notfälle sofort). Optional läuft die Prüfung auch im Hintergrund weiter. Alles bleibt auf dem Gerät.
- **Weniger Wartezeit:** Daten laden nach dem Verschieben der Karte sofort (statt nach 0,45 s), Kartenkacheln schon während des Verschiebens, mehr parallele Abrufe, Bus & Bahn bewegen sich flüssiger (jede Sekunde). Neu wählbar: bis zu 20 000 Orte und Orte ab Zoomstufe 11. Grenzen gibt es nur noch dort, wo die Datenanbieter sie vorschreiben (z. B. adsb.fi: 1 Abruf pro Sekunde).

- **Sicherung** (Menü → Sicherung): Einstellungen, Profile, Beobachtungskreise mit Protokoll und eigene Quellen als Datei exportieren oder in einen frei wählbaren Ordner sichern (z. B. einen synchronisierten Ordner – die App schreibt dort nur ihre Sicherungen, die neuesten 10). Wahlweise unverschlüsselt oder mit Passwort verschlüsselt (AES-256). Optional automatisch einmal täglich. Wiederherstellen per Datei.
- **Versionsanzeige mit Erstellzeit:** Im Menü und unter „Über“ steht hinter der Version Datum und Uhrzeit (mit Sekunden) der Erstellung.
- **Verkehrsfluss** (TomTom, eigener kostenloser Schlüssel nötig): zeigt, wie stark Straßen gerade befahren sind.
- **Updates zuverlässiger:** Die Signaturprüfung vor der Installation scheitert nicht mehr an Android-Versionen, die die Signatur einer APK-Datei nicht auslesen; der Build prüft jetzt selbst, ob er mit dem festen Schlüssel signiert ist.

## 1.11
- **Update-Knopf in der App:** Beim Start wird (alle 6 Stunden) geprüft, ob es eine neue Version gibt. Ein Hinweis oben auf der Karte führt zu „Über → Updates“; dort lädt „Jetzt aktualisieren“ die neue APK und öffnet den Installer. Vorher wird geprüft: gleiche App, höhere Version, gleicher Signaturschlüssel. Solange das Repository privat ist, braucht es einen GitHub-Token mit Lesezugriff (bleibt auf dem Gerät).
- **Strecken beim Antippen:** Flugzeuge und Schiffe zeigen ihre gefahrene Strecke (seit die App sie sieht), Bus und Bahn den ganzen Linienweg – gefahrener Teil durchgezogen, Rest gestrichelt – plus ausklappbare Halteliste mit Zeiten.
- Flugzeugfotos (planespotters.net) sind vorbereitet; der Dienst verlangt eine Kontaktadresse in der App-Kennung, die noch festgelegt wird.
- **Profile:** eigene Ebenen-Zusammenstellungen mit Name und Symbol, per Tipp umschaltbar; „Standard“ zum Zurückkehren.
- **Quellen wählbar:** unter Flugzeuge und Webcams lassen sich die einzelnen Quellen ein- und ausschalten; gleiche Objekte aus mehreren Quellen werden zusammengeführt.
- **Weiter herausgezoomt:** Webcams ab Stufe 8, Blitzer und Kennzeichen-Scanner ab 9, Tourismus/Tankstellen/Funkmasten ab 11, Bus & Bahn live ab 10, Wikipedia ab 9, Pegel ab 5, Windy-Webcams ab 4.
- **Deutlich schneller:** Öffnungszeiten-Berechnung und Datumsanzeige beschleunigt, Kartensymbole werden beim Zoomen wiederverwendet. Gemessen mit 3000 Orten: Ruckler beim Zoomen von 10,2 s auf 0,7 s, Start von 3,3 s auf 1,4 s.
- **Statusleiste:** Karte reicht wieder bis unter Uhrzeit und Akku (durchsichtig), Suchleiste und Knöpfe rücken trotzdem aus Statusleiste und Kameraausschnitt heraus.

## 1.10
- App heißt jetzt **All-Maps** (Name auf dem Startbildschirm, in der App und im Download `All-Maps.apk`).
- Einstellungen, eigene Quellen und Updates bleiben erhalten: die interne App-Kennung ist unverändert.
- Statusleiste, Kameraausschnitt (Notch) und Navigationsleiste überdecken keine Bedienelemente mehr (Suchleiste war schwer antippbar).

## 1.9
- APK direkt über GitHub: jede Version erscheint automatisch unter „Releases“, fester Download-Link im README.
- Fester Signaturschlüssel (sobald als GitHub-Secret eingerichtet): Updates lassen sich direkt über die installierte App installieren.
- Build repariert: veralteter Einrichtungsschritt (setup-android) entfernt.
- Eigene Quellen: Eigenschaften auf 100 Felder und 2000 Zeichen je Text begrenzt (Schutz vor präparierten Riesendateien).
- Sicherheitsprüfung: XML-Bomben und XXE in KML/GPX werden abgewehrt (getestet); keine bekannten Lücken in den verwendeten Bibliotheken.

## 1.8
- Schiffe: Karte wurde bei dauerhaftem Datenstrom nie aktualisiert (behoben); alte Schiffe nach Kartenwechsel verworfen.
- Schiffe und eigene Fotos: nur Marker im sichtbaren Ausschnitt (deutlich flüssiger bei vielen Daten).
- Schiffs-Livestream wird 30 s nach Verlassen der App getrennt, bei Rückkehr neu verbunden.
- Regenradar lädt im Hintergrund nicht mehr nach.
- Öffnungszeiten: regionale Feiertage (z. B. Fronleichnam in Bayern, Reformationstag in Hamburg) werden jetzt berücksichtigt – das Bundesland der Kartenmitte wird per Overpass ermittelt (eine kleine Abfrage je ~5 km, zwischengespeichert). Vorher galten nur bundesweite Feiertage.
- Flugdetails: Route wird nur einmal abgefragt, Scrollposition bleibt beim Aktualisieren erhalten.
- Native Brücke: ungültige WebSocket-Adressen und Galerie-Fehler abgefangen.
- Eigene Quellen: höchstens 20.000 Objekte (mit Hinweis), damit große Dateien die App nicht einfrieren.
- Fair Use: Nach „zu viele Anfragen“ (HTTP 429) pausiert die App 60 s je Dienst; Overpass-Server werden nach Überlastung kurz gemieden, danach automatischer neuer Versuch.
- Autobahn-API: höchstens 4 gleichzeitige Anfragen; Fehler werden angezeigt statt stiller leerer Karte.
- OSM: Überlastungsmeldung eines Servers führte bei Ausfall des zweiten zu stiller leerer Liste (behoben).
- Statusleiste fasst gleiche Fehler mehrerer Ebenen zu einer Zeile zusammen.
- Ebenen-Chips werden nicht mehr ständig neu aufgebaut (Tipps gehen nicht verloren, weniger Rechenlast).
- Einstellungen: nur angebotene Werte werden akzeptiert (z. B. keine 0-s-Aktualisierung aus beschädigtem Speicher).
- Abfahrtstafeln: Daten werden geprüft; Fehlermeldung einer zuvor angetippten Haltestelle erscheint nicht mehr bei der nächsten.
- Wikipedia: verspätete Fehlermeldung überschrieb die gerade offene Detailansicht (behoben); Antworten werden geprüft, Bilder und Links nur über HTTPS.
- Telefon- und E-Mail-Links aus fremden Daten: nur echte Nummern bzw. schlichte Adressen sind anklickbar (keine Steuercodes wie *#06#, keine Parameter wie ?attach=), zusätzlich nativ geprüft.
- Suche: Eingabe auf 200 Zeichen begrenzt; Suchbegriffe werden nicht als Formularverlauf gespeichert.
- Bilder von fremden Hosts (Webcams, Wikipedia) werden ohne Referer geladen; Kartenkacheln behalten ihn (verlangt von OpenStreetMap).
- README: vollständige Ebenenliste und ehrlicher Hinweis, was die Dienste sehen.
- Absturz der Kartenansicht: Neustart wie bisher, aber keine Endlosschleife bei wiederholtem Absturz.

## 1.7
- Absturz bei leerer/ungültiger AIS-Meldung behoben (durch Zufallstests gefunden).
- OSM-Ersatzserver maps.mail.ru nur noch bei ausdrücklicher Wahl.
- Dateiimport auf 4,5 MB begrenzt; verständliche deutsche Fehlermeldungen; zusammengefasste Offline-Meldung.

## 1.4 – 1.6
- Keine Backups/Geräteübertragung, Antwortgrößen begrenzt, keine HTTPS→HTTP-Umleitungen.
- WebView gehärtet (keine Popups, kein Mixed Content, Safe Browsing, Debugging nur im Debug-Build).
- WebSocket-Begrenzung und Wettlaufsituationen behoben; Meldungen gebündelt.
- Foto-Scan abgesichert (nur einer gleichzeitig, Zwischenspeicher atomar geschrieben).
- Eingaben aus Einstellungen und eigenen Quellen geprüft; Schutz vor Endlosschleife bei `camera:angle`.
- „Alle Daten löschen“ in den Einstellungen; GitHub-Workflow mit gepinnten Aktionen.

## 1.3
- Sicherheitsprüfung: Einschleusen von HTML über Kartenbeschriftungen verhindert, Links auf sichere Schemata beschränkt, Content-Security-Policy.

## 1.0 – 1.2
- Erste Versionen: schaltbare Ebenen, Duplikatfilter, Konnektoren inkl. Fotos, dunkles Design, monochrome Kategorie-Symbole.
