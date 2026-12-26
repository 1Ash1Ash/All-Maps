package app.umsicht

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import okhttp3.OkHttpClient
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Rechnet für Assistenten-Apps, ohne dass die Karte offen ist: eine unsichtbare Seite (assist.html) mit derselben Suche und Routenplanung
 * wie in der App. Wird beim ersten Aufruf gestartet und nach zwei Minuten ohne Aufruf wieder beendet.
 */
@SuppressLint("StaticFieldLeak")   // hält nur den Kontext der App, keine Ansicht einer Aktivität
internal object AssistEngine {
    private const val IDLE_MS = 120_000L
    private val main = Handler(Looper.getMainLooper())
    private val waiting = ConcurrentHashMap<String, CompletableFuture<String>>()
    private val seq = AtomicInteger()
    // nur im Haupt-Thread
    private var web: WebView? = null
    private var relay: HttpRelay? = null
    private var ready = false
    private val todo = ArrayDeque<String>()
    private val idle = Runnable { if (waiting.isEmpty()) end() else later() }

    /** Werkzeug ausführen und auf die Antwort warten. Nie im Haupt-Thread aufrufen */
    fun run(ctx: Context, tool: String, args: String, env: String): String {
        val id = "e" + seq.incrementAndGet(); val f = CompletableFuture<String>(); waiting[id] = f
        val code = "window.__assistRun(${JSONObject.quote(id)},${JSONObject.quote(tool)},${JSONObject.quote(args)},${JSONObject.quote(env)})"
        main.post { try { if (web == null) start(ctx.applicationContext); if (ready) web?.evaluateJavascript(code, null) else todo.add(code); later() } catch (e: Exception) { Faults.note(e); f.complete("""{"ok":false,"message":"Die Ansicht von Android (WebView) startet nicht."}""") } }
        return try { f.get(60, TimeUnit.SECONDS) } catch (e: Exception) { Faults.note(e); """{"ok":false,"error":"timeout","message":"Zeitüberschreitung. Vielleicht ist das Netz zu langsam."}""" } finally { waiting.remove(id) }
    }

    private fun later() { main.removeCallbacks(idle); main.postDelayed(idle, IDLE_MS) }

    private fun end(message: String = "") {
        main.removeCallbacks(idle); ready = false; todo.clear(); relay?.cancelAll(); relay = null
        web?.destroy(); web = null
        if (message.isNotEmpty()) waiting.values.forEach { it.complete(JSONObject().put("ok", false).put("message", message).toString()) }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun start(app: Context) {
        val loader = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(app)).build()
        if (BuildConfig.EMULATOR) WebView.setWebContentsDebuggingEnabled(true)   // nur Prüf-Fassung für den Emulator
        val w = WebView(app); web = w; ready = false
        val r = HttpRelay(OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).followSslRedirects(false).build()) { code -> main.post { if (web === w) w.evaluateJavascript(code, null) } }
        relay = r
        with(w.settings) {
            javaScriptEnabled = true; domStorageEnabled = true   // liest die Einstellungen der App
            allowFileAccess = false; allowContentAccess = false; setSupportMultipleWindows(false); javaScriptCanOpenWindowsAutomatically = false
        }
        w.webViewClient = object : WebViewClient() {
            // Nur die eigenen Dateien; die Seite selbst kommt nie ins Netz, Abrufe laufen über HttpRelay
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse =
                loader.shouldInterceptRequest(request.url) ?: WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { if (web === view) { Faults.say("Absturz", "Seite für Assistenten-Apps (WebView) ${if (detail.didCrash()) "abgestürzt" else "von Android beendet"}"); end("All-Maps wurde unterbrochen. Bitte noch einmal versuchen.") }; return true }
        }
        w.addJavascriptInterface(Bridge(w, r), "UmsichtNative")
        w.loadUrl("https://appassets.androidplatform.net/assets/www/assist.html")
    }

    /** Das Wenige, was die unsichtbare Seite braucht */
    private class Bridge(private val w: WebView, private val relay: HttpRelay) {
        @JavascriptInterface
        fun http(id: String, method: String, url: String, body: String, headersJson: String, timeoutMs: Int) = relay.request(id, method, url, body, headersJson, timeoutMs)
        @JavascriptInterface
        fun httpCancel(id: String) = relay.cancel(id)
        @JavascriptInterface
        fun httpBody(id: String): String = relay.body(id)
        @JavascriptInterface
        fun assistReady() { main.post { if (web === w) { ready = true; while (todo.isNotEmpty()) w.evaluateJavascript(todo.removeFirst(), null) } } }
        @JavascriptInterface
        fun assistDone(id: String, json: String) { waiting[id]?.complete(json) }
    }
}
