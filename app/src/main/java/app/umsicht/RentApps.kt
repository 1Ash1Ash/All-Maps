package app.umsicht

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri

/**
 * Öffnet die App eines Leih-Anbieters (E-Scooter, Leihrad, Carsharing): mit dem Link zum Fahrzeug, wenn die App ihn kennt,
 * sonst ihre Startseite; nicht installiert: ihre Seite im Play Store.
 * Die Weiterleitungsseiten der Anbieter im Browser gibt es oft nicht mehr, deshalb nie über den Browser.
 */
object RentApps {
    /** Bekannte Apps (auch in AndroidManifest.xml unter <queries> und in sharing.js). Nur sie werden direkt gestartet. */
    val KNOWN = setOf(
        "com.ridedott.rider", "io.voiapp.voi", "ee.mtakso.client", "com.limebike", "co.bird.android", "com.zeus.app", "bike.hopp",
        "de.bahn.callabike", "de.nextbike", "net.nextbike.mvrad", "de.flinkster.sharing.app", "de.cantamen.stadtmobil",
        "de.cantamen.carsharing.deutschland", "de.cantamen.ewi3.gfc", "de.moqo.work", "de.fordcarsharing.sharing.app",
        "de.deer_mobility.carsharing", "de.fleetster.mikar", "coop.vianova.zeosharing", "ch.carvelo2go.app", "ch.pickebike", "ch.publibike2.app",
    )
    private val PACKAGE = Regex("^[A-Za-z]\\w*(\\.\\w+)+$")
    private val SCHEMES = setOf("https", "bolt", "hopp", "voiapp", "bird", "callabike", "nextbike", "com.zeus.app", "com.ridedott.rider")

    fun open(activity: Activity, app: String, url: String) {
        if (app.length > 100 || !PACKAGE.matches(app)) return
        if (app in KNOWN) {
            val uri = try { Uri.parse(url.trim().take(1000)) } catch (e: Exception) { Faults.note(e); Uri.EMPTY }
            if (uri.scheme?.lowercase() in SCHEMES && start(activity, view(uri).addCategory(Intent.CATEGORY_BROWSABLE).setPackage(app))) return
            val home = try { activity.packageManager.getLaunchIntentForPackage(app) } catch (e: Exception) { Faults.note(e); null }
            if (home != null && start(activity, home.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))) return
        }
        // Der Play Store zeigt „Installieren“ oder, falls doch vorhanden, „Öffnen“
        if (!start(activity, view(Uri.parse("market://details?id=$app")))) start(activity, view(Uri.parse("https://play.google.com/store/apps/details?id=$app")))
    }

    private fun view(uri: Uri) = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    private fun start(activity: Activity, intent: Intent): Boolean = try {
        activity.startActivity(intent); true
    } catch (e: ActivityNotFoundException) { Faults.note(e); false } catch (e: SecurityException) { Faults.note(e); false }
}
