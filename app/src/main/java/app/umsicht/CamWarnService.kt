package app.umsicht

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Blitzerwarner im Hintergrund: Standort-Dienst mit dauerhafter Benachrichtigung. Liest selbst das GPS,
 * lädt fest installierte Blitzer aus OpenStreetMap (Overpass, sparsam) und warnt per Benachrichtigung und Ansage,
 * wenn einer im Kegel vor dir liegt. Solange die App sichtbar ist, warnt die Oberfläche selbst – der
 * Dienst schweigt dann. Er speichert nichts und sendet den Standort nur als Kartenausschnitt an Overpass.
 */
class CamWarnService : Service(), LocationListener {

    companion object {
        const val CH_RUN = "camwarn_run"
        const val CH_ALERT = "camwarn_alert2"      // ohne eigenen Ton: den spielt Tones.kt, je nach Dringlichkeit
        private const val ID_RUN = 2
        private const val ID_ALERT = 3
        private const val UA = "All-Maps/1.72 (Android; private Nutzung)"
        private var wish: Intent? = null           // eingeschaltet, mit diesen Angaben
        fun start(ctx: Context, i: Intent) { wish = i; ctx.startForegroundService(i) }
        /** Läuft der Dienst gerade erst an, beendet er sich danach selbst (ihn vorher zu stoppen, wertet Android als Absturz) */
        fun stop(ctx: Context) { wish = null; if (me != null) ctx.stopService(Intent(ctx, CamWarnService::class.java)) }
        /** App ist wieder zu sehen: neu anmelden (siehe MainActivity.renewServices) */
        fun again(ctx: Context) { wish?.let { if (hasLocationPermission(ctx)) ctx.startForegroundService(it) } }
        /** Nur diese Overpass-Server (wie in der App wählbar) */
        private val SERVERS = listOf(
            "https://overpass-api.de/api/interpreter",
            "https://overpass.private.coffee/api/interpreter",
            "https://overpass.openstreetmap.fr/api/interpreter",
            "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
        )
        // automatische Ersatzserver (maps.mail.ru nur bei ausdrücklicher Wahl)
        private val FALLBACK = SERVERS.filter { !it.contains("mail.ru") }
        /** Oberfläche sichtbar: sie warnt selbst, der Dienst braucht dann nur selten eine Position */
        @Volatile var appVisible = true
            set(v) { field = v; me?.let { s -> s.main.post { s.setPace() } } }
        @Volatile private var me: CamWarnService? = null
        private const val STILL_MS = 120_000L     // so lange am selben Fleck: seltener orten
        private const val STILL_M = 40.0

        fun channels(ctx: Context) {
            if (Build.VERSION.SDK_INT < 26) return
            val nm = ctx.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel(CH_RUN, "Blitzerwarner läuft", NotificationManager.IMPORTANCE_LOW))
            nm.deleteNotificationChannel("camwarn_alert")
            nm.createNotificationChannel(NotificationChannel(CH_ALERT, "Blitzer-Warnungen", NotificationManager.IMPORTANCE_HIGH).apply {
                setSound(null, null); enableVibration(true); vibrationPattern = longArrayOf(0, 250, 120, 250)
            })
        }

        private const val CALM = "Meldet sich, sobald ein Blitzer vor dir liegt"

        fun hasLocationPermission(ctx: Context) =
            ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
                ctx.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

        private fun distM(aLat: Double, aLon: Double, bLat: Double, bLon: Double): Double {
            val r = Math.PI / 180
            val x = (bLon - aLon) * r * cos((aLat + bLat) / 2 * r)
            val y = (bLat - aLat) * r
            return sqrt(x * x + y * y) * 6_371_000.0
        }

        /**
         * Vorwarnstrecke in Metern: so viele Sekunden vorher bei diesem Tempo (+1 s, bis Ton und Ansage beim Punkt sind), mindestens aber der
         * Weg, den man braucht, um nach der Ansage sanft auf das erlaubte Tempo zu bremsen. v in m/s (null = unbekannt), limit in km/h. Wie camReach in voice.js
         */
        fun reach(sec: Int, v: Double?, limit: Int?): Double {
            val s = v ?: 13.9; val to = if (limit != null && limit > 0) limit / 3.6 else s * 0.6
            return maxOf(50.0, s * (sec + 1), s * 3.5 + maxOf(0.0, s * s - to * to) / 4)
        }

