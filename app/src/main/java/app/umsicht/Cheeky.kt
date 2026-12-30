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
        // Dieselben Ansagen auf Englisch
        Rule("^Voice guidance on\\.?$", "Voice guidance on. About time!"),
        Rule("^The trip takes (.+)\\.$", "Alright, let's roll! The trip takes $1.", "Everybody in? Then let's go! The trip takes $1.", "Off we go! $1, and we're there."),
        Rule("^The walk takes (.+)\\.$", "Shoes on, let's go! The walk takes $1.", "Fresh air, nice! The walk takes $1."),
        Rule("^You have reached your destination\\.(.*)$", "Here we are. Easy, right?$1", "You have reached your destination. You're welcome!$1", "Ta-da, we made it!$1"),
        Rule("^You have reached the parking lot\\.(.*)$", "Parking spot found, engine off!$1"),
        Rule("^You have reached your stop: (.+)\\.$", "Your stop: $1. Take a breather!"),
        Rule("^Attention, speed camera in (.+)\\. You are driving (\\d+), the limit is (\\d+)\\.$", "Hey, speed camera in $1! Off the gas, you are driving $2, the limit is $3.", "Whoa, slow down! Speed camera in $1. You are driving $2, the limit is $3."),
        Rule("^Attention, speed camera in (.+), the limit is (\\d+)\\.$", "Hey, speed camera in $1! The limit is $2.", "Behave yourself: speed camera in $1, the limit is $2."),
        Rule("^Attention, speed camera in (.+)\\.$", "Hey, speed camera in $1!", "Behave yourself: speed camera in $1."),
        Rule("^Speed camera in (.+)\\. You are driving (\\d+), the limit is (\\d+)\\.$", "Off the gas! Speed camera in $1, the limit is $3."),
        Rule("^Attention, the speed limit here is (\\d+)\\.$", "Hey, ease off the gas! The speed limit here is $1.", "Not so fast! The speed limit here is $1."),
        Rule("^New route\\.$", "Fine, let's do it differently. New route.", "No stress, new route.", "Change of plans! New route."),
        Rule("^(Traffic jam|Closure) on (.+)\\. New route\\.$", "$1 on $2? Not with us! New route."),
        Rule("^You are off the route(.*)$", "Hey, that was not the plan! You are off the route$1"),
        Rule("^(You have been driving for .+)\\. Time for a break\\.(.*)$", "$1. Respect! Now treat yourself to a break.$2"),
        Rule("^Get ready to get off: (.*)$", "Hey, wake up! Get ready to get off: $1"),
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
