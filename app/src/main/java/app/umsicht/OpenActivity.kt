package app.umsicht

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle

/**
 * Eingang für andere Apps: „In Karten öffnen“ (geo:, google.navigation:, Karten-Links), „Teilen“ mit einem Text und „Karten-App öffnen“ des Startbildschirms.
 * Reicht nur den Text weiter und ist sofort wieder weg. So bleibt es bei einer einzigen Karte, egal aus welcher App jemand kommt.
 * Der Text ist fremd: links.js wertet ihn nur aus, er wird nie als Adresse geladen oder ausgeführt.
 */
class OpenActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val text = try { textOf(intent) } catch (e: Exception) { Faults.note(e); "" }   // fremde Zusatzdaten können unlesbar sein
        val open = Intent(this, MainActivity::class.java).setAction("place").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        if (text.isNotBlank()) open.putExtra("place", text).putExtra("name", try { intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty().take(200) } catch (e: Exception) { Faults.note(e); "" })
        try { startActivity(open) } catch (e: Exception) { Faults.note(e); /* dann bleibt die andere App vorn */ }
        finish()
    }

    private fun textOf(i: Intent): String = when (i.action) {
        Intent.ACTION_VIEW -> i.dataString.orEmpty()
        Intent.ACTION_SEND -> i.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty().ifBlank { "-" }   // leer geteilt: die Karte sagt, dass kein Ort dabei ist
        else -> ""
    }.take(4000)

    companion object {
        private fun self(ctx: Context) = ComponentName(ctx, OpenActivity::class.java)

        /** Auswahl anderer Apps, ohne All-Maps selbst */
        fun chooser(ctx: Context, intent: Intent, title: String): Intent = Intent.createChooser(intent, title).putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, arrayOf(self(ctx)))

        /**
         * All-Maps öffnet einen Link nach draußen („In Karten-App“, „In OSM ansehen“) und kann ihn seit 1.66 selbst annehmen: Dann käme man im Kreis wieder hier an.
         * null = keine andere App dafür da
         */
        fun outside(ctx: Context, intent: Intent): Intent? {
            val pm = ctx.packageManager
            val all = pm.queryIntentActivities(intent, android.content.pm.PackageManager.MATCH_DEFAULT_ONLY)
            if (all.none { it.activityInfo.packageName == ctx.packageName }) return intent
            if (intent.scheme?.startsWith("http") == true) {   // Webseite: an den Browser, so wie ohne All-Maps
                intent.selector = Intent(Intent.ACTION_VIEW, Uri.fromParts("https", "", null)).addCategory(Intent.CATEGORY_BROWSABLE)
                return intent
            }
            val others = all.filter { it.activityInfo.packageName != ctx.packageName }
            if (others.isEmpty()) return null
            val usual = pm.resolveActivity(intent, android.content.pm.PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo
            if (usual != null && others.any { it.activityInfo.packageName == usual.packageName && it.activityInfo.name == usual.name }) return intent   // eine andere Karten-App ist fest eingestellt
            return if (others.size == 1) intent.setClassName(others[0].activityInfo.packageName, others[0].activityInfo.name)
            else chooser(ctx, intent, "In Karten-App öffnen").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }
}