        /**
         * Was ist zu diesem Blitzer anzusagen? Einmal, sobald er vor einem liegt, und noch einmal kurz davor.
         * said: Entfernung der letzten Ansage (null = noch keine), v: Tempo in m/s oder null. Leer = nichts. Wie camSpeech in voice.js
         */
        fun speech(said: Double?, d: Double, v: Double?, limit: Int?, en: Boolean = false): String {
            val s = v ?: 0.0; val near = maxOf(40.0, 5 * s)
            if (said != null && (said <= near || d > near || d * 1.4 > said)) return ""
            val kmh = (s * 3.6).roundToInt()
            val dist = if (s >= 3) spokenSec(d / s - 1, en) else NavVoiceService.spokenDist(d, en)
            if (en) return "${if (said == null) "Attention, speed" else "Speed"} camera in $dist${if (limit == null) "" else if (kmh > limit + 3) ". You are driving $kmh, the limit is $limit" else ", the limit is $limit"}."
            return "${if (said == null) "Achtung, " else ""}Blitzer in $dist${if (limit == null) "" else if (kmh > limit + 3) ". Du fährst $kmh, erlaubt sind $limit" else ", erlaubt sind $limit"}."
        }

        fun spokenSec(t: Double, en: Boolean = false): String { val n = if (t > 22) (t / 5).roundToInt() * 5 else maxOf(1, t.roundToInt()); return if (en) (if (n == 1) "one second" else "$n seconds") else if (n == 1) "einer Sekunde" else "$n Sekunden" }

