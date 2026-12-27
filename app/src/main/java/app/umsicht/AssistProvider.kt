package app.umsicht

import android.annotation.SuppressLint
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.net.Uri
import android.os.Binder
import android.os.Bundle
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit

/**
 * Schnittstelle für Assistenten-Apps (Early Access), beschrieben in docs/ASSISTENT.md. Aufruf aus einer anderen App:
 *   contentResolver.call(Uri.parse("content://app.umsicht.assist"), "status" | "tools" | "run" | "result", arg, extras)
 * Android nennt uns verlässlich, wer anruft. Ohne Freigabe in All-Maps gibt es nur die Auskunft, dass sie fehlt.
 * Kein Netzwerk-Port: Von außerhalb des Handys ist nichts erreichbar.
 */
class AssistProvider : ContentProvider() {
    private val slots = Semaphore(3)   // höchstens drei Aufrufe gleichzeitig
    private val list: List<JSONObject> by lazy {
        val a = JSONArray(context!!.assets.open("www/assist/tools.json").bufferedReader().use { it.readText() }); (0 until a.length()).map { a.getJSONObject(it) }
    }

    override fun onCreate() = true

    override fun call(method: String, arg: String?, extras: Bundle?): Bundle {
        val ctx = context ?: return answer("error", "All-Maps ist nicht bereit")
        val pkg = try { callingPackage } catch (e: SecurityException) { Faults.note(e); null } ?: return answer("error", "Aufrufende App nicht erkennbar")
        // Fremde Angaben: nur Text und Zahlen lesen, begrenzt; alles andere wird nie ausgepackt
        val args = try { extras?.getString("args") ?: "{}" } catch (e: Exception) { Faults.note(e); "{}" }
        val lat = try { extras?.getDouble("lat", Double.NaN) ?: Double.NaN } catch (e: Exception) { Faults.note(e); Double.NaN }
        val lon = try { extras?.getDouble("lon", Double.NaN) ?: Double.NaN } catch (e: Exception) { Faults.note(e); Double.NaN }
        val me = Binder.clearCallingIdentity()
        try {
            if (!Assist.on(ctx)) return answer("off", "Der Zugriff für andere Apps ist in All-Maps ausgeschaltet (Einstellungen, Assistenten-Apps).")
            val e = Assist.entry(ctx, pkg) ?: return answer("error", "Aufrufende App nicht erkennbar")
            when (e.optString("state")) {
                "ok" -> Unit
                "no" -> return answer("denied", "Der Nutzer hat den Zugriff abgelehnt. Ändern kann er das in All-Maps unter Einstellungen, Assistenten-Apps.")
                else -> return answer("not_allowed", "Noch nicht erlaubt. Öffne All-Maps und erlaube dieser App dort den Zugriff, dann noch einmal versuchen.").apply { putParcelable("open", Assist.opener(ctx, "ask")) }
            }
            return when (method) {
                "status" -> answer("ok").apply { putString("version", BuildConfig.VERSION_NAME); putInt("api", 1); putStringArray("rights", Assist.RIGHTS.filter { Assist.may(e, it) }.toTypedArray()) }
                "tools" -> answer("ok").apply { putString("result", tools(e, arg)) }
                "run" -> run(ctx, pkg, e, arg.orEmpty(), args, lat, lon)
                "result" -> result(pkg, arg.orEmpty())
                else -> answer("error", "Unbekannter Aufruf „${method.take(20)}“. Es gibt status, tools, run und result.")
            }
        } catch (e: Exception) { Faults.note(e); return answer("error", "Fehler in All-Maps: ${e.javaClass.simpleName}") } finally { Binder.restoreCallingIdentity(me) }
    }

    private fun answer(status: String, message: String = "") = Bundle().apply { putString("status", status); if (message.isNotEmpty()) putString("message", message) }

    /** Nur die erlaubten Werkzeuge; form: "mcp" (inputSchema), "openai" (function) oder leer (parameters) */
    private fun tools(e: JSONObject, form: String?): String {
        val out = JSONArray()
        for (t in list) if (Assist.may(e, t.getString("right"))) {
            val o = JSONObject().put("name", t.getString("name")).put("description", t.getString("description")).put(if (form == "mcp") "inputSchema" else "parameters", t.getJSONObject("parameters"))
            out.put(if (form == "openai") JSONObject().put("type", "function").put("function", o) else o)
        }
        return out.toString()
    }

