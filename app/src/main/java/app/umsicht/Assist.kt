package app.umsicht

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue

/**
 * Zugriff für Assistenten-Apps auf demselben Handy (Early Access): wer darf was, und die Aufträge an die Karte.
 * Jede fremde App wird beim ersten Versuch abgelehnt und nur vorgemerkt; erlauben kann sie allein der Nutzer in All-Maps.
 * Eine Freigabe gilt für Paketname und Signatur: Eine andere App mit demselben Namen bekommt nichts. Alles bleibt auf dem Gerät.
 */
internal object Assist {
    /** Freigaben, einzeln schaltbar: suchen und planen, Karte bedienen, Standort und eigene Orte (anfangs aus) */
    val RIGHTS = listOf("search", "map", "place")
    private const val PREFS = "assist"
    private const val KEEP_MS = 7 * 86_400_000L
    private const val PER_MIN = 20
    private const val PER_DAY = 400

    // ---------------------------------------------------------------- Freigaben
    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun apps(ctx: Context) = try { JSONObject(prefs(ctx).getString("apps", "{}") ?: "{}") } catch (e: Exception) { Faults.note(e); JSONObject() }
    private fun save(ctx: Context, a: JSONObject) = prefs(ctx).edit().putString("apps", a.toString()).apply()
    fun on(ctx: Context) = prefs(ctx).getBoolean("on", true)

