package app.umsicht

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/**
 * Abbiegeansagen (Auto, Fahrrad, zu Fuß), während die App nicht zu sehen ist (Bildschirm aus, andere App). Die Oberfläche
 * (car.js) übergibt Strecke und fertige Texte; hier wird nur verfolgt, wo man ist, und gesprochen. Ist die App zu sehen,
 * läuft der Dienst stumm mit, damit nichts doppelt gesagt wird. Der Standort verlässt den Dienst nur, wenn man von der
 * Strecke abgekommen ist: Dann bittet er die Oberfläche um eine neue Strecke. Im Auto lässt er sie außerdem alle paar
 * Minuten nach neuen Staus und Sperrungen voraus sehen.
 */
class NavVoiceService : Service(), LocationListener {

    class Step(val at: Double, val dur: Double, val text: String, val way: String, val soon: String, val here: String, val lane: String)
    class Stop(val at: Double, val lat: Double, val lon: Double, val name: String)
    /** Stau oder Sperrung auf der Strecke */
    class Ev(val key: String, val from: Double, val say: String)

    /** Strecke mit Stand: en = Texte sind englisch, m = gefahrene Meter, passed = erreichte Zwischenstopps */
    class Plan(val id: String, val en: Boolean, val mode: String, val name: String, val lat: DoubleArray, val lon: DoubleArray, val steps: List<Step>, val stops: List<Stop>,
        val toLat: Double, val toLon: Double, val off: Double, val offMs: Long, val far: Double, val arrive: Double, val done: String, var ev: List<Ev>, var passed: Int, var m: Double) {
        val told = LinkedHashSet<String>()        // schon gemeldete Staus und Sperrungen
        val cum = DoubleArray(lat.size).also { for (i in 1 until lat.size) it[i] = it[i - 1] + dist(lat[i - 1], lon[i - 1], lat[i], lon[i]) }
        val total get() = cum[cum.size - 1]
        var joined = false
        var offN = 0
        var offAt = 0L
        var away = 0.0
        var doneAt = 0L
        // Merkzettel zum nächsten Hinweis (wie in voice.js)
        var memI = -1
        var memD = Double.MAX_VALUE
        var memSt = Double.MAX_VALUE
        var memNow = false

        fun pass(n: Int) { passed = min(n, stops.size); if (passed > 0) m = max(m, stops[passed - 1].at); offN = 0; offAt = 0; memI = -1 }

        /** Stelle auf der Strecke zwischen from und to (Meter): Meter ab Start und Abstand */
        fun project(la: Double, lo: Double, from: Double, to: Double): DoubleArray? {
            val k = cos(Math.toRadians(la))
            var best: DoubleArray? = null
            for (i in 0 until lat.size - 1) {
                if (cum[i + 1] < from) continue
                if (cum[i] > to) break
                val dx = (lon[i + 1] - lon[i]) * k; val dy = lat[i + 1] - lat[i]; val len = dx * dx + dy * dy
                val t = if (len > 0) (((lo - lon[i]) * k * dx + (la - lat[i]) * dy) / len).coerceIn(0.0, 1.0) else 0.0
                val o = hypot((lo - lon[i]) * k - t * dx, la - lat[i] - t * dy) * 111320
                if (best == null || o < best[1]) best = doubleArrayOf(cum[i] + (cum[i + 1] - cum[i]) * t, o)
            }
            return best
        }
        fun next(): Int = steps.indices.firstOrNull { it > 0 && steps[it].at > m + 8 } ?: (steps.size - 1)
        /** Restzeit in Sekunden */
        fun rest(): Double {
            var s = 0.0
            steps.forEachIndexed { i, x -> val end = steps.getOrNull(i + 1)?.at ?: total; if (end > m) s += if (x.at >= m || end <= x.at) x.dur else x.dur * (end - m) / (end - x.at) }
            return s
        }
        /** Was ist jetzt anzusagen? Leer = nichts. Gleiche Regeln wie stepSpeech in voice.js */
        fun speech(i: Int, d: Double, v: Double): String {
            if (memI != i) { memI = i; memD = Double.MAX_VALUE; memSt = Double.MAX_VALUE; memNow = false }
            val st = stages(mode, v); val near = st.last()
            if (memNow) return ""
            if (d <= near) { memNow = true; memD = d; return steps[i].here }
            val stage = st.dropLast(1).filter { d <= it }.minOrNull() ?: return ""
            if (stage >= memSt || d > memD * 0.6 || d < near * 1.6) return ""
            memD = d; memSt = stage
            val lane = steps[i].lane
            return "In ${spokenDist(d, en)}${if (en) "," else ""} ${steps[i].soon}${if (lane.isNotEmpty() && d < LANE_M) ". $lane." else ""}"
        }
        /** Stau oder Sperrung in höchstens 5 km, jede nur einmal */
        fun ahead(): String {
            val e = ev.firstOrNull { it.from > m && it.from - m < 5000 && it.key !in told } ?: return ""
            told.add(e.key)
            return "${e.say} in ${spokenDist(e.from - m, en)}."
        }
    }

