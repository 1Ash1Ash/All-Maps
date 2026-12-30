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
import android.media.AudioAttributes
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import org.json.JSONArray
import kotlin.math.max
import kotlin.math.min

/**
 * Ausstiegs-Wecker für eine laufende Reise mit Bus & Bahn: meldet sich etwa eine Minute vor jedem Halt, an dem man
 * aussteigen muss – auch bei ausgeschaltetem Bildschirm. Maßgeblich ist der Standort (Verspätungen sind damit
 * berücksichtigt); ohne Empfang, z. B. im Tunnel, die zuletzt bekannte Ankunftszeit. Es wird nichts gesendet
 * oder gespeichert; nach dem letzten Halt beendet sich der Dienst selbst.
 */
class ExitAlarmService : Service(), LocationListener {

    companion object {
        const val CH_RUN = "exitalarm_run"
        const val CH_ALERT = "exitalarm_alert"
        const val CH_QUIET = "exitalarm_quiet"
        private const val ID_RUN = 4
        private const val ID_ALERT = 5
        private const val LEAD_S = 75.0            // so viele Sekunden vor der Ankunft
        private const val NEAR_M = 350.0           // so nah immer, egal wie langsam
        private const val MAX_RINGS = 3
        private const val AFTER_MS = 3 * 3600_000L // so lange nach der geplanten Ankunft spätestens Schluss

        /** Halte, vor denen schon geweckt wurde (auch wenn die Oberfläche danach neue Zeiten schickt) */
        private val done = HashSet<String>()
        private var me: ExitAlarmService? = null
        /** "" = aus, "on" = läuft, "off" = in der Benachrichtigung ausgeschaltet, "done" = letzter Halt erreicht */
        @Volatile var state = ""

        private var wanted = false
        private var last: Intent? = null           // letzter Auftrag, für again()

        /** Einschalten bzw. neue Zeiten übergeben (nur aus der sichtbaren App) */
        fun start(ctx: Context, plan: String, say: Boolean) {
            wanted = true
            val i = Intent(ctx, ExitAlarmService::class.java).putExtra("plan", plan.take(50_000)).putExtra("say", say); last = i
            ctx.startForegroundService(i)
        }
        /** App ist wieder zu sehen: neu anmelden (siehe MainActivity.renewServices) */
        fun again(ctx: Context) { if (wanted && state != "off" && state != "done") last?.let { ctx.startForegroundService(it) } }
        /** Reise beendet oder Wecker in der App ausgeschaltet. Läuft der Dienst gerade erst an, beendet er sich danach selbst
         *  (ihn vorher zu stoppen, wertet Android als Absturz). */
        fun stop(ctx: Context) {
            wanted = false; last = null; done.clear(); state = ""
            if (me != null) ctx.stopService(Intent(ctx, ExitAlarmService::class.java))
        }
        /** App geöffnet oder angetippt: Wecker gilt als bemerkt */
        fun seen() { me?.let { if (it.ringing != null) it.quiet() } }

        /** Ortungs-Abstand in ms, wenn der Wecker frühestens in left Sekunden klingeln muss */
        fun paceFor(left: Double) = if (left > 600) 30_000L else if (left > 180) 10_000L else 2000L

        fun channels(ctx: Context) {
            val nm = ctx.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel(CH_RUN, "Ausstiegs-Wecker läuft", NotificationManager.IMPORTANCE_LOW))
            nm.createNotificationChannel(NotificationChannel(CH_ALERT, "Ausstiegs-Wecker", NotificationManager.IMPORTANCE_HIGH).apply {
                enableVibration(false)   // vibriert wird selbst: länger und mehrmals
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            })
            nm.createNotificationChannel(NotificationChannel(CH_QUIET, "Ausstiegs-Wecker (Ton aus)", NotificationManager.IMPORTANCE_HIGH).apply {
                enableVibration(false); setSound(null, null); lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            })
        }
    }

    /** Halt zum Aussteigen: at = Ankunft, from = Abfahrt der Fahrt (vorher wird nicht geweckt) */
    private class Exit(val id: String, val name: String, val lat: Double, val lon: Double, val at: Long, val from: Long, val line: String, val next: String, val talk: String)

    private val main = Handler(Looper.getMainLooper())
    private var lm: LocationManager? = null
    private var wake: PowerManager.WakeLock? = null
    private var exits: List<Exit> = emptyList()
    private var say = true
    private var last: Location? = null
    private var lastAt = 0L
    private var speed = 0.0
    private var rings = 0
    private var ringing: Exit? = null
    private var runText = ""
    private val tick = object : Runnable { override fun run() { check(); main.postDelayed(this, 5000) } }
    private val ring = Runnable { ringAgain() }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun openApp(): PendingIntent = PendingIntent.getActivity(this, 0,
        Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    private fun action(code: Int, name: String): PendingIntent = PendingIntent.getService(this, code,
        Intent(this, ExitAlarmService::class.java).setAction(name), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    private fun runNotification(text: String): Notification = Notification.Builder(this, CH_RUN)
        .setSmallIcon(R.drawable.ic_notify).setContentTitle("Ausstiegs-Wecker an").setContentText(text)
        .setContentIntent(openApp()).setOngoing(true).setOnlyAlertOnce(true)
        .addAction(Notification.Action.Builder(null, "Ausschalten", action(1, "stop")).build()).build()

    private fun setRunText(text: String) {
        if (text == runText) return
        runText = text
        getSystemService(NotificationManager::class.java).notify(ID_RUN, runNotification(text))
    }

    private fun parse(json: String): List<Exit> = try {
        val a = JSONArray(json.take(50_000))
        (0 until min(a.length(), 20)).mapNotNull { i ->
            val o = a.optJSONObject(i) ?: return@mapNotNull null
            val lat = o.optDouble("lat"); val lon = o.optDouble("lon"); val at = o.optLong("at")
            if (lat.isNaN() || lon.isNaN() || at <= 0) null
            else Exit(o.optString("id").take(200), o.optString("name").take(100), lat, lon, at, o.optLong("from"), o.optString("line").take(40), o.optString("next").take(160), o.optString("say").take(300))
        }
    } catch (e: Exception) { Faults.note(e); emptyList() }

    @SuppressLint("MissingPermission", "WakelockTimeout")
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "ack") { quiet(); return START_NOT_STICKY }
        if (intent?.action == "stop") { state = "off"; stopSelf(); return START_NOT_STICKY }
        me = this
        channels(this)
        exits = parse(intent?.getStringExtra("plan") ?: "")
        say = intent?.getBooleanExtra("say", true) ?: true
        runText = describe()
        try {
            val n = runNotification(runText)
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID_RUN, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION) else startForeground(ID_RUN, n)
        } catch (e: Exception) { Faults.note(e); stopSelf(); return START_NOT_STICKY }   // z. B. ohne Standort-Freigabe
        if (!wanted) { stopSelf(); return START_NOT_STICKY }
        if (open().isEmpty() && ringing == null) { finish(); return START_NOT_STICKY }
        state = "on"
        if (say) Voice.prepare(this)
        // Der Prozessor darf bis zum letzten Halt nicht einschlafen, sonst käme der Wecker im Tunnel zu spät
        val until = (exits.maxOfOrNull { it.at } ?: 0L) + AFTER_MS - System.currentTimeMillis()
        if (wake == null) wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "allmaps:exit").apply { setReferenceCounted(false) }
        wake?.acquire(until.coerceIn(60_000L, 24 * 3600_000L))
        if (lm == null) {
            lm = getSystemService(LocationManager::class.java)
            main.postDelayed(tick, 5000)
        }
        check()
        return START_NOT_STICKY
    }

    private fun finish() { state = "done"; stopSelf() }

    private var pace = 0L

    /** GPS nur so oft wie nötig: weit vor dem Ausstieg selten, erst in den letzten Minuten alle 2 s. Auf langen Fahrten spart das viel Akku */
    @SuppressLint("MissingPermission")
    private fun setPace(now: Long) {
        val m = lm ?: return
        val left = open().firstOrNull { now < it.at + 10 * 60_000 || it === exits.lastOrNull() }?.let { untilAlarm(it, last, now - lastAt, speed, now) } ?: 0.0
        val ms = paceFor(left)
        if (ms == pace) return
        pace = ms
        try {
            m.requestLocationUpdates(LocationManager.GPS_PROVIDER, ms, 0f, this, Looper.getMainLooper())
            if (m.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) m.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, maxOf(5000L, ms), 0f, this, Looper.getMainLooper())
        } catch (e: Exception) { Faults.note(e); /* dann nur nach Uhrzeit */ }
    }

    /** Sekunden, bis der Wecker frühestens klingeln muss: vorsichtig geschätzt aus Entfernung (schneller als bisher) und Fahrplan */
    private fun untilAlarm(e: Exit, p: Location?, age: Long, v: Double, now: Long): Double {
        val wait = (e.from - 60_000 - now) / 1000.0          // vor der Abfahrt wird nie geweckt
        val plan = (e.at - now) / 1000.0 - LEAD_S
        if (p == null || age > 120_000) return max(wait, plan / 2)
        val d = FloatArray(1).also { Location.distanceBetween(p.latitude, p.longitude, e.lat, e.lon, it) }[0].toDouble()
        return max(wait, d / max(v * 1.5, 25.0) - LEAD_S)
    }

    override fun onDestroy() {
        if (me === this) me = null
        if (state == "on") state = ""
        main.removeCallbacksAndMessages(null)
        try { lm?.removeUpdates(this) } catch (e: Exception) { Faults.note(e); /* egal */ }
        lm = null
        try { vibrator()?.cancel() } catch (e: Exception) { Faults.note(e); /* egal */ }
        try { if (wake?.isHeld == true) wake?.release() } catch (e: Exception) { Faults.note(e); /* schon abgelaufen */ }
        super.onDestroy()
    }

    override fun onLocationChanged(loc: Location) {
        val now = System.currentTimeMillis()
        val net = loc.provider == LocationManager.NETWORK_PROVIDER
        if (loc.hasAccuracy() && loc.accuracy > (if (net) 250f else 120f)) return
        if (net && now - lastAt < 15_000) return       // GPS ist genauer
        val p = last
        val v = when {
            loc.hasSpeed() && !net -> loc.speed.toDouble()
            p != null && now - lastAt in 1500..60_000 -> p.distanceTo(loc) / ((now - lastAt) / 1000.0)
            else -> speed
        }
        speed = if (p == null) v else speed * 0.6 + v * 0.4
        last = loc; lastAt = now
        check()
    }

    @Deprecated("alte Android-Versionen") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
    override fun onProviderEnabled(provider: String) {}
    override fun onProviderDisabled(provider: String) {}

    private fun open() = exits.filter { it.id !in done }
    private fun describe(): String = ringing?.let { "Gleich aussteigen: ${it.name}" } ?: open().firstOrNull()?.let { "Weckt vor ${it.name}" + (if (it.line.isNotEmpty()) " (${it.line})" else "") } ?: "Reise zu Ende"

    private fun check() {
        val now = System.currentTimeMillis()
        setPace(now)
        val list = open()
        if (list.isEmpty()) { if (ringing == null) finish(); return }
        if (now > list.last().at + AFTER_MS) { finish(); return }
        // Nur Fahrten, die schon laufen. Meist eine; ist ein früherer Ausstieg nie erreicht worden (z. B. zu Fuß umgangen),
        // darf er den nächsten nicht blockieren
        val e = list.filter { now >= it.from - 60_000 }.firstOrNull { near(it, now) }
        if (e == null) { setRunText(describe()); return }
        for (x in list) { done.add(x.id); if (x === e) break }
        alarm(e)
    }

    private fun near(e: Exit, now: Long): Boolean {
        val p = last
        val fresh = p != null && now - lastAt < max(45_000L, pace * 3)
        if (!fresh || p == null) return now >= e.at - (LEAD_S * 1000).toLong()   // kein Empfang: nach der letzten bekannten Ankunftszeit
        val d = FloatArray(1).also { Location.distanceBetween(p.latitude, p.longitude, e.lat, e.lon, it) }[0].toDouble()
        return d < NEAR_M || (speed > 3 && d / max(speed, 4.0) <= LEAD_S)
    }

    private fun alarm(e: Exit) {
        ringing = e; rings = 0
        main.removeCallbacks(ring)
        ringAgain()
        setRunText(describe())
    }

    private fun ringAgain() {
        val e = ringing ?: return
        if (rings >= MAX_RINGS) { ringing = null; if (open().isEmpty()) finish() else setRunText(describe()); return }
        rings++
        val fx = VibrationEffect.createWaveform(longArrayOf(0, 700, 250, 700, 250, 1100), -1)
        try {
            @Suppress("DEPRECATION")
            vibrator()?.vibrate(fx, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
        } catch (x: Exception) { Faults.note(x); /* kein Vibrationsmotor */ }
        if (rings == 1) {
            getSystemService(NotificationManager::class.java).notify(ID_ALERT, Notification.Builder(this, if (say) CH_ALERT else CH_QUIET)
                .setSmallIcon(R.drawable.ic_notify).setContentTitle("Gleich aussteigen: ${e.name}")
                .setContentText(e.next.ifEmpty { "Nächster Halt" }).setStyle(Notification.BigTextStyle().bigText(e.next.ifEmpty { "Nächster Halt" }))
                .setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(openApp()).setAutoCancel(true).setDeleteIntent(action(2, "ack"))
                .addAction(Notification.Action.Builder(null, "OK", action(2, "ack")).build()).build())
            if (say) Voice.say(this, e.talk.ifEmpty { "Gleich aussteigen: ${e.name}. ${e.next}" }, true, "exit")   // talk: der Satz in der Sprache der Ansagen
        }
        main.postDelayed(ring, 12_000)
    }

    /** Wecker bestätigt: nicht weiter vibrieren */
    private fun quiet() {
        ringing = null; main.removeCallbacks(ring)
        try { vibrator()?.cancel() } catch (e: Exception) { Faults.note(e); /* egal */ }
        getSystemService(NotificationManager::class.java).cancel(ID_ALERT)
        if (open().isEmpty()) finish() else setRunText(describe())
    }

    @Suppress("DEPRECATION")
    private fun vibrator(): Vibrator? = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
}
