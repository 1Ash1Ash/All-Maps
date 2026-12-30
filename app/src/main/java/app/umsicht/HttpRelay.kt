package app.umsicht

import okhttp3.Call
import okhttp3.Callback
import okhttp3.ConnectionPool
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONObject
import java.io.IOException
import java.io.InterruptedIOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

/**
 * Netzabrufe für die Web-Oberfläche (net.js): Anfrage starten, Antwort über window.__umsichtHttp melden. js führt Code in der Seite aus.
 * Wird von der Karte und von der unsichtbaren Seite für Assistenten-Apps benutzt.
 */
internal class HttpRelay(private val http: OkHttpClient, private val js: (String) -> Unit) {
    private val calls = ConcurrentHashMap<String, Call>()   // laufende Anfragen (zum Abbrechen)
    // Große Antworten, bis die Seite sie abholt (nicht abgeholte nach 2 min verwerfen)
    private val bodies = ConcurrentHashMap<String, Pair<Long, String>>()

    fun request(id: String, method: String, url: String, body: String, headersJson: String, timeoutMs: Int) {
        val m = method.uppercase()
        if (!url.startsWith("https://") || m !in setOf("GET", "POST")) {
            js("window.__umsichtHttp(${JSONObject.quote(id)}, 0, 'Nur HTTPS-GET/POST erlaubt')")
            return
        }
        try {
            val headers = JSONObject(headersJson.ifEmpty { "{}" })
            val fresh = headers.remove("_fresh") != null   // zweiter Versuch (net.js): neue Verbindung, nicht dieselbe tote Leitung
            val builder = Request.Builder().url(url).header("User-Agent", "All-Maps/1.73 (Android; private Nutzung)")
            headers.keys().forEach { k -> builder.header(k, headers.getString(k)) }
            if (m == "GET") builder.get()
            else {
                val type = (headers.optString("Content-Type").ifEmpty { "text/plain" }).toMediaTypeOrNull()
                builder.method(m, body.toRequestBody(type))
            }
            val client = http.newBuilder().callTimeout(timeoutMs.toLong().coerceIn(1000, 120_000), TimeUnit.MILLISECONDS)
                .apply { if (fresh) { http.connectionPool.evictAll(); connectionPool(ConnectionPool(0, 1, TimeUnit.SECONDS)) } }.build()
            val request = client.newCall(builder.build())
            calls[id] = request
            request.enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) {
                    calls.remove(id, call)
                    // Vielleicht ist die Leitung tot (Wechsel von WLAN zu Mobilfunk, Funkloch): offene Verbindungen verwerfen, sonst warten auch
                    // die nächsten Abrufe bei diesem Server bis zu einer Minute vergeblich auf sie
                    if (e is InterruptedIOException) http.connectionPool.evictAll()
                    js("window.__umsichtHttp(${JSONObject.quote(id)}, 0, ${JSONObject.quote(e.message ?: "Netzwerkfehler")})")
                }

                override fun onResponse(call: Call, response: Response) {
                    try {
                        response.use {
                            val text = readLimited(it)
                            if (text.length > 2048) {
                                // Große Antworten nicht als JavaScript-Text über den Haupt-Thread schicken (friert die
                                // Oberfläche ein): die Seite holt sie direkt mit httpBody(id) ab
                                park(id, text)
                                js("window.__umsichtHttp(${JSONObject.quote(id)}, ${it.code}, null)")
                            } else js("window.__umsichtHttp(${JSONObject.quote(id)}, ${it.code}, ${JSONObject.quote(text)})")
                        }
                    } catch (e: Exception) { if (e !is IOException) Faults.note(e)   // Netzfehler hält die Oberfläche je Dienst fest
                        js("window.__umsichtHttp(${JSONObject.quote(id)}, 0, ${JSONObject.quote(e.message ?: "Fehler beim Lesen")})")
                    } finally { calls.remove(id, call) }
                }
            })
        } catch (e: Exception) { if (e !is IOException) Faults.note(e)   // Netzfehler hält die Oberfläche je Dienst fest
            js("window.__umsichtHttp(${JSONObject.quote(id)}, 0, ${JSONObject.quote(e.message ?: "Fehler")})")
        }
    }

    fun cancel(id: String) { calls.remove(id)?.cancel() }
    fun cancelAll() { calls.values.forEach { it.cancel() }; calls.clear(); bodies.clear() }

    /** Abholen einer großen Antwort; jede nur einmal */
    fun body(id: String): String = bodies.remove(id)?.second ?: ""

    private fun park(id: String, text: String) {
        val now = System.currentTimeMillis()
        bodies.entries.removeIf { now - it.value.first > 120_000 }
        bodies[id] = now to text
    }

    /** Antwort lesen, höchstens MAX_BODY Bytes (schützt vor Speicherüberlauf). */
    private fun readLimited(r: Response): String {
        val body = r.body ?: return ""
        if (body.contentLength() > MAX_BODY) throw IOException("Antwort zu groß")
        val src = body.source()
        if (src.request(MAX_BODY + 1)) throw IOException("Antwort zu groß")
        return src.buffer.readString(body.contentType()?.charset(Charsets.UTF_8) ?: Charsets.UTF_8)
    }

    private companion object { const val MAX_BODY = 40L * 1024 * 1024 }
}
