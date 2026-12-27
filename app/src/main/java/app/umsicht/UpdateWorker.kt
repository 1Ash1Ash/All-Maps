package app.umsicht

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Sucht im festgelegten Abstand (auch wenn die App geschlossen ist) nach einer neuen Version
 * und meldet sie per Benachrichtigung – je Version nur einmal. Installiert wird nur in der App.
 */
class UpdateWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {

    companion object {
        private const val WORK = "update-check"
        private const val PREFS = "update"
        private const val CH = "updates"
        private const val REPO = "1Ash1Ash/All-Maps"

        /** hours = 0 schaltet die automatische Suche aus. Token bleibt nur in den privaten App-Daten. */
        fun schedule(ctx: Context, hours: Int, token: String) {
            val t = token.trim().takeIf { it.length <= 300 && it.all { c -> c in '!'..'~' } } ?: ""
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("token", t).putInt("hours", hours).apply()
            val wm = WorkManager.getInstance(ctx)
            if (hours <= 0) { wm.cancelUniqueWork(WORK); return }
            val req = PeriodicWorkRequestBuilder<UpdateWorker>(hours.toLong().coerceIn(1, 168), TimeUnit.HOURS)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setInitialDelay(hours.toLong().coerceIn(1, 168), TimeUnit.HOURS)
                .build()
            wm.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.UPDATE, req)
        }

        private const val NOTE = 50
        private const val QUIET_MS = 12 * 3600_000L   // danach gilt die Zielführung als beendet, auch wenn die App unterwegs abgestürzt ist

        /** Zielführung läuft: keine Benachrichtigung über Updates, eine schon vorhandene weg (kommt danach wieder) */
        fun quiet(ctx: Context, on: Boolean) {
            val e = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong("quiet", if (on) System.currentTimeMillis() else 0L)
            if (on) try {
                val nm = ctx.getSystemService(NotificationManager::class.java)
                if (nm.activeNotifications.any { it.id == NOTE }) { nm.cancel(NOTE); e.remove("notified") }
            } catch (x: Exception) { Faults.note(x); /* dann bleibt sie eben stehen */ }
            e.apply()
        }

        fun isQuiet(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong("quiet", 0L).let { it > 0 && kotlin.math.abs(System.currentTimeMillis() - it) < QUIET_MS }

        private val client by lazy { OkHttpClient.Builder().callTimeout(30, TimeUnit.SECONDS).build() }

        fun latestIn(log: String, beta: Boolean): String {
            var best = ""
            for (m in Regex("^##\\s+v?([0-9]+(?:\\.[0-9]+){0,3})\\b(.*)$", RegexOption.MULTILINE).findAll(log)) {
                if (!beta && m.groupValues[2].contains("(beta)", true)) continue
                if (best.isEmpty() || newer(m.groupValues[1], best)) best = m.groupValues[1]
            }
            return best
        }

        fun newer(a: String, b: String): Boolean {
            val pa = a.split('.').map { it.toIntOrNull() ?: 0 }
            val pb = b.split('.').map { it.toIntOrNull() ?: 0 }
            for (i in 0 until maxOf(pa.size, pb.size)) {
                val d = (pa.getOrElse(i) { 0 }) - (pb.getOrElse(i) { 0 })
                if (d != 0) return d > 0
            }
            return false
        }
    }

    override suspend fun doWork(): Result {
        if (isQuiet(applicationContext)) return Result.retry()   // unterwegs weder suchen noch melden; gleich nach der Fahrt wieder
        val prefs = applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val token = prefs.getString("token", "") ?: ""
        val beta = prefs.getBoolean("beta", false)
        val b = Request.Builder().url("https://api.github.com/repos/$REPO/releases?per_page=30")
            .header("Accept", "application/vnd.github+json").header("User-Agent", "All-Maps-Updater")
        if (token.isNotEmpty()) b.header("Authorization", "Bearer $token")
        val latest = try {
            client.newCall(b.build()).execute().use { r ->
                if (r.code == 403 || r.code == 429) return@use latestFromLog(beta)   // Abruflimit der API (im Mobilfunk teilen sich viele eine Adresse)
                if (!r.isSuccessful) return if (r.code >= 500) Result.retry() else Result.success()
                val body = r.body?.string()?.take(4_000_000) ?: return Result.success()
                // neueste passende Version; Beta = Titel enthält „Beta“ (nur mit eingeschalteten Betas)
                val arr = org.json.JSONArray(body)
                var best = ""
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    if (o.optBoolean("draft") || o.optBoolean("prerelease")) continue
                    if (!beta && Regex("\\bbeta\\b", RegexOption.IGNORE_CASE).containsMatchIn(o.optString("name"))) continue
                    val v = o.optString("tag_name").removePrefix("v")
                    if (!Regex("^[0-9]+(\\.[0-9]+){0,3}$").matches(v)) continue
                    if (best.isEmpty() || newer(v, best)) best = v
                }
                best
            }
        } catch (e: Exception) { Faults.note(e); return Result.retry() }
        if (!Regex("^[0-9]+(\\.[0-9]+){0,3}$").matches(latest)) return Result.success()
        if (!newer(latest, BuildConfig.VERSION_NAME)) return Result.success()
        if (prefs.getString("notified", "") == latest) return Result.success()
        if (isQuiet(applicationContext)) return Result.retry()
        if (notifyUpdate(latest)) prefs.edit().putString("notified", latest).apply()
        return Result.success()
    }

    /** Ersatzweg ohne Abruflimit: Überschriften „## 1.58 – … (Beta)“ im Änderungsprotokoll */
    private fun latestFromLog(beta: Boolean): String =
        client.newCall(Request.Builder().url("https://raw.githubusercontent.com/$REPO/main/CHANGELOG.md").header("User-Agent", "All-Maps-Updater").build()).execute().use { r ->
            if (r.isSuccessful) latestIn(r.body?.string() ?: "", beta) else ""
        }

    @Suppress("DEPRECATION")
    private fun notifyUpdate(version: String): Boolean {
        val ctx = applicationContext
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(NotificationChannel(CH, "App-Updates", NotificationManager.IMPORTANCE_DEFAULT))
        if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) return false
        val open = PendingIntent.getActivity(ctx, 1, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val n = (if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, CH) else Notification.Builder(ctx))
            .setSmallIcon(R.drawable.ic_notify)
            .setContentTitle("All-Maps $version ist verfügbar")
            .setContentText("Antippen, um das Update zu installieren. Deine Daten bleiben erhalten.")
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        nm.notify(NOTE, n)
        return true
    }
}