    companion object {
        const val CH_RUN = "navvoice_run"
        private const val ID_RUN = 6
        private const val IDLE_MS = 2 * 3600_000L      // so lange an derselben Stelle: Dienst beenden
        private const val MAX_MS = 14 * 3600_000L
        private const val LANE_M = 1500.0             // erst ab hier die Spur nennen
        private const val CHECK_MS = 5 * 60_000L      // so oft im Auto nach neuen Staus sehen lassen
        private val main = Handler(Looper.getMainLooper())

        /** Oberfläche um eine neue Strecke bitten (setzt MainActivity) */
        var lost: ((Double, Double) -> Unit)? = null
        /** Oberfläche nach Staus und Sperrungen voraus sehen lassen (setzt MainActivity) */
        var look: ((Double, Double) -> Unit)? = null
        private var plan: Plan? = null
        private var me: NavVoiceService? = null
        private var muted = false                      // in der Benachrichtigung ausgeschaltet: gilt bis zum Ende dieser Fahrt
        /** Stand als JSON für die Oberfläche, "" = kein Plan */
        @Volatile var state = ""
            private set

        private fun dist(a: Double, b: Double, c: Double, d: Double): Double =
            6371000 * hypot(Math.toRadians(d - b) * cos(Math.toRadians((a + c) / 2)), Math.toRadians(c - a))

        /** Vorwarnung in Metern je nach Tempo (m/s), die letzte Zahl ist „jetzt“. Wie STAGES in voice.js */
        fun stages(mode: String, v: Double): DoubleArray = when {
            mode == "foot" -> doubleArrayOf(70.0, 14.0)
            mode != "car" -> doubleArrayOf(150.0, 28.0)
            v > 25 -> doubleArrayOf(2000.0, 800.0, min(250.0, v * 6))
            v > 13 -> doubleArrayOf(600.0, min(140.0, max(60.0, v * 5)))
            else -> doubleArrayOf(300.0, max(35.0, v * 5))
        }

        /** „300 Metern“, „einem Kilometer“ (hinter „in“) bzw. „300 meters“. Wie spokenDist in voice.js */
        fun spokenDist(m: Double, en: Boolean = false): String {
            if (m < 950) return "${if (m < 95) max(10, (m / 10).roundToInt() * 10) else if (m < 290) (m / 50).roundToInt() * 50 else (m / 100).roundToInt() * 100} ${if (en) "meters" else "Metern"}"
            val km = if (m < 9500) (m / 500).roundToInt() / 2.0 else (m / 1000).roundToInt().toDouble()
            if (en) return if (km == 1.0) "one kilometer" else "${if (km % 1 == 0.0) km.toInt().toString() else km.toString()} kilometers"
            return if (km == 1.0) "einem Kilometer" else "${(if (km % 1 == 0.0) km.toInt().toString() else km.toString()).replace('.', ',')} Kilometern"
        }
        private fun fmtDist(m: Double): String = when {
            m < 20 -> "jetzt"
            m < 300 -> "${(m / 10).roundToInt() * 10} m"
            m < 950 -> "${(m / 50).roundToInt() * 50} m"
            m < 9950 -> String.format(Locale.GERMANY, "%.1f km", m / 1000)
            else -> "${(m / 1000).roundToInt()} km"
        }

        private fun decode(s: String): Pair<DoubleArray, DoubleArray> {
            val la = ArrayList<Double>(); val lo = ArrayList<Double>(); var i = 0; var a = 0L; var b = 0L
            fun num(): Long { var r = 0L; var sh = 0; var c: Int; do { c = s[i++].code - 63; r = r or ((c and 0x1f).toLong() shl sh); sh += 5 } while (c >= 0x20 && i < s.length); return if (r and 1L != 0L) (r shr 1).inv() else r shr 1 }
            while (i < s.length) { a += num(); if (i >= s.length) break; b += num(); la.add(a / 1e6); lo.add(b / 1e6) }
            return la.toDoubleArray() to lo.toDoubleArray()
        }

        private fun events(o: JSONObject): List<Ev> {
            val a = o.optJSONArray("ev") ?: return emptyList()
            return (0 until min(a.length(), 60)).map { i -> a.getJSONObject(i).let { Ev(it.getString("key").take(80), it.getDouble("from"), it.optString("say").take(120)) } }.filter { it.say.isNotEmpty() }
        }

        fun parse(o: JSONObject): Plan? {
            val (la, lo) = decode(o.optString("pts"))
            val st = o.optJSONArray("steps") ?: return null
            if (la.size < 2 || st.length() < 2) return null
            val steps = (0 until st.length()).map { i -> st.getJSONObject(i).let { Step(it.getDouble("at"), it.optDouble("dur", 0.0), it.optString("text").take(120), it.optString("way").take(120), it.optString("soon").take(300), it.optString("here").take(300), it.optString("lane").take(80)) } }
            val sp = o.optJSONArray("stops")
            val stops = (0 until (sp?.length() ?: 0)).map { i -> sp!!.getJSONObject(i).let { Stop(it.getDouble("at"), it.getDouble("lat"), it.getDouble("lon"), it.optString("name").take(120)) } }
            return Plan(o.getString("id"), o.optString("lang") == "en", o.optString("mode"), o.optString("name").take(120), la, lo, steps, stops, o.getDouble("lat"), o.getDouble("lon"),
                o.optDouble("off", 35.0), o.optLong("offMs", 5000), o.optDouble("far", 150.0), o.optDouble("arrive", 25.0), o.optString("done").take(200).ifEmpty { "Ziel erreicht." }, events(o), o.optInt("passed").coerceIn(0, stops.size), max(0.0, o.optDouble("m", 0.0)))
        }

        /** Neue Strecke oder neuer Stand (id, passed und Meldungen). false = nicht lesbar */
        fun start(ctx: Context, json: String): Boolean {
            val o: JSONObject; val p: Plan?; val ev: List<Ev>?
            try { o = JSONObject(json); p = if (o.has("pts")) parse(o) else null; ev = if (o.has("ev")) events(o) else null } catch (e: Exception) { Faults.note(e); return false }
            if (o.has("pts") && p == null) return false
            val app = ctx.applicationContext
            main.post {
                if (p == null) { plan?.let { if (it.id == o.optString("id")) { if (ev != null) it.ev = ev; if (o.optInt("passed") > it.passed) it.pass(o.optInt("passed")); snap(it) } }; return@post }
                plan = p; snap(p); me?.fresh()
                if (!muted && me == null) try { app.startForegroundService(Intent(app, NavVoiceService::class.java)) } catch (e: Exception) { Faults.note(e); /* Start aus dem Hintergrund nicht erlaubt */ }
            }
            return true
        }
        /** App ist wieder zu sehen: neu anmelden (siehe MainActivity.renewServices), auch nach dem Ende durch eine lange Pause */
        fun again(ctx: Context) { val p = plan; if (p != null && !muted && p.doneAt == 0L) ctx.startForegroundService(Intent(ctx, NavVoiceService::class.java)) }
        /** Fahrt beendet oder Ansagen in der App ausgeschaltet */
        fun stop(ctx: Context) {
            val app = ctx.applicationContext
            main.post { plan = null; muted = false; state = ""; if (me != null) app.stopService(Intent(app, NavVoiceService::class.java)) }
        }

        /** Meter bis zu einem Punkt entlang der Strecke; unendlich = liegt nicht an der Strecke, null = gerade keine Zielführung */
        fun along(lat: Double, lon: Double): Double? {
            val p = plan ?: return null
            if (me == null || !p.joined || p.offN > 0 || p.doneAt > 0) return null
            val q = p.project(lat, lon, p.m - 60, p.m + 4000) ?: return Double.POSITIVE_INFINITY
            return if (q[1] <= 30) q[0] - p.m else Double.POSITIVE_INFINITY
        }

        private fun snap(p: Plan) {
            state = JSONObject().put("id", p.id).put("m", p.m).put("passed", p.passed).put("joined", p.joined).put("i", p.memI)
                .put("d", if (p.memD == Double.MAX_VALUE) -1.0 else p.memD).put("st", if (p.memSt == Double.MAX_VALUE) -1.0 else p.memSt).put("now", p.memNow)
                .put("done", p.doneAt > 0).put("doneAt", p.doneAt).put("told", JSONArray(p.told.toList())).toString()
        }
    }

