package app.umsicht

import android.content.Context
import android.content.Intent
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.security.KeyStore
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Eigener Verlauf: wo man war, nur für einen selbst. Liegt verschlüsselt (AES-256-GCM) im privaten Speicher der App, eine Datei je Tag.
 * Jede Datei hat einen eigenen Schlüssel; der wiederum ist mit einem Hauptschlüssel aus dem Android-Keystore verschlüsselt, den niemand auslesen kann
 * (auch die App nicht, sie darf ihn nur benutzen). Eine Kopie der Dateien ist auf einem anderen Gerät wertlos, und „Alles löschen“ vernichtet auch den Schlüssel.
 * Steht nie in Sicherungen, Fehlermeldungen oder bei Assistenten-Apps und geht nie ins Netz.
 *
 * Inhalt, mit „;“ getrennt: „p<Sekunde>,<Breite·1e6>,<Länge·1e6>,<Genauigkeit m>,<Tempo dm/s oder leer>“, „s<Sekunde>“ Aufzeichnung begonnen, „e<Sekunde>“ beendet,
 * „n<Sekunde>,<Breite·1e6>,<Länge·1e6>,<Text>“ nachgeschlagene Adresse.
 */
internal object Track {
    private const val ALIAS = "allmaps.track.v1"
    private val MAGIC = "AMT1".toByteArray()
    private const val MAX_FILE = 24L * 1024 * 1024      // ein Tag bei genauester Aufzeichnung hat unter 2 MB
    private val DAY = Regex("""\d{4}-\d{2}-\d{2}""")
    private val lock = Any()

    fun prefs(c: Context) = c.getSharedPreferences("track", Context.MODE_PRIVATE)
    private fun dir(c: Context) = File(c.filesDir, "track")
    fun dayOf(ms: Long): String = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(Date(ms))

    // ---- Einstellungen: bewusst hier und nicht bei den übrigen, damit eine Sicherung die Aufzeichnung nicht auf einem anderen Gerät startet
    fun wanted(c: Context) = prefs(c).getBoolean("on", false)
    fun pace(c: Context) = prefs(c).getString("pace", "mid") ?: "mid"
    private fun keepDays(c: Context) = prefs(c).getInt("keep", 90)
    fun locked(c: Context) = prefs(c).getBoolean("lock", false)

    // ---- Zugriff: mit eingeschaltetem Schutz erst nach Fingerabdruck oder Displaysperre, bis die App eine Minute lang weg war
    @Volatile private var openUntil = 0L        // 0 = zu, Long.MAX_VALUE = offen, sonst bis zu dieser Uhrzeit (elapsedRealtime)
    fun unlock() { openUntil = Long.MAX_VALUE }
    fun left() { if (openUntil == Long.MAX_VALUE) openUntil = android.os.SystemClock.elapsedRealtime() + 60_000 }
    fun back() { openUntil = if (openUntil != 0L && android.os.SystemClock.elapsedRealtime() < openUntil) Long.MAX_VALUE else 0L }
    fun open(c: Context) = !locked(c) || (openUntil != 0L && android.os.SystemClock.elapsedRealtime() < openUntil)

