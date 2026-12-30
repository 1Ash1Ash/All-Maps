package app.umsicht

import android.app.ActivityManager
import android.app.Application
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.util.concurrent.CancellationException
import java.util.concurrent.Executors
import java.util.concurrent.TimeoutException

/** Startet vor allem anderen: Ab hier landet jeder Absturz im Fehlerprotokoll. */
class App : Application() {
    override fun onCreate() { super.onCreate(); Faults.start(this) }
}

/**
 * Fehlerprotokoll der Android-Seite: Abstürze, abgefangene Ausnahmen, eingefrorene App, abgestürzte Kartenansicht.
 * Steht in einer kleinen Datei im privaten Speicher der App, die Oberfläche übernimmt sie ins gemeinsame Protokoll (errlog.js, addNative) und bereinigt sie dort.
 */
object Faults {
    private const val MAX_FILE = 128 * 1024L
    private const val PER_RUN = 60          // höchstens so viele abgefangene Fehler je Lauf festhalten
    private var dir: File? = null
    private var file: File? = null
    private val seen = HashMap<String, Long>()
    private val writer = Executors.newSingleThreadExecutor()
    private val lock = Any()

    fun start(app: Application) {
        val name = if (Build.VERSION.SDK_INT >= 28) Application.getProcessName() else try { File("/proc/self/cmdline").readText().trim('\u0000', ' ') } catch (e: Exception) { "" }
        val viewer = ':' in name
        dir = File(app.filesDir, "faults"); file = File(dir, if (viewer) "viewer.log" else "main.log")
        val before = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            try { write("Absturz", "${text(e)} (Thread ${t.name.takeWhile { it.isLetter() }})", trace(e)) } catch (x: Throwable) { /* der Absturz geht vor */ }
            before?.uncaughtException(t, e)
        }
        if (!viewer) writer.execute { try { exits(app) } catch (e: Exception) { note(e) } }
    }

    /** In jedem catch aufrufen: Was die App abfängt und weglässt, steht so trotzdem im Protokoll. */
    fun note(e: Throwable) {
        // Abgebrochen oder kein Netz ist kein Fehler; ausgefallene Datenquellen hält die Oberfläche je Dienst fest (net.js)
        if (e is CancellationException || e is InterruptedException || e is SocketException || e is SocketTimeoutException || e is UnknownHostException || e is TimeoutException) return
        // Android lässt einen Dienst gerade nicht starten (Bildschirm aus, App nicht zu sehen): Absage, kein Programmfehler
        val refused = Build.VERSION.SDK_INT >= 31 && e is android.app.ServiceStartNotAllowedException
        val own = !refused && (e is NullPointerException || e is IllegalStateException || (e is IllegalArgumentException && e !is NumberFormatException) || e is IndexOutOfBoundsException ||
            e is ClassCastException || e is NoSuchElementException || e is ConcurrentModificationException || e is ArithmeticException || e is UnsupportedOperationException || e is LinkageError)
        val s = trace(e)
        synchronized(seen) {
            val key = e.javaClass.name + s.substringBefore(" < "); val now = System.currentTimeMillis()
            if (now - (seen[key] ?: 0L) < 60_000 || (seen.size >= PER_RUN && key !in seen)) return
            seen[key] = now
        }
        val m = text(e); writer.execute { write(if (own) "Intern" else if (e is OutOfMemoryError) "Speicher" else "Meldung", m, s) }
    }

    /** Eigene Feststellung, z. B. „Kartenansicht abgestürzt“. */
    fun say(kind: String, text: String) = writer.execute { write(kind, text, "") }

    /** Noch nicht übernommene Einträge als JSON-Liste; sie bleiben liegen, bis done() bestätigt, dass sie angekommen sind. */
    fun take(): String = synchronized(lock) {
        val d = dir ?: return "[]"; val out = File(d, "taken")
        for (n in listOf("main.log", "viewer.log")) { val f = File(d, n); if (f.length() > 0) { out.appendBytes(f.readBytes()); f.delete() } }
        val a = JSONArray(); if (out.exists()) out.forEachLine { l -> try { a.put(JSONObject(l)) } catch (e: Exception) { /* halbe Zeile nach einem Absturz */ } }
        a.toString()
    }
    /** „Alle Daten löschen“ */
    fun clear() { synchronized(lock) { dir?.listFiles()?.forEach { it.delete() } } }
    fun done() { synchronized(lock) { dir?.let { File(it, "taken").delete() } } }

    private fun write(kind: String, text: String, stack: String, at: Long = System.currentTimeMillis()) {
        synchronized(lock) {
            val f = file ?: return
            if (f.length() > MAX_FILE) f.delete()
            f.parentFile?.mkdirs()
            f.appendText(JSONObject().put("k", kind).put("m", text.take(500)).put("s", stack.take(1500)).put("t", at).toString() + "\n")
        }
    }

    private fun text(e: Throwable): String { val c = generateSequence(e.cause) { it.cause }.take(5).lastOrNull(); return "${e.javaClass.simpleName}: ${e.message ?: "ohne Text"}" + if (c != null) ", Ursache ${c.javaClass.simpleName}: ${c.message ?: "ohne Text"}" else "" }

    /** „Klasse.funktion@Datei.kt:Zeile < …“: die zwei obersten Stellen und danach nur noch die der App. */
    private fun trace(e: Throwable): String {
        val root = generateSequence(e) { it.cause }.take(6).last()
        return root.stackTrace.filterIndexed { i, x -> i < 2 || x.className.startsWith("app.umsicht") }.take(7).joinToString(" < ") { "${it.className.substringAfterLast('.')}.${it.methodName}@${it.fileName ?: "?"}:${it.lineNumber}" }
    }

    /** Warum Android die App beendet hat: eingefroren (ANR), Absturz in fremdem Maschinencode, kein Speicher. Java-Abstürze stehen schon im Protokoll. */
    private fun exits(app: Context) {
        if (Build.VERSION.SDK_INT < 30) return
        val p = app.getSharedPreferences("faults", Context.MODE_PRIVATE); val last = p.getLong("exits", -1L)
        val list = app.getSystemService(ActivityManager::class.java)?.getHistoricalProcessExitReasons(app.packageName, 0, 12).orEmpty()
        p.edit().putLong("exits", list.maxOfOrNull { it.timestamp } ?: maxOf(last, 0L)).apply()
        if (last < 0) return   // erster Start mit Protokoll: Älteres gehört zu früheren Versionen
        for (x in list.filter { it.timestamp > last }) when (x.reason) {
            ApplicationExitInfo.REASON_ANR -> write("Absturz", "App reagierte nicht mehr (ANR)", mainThread(x), x.timestamp)
            ApplicationExitInfo.REASON_CRASH_NATIVE -> write("Absturz", "Absturz im Maschinencode: ${x.description ?: "ohne Text"}", "", x.timestamp)
            ApplicationExitInfo.REASON_INITIALIZATION_FAILURE -> write("Absturz", "App ließ sich nicht starten: ${x.description ?: "ohne Text"}", "", x.timestamp)
            ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> write("Absturz", "Android hat die App wegen zu hoher Last beendet: ${x.description ?: "ohne Text"}", "", x.timestamp)
            ApplicationExitInfo.REASON_LOW_MEMORY -> if (x.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND_SERVICE) write("Speicher", "Android hat die App im Vordergrund wegen Speichermangel beendet (${x.pss / 1024} MB)", "", x.timestamp)
        }
    }
    /** Woran der Hauptthread hing, aus dem Bericht von Android. */
    @androidx.annotation.RequiresApi(30)
    private fun mainThread(x: ApplicationExitInfo): String = try {
        x.traceInputStream?.bufferedReader()?.useLines { all ->
            all.take(20_000).dropWhile { !it.startsWith("\"main\"") }.drop(1).takeWhile { it.isNotBlank() }.map { it.trim() }.filter { it.startsWith("at ") || it.startsWith("native: ") }.take(10)
                .joinToString(" < ") { it.removePrefix("at ").take(110) }
        } ?: ""
    } catch (e: Exception) { "" }
}
