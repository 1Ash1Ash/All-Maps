package app.umsicht

import android.Manifest
import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.view.Surface
import android.view.WindowManager
import android.content.ContentUris
import android.graphics.Bitmap
import android.os.Build
import android.provider.MediaStore
import android.util.Size
import android.webkit.ValueCallback
import androidx.exifinterface.media.ExifInterface
import org.json.JSONArray
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.Executors
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Bundle
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import okhttp3.OkHttpClient
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Die App besteht aus einer WebView mit der Kartenoberfläche (assets/www).
 * Alle Netzwerkzugriffe laufen über OkHttp direkt vom Gerät zu den
 * öffentlichen Datenquellen. Es gibt keinen eigenen Server.
 */
class MainActivity : ComponentActivity() {

    private lateinit var webView: WebView

    // Kompass für den Standort-Zeiger: nur aktiv, solange die Oberfläche ihn will und die App sichtbar ist
    private var compassWanted = false
    private var compassOn = false
    private var compassLow = false
    /** Abweichung des magnetischen vom geografischen Norden am letzten bekannten Standort (in Deutschland 3 bis 5 Grad) */
    private var declination = 0f
    private var compassAz = Float.NaN
    private var compassSentAz = Float.NaN
    private var compassSentAt = 0L
    private var grav: FloatArray? = null
    private var geo: FloatArray? = null
    private val rotM = FloatArray(9)
    private val remapM = FloatArray(9)
    private val orient = FloatArray(3)
    private val sensorMgr by lazy { getSystemService(SENSOR_SERVICE) as SensorManager }
    private val compassListener = object : SensorEventListener {
        override fun onSensorChanged(e: SensorEvent) {
            when (e.sensor.type) {
                Sensor.TYPE_ROTATION_VECTOR -> SensorManager.getRotationMatrixFromVector(rotM, e.values)
                Sensor.TYPE_ACCELEROMETER, Sensor.TYPE_MAGNETIC_FIELD -> {
                    if (e.sensor.type == Sensor.TYPE_ACCELEROMETER) grav = e.values.clone() else geo = e.values.clone()
                    val g = grav ?: return; val m = geo ?: return
                    if (e.sensor.type != Sensor.TYPE_MAGNETIC_FIELD || !SensorManager.getRotationMatrix(rotM, null, g, m)) return
                }
                else -> return
            }
            onRotation()
        }
        override fun onAccuracyChanged(s: Sensor, accuracy: Int) {
            if (s.type == Sensor.TYPE_ROTATION_VECTOR || s.type == Sensor.TYPE_MAGNETIC_FIELD)
                compassLow = accuracy <= SensorManager.SENSOR_STATUS_ACCURACY_LOW
        }
    }

    private fun onRotation() {
        @Suppress("DEPRECATION")
        val rot = if (Build.VERSION.SDK_INT >= 30) display?.rotation ?: Surface.ROTATION_0 else windowManager.defaultDisplay.rotation
        // Handy eher aufrecht gehalten: Blickrichtung der Rückseite statt der Oberkante (nur Hochformat)
        val upright = rot == Surface.ROTATION_0 && kotlin.math.abs(rotM[8]) < 0.5f
        val (ax, ay) = when {
            upright -> SensorManager.AXIS_X to SensorManager.AXIS_Z
            rot == Surface.ROTATION_90 -> SensorManager.AXIS_Y to SensorManager.AXIS_MINUS_X
            rot == Surface.ROTATION_180 -> SensorManager.AXIS_MINUS_X to SensorManager.AXIS_MINUS_Y
            rot == Surface.ROTATION_270 -> SensorManager.AXIS_MINUS_Y to SensorManager.AXIS_X
            else -> SensorManager.AXIS_X to SensorManager.AXIS_Y
        }
        if (!SensorManager.remapCoordinateSystem(rotM, ax, ay, remapM)) return
        SensorManager.getOrientation(remapM, orient)
        var az = Math.toDegrees(orient[0].toDouble()).toFloat()
        if (az.isNaN()) return
        az = (az + declination + 360f) % 360f
        // sanft glätten (auf dem Kreis)
        compassAz = if (compassAz.isNaN()) az else {
            val d = ((az - compassAz + 540f) % 360f) - 180f
            (compassAz + d * 0.25f + 360f) % 360f
        }
        val now = System.currentTimeMillis()
        val diff = if (compassSentAz.isNaN()) 999f else kotlin.math.abs(((compassAz - compassSentAz + 540f) % 360f) - 180f)
        if (diff < 2f || now - compassSentAt < 80) return
        compassSentAz = compassAz; compassSentAt = now
        js("window.__umsichtHeading && window.__umsichtHeading(${compassAz.toInt()}, ${compassLow})")
    }

    /** Zuletzt bekannte Standorte des Geräts, ohne GPS zu starten; leer ohne Berechtigung */
    @SuppressLint("MissingPermission")
    private fun lastKnown(): List<android.location.Location> {
        if (!CamWarnService.hasLocationPermission(this)) return emptyList()
        return runCatching {
            val lm = getSystemService(android.location.LocationManager::class.java)
            lm.getProviders(true).mapNotNull { runCatching { lm.getLastKnownLocation(it) }.getOrNull() }
        }.getOrDefault(emptyList())
    }