    private fun run(ctx: Context, pkg: String, e: JSONObject, tool: String, args: String, lat: Double, lon: Double): Bundle {
        val t = list.find { it.getString("name") == tool } ?: return answer("error", "Dieses Werkzeug gibt es nicht. Die Liste liefert der Aufruf tools.")
        if (!Assist.may(e, t.getString("right"))) return answer("right_missing", "Dafür fehlt die Freigabe „${mapOf("search" to "Suchen und planen", "map" to "Karte bedienen", "place" to "Standort und eigene Orte")[t.getString("right")]}“ in All-Maps (Einstellungen, Assistenten-Apps).")
        if (args.length > 4000) return answer("error", "Die Angaben sind zu lang.")
        val a = try { JSONObject(args) } catch (x: Exception) { Faults.note(x); return answer("error", "args ist kein gültiges JSON-Objekt.") }
        if (!slots.tryAcquire()) return answer("busy", "Es laufen schon drei Aufrufe. Bitte warten.")
        try {
            val how = t.getString("run")
            if (how != "live" && !Assist.allowance(ctx, pkg)) return answer("limit", "Zu viele Aufrufe. Bitte etwas warten.")
            Assist.note(ctx, pkg, tool, listOf("query", "category", "stop", "to", "place", "name", "layer", "mode").firstNotNullOfOrNull { k -> (a.opt(k) as? String)?.takeIf { it.isNotBlank() } }.orEmpty().replace(Regex("\\s+"), " "))
            val place = Assist.may(e, "place"); val env = JSONObject().put("place", place)
            // Position, die der Assistent selbst mitgibt; sonst mit Freigabe die von All-Maps
            if (lat in -90.0..90.0 && lon in -180.0..180.0) env.put("me", JSONObject().put("lat", lat).put("lon", lon).put("given", true))
            else if (place) last(ctx)?.let { env.put("me", it) }
            if (how == "engine") return finish(AssistEngine.run(ctx, tool, args, env.toString()))
            val s = Assist.screen; val name = e.optString("name")
            if (s != null && (s.shown || how == "live")) { val x = Assist.task(pkg, name, tool, args, env.toString()); Assist.give(x); return wait(x, 45) }
            if (tool == "stop_navigation") return finish("""{"ok":true,"data":{"stopped":false,"message":"Es läuft keine Zielführung."}}""")
            if (tool == "navigation_status") return finish("""{"ok":true,"data":{"running":false}}""")
            val x = Assist.task(pkg, name, tool, args, env.toString())
            return answer("open_app", "All-Maps muss dafür geöffnet werden.").apply { putString("ticket", x.id); putParcelable("open", Assist.opener(ctx, x.id)) }
        } finally { slots.release() }
    }

    /** Ergebnis eines Auftrags, für den All-Maps geöffnet wurde; wartet bis zu 20 Sekunden */
    private fun result(pkg: String, id: String): Bundle = Assist.of(pkg, id)?.let { wait(it, 20) } ?: answer("error", "Auftrag unbekannt oder abgelaufen.")

    private fun wait(t: Assist.Task, sec: Long): Bundle = try { finish(t.answer.get(sec, TimeUnit.SECONDS)) } catch (e: java.util.concurrent.TimeoutException) { Faults.note(e); answer("waiting", "Noch kein Ergebnis.").apply { putString("ticket", t.id) } }

    private fun finish(json: String): Bundle {
        val o = try { JSONObject(json) } catch (e: Exception) { Faults.note(e); return answer("error", "Kein Ergebnis von All-Maps.") }
        if (!o.optBoolean("ok")) return answer("error", o.optString("message").ifEmpty { "Das hat nicht geklappt." }).apply { o.optString("error").takeIf { it.isNotEmpty() }?.let { putString("code", it) } }
        val data = o.opt("data")?.toString() ?: "{}"
        // Android überträgt höchstens rund 1 MB zwischen Apps
        return if (data.length > 200_000) answer("error", "Das Ergebnis ist zu groß.") else answer("ok").apply { putString("result", data); o.optString("source").takeIf { it.isNotEmpty() }?.let { putString("source", it) } }
    }

    /** Letzter Standort, den Android uns gerade gibt (im Hintergrund meist keiner: Die Seite nimmt dann den zuletzt gespeicherten) */
    @SuppressLint("MissingPermission")
    private fun last(ctx: Context): JSONObject? {
        if (!CamWarnService.hasLocationPermission(ctx)) return null
        val lm = ctx.getSystemService(android.location.LocationManager::class.java) ?: return null
        val l = runCatching { lm.getProviders(true).mapNotNull { runCatching { lm.getLastKnownLocation(it) }.getOrNull() } }.getOrDefault(emptyList()).maxByOrNull { it.time } ?: return null
        return JSONObject().put("lat", l.latitude).put("lon", l.longitude).put("t", l.time).put("acc", if (l.hasAccuracy()) l.accuracy.toDouble() else 0.0)
    }

    // Keine Tabellen: Alles läuft über call()
    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? = null
    override fun getType(uri: Uri): String? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?) = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?) = 0
}
