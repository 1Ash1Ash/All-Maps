package app.umsicht

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.Locale

/**
 * Sprachansagen (Abbiegehinweise, Blitzer, Ausstiegs-Wecker) mit der Sprachausgabe des Geräts. Der Text bleibt auf dem Gerät,
 * soweit die eingestellte Sprachausgabe offline arbeitet. Musik wird während einer Ansage nur leiser gestellt.
 *
 * Die Sprache der Ansagen (lang: Deutsch oder Englisch) ist unabhängig von der App, die immer deutsch ist. Die Texte kommen schon in dieser Sprache an.
 *
 * Damit keine Ansage still ausfällt: Kann die eingestellte Sprachausgabe diese Sprache nicht, antwortet sie nicht oder bricht sie ab,
 * wird die nächste installierte genommen; braucht die Stimme Internet, eine offline vorhandene. Ist das Handy mit dem Auto
 * verbunden, dort läuft aber gerade keine Musik vom Handy (z. B. Radio), kommt die Ansage aus dem Lautsprecher des Handys.
 *
 * Eigene Stimmen (Voices.kt): eine gewählte spricht immer, die eingebaute auch von selbst, wenn das Handy keine passende Stimme hat.
 *
 * Drei Arten (mode): "voice" = Ansagen, "tone" = nur Signaltöne (Tones.kt), "off" = stumm. Gibt es keine passende Stimme, ertönt statt
 * der Ansage der Ton gleicher Wichtigkeit.
 */
object Voice {
    private const val PREFS = "voice"
    private const val GOOGLE = "com.google.android.tts"
    private const val OPEN_MS = 8_000L        // so lange darf eine Sprachausgabe zum Starten brauchen
    private const val AGAIN_MS = 20_000L      // nach einem Fehlschlag frühestens dann noch einmal versuchen
    private const val SILENT_MS = 5_000L      // so lange darf eine Ansage bis zum ersten Ton brauchen
    private const val TALK_MS = 30_000L       // meldet die Sprachausgabe kein Ende, gilt eine Ansage danach als vorbei
    private const val FRESH_MS = 8_000L       // ältere Ansagen nicht mehr nachholen („Jetzt abbiegen“ käme zu spät)
    private val main = Handler(Looper.getMainLooper())
    private val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    private val tones = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()

    private class Said(val text: String, val at: Long, val again: Boolean, val file: File?, val kind: String = "", val own: Boolean = false)

    private var tts: TextToSpeech? = null
    private var ready = false
    private var gen = 0                       // zählt die Startversuche; verspätete Antworten eines alten Versuchs gelten nicht
    private var engine = ""                   // Paketname der laufenden Sprachausgabe
    private val tried = LinkedHashSet<String>()
    private var failedAt = -AGAIN_MS
    private var focus: AudioFocusRequest? = null
    private var waiting: String? = null       // Ansage, die beim Starten der Sprachausgabe schon ansteht
    private var waitAt = 0L
    private var waitAgain = false
    private var waitKind = ""
    /** Was eine installierte Sprachausgabe stattdessen kann: Sprachen als Text (leer = startet nicht oder Stimme fehlt noch) und ob Deutsch oder Englisch dabei ist */
    private class Can(val langs: String, val de: Boolean, val en: Boolean)
    private val found = LinkedHashMap<String, Can>()
    private var seq = 0
    private val open = HashMap<String, Said>()
    private val files = ArrayDeque<Pair<String, File>>()
    private var player: MediaPlayer? = null
    private var heardAt = 0L                  // letztes Lebenszeichen der Sprachausgabe
    private var phone: AudioDeviceInfo? = null   // Ausgabe der laufenden Ansage; null = wie vom Gerät gewählt
    /** "" = noch nicht gestartet, "wait", "ok", "none" (keine Sprachausgabe für die eingestellte Sprache vorhanden) */
    @Volatile private var system = ""

