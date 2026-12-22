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
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Blitzerwarner im Hintergrund: Standort-Dienst mit dauerhafter Benachrichtigung. Liest selbst das GPS,
 * lädt fest installierte Blitzer aus OpenStreetMap (Overpass, sparsam) und warnt per Benachrichtigung,
 * wenn einer im Kegel vor dir liegt. Solange die App sichtbar ist, warnt die Oberfläche selbst – der
 * Dienst schweigt dann. Er speichert nichts und sendet den Standort nur als Kartenausschnitt an Overpass.
 */
class CamWarnService : Service(), LocationListener {

    companion object {
        const val CH_RUN = "camwarn_run"
        const val CH_ALERT = "camwarn_alert"
        private const val ID_RUN = 2
        private const val ID_ALERT = 3
        private const val UA = "All-Maps/1.55 (Android; private Nutzung)"
        /** Nur diese Overpass-Server (wie in der App wählbar) */
        private val SERVERS = listOf(
            "https://overpass-api.de/api/interpreter",
            "https://overpass.private.coffee/api/interpreter",
            "https://overpass.openstreetmap.fr/api/interpreter",
            "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
        )
        // automatische Ersatzserver (maps.mail.ru nur bei ausdrücklicher Wahl)
        private val FALLBACK = SERVERS.filter { !it.contains("mail.ru") }
        @Volatile var appVisible = true

        fun channels(ctx: Context) {
            if (Build.VERSION.SDK_INT < 26) return
            val nm = ctx.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel(CH_RUN, "Blitzerwarner läuft", NotificationManager.IMPORTANCE_LOW))
            nm.createNotificationChannel(NotificationChannel(CH_ALERT, "Blitzer-Warnungen", NotificationManager.IMPORTANCE_HIGH).apply {
                enableVibration(true); vibrationPattern = longArrayOf(0, 250, 120, 250)
            })
        }

        fun hasLocationPermission(ctx: Context) =
            ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
                ctx.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

        private fun distM(aLat: Double, aLon: Double, bLat: Double, bLon: Double): Double {
            val r = Math.PI / 180
            val x = (bLon - aLon) * r * cos((aLat + bLat) / 2 * r)
            val y = (bLat - aLat) * r
            return sqrt(x * x + y * y) * 6_371_000.0
        }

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
    private var range = 1000.0
    private var halfAngle = 30.0
    private var server = SERVERS[0]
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
            .setSmallIcon(R.mipmap.ic_launcher)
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
        if (intent?.action == "stop" || !hasLocationPermission(this)) { stopSelf(); return START_NOT_STICKY }
        range = (intent?.getIntExtra("range", 1000) ?: 1000).coerceIn(200, 5000).toDouble()
        halfAngle = (intent?.getIntExtra("angle", 60) ?: 60).coerceIn(20, 160) / 2.0
        intent?.getStringExtra("server")?.let { if (it in SERVERS) server = it }
        runText = "Sucht nach Blitzern vor dir"
        val n = runNotification(runText)
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID_RUN, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
            else startForeground(ID_RUN, n)
        } catch (e: Exception) { stopSelf(); return START_NOT_STICKY } // z. B. Start aus dem Hintergrund nicht erlaubt
        if (lm == null) {
            lm = getSystemService(LocationManager::class.java)
            try {
                lm?.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this, Looper.getMainLooper())
                if (lm?.isProviderEnabled(LocationManager.NETWORK_PROVIDER) == true)
                    lm?.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 5000L, 0f, this, Looper.getMainLooper())
            } catch (e: Exception) { stopSelf() }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        try { lm?.removeUpdates(this) } catch (e: Exception) { /* egal */ }
        lm = null
        io.shutdownNow()
        getSystemService(NotificationManager::class.java).cancel(ID_ALERT)
        super.onDestroy()
    }

    override fun onLocationChanged(loc: Location) {
        // Fahrtrichtung aus dem GPS (nur in Bewegung zuverlässig); kurz stehen bleiben behält die letzte Richtung
        if (loc.hasBearing() && loc.hasSpeed() && loc.speed > 1.5f) { heading = loc.bearing.toDouble(); headingAt = System.currentTimeMillis() }
        if (loc.provider == LocationManager.NETWORK_PROVIDER && loc.accuracy > 150) return
        maybeLoad(loc.latitude, loc.longitude)
        check(loc.latitude, loc.longitude)
    }

    @Deprecated("alte Android-Versionen") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
    override fun onProviderEnabled(provider: String) {}
    override fun onProviderDisabled(provider: String) {}

    private fun maybeLoad(lat: Double, lon: Double) {
        val now = System.currentTimeMillis()
        if (loading || now - lastTry < 60_000) return // Fair Use: höchstens ein Abruf pro Minute
        if (!loadedLat.isNaN() && distM(loadedLat, loadedLon, lat, lon) < 2500 && now - loadedAt < 30 * 60_000) return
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
                    } catch (e: Exception) { /* nächster Server */ }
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
            } catch (e: Exception) { /* nächster Versuch frühestens in einer Minute */ } finally { loading = false }
        }
    }

    private fun check(lat: Double, lon: Double) {
        val nm = getSystemService(NotificationManager::class.java)
        val now = System.currentTimeMillis()
        if (heading.isNaN() || now - headingAt > 60_000) {
            if (!appVisible) setRunText("Wartet auf Fahrtrichtung · ${cams.size} Blitzer in der Nähe bekannt")
            return
        }
        var best: Cam? = null
        var bestD = Double.MAX_VALUE
        for (c in cams) {
            val d = distM(lat, lon, c.lat, c.lon)
            if (d > range) { if (d > range * 1.5) warned.remove(c.id); continue }
            val diff = abs(((bearing(lat, lon, c.lat, c.lon) - heading) % 360 + 540) % 360 - 180)
            if (diff > halfAngle && d > 40) continue
            if (d < bestD) { bestD = d; best = c }
        }
        if (appVisible) { nm.cancel(ID_ALERT); return } // Oberfläche warnt selbst
        if (best == null) { nm.cancel(ID_ALERT); setRunText("Kein Blitzer vor dir · ${cams.size} in der Nähe bekannt"); return }
        val dist = if (bestD < 1000) "${(bestD / 10).toInt() * 10} m" else "%.1f km".format(java.util.Locale.GERMANY, bestD / 1000)
        val title = "Blitzer in $dist" + (if (best.maxspeed.isNotEmpty()) " · ${best.maxspeed} km/h" else "")
        setRunText(title)
        val first = !warned.containsKey(best.id)
        if (first) warned[best.id] = now
        if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) return
        val n = builder(CH_ALERT)
            .setSmallIcon(R.mipmap.ic_launcher)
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
