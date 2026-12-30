package app.umsicht

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.OpenableColumns
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.nio.channels.FileChannel
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import java.util.zip.ZipInputStream

/**
 * Stimmen, die All-Maps selbst mitbringt oder die man als Datei lädt (Piper-Format: .onnx und .onnx.json). Gerechnet wird auf dem Handy,
 * nichts davon geht ins Internet. Gesprochen wird über Voice.kt; hier liegen Auswahl, Import und das Rechnen in einem eigenen Thread.
 */
object Voices {
    const val BUILTIN = "in"
    private const val TAG = "Stimme"
    private const val PREFS = "voice"
    private const val ASSET = "stimme/voice.onnx"
    private const val IDLE_MS = 10 * 60_000L          // so lange unbenutzt: Speicher freigeben
    private const val MAX_MODEL = 260L * 1024 * 1024
    private const val MAX_JSON = 3L * 1024 * 1024
    private const val MAX_VOICES = 12
    private val main = Handler(Looper.getMainLooper())
    private val work = Executors.newSingleThreadExecutor { Thread(it, "Stimme").apply { isDaemon = true } }
    private val round = AtomicInteger()               // steigt bei jedem Abbruch; ältere Aufträge gelten nicht mehr
    @Volatile private var piper: Piper? = null
    @Volatile private var loaded = ""                 // Stimme, die gerade im Speicher liegt
    private var tongue = ""                           // Sprache der Aussprache-Daten; "" = noch nicht geladen
    @Volatile private var early = false               // rechnet gerade einen Satz auf Vorrat
    @Volatile private var soon: Pair<String, List<String>>? = null   // Stimme und Sätze, die gleich drankommen
    /** Lädt gerade eine Stimme (dauert beim ersten Mal ein bis zwei Sekunden) */
    @Volatile var loading = false
        private set
    /** Stimmen, die auf diesem Handy nicht laufen: Kennung → Grund */
    private val bad = java.util.concurrent.ConcurrentHashMap<String, String>()

    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun home(c: Context) = File(c.applicationContext.filesDir, "voices")
    private fun okId(id: String) = Regex("own[a-z0-9]{1,16}").matches(id)
    private fun folder(c: Context, id: String) = File(home(c), id)

    @Volatile private var hasAsset: Boolean? = null
    private fun builtin(c: Context): Boolean = hasAsset ?: try { c.applicationContext.assets.openFd(ASSET).use { it.length > 0 } } catch (e: java.io.FileNotFoundException) { false /* gibt es nicht: kein Fehler */ } catch (e: Exception) { Faults.note(e); false }.also { hasAsset = it }

    /** Gewählte Stimme: "" = automatisch, "in" = eingebaute, sonst eine eigene */
    fun pick(c: Context): String { val p = prefs(c).getString("own", "") ?: ""; return if (p.isEmpty() || usable(c, p)) p else "" }
    fun usable(c: Context, id: String): Boolean = !bad.containsKey(id) && crashes(c, id) < 2 && if (id == BUILTIN) builtin(c) else okId(id) && File(folder(c, id), "voice.onnx").exists()

    fun choose(c: Context, id: String) {
        if (id.isNotEmpty() && id != BUILTIN && !okId(id)) return
        bad.remove(id); prefs(c).edit().putString("own", id).remove("busy_$id").apply()
        if (id != loaded) { halt(); if (usable(c, id)) warm(c, id) else free() }
    }

    fun tune(c: Context, id: String, speed: Double, speaker: Int) {
        prefs(c).edit().putFloat("speed", (if (speed.isFinite()) speed else 1.0).coerceIn(0.6, 1.6).toFloat()).apply { if (id == BUILTIN || okId(id)) putInt("speaker_$id", maxOf(0, speaker)) }.apply()
    }

    fun remove(c: Context, id: String) {
        if (!okId(id)) return
        halt()
        prefs(c).edit().apply { if (pick(c) == id) putString("own", "") }.remove("speaker_$id").remove("busy_$id").apply(); bad.remove(id)
        val dir = folder(c, id)
        work.execute { if (loaded == id) drop(); dir.deleteRecursively(); shelf(c.applicationContext).listFiles()?.filter { it.name.startsWith("$id-") }?.forEach { it.delete() } }
    }

