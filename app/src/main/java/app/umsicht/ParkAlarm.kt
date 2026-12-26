package app.umsicht

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Parkzeit-Erinnerung: eine Benachrichtigung einige Minuten vor Ablauf und eine bei Ablauf. Gestellt über den Wecker des
 * Geräts, funktioniert also auch bei geschlossener App und nach einem Neustart. Gespeichert werden nur die Uhrzeit
 * und, falls eingetragen, Ebene und Stellplatz.
 */
object ParkAlarm {
    const val CH = "park"
    private const val ID = 7
    private const val PREFS = "park"
    const val WARN = "app.umsicht.PARK_WARN"
    const val END = "app.umsicht.PARK_END"
    private const val LATE_MS = 3 * 3600_000L   // war das Handy aus: bis so lange nach Ablauf noch melden

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun pending(ctx: Context, action: String): PendingIntent = PendingIntent.getBroadcast(ctx, 0,
        Intent(ctx, ParkReceiver::class.java).setAction(action), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    private fun openApp(ctx: Context): PendingIntent = PendingIntent.getActivity(ctx, ID,
        Intent(ctx, MainActivity::class.java).putExtra("open", "park").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    /** Parkzeit bis until (ms), Erinnerung lead Minuten vorher; until <= jetzt schaltet aus. spot = „Ebene U2 · Platz 143“ */
    fun set(ctx: Context, until: Long, lead: Int, spot: String = "") {
        if (until <= System.currentTimeMillis()) { clear(ctx); return }
        val p = prefs(ctx)
        // Dieselbe Zeit noch einmal (App-Start): schon Gemeldetes nicht wiederholen
        if (p.getLong("until", 0) != until || p.getInt("lead", 0) != lead) {
            p.edit().putLong("until", until).putInt("lead", lead.coerceIn(0, 240)).putBoolean("warned", false).apply()
            ctx.getSystemService(NotificationManager::class.java).cancel(ID)
        }
        p.edit().putString("spot", spot.take(150)).apply()
        arm(ctx)
    }

    private fun spot(ctx: Context) = prefs(ctx).getString("spot", "").orEmpty().let { if (it.isBlank()) "" else " $it." }

    fun clear(ctx: Context) {
        val had = prefs(ctx).getLong("until", 0) > 0
        prefs(ctx).edit().clear().apply()
        val am = ctx.getSystemService(AlarmManager::class.java)
        am.cancel(pending(ctx, WARN)); am.cancel(pending(ctx, END))
        if (had) ctx.getSystemService(NotificationManager::class.java).cancel(ID)
    }

    /** Wecker (neu) stellen; Verpasstes gleich melden */
    fun arm(ctx: Context) {
        val p = prefs(ctx); val until = p.getLong("until", 0); if (until <= 0) return
        val now = System.currentTimeMillis()
        if (until <= now) { if (now - until < LATE_MS) ended(ctx) else p.edit().clear().apply(); return }
        val at = until - p.getInt("lead", 10) * 60_000L
        // Beim Stellen schon zu spät für die Vorwarnung: dann nur bei Ablauf
        if (at > now) alarm(ctx, at, WARN) else ctx.getSystemService(AlarmManager::class.java).cancel(pending(ctx, WARN))
        alarm(ctx, until, END)
    }

    // Als „Wecker“ gestellt: Nur der kommt auch bei schlafendem Gerät auf die Minute
    private fun alarm(ctx: Context, at: Long, action: String) {
        val am = ctx.getSystemService(AlarmManager::class.java); val pi = pending(ctx, action)
        try {
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) { am.setAlarmClock(AlarmManager.AlarmClockInfo(at, openApp(ctx)), pi); return }
        } catch (e: SecurityException) { Faults.note(e); /* genaue Wecker verboten: ungefähr */ }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    }

    fun onAlarm(ctx: Context, action: String) {
        val p = prefs(ctx); val until = p.getLong("until", 0); if (until <= 0) return   // inzwischen gelöscht
        val now = System.currentTimeMillis()
        if (action == END || now >= until) { if (now >= until - 30_000) ended(ctx) else arm(ctx); return }
        if (p.getBoolean("warned", false) || now < until - p.getInt("lead", 10) * 60_000L - 30_000) return
        p.edit().putBoolean("warned", true).apply()
        val min = ((until - now) / 60_000.0).let { Math.max(1, Math.round(it).toInt()) }
        notify(ctx, "Parkzeit läuft in $min min ab", "Bis ${time(until)} Uhr.${spot(ctx)} Antippen: Weg zum Auto")
    }

    private fun ended(ctx: Context) {
        val until = prefs(ctx).getLong("until", 0); val at = spot(ctx)
        prefs(ctx).edit().clear().apply()
        ctx.getSystemService(AlarmManager::class.java).cancel(pending(ctx, WARN))
        notify(ctx, "Parkzeit abgelaufen", "Seit ${time(until)} Uhr.$at Antippen: Weg zum Auto")
    }

    private fun time(t: Long) = SimpleDateFormat("HH:mm", Locale.GERMANY).format(Date(t))

    private fun notify(ctx: Context, title: String, text: String) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CH, "Parkzeit", NotificationManager.IMPORTANCE_HIGH).apply { enableVibration(true); lockscreenVisibility = Notification.VISIBILITY_PUBLIC })
        nm.notify(ID, Notification.Builder(ctx, CH).setSmallIcon(R.drawable.ic_notify).setContentTitle(title).setContentText(text)
            .setCategory(Notification.CATEGORY_REMINDER).setVisibility(Notification.VISIBILITY_PUBLIC).setContentIntent(openApp(ctx)).setAutoCancel(true).build())
    }
}

/** Wecker klingelt; nach Neustart des Geräts oder Update der App den Wecker neu stellen */
class ParkReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        when (intent.action) {
            ParkAlarm.WARN, ParkAlarm.END -> ParkAlarm.onAlarm(ctx, intent.action!!)
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED, "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" -> {
                ParkAlarm.arm(ctx); if (intent.action != "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED") Track.rebooted(ctx)
            }
        }
    }
}