    /** SHA-256 der Signaturen einer App; "" = nicht lesbar (dann gibt es keinen Zugriff) */
    private fun sign(ctx: Context, pkg: String): String = try {
        val pm = ctx.packageManager
        @Suppress("DEPRECATION", "PackageManagerGetSignatures")
        val certs = if (Build.VERSION.SDK_INT >= 28) pm.getPackageInfo(pkg, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo?.apkContentsSigners else pm.getPackageInfo(pkg, PackageManager.GET_SIGNATURES).signatures
        certs.orEmpty().map { c -> MessageDigest.getInstance("SHA-256").digest(c.toByteArray()).joinToString("") { "%02x".format(it) } }.sorted().joinToString(",")
    } catch (e: Exception) { Faults.note(e); "" }

    private fun label(ctx: Context, pkg: String): String = try {
        val pm = ctx.packageManager
        pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString().map { if (it.isISOControl() || Character.getType(it) == Character.FORMAT.toInt()) ' ' else it }.joinToString("").trim().take(40).ifEmpty { pkg }
    } catch (e: Exception) { Faults.note(e); pkg }

    /** Eintrag zur anfragenden App; unbekannt oder anders signiert: vormerken. state: "wait" | "ok" | "no" */
    @Synchronized fun entry(ctx: Context, pkg: String): JSONObject? {
        val s = sign(ctx, pkg); if (s.isEmpty()) return null
        val all = apps(ctx); val now = System.currentTimeMillis(); val old = all.optJSONObject(pkg); val same = old?.optString("sign") == s
        val e = if (same) old!! else JSONObject().put("sign", s).put("state", "wait").put("first", now).put("changed", old != null)
            .put("rights", JSONObject().put("search", true).put("map", true).put("place", false))
        val waits = e.optString("state") == "wait"
        // Nicht bei jedem Aufruf schreiben: der Zeitpunkt zählt nur auf die Minute, bei wartenden Apps genau (das Fenster erscheint dann wieder)
        if (!same || waits || now - e.optLong("last") > 60_000) {
            if (old == null && all.length() >= 30) return null
            all.put(pkg, e.put("name", label(ctx, pkg)).put("last", now)); save(ctx, all)
        }
        if (waits) signal()
        return e
    }
    fun may(e: JSONObject, right: String) = e.optString("state") == "ok" && e.optJSONObject("rights")?.optBoolean(right) == true

    /** Für die Einstellungen: { on, apps: [{ pkg, name, state, rights, first, last, changed }], log: [{ t, pkg, tool, text }] } */
    @Synchronized fun state(ctx: Context): String {
        val a = apps(ctx)
        val list = JSONArray(); a.keys().asSequence().toList().sortedByDescending { a.optJSONObject(it)?.optLong("last") ?: 0 }.forEach { k -> a.optJSONObject(k)?.let { e -> e.remove("sign"); list.put(e.put("pkg", k)) } }
        return JSONObject().put("on", on(ctx)).put("apps", list).put("log", log(ctx)).toString()
    }
    @Synchronized fun set(ctx: Context, pkg: String, state: String, rights: String) {
        val a = apps(ctx); val e = a.optJSONObject(pkg) ?: return
        if (state in setOf("wait", "ok", "no")) e.put("state", state).put("changed", false)
        val r = try { JSONObject(rights) } catch (x: Exception) { Faults.note(x); JSONObject() }
        val have = e.optJSONObject("rights") ?: JSONObject(); RIGHTS.forEach { if (r.has(it)) have.put(it, r.optBoolean(it)) }
        save(ctx, a.put(pkg, e.put("rights", have)))
        if (state != "ok") drop(pkg)
    }
    @Synchronized fun remove(ctx: Context, pkg: String) {
        val a = apps(ctx); a.remove(pkg); save(ctx, a); drop(pkg)
        val l = log(ctx); val keep = JSONArray(); for (i in 0 until l.length()) l.optJSONObject(i)?.let { if (it.optString("pkg") != pkg) keep.put(it) }
        prefs(ctx).edit().putString("log", keep.toString()).apply()
    }
    fun enable(ctx: Context, on: Boolean) { prefs(ctx).edit().putBoolean("on", on).apply(); if (!on) { tasks.values.forEach { it.done("") }; tasks.clear(); queue.clear() } }
    @Synchronized fun clear(ctx: Context) { prefs(ctx).edit().clear().apply(); tasks.clear(); queue.clear() }

    /** Verlauf der letzten sieben Tage, neueste zuerst */
    private fun log(ctx: Context): JSONArray {
        val l = try { JSONArray(prefs(ctx).getString("log", "[]")) } catch (e: Exception) { Faults.note(e); JSONArray() }; val out = JSONArray(); val from = System.currentTimeMillis() - KEEP_MS
        for (i in 0 until l.length()) l.optJSONObject(i)?.let { if (it.optLong("t") > from && out.length() < 60) out.put(it) }
        return out
    }
    @Synchronized fun note(ctx: Context, pkg: String, tool: String, text: String) {
        val out = JSONArray().put(JSONObject().put("t", System.currentTimeMillis()).put("pkg", pkg).put("tool", tool).put("text", text.take(80)))
        val old = log(ctx); for (i in 0 until minOf(59, old.length())) out.put(old.get(i))
        prefs(ctx).edit().putString("log", out.toString()).apply()
    }

    // Die Kartendienste sind gemeinnützig: Eine App, die sich in einer Schleife verfängt, darf sie nicht überrennen
    private val recent = HashMap<String, ArrayDeque<Long>>()
    @Synchronized fun allowance(ctx: Context, pkg: String): Boolean {
        val now = System.currentTimeMillis(); val q = recent.getOrPut(pkg) { ArrayDeque() }
        while (q.isNotEmpty() && (now - q.first() > 60_000 || q.first() > now)) q.removeFirst()
        val day = now / 86_400_000; val p = prefs(ctx); val n = if (p.getLong("day", 0) == day) p.getInt("count", 0) else 0
        if (q.size >= PER_MIN || n >= PER_DAY) return false
        q.addLast(now); p.edit().putLong("day", day).putInt("count", n + 1).apply()
        return true
    }

    // ---------------------------------------------------------------- Aufträge an die Karte
    class Task(val id: String, val pkg: String, val name: String, val tool: String, val args: String, val env: String) {
        val t = System.currentTimeMillis()
        val answer = CompletableFuture<String>()
        fun done(s: String) { answer.complete(s) }
        fun json(): String = JSONObject().put("id", id).put("name", name).put("tool", tool).put("args", args).put("env", env).toString()
    }
    /** Die geöffnete Karte (MainActivity) */
    interface Screen { val shown: Boolean; fun poke() }
    @Volatile var screen: Screen? = null
    private val tasks = ConcurrentHashMap<String, Task>()
    private val queue = ConcurrentLinkedQueue<Task>()
    private fun signal() { screen?.poke() }
    private fun drop(pkg: String) { queue.removeIf { it.pkg == pkg }; tasks.values.removeIf { t -> (t.pkg == pkg).also { if (it) t.done("") } } }

    fun task(pkg: String, name: String, tool: String, args: String, env: String): Task {
        val now = System.currentTimeMillis(); tasks.values.removeIf { now - it.t > 180_000 }
        val id = ByteArray(16).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
        return Task(id, pkg, name, tool, args, env).also { tasks[id] = it }
    }
    fun of(pkg: String, id: String): Task? = tasks[id]?.takeIf { it.pkg == pkg }
    /** Der Karte geben */
    fun give(t: Task) { queue.add(t); signal() }
    /** All-Maps wurde mit diesem Auftrag geöffnet (nur einmal gültig, höchstens zwei Minuten alt) */
    fun redeem(id: String) { val t = tasks[id] ?: return; if (System.currentTimeMillis() - t.t < 120_000 && !t.answer.isDone && t !in queue) queue.add(t); signal() }
    /** Nächster Auftrag für die Karte; "" = keiner */
    fun next(): String = queue.poll()?.json() ?: ""
    fun done(id: String, json: String) { tasks[id]?.done(json) }

    /** Öffnet All-Maps; die Assistenten-App muss das auslösen, weil nur eine sichtbare App eine andere öffnen darf */
    fun opener(ctx: Context, id: String): PendingIntent = PendingIntent.getActivity(ctx, id.hashCode(),
        Intent(ctx, MainActivity::class.java).setAction("assist").putExtra("assist", id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
}