    // Stürzt der Rechenkern an einer Stimme ab, reißt er die App mit. Darum vorher vermerken und nach zwei Abstürzen diese Stimme nicht mehr nehmen
    private fun crashes(c: Context, id: String) = prefs(c).getInt("busy_$id", 0)

    // ---------------------------------------------------------------- Rechnen (alles im Thread „Stimme“)

    /** Aussprache-Daten einmal je App-Version aus der App ins Dateisystem legen (eSpeak braucht Dateien) */
    private fun phonetics(c: Context) {
        val want = Voice.lang(c); if (tongue == want) return
        if (tongue.isNotEmpty()) { if (!Espeak.open(File(c.filesDir, "espeak").path, want)) throw IOException("Aussprache-Daten fehlen"); tongue = want; return }   // andere Sprache der Ansagen
        val base = File(c.filesDir, "espeak"); val mark = File(base, "fertig-${BuildConfig.VERSION_CODE}")
        if (!mark.exists()) {
            base.deleteRecursively()
            fun copy(path: String) {
                val kids = c.assets.list(path).orEmpty()
                if (kids.isEmpty()) { val to = File(base, path); to.parentFile?.mkdirs(); c.assets.open(path).use { i -> to.outputStream().use { i.copyTo(it) } } } else kids.forEach { copy("$path/$it") }
            }
            copy("espeak-ng-data"); mark.writeText("")
        }
        System.loadLibrary("aussprache")
        if (!Espeak.open(base.path, want)) { mark.delete(); throw IOException("Aussprache-Daten fehlen") }
        tongue = want
    }

    private fun open(c: Context, id: String): Piper {
        piper?.let { if (loaded == id) return it }
        drop(); loading = true
        try {
            phonetics(c)
            val threads = (Runtime.getRuntime().availableProcessors() - 1).coerceIn(1, 4)
            val p = if (id == BUILTIN) c.assets.openFd(ASSET).use { fd ->
                val map = fd.createInputStream().channel.use { it.map(FileChannel.MapMode.READ_ONLY, fd.startOffset, fd.length) }
                Piper(map, PiperInfo(c.assets.open("$ASSET.json").use { it.readBytes().decodeToString() }), threads)
            } else folder(c, id).let { Piper(File(it, "voice.onnx"), PiperInfo(File(it, "voice.onnx.json").readText()), threads) }
            piper = p; loaded = id; return p
        } finally { loading = false }
    }

    private fun drop() { try { piper?.close() } catch (e: Exception) { Faults.note(e); /* egal */ }; piper = null; loaded = "" }

    /** Beim ersten Benutzen einer Stimme vermerken, dass sie gerade läuft; nach dem ersten fertigen Satz ist sie erprobt */
    private val proven = HashSet<String>()
    private fun <T> guard(c: Context, id: String, run: () -> T): T {
        if (id in proven) return run()
        val key = "busy_$id"; val n = crashes(c, id)
        prefs(c).edit().putInt(key, n + 1).commit()
        try { return run().also { proven += id } } finally { prefs(c).edit().remove(key).commit() }
    }

    // Fertige Sätze aufheben: „Jetzt rechts abbiegen“ kommt immer wieder und ist dann ohne Rechnen sofort da (Akku, pünktlich)
    private const val KEEP = 80
    private fun shelf(c: Context) = File(c.cacheDir, "saetze")
    private fun kept(c: Context, id: String, text: String): File {
        val key = "${if (Voice.english(c)) "en|" else ""}$text|${prefs(c).getFloat("speed", 1f)}|${prefs(c).getInt("speaker_$id", 0)}"
        return File(shelf(c), id + "-" + java.security.MessageDigest.getInstance("SHA-256").digest(key.toByteArray()).take(12).joinToString("") { "%02x".format(it) } + ".wav")
    }
    private fun store(rate: Int, parts: List<FloatArray>, to: File) {
        to.parentFile?.mkdirs(); val half = File(to.path + ".neu"); Piper.wav(half, rate, parts, 0)
        if (!half.renameTo(to)) throw IOException("Speichern nicht möglich")
        val all = to.parentFile?.listFiles().orEmpty(); if (all.size > KEEP) all.sortedBy { it.lastModified() }.take(all.size - KEEP * 3 / 4).forEach { it.delete() }
    }