    // ---- Verschlüsselung
    private fun master(create: Boolean): SecretKey? {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        if (!create) return null
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
        }.generateKey()
    }
    private fun seal(key: SecretKey, plain: ByteArray, about: ByteArray): ByteArray {
        val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, key); c.updateAAD(about)
        val out = c.doFinal(plain); return c.iv + out     // 12 Byte Zufall, dann Inhalt mit Prüfsumme
    }
    private fun unseal(key: SecretKey, box: ByteArray, about: ByteArray): ByteArray {
        val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, box, 0, 12)); c.updateAAD(about)
        return c.doFinal(box, 12, box.size - 12)
    }

    /** Eine Tagesdatei: Kennung, verschlüsselter Dateischlüssel, dann Blöcke „Länge, Inhalt“. Name und Nummer des Blocks sind mit gesichert: Nichts lässt sich vertauschen */
    private class Part(val file: File, val key: SecretKey, var count: Int, var end: Long)
    private fun about(f: File, n: Int) = "${f.name.removeSuffix(".new")}#$n".toByteArray()

    private fun create(f: File): Part {
        val raw = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val box = seal(master(true)!!, raw, about(f, -1))
        f.parentFile?.mkdirs(); f.outputStream().use { it.write(MAGIC); it.write(ByteBuffer.allocate(4).putInt(box.size).array()); it.write(box); it.fd.sync() }
        return Part(f, SecretKeySpec(raw, "AES"), 0, f.length())
    }
    /** Datei öffnen; each bekommt jeden lesbaren Block. null = unlesbar (Schlüssel weg oder Datei beschädigt) */
    private fun openPart(f: File, each: ((ByteArray) -> Unit)? = null): Part? {
        if (f.length() !in 9..MAX_FILE) return null
        try {
            RandomAccessFile(f, "r").use { r ->
                val m = ByteArray(4); r.readFully(m); if (!m.contentEquals(MAGIC)) return null
                val len = r.readInt(); if (len !in 28..200) return null
                val box = ByteArray(len); r.readFully(box)
                val p = Part(f, SecretKeySpec(unseal(master(false) ?: return null, box, about(f, -1)), "AES"), 0, r.filePointer)
                while (r.filePointer + 4 <= r.length()) {
                    val n = r.readInt(); if (n !in 28..4_000_000 || r.filePointer + n > r.length()) break   // beim Schreiben unterbrochen: dahinter kommt nichts mehr
                    if (each == null) r.seek(r.filePointer + n) else {
                        val b = ByteArray(n); r.readFully(b)
                        try { each(unseal(p.key, b, about(f, p.count))) } catch (e: java.security.GeneralSecurityException) { Faults.note(e); /* dieser Block ist beschädigt, die anderen nicht */ }
                    }
                    p.count++; p.end = r.filePointer
                }
                return p
            }
        } catch (e: Exception) { Faults.note(e); return null }
    }
    private fun append(p: Part, text: String) {
        val box = seal(p.key, text.toByteArray(), about(p.file, p.count))
        RandomAccessFile(p.file, "rw").use { r -> r.setLength(p.end); r.seek(p.end); r.write(ByteBuffer.allocate(4 + box.size).putInt(box.size).put(box).array()); r.fd.sync(); p.end = r.filePointer }
        p.count++
    }
    private fun parts(c: Context, day: String) = dir(c).listFiles { f -> f.name == "$day.trk" || (f.name.startsWith("$day.") && f.name.endsWith(".trk")) }.orEmpty().sortedBy { it.name.removePrefix("$day.").removeSuffix("trk").removeSuffix(".").toIntOrNull() ?: 0 }

    private fun free(c: Context, day: String): File { var n = 0; while (true) { val f = File(dir(c), if (n == 0) "$day.trk" else "$day.$n.trk"); if (!f.exists()) return f; n++ } }

    private var current: Part? = null           // die Datei, an die gerade angehängt wird

    /** Einträge eines Tages anhängen */
    fun write(c: Context, day: String, items: List<String>) {
        if (items.isEmpty()) return
        synchronized(lock) {
            var p = current?.takeIf { it.file.name.startsWith(day) && it.file.length() >= it.end }
            if (p == null) {
                val have = parts(c, day); p = have.lastOrNull()?.let { openPart(it) }
                // Noch keine Datei, oder die vorhandene ist nicht mehr lesbar: eine neue anfangen, die alte bleibt liegen
                if (p == null) p = create(free(c, day))
                current = p
            }
            append(p, items.joinToString(";"))
        }
    }

    /** Nachgeschlagene Adresse ablegen – nur, wenn es den Tag noch gibt: Nach dem Löschen soll nichts davon wieder auftauchen */
    fun note(c: Context, day: String, item: String) = synchronized(lock) { if (parts(c, day).isNotEmpty()) write(c, day, listOf(item)) }

    /** Alles von einem Tag: { d: Inhalt, bad: unlesbare Dateien } */
    fun read(c: Context, day: String): JSONObject = synchronized(lock) {
        val sb = StringBuilder(); var bad = 0
        if (DAY.matches(day)) for (f in parts(c, day)) if (f.length() > 8 && openPart(f) { sb.append(String(it)).append(';') } == null) bad++
        JSONObject().put("d", sb.toString()).put("bad", bad)
    }

    /** Vorhandene Tage mit Größe, der neueste zuerst */
    fun days(c: Context): JSONArray = synchronized(lock) {
        val m = sortedMapOf<String, Long>(compareByDescending { it })
        dir(c).listFiles()?.forEach { f -> val d = f.name.take(10); if (DAY.matches(d) && f.name.endsWith(".trk")) m[d] = (m[d] ?: 0L) + f.length() }
        JSONArray().apply { m.forEach { (d, n) -> put(JSONArray().put(d).put(n)) } }
    }

    /** Einen Tag löschen oder nur den Teil von … bis (Sekunden): Der Rest wird mit neuem Schlüssel neu geschrieben */
    fun delete(c: Context, day: String, from: Long = 0, to: Long = Long.MAX_VALUE) {
        if (!DAY.matches(day)) return
        synchronized(lock) {
            current = null; val old = parts(c, day)
            if (from > 0 || to < Long.MAX_VALUE) {
                val good = old.filter { openPart(it) != null }     // Unlesbares nicht nebenbei mit wegwerfen
                val rest = read(c, day).getString("d").split(';').filter { x -> x.length > 1 && (x.drop(1).takeWhile { it.isDigit() }.toLongOrNull() ?: 0L).let { it < from || it > to } }
                if (rest.any { it[0] == 'p' }) {   // erst die neue Datei ganz fertig, dann die alten weg
                    val goal = free(c, day); val tmp = File(goal.path + ".new"); val p = create(tmp); rest.chunked(2000).forEach { append(p, it.joinToString(";")) }
                    if (!tmp.renameTo(goal)) throw java.io.IOException("Verlauf ließ sich nicht neu schreiben")
                }
                good.forEach { it.delete() }; return
            }
            old.forEach { it.delete() }
        }
    }

    /** Alles löschen, samt Schlüssel */
    fun wipe(c: Context) = synchronized(lock) {
        current = null; dir(c).listFiles()?.forEach { it.delete() }
        try { KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(ALIAS) } catch (e: Exception) { Faults.note(e) }
    }

    /** Älteres als eingestellt vergessen (0 = nie) */
    fun tidy(c: Context) {
        val keep = keepDays(c); val old = if (keep <= 0) "" else dayOf(System.currentTimeMillis() - keep * 86_400_000L)
        synchronized(lock) { dir(c).listFiles()?.forEach { f -> val d = f.name.take(10); if ((DAY.matches(d) && d < old) || f.name.endsWith(".new")) f.delete() } }
    }

    // ---- für die Oberfläche
    fun state(c: Context): String {
        val km = c.getSystemService(android.app.KeyguardManager::class.java)
        return JSONObject().put("on", wanted(c)).put("run", TrackService.running).put("since", TrackService.since).put("pace", pace(c)).put("keep", keepDays(c)).put("lock", locked(c)).put("open", open(c))
            .put("secure", km?.isDeviceSecure == true).put("perm", CamWarnService.hasLocationPermission(c)).put("fine", c.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED)
            .put("days", if (open(c)) days(c) else JSONArray()).toString()
    }
    /** { pace: fine|mid|low, keep: Tage } – fehlende Angaben bleiben, wie sie sind. Den Schutz ändert nur setLock */
    fun set(c: Context, json: String) {
        val o = JSONObject(json); val e = prefs(c).edit()
        if (o.optString("pace") in listOf("fine", "mid", "low")) e.putString("pace", o.getString("pace"))
        if (o.has("keep")) e.putInt("keep", o.getInt("keep").coerceIn(0, 3650))
        e.apply(); tidy(c); TrackService.changed()
    }
    /** Schutz an oder aus. Frisch eingeschaltet bleibt der Verlauf offen; war er schon gesperrt, ändert ein weiteres „an“ daran nichts */
    fun setLock(c: Context, on: Boolean) { if (on && locked(c)) return; if (on) unlock(); prefs(c).edit().putBoolean("lock", on).apply() }

    /** Aufzeichnung starten; nur möglich, solange die App zu sehen ist */
    fun start(c: Context): Boolean {
        prefs(c).edit().putBoolean("on", true).apply()
        return try { ContextCompat.startForegroundService(c, Intent(c, TrackService::class.java)); true } catch (e: Exception) { Faults.note(e); false }
    }
    fun stop(c: Context) { prefs(c).edit().putBoolean("on", false).apply(); TrackService.end(c) }
    /** Beim Öffnen der App: weiter aufzeichnen, falls Android den Dienst beendet hat oder das Handy neu gestartet wurde */
    fun resume(c: Context) { if (wanted(c) && !TrackService.running && CamWarnService.hasLocationPermission(c)) start(c) }
    /** App ist zu sehen: auch den laufenden Dienst neu anmelden. Startete er, als der Bildschirm gerade ausging, gibt Android ihm sonst nie einen Standort */
    fun again(c: Context) { if (wanted(c) && CamWarnService.hasLocationPermission(c)) start(c) }
    /** Nach Neustart oder Update: Ohne geöffnete App darf ab Android 10 kein Standort gelesen werden, also Bescheid sagen */
    fun rebooted(c: Context) { if (wanted(c) && !TrackService.running) { if (Build.VERSION.SDK_INT < 29) start(c) else TrackService.paused(c) } }
}
