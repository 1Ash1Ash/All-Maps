package app.umsicht

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.GnssStatus
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * Standort für die Oberfläche, direkt vom Ortungsdienst des Handys: GPS und Netz gleichzeitig, jede Meldung sofort.
 * Die Ortung der WebView startet das GPS bei jeder weiteren Anfrage neu; ohne Google-Dienste beginnt die Satellitensuche dann von vorn.
 * Läuft nur, solange die App zu sehen ist. send bekommt JSON:
 * { lat, lon, acc, spd, dir, src: "gps" | "net", fine, age } | { sat: [sichtbar, brauchbar], net } | { st: "ok" | "off" | "denied" }
 */
internal class Locator(private val app: Context, private val send: (String) -> Unit) : LocationListener {
    private val main = Handler(Looper.getMainLooper())
    private val lm: LocationManager? = app.getSystemService(LocationManager::class.java)
    @Volatile private var wanted = false
    private var visible = true
    private var running = false
    private var fixed = false       // GPS hat in diesem Lauf schon einen Standort geliefert
    private var satAt = 0L
    private var state = ""

    private fun has(p: String) = ContextCompat.checkSelfPermission(app, p) == PackageManager.PERMISSION_GRANTED
    private fun allowed() = CamWarnService.hasLocationPermission(app)
    private fun enabled(p: String) = try { lm?.isProviderEnabled(p) == true } catch (e: Exception) { false }
    private fun there(p: String) = try { lm?.allProviders?.contains(p) == true } catch (e: Exception) { false }

    /** ok | off (Standort am Handy ausgeschaltet) | ask (Berechtigung fehlt) */
    fun state(): String = when {
        !allowed() -> "ask"
        Build.VERSION.SDK_INT >= 28 && lm?.isLocationEnabled == false -> "off"
        !enabled(LocationManager.GPS_PROVIDER) && !enabled(LocationManager.NETWORK_PROVIDER) -> "off"
        else -> "ok"
    }

    fun want(on: Boolean) { wanted = on; main.post { sync() } }
    fun visible(on: Boolean) { visible = on; sync() }
    /** Antwort auf die Frage nach der Berechtigung */
    fun answered(granted: Boolean) { if (!wanted) return; if (granted) { sync(); tell(state()) } else { wanted = false; tell("denied") } }

    private fun tell(st: String) { state = st; send(JSONObject().put("st", st).toString()) }

    @SuppressLint("MissingPermission")
    private fun sync() {
        val m = lm ?: return; val go = wanted && visible && allowed()
        if (go == running) return
        running = go
        if (!go) {
            try { m.removeUpdates(this) } catch (e: Exception) { /* egal */ }
            try { m.unregisterGnssStatusCallback(gnss) } catch (e: Exception) { /* egal */ }
            return
        }
        fixed = false; satAt = 0L; state = state()
        // Auch ausgeschaltete Quellen anmelden: Sie melden sich dann von selbst, sobald man den Standort am Handy einschaltet
        for ((p, ms) in listOf(LocationManager.GPS_PROVIDER to 1000L, LocationManager.NETWORK_PROVIDER to 3000L))
            try { if (there(p)) m.requestLocationUpdates(p, ms, 0f, this, Looper.getMainLooper()) } catch (e: Exception) { /* z. B. nur ungefährer Standort erlaubt */ }
        try { m.registerGnssStatusCallback(gnss, main) } catch (e: Exception) { /* nur für die Anzeige */ }
    }

    /** Solange das GPS sucht: wie viele Satelliten zu sehen und wie viele davon stark genug sind */
    private val gnss = object : GnssStatus.Callback() {
        override fun onSatelliteStatusChanged(s: GnssStatus) {
            val now = SystemClock.elapsedRealtime(); if (fixed || !running || now - satAt < 1000) return
            satAt = now; var seen = 0; var good = 0
            for (i in 0 until s.satelliteCount) if (s.getCn0DbHz(i) > 0f) { seen++; if (s.getCn0DbHz(i) >= 22f) good++ }
            send("""{"sat":[$seen,$good],"net":${enabled(LocationManager.NETWORK_PROVIDER)}}""")
        }
    }

    override fun onLocationChanged(loc: Location) {
        if (!running) return
        val gps = loc.provider == LocationManager.GPS_PROVIDER; if (gps) fixed = true
        val o = JSONObject().put("lat", loc.latitude).put("lon", loc.longitude).put("src", if (gps) "gps" else "net").put("fine", has(Manifest.permission.ACCESS_FINE_LOCATION))
            .put("age", maxOf(0L, (SystemClock.elapsedRealtimeNanos() - loc.elapsedRealtimeNanos) / 1_000_000))
        if (loc.hasAccuracy()) o.put("acc", loc.accuracy.toDouble()); if (loc.hasSpeed()) o.put("spd", loc.speed.toDouble()); if (loc.hasBearing()) o.put("dir", loc.bearing.toDouble())
        send(o.toString())
    }

    private fun changed() { if (running) { val s = state(); if (s != state) tell(s) } }
    @Deprecated("alte Android-Versionen") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
    override fun onProviderEnabled(provider: String) = changed()
    override fun onProviderDisabled(provider: String) = changed()
}