    private fun compute(c: Context, id: String, text: String, file: File, lead: Int, r: Int): Boolean {
        val k = kept(c, id, text)
        if (k.exists()) try { Piper.copy(k, file, lead); k.setLastModified(System.currentTimeMillis()); return true } catch (e: IOException) { Faults.note(e); k.delete() }
        if (!calc(c, id, text, k, r)) return false
        Piper.copy(k, file, lead); return true
    }

    /** Aufgehobene Sätze löschen: Darin können Straßen und Ziele vorkommen */
    fun forget(c: Context) { soon = null; work.execute { shelf(c.applicationContext).deleteRecursively() } }

    /** Satz rechnen und ablegen; false = abgebrochen */
    private fun calc(c: Context, id: String, text: String, to: File, r: Int): Boolean = guard(c, id) {
        phonetics(c); val p = open(c, id); p.go()
        val speed = prefs(c).getFloat("speed", 1f); val speaker = prefs(c).getInt("speaker_$id", 0).coerceIn(0, maxOf(0, p.info.speakers - 1))
        val parts = ArrayList<FloatArray>()
        for (ids in p.info.sentences(Espeak.phonemes(text.toByteArray()))) { if (r != round.get()) return@guard false; parts += p.run(ids, speed, speaker) ?: return@guard false }
        if (r != round.get()) return@guard false
        if (parts.isEmpty()) parts += FloatArray(p.info.rate / 20)     // nichts Sprechbares (nur Zeichen): kurze Stille statt endlos neu versuchen
        store(p.info.rate, parts, to); true
    }

    /** text in file sprechen, lead ms Stille davor. done(true) = Datei fertig, done(false) = fehlgeschlagen oder abgebrochen; kommt aus dem Rechen-Thread */
    fun say(c: Context, id: String, text: String, file: File, lead: Int, done: (Boolean) -> Unit) {
        val app = c.applicationContext; val r = round.get()
        main.removeCallbacks(rest)
        if (early) piper?.halt()                      // Vorrat hat Zeit, diese Ansage nicht
        work.execute {
            val t = SystemClock.elapsedRealtime()
            val ok = if (r != round.get()) false else try { compute(app, id, text, file, lead, r) } catch (e: Throwable) { Faults.note(e); fail(id, e); false }
            if (ok && BuildConfig.DEBUG) Log.i(TAG, "$id: ${SystemClock.elapsedRealtime() - t} ms für ${file.length() / 2 * 1000 / maxOf(1, piper?.info?.rate ?: 1)} ms Ton")
            done(ok); main.removeCallbacks(rest); main.postDelayed(rest, IDLE_MS)
            stock(app)
        }
    }

    /** Diese Sätze kommen gleich: schon rechnen, damit „Jetzt rechts abbiegen“ ohne Wartezeit da ist */
    fun ahead(c: Context, id: String, parts: List<String>) { val app = c.applicationContext; soon = id to parts; work.execute { stock(app) } }
    private fun stock(c: Context) {
        val x = soon ?: return; val r = round.get(); if (loaded != x.first) return
        for (t in x.second) {
            val k = kept(c, x.first, t); if (k.exists()) continue
            early = true
            try { if (!calc(c, x.first, t, k, r)) return } catch (e: Throwable) { Faults.note(e); fail(x.first, e) } finally { early = false }   // abgebrochen: nach der dringenden Ansage noch einmal
        }
        if (soon === x) soon = null
    }

