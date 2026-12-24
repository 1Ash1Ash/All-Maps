// Zugriff auf All-Maps aus einer anderen App (Early Access). Diese eine Datei in das eigene Projekt kopieren, die package-Zeile anpassen.
// Anleitung: ASSISTENT.md. Im AndroidManifest.xml der eigenen App muss stehen:
//   <queries><package android:name="app.umsicht" /></queries>
package de.beispiel.assistent

import android.app.ActivityOptions
import android.app.PendingIntent
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Bundle

/** Alle Aufrufe warten auf die Antwort: nie im Haupt-Thread benutzen (z. B. withContext(Dispatchers.IO)). */
class AllMaps(private val context: Context) {
    class Answer(b: Bundle?) {
        /** ok, not_allowed, denied, off, right_missing, open_app, waiting, busy, limit, error oder not_installed */
        val status: String = b?.getString("status") ?: "not_installed"
        val ok get() = status == "ok"
        /** Erklärung auf Deutsch, wenn status nicht ok ist. Kann der Assistent so vorlesen */
        val message: String = b?.getString("message") ?: if (b == null) "All-Maps ab Version 1.65 ist nicht installiert." else ""
        /** Ergebnis als JSON-Text: bei tools() eine Liste, bei run() ein Objekt */
        val result: String = b?.getString("result") ?: ""
        /** Quellenangabe der Kartendaten; anzeigen, wenn Ergebnisse angezeigt werden */
        val source: String = b?.getString("source") ?: ""
        /** Erlaubte Bereiche bei status(): search, map, place */
        val rights: List<String> = b?.getStringArray("rights")?.toList() ?: emptyList()
        internal val open: PendingIntent? = b?.let { if (Build.VERSION.SDK_INT >= 33) it.getParcelable("open", PendingIntent::class.java) else @Suppress("DEPRECATION") it.getParcelable("open") }
        internal val ticket: String = b?.getString("ticket") ?: ""
        /** Kann open() All-Maps öffnen? Bei not_allowed erscheint dort die Frage nach der Freigabe */
        val canOpen get() = open != null
    }

    /** Darf diese App All-Maps benutzen? Der erste Aufruf meldet sie an und wird immer mit not_allowed beantwortet */
    fun status() = call("status")

    /** Liste der erlaubten Werkzeuge für das Sprachmodell. format: "openai" (function calling), "mcp" (inputSchema) oder "" (parameters) */
    fun tools(format: String = "openai") = call("tools", format)

    /**
     * Werkzeug ausführen, args wie vom Sprachmodell geliefert (JSON-Objekt als Text).
     * lat/lon: eigener Standort, falls die Assistenten-App ihn schon kennt. openMap: All-Maps öffnen, wenn das Werkzeug die Karte braucht.
     */
    fun run(tool: String, args: String = "{}", lat: Double? = null, lon: Double? = null, openMap: Boolean = true): Answer {
        val extras = Bundle().apply { putString("args", args); if (lat != null && lon != null) { putDouble("lat", lat); putDouble("lon", lon) } }
        var a = call("run", tool, extras)
        if (a.status == "open_app" && openMap && open(a)) a = call("result", a.ticket)
        for (i in 1..2) if (a.status == "waiting") a = call("result", a.ticket)
        return a
    }

    /** All-Maps öffnen. Geht nur, solange die eigene App sichtbar ist oder „Über anderen Apps einblenden“ erlaubt ist */
    fun open(a: Answer): Boolean = try {
        val o = if (Build.VERSION.SDK_INT >= 34) ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED).toBundle() else null
        if (a.open == null) false else { a.open.send(context, 0, null, null, null, null, o); true }
    } catch (e: PendingIntent.CanceledException) { false }

    private fun call(method: String, arg: String? = null, extras: Bundle? = null) =
        Answer(try { context.contentResolver.call(Uri.parse("content://app.umsicht.assist"), method, arg, extras) } catch (e: Exception) { null })
}
