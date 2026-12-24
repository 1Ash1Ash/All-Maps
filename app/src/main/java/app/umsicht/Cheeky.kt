package app.umsicht

/**
 * Freche Sprüche (Einstellung, standardmäßig aus): macht aus festen Ansagen lockere. Zahlen, Namen und Zeiten bleiben immer drin,
 * Abbiegehinweise bleiben unverändert. Gilt für alle Ansagen an einer Stelle (Voice.say), also auch bei ausgeschaltetem Bildschirm.
 */
object Cheeky {
    private class Rule(pattern: String, vararg val lines: String) { val rx = Regex(pattern); var next = -1 }

    // $1, $2 … = Teile der ursprünglichen Ansage. Mehrere Sprüche wechseln sich ab
    private val rules = listOf(
        Rule("^Ansagen an\\.?$", "Ansagen an. Na endlich!"),
        Rule("^Die Fahrt dauert (.+)\\.$", "Na dann, Abfahrt! Die Fahrt dauert $1.", "Alle an Bord? Dann los! Die Fahrt dauert $1.", "Auf geht's! $1, dann sind wir da."),
        Rule("^Der Weg dauert (.+)\\.$", "Schuhe zu, los geht's! Der Weg dauert $1.", "Frische Luft, sehr gut! Der Weg dauert $1."),
        Rule("^Ziel erreicht\\.(.*)$", "So, wir sind da. War doch easy.$1", "Ziel erreicht. Gern geschehen!$1", "Tada, da wären wir!$1"),
        Rule("^Parkplatz erreicht\\.(.*)$", "Parkplatz gefunden, Motor aus!$1"),
        Rule("^Zwischenstopp erreicht: (.+)\\.$", "Zwischenstopp: $1. Kurz durchatmen!"),
        // zuerst zu schnell, dann mit, dann ohne erlaubtes Tempo
        Rule("^Achtung, Blitzer in (.+)\\. Du fährst (\\d+), erlaubt sind (\\d+)\\.$", "Hey, Blitzer in $1! Runter vom Gas, du fährst $2, erlaubt sind $3.", "Ey, langsam! Blitzer in $1. Du fährst $2, erlaubt sind $3."),
        Rule("^Achtung, Blitzer in (.+), erlaubt sind (\\d+)\\.$", "Hey, Blitzer in $1! Erlaubt sind $2.", "Schön brav bleiben: Blitzer in $1, erlaubt sind $2."),
        Rule("^Achtung, Blitzer in (.+)\\.$", "Hey, Blitzer in $1!", "Schön brav bleiben: Blitzer in $1."),
        Rule("^Blitzer in (.+)\\. Du fährst (\\d+), erlaubt sind (\\d+)\\.$", "Runter vom Gas! Blitzer in $1, erlaubt sind $3."),
        Rule("^Achtung, hier gilt Tempo (\\d+)\\.$", "Hey, Fuß vom Gas! Hier gilt Tempo $1.", "Nicht so eilig! Hier gilt Tempo $1."),
        Rule("^Neue Strecke\\.$", "Dann eben anders. Neue Strecke.", "Kein Stress, neue Strecke.", "Planänderung! Neue Strecke."),
        Rule("^(Stau|Sperrung) auf (.+)\\. Neue Strecke\\.$", "$1 auf $2? Ohne uns! Neue Strecke."),
        Rule("^Du bist neben der Strecke(.*)$", "Hey, das war nicht der Plan! Du bist neben der Strecke$1"),
        Rule("^(Du fährst seit .+)\\. Zeit für eine Pause\\.(.*)$", "$1. Respekt! Jetzt gönn dir eine Pause.$2"),
        Rule("^Gleich aussteigen: (.*)$", "Hey, aufwachen! Gleich aussteigen: $1"),
    )

    private val PART = Regex("\\$(\\d)")

    /** Der freche Text oder, wenn es keinen gibt, die Ansage selbst */
    @Synchronized
    fun text(s: String): String {
        for (r in rules) {
            val m = r.rx.matchEntire(s) ?: continue
            r.next = if (r.next < 0) r.lines.indices.random() else (r.next + 1) % r.lines.size
            val out = PART.replace(r.lines[r.next]) { m.groupValues[it.groupValues[1].toInt()] }.trim()   // wörtlich: Namen dürfen „$“ enthalten
            return out.replaceFirstChar { it.uppercase() }
        }
        return s
    }
}