    private fun fail(id: String, e: Throwable) {
        Log.w(TAG, "$id läuft nicht", e); drop()
        bad[id] = if (e is OutOfMemoryError) "zu wenig Arbeitsspeicher" else if (e is UnsatisfiedLinkError) "dieser Prozessor wird nicht unterstützt" else (e.message ?: e.javaClass.simpleName).take(160)
    }

    /** Schon laden, damit die erste Ansage pünktlich kommt */
    fun warm(c: Context, id: String) {
        val app = c.applicationContext; main.removeCallbacks(rest); main.postDelayed(rest, IDLE_MS)
        if (loaded == id) return
        loading = true
        work.execute { try { if (usable(app, id)) guard(app, id) { open(app, id) } } catch (e: Throwable) { Faults.note(e); fail(id, e) } finally { loading = false } }
    }

    /** Laufende und wartende Aufträge verwerfen */
    fun halt() { round.incrementAndGet(); piper?.halt() }
    private val rest = Runnable { free() }
    private fun free() { work.execute { drop() } }

    // ---------------------------------------------------------------- Eigene Stimmen

    /** { pick, speed, items: [{ id, name, lang, quality, mb, speakers, speaker, fault }] } */
    fun list(c: Context): String {
        val items = JSONArray()
        // Begonnene Auswahl, zu der die zweite Datei nie kam
        File(home(c), "neu").let { if (it.exists() && System.currentTimeMillis() - it.lastModified() > 3600_000L) work.execute { it.deleteRecursively() } }
        fun add(id: String, o: JSONObject, mb: Long) = items.put(o.put("id", id).put("mb", mb / 1048576.0).put("speaker", prefs(c).getInt("speaker_$id", 0)).put("fault", bad[id] ?: if (crashes(c, id) >= 2) "hat die App zum Absturz gebracht" else ""))
        if (builtin(c)) add(BUILTIN, JSONObject().put("name", "Thorsten").put("lang", "de"), 0)
        home(c).listFiles()?.filter { okId(it.name) }?.sortedBy { it.name }?.forEach { d ->
            val o = try { JSONObject(File(d, "about.json").readText()) } catch (e: Exception) { Faults.note(e); null } ?: return@forEach
            add(d.name, o, File(d, "voice.onnx").length())
        }
        return JSONObject().put("pick", pick(c)).put("speed", prefs(c).getFloat("speed", 1f).toDouble()).put("items", items).toString()
    }

    /**
     * Gewählte Dateien übernehmen und mit einem Satz ausprobieren. more = gehört zur vorigen Auswahl (zweite Datei nachgereicht).
     * Ergebnis als JSON: { id } | { need: "json" | "onnx" } | { error }
     */
    fun import(c: Context, uris: List<Uri>, more: Boolean, done: (String) -> Unit) {
        val app = c.applicationContext
        work.execute {
            val o = JSONObject(); val tmp = File(home(app), "neu")
            try {
                if (!more) tmp.deleteRecursively()
                tmp.mkdirs()
                for (u in uris.take(4)) take(app, u, tmp)
                val model = File(tmp, "voice.onnx"); val json = File(tmp, "voice.onnx.json")
                if (!model.exists() && !json.exists()) throw IOException("Das sind keine Stimm-Dateien")
                if (!json.exists()) o.put("need", "json") else if (!model.exists()) o.put("need", "onnx") else o.put("id", install(app, tmp))
            } catch (e: Throwable) { Faults.note(e)
                Log.w(TAG, "Import", e); tmp.deleteRecursively()
                o.put("error", if (e is IOException) e.message ?: "Datei nicht lesbar" else if (e is OutOfMemoryError) "Zu wenig Arbeitsspeicher für diese Stimme" else "Die Datei lässt sich nicht lesen")
            }
            done(o.toString())
        }
    }

