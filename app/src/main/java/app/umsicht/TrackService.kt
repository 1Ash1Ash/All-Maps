package app.umsicht

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorManager
import android.hardware.TriggerEvent
import android.hardware.TriggerEventListener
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
import java.util.concurrent.Executors
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/**
 * Zeichnet den eigenen Verlauf auf (Track.kt), auch bei ausgeschaltetem Bildschirm; läuft nur, solange der Nutzer es eingeschaltet hat, mit dauerhafter Benachrichtigung.
 * Unterwegs ortet er im gewählten Takt. Wer drei Minuten am selben Fleck ist (oder keinen Empfang hat), wird nur noch alle fünf, später alle 15 Minuten geortet;
 * der Bewegungsmelder des Handys weckt den Dienst wieder. Sendet nichts.
 */
class TrackService : Service(), LocationListener {

    companion object {
        private const val CH = "track"
        private const val ID = 9
        private const val ID_PAUSED = 10
        private const val STILL_MS = 180_000L
        private const val STILL_M = 40f
        private const val LONG_MS = 1_800_000L
        @Volatile private var me: TrackService? = null
        val running get() = me != null
        /** Beginn der laufenden Aufzeichnung (ms), 0 = läuft nicht */
        @Volatile var since = 0L
            private set
        fun changed() { me?.let { s -> s.main.post { s.pace = 0; s.setPace() } } }
        /** Läuft der Dienst gerade erst an, beendet er sich danach selbst (ihn vorher zu stoppen, wertet Android als Absturz) */
        fun end(c: Context) { if (me != null) c.stopService(Intent(c, TrackService::class.java)) }
        /** Noch nicht Gespeichertes jetzt schreiben (bevor die Oberfläche liest); wartet kurz darauf */
        fun flushNow() { val s = me ?: return; try { s.io.submit { s.save() }.get(5, java.util.concurrent.TimeUnit.SECONDS) } catch (e: Exception) { Faults.note(e) } }

        private fun channel(c: Context) = c.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CH, "Eigener Verlauf", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false); lockscreenVisibility = Notification.VISIBILITY_SECRET })
        private fun openApp(c: Context): PendingIntent = PendingIntent.getActivity(c, ID,
            Intent(c, MainActivity::class.java).putExtra("open", "track").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        fun paused(c: Context) {
            channel(c); c.getSystemService(NotificationManager::class.java).notify(ID_PAUSED, Notification.Builder(c, CH).setSmallIcon(R.drawable.ic_notify).setVisibility(Notification.VISIBILITY_SECRET)
                .setContentTitle("Verlauf wird nicht aufgezeichnet").setContentText("Antippen, um weiter aufzuzeichnen").setContentIntent(openApp(c)).setAutoCancel(true).build())
        }
        /** Takt beim Bewegen: Abstand der Ortungen in ms, Mindestweg zwischen zwei Punkten in m */
        fun rate(pace: String) = when (pace) { "fine" -> 2_000L to 5f; "low" -> 45_000L to 40f; else -> 5_000L to 12f }

        /**
         * Lohnt sich dieser Punkt? ms seit dem letzten gespeicherten, m Abstand dazu, acc Genauigkeit in m, step Mindestweg. Im Stehen reicht alle fünf Minuten einer,
         * unterwegs mindestens jede Minute; Ungenaues zählt nur, wenn länger nichts Besseres kam.
         */
        fun worth(ms: Long, m: Float, acc: Float, step: Float, still: Boolean) =
            if (acc > 100) ms >= 180_000 && (m > acc || ms >= 600_000) else (m >= step && m > acc * 0.6f) || ms >= (if (still) 300_000 else 60_000)
    }

    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private val buffer = ArrayList<Pair<Long, String>>()     // Zeit (ms) und Eintrag, noch nicht gespeichert
    private var lm: LocationManager? = null
    private var wake: PowerManager.WakeLock? = null
    private var pace = 0L
    private var still = false
    private var anchor: Location? = null
    private var anchorAt = 0L                    // seit wann am selben Fleck
    private var heardAt = 0L                     // letzte brauchbare Ortung
    private var gpsAt = 0L
    private var guardAt = 0L                     // wann der Wecker (guard) zuletzt gestellt wurde
    private var long = false                     // steht schon über eine halbe Stunde
    private var last: Location? = null           // zuletzt gespeicherter Punkt
    private var savedAt = 0L
    private var tidied = ""
    private var ended = false

    private val sensors by lazy { getSystemService(SensorManager::class.java) }
    private val motion: Sensor? by lazy { sensors?.getDefaultSensor(Sensor.TYPE_SIGNIFICANT_MOTION) }
    private val moved = object : TriggerEventListener() { override fun onTrigger(e: TriggerEvent?) { main.post { if (still) awake() } } }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun note(): Notification {
        val stop = PendingIntent.getService(this, 9, Intent(this, TrackService::class.java).setAction("stop"), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        return Notification.Builder(this, CH).setSmallIcon(R.drawable.ic_notify).setContentTitle("Dein Verlauf wird aufgezeichnet").setContentText("Nur auf diesem Handy, verschlüsselt")
            .setContentIntent(openApp(this)).setOngoing(true).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_SECRET).addAction(Notification.Action.Builder(null, "Beenden", stop).build()).build()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Läuft schon: Ein zweites startForeground aus dem Hintergrund lehnen neuere Android-Versionen ab
        if (me === this && intent?.action == "rest") { rest.run(); return START_STICKY }
        if (intent?.action == "rest") { stopSelf(); return START_NOT_STICKY }
        // „Beenden“ in der Benachrichtigung: zuerst merken, damit es auch dann gilt, wenn Android hier etwas ablehnt
        if (intent?.action == "stop") { Track.prefs(this).edit().putBoolean("on", false).apply(); quit(); stopSelf(); return START_NOT_STICKY }
        channel(this)
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID, note(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION) else startForeground(ID, note())
        } catch (e: Exception) { Faults.note(e); if (me === this) return START_STICKY; if (Track.wanted(this)) paused(this); stopSelf(); return START_NOT_STICKY }   // Android erlaubt den Neustart aus dem Hintergrund nicht
        if (!Track.wanted(this) || !CamWarnService.hasLocationPermission(this)) { quit(); stopSelf(); return START_NOT_STICKY }
        getSystemService(NotificationManager::class.java).cancel(ID_PAUSED)
        if (me == null) {
            me = this; val now = System.currentTimeMillis(); since = now; lm = getSystemService(LocationManager::class.java)
            wake = getSystemService(PowerManager::class.java)?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "allmaps:track")?.apply { setReferenceCounted(false) }
            add(now, "s${now / 1000}"); awake()
        }
        return START_STICKY
    }

    private fun quit() {
        if (ended) return; ended = true; val was = me === this; if (was) { me = null; since = 0 }
        main.removeCallbacksAndMessages(null)
        try { lm?.removeUpdates(this); motion?.let { sensors?.cancelTriggerSensor(moved, it) }; alarms?.cancel(wecker); if (wake?.isHeld == true) wake?.release() } catch (e: Exception) { Faults.note(e) }
        if (was) { val now = System.currentTimeMillis(); add(now, "e${now / 1000}") }
        try { io.submit { save() }.get(3, java.util.concurrent.TimeUnit.SECONDS) } catch (e: Exception) { Faults.note(e) }
        io.shutdown()
    }
    override fun onDestroy() { quit(); super.onDestroy() }

    private val alarms by lazy { getSystemService(AlarmManager::class.java) }
    private val wecker by lazy { PendingIntent.getService(this, 10, Intent(this, TrackService::class.java).setAction("rest"), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT) }
    /** rest() auch dann aufrufen, wenn das Handy schläft: Handler zählen dort nicht weiter, und ohne Empfang (drinnen, Tunnel) weckt auch keine Ortung */
    private fun guard(ms: Long) { guardAt = SystemClock.elapsedRealtime(); try { alarms?.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, guardAt + ms, wecker) } catch (e: Exception) { Faults.note(e) } }

    /** In Bewegung (oder gerade gestartet): voller Takt. Kommt drei Minuten lang keine Ortung, sind wir wohl drinnen – das prüft rest() */
    private fun awake() {
        still = false; long = false; anchor = null; val now = SystemClock.elapsedRealtime(); anchorAt = now; heardAt = now; setPace()
        try { wake?.acquire(STILL_MS + 20_000) } catch (e: Exception) { Faults.note(e) }
        main.removeCallbacks(rest); main.postDelayed(rest, STILL_MS + 5_000); guard(STILL_MS + 30_000)
    }
    private val rest = object : Runnable { override fun run() {
        val now = SystemClock.elapsedRealtime(); if (ended) return
        if (still) { if (!long && now - anchorAt > LONG_MS) { long = true; setPace() }; return }
        main.removeCallbacks(this); if (now - heardAt > STILL_MS) calm() else main.postDelayed(this, STILL_MS + 5_000 - (now - heardAt))
    } }
    /** Steht: selten orten, Bewegungsmelder scharf stellen */
    private fun calm() {
        still = true; setPace(); main.removeCallbacks(rest); guard(LONG_MS + 60_000); if (!io.isShutdown) io.execute { save() }
        try { motion?.let { sensors?.requestTriggerSensor(moved, it) }; if (wake?.isHeld == true) wake?.release() } catch (e: Exception) { Faults.note(e) }
    }

    @SuppressLint("MissingPermission")
    private fun setPace() {
        val m = lm ?: return; val ms = if (still) (if (motion == null) 120_000L else if (long) 900_000L else 300_000L) else rate(Track.pace(this)).first
        if (ms == pace) return; pace = ms
        try {
            val have = m.allProviders
            if (LocationManager.GPS_PROVIDER in have) m.requestLocationUpdates(LocationManager.GPS_PROVIDER, ms, 0f, this, Looper.getMainLooper())
            if (LocationManager.NETWORK_PROVIDER in have) m.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, if (still) minOf(ms, 300_000L) else maxOf(20_000L, ms), 0f, this, Looper.getMainLooper())
        } catch (e: Exception) { Faults.note(e); if (e is SecurityException) stopSelf() }   // Berechtigung entzogen
    }

    override fun onLocationChanged(loc: Location) {
        if (ended || (loc.latitude == 0.0 && loc.longitude == 0.0)) return
        val now = SystemClock.elapsedRealtime(); val gps = loc.provider == LocationManager.GPS_PROVIDER; val acc = if (loc.hasAccuracy()) loc.accuracy else 50f
        if (acc > 1000 || SystemClock.elapsedRealtimeNanos() - loc.elapsedRealtimeNanos > 120_000_000_000L) return   // zu ungenau oder von vorhin
        if (gps) gpsAt = now else if (now - gpsAt < maxOf(20_000L, pace * 2)) return   // die Netz-Ortung füllt nur Lücken des GPS
        if (acc <= 100) { heardAt = now; if (!still && now - guardAt > 60_000) guard(STILL_MS + 30_000) }
        // Am selben Fleck? Ungenaue Ortungen dürfen weiter daneben liegen
        val a = anchor; val far = a == null || a.distanceTo(loc) > maxOf(STILL_M, acc, a.accuracy) * (if (still && !gps) 2.5f else 1f) || (loc.hasSpeed() && loc.speed > 2.5f && acc < 40)
        if (far) { if (still && acc <= 100) awake(); if (!still) { anchor = loc; anchorAt = now } }
        else if (!still && now - anchorAt > STILL_MS) calm()
        val l = last; val (_, step) = rate(Track.pace(this))
        if (l != null && !worth(loc.time - l.time, l.distanceTo(loc), acc, step, still)) return
        if (l != null && loc.time <= l.time) return
        last = loc
        // Uhrzeit der Ortung; GPS-Empfänger mit falschem Datum (Wochenüberlauf) korrigiert die Uhr des Handys
        val t = System.currentTimeMillis().let { sys -> if (Math.abs(loc.time - sys) < 600_000) loc.time else sys }
        add(t, "p${t / 1000},${(loc.latitude * 1e6).roundToLong()},${(loc.longitude * 1e6).roundToLong()},${acc.roundToInt()},${if (loc.hasSpeed()) (loc.speed * 10).roundToInt().toString() else ""}")
    }

    private fun add(t: Long, x: String) {
        val full: Boolean; synchronized(buffer) { buffer.add(t to x); full = buffer.size >= 20 }
        if (!io.isShutdown && (full || still || SystemClock.elapsedRealtime() - savedAt > 60_000)) { savedAt = SystemClock.elapsedRealtime(); io.execute { save() } }
    }
    private fun save() {
        val list = synchronized(buffer) { ArrayList(buffer).also { buffer.clear() } }; if (list.isEmpty()) return
        try {
            for ((day, xs) in list.groupBy { Track.dayOf(it.first) }) Track.write(this, day, xs.map { it.second })
            val today = Track.dayOf(System.currentTimeMillis()); if (today != tidied) { tidied = today; Track.tidy(this) }
        } catch (e: Exception) {
            Faults.note(e); synchronized(buffer) { if (buffer.size < 5_000) buffer.addAll(0, list) }   // z. B. Speicher voll: nächster Versuch beim nächsten Punkt
        }
    }

    @Deprecated("alte Android-Versionen") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
    override fun onProviderEnabled(provider: String) {}
    override fun onProviderDisabled(provider: String) {}
}
