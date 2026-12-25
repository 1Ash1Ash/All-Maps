# All-Maps aus einem KI-Assistenten steuern (Early Access)

Ab Version 1.65 kann eine andere App auf demselben Handy All-Maps benutzen, zum Beispiel ein eigener Assistent mit lokaler KI: Orte suchen, Routen planen, die Zielführung starten. Die Schnittstelle ist neu. Namen und Felder können sich noch ändern, `api` im Aufruf `status` zählt dann hoch.

- Alles läuft direkt zwischen den beiden Apps auf dem Handy. Es gibt keinen Netzwerk-Anschluss und keinen Server.
- Suche, Routen und Abfahrten kommen von denselben offenen Diensten wie in All-Maps und brauchen Internet. Dabei gehen Suchtext und Koordinaten an diese Dienste.
- Auskünfte gibt All-Maps auch, wenn die Karte geschlossen ist.

## Freigabe

1. Der erste Zugriff wird **immer abgelehnt** (`not_allowed`). All-Maps merkt sich nur, welche App gefragt hat.
2. Öffnet der Nutzer All-Maps, fragt ein Fenster nach der Erlaubnis. Nur dort lässt sich der Zugriff erlauben.
3. Danach versucht es der Assistent noch einmal.

| Freigabe | Anfangs | Werkzeuge |
|---|---|---|
| `search` Suchen und planen | an | `search_places`, `find_nearby`, `plan_route`, `departures` |
| `map` Karte bedienen | an | `show_on_map`, `start_navigation`, `stop_navigation`, `set_layer`, `set_sound` |
| `place` Standort und eigene Orte | **aus** | `my_location`, `saved_places`, `navigation_status` |

Ändern oder entziehen: Einstellungen → Assistenten-Apps. Die Freigabe gilt für Paketname **und** Signatur. Wird die App mit einem anderen Schlüssel signiert (etwa vom Debug- zum Release-Schlüssel), fragt All-Maps neu.

Immer gesperrt: Blitzerwarner, Fotos, API-Schlüssel, Updates und Notruf.

## Einbauen (Kotlin)

1. [`AllMaps.kt`](AllMaps.kt) in das eigene Projekt kopieren und die `package`-Zeile anpassen.
2. Im `AndroidManifest.xml` direkt unter `<manifest>`:
   ```xml
   <queries><package android:name="app.umsicht" /></queries>
   ```
3. Aufrufen, immer außerhalb des Haupt-Threads:
   ```kotlin
   val maps = AllMaps(context)

   // Einmal am Anfang: Darf ich?
   val s = maps.status()
   if (s.status == "not_allowed") maps.open(s)      // öffnet All-Maps mit der Frage nach der Erlaubnis

   // Werkzeugliste für das Sprachmodell ("openai", "mcp" oder "")
   val tools = maps.tools("openai").result

   // Das Modell möchte ein Werkzeug benutzen: Name und JSON-Text einfach weitergeben
   val a = maps.run("find_nearby", """{"category":"Apotheke","open_now":true}""")
   val antwort = if (a.ok) a.result else a.message  // beides kann zurück an das Modell
   ```

`tools()` liefert nur, was erlaubt ist. Danach reicht eine Schleife: Modell fragt nach einem Werkzeug, `run()` ausführen, Ergebnis als Text zurückgeben.

### Standort

Ohne die Freigabe `place` gibt All-Maps den Standort nicht heraus. „Apotheke in der Nähe“ geht trotzdem, wenn der Assistent den Standort selbst kennt und mitgibt: `maps.run(tool, args, lat, lon)`. Für `start_navigation` ist das nicht nötig, All-Maps kennt den eigenen Standort und „Zuhause“, verrät sie aber nicht.

Ist All-Maps geschlossen, nimmt es den letzten bekannten Standort. Bei `my_location` steht das Alter in `age_min`.

### Karte öffnen

`show_on_map`, `start_navigation` und `set_layer` brauchen die offene Karte. `run()` öffnet All-Maps dann selbst. Android erlaubt das nur, solange der Assistent sichtbar ist. Läuft er im Hintergrund (etwa per Sprache), braucht er die Berechtigung „Über anderen Apps einblenden“ (`SYSTEM_ALERT_WINDOW`). Ohne sie bleibt `status` bei `waiting` oder `open_app`, und der Assistent kann einen Knopf oder eine Benachrichtigung anbieten.

Startet der Assistent eine Zielführung, zeigt All-Maps zwölf Sekunden lang, wer es war, mit einem Knopf zum Abbrechen.

## Antworten

| `status` | Bedeutung |
|---|---|
| `ok` | `result` enthält das Ergebnis als JSON-Text, `source` die Quellenangabe |
| `not_allowed` | noch nicht erlaubt; `open` öffnet All-Maps mit der Frage |
| `denied` | vom Nutzer abgelehnt |
| `off` | Zugriff für andere Apps ist ausgeschaltet |
| `right_missing` | diese eine Freigabe fehlt |
| `open_app` | Karte muss geöffnet werden; `open` öffnet sie, danach `result` mit `ticket` |
| `waiting` | dauert noch, `result` mit `ticket` erneut aufrufen |
| `busy`, `limit` | zu viele Aufrufe: höchstens 3 gleichzeitig, 20 je Minute, 400 am Tag |
| `error` | hat nicht geklappt, `code` nennt den Grund kurz (`not_found`, `network`, `need_position` …) |

`message` ist immer ein deutscher Satz, den der Assistent vorlesen kann. Wer Ergebnisse anzeigt, zeigt bitte auch `source` an.

Treffer, Strecken und Verbindungen sind sortiert, das Beste steht zuerst. Bei Bus und Bahn ist das die empfohlene Verbindung (`recommended: true`): Ankunft (bei „Ankunft bis“ die Abfahrt), Umstiege, Fußweg und sichere Anschlüsse zusammen bewertet. `tight_transfer: true` heißt: Mindestens ein Umstieg ist knapp. Beide Felder gibt es ab Version 1.67.

Steht im Ergebnis `note`, sollte der Assistent das sagen, zum Beispiel „Hausnummer 12 wurde nicht gefunden“.

Zeiten stehen in der Zeitzone des Handys ohne Zusatz (`2026-05-01T18:30`), Entfernungen in Metern, wenn das Feld auf `_m` endet, sonst in Kilometern (`_km`).

## Ohne Kotlin-Datei

Jede Android-App kann den Anbieter direkt aufrufen, auch aus Java oder über einen Flutter-/React-Native-Kanal:

```java
Bundle extras = new Bundle();
extras.putString("args", "{\"to\":\"Zuhause\",\"mode\":\"car\"}");
Bundle b = getContentResolver().call(Uri.parse("content://app.umsicht.assist"), "run", "start_navigation", extras);
```

| Methode | `arg` | `extras` |
|---|---|---|
| `status` | – | – |
| `tools` | `openai`, `mcp` oder leer | – |
| `run` | Name des Werkzeugs | `args` (JSON-Text, höchstens 4000 Zeichen), optional `lat`, `lon` (double) |
| `result` | `ticket` | – |

## Tipps für kleine lokale Modelle

- Nur die Werkzeuge mitgeben, die gebraucht werden. `set_layer` hat die längste Beschreibung und kann oft wegbleiben.
- `limit` klein halten (3 bis 5), dann bleiben die Antworten kurz.
- Wahrheitswerte und Zahlen dürfen auch als Text kommen (`"true"`, `"5"`).
- In den Systemtext: heutiges Datum mit Uhrzeit, und dass bei `ok` nur Angaben aus `result` genannt werden sollen.
