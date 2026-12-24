package app.umsicht

/**
 * Text für die eingebaute Stimme vorbereiten: Abkürzungen, Ordnungszahlen, Uhrzeiten und Einheiten so ausschreiben, wie man sie spricht.
 * (Die Sprachausgabe des Handys macht das selbst.) Reiner Kotlin-Code ohne Android, damit er sich am Rechner prüfen lässt.
 */
object Spoken {
    private val ONE = arrayOf("null", "ein", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf", "dreizehn", "vierzehn", "fünfzehn", "sechzehn", "siebzehn", "achtzehn", "neunzehn")
    private val TEN = arrayOf("", "", "zwanzig", "dreißig", "vierzig", "fünfzig", "sechzig", "siebzig", "achtzig", "neunzig")
    /** 1–99 → „erste“, „zweite“, „siebzehnte“, „einundzwanzigste“ */
    fun ordinal(n: Int): String = when {
        n == 1 -> "erste"; n == 3 -> "dritte"; n == 7 -> "siebte"; n == 8 -> "achte"
        n < 20 -> ONE[n] + "te"
        else -> (if (n % 10 == 0) "" else ONE[n % 10] + "und") + TEN[n / 10] + "ste"
    }

    private const val NOUN = "Ausfahrt|Stock|Etage|Obergeschoss|Untergeschoss|Ebene|Klasse|Ampel|Straße|Spur|Reihe|Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember"
    private val ORD = Regex("(?:\\b((?:an|in|auf|nach|bei|vor|hinter|von|zu|mit|aus) der|die|das|der|des|den|dem|am|im|zum|zur|beim|vom|ins) )?(?<![\\d.,])(\\d{1,2})\\. ?(?=(\\p{Lu}[\\p{L}]+))", RegexOption.IGNORE_CASE)
    private val SOFT = setOf("die", "das", "der", "ins")

    private val SHORT = listOf(
        "\\bS\\+U\\b" to "S und U", "\\bU\\+S\\b" to "U und S", "\\bHbf\\b\\.?(?!$)|\\bHbf$" to "Hauptbahnhof", "\\bB(?:h?)f\\b\\.?(?!$)|\\bBh?f$" to "Bahnhof", "\\bHbf\\.$" to "Hauptbahnhof.", "\\bBh?f\\.$" to "Bahnhof.", "(?<=\\p{Ll})bhf\\b" to "bahnhof",
        "\\bSt\\.(?= ?-?\\p{Lu})" to "Sankt", "\\bDr\\.(?=[ -])" to "Doktor", "\\bProf\\.(?=[ -])" to "Professor", "\\bJoh\\.(?=[ -])" to "Johann", "\\bSeb\\.(?=[ -])" to "Sebastian", "\\bFriedr\\.(?=[ -])" to "Friedrich", "\\bWilh\\.(?=[ -])" to "Wilhelm",
        "\\bNr\\.(?= ?\\d)" to "Nummer", "\\bca\\.(?= )" to "zirka", "\\bbzw\\." to "beziehungsweise", "\\bz\\. ?B\\." to "zum Beispiel", "\\bggf\\." to "gegebenenfalls", "\\bRtg\\.(?= )" to "Richtung",
    ).map { (a, b) -> Regex(a) to b }
    private val STREET = Regex("([Ss])tr\\.")
    private val PLACE = Regex("([Pp])l\\.(?=\\s|$|,)")
    private val TIME = Regex("(?<![\\d:])([01]?\\d|2[0-4]):([0-5]\\d)(?!:?\\d)(?: ?Uhr\\b)?")
    private val UNITS = listOf(
        "(?<=\\d) ?km/h\\b" to " Kilometer pro Stunde", "(?<=\\d) ?m/s\\b" to " Meter pro Sekunde", "(?<=\\d) ?km\\b" to " Kilometer", "(?<=\\d) ?m\\b(?!\\.)" to " Meter", "(?<=\\d) ?[Mm]in\\b\\.?" to " Minuten",
        "(?<=\\d) ?t\\b" to " Tonnen", "(?<=\\d) ?(?:€|EUR\\b)" to " Euro", "(?<=\\d) ?%" to " Prozent", "(?<=\\d) ?°C?" to " Grad", "(?<=\\d) ?kW\\b" to " Kilowatt",
        " ?& ?" to " und ", "\\b1 (?=(?:Stunde|Minute|Sekunde|Tonne)\\b)" to "eine ",
    ).map { (a, b) -> Regex(a) to b }
    private val ROAD = Regex("\\b([ABELKSU])(\\d{1,4})(?=([a-z])?\\b)")

    fun text(raw: String): String {
        var s = raw.replace('\u00a0', ' ').replace(Regex("[\\r\\n\\t]+"), " ").replace(Regex(" ?(?:→|➔|›|»|·|•|\\|) ?"), ", ").replace(Regex("[„“”\"«»]"), "")
        for ((r, to) in SHORT) s = r.replace(s, Regex.escapeReplacement(to))
        // „Hauptstr.“ am Satzende: der Punkt ist zugleich das Satzende
        s = STREET.replace(s) { m -> m.groupValues[1] + "traße" + if (m.range.last == s.length - 1) "." else "" }
        s = PLACE.replace(s) { m -> m.groupValues[1] + "latz" + if (m.range.last == s.length - 1) "." else "" }
        s = TIME.replace(s) { m -> val h = m.groupValues[1].toInt(); val min = m.groupValues[2].toInt(); "${if (h == 1) "ein" else h.toString()} Uhr${if (min == 0) "" else " $min"}" }
        s = ORD.replace(s) { m ->
            val (art, num, next) = m.destructured; val n = num.toInt()
            // Ohne Artikel nur vor bekannten Wörtern: „erlaubt sind 50. Neue Strecke“ sind zwei Sätze
            if (n == 0 || (art.isEmpty() && !Regex("(?:$NOUN)\\b.*").matches(next))) m.value
            else "${if (art.isEmpty()) "" else "$art "}${ordinal(n)}${if (art.isEmpty() || art.lowercase() in SOFT) "" else "n"} "
        }
        for ((r, to) in UNITS) s = r.replace(s, Regex.escapeReplacement(to))
        s = ROAD.replace(s, "$1 $2")
        return s.replace(Regex(" {2,}"), " ").replace(Regex(" ,"), ",").trim()
    }

    /** In Sätze teilen, damit der erste schon klingt, während der nächste noch gerechnet wird. Nur hinter ganzen Wörtern (nicht „2. Ausfahrt“, „St. Georg“) */
    fun sentences(s: String): List<String> = s.split(Regex("(?<=\\p{Ll}{3}[.!?]|\\d[!?]|\\d\\.)\\s+(?=\\p{Lu})")).map { it.trim() }.filter { it.isNotEmpty() }
}