    private fun install(app: Context, tmp: File): String {
        val all = home(app).listFiles()?.count { okId(it.name) } ?: 0
        if (all >= MAX_VOICES) throw IOException("Es sind schon $MAX_VOICES Stimmen da. Lösch zuerst eine.")
        val info = try { PiperInfo(File(tmp, "voice.onnx.json").readText()) } catch (e: org.json.JSONException) { Faults.note(e); throw IOException("Die .json-Datei gehört nicht zu einer Piper-Stimme") }
        val id = "own" + java.lang.Long.toString(System.currentTimeMillis(), 36)
        val file = try { File(tmp, "name").readText() } catch (e: Exception) { Faults.note(e); "" }
        val name = Regex("^[a-z]{2,3}_[A-Z]{2}-(.+)-(x_low|low|medium|high)$").find(file)?.groupValues?.get(1) ?: info.name.ifEmpty { file }
        File(tmp, "about.json").writeText(JSONObject().put("name", name.replace('_', ' ').trim().replaceFirstChar { it.uppercase() }.take(40).ifEmpty { "Eigene Stimme" }).put("lang", info.lang).put("quality", info.quality).put("speakers", info.speakers).toString())
        File(tmp, "name").delete()
        val dir = folder(app, id); if (!tmp.renameTo(dir)) throw IOException("Speichern nicht möglich")
        try { guard(app, id) {
            val p = try { open(app, id) } catch (e: ai.onnxruntime.OrtException) { Faults.note(e); throw IOException("Die .onnx-Datei ist beschädigt oder keine Piper-Stimme") }
            p.go(); val s = p.info.sentences(Espeak.phonemes("Guten Tag.".toByteArray()))
            if (s.isEmpty() || (p.run(s[0])?.size ?: Int.MAX_VALUE) < 800) throw IOException("Die Stimme bleibt stumm")
        } } catch (e: Throwable) { Faults.note(e); drop(); dir.deleteRecursively(); throw e }
        prefs(app).edit().putString("own", id).apply()
        return id
    }

    /** Eine gewählte Datei am Inhalt erkennen und ablegen: Beschreibung (JSON), Modell (ONNX) oder ein ZIP mit beidem */
    private fun take(app: Context, uri: Uri, tmp: File) {
        val name = try { app.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null } } catch (e: Exception) { Faults.note(e); null }.orEmpty()
        (app.contentResolver.openInputStream(uri) ?: throw IOException("Datei nicht lesbar")).buffered().use { store(it, name, tmp, true) }
    }

    private fun store(s: InputStream, name: String, tmp: File, zip: Boolean) {
        val i = if (s.markSupported()) s else s.buffered()
        i.mark(16); val h = ByteArray(4); var n = 0; while (n < 4) { val k = i.read(h, n, 4 - n); if (k < 0) break; n += k }; i.reset()
        when {
            zip && n == 4 && h[0] == 'P'.code.toByte() && h[1] == 'K'.code.toByte() -> { val z = ZipInputStream(i); var e = z.nextEntry; var k = 0
                while (e != null && k++ < 60) { if (!e.isDirectory && (e.name.endsWith(".onnx", true) || e.name.endsWith(".json", true))) store(z.buffered(), e.name.substringAfterLast('/'), tmp, false); e = z.nextEntry } }
            n > 0 && h.take(n).firstOrNull { it > 32 } == '{'.code.toByte() -> limit(i, File(tmp, "voice.onnx.json"), MAX_JSON)
            n > 0 && h[0] == 8.toByte() -> { limit(i, File(tmp, "voice.onnx"), MAX_MODEL); File(tmp, "name").writeText(name.removeSuffix(".onnx").take(80)) }
            zip -> throw IOException("„${name.take(60).ifEmpty { "Datei" }}“ ist keine Stimm-Datei. Gebraucht werden die beiden Dateien .onnx und .onnx.json.")
        }
    }

    private fun limit(i: InputStream, to: File, max: Long) {
        to.outputStream().use { o -> val b = ByteArray(256 * 1024); var all = 0L
            while (true) { val n = i.read(b); if (n < 0) break; all += n
                if (all > max) throw IOException("Die Datei ist zu groß"); if (to.usableSpace < 50L * 1024 * 1024) throw IOException("Zu wenig freier Speicherplatz"); o.write(b, 0, n) } }
    }
}