        private fun bearing(aLat: Double, aLon: Double, bLat: Double, bLon: Double): Double {
            val r = Math.PI / 180
            val y = sin((bLon - aLon) * r) * cos(bLat * r)
            val x = cos(aLat * r) * sin(bLat * r) - sin(aLat * r) * cos(bLat * r) * cos((bLon - aLon) * r)
            return (Math.toDegrees(atan2(y, x)) + 360) % 360
        }
    }

    private class Cam(val id: Long, val lat: Double, val lon: Double, val maxspeed: String, val name: String)

    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private var lm: LocationManager? = null
    private var sec = 15
    private var halfAngle = 30.0
    private var server = SERVERS[0]
    private var voice = false
    private var speed: Double? = null
    private val said = HashMap<Long, Double>()     // Blitzer → Entfernung bei der letzten Ansage
    @Volatile private var cams: List<Cam> = emptyList()
    private var loadedLat = Double.NaN
    private var loadedLon = Double.NaN
    private var loadedAt = 0L
    @Volatile private var lastTry = 0L
    @Volatile private var loading = false
    private var heading = Double.NaN
    private var headingAt = 0L
    private val warned = HashMap<Long, Long>()
    private var runText = ""
    private var current: Long? = null              // Blitzer, vor dem gerade gewarnt wird
    private var from = 0.0                         // … und ab welcher Entfernung (mit etwas Spielraum)

    override fun onBind(intent: Intent?): IBinder? = null

    private fun openApp(): PendingIntent = PendingIntent.getActivity(
        this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    @Suppress("DEPRECATION")
    private fun builder(ch: String): Notification.Builder =
        if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, ch) else Notification.Builder(this)

    private fun runNotification(text: String): Notification {
        val stop = PendingIntent.getService(this, 1, Intent(this, CamWarnService::class.java).setAction("stop"),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        return builder(CH_RUN)
            .setSmallIcon(R.drawable.ic_notify)
            .setContentTitle("Blitzerwarner aktiv")
            .setContentText(text)
            .setContentIntent(openApp())
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .addAction(Notification.Action.Builder(null, "Beenden", stop).build())
            .build()
    }

    private fun setRunText(text: String) {
        if (text == runText) return
        runText = text
        getSystemService(NotificationManager::class.java).notify(ID_RUN, runNotification(text))
    }

    @SuppressLint("MissingPermission")
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        channels(this)
        if (intent?.action == "stop") wish = null
        if (intent?.action == "stop" || !hasLocationPermission(this)) { stopSelf(); return START_NOT_STICKY }
        sec = (intent?.getIntExtra("sec", 15) ?: 15).coerceIn(3, 60)
        halfAngle = (intent?.getIntExtra("angle", 60) ?: 60).coerceIn(20, 160) / 2.0
        voice = intent?.getBooleanExtra("voice", false) == true
        if (voice) Voice.prepare(this)
        intent?.getStringExtra("server")?.let { if (it in SERVERS) server = it }
        runText = CALM
        val n = runNotification(runText)
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID_RUN, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
            else startForeground(ID_RUN, n)
        } catch (e: Exception) { Faults.note(e); stopSelf(); return START_NOT_STICKY } // z. B. Start aus dem Hintergrund nicht erlaubt
        me = this
        if (wish == null) { stopSelf(); return START_NOT_STICKY }
        if (lm == null) { lm = getSystemService(LocationManager::class.java); movedAt = SystemClock.elapsedRealtime() }
        setPace()
        return START_NOT_STICKY
    }

    private var pace = 0L
    private var movedAt = 0L                       // zuletzt wirklich von der Stelle gekommen
    private var spot: Location? = null

    /** GPS-Takt: unterwegs jede Sekunde. Wer steht (geparkt, im Büro) oder die App offen hat, wird nur alle 10 s geortet – das spart den meisten Strom */
    @SuppressLint("MissingPermission")
    private fun setPace() {
        val m = lm ?: return
        val ms = if (appVisible || SystemClock.elapsedRealtime() - movedAt > STILL_MS) 10_000L else 1000L
        if (ms == pace) return
        pace = ms
        try {
            m.requestLocationUpdates(LocationManager.GPS_PROVIDER, ms, 0f, this, Looper.getMainLooper())
            if (m.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) m.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, maxOf(5000L, ms), 0f, this, Looper.getMainLooper())
        } catch (e: Exception) { Faults.note(e); stopSelf() }
    }

    private fun moving(loc: Location) {
        val s = spot
        val away = s == null || distM(s.latitude, s.longitude, loc.latitude, loc.longitude) > maxOf(STILL_M, if (loc.hasAccuracy()) loc.accuracy.toDouble() else 0.0)
        if (away) spot = loc
        if (away || (loc.hasSpeed() && loc.speed > 2f)) movedAt = SystemClock.elapsedRealtime()
        setPace()
    }

    override fun onDestroy() {
        if (me === this) me = null
        try { lm?.removeUpdates(this) } catch (e: Exception) { Faults.note(e); /* egal */ }
        lm = null
        io.shutdownNow()
        getSystemService(NotificationManager::class.java).cancel(ID_ALERT)
        super.onDestroy()
    }

    private var keptAt = 0L

    override fun onLocationChanged(loc: Location) {
        if (SystemClock.elapsedRealtime() - keptAt > 60_000) { keptAt = SystemClock.elapsedRealtime(); Voice.keep(this) }
        // Fahrtrichtung aus dem GPS (nur in Bewegung zuverlässig); kurz stehen bleiben behält die letzte Richtung
        if (loc.hasBearing() && loc.hasSpeed() && loc.speed > 1.5f) { heading = loc.bearing.toDouble(); headingAt = System.currentTimeMillis() }
        if (loc.provider == LocationManager.NETWORK_PROVIDER && loc.accuracy > 150) return
        speed = if (loc.hasSpeed()) loc.speed.toDouble() else null
        moving(loc)
        maybeLoad(loc.latitude, loc.longitude)
        check(loc.latitude, loc.longitude)
    }

    @Deprecated("alte Android-Versionen") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
    override fun onProviderEnabled(provider: String) {}
    override fun onProviderDisabled(provider: String) {}

    private fun maybeLoad(lat: Double, lon: Double) {
        val now = System.currentTimeMillis()
        if (loading || now - lastTry < 60_000) return // Fair Use: höchstens ein Abruf pro Minute
        if (!loadedLat.isNaN() && distM(loadedLat, loadedLon, lat, lon) < 2200 && now - loadedAt < 30 * 60_000) return
        loading = true; lastTry = now
        io.execute {
            try {
                val d = 4000.0 / 111_320.0
                val dLon = d / maxOf(0.2, cos(Math.toRadians(lat)))
                val q = "[out:json][timeout:25];node[\"highway\"=\"speed_camera\"](%.5f,%.5f,%.5f,%.5f);out 2000;"
                    .format(java.util.Locale.ROOT, lat - d, lon - dLon, lat + d, lon + dLon)
                // Gewählter Server zuerst, bei Störung (Fehlerseite statt JSON) die Ersatzserver
                var els: org.json.JSONArray? = null
                for (url in (listOf(server) + FALLBACK).distinct()) {
                    try {
                        val c = URL(url).openConnection() as HttpURLConnection
                        c.connectTimeout = 15_000; c.readTimeout = 30_000
                        c.requestMethod = "POST"; c.doOutput = true
                        c.setRequestProperty("User-Agent", UA)
                        c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
                        c.outputStream.use { it.write(("data=" + URLEncoder.encode(q, "UTF-8")).toByteArray()) }
                        if (c.responseCode != 200) { c.disconnect(); continue }
                        val body = c.inputStream.bufferedReader().use { it.readText().take(5_000_000) }
                        c.disconnect()
                        if (!body.trimStart().startsWith("{")) continue
                        els = JSONObject(body).optJSONArray("elements") ?: continue
                        break
                    } catch (e: Exception) { Faults.note(e); /* nächster Server */ }
                }
                if (els == null) return@execute
                val list = ArrayList<Cam>()
                for (i in 0 until minOf(els.length(), 2000)) {
                    val e = els.optJSONObject(i) ?: continue
                    val t = e.optJSONObject("tags") ?: JSONObject()
                    val c = Cam(e.optLong("id"), e.optDouble("lat"), e.optDouble("lon"),
                        Regex("^\\d+").find(t.optString("maxspeed"))?.value ?: "", t.optString("name").take(80))
                    // Je Fahrtrichtung/Spur eingetragene Blitzer an derselben Stelle nur einmal melden (kleinstes Tempolimit)
                    val k = list.indexOfFirst { distM(it.lat, it.lon, c.lat, c.lon) <= 50 }
                    if (k < 0) { list.add(c); continue }
                    val o = list[k]
                    val low = listOf(o.maxspeed, c.maxspeed).mapNotNull { it.toIntOrNull() }.minOrNull()
                    list[k] = Cam(o.id, o.lat, o.lon, low?.toString() ?: "", o.name.ifEmpty { c.name })
                }
                main.post { cams = list; loadedLat = lat; loadedLon = lon; loadedAt = System.currentTimeMillis() }
            } catch (e: Exception) { Faults.note(e); /* nächster Versuch frühestens in einer Minute */ } finally { loading = false }
        }
    }

    private fun check(lat: Double, lon: Double) {
        val nm = getSystemService(NotificationManager::class.java)
        val now = System.currentTimeMillis()
        if (heading.isNaN() || now - headingAt > 60_000) {
            return
        }
        var best: Cam? = null
        var bestD = Double.MAX_VALUE
        val still = speed.let { it != null && it < 2 }
        for (c in cams) {
            val d = distM(lat, lon, c.lat, c.lon)
            val area = reach(sec, speed, c.maxspeed.toIntOrNull()); val far = maxOf(area * 1.3, from)
            if (d > maxOf(1500.0, area * 2)) { warned.remove(c.id); said.remove(c.id) }
            // Wer schon gewarnt ist und bremst, bleibt gewarnt. Im Stehen keine neue Warnung
            val max = if (c.id == current) far else area
            if (d > max || (c.id != current && still)) continue
            // Zielführung läuft: nur Blitzer an der Strecke, Entfernung entlang der Strecke. Sonst der Kegel in Fahrtrichtung
            val way = NavVoiceService.along(c.lat, c.lon)
            if (way != null) { if (way < -5 || way > max) continue }
            else if (d > 40 && abs(((bearing(lat, lon, c.lat, c.lon) - heading) % 360 + 540) % 360 - 180) > halfAngle) continue
            val w = if (way != null) maxOf(way, 0.0) else d
            if (w < bestD) { bestD = w; best = c }
        }
        if (appVisible) { nm.cancel(ID_ALERT); return } // Oberfläche warnt selbst
        if (best != null && best.id != current) from = bestD + 60
        current = best?.id
        if (best == null) { nm.cancel(ID_ALERT); setRunText(CALM); return }
        val dist = if (bestD < 1000) "${(bestD / 10).toInt() * 10} m" else "%.1f km".format(java.util.Locale.GERMANY, bestD / 1000)
        val v = speed ?: 0.0; val limit = best.maxspeed.toIntOrNull()
        val title = "Blitzer in ${if (v >= 3) "${maxOf(1, (bestD / v).roundToInt())} s ($dist)" else dist}" + (if (best.maxspeed.isNotEmpty()) " · ${best.maxspeed} km/h" else "")
        setRunText(title)
        val first = !warned.containsKey(best.id)
        if (first) warned[best.id] = now
        val fast = limit != null && v * 3.6 > limit + 3
        if (first) Voice.tone(this, if (fast) "camNow" else "cam")
        if ((speed ?: 5.0) > 2) {
            val t = speech(said[best.id], bestD, speed, limit, Voice.english(this))
            // erst nach dem Ton; kurz davor ohne Ansage noch einmal ein dringenderer Ton
            if (t.isNotEmpty()) {
                said[best.id] = bestD
                if (voice) main.postDelayed({ if (!appVisible) Voice.say(this, t, false, if (first) "" else "camNow") }, if (first) 900L else 0L)
                else if (!first) Voice.tone(this, "camNow")
            }
        }
        if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) return
        val n = builder(CH_ALERT)
            .setSmallIcon(R.drawable.ic_notify)
            .setContentTitle(title)
            .setContentText(best.name.ifEmpty { "Fest installierter Blitzer (OpenStreetMap)" })
            .setContentIntent(openApp())
            .setOnlyAlertOnce(!first)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_NAVIGATION)
            .build()
        if (first) nm.cancel(ID_ALERT) // neuer Blitzer: erneut mit Ton/Vibration melden
        nm.notify(ID_ALERT, n)
    }
}
