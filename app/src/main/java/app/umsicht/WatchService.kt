package app.umsicht

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * Beobachtungskreise im Hintergrund: Dieser Dienst hält die App mit einer dauerhaften
 * Benachrichtigung am Leben, damit die Prüfung der Kreise (in der Oberfläche) weiterläuft,
 * während die App nicht sichtbar ist. Er selbst lädt nichts und speichert nichts.
 */
class WatchService : Service() {

    companion object {
        const val CH_SERVICE = "watch_service"
        const val CH_EVENTS = "watch_events"
        private const val ID_SERVICE = 1
        private var nextId = 100
        private var me: WatchService? = null
        private var wanted = false

        fun start(ctx: Context, text: String) { wanted = true; ctx.startForegroundService(Intent(ctx, WatchService::class.java).putExtra("text", text.take(200))) }
        /** Läuft der Dienst gerade erst an, beendet er sich danach selbst (ihn vorher zu stoppen, wertet Android als Absturz) */
        fun stop(ctx: Context) { wanted = false; if (me != null) ctx.stopService(Intent(ctx, WatchService::class.java)) }

        fun channels(ctx: Context) {
            if (Build.VERSION.SDK_INT < 26) return
            val nm = ctx.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel(CH_SERVICE, "Beobachtung läuft", NotificationManager.IMPORTANCE_MIN))
            nm.createNotificationChannel(NotificationChannel(CH_EVENTS, "Ereignisse in Beobachtungskreisen", NotificationManager.IMPORTANCE_DEFAULT))
        }

        private fun openApp(ctx: Context): PendingIntent = PendingIntent.getActivity(
            ctx, 0, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

        @Suppress("DEPRECATION")
        private fun builder(ctx: Context, ch: String): Notification.Builder =
            if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, ch) else Notification.Builder(ctx)

        /** Einzelnes Ereignis als Benachrichtigung zeigen. */
        fun notify(ctx: Context, title: String, text: String) {
            channels(ctx)
            val nm = ctx.getSystemService(NotificationManager::class.java)
            if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) return
            val n = builder(ctx, CH_EVENTS)
                .setSmallIcon(R.drawable.ic_notify)
                .setContentTitle(title.take(120))
                .setContentText(text.take(400))
                .setStyle(Notification.BigTextStyle().bigText(text.take(1000)))
                .setContentIntent(openApp(ctx))
                .setAutoCancel(true)
                .build()
            nm.notify(nextId++.also { if (nextId > 10_000) nextId = 100 }, n)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null
    override fun onDestroy() { if (me === this) me = null; super.onDestroy() }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        channels(this)
        val text = intent?.getStringExtra("text")?.take(200) ?: "Beobachtungskreise werden geprüft"
        val n = builder(this, CH_SERVICE)
            .setSmallIcon(R.drawable.ic_notify)
            .setContentTitle("All-Maps beobachtet")
            .setContentText(text)
            .setContentIntent(openApp(this))
            .setOngoing(true)
            .build()
        me = this
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(ID_SERVICE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            else startForeground(ID_SERVICE, n)
        } catch (e: Exception) { Faults.note(e); stopSelf(); return START_NOT_STICKY }   // App inzwischen nicht mehr zu sehen
        if (!wanted) stopSelf()
        return START_NOT_STICKY // ohne laufende Oberfläche gäbe es nichts zu prüfen
    }
}
