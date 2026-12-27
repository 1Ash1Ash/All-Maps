package app.umsicht

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.io.InterruptedIOException
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Kartenkacheln auf dem Gerät zwischenspeichern.
 *
 * Bekannte Kachel-Server werden über diesen Speicher geladen: Vorhandene Kacheln erscheinen
 * sofort (auch offline). Ist eine Kachel älter als [FRESH_MS], wird sie trotzdem sofort gezeigt
 * und im Hintergrund erneuert, damit beim nächsten Mal die neue Fassung da ist.
 * Das schont auch die kostenlosen Kachel-Server (deren Nutzungsregeln verlangen Zwischenspeichern).
 * Live-Kacheln (Regenradar, Gewitter, Verkehr) laufen bewusst NICHT hier durch.
 */
class TileCache(private val dir: File, base: OkHttpClient, private val userAgent: String) {

    companion object {
        private const val FRESH_MS = 3L * 24 * 3600 * 1000      // 3 Tage frisch
        private const val MAX_BYTES = 400L * 1024 * 1024         // höchstens 400 MB
        private const val TRIM_TO = 320L * 1024 * 1024
        private const val MAX_TILE = 3 * 1024 * 1024              // einzelne Kachel höchstens 3 MB
        private const val TOUCH_MS = 24L * 3600 * 1000            // „zuletzt benutzt“ höchstens einmal am Tag schreiben
        private const val HEX = "0123456789abcdef"
        private val HOSTS = Regex(
            "^(tile\\.openstreetmap\\.org|server\\.arcgisonline\\.com|tile\\.memomaps\\.de|[abc]\\.tile\\.opentopomap\\.org" +
                "|[abc]\\.tiles\\.openrailwaymap\\.org|tile\\.waymarkedtrails\\.org|tiles\\.openseamap\\.org|[a-d]\\.basemaps\\.cartocdn\\.com|sgx\\.geodatenzentrum\\.de|gibs\\.earthdata\\.nasa\\.gov" +
                // Luftbilder und Kataster der Länder
                "|www\\.wms\\.nrw\\.de|owsproxy\\.lgl-bw\\.de|geoservices\\.bayern\\.de|isk\\.geobasis-bb\\.de|www\\.gds-srv\\.hessen\\.de|www\\.geodaten-mv\\.de" +
                "|opendata\\.lgln\\.niedersachsen\\.de|geo4\\.service24\\.rlp\\.de|geoportal\\.saarland\\.de|geodienste\\.sachsen\\.de|www\\.geoproxy\\.geoportal-th\\.de" +
                // Lärm, Schutzgebiete, Radon
                "|datahub\\.uba\\.de|geoinformation\\.eisenbahn-bundesamt\\.de|www\\.imis\\.bfs\\.de)$"
        )
    }

    private val client = base.newBuilder().callTimeout(60, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS).build()
    private val refreshing = ConcurrentHashMap.newKeySet<String>()
    private val writes = AtomicInteger()

    init { dir.mkdirs() }

    fun handles(req: WebResourceRequest): Boolean = req.method == "GET" && mine(req.url)
    private fun mine(u: Uri) = u.scheme == "https" && HOSTS.matches(u.host ?: "") && u.toString().length < 600

    // ---- Vorab bestellte Kacheln (tiles.js): Die WebView ruft abgefangene Bilder nur zu dritt bis siebt ab, hier laden alle gleichzeitig
    private class Job(val url: String) { val ids = HashSet<String>(); var call: Call? = null; val done = CountDownLatch(1) }
    private val jobs = HashMap<String, Job>()              // Adresse → läuft gerade (zugleich das Schloss für alles hier)
    private val byId = HashMap<String, Job>()
    private val fresh = LinkedHashMap<String, ByteArray>()  // gerade geladen, noch nicht im Gerätespeicher
    private val said = StringBuilder()
    private val main = Handler(Looper.getMainLooper())
    /** Meldet der Seite fertige Kacheln: „Nummer:Status“, durch Leerzeichen getrennt; Status 0 = kein Netz */
    var tell: (String) -> Unit = {}