    private fun updateCompass() {
        val want = compassWanted && !isFinishing && !destroyed && lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)
        if (want) lastKnown().maxByOrNull { it.time }?.let {
            declination = GeomagneticField(it.latitude.toFloat(), it.longitude.toFloat(), it.altitude.toFloat(), System.currentTimeMillis()).declination
        }
        if (want == compassOn) return
        if (want) {
            val rv = sensorMgr.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
            compassOn = if (rv != null) sensorMgr.registerListener(compassListener, rv, SensorManager.SENSOR_DELAY_UI)
            else {
                val a = sensorMgr.getDefaultSensor(Sensor.TYPE_ACCELEROMETER); val m = sensorMgr.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD)
                a != null && m != null && sensorMgr.registerListener(compassListener, a, SensorManager.SENSOR_DELAY_UI) &&
                    sensorMgr.registerListener(compassListener, m, SensorManager.SENSOR_DELAY_UI)
            }
            if (!compassOn) sensorMgr.unregisterListener(compassListener)
        } else {
            sensorMgr.unregisterListener(compassListener)
            compassOn = false; compassAz = Float.NaN; compassSentAz = Float.NaN; grav = null; geo = null
        }
    }
    private lateinit var root: FrameLayout
    private val updater by lazy {
        Updater(this, http) { id, state, msg ->
            js("window.__umsichtUpdate && window.__umsichtUpdate(${JSONObject.quote(id)}, ${JSONObject.quote(state)}, ${JSONObject.quote(msg)})")
        }
    }
    private var safeTop = 0f
    private var safeBottom = 0f
    private var safeLeft = 0f
    private var safeRight = 0f

    /** Abstände der Systemleisten (in CSS-Pixeln) an die Oberfläche geben. */
    private fun applySafeArea() {
        if (!::webView.isInitialized) return
        // Vor dem Laden der Seite gibt es noch kein Dokument; onPageFinished ruft hier noch einmal an
        val v = listOf("top" to safeTop, "bottom" to safeBottom, "left" to safeLeft, "right" to safeRight).joinToString("") { (k, x) -> "e.style.setProperty('--safe-$k','${x}px');" }
        webView.evaluateJavascript("(function(e){if(e){$v}})(document.documentElement)", null)
    }
    private val http = OkHttpClient.Builder()
        // Mehr gleichzeitige Abrufe pro Server (Standard 5) – schnelle Handys warten nicht in einer Schlange
        .dispatcher(okhttp3.Dispatcher().apply { maxRequests = 64; maxRequestsPerHost = 12 })
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .pingInterval(30, TimeUnit.SECONDS)
        .followSslRedirects(false)   // keine Umleitung von HTTPS auf unverschlüsseltes HTTP
        .build()
    private val relay = HttpRelay(http) { js(it) }
    /** Anderes Netz (WLAN ↔ Mobilfunk): neue Abrufe nicht über Verbindungen des alten Netzes schicken */
    private val netWatch = object : ConnectivityManager.NetworkCallback() {
        private var last: Network? = null
        override fun onAvailable(network: Network) { if (last != null && last != network) http.connectionPool.evictAll(); last = network }
    }
    // Kartenkacheln auf dem Gerät (alte Fassung sofort zeigen, im Hintergrund erneuern)
    private val tileCache by lazy { TileCache(File(cacheDir, "tiles"), http, "All-Maps/1.72 (Android; private Nutzung)").also { it.tell = { s -> js("window.__umsichtTiles&&window.__umsichtTiles('$s')") } } }

    private val io = Executors.newFixedThreadPool(3)
    private var pendingPhotoCb: String? = null
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    @Volatile private var destroyed = false
    private val scanLock = Any()

    private val photoPermission = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        pendingPhotoCb?.let { cb -> js("window.__umsichtCb(${JSONObject.quote(cb)}, ${JSONObject.quote(photosPermissionState())})") }
        pendingPhotoCb = null
    }

    private var pendingNotifyCb: String? = null
    private val notifyPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        pendingNotifyCb?.let { cb -> js("window.__umsichtCb(${JSONObject.quote(cb)}, ${JSONObject.quote(if (ok) "granted" else "denied")})") }
        pendingNotifyCb = null
    }

    private var pendingBackupCb: String? = null
    private var pendingSaveContent: String? = null
    private val pickBackupFolder = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
        val cb = pendingBackupCb; pendingBackupCb = null
        if (uri != null) try { Backup.setFolder(this, uri) } catch (e: Exception) { Faults.note(e) }
        cb?.let { js("window.__umsichtCb(${JSONObject.quote(it)}, ${JSONObject.quote(Backup.folderName(this))})") }
    }
    private val saveBackupAs = registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        val cb = pendingBackupCb; val content = pendingSaveContent
        pendingBackupCb = null; pendingSaveContent = null
        var result = "abgebrochen"
        if (uri != null && content != null) result = try {
            contentResolver.openOutputStream(uri, "wt")?.use { it.write(content.toByteArray()) }; "ok"
        } catch (e: Exception) { Faults.note(e); "Fehler: ${e.message}" }
        cb?.let { js("window.__umsichtCb(${JSONObject.quote(it)}, ${JSONObject.quote(result)})") }
    }

    // Beliebige Exportdatei (CSV, GeoJSON …); Dateityp wird beim Aufruf übergeben: [mime, name]
    private val saveAnyFile = registerForActivityResult(object : androidx.activity.result.contract.ActivityResultContract<Array<String>, Uri?>() {
        override fun createIntent(context: android.content.Context, input: Array<String>): Intent =
            Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(input[0]).putExtra(Intent.EXTRA_TITLE, input[1])
        override fun parseResult(resultCode: Int, intent: Intent?): Uri? = if (resultCode == RESULT_OK) intent?.data else null
    }) { uri ->
        val cb = pendingBackupCb; val content = pendingSaveContent
        pendingBackupCb = null; pendingSaveContent = null
        var result = "abgebrochen"
        if (uri != null && content != null) result = try {
            contentResolver.openOutputStream(uri, "wt")?.use { it.write(content.toByteArray()) }; "ok"
        } catch (e: Exception) { Faults.note(e); "Fehler: ${e.message}" }
        cb?.let { js("window.__umsichtCb(${JSONObject.quote(it)}, ${JSONObject.quote(result)})") }
    }

    private var pendingVoice: Pair<String, Boolean>? = null
    private val pickVoice = registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        val (cb, more) = pendingVoice ?: return@registerForActivityResult; pendingVoice = null
        if (uris.isEmpty()) js("window.__umsichtCb(${JSONObject.quote(cb)}, '{}')")
        else Voices.import(this, uris, more) { res -> js("window.__umsichtCb(${JSONObject.quote(cb)}, ${JSONObject.quote(res)})") }
    }

    private val filePicker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res.resultCode, res.data))
        fileCallback = null
    }

    private var pendingGeoOrigin: String? = null
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null

    private val locationPermission = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { result ->
        val granted = result.values.any { it }
        pendingGeoCallback?.invoke(pendingGeoOrigin, granted, false)
        pendingGeoCallback = null
        pendingGeoOrigin = null
        locator.answered(granted)
    }
    // Eigener Verlauf (Track.kt): Berechtigung fürs Aufzeichnen und Fingerabdruck/Displaysperre vor dem Ansehen
    private var pendingTrack: String? = null
    private val trackPermission = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r ->
        val cb = pendingTrack; pendingTrack = null; val ok = r.values.any { it } && Track.start(applicationContext)
        cb?.let { answer(it, if (ok) "ok" else "denied") }
    }
    private var pendingUnlock: String? = null
    private val askCredential = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r -> unlocked(r.resultCode == RESULT_OK) }
    private var unlockStop: android.os.CancellationSignal? = null
    private fun unlocked(ok: Boolean, cb: String? = pendingUnlock) {
        if (ok) Track.unlock()
        if (cb == null || cb != pendingUnlock) return   // Antwort auf eine ältere, schon ersetzte Abfrage
        pendingUnlock = null; unlockStop = null; answer(cb, if (ok) "ok" else "no")
    }
    private fun answer(cb: String, v: String) = js("window.__umsichtCb(${JSONObject.quote(cb)}, ${JSONObject.quote(v)})")
    /** Fingerabdruck, Gesicht oder PIN abfragen, wie es das Handy anbietet */
    @Suppress("DEPRECATION")
    private fun confirmOwner(cb: String) {
        // Noch eine Abfrage offen, obwohl man wieder tippen konnte: Android zeigt sie nicht (mehr). Von vorn, sonst bliebe der Verlauf bis zum Neustart zu
        pendingUnlock?.let { old -> pendingUnlock = null; unlockStop?.cancel(); unlockStop = null; answer(old, "no") }
        val km = getSystemService(android.app.KeyguardManager::class.java)
        if (km?.isDeviceSecure != true) { Track.unlock(); answer(cb, "ok"); return }   // Displaysperre inzwischen entfernt: Es gibt nichts mehr abzufragen
        pendingUnlock = cb
        try {
            if (Build.VERSION.SDK_INT >= 30) android.hardware.biometrics.BiometricPrompt.Builder(this).setTitle("Eigener Verlauf").setSubtitle("Bestätige, dass du es bist")
                .setAllowedAuthenticators(android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_WEAK or android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL).build()
                .authenticate(android.os.CancellationSignal().also { unlockStop = it }, mainExecutor, object : android.hardware.biometrics.BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: android.hardware.biometrics.BiometricPrompt.AuthenticationResult?) = unlocked(true, cb)
                    override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) = unlocked(false, cb)
                })
            else askCredential.launch(km.createConfirmDeviceCredentialIntent("Eigener Verlauf", "Bestätige, dass du es bist"))
        } catch (e: Exception) { Faults.note(e); unlocked(false) }
    }
    private val locator by lazy { Locator(applicationContext) { js("window.__umsichtLoc && window.__umsichtLoc($it)") } }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) launched(intent)
        try { getSystemService(ConnectivityManager::class.java)?.registerDefaultNetworkCallback(netWatch) } catch (e: Exception) { Faults.note(e); /* dann ohne */ }
        Assist.screen = assistScreen
        current = java.lang.ref.WeakReference(this)
        NavVoiceService.lost = { lat, lon -> js("window.__navLost&&window.__navLost($lat,$lon)") }
        NavVoiceService.look = { lat, lon -> js("window.__navLook&&window.__navLook($lat,$lon)") }

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/photo/", WebViewAssetLoader.PathHandler { path -> photoResponse(path) })
            .build()

        // Fehlersuche per USB nur in Debug-Builds (und im Emulator-Bau)
        WebView.setWebContentsDebuggingEnabled(
            BuildConfig.EMULATOR || (applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0)
        webView = WebView(this)
        // Die Karte reicht bis unter Statusleiste, Kameraausschnitt und Navigationsleiste (durchsichtig).
        // Die Bedienelemente rücken per CSS-Variablen (--safe-top, --safe-bottom, --safe-left, --safe-right) aus diesen Bereichen heraus.
        // Auch im Querformat: Ohne diese Angabe bliebe neben der Kamera ein leerer Balken. Echten Innenabstand gibt es nur bei offener Tastatur.
        if (Build.VERSION.SDK_INT >= 28) window.attributes = window.attributes.apply {
            layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= 30) WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS else WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        // Gleich in der Farbe des zuletzt benutzten Designs, sonst blitzt es beim Start weiß auf
        root = FrameLayout(this).apply {
            addView(webView, FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        }
        setContentView(root)
        volumeControlStream = android.media.AudioManager.STREAM_MUSIC   // Lautstärketasten regeln die Ansagen, auch wenn gerade nichts läuft
        applyColors(getSharedPreferences(UI_PREFS, MODE_PRIVATE).getBoolean("dark", true))

        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val imeOpen = ime.bottom > bars.bottom
            v.setPadding(0, 0, 0, if (imeOpen) ime.bottom else 0)
            val d = resources.displayMetrics.density
            safeTop = bars.top / d
            safeLeft = bars.left / d
            safeRight = bars.right / d
            safeBottom = if (imeOpen) 0f else bars.bottom / d
            applySafeArea()
            WindowInsetsCompat.CONSUMED // die WebView selbst bekommt keine Insets (kein doppelter Abstand)
        }

        with(webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            setGeolocationEnabled(true)
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            safeBrowsingEnabled = true
            // Gerätemodell und genaue Android-Version aus der Kennung entfernen (weniger Fingerabdruck)
            userAgentString = userAgentString.replace(Regex("\\(Linux; Android [^)]*\\)"), "(Linux; Android 10; K)") + " All-Maps/1.72"
        }

        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String) = applySafeArea()

            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                // Neu geladen (Zurücksetzen, Sicherung): Ortung der alten Seite beenden. Hier und nicht in onPageStarted: Das kommt
                // manchmal erst, wenn die neue Seite die Ortung schon eingeschaltet hat, und schaltet sie dann wieder aus
                if (request.isForMainFrame) locator.want(false)
                return if (tileCache.handles(request)) tileCache.load(request) else assetLoader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                // Nur die eigene Oberfläche darf in der WebView laden; alles andere geht an externe Apps
                if (request.url.scheme == "https" && request.url.host == APP_HOST) return false
                if (request.isForMainFrame && request.hasGesture()) openExternal(request.url.toString())
                return true
            }

            // Absturz des WebView-Prozesses darf nicht die ganze App beenden
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                if (destroyed) return true
                destroyed = true   // toter WebView: keine weiteren Aufrufe bis zum Neuaufbau
                Faults.say("Absturz", if (detail.didCrash()) "Kartenansicht (WebView) abgestürzt" else "Kartenansicht (WebView) von Android beendet, meist wegen Speichermangel")
                // Zwei Abstürze kurz hintereinander: nicht endlos neu starten
                val now = android.os.SystemClock.elapsedRealtime()
                if (now - lastRendererCrash < 15_000) {
                    Toast.makeText(this@MainActivity, "Die Kartenansicht ist wiederholt abgestürzt", Toast.LENGTH_LONG).show()
                    finish()
                } else {
                    lastRendererCrash = now
                    recreate()
                }
                return true
            }
        }

        // Sicherheitsnetz gegen dauerhaftes Einfrieren: reagiert die Oberfläche > 10 s nicht auf Eingaben,
        // wird ihr Prozess beendet und die Ansicht neu aufgebaut (Einstellungen und Ausschnitt bleiben erhalten)
        if (Build.VERSION.SDK_INT >= 29) {
            webView.setWebViewRenderProcessClient(mainExecutor, object : android.webkit.WebViewRenderProcessClient() {
                private var hungSince = 0L
                override fun onRenderProcessUnresponsive(view: WebView, renderer: android.webkit.WebViewRenderProcess?) {
                    val now = android.os.SystemClock.elapsedRealtime()
                    if (hungSince == 0L) { hungSince = now; return }
                    if (now - hungSince >= 10_000 && !destroyed) {
                        hungSince = 0L
                        Faults.say("Absturz", "Kartenansicht reagierte über 10 Sekunden nicht")
                        Toast.makeText(this@MainActivity, "Ansicht hing – wird neu geladen", Toast.LENGTH_SHORT).show()
                        renderer?.terminate()   // führt zu onRenderProcessGone → Neuaufbau
                    }
                }
                override fun onRenderProcessResponsive(view: WebView, renderer: android.webkit.WebViewRenderProcess?) { hungSince = 0L }
            })
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                val intent = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                return try { filePicker.launch(Intent.createChooser(intent, "Datei wählen")); true }
                catch (e: Exception) { Faults.note(e); fileCallback = null; false }
            }

            override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
                // Standort nur für die eigene Oberfläche
                if (Uri.parse(origin).host != APP_HOST) { callback.invoke(origin, false, false); return }
                val fine = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_FINE_LOCATION)
                val coarse = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_COARSE_LOCATION)
                if (fine == PackageManager.PERMISSION_GRANTED || coarse == PackageManager.PERMISSION_GRANTED) {
                    callback.invoke(origin, true, false)
                } else {
                    pendingGeoOrigin = origin
                    pendingGeoCallback = callback
                    locationPermission.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
                }
            }
        }

        webView.addJavascriptInterface(Bridge(), "UmsichtNative")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript("(window.umsichtBack && window.umsichtBack()) ? 'yes' : 'no'") { r ->
                    if (r?.contains("yes") != true) finish()
                }
            }
        })

        webView.loadUrl("https://$APP_HOST/assets/www/index.html")
    }

    // WebView anhalten, solange die App nicht sichtbar ist (kein Standort/keine Abrufe im Hintergrund)
    override fun onStart() { super.onStart(); shown = true; locator.visible(true); Track.back(); io.execute { Track.resume(applicationContext) } }
    override fun onStop() { shown = false; locator.visible(false); Track.left(); super.onStop() }

    // Aufträge von Assistenten-Apps (Assist.kt): Die Oberfläche holt sie sich mit assistTask() ab, sobald sie bereit ist
    @Volatile private var shown = false
    private val assistScreen = object : Assist.Screen {
        override val shown get() = this@MainActivity.shown
        override fun poke() = js("window.__umsichtAssist && window.__umsichtAssist()")
    }

    override fun onPause() {
        super.onPause()
        CamWarnService.appVisible = false
        webView.onPause()
        updateCompass()
    }

    /** Über eine Benachrichtigung geöffnet („park“ = zum geparkten Auto); die Oberfläche holt es sich ab */
    @Volatile private var launchFor = ""
    /** Ort aus einer anderen App (OpenActivity) als JSON {text, name}, einmalig */
    @Volatile private var placeFor = ""
    private fun launched(i: Intent?) {
        if (i == null || i.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return   // aus der App-Übersicht: der alte Auftrag ist erledigt
        i.getStringExtra("open")?.let { launchFor = it }
        i.getStringExtra("assist")?.let { Assist.redeem(it) }
        i.getStringExtra("place")?.let { placeFor = JSONObject().put("text", it.take(4000)).put("name", i.getStringExtra("name").orEmpty().take(200)).toString() }
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent); launched(intent)
        if (placeFor.isNotEmpty()) js("window.__umsichtPlace&&window.__umsichtPlace()")   // im geteilten Bildschirm war die Karte die ganze Zeit sichtbar
    }

    /** Jede Berührung bestätigt den Ausstiegs-Wecker */
    override fun onUserInteraction() { super.onUserInteraction(); ExitAlarmService.seen() }

    override fun onResume() {
        super.onResume()
        CamWarnService.appVisible = true
        ExitAlarmService.seen()
        webView.onResume()
        updateCompass()
        webView.removeCallbacks(renewServices); webView.postDelayed(renewServices, 1500)
    }
    /**
     * Laufende Standort-Dienste neu anmelden, sobald die App wirklich zu sehen ist. Ging beim Einschalten gerade der Bildschirm aus, lehnt Android den Start ab
     * oder lässt den Dienst ohne Standort laufen, und zwar so lange, bis ihn die sichtbare App noch einmal startet. Laufen sie schon richtig, ändert das nichts.
     */
    private val renewServices = Runnable {
        if (!shown || destroyed) return@Runnable
        for (again in listOf<(android.content.Context) -> Unit>(Track::again, CamWarnService::again, NavVoiceService::again, ExitAlarmService::again))
            try { again(applicationContext) } catch (e: Exception) { Faults.note(e) }
    }

    override fun onDestroy() {
        destroyed = true
        if (Assist.screen === assistScreen) Assist.screen = null   // nach einem Neuaufbau gehört die Karte schon der neuen Ansicht
        locator.want(false)
        sensorMgr.unregisterListener(compassListener)
        // Nach „Zurück“ und sofortigem Wiederöffnen räumt Android die alte Ansicht erst auf, wenn die neue schon läuft: Der gehört das alles dann
        if (current?.get() === this) {
            current = null; NavVoiceService.lost = null; NavVoiceService.look = null; Music.watch(this, null); Song.watch(this, null)
            WatchService.stop(this) // ohne Oberfläche keine Prüfung
        }
        http.dispatcher.cancelAll()   // laufende Abrufe abbrechen
        try { getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(netWatch) } catch (e: Exception) { Faults.note(e); /* war nicht angemeldet */ }
        io.shutdownNow()
        webView.destroy()
        super.onDestroy()
    }

    /** Farbe hinter der Karte und Symbole der Systemleisten passend zum Design */
    private fun applyColors(dark: Boolean) {
        val bars = WindowCompat.getInsetsController(window, webView)
        bars.isAppearanceLightStatusBars = !dark
        bars.isAppearanceLightNavigationBars = !dark
        val color = if (dark) 0xFF151A21.toInt() else 0xFFFFFFFF.toInt()
        webView.setBackgroundColor(color)
        root.setBackgroundColor(color)
    }

    private fun js(code: String) {
        if (destroyed) return
        webView.post { if (!destroyed) webView.evaluateJavascript(code, null) }
    }

    /** Öffnet Links in anderen Apps. Nur harmlose Schemata, keine intent:, content:, file: usw. */
    private fun openExternal(url: String) {
        val uri = try { Uri.parse(url.trim()) } catch (e: Exception) { Faults.note(e); return }
        if (uri.scheme?.lowercase() !in EXTERNAL_SCHEMES) return
        // E-Mail: nur eine Adresse, keine Parameter (?attach=, ?body= …)
        if (uri.scheme?.lowercase() == "mailto" && (url.contains('?') || url.contains('&') || url.contains(','))) return
        // Telefon: nur Ziffern und übliche Zeichen, keine Steuercodes (* #)
        if (uri.scheme?.lowercase() == "tel" && !Regex("^\\+?[0-9()\\-]{3,24}$").matches(uri.schemeSpecificPart ?: "")) return
        try {
            val intent = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            // Web-Links nur an Apps, die sich als Browser-tauglich erklären; geo:/tel:/mailto: an Karten-/Telefon-/Mail-Apps
            if (uri.scheme?.lowercase()?.startsWith("http") == true) intent.addCategory(Intent.CATEGORY_BROWSABLE)
            startActivity(OpenActivity.outside(this, intent) ?: throw ActivityNotFoundException())
        } catch (e: ActivityNotFoundException) { Faults.note(e)
            runOnUiThread { Toast.makeText(this, if (uri.scheme?.lowercase() == "geo") "Keine andere Karten-App gefunden" else "Keine App zum Öffnen gefunden", Toast.LENGTH_SHORT).show() }
        } catch (e: Exception) { Faults.note(e); /* ungültiger Link */ }
    }

    // --- Fotos ------------------------------------------------------------------

    private fun granted(p: String) = ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED

    private fun photosPermissionState(): String = when {
        Build.VERSION.SDK_INT >= 33 && granted(Manifest.permission.READ_MEDIA_IMAGES) -> "granted"
        Build.VERSION.SDK_INT >= 34 && granted(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) -> "partial"
        Build.VERSION.SDK_INT < 33 && granted(Manifest.permission.READ_EXTERNAL_STORAGE) -> "granted"
        else -> "denied"
    }

    private fun photoPermissionsToAsk(): Array<String> {
        val list = mutableListOf<String>()
        when {
            Build.VERSION.SDK_INT >= 34 -> { list += Manifest.permission.READ_MEDIA_IMAGES; list += Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED }
            Build.VERSION.SDK_INT >= 33 -> list += Manifest.permission.READ_MEDIA_IMAGES
            else -> list += Manifest.permission.READ_EXTERNAL_STORAGE
        }
        // Ohne diese Berechtigung liefert Android die GPS-Daten der Fotos geschwärzt
        if (Build.VERSION.SDK_INT >= 29) list += Manifest.permission.ACCESS_MEDIA_LOCATION
        return list.toTypedArray()
    }

    private fun imageUri(id: Long): Uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)

    /** GPS-Position aus den EXIF-Daten eines Fotos, oder null. */
    private fun readLatLon(id: Long): DoubleArray? {
        var uri = imageUri(id)
        if (Build.VERSION.SDK_INT >= 29 && granted(Manifest.permission.ACCESS_MEDIA_LOCATION)) {
            uri = MediaStore.setRequireOriginal(uri)
        }
        return try {
            contentResolver.openInputStream(uri)?.use { s ->
                val ll = ExifInterface(s).latLong
                if (ll != null && ll[0].isFinite() && ll[1].isFinite() && !(ll[0] == 0.0 && ll[1] == 0.0)
                    && kotlin.math.abs(ll[0]) <= 90 && kotlin.math.abs(ll[1]) <= 180) ll else null
            }
        } catch (e: Exception) { Faults.note(e); null }
        catch (e: OutOfMemoryError) { Faults.note(e); null } // defekte/präparierte Bilddatei überspringen
    }

    /** Liest alle Fotos mit GPS. Ergebnisse werden zwischengespeichert (nur auf dem Gerät). */
    private fun scanPhotos(cb: String) {
        io.execute { synchronized(scanLock) { scanPhotosLocked(cb) } }
    }

    private fun scanPhotosLocked(cb: String) {
        run {
            val cacheFile = File(filesDir, "photo-gps-cache.json")
            val cache = try { if (cacheFile.exists()) JSONObject(cacheFile.readText()) else JSONObject() } catch (e: Exception) { Faults.note(e); JSONObject() }
            val newCache = JSONObject()
            val out = JSONArray()
            val proj = arrayOf(
                MediaStore.Images.Media._ID, MediaStore.Images.Media.DISPLAY_NAME,
                MediaStore.Images.Media.DATE_TAKEN, MediaStore.Images.Media.DATE_ADDED, MediaStore.Images.Media.DATE_MODIFIED
            )
            try {
                contentResolver.query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, proj, null, null,
                    "${MediaStore.Images.Media.DATE_ADDED} DESC")?.use { c ->
                    val total = c.count
                    var done = 0
                    var aborted = false
                    val iId = c.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
                    val iName = c.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
                    val iTaken = c.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_TAKEN)
                    val iAdded = c.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED)
                    val iMod = c.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_MODIFIED)
                    while (c.moveToNext()) {
                        if (destroyed || Thread.currentThread().isInterrupted) { aborted = true; break }
                        val id = c.getLong(iId)
                        val mod = c.getLong(iMod)
                        val key = id.toString()
                        val cached = cache.optJSONObject(key)
                        val ll: DoubleArray? = if (cached != null && cached.optLong("m") == mod) {
                            if (cached.has("a")) doubleArrayOf(cached.getDouble("a"), cached.getDouble("o")) else null
                        } else readLatLon(id)
                        newCache.put(key, JSONObject().put("m", mod).apply { if (ll != null) { put("a", ll[0]); put("o", ll[1]) } })
                        if (ll != null) {
                            val taken = c.getLong(iTaken).takeIf { it > 0 } ?: (c.getLong(iAdded) * 1000)
                            out.put(JSONObject().put("id", key).put("lat", ll[0]).put("lon", ll[1]).put("t", taken)
                                .put("name", c.getString(iName) ?: ""))
                        }
                        done++
                        if (done % 50 == 0) js("window.__umsichtPhotosProgress && window.__umsichtPhotosProgress($done, $total)")
                    }
                    // Zwischenspeicher nur nach vollständigem Durchlauf ersetzen, atomar (erst Temp-Datei, dann umbenennen)
                    if (!aborted) try {
                        val tmp = File(filesDir, "photo-gps-cache.json.tmp")
                        tmp.writeText(newCache.toString())
                        if (!tmp.renameTo(cacheFile)) tmp.delete()
                    } catch (e: Exception) { Faults.note(e) }
                }
            } catch (e: Exception) { Faults.note(e); /* keine Berechtigung o. Ä. → leere Liste */ }
            js("window.__umsichtCb(${JSONObject.quote(cb)}, ${JSONObject.quote(out.toString())})")
        }
    }

    /** Liefert Vorschaubilder für die Karte: /photo/thumb/<id> oder /photo/full/<id> */
    private fun photoResponse(path: String): WebResourceResponse? {
        if (photosPermissionState() == "denied") return null
        val parts = path.split('/')
        if (parts.size != 2) return null
        val id = parts[1].toLongOrNull() ?: return null
        val px = when (parts[0]) { "full" -> 1280; "thumb" -> 320; else -> return null }
        return try {
            val bmp: Bitmap = if (Build.VERSION.SDK_INT >= 29) {
                contentResolver.loadThumbnail(imageUri(id), Size(px, px), null)
            } else {
                @Suppress("DEPRECATION")
                MediaStore.Images.Thumbnails.getThumbnail(contentResolver, id, MediaStore.Images.Thumbnails.MINI_KIND, null) ?: return null
            }
            val bos = ByteArrayOutputStream()
            bmp.compress(Bitmap.CompressFormat.JPEG, 82, bos)
            bmp.recycle()
            WebResourceResponse("image/jpeg", null, ByteArrayInputStream(bos.toByteArray())).apply {
                responseHeaders = mapOf("Cache-Control" to "max-age=86400")
            }
        } catch (e: Exception) { Faults.note(e); null }
        catch (e: OutOfMemoryError) { Faults.note(e); null }
    }

    /** Schnittstelle für die Oberfläche (JavaScript → Android). */
    inner class Bridge {

        @JavascriptInterface
        fun http(id: String, method: String, url: String, body: String, headersJson: String, timeoutMs: Int) = relay.request(id, method, url, body, headersJson, timeoutMs)

        /** Anfrage abbrechen, deren Antwort nicht mehr gebraucht wird */
        @JavascriptInterface
        fun httpCancel(id: String) = relay.cancel(id)

        /** Abholen einer großen Antwort (siehe http); jede nur einmal */
        @JavascriptInterface
        fun httpBody(id: String): String = relay.body(id)

        /** Fehler der Android-Seite für das Protokoll (errlog.js); nach dem Übernehmen faultsDone(). */
        @JavascriptInterface
        fun faults(): String = try { Faults.take() } catch (e: Exception) { Faults.note(e); "[]" }
        @JavascriptInterface
        fun faultsDone() = Faults.done()

        @JavascriptInterface
        fun openExternal(url: String) = this@MainActivity.openExternal(url)

        /** App eines Leih-Anbieters öffnen (url = Link zum Fahrzeug); nicht installiert: Play Store. */
        @JavascriptInterface
        fun openRental(app: String, url: String) = runOnUiThread { RentApps.open(this@MainActivity, app, url) }

        /** Update-Kanal: Beta-Versionen im Hintergrund mit melden (true) oder nur normale Releases. */
        @JavascriptInterface
        fun updateBeta(on: Boolean) {
            getSharedPreferences("update", MODE_PRIVATE).edit().putBoolean("beta", on).apply()
        }

        /** Zielführung läuft (true) oder ist zu Ende: solange keine Benachrichtigung über Updates. */
        @JavascriptInterface
        fun updateQuiet(on: Boolean) = UpdateWorker.quiet(applicationContext, on)

        /** Automatische Update-Suche im Hintergrund festlegen (Stunden, 0 = aus). */
        @JavascriptInterface
        fun updateSchedule(hours: Int, token: String) {
            val h = if (hours in 0..168) hours else 6
            io.execute { try { UpdateWorker.schedule(applicationContext, h, token) } catch (e: Exception) { Faults.note(e); /* WorkManager nicht verfügbar */ } }
        }

        @JavascriptInterface
        fun openViewer(url: String, title: String) {
            if (!ViewerActivity.isAllowed(url)) return
            runOnUiThread {
                try {
                    startActivity(Intent(this@MainActivity, ViewerActivity::class.java)
                        .putExtra(ViewerActivity.EXTRA_URL, url.trim())
                        .putExtra(ViewerActivity.EXTRA_TITLE, title.take(80)))
                } catch (e: Exception) { Faults.note(e); openExternal(url) }
            }
        }

        /** Standort ein- und ausschalten (Locator.kt); Meldungen kommen über __umsichtLoc. Ergebnis: "ok" | "off" (am Handy ausgeschaltet) | "ask" (Android fragt gerade) | "" */
        @JavascriptInterface
        fun locate(on: Boolean): String {
            locator.want(on); if (!on) return ""
            val st = locator.state()
            if (st == "ask") runOnUiThread { if (!destroyed) locationPermission.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) }
            return st
        }

        /** Wie locate(true), aber ohne etwas einzuschalten oder zu fragen: "ok" | "off" | "ask" */
        @JavascriptInterface
        fun locateState(): String = locator.state()

        /** Android-Seite öffnen: Standort des Handys (app = false) oder Berechtigungen dieser App */
        @JavascriptInterface
        fun locateSetup(app: Boolean) = runOnUiThread {
            val i = if (app) Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")) else Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS)
            try { startActivity(i) } catch (e: Exception) { Faults.note(e); /* Seite gibt es auf diesem Handy nicht */ }
        }

        /** Kompass für den Standort-Zeiger an/aus. Gibt false zurück, wenn das Gerät keinen Kompass hat. */
        @JavascriptInterface
        fun compass(on: Boolean): Boolean {
            val has = sensorMgr.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) != null || sensorMgr.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD) != null
            runOnUiThread { compassWanted = on && has; updateCompass() }
            return has
        }

        /** Bildschirm anlassen (Einstellung „Display bleibt an“: beim Navi oder solange die App offen ist). */
        @JavascriptInterface
        fun keepScreenOn(on: Boolean) {
            runOnUiThread {
                if (destroyed) return@runOnUiThread
                if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }

        /** Zielführung im Querformat: Status- und Navigationsleiste ausblenden (Wischen vom Rand zeigt sie kurz). */
        @JavascriptInterface
        fun immersive(on: Boolean) = runOnUiThread {
            if (destroyed) return@runOnUiThread
            val c = androidx.core.view.WindowCompat.getInsetsController(window, window.decorView)
            c.systemBarsBehavior = androidx.core.view.WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            if (on) c.hide(WindowInsetsCompat.Type.systemBars()) else c.show(WindowInsetsCompat.Type.systemBars())
        }

        @JavascriptInterface
        fun setDarkBars(dark: Boolean) {
            getSharedPreferences(UI_PREFS, MODE_PRIVATE).edit().putBoolean("dark", dark).apply()   // für den nächsten Start
            runOnUiThread { if (!destroyed) applyColors(dark) }
        }

        @JavascriptInterface
        fun photosPermission(): String = photosPermissionState()

        /** Darf die App die GPS-Daten in Fotos lesen? (ohne diese Berechtigung schwärzt Android sie) */
        @JavascriptInterface
        fun photosLocation(): Boolean = Build.VERSION.SDK_INT < 29 || granted(Manifest.permission.ACCESS_MEDIA_LOCATION)

        @JavascriptInterface
        fun photosRequest(cb: String) {
            runOnUiThread {
                // Eine schon offene Anfrage zuerst beantworten, damit kein Aufruf hängen bleibt
                pendingPhotoCb?.let { old -> js("window.__umsichtCb(${JSONObject.quote(old)}, ${JSONObject.quote(photosPermissionState())})") }
                pendingPhotoCb = cb
                try { photoPermission.launch(photoPermissionsToAsk()) }
                catch (e: Exception) { Faults.note(e); pendingPhotoCb = null; js("window.__umsichtCb(${JSONObject.quote(cb)}, ${JSONObject.quote(photosPermissionState())})") }
            }
        }

        @JavascriptInterface
        fun photosScan(cb: String) {
            if (photosPermissionState() == "denied") {
                js("window.__umsichtCb(${JSONObject.quote(cb)}, '[]')")
                return
            }
            scanPhotos(cb)
        }

        @JavascriptInterface
        fun photosOpen(id: String) {
            val n = id.toLongOrNull() ?: return
            try {
                startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(imageUri(n), "image/*")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (e: Exception) { Faults.note(e)
                runOnUiThread { Toast.makeText(this@MainActivity, "Keine Galerie-App gefunden", Toast.LENGTH_SHORT).show() }
            }
        }

        /** Löscht alle App-Daten (Speicher der Oberfläche, Caches, Foto-Zwischenspeicher) und lädt neu. */
        @JavascriptInterface
        fun clearData() {
            io.execute {
                synchronized(scanLock) {
                    File(filesDir, "photo-gps-cache.json").delete()
                    File(filesDir, "photo-gps-cache.json.tmp").delete()
                }
                Faults.clear(); tileCache.clear(); Voices.forget(applicationContext)
                ParkAlarm.clear(applicationContext); Assist.clear(applicationContext); Track.stop(applicationContext); Thread.sleep(400); Track.wipe(applicationContext); Track.prefs(applicationContext).edit().clear().commit(); NavVoiceService.stop(this@MainActivity)
                runOnUiThread {
                    if (destroyed) return@runOnUiThread
                    android.webkit.WebStorage.getInstance().deleteAllData()
                    android.webkit.CookieManager.getInstance().removeAllCookies(null)
                    android.webkit.GeolocationPermissions.getInstance().clearAll()
                    webView.clearCache(true)
                    webView.clearHistory()
                    webView.reload()
                }
            }
        }

        /** Oberfläche steht. Kachelspeicher erst nach einer Weile aufräumen: Beim Start gehört der Gerätespeicher der Karte. */
        @JavascriptInterface
        fun ready() {
            keepScreenOn(false)   // nach einem Neuladen der Oberfläche läuft keine Zielführung mehr
            webView.postDelayed({ if (!destroyed) io.execute { try { tileCache.trim() } catch (e: Exception) { Faults.note(e) } } }, 30_000)
        }

        /** Kartenkacheln vorab bestellen und abbestellen, siehe TileCache.ask und drop */
        @JavascriptInterface
        fun tiles(list: String): String = tileCache.ask(list)
        @JavascriptInterface
        fun tilesDrop(ids: String) = tileCache.drop(ids)

        /** Größe des Kachel-Zwischenspeichers in Byte (Rückgabe per Callback, Ermittlung im Hintergrund). */
        @JavascriptInterface
        fun tileCacheSize(cb: String) {
            io.execute {
                val n = try { tileCache.sizeBytes() } catch (e: Exception) { Faults.note(e); 0L }
                js("window.__umsichtCb(${JSONObject.quote(cb)}, ${JSONObject.quote(n.toString())})")
            }
        }

        @JavascriptInterface
        fun tileCacheClear(cb: String) {
            io.execute {
                try { tileCache.clear() } catch (e: Exception) { Faults.note(e) }
                js("window.__umsichtCb(${JSONObject.quote(cb)}, \"ok\")")
            }
        }

        /** Benachrichtigungen erlauben (Android 13+ fragt nach). Ergebnis: granted | denied */
        @JavascriptInterface
        fun notifyPermission(cb: String) {
            runOnUiThread {
                if (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
                    js("window.__umsichtCb(${JSONObject.quote(cb)}, 'granted')")
                else { pendingNotifyCb = cb; notifyPermission.launch(Manifest.permission.POST_NOTIFICATIONS) }
            }
        }

        /** Ereignis aus einem Beobachtungskreis melden. */
        @JavascriptInterface
        fun notify(title: String, text: String) = WatchService.notify(this@MainActivity, title, text)

        /** Hintergrund-Beobachtung an/aus (dauerhafte Benachrichtigung hält die App wach). */
        @JavascriptInterface
        fun watchService(on: Boolean, text: String) {
            runOnUiThread {
                try {
                    if (on) WatchService.start(this@MainActivity, text) else WatchService.stop(this@MainActivity)
                } catch (e: Exception) { Faults.note(e); /* z. B. Start aus dem Hintergrund nicht erlaubt */ }
            }
        }

        /** App-Symbol im Startbildschirm: Neon Style an/aus (schaltet zwischen zwei Einträgen um). */
        @JavascriptInterface
        fun appIcon(neon: Boolean): Boolean {
            return try {
                val pm = packageManager
                val on = android.content.ComponentName(this@MainActivity, "app.umsicht.LauncherNeon")
                val off = android.content.ComponentName(this@MainActivity, "app.umsicht.LauncherDefault")
                // zuerst das neue einschalten, dann das alte aus – so gibt es nie keinen Eintrag
                pm.setComponentEnabledSetting(if (neon) on else off, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
                pm.setComponentEnabledSetting(if (neon) off else on, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP)
                true
            } catch (e: Exception) { Faults.note(e); false }
        }

        @JavascriptInterface
        fun appIconIsNeon(): Boolean = try {
            packageManager.getComponentEnabledSetting(android.content.ComponentName(this@MainActivity, "app.umsicht.LauncherNeon")) ==
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED
        } catch (e: Exception) { Faults.note(e); false }

        /** Letzter bekannter Standort des Geräts (sofort, ohne auf GPS zu warten): JSON oder "" (höchstens 15 min alt). */
        @JavascriptInterface
        fun lastLocation(): String {
            return try {
                val best = lastKnown()
                    .filter { System.currentTimeMillis() - it.time < 15 * 60_000 }
                    .maxByOrNull { it.time - (it.accuracy * 1000).toLong() } ?: return ""
                JSONObject().put("lat", best.latitude).put("lon", best.longitude).put("acc", best.accuracy.toDouble())
                    .put("t", best.time).toString()
            } catch (e: Exception) { Faults.note(e); "" }
        }

        /** Blitzerwarner im Hintergrund (Standort-Dienst) an/aus, sec = Vorwarnzeit, voice = auch ansagen; Start nur aus der sichtbaren App möglich. */
        @JavascriptInterface
        fun camWarnService(on: Boolean, sec: Int, server: String, angle: Int, voice: Boolean) {
            runOnUiThread {
                val i = Intent(this@MainActivity, CamWarnService::class.java).putExtra("sec", sec).putExtra("server", server.take(200)).putExtra("angle", angle).putExtra("voice", voice)
                try {
                    if (on && CamWarnService.hasLocationPermission(this@MainActivity)) CamWarnService.start(this@MainActivity, i)
                    else CamWarnService.stop(this@MainActivity)
                } catch (e: Exception) { Faults.note(e); /* z. B. Start aus dem Hintergrund nicht erlaubt */ }
            }
        }

        /** Sprachansage; now = laufende Ansage abbrechen, kind = Ton gleicher Wichtigkeit (Tones.kt), falls nicht gesprochen wird. Leerer Text bereitet nur vor. */
        @JavascriptInterface
        fun speak(text: String, now: Boolean, kind: String) { if (text.isBlank()) Voice.prepare(this@MainActivity) else Voice.say(this@MainActivity, text, now, kind) }

        /** Signalton: info | turn | now | warn | exit | end | cam | camNow */
        @JavascriptInterface
        fun speakTone(kind: String) = Voice.tone(this@MainActivity, kind)

        /** Ton unterwegs: voice (Ansagen) | tone (nur Signaltöne) | off (stumm); gilt auch für die Hintergrund-Dienste */
        @JavascriptInterface
        fun speakMode(mode: String) = Voice.setMode(this@MainActivity, mode)

        @JavascriptInterface
        fun speakCheeky(on: Boolean) = Voice.cheeky(this@MainActivity, on)

        /** Sprache der Ansagen: de | en */
        @JavascriptInterface
        fun speakLang(lang: String) = Voice.setLang(this@MainActivity, lang)

        @JavascriptInterface
        fun speakStop() = Voice.stop(this@MainActivity)

        /** Wohin mit den Ansagen: auto | bt | phone; car = gerade im Auto unterwegs */
        @JavascriptInterface
        fun speakOut(out: String, car: Boolean) = Voice.output(this@MainActivity, out, car)

        /** { state, vol, out } für Hinweise in der Oberfläche */
        @JavascriptInterface
        fun speakInfo(): String = Voice.info(this@MainActivity)

        @JavascriptInterface
        fun speakLouder() = runOnUiThread { if (!destroyed) Voice.louder(this@MainActivity) }

        @JavascriptInterface
        fun speakInstall() = runOnUiThread { if (!destroyed) Voice.install(this@MainActivity) }

        /** "" | "wait" | "ok" | "none" (keine deutsche Sprachausgabe auf dem Gerät) */
        @JavascriptInterface
        fun speakState(): String = Voice.state(this@MainActivity)

        /** Eingebaute und eigene Stimmen samt Auswahl (Voices.list) */
        @JavascriptInterface
        fun voiceList(): String = Voices.list(this@MainActivity)

        /** "" = automatisch (Handy, sonst eingebaute), "in" = eingebaute, sonst eine eigene */
        @JavascriptInterface
        fun voicePick(id: String) = Voices.choose(this@MainActivity, id)

        @JavascriptInterface
        fun voiceDrop(id: String) = Voices.remove(this@MainActivity, id)

        /** Sprechtempo (1 = normal) für alle App-Stimmen und Sprecher der genannten */
        @JavascriptInterface
        fun voiceTune(id: String, speed: Double, speaker: Int) = Voices.tune(this@MainActivity, id, speed, speaker)

        /** Eigene Stimm-Dateien auswählen (.onnx und .onnx.json oder ein ZIP mit beiden); more = zweite Datei zur vorigen Auswahl. Ergebnis wie in Voices.import */
        @JavascriptInterface
        fun voiceImport(cb: String, more: Boolean) = runOnUiThread {
            if (destroyed) return@runOnUiThread
            pendingVoice?.let { js("window.__umsichtCb(${JSONObject.quote(it.first)}, '{}')") }
            pendingVoice = cb to more
            try { pickVoice.launch(arrayOf("*/*")) } catch (e: Exception) { Faults.note(e); pendingVoice = null; js("window.__umsichtCb(${JSONObject.quote(cb)}, ${JSONObject.quote("{\"error\":\"Auf dem Handy ist keine Dateiauswahl vorhanden\"}")})") }
        }

        /** Musik der zuletzt genutzten Musik-App steuern: prev | toggle | next */
        @JavascriptInterface
        fun mediaKey(what: String): Boolean = Music.key(this@MainActivity, what)

        /** Darf die App den Songtitel lesen (Android: „Zugriff auf Benachrichtigungen“)? */
        @JavascriptInterface
        fun songAllowed(): Boolean = Song.allowed(this@MainActivity)

        /** Android-Seite für diese Zustimmung öffnen */
        @JavascriptInterface
        fun songAsk() = runOnUiThread { if (!destroyed) Song.ask(this@MainActivity) }

        /** Titel und Interpret melden, solange on */
        @JavascriptInterface
        fun songWatch(on: Boolean) = Song.watch(this@MainActivity, if (on) { t, a -> js("window.__umsichtSong && window.__umsichtSong(${JSONObject.quote(t)}, ${JSONObject.quote(a)})") } else null)

        /** Läuft gerade Musik? on: Änderungen melden, solange die Knöpfe zu sehen sind */
        @JavascriptInterface
        fun mediaWatch(on: Boolean): Boolean {
            Music.watch(this@MainActivity, if (on) { b -> js("window.__umsichtMusic && window.__umsichtMusic($b)") } else null)
            if (!on) Song.watch(this@MainActivity, null)
            return Music.active(this@MainActivity)
        }

        @JavascriptInterface
        fun mediaOpen(): Boolean = Music.open(this@MainActivity)

        /** Ausstiegs-Wecker: plan = JSON-Liste der Halte; leer = aus. Start nur aus der sichtbaren App möglich. */
        @JavascriptInterface
        fun exitAlarm(plan: String, say: Boolean): Boolean {
            val ok = CamWarnService.hasLocationPermission(this@MainActivity)
            runOnUiThread {
                try {
                    if (plan.isNotBlank() && ok) ExitAlarmService.start(this@MainActivity, plan, say) else ExitAlarmService.stop(this@MainActivity)
                } catch (e: Exception) { Faults.note(e); /* z. B. Start aus dem Hintergrund nicht erlaubt */ }
            }
            return ok
        }

        /** Abbiegeansagen im Hintergrund: Strecke als JSON; leer = aus. Start nur aus der sichtbaren App möglich. */
        @JavascriptInterface
        fun navVoice(plan: String): Boolean {
            if (plan.isBlank()) { NavVoiceService.stop(this@MainActivity); return true }
            return CamWarnService.hasLocationPermission(this@MainActivity) && NavVoiceService.start(this@MainActivity, plan)
        }

        @JavascriptInterface
        fun navVoiceState(): String = NavVoiceService.state

        /** Parkzeit-Erinnerung: until = Ende in ms (als Text), lead = Minuten vorher, spot = Ebene und Platz; "0" = aus */
        @JavascriptInterface
        fun parkAlarm(until: String, lead: Int, spot: String?) = ParkAlarm.set(applicationContext, until.toLongOrNull() ?: 0L, lead, spot.orEmpty())

        /** Grund des Öffnens (einmalig): "park" oder "" */
        @JavascriptInterface
        fun launchAction(): String { val a = launchFor; launchFor = ""; return a }

        /** Ort aus einer anderen App („In Karten öffnen“, „Teilen“) als JSON {text, name}, einmalig; "" = keiner */
        @JavascriptInterface
        fun openedPlace(): String { val p = placeFor; placeFor = ""; return p }

        /** Ist All-Maps für „In Karten öffnen“ fest eingestellt? "own" = ja, "other" = eine andere App, "ask" = Android fragt */
        @JavascriptInterface
        fun mapsDefault(): String {
            val r = try { packageManager.resolveActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=x")), PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo } catch (e: Exception) { Faults.note(e); null }
            return when { r == null || r.packageName == "android" || r.name.contains("Resolver") -> "ask"; r.packageName == packageName -> "own"; else -> "other" }
        }

        /** Karten-App auswählen: Android fragt „Womit öffnen?“ mit „Immer“; danach zeigt die gewählte App das Brandenburger Tor */
        @JavascriptInterface
        fun pickMaps() = runOnUiThread {
            try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:52.51628,13.37771?q=52.51628,13.37771(Brandenburger%20Tor)")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (e: Exception) { Faults.note(e); /* keine Auswahl möglich */ }
        }

        /** Android-Seite „Standardmäßig öffnen“ von All-Maps (Karten-Links von Webseiten, ab Android 12) */
        @JavascriptInterface
        fun linkSettings() = runOnUiThread {
            val app = Uri.parse("package:$packageName")
            val pages = listOfNotNull(if (Build.VERSION.SDK_INT >= 31) Intent(android.provider.Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS, app) else null, Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app))
            for (p in pages) try { startActivity(p); break } catch (e: Exception) { Faults.note(e); /* nächste Seite */ }
        }

        /** Assistenten-Apps: Freigaben und Verlauf als JSON (siehe Assist.state) */
        @JavascriptInterface
        fun assistState(): String = Assist.state(applicationContext)

        /** Freigabe ändern; state: wait | ok | no, rights: {"search":true,…} (fehlende bleiben, wie sie sind) */
        @JavascriptInterface
        fun assistSet(pkg: String, state: String, rights: String) = Assist.set(applicationContext, pkg, state, rights)

        @JavascriptInterface
        fun assistRemove(pkg: String) = Assist.remove(applicationContext, pkg)

        /** Solange nach einer Freigabe gefragt wird, dürfen andere Apps nichts über das Fenster legen (ab Android 12) */
        @JavascriptInterface
        fun assistShield(on: Boolean) { if (Build.VERSION.SDK_INT >= 31) runOnUiThread { try { window.setHideOverlayWindows(on) } catch (e: Exception) { Faults.note(e); /* dann ohne */ } } }

        /** Zugriff für andere Apps ganz aus- oder einschalten */
        @JavascriptInterface
        fun assistOn(on: Boolean) = Assist.enable(applicationContext, on)

        /** Nächster Auftrag einer erlaubten App als JSON, "" = keiner */
        @JavascriptInterface
        fun assistTask(): String = Assist.next()

        @JavascriptInterface
        fun assistDone(id: String, json: String) = Assist.done(id, json)

        // ---- Eigener Verlauf (Track.kt). Alles bleibt auf dem Gerät; Lesen, Löschen und das Ausschalten des Schutzes gehen erst nach dem Entsperren
        /** Stand als JSON: { on, run, since, pace, keep, lock, open, secure, perm, fine, days: [[Tag, Bytes], …] } */
        @JavascriptInterface
        fun trackState(): String = Track.state(applicationContext)
        @JavascriptInterface
        fun trackSet(json: String) = try { Track.set(applicationContext, json) } catch (e: Exception) { Faults.note(e) }
        /** Aufzeichnen; fragt bei Bedarf nach dem Standort. Antwort: ok | denied | fail */
        @JavascriptInterface
        fun trackStart(cb: String) = runOnUiThread {
            if (CamWarnService.hasLocationPermission(this@MainActivity)) answer(cb, if (Track.start(applicationContext)) "ok" else "fail")
            else if (pendingTrack != null) answer(cb, "fail")
            else { pendingTrack = cb; trackPermission.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) }
        }
        @JavascriptInterface
        fun trackStop() = Track.stop(applicationContext)
        /** Aufgezeichnetes eines Tages als JSON { d, bad } oder "locked" */
        @JavascriptInterface
        fun trackDay(cb: String, day: String) = trackDo(cb) { TrackService.flushNow(); Track.read(applicationContext, day).toString() }
        /** Tag löschen (day), nur einen Teil davon (from … to in Sekunden, beide 0 = ganz) oder alles (day = "") */
        @JavascriptInterface
        fun trackDelete(cb: String, day: String, from: String, to: String) = trackDo(cb) {
            TrackService.flushNow(); val a = from.toLongOrNull() ?: 0L; val b = to.toLongOrNull() ?: 0L
            if (day.isEmpty()) Track.wipe(applicationContext) else if (b > 0) Track.delete(applicationContext, day, a, b) else Track.delete(applicationContext, day); "ok"
        }
        /** Nachgeschlagene Adresse zu einer Stelle merken (verschlüsselt wie alles andere) */
        @JavascriptInterface
        fun trackNote(day: String, at: String, lat: Double, lon: Double, text: String) = io.execute {
            try { if (Regex("\\d{4}-\\d{2}-\\d{2}").matches(day) && at.toLongOrNull() != null) Track.note(applicationContext, day, "n$at,${Math.round(lat * 1e6)},${Math.round(lon * 1e6)},${text.replace(Regex("[;\\p{Cntrl}]"), " ").take(200)}") } catch (e: Exception) { Faults.note(e) }
        }
        /** Schutz mit Fingerabdruck/Displaysperre. Antwort: ok | no | insecure (Handy hat keine Displaysperre) */
        @JavascriptInterface
        fun trackLock(cb: String, on: Boolean) = runOnUiThread {
            if (on && getSystemService(android.app.KeyguardManager::class.java)?.isDeviceSecure != true) answer(cb, "insecure")
            else if (!on && !Track.open(applicationContext)) answer(cb, "locked")
            else { Track.setLock(applicationContext, on); answer(cb, "ok") }
        }
        @JavascriptInterface
        fun trackUnlock(cb: String) = runOnUiThread { if (Track.open(applicationContext)) answer(cb, "ok") else confirmOwner(cb) }
        /** Solange ein geschützter Verlauf zu sehen ist: keine Bildschirmfotos, kein Bild in der App-Übersicht */
        @JavascriptInterface
        fun trackShield(on: Boolean) = runOnUiThread { if (on) window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE) else window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE) }

        private fun trackDo(cb: String, work: () -> String) = io.execute {
            answer(cb, if (!Track.open(applicationContext)) "locked" else try { work() } catch (e: Exception) { Faults.note(e); "fail" })
        }

        /** Teilen-Menü des Geräts mit einem Text */
        @JavascriptInterface
        fun share(text: String): Boolean {
            val t = text.trim().take(1000)
            if (t.isEmpty()) return false
            runOnUiThread {
                try { startActivity(OpenActivity.chooser(this@MainActivity, Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t), "Teilen")) } catch (e: Exception) { Faults.note(e); /* keine passende App */ }
            }
            return true
        }

        @JavascriptInterface
        fun exitAlarmState(): String = ExitAlarmService.state

        /** Sicherungsordner wählen (Android-Ordnerauswahl). Ergebnis: Ordnername oder "" */
        @JavascriptInterface
        fun backupPickFolder(cb: String) = runOnUiThread { pendingBackupCb = cb; try { pickBackupFolder.launch(null) } catch (e: Exception) { Faults.note(e); js("window.__umsichtCb(${JSONObject.quote(cb)}, '')") } }

        @JavascriptInterface
        fun backupFolderName(): String = Backup.folderName(this@MainActivity)

        @JavascriptInterface
        fun backupClearFolder() = Backup.clearFolder(this@MainActivity)

        /** Sicherung in den Ordner schreiben. Ergebnis: "ok" oder Fehlertext */
        @JavascriptInterface
        fun backupWrite(cb: String, name: String, content: String) {
            if (content.length > 50_000_000) { js("window.__umsichtCb(${JSONObject.quote(cb)}, 'Sicherung zu groß')"); return }
            io.execute {
                val err = Backup.write(this@MainActivity, name, content)
                js("window.__umsichtCb(${JSONObject.quote(cb)}, ${JSONObject.quote(err ?: "ok")})")
            }
        }

        /** Sicherung als Datei speichern (Speicherort wählt der Nutzer). */
        @JavascriptInterface
        fun backupSaveAs(cb: String, name: String, content: String) = runOnUiThread {
            if (content.length > 50_000_000) { js("window.__umsichtCb(${JSONObject.quote(cb)}, 'Sicherung zu groß')"); return@runOnUiThread }
            pendingBackupCb = cb; pendingSaveContent = content
            try { saveBackupAs.launch(name.take(80)) } catch (e: Exception) { Faults.note(e); pendingBackupCb = null; pendingSaveContent = null; js("window.__umsichtCb(${JSONObject.quote(cb)}, 'Fehler')") }
        }

        /** Export (z. B. Protokoll der Beobachtungskreise) als Datei speichern; Speicherort wählt der Nutzer. */
        @JavascriptInterface
        fun saveFile(cb: String, name: String, mime: String, content: String) = runOnUiThread {
            val types = setOf("text/csv", "application/geo+json", "application/json", "text/plain")
            if (mime !in types || content.length > 50_000_000) { js("window.__umsichtCb(${JSONObject.quote(cb)}, 'Fehler: ungültiger Export')"); return@runOnUiThread }
            pendingBackupCb = cb; pendingSaveContent = content
            val safe = name.replace(Regex("[^A-Za-z0-9ÄÖÜäöüß ._-]"), "_").take(80)
            try { saveAnyFile.launch(arrayOf(mime, safe)) } catch (e: Exception) { Faults.note(e); pendingBackupCb = null; pendingSaveContent = null; js("window.__umsichtCb(${JSONObject.quote(cb)}, 'Fehler')") }
        }

        /** Installierte Version: {"code":13,"name":"1.12"} */
        @JavascriptInterface
        fun appVersion(): String {
            val (code, name) = updater.versionInfo()
            return JSONObject().put("code", code).put("name", name).put("built", BuildConfig.BUILD_TIME).toString()
        }

        /** Neue Version aus den GitHub-Releases laden, prüfen und den Installer öffnen. */
        @JavascriptInterface
        fun updateInstall(id: String, url: String, token: String) = updater.install(id, url, token)
    }

    companion object {
        private const val APP_HOST = "appassets.androidplatform.net"
        private const val UI_PREFS = "ui"
        private val EXTERNAL_SCHEMES = setOf("https", "http", "geo", "tel", "mailto")
        /** Zeitpunkt des letzten WebView-Absturzes (überlebt recreate(), da statisch) */
        private var lastRendererCrash = 0L
        /** Die zuletzt geöffnete Ansicht */
        private var current: java.lang.ref.WeakReference<MainActivity>? = null
    }
}