    private fun prefs(app: Context) = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    /** Sprache der Ansagen: "de" | "en" */
    fun lang(ctx: Context): String = if (prefs(ctx.applicationContext).getString("lang", "de") == "en") "en" else "de"
    fun english(ctx: Context) = lang(ctx) == "en"
    /** Andere Sprache: laufende Ansage beenden und die Sprachausgabe neu suchen (die nächste Ansage oder prepare startet sie) */
    fun setLang(ctx: Context, l: String) {
        val app = ctx.applicationContext; val v = if (l == "en") "en" else "de"
        if (v == lang(app)) return
        prefs(app).edit().putString("lang", v).apply()
        main.post {
            waiting = null; quiet(true); release(app)
            val t = tts; gen++; tts = null; ready = false; engine = ""; system = ""; failedAt = -AGAIN_MS; found.clear()
            try { t?.shutdown() } catch (e: Exception) { Faults.note(e); /* egal */ }
        }
    }

    /** Kennung der App-eigenen Stimme, die gerade zuständig ist; "" = Sprachausgabe des Handys */
    private fun own(app: Context): String = Voices.pick(app).ifEmpty {
        if (Voices.usable(app, Voices.BUILTIN) && (system == "none" || (system != "ok" && prefs(app).getBoolean(nosys(app), false)))) Voices.BUILTIN else ""
    }
    fun state(ctx: Context): String = if (own(ctx.applicationContext).isEmpty()) system else if (Voices.loading) "wait" else "ok"
    private fun nosys(app: Context) = if (english(app)) "nosys_en" else "nosys"
    /** Merken, ob das Handy die Sprache selbst spricht: Sonst müsste jede Fahrt erst wieder alle Sprachausgaben durchprobieren */
    private fun known(app: Context, speaks: Boolean) { val p = prefs(app); val k = nosys(app); if (p.getBoolean(k, false) == speaks) p.edit().putBoolean(k, !speaks).apply() }

    /** Vorbereiten (dauert auf manchen Geräten eine Sekunde), damit die erste Ansage pünktlich kommt. */
    fun prepare(ctx: Context) = main.post {
        val app = ctx.applicationContext; val v = own(app)
        if (v.isNotEmpty()) Voices.warm(app, v)
        if (Voices.pick(app).isEmpty()) start(app, true)      // vielleicht hat das Handy inzwischen selbst eine passende Stimme
    }.let { }

    /** Unterwegs etwa jede Minute: eigene Stimme im Speicher halten. Sonst müsste sie nach langer Stille (Autobahn) erst laden, und die Ansage käme zu spät */
    fun keep(ctx: Context) { val app = ctx.applicationContext; if (mode(app) == "voice") own(app).let { if (it.isNotEmpty()) Voices.warm(app, it) } }
    /** Diese Ansage kommt gleich (nur für eigene Stimmen von Belang) */
    fun next(ctx: Context, text: String) {
        val app = ctx.applicationContext; if (text.isBlank() || mode(app) != "voice") return
        main.post { val v = own(app); if (v.isNotEmpty()) Voices.ahead(app, v, parts(app, clean(app, text.trim().take(300)))) }
    }

    /** Englisch: Umlaute, Abkürzungen und Uhrzeiten so, dass jede englische Stimme sie lesen kann. Deutsch macht die Sprachausgabe selbst */
    private fun clean(app: Context, s: String) = if (english(app)) SpokenEn.text(s) else s
    /** Sätze für eigene Stimmen */
    private fun parts(app: Context, s: String) = Spoken.sentences(if (english(app)) s else Spoken.text(s))
    private fun clock() = SystemClock.elapsedRealtime()

    private fun start(app: Context, force: Boolean = false) {
        if (tts != null || (system == "none" && !force && clock() - failedAt < AGAIN_MS)) return
        tried.clear(); found.clear(); open(app, null)
    }

    private fun open(app: Context, pkg: String?) {
        val g = ++gen
        system = "wait"; ready = false; engine = pkg ?: ""
        try {
            tts = TextToSpeech(app, { status -> main.post { if (g == gen) opened(app, status) } }, pkg)
            main.postDelayed({ if (g == gen && !ready && system == "wait") next(app) }, OPEN_MS)
        } catch (e: Exception) { Faults.note(e); tts = null; main.post { if (g == gen) next(app) } }
    }