    private var lm: LocationManager? = null
    private var wake: PowerManager.WakeLock? = null
    private var gpsAt = 0L
    private var askedAt = -1L                     // -1 = auf der Strecke
    private var saidLost = 0L
    private var lostN = 0
    private var lookAt = 0L
    private var keptAt = 0L
    private var last: Location? = null            // für das Tempo, wenn das Gerät keines meldet
    private var still: Location? = null
    private var stillAt = 0L
    private var shown = ""
    private var shownAt = 0L
    private var time = SimpleDateFormat("HH:mm", Locale.GERMANY)
    private val idle = object : Runnable {
        override fun run() { if (SystemClock.elapsedRealtime() - stillAt > IDLE_MS) stopSelf() else main.postDelayed(this, 60_000) }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun fresh() { askedAt = -1; saidLost = 0; lostN = 0 }

    private fun notification(title: String, text: String): Notification = Notification.Builder(this, CH_RUN)
        .setSmallIcon(R.drawable.ic_notify).setContentTitle(title).setContentText(text)
        .setContentIntent(PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        .setOngoing(true).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PUBLIC)
        .addAction(Notification.Action.Builder(null, "Ansagen ausschalten", PendingIntent.getService(this, 1,
            Intent(this, NavVoiceService::class.java).setAction("stop"), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)).build()).build()

    private fun show(title: String, text: String, now: Long) {
        if ("$title|$text" == shown || (shownAt > 0 && now - shownAt < 3000)) return
        shown = "$title|$text"; shownAt = now
        getSystemService(NotificationManager::class.java).notify(ID_RUN, notification(title, text))
    }

    @SuppressLint("MissingPermission", "WakelockTimeout")
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "stop") { muted = true; stopSelf(); return START_NOT_STICKY }
        me = this
        getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CH_RUN, "Zielführung mit Ansagen", NotificationManager.IMPORTANCE_LOW))
        try {
            val n = notification("Zielführung läuft", "Ansagen auch bei ausgeschaltetem Bildschirm")
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID_RUN, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION) else startForeground(ID_RUN, n)
        } catch (e: Exception) { Faults.note(e); stopSelf(); return START_NOT_STICKY }   // z. B. ohne Standort-Freigabe
        if (plan == null || muted) { stopSelf(); return START_NOT_STICKY }
        Voice.prepare(this)
        if (lm == null) {
            stillAt = SystemClock.elapsedRealtime()
            wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "allmaps:navvoice").apply { setReferenceCounted(false); acquire(MAX_MS) }
            lm = getSystemService(LocationManager::class.java)
            try {
                lm?.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this, Looper.getMainLooper())
                if (lm?.isProviderEnabled(LocationManager.NETWORK_PROVIDER) == true)
                    lm?.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 5000L, 0f, this, Looper.getMainLooper())
            } catch (e: Exception) { Faults.note(e); stopSelf(); return START_NOT_STICKY }
            main.postDelayed(idle, 60_000)
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        if (me === this) me = null
        main.removeCallbacks(idle)
        try { lm?.removeUpdates(this) } catch (e: Exception) { Faults.note(e); /* egal */ }
        lm = null
        try { if (wake?.isHeld == true) wake?.release() } catch (e: Exception) { Faults.note(e); /* schon abgelaufen */ }
        super.onDestroy()
    }

    @Deprecated("alte Android-Versionen") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
    override fun onProviderEnabled(provider: String) {}
    override fun onProviderDisabled(provider: String) {}

    private fun say(text: String, now: Boolean, kind: String) { if (!CamWarnService.appVisible && text.isNotEmpty()) Voice.say(this, text, now, kind) }

    override fun onLocationChanged(loc: Location) {
        val p = plan ?: return
        val now = SystemClock.elapsedRealtime()   // läuft gleichmäßig, auch wenn die Uhr gestellt wird
        val net = loc.provider == LocationManager.NETWORK_PROVIDER
        val acc = if (loc.hasAccuracy()) loc.accuracy.toDouble() else 30.0
        if (acc > (if (net) 60 else 100) || (net && gpsAt > 0 && now - gpsAt < 15_000) || p.doneAt > 0) return
        if (!net) gpsAt = now
        if (now - keptAt > 60_000) { keptAt = now; Voice.keep(this) }
        if (still.let { it == null || it.distanceTo(loc) > 60 }) { still = loc; stillAt = now }
        track(p, loc, acc, now)
        snap(p)
    }

    private fun track(p: Plan, loc: Location, acc: Double, now: Long) {
        val la = loc.latitude; val lo = loc.longitude
        val fast = loc.hasSpeed() && loc.speed > 3
        val v = if (loc.hasSpeed()) loc.speed.toDouble() else last?.let { l -> val dt = (loc.elapsedRealtimeNanos - l.elapsedRealtimeNanos) / 1e9; if (dt in 0.5..30.0) l.distanceTo(loc) / dt else null } ?: 0.0
        last = loc
        val tol = p.off + min(40.0, acc)
        val stop = p.stops.getOrNull(p.passed)
        // Nur zwischen dem letzten und dem nächsten Zwischenstopp suchen: Hin- und Rückweg liegen oft auf derselben Straße
        val from = if (p.passed > 0) p.stops[p.passed - 1].at + 1 else Double.NEGATIVE_INFINITY
        val to = stop?.let { it.at - 1 } ?: Double.POSITIVE_INFINITY
        var q = p.project(la, lo, max(from, p.m - 150), min(to, p.m + 1500))
        if (q == null || q[1] > tol) { val w = p.project(la, lo, from, to); if (w != null && (q == null || w[1] < min(q[1], tol))) q = w }
        if (q != null && q[1] <= tol) { p.m = q[0]; p.joined = true; p.offN = 0; p.offAt = 0; fresh() } else { p.offN++; if (p.offN == 1) p.offAt = now }
        p.away = q?.get(1) ?: Double.MAX_VALUE

        if (stop != null) {
            val near = stop.at - p.m
            if ((p.joined && p.offN == 0 && near < p.arrive - 5) || (dist(la, lo, stop.lat, stop.lon) < p.arrive && (near < 250 || !fast))) {
                p.pass(p.passed + 1); p.joined = true
                say(if (p.en) "You have reached your stop: ${stop.name}." else "Zwischenstopp erreicht: ${stop.name}.", true, "info")
                return
            }
        } else if ((p.joined && p.total - p.m < p.arrive - 5) || dist(la, lo, p.toLat, p.toLon) < p.arrive) {
            p.doneAt = System.currentTimeMillis()
            say(p.done, true, "end")
            stopSelf(); return
        }
        val lostNow = p.offN >= 3 && (if (p.joined) now - p.offAt >= p.offMs else p.away > p.far)
        if (lostNow) { offRoute(p, la, lo, now); return }
        if (p.offN > 0 || !p.joined) return
        val i = p.next(); val d = max(0.0, p.steps[i].at - p.m)
        val t = p.speech(i, d, v)
        val jetzt = t.startsWith("Jetzt ") || t.startsWith("Now ")   // wie isNow in voice.js
        // Weit voraus (über 1 km) genügt die Ansage; als Ton käme sie viel zu früh. Gleiche Regel wie stepTone in voice.js
        say(t, jetzt, if (jetzt) "now" else if (d > 1000) "" else if (p.steps[i].here.isEmpty()) "info" else "turn")
        if (t.isNotEmpty() && !jetzt) Voice.next(this, p.steps[i].here)
        say(p.ahead(), false, "warn")
        // Bildschirm aus: Die Oberfläche steht still und sieht nur auf diesen Anstoß hin nach neuen Staus
        if (CamWarnService.appVisible || lookAt == 0L) lookAt = now
        else if (p.mode == "car" && now - lookAt >= CHECK_MS) { lookAt = now; look?.invoke(la, lo) }
        val s = p.steps[i]
        show(if (i == p.steps.size - 1) "Ziel${if (p.name.isEmpty()) "" else ": ${p.name}"}" else listOf(s.text, s.way).filter { it.isNotEmpty() }.joinToString(" · "), "${if (d < 20) "jetzt" else "in ${fmtDist(d)}"} · noch ${fmtDist(max(20.0, p.total - p.m))} · an ${time.format(Date(System.currentTimeMillis() + (p.rest() * 1000).roundToLong()))}", now)
    }

    // Abgekommen: die Oberfläche rechnet neu (sie begrenzt selbst, wie oft). Kommt nichts, z. B. ohne Netz, wenigstens Bescheid sagen
    private fun offRoute(p: Plan, la: Double, lo: Double, now: Long) {
        show("Neben der Strecke", if (p.away < 100_000) "Zurück zur Strecke: ${fmtDist(max(20.0, p.away))}" else p.name, now)
        if (CamWarnService.appVisible) return
        if (askedAt < 0 || now - askedAt > 5000) { if (askedAt < 0) saidLost = now; askedAt = now; lost?.invoke(la, lo) }
        if (lostN < 3 && now - saidLost > (if (lostN == 0) 20_000 else 120_000)) { lostN++; saidLost = now; say(if (p.en) "You are off the route${if (p.away < 5000) ", about ${spokenDist(p.away, true)} away" else ""}." else "Du bist neben der Strecke${if (p.away < 5000) ", etwa ${spokenDist(p.away).removeSuffix("n").replace("einem", "einen")}" else ""}.", false, "warn") }
    }
}