    /** Je Zeile „Nummer Adresse“. Antwort je Zeile ein Zeichen: 1 liegt bereit, 0 wird geladen und gemeldet, 2 läuft nicht über diesen Speicher */
    fun ask(list: String): String {
        val out = StringBuilder(); val start = ArrayList<Job>()
        for (line in list.split('\n')) {
            val i = line.indexOf(' '); val id = line.substring(0, maxOf(i, 0)); val url = line.substring(i + 1)
            if (i < 1 || !mine(Uri.parse(url))) { out.append('2'); continue }
            if (synchronized(jobs) { fresh.containsKey(url) } || fileFor(url).exists()) { out.append('1'); continue }
            out.append('0')
            synchronized(jobs) { val j = jobs.getOrPut(url) { Job(url).also { start.add(it) } }; j.ids.add(id); byId[id] = j }
        }
        if (start.isNotEmpty()) aside { for (j in start) fetch(j) }   // die Seite wartet auf die Antwort: hier nichts, was dauern kann
        return out.toString()
    }

    /** Nicht mehr gebrauchte Kacheln abbestellen (Nummern, durch Leerzeichen getrennt) */
    fun drop(ids: String) {
        val off = ArrayList<Call>()
        synchronized(jobs) { for (id in ids.split(' ')) { val j = byId.remove(id) ?: continue; j.ids.remove(id); if (j.ids.isEmpty()) { jobs.remove(j.url, j); j.call?.let { off.add(it) }; j.done.countDown() } } }
        if (off.isNotEmpty()) aside { for (c in off) c.cancel() }
    }
    private fun aside(f: () -> Unit) = client.dispatcher.executorService.execute(f)