    private fun opened(app: Context, status: Int) {
        val t = tts ?: return next(app)
        if (engine.isEmpty()) engine = try { t.defaultEngine } catch (e: Exception) { Faults.note(e); null } ?: ""
        if (status != TextToSpeech.SUCCESS || !speaks(t, lang(app))) return next(app)
        offline(t, lang(app))
        t.setAudioAttributes(attrs)
        t.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) { heardAt = clock() }
            override fun onDone(id: String?) { heardAt = clock(); main.post { done(app, id) } }
            @Deprecated("alte Android-Versionen") override fun onError(id: String?) = main.post { failed(app, id, TextToSpeech.ERROR) }.let { }
            override fun onError(id: String?, code: Int) = main.post { failed(app, id, code) }.let { }
            override fun onStop(id: String?, interrupted: Boolean) = main.post { finished(app, id) }.let { }
        })
        ready = true; system = "ok"; known(app, true)
        val w = waiting; waiting = null
        if (w != null && clock() - waitAt < FRESH_MS) speak(app, w, true, waitAgain, waitKind)
    }

    /** Diese Sprachausgabe taugt nicht: die nächste installierte versuchen (Google zuerst) */
    private fun next(app: Context) {
        val t = tts
        val all = try { t?.engines?.map { it.name } } catch (e: Exception) { Faults.note(e); null } ?: emptyList()
        tried += engine
        if (!ready && engine.isNotEmpty()) found[try { t?.engines?.firstOrNull { it.name == engine }?.label } catch (e: Exception) { Faults.note(e); null }?.ifBlank { null } ?: engine] = languages(t)
        gen++; tts = null; ready = false
        try { t?.shutdown() } catch (e: Exception) { Faults.note(e); /* egal */ }
        val n = all.filter { it !in tried }.sortedByDescending { it == GOOGLE }.firstOrNull()
        if (n != null) { open(app, n); return }
        system = "none"; failedAt = clock(); known(app, false)
        if (open.values.none { it.own }) { open.clear(); release(app) }
        val w = waiting; waiting = null; val v = own(app)
        if (w != null && clock() - waitAt < FRESH_MS) { if (v.isNotEmpty()) speakOwn(app, v, w, false, waitKind) else tone(app, waitKind) }
    }

    /** Was eine Sprachausgabe kann, Sprachen auf Deutsch („Englisch, Spanisch“) */
    private fun languages(t: TextToSpeech?): Can = try {
        val l = t?.availableLanguages.orEmpty().filter { t?.isLanguageAvailable(it) ?: -1 >= TextToSpeech.LANG_AVAILABLE }
        val all = l.map { it.getDisplayLanguage(Locale.GERMAN) }.filter { it.isNotBlank() }.distinct().sorted()
        Can(if (all.size > 4) all.take(3).joinToString(", ") + " und ${all.size - 3} weitere" else all.joinToString(", "), l.any { it.language in CODES.getValue("de") }, l.any { it.language in CODES.getValue("en") })
    } catch (e: Exception) { Faults.note(e); Can("", false, false) }

    /** voice | tone | off */
    fun mode(ctx: Context): String = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("mode", "voice") ?: "voice"
    fun setMode(ctx: Context, m: String) {
        val was = mode(ctx)
        ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("mode", if (m in listOf("tone", "off")) m else "voice").apply()
        if (m != "voice" && m != was) stop(ctx)       // nur beim Umschalten: die Einstellung wird öfter neu gesetzt und bräche sonst einen laufenden Ton ab
    }

    /** Signalton (Tones.kt); bei „stumm“ nicht, während einer Ansage nur vor Blitzern */
    fun tone(ctx: Context, kind: String) {
        val app = ctx.applicationContext
        if (kind.isEmpty() || mode(app) == "off") return
        main.post {
            if ((player != null || open.values.any { clock() - it.at < TALK_MS }) && !kind.startsWith("cam")) return@post
            focus(app)
            // Bluetooth schläft, solange nichts läuft, und verschluckt beim Aufwachen den Anfang
            val am = app.getSystemService(AudioManager::class.java)
            Tones.play(kind, tones, phone, if (phone == null && bluetooth(am) && am?.isMusicActive != true) 500 else 0) { if (open.isEmpty() && player == null) release(app) }
        }
    }

    private val CODES = mapOf("de" to listOf("de", "deu", "ger"), "en" to listOf("en", "eng"))
    private val PLACES = mapOf("de" to listOf(Locale.GERMANY, Locale.GERMAN, Locale("de", "AT"), Locale("de", "CH")), "en" to listOf(Locale.US, Locale.UK, Locale.ENGLISH, Locale("en", "AU"), Locale("en", "CA"), Locale("en", "IN")))
    private fun speaks(t: TextToSpeech, lang: String): Boolean = PLACES.getValue(lang).any {
        try { t.setLanguage(it) >= TextToSpeech.LANG_AVAILABLE } catch (e: Exception) { Faults.note(e); false }
    }

    private fun usable(v: android.speech.tts.Voice?) = v != null && !v.isNetworkConnectionRequired && v.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) != true

    /** Stimme nehmen, die ohne Internet spricht. true = es wurde gewechselt */
    private fun offline(t: TextToSpeech, lang: String): Boolean = try {
        val cur = t.voice
        val best = if (usable(cur)) null else t.voices?.filter { usable(it) && it.locale?.language in CODES.getValue(lang) }?.maxByOrNull { it.quality }
        best != null && best != cur && t.setVoice(best) == TextToSpeech.SUCCESS
    } catch (e: Exception) { Faults.note(e); false }

    /** Ansage; now = laufende Ansage abbrechen, sonst danach sprechen; kind: Ton gleicher Wichtigkeit ("" = keiner), falls nicht gesprochen wird */
    fun say(ctx: Context, text: String, now: Boolean, kind: String = "") {
        val s = text.trim().take(300)
        if (s.isEmpty()) return
        val app = ctx.applicationContext
        when (mode(app)) { "off" -> return; "tone" -> { tone(app, kind); return } }
        val t = clean(app, if (prefs(app).getBoolean("cheeky", false)) Cheeky.text(s) else s)
        main.post { route(app, t, now, kind) }
    }

    private fun route(app: Context, s: String, now: Boolean, kind: String) {
        val v = own(app); if (v.isNotEmpty()) { speakOwn(app, v, s, now, kind); return }
        start(app)
        if (ready) speak(app, s, now, false, kind) else if (system == "wait") later(s, false, kind) else if (own(app).isNotEmpty()) speakOwn(app, own(app), s, now, kind) else tone(app, kind)
    }

    /** Mit einer Stimme der App sprechen: Satz für Satz rechnen (Voices.kt) und wie eine Aufnahme abspielen */
    private fun speakOwn(app: Context, voice: String, text: String, now: Boolean, kind: String) {
        if (now) quiet(false)
        focus(app)
        val am = app.getSystemService(AudioManager::class.java)
        val wake = phone == null && player == null && bluetooth(am) && am?.isMusicActive != true
        val dir = File(app.cacheDir, "ansage").apply { mkdirs() }
        parts(app, text).forEachIndexed { i, part ->
            val id = "u" + (++seq); val f = File(dir, "$id.wav")
            open[id] = Said(part, clock(), false, f, if (i == 0) kind else "", true)
            Voices.say(app, voice, part, f, if (wake && i == 0) 500 else 0) { ok -> main.post {
                val s = open[id]
                if (s == null) try { f.delete() } catch (e: Exception) { Faults.note(e); /* inzwischen abgebrochen */ }
                else if (ok && (i > 0 || clock() - s.at < FRESH_MS)) done(app, id)
                else missed(app, id, s, ok)
            } }
        }
    }

    /** Die eigene Stimme konnte den Satz nicht sprechen: andere Stimme nehmen; kam er zu spät, nur der Ton */
    private fun missed(app: Context, id: String, s: Said, late: Boolean) {
        finished(app, id)
        if (clock() - s.at >= FRESH_MS) { tone(app, s.kind); return }
        if (!late) route(app, s.text, false, s.kind)
    }

    private fun later(text: String, again: Boolean, kind: String) { waiting = text; waitAt = clock(); waitAgain = again; waitKind = kind }

    /** Musik leiser stellen, solange etwas zu hören ist */
    private fun focus(app: Context) {
        if (focus != null) return
        val am = app.getSystemService(AudioManager::class.java)
        phone = speaker(app, am)          // vor dem Anfragen: danach gilt die eigene Ansage als laufende Musik
        val f = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(attrs).setOnAudioFocusChangeListener { }.build()
        if (try { am?.requestAudioFocus(f) } catch (e: Exception) { Faults.note(e); null } == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) focus = f
    }

    private fun speak(app: Context, text: String, now: Boolean, again: Boolean, kind: String) {
        val t = tts ?: return
        if (now) quiet(false)
        val am = app.getSystemService(AudioManager::class.java)
        focus(app)
        val id = "u" + (++seq)
        val file = if (phone == null) null else try { File(app.cacheDir, "ansage").apply { mkdirs() }.let { File(it, "$id.wav") } } catch (e: Exception) { Faults.note(e); null }
        open[id] = Said(text, clock(), again, file, kind)
        val r = try {
            if (file != null) t.synthesizeToFile(text, null, file, id)
            else {
                // Bluetooth schläft, solange nichts läuft, und verschluckt beim Aufwachen den Anfang
                val wake = bluetooth(am) && am?.isMusicActive != true; val mode = if (now) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD
                if (wake) t.playSilentUtterance(500, mode, "s$seq")
                t.speak(text, if (wake) TextToSpeech.QUEUE_ADD else mode, null, id)
            }
        } catch (e: Exception) { Faults.note(e); TextToSpeech.ERROR }
        // Verbindung zur Sprachausgabe verloren (z. B. vom System beendet oder gerade aktualisiert): neu starten und noch einmal
        if (r == TextToSpeech.ERROR) {
            open.remove(id)
            if (again) { later(text, true, kind); next(app); return }
            gen++; tts = null; ready = false; later(text, true, kind)
            try { t.shutdown() } catch (e: Exception) { Faults.note(e); /* egal */ }
            tried.clear(); open(app, engine.ifEmpty { null })
        } else main.postDelayed({ watch(app, id) }, SILENT_MS)
    }

    /** Nimmt die Sprachausgabe eine Ansage an, gibt aber kein Lebenszeichen von sich (eingefroren, vom Akku-Sparen angehalten): wie ein Fehler behandeln */
    private fun watch(app: Context, id: String) {
        val s = open[id] ?: return
        if (heardAt >= s.at || id != "u$seq" || try { tts?.isSpeaking == true } catch (e: Exception) { Faults.note(e); false }) return
        open.remove(id)
        if (s.again) { next(app); return }        // auch nach dem Neustart stumm: eine andere Sprachausgabe
        val t = tts; gen++; tts = null; ready = false; later(s.text, true, s.kind)
        try { t?.shutdown() } catch (e: Exception) { Faults.note(e); /* egal */ }
        tried.clear(); open(app, engine.ifEmpty { null })
    }

    private fun failed(app: Context, id: String?, code: Int) {
        val s = open.remove(id) ?: return finished(app, id)
        try { s.file?.delete() } catch (e: Exception) { Faults.note(e); /* egal */ }
        val t = tts
        if (s.again || t == null || clock() - s.at > FRESH_MS) { finished(app, id); return }
        // Stimme braucht Netz oder ist noch nicht geladen: offline vorhandene Stimme, sonst eine andere Sprachausgabe
        if (offline(t, lang(app))) { speak(app, s.text, false, true, s.kind); return }
        if (code == TextToSpeech.ERROR_INVALID_REQUEST) { finished(app, id); return }
        later(s.text, true, s.kind); next(app)
    }

    private fun done(app: Context, id: String?) {
        val s = open[id]
        if (s?.file == null) { finished(app, id); return }
        files.addLast(id!! to s.file); if (player == null) play(app)
    }

    /** Fertige Aufnahmen nacheinander über den Lautsprecher des Handys */
    private fun play(app: Context) {
        val (id, f) = files.removeFirstOrNull() ?: return
        fun end(p: MediaPlayer?) { if (player === p) player = null; try { p?.release() } catch (e: Exception) { Faults.note(e); /* egal */ }; try { f.delete() } catch (e: Exception) { Faults.note(e); /* egal */ }; finished(app, id); if (player == null) play(app) }
        val p = MediaPlayer(); player = p
        try {
            p.setAudioAttributes(attrs); p.setDataSource(f.path)
            if (Build.VERSION.SDK_INT >= 28) p.preferredDevice = phone
            p.setOnCompletionListener { end(it) }; p.setOnErrorListener { mp, _, _ -> end(mp); true }
            p.prepare(); p.start()
        } catch (e: Exception) { Faults.note(e); end(p) }
    }

    private fun bluetooth(am: AudioManager?) = try { am?.getDevices(AudioManager.GET_DEVICES_OUTPUTS)?.any { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || (Build.VERSION.SDK_INT >= 31 && it.type in listOf(AudioDeviceInfo.TYPE_BLE_HEADSET, AudioDeviceInfo.TYPE_BLE_SPEAKER)) } == true } catch (e: Exception) { Faults.note(e); false }

    /** Lautsprecher des Handys, falls die Ansage dorthin soll; null = dorthin, wo auch Musik laufen würde */
    private fun speaker(app: Context, am: AudioManager?): AudioDeviceInfo? {
        if (Build.VERSION.SDK_INT < 28 || am == null || !bluetooth(am)) return null
        val p = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        when (p.getString("out", "auto")) { "bt" -> return null; "phone" -> {} else -> if (!p.getBoolean("car", true) || am.isMusicActive) return null }
        return am.getDevices(AudioManager.GET_DEVICES_OUTPUTS).firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
    }

    /** Freche Sprüche (Cheeky.kt) */
    fun cheeky(ctx: Context, on: Boolean) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("cheeky", on).apply()

    /** out: auto | bt | phone; car: gerade im Auto unterwegs (sonst gelten verbundene Geräte als Kopfhörer) */
    fun output(ctx: Context, out: String, car: Boolean) {
        ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("out", if (out in listOf("bt", "phone")) out else "auto").putBoolean("car", car).apply()
    }

    /** Für die Anzeige: { own (Kennung der App-eigenen Stimme, "" = Sprachausgabe des Handys), state, tone (Grund, falls der letzte Signalton nicht zu hören war), vol (0–100), out (Name der Ausgabe) } */
    fun info(ctx: Context): String {
        val am = ctx.getSystemService(AudioManager::class.java)
        val vol = try { 100 * am.getStreamVolume(AudioManager.STREAM_MUSIC) / maxOf(1, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)) } catch (e: Exception) { Faults.note(e); 100 }
        val bt = bluetooth(am)
        val o = JSONObject()
        if (system == "none") o.put("found", JSONArray(found.map { (n, c) -> JSONObject().put("name", n).put("langs", c.langs).put("de", c.de).put("en", c.en) }))
        return o.put("own", own(ctx.applicationContext)).put("sys", system).put("state", state(ctx)).put("tone", Tones.fault).put("vol", vol).put("out", if (!bt) "" else if ((if (focus != null) phone else speaker(ctx, am)) != null) "phone" else "bt").toString()
    }

    /** Medienlautstärke auf einen hörbaren Wert */
    fun louder(ctx: Context) {
        val am = ctx.getSystemService(AudioManager::class.java)
        try { am.setStreamVolume(AudioManager.STREAM_MUSIC, (am.getStreamMaxVolume(AudioManager.STREAM_MUSIC) * 6 + 9) / 10, AudioManager.FLAG_SHOW_UI) } catch (e: Exception) { Faults.note(e); /* „Nicht stören“ kann das verbieten */ }
    }

    /** Stimme nachladen: Seite der Sprachausgabe, sonst die Android-Einstellungen dafür */
    fun install(a: Activity) {
        for (i in listOf(Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA), Intent("com.android.settings.TTS_SETTINGS"), Intent(android.provider.Settings.ACTION_SETTINGS)))
            try { a.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return } catch (e: Exception) { Faults.note(e); /* nächste */ }
    }

    // Erst nach der letzten Ansage die Musik wieder lauter stellen
    private fun finished(app: Context, id: String?) {
        open.remove(id)?.file?.let { f -> if (files.none { it.second == f }) try { f.delete() } catch (e: Exception) { Faults.note(e); /* egal */ } }
        if ((id == "u$seq" || open.isEmpty()) && player == null && files.isEmpty() && !Tones.on) release(app)   // auch, wenn der letzte Satz ausfiel, während der vorige noch lief
    }

    private fun release(app: Context) {
        focus?.let { app.getSystemService(AudioManager::class.java)?.abandonAudioFocusRequest(it) }
        focus = null
    }

    private fun quiet(all: Boolean) {
        if (open.values.any { it.own }) Voices.halt()
        try { player?.release() } catch (e: Exception) { Faults.note(e); /* egal */ }
        player = null
        files.forEach { try { it.second.delete() } catch (e: Exception) { Faults.note(e); /* egal */ } }; files.clear()
        if (all || phone != null || open.isNotEmpty()) try { tts?.stop() } catch (e: Exception) { Faults.note(e); /* egal */ }
        open.values.forEach { try { it.file?.delete() } catch (e: Exception) { Faults.note(e); /* egal */ } }; open.clear()
    }

    fun stop(ctx: Context) = main.post { waiting = null; Tones.stop(); quiet(true); release(ctx.applicationContext) }.let { }
}
