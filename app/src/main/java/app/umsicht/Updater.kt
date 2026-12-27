package app.umsicht

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException
import java.security.MessageDigest

/**
 * In-App-Update aus den GitHub-Releases.
 *
 * Sicherheit:
 *  - nur Downloads von GitHub (API-Asset-Adresse dieses Repositorys oder Release-Download-Link),
 *  - vor der Installation wird geprüft: gleicher Paketname, höhere Versionsnummer und
 *    derselbe Signaturschlüssel wie die installierte App. Eine fremde oder manipulierte APK
 *    wird abgelehnt (Android prüft die Signatur beim Installieren zusätzlich selbst).
 */
class Updater(private val activity: Activity, private val http: OkHttpClient, private val report: (String, String, String) -> Unit) {

    companion object {
        private const val REPO = "1Ash1Ash/All-Maps"
        private val ALLOWED = listOf(
            Regex("^https://api\\.github\\.com/repos/${Regex.escape(REPO)}/releases/assets/[0-9]{1,15}$", RegexOption.IGNORE_CASE),
            Regex("^https://github\\.com/${Regex.escape(REPO)}/releases/download/v[0-9.]{1,20}/[A-Za-z0-9._-]{1,80}\\.apk$", RegexOption.IGNORE_CASE),
        )
        private const val MAX_BYTES = 150L * 1024 * 1024
        @Volatile private var running = false
    }

    fun versionInfo(): Pair<Long, String> {
        val pi = activity.packageManager.getPackageInfo(activity.packageName, 0)
        return versionCode(pi) to (pi.versionName ?: "")
    }

    @Suppress("DEPRECATION")
    private fun versionCode(pi: PackageInfo): Long = if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else pi.versionCode.toLong()

    fun install(id: String, url: String, token: String) {
        if (ALLOWED.none { it.matches(url) }) { report(id, "error", "Ungültige Download-Adresse"); return }
        if (token.length > 300 || token.any { it.code < 33 || it.code > 126 }) { report(id, "error", "Ungültiger Token"); return }
        if (Build.VERSION.SDK_INT >= 26 && !activity.packageManager.canRequestPackageInstalls()) {
            report(id, "permission", "Bitte „Apps aus dieser Quelle zulassen“ für All-Maps erlauben und dann erneut auf Update tippen.")
            try {
                activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.packageName)))
            } catch (e: Exception) { Faults.note(e) }
            return
        }
        if (running) { report(id, "error", "Update läuft bereits"); return }
        running = true
        Thread {
            try {
                val dir = File(activity.cacheDir, "updates").apply { mkdirs() }
                dir.listFiles()?.forEach { it.delete() }
                val file = File(dir, "All-Maps-update.apk")
                // Verbindung unterwegs abgerissen (Funkloch, Wechsel WLAN/Mobilfunk): bis zu zweimal neu ansetzen
                var tries = 0
                while (true) {
                    try { download(id, url, token, file); break } catch (e: IOException) { Faults.note(e)
                        if (++tries > 2) throw e
                        report(id, "progress", "Verbindung unterbrochen, neuer Versuch …")
                        Thread.sleep(2000L * tries)
                    }
                }
                report(id, "progress", "Prüfe Datei …")
                val problem = verify(file)
                if (problem != null) { file.delete(); report(id, "error", problem); return@Thread }
                activity.runOnUiThread { launchInstaller(id, file) }
            } catch (e: IOException) { Faults.note(e)
                report(id, "error", "Download fehlgeschlagen: keine stabile Internetverbindung")
            } catch (e: Exception) { Faults.note(e)
                report(id, "error", "Download fehlgeschlagen: ${e.message ?: e.javaClass.simpleName}")
            } finally { running = false }
        }.start()
    }

    private fun download(id: String, url: String, token: String, file: File) {
        val b = Request.Builder().url(url).header("User-Agent", "All-Maps-Updater").header("Accept", "application/octet-stream")
        if (token.isNotEmpty() && url.startsWith("https://api.github.com/")) b.header("Authorization", "Bearer $token")
        http.newCall(b.build()).execute().use { res ->
            if (!res.isSuccessful) throw IllegalStateException("HTTP ${res.code}")
            // Nach Weiterleitungen darf die Datei nur von GitHub-Servern kommen
            val host = res.request.url.host
            if (!(host == "github.com" || host == "api.github.com" || host.endsWith(".githubusercontent.com")))
                throw IllegalStateException("unerwarteter Server $host")
            val body = res.body ?: throw IllegalStateException("leere Antwort")
            val total = body.contentLength()
            if (total > MAX_BYTES) throw IllegalStateException("Datei zu groß")
            var done = 0L
            var lastPct = -1
            body.byteStream().use { input ->
                file.outputStream().use { out ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        done += n
                        if (done > MAX_BYTES) throw IllegalStateException("Datei zu groß")
                        out.write(buf, 0, n)
                        if (total > 0) {
                            val pct = (done * 100 / total).toInt()
                            if (pct >= lastPct + 5) { lastPct = pct; report(id, "progress", "Lade … $pct %") }
                        }
                    }
                }
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun signers(pi: PackageInfo?): Set<String> {
        if (pi == null) return emptySet()
        val sigs = if (Build.VERSION.SDK_INT >= 28) {
            val si = pi.signingInfo ?: return emptySet()
            if (si.hasMultipleSigners()) si.apkContentsSigners else si.signingCertificateHistory
        } else pi.signatures
        return (sigs ?: emptyArray()).map { s ->
            MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }
        }.toSet()
    }

    @Suppress("DEPRECATION")
    private fun verify(file: File): String? {
        val pm = activity.packageManager
        val flag = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        val archive = pm.getPackageArchiveInfo(file.path, flag) ?: return "Die Datei ist keine gültige App."
        if (archive.packageName != activity.packageName) return "Die Datei gehört zu einer anderen App."
        val installed = pm.getPackageInfo(activity.packageName, flag)
        if (versionCode(archive) <= versionCode(installed)) return "Diese Version ist schon installiert (oder älter)."
        val a = signers(archive)
        val i = signers(installed)
        // Manche Android-Versionen liefern für APK-Dateien keine Signatur: dann prüft der System-Installer selbst
        // (er lehnt fremde Schlüssel ohnehin ab).
        if (a.isNotEmpty() && i.isNotEmpty() && a.none { it in i }) return "Die neue Version ist mit einem anderen Schlüssel signiert. " +
            "Das passiert einmalig beim Wechsel auf den festen Schlüssel: zuerst unter Einstellungen → Sicherung exportieren, " +
            "dann All-Maps deinstallieren, die APK neu von GitHub installieren und die Sicherung wiederherstellen."
        return null
    }

    private fun launchInstaller(id: String, file: File) {
        try {
            val uri = FileProvider.getUriForFile(activity, activity.packageName + ".updates", file)
            val i = Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.startActivity(i)
            report(id, "done", "Installation gestartet")
        } catch (e: Exception) { Faults.note(e)
            report(id, "error", "Installer konnte nicht gestartet werden: ${e.message}")
        }
    }
}