    private fun fetch(j: Job) {
        val call = try { client.newCall(request(j.url)) } catch (e: IllegalArgumentException) { Faults.note(e); finish(j, 400, null); return }
        synchronized(jobs) { if (jobs[j.url] !== j) return; j.call = call }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                // Vielleicht ist die Leitung tot (Funkloch, anderes Netz): für die nächsten Abrufe eine neue
                if (e is InterruptedIOException) client.connectionPool.evictAll()
                finish(j, 0, null)
            }
            override fun onResponse(call: Call, response: Response) {
                var code = 0; var b: ByteArray? = null
                try { response.use { r -> b = bodyOf(r); code = if (b != null) 200 else if (r.code in 400..599) r.code else 502 } } catch (e: Exception) { if (e !is IOException) Faults.note(e) }
                finish(j, code, b)
            }
        })
    }

    private fun finish(j: Job, code: Int, b: ByteArray?) {
        synchronized(jobs) {
            jobs.remove(j.url, j)
            if (b != null) { fresh[j.url] = b; val old = fresh.entries.iterator(); while (fresh.size > 120 && old.hasNext()) { old.next(); old.remove() } }
            if (j.ids.isNotEmpty()) { if (said.isEmpty()) main.postDelayed(::flush, 12); for (id in j.ids) { byId.remove(id); said.append(if (said.isEmpty()) "" else " ").append(id).append(':').append(code) } }
        }
        j.done.countDown()
        if (b != null && write(fileFor(j.url), b)) synchronized(jobs) { fresh.remove(j.url, b) }
    }
    private fun flush() { val s = synchronized(jobs) { said.toString().also { said.setLength(0) } }; if (s.isNotEmpty()) tell(s) }

    private fun fileFor(url: String): File {
        val name = StringBuilder(42)
        for (b in MessageDigest.getInstance("SHA-1").digest(url.toByteArray())) {
            name.append(HEX[(b.toInt() shr 4) and 15]).append(HEX[b.toInt() and 15])
        }
        return File(dir, name.append(".t").toString())
    }

    private fun mime(b: ByteArray): String = when {
        b.size > 3 && b[0] == 0xFF.toByte() && b[1] == 0xD8.toByte() -> "image/jpeg"
        b.size > 12 && b[0] == 'R'.code.toByte() && b[8] == 'W'.code.toByte() -> "image/webp"
        else -> "image/png"
    }

    private fun ok(bytes: ByteArray) = WebResourceResponse(mime(bytes), null, 200, "OK",
        mapOf("Cache-Control" to "no-store"), ByteArrayInputStream(bytes))

    /** Datei: 8 Byte Abrufzeit + Kachel. */
    private fun read(f: File): Pair<Long, ByteArray>? = try {
        val all = f.readBytes()
        if (all.size <= 8) null else {
            var t = 0L
            for (i in 0 until 8) t = (t shl 8) or (all[i].toLong() and 0xFF)
            Pair(t, all.copyOfRange(8, all.size))
        }
    } catch (e: IOException) { Faults.note(e); null }

    private fun write(f: File, bytes: ByteArray): Boolean {
        try {
            val tmp = File(dir, f.name + ".tmp" + Thread.currentThread().id)
            val now = System.currentTimeMillis()
            val head = ByteArray(8) { i -> (now shr (56 - 8 * i)).toByte() }
            tmp.outputStream().use { it.write(head); it.write(bytes) }
            if (!tmp.renameTo(f)) { tmp.delete(); return false }
            if (writes.incrementAndGet() % 300 == 0) Thread { try { trim() } catch (e: Exception) { Faults.note(e) } }.start()
            return true
        } catch (e: IOException) { Faults.note(e); return false /* Speicher voll o. ä.: dann eben ohne Zwischenspeicher */ }
    }

    private fun request(url: String) = Request.Builder().url(url).header("User-Agent", userAgent).build()

    private fun bodyOf(r: Response): ByteArray? {
        if (r.code != 200) return null
        val ct = r.header("Content-Type") ?: ""
        if (!ct.startsWith("image/")) return null
        val body = r.body ?: return null
        if (body.contentLength() > MAX_TILE) return null
        val b = body.bytes()
        return if (b.isEmpty() || b.size > MAX_TILE) null else b
    }

    /** Wird auf einem Hintergrund-Thread der WebView aufgerufen. */
    fun load(req: WebResourceRequest): WebResourceResponse {
        val url = req.url.toString()
        // Gerade geladen oder noch unterwegs: darauf warten statt ein zweites Mal zu laden
        synchronized(jobs) { fresh[url]?.let { return ok(it) }; jobs[url] }?.done?.await(30, TimeUnit.SECONDS)
        synchronized(jobs) { fresh[url] }?.let { return ok(it) }
        val f = fileFor(url)
        val cached = if (f.exists()) read(f) else null
        if (cached != null) {
            val now = System.currentTimeMillis()
            if (now - f.lastModified() > TOUCH_MS) f.setLastModified(now) // zuletzt benutzt (fürs Aufräumen)
            if (now - cached.first > FRESH_MS) refreshLater(url, f)
            return ok(cached.second)
        }
        return try {
            client.newCall(request(url)).execute().use { r ->
                val b = bodyOf(r)
                if (b != null) { write(f, b); ok(b) }
                else WebResourceResponse("text/plain", "utf-8", if (r.code in 400..599) r.code else 502,
                    r.message.ifBlank { "Fehler" }, emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
        } catch (e: Exception) { if (e !is IOException) Faults.note(e)
            WebResourceResponse("text/plain", "utf-8", 504, "Offline", emptyMap(), ByteArrayInputStream(ByteArray(0)))
        }
    }

    /** Alte Kachel wurde schon gezeigt; neue Fassung im Hintergrund holen (je Kachel nur einmal gleichzeitig). */
    private fun refreshLater(url: String, f: File) {
        if (!refreshing.add(url)) return
        client.newCall(request(url)).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { refreshing.remove(url) }
            override fun onResponse(call: Call, response: Response) {
                try { response.use { r -> bodyOf(r)?.let { write(f, it) } } } catch (e: Exception) { if (e !is IOException) Faults.note(e); /* egal */ }
                finally { refreshing.remove(url) }
            }
        })
    }

    @Synchronized fun trim() {
        val files = dir.listFiles() ?: return
        var total = files.sumOf { it.length() }
        if (total <= MAX_BYTES) return
        // Zeiten vor dem Sortieren einmal lesen: Sie ändern sich, wenn dabei gerade eine Kachel gezeigt wird, und das Sortieren bräche ab
        for ((f, _) in files.map { it to it.lastModified() }.sortedBy { it.second }) {
            if (total <= TRIM_TO) break
            val len = f.length()
            if (f.delete()) total -= len
        }
    }

    fun sizeBytes(): Long = dir.listFiles()?.sumOf { it.length() } ?: 0L

    @Synchronized fun clear() { dir.listFiles()?.forEach { it.delete() } }
}
