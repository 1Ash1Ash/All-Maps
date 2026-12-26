package app.umsicht

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.nio.LongBuffer
import java.text.Normalizer

/** Aussprache: Text → Lautschrift (eSpeak NG, GPL-3.0; Quelle und Bau: app/src/main/espeak). Nur von einem Thread aus benutzen */
object Espeak {
    external fun open(dir: String, voice: String): Boolean
    /** Je Satzteil eine Zeile „Lautschrift ⇥ Satzzeichen ⇥ 1 = Satzende“ */
    external fun phonemes(utf8: ByteArray): String
}

/** Beschreibung einer Piper-Stimme (Datei .onnx.json) */
class PiperInfo(json: String) {
    val rate: Int; val noise: Float; val length: Float; val noiseW: Float; val speakers: Int; val lang: String; val name: String; val quality: String
    val ids = HashMap<String, LongArray>()
    /** Neuere Stimmen kennen Doppellaute („aɪ“) als einen Laut; die längsten zuerst */
    private val pairs: List<String>
    init {
        val o = JSONObject(json)
        rate = o.getJSONObject("audio").getInt("sample_rate"); quality = o.getJSONObject("audio").optString("quality")
        val inf = o.optJSONObject("inference") ?: JSONObject()
        noise = inf.optDouble("noise_scale", 0.667).toFloat(); length = inf.optDouble("length_scale", 1.0).toFloat(); noiseW = inf.optDouble("noise_w", 0.8).toFloat()
        speakers = o.optInt("num_speakers", 1)
        lang = (o.optJSONObject("language")?.optString("family").orEmpty().ifEmpty { o.optJSONObject("espeak")?.optString("voice").orEmpty() }).lowercase().take(12)
        name = o.optString("dataset").take(40)
        val type = o.optString("phoneme_type", "espeak")
        if (type != "espeak") throw IOException("Diese Stimme braucht eine andere Aussprache ($type)")
        val m = o.getJSONObject("phoneme_id_map")
        for (k in m.keys()) { val a = m.optJSONArray(k); ids[k] = if (a != null) LongArray(a.length()) { a.getLong(it) } else longArrayOf(m.getLong(k)) }
        val v = o.optJSONArray("vowel_clusters")
        pairs = if (v == null) emptyList() else (0 until v.length()).mapNotNull { i -> v.optJSONArray(i)?.let { a -> (0 until a.length()).joinToString("") { a.getString(it) } } }.filter { it.length > 1 }.sortedByDescending { it.length }
        if (rate !in 8000..48000 || listOf("_", "^", "$").any { it !in ids }) throw IOException("Die Beschreibung der Stimme ist unvollständig")
    }

    /** Lautschrift (Zeilen von Espeak.phonemes) → je Satz die Nummern für das Modell. Gleiche Regeln wie Piper: Sprachwechsel „(en)“ weg, zerlegte Zeichen, Doppellaute zusammen, Pause zwischen allen Lauten */
    fun sentences(lines: String): List<LongArray> {
        val all = ArrayList<LongArray>(); val cur = StringBuilder()
        fun close() {
            val out = ArrayList<Long>(); fun add(k: String) { ids[k]?.forEach { out.add(it) } }
            add("^"); add("_"); var known = 0; var i = 0
            while (i < cur.length) { val c = cur.codePointAt(i); val k = pairs.firstOrNull { cur.startsWith(it, i) } ?: String(Character.toChars(c)); i += k.length; if (k in ids) { add(k); add("_"); if (Character.isLetter(c)) known++ } }
            add("$"); cur.setLength(0)
            if (known > 0) all.add(out.toLongArray())
        }
        for (l in lines.split('\n')) {
            val f = l.split('\t'); if (f.size < 3) continue
            cur.append(Normalizer.normalize(f[0].replace(Regex("\\([^)]+\\)"), "") + f[1] + if (f[2] == "1") "" else " ", Normalizer.Form.NFD))
            if (f[2] == "1") close()
        }
        if (cur.isNotBlank()) close()
        return all
    }
}

/**
 * Eine geladene Stimme im Piper-Format (VITS, ONNX Runtime): rechnet auf dem Handy, ohne Internet.
 * model: Datei oder eingeblendeter Speicher (direkter ByteBuffer: die mitgelieferte Stimme wird so nicht noch einmal auf dem Handy abgelegt)
 */
class Piper(model: Any, val info: PiperInfo, threads: Int) : AutoCloseable {
    private val env = OrtEnvironment.getEnvironment()
    private val session: OrtSession
    private val sid: Boolean
    private val lock = Any()                      // running nie freigeben, während halt() es gerade benutzt
    private var running: OrtSession.RunOptions? = null

    init {
        OrtSession.SessionOptions().use { o ->
            o.setIntraOpNumThreads(threads); o.setInterOpNumThreads(1)
            o.addConfigEntry("session.force_spinning_stop", "1")     // nach jeder Ansage sofort schlafen, nicht auf die nächste lauern (Akku)
            o.setMemoryPatternOptimization(false); o.setCPUArenaAllocator(false)   // jede Ansage ist anders lang; Speicher danach zurückgeben
            session = if (model is ByteBuffer) env.createSession(model, o) else env.createSession((model as File).path, o)
        }
        val names = session.inputNames
        sid = "sid" in names
        if (!names.containsAll(listOf("input", "input_lengths", "scales")) || names.size > 4) { session.close(); throw IOException("Das ist keine Piper-Stimme") }
    }

    /** Ein Satz → Ton (−1 … 1). null = abgebrochen */
    fun run(ids: LongArray, speed: Float = 1f, speaker: Int = 0): FloatArray? {
        val ts = ArrayList<OnnxTensor>(); val ro = OrtSession.RunOptions()
        try {
            val m = HashMap<String, OnnxTensor>()
            fun put(k: String, t: OnnxTensor) { ts.add(t); m[k] = t }
            put("input", OnnxTensor.createTensor(env, LongBuffer.wrap(ids), longArrayOf(1, ids.size.toLong())))
            put("input_lengths", OnnxTensor.createTensor(env, LongBuffer.wrap(longArrayOf(ids.size.toLong())), longArrayOf(1)))
            put("scales", OnnxTensor.createTensor(env, FloatBuffer.wrap(floatArrayOf(info.noise, info.length / speed, info.noiseW)), longArrayOf(3)))
            if (sid) put("sid", OnnxTensor.createTensor(env, LongBuffer.wrap(longArrayOf(speaker.toLong())), longArrayOf(1)))
            synchronized(lock) { running = ro }
            session.run(m, ro).use { r -> val b = (r.get(0) as OnnxTensor).floatBuffer; return FloatArray(b.remaining()).also { b.get(it) } }
        } catch (e: ai.onnxruntime.OrtException) { Faults.note(e); if (stopped) return null; throw IOException(e.message ?: "Rechenfehler") }
        finally { synchronized(lock) { running = null }; ts.forEach { it.close() }; ro.close() }
    }

    @Volatile private var stopped = false
    /** Laufende Rechnung abbrechen (eine dringendere Ansage kommt) */
    fun halt() { stopped = true; synchronized(lock) { try { running?.setTerminate(true) } catch (e: Exception) { Faults.note(e); /* schon fertig */ } } }
    fun go() { stopped = false }

    override fun close() { try { session.close() } catch (e: Exception) { Faults.note(e); /* egal */ } }

    companion object {
        /** Fertige Aufnahme (wav) kopieren, lead ms Stille davor */
        fun copy(from: File, to: File, lead: Int) {
            val a = from.readBytes(); if (a.size <= 44) throw IOException("leer")
            val pad = ByteBuffer.wrap(a).order(ByteOrder.LITTLE_ENDIAN).getInt(24) * lead / 1000 * 2; val n = a.size - 44 + pad
            val b = ByteBuffer.allocate(44 + n).order(ByteOrder.LITTLE_ENDIAN); b.put(a, 0, 44); b.putInt(4, 36 + n).putInt(40, n)
            b.position(44 + pad); b.put(a, 44, a.size - 44); to.writeBytes(b.array())
        }

        /** Sätze als WAV (16 Bit, mono): lead ms Stille davor (Bluetooth aufwecken), dazwischen gap ms */
        fun wav(file: File, rate: Int, parts: List<FloatArray>, lead: Int, gap: Int = 220) {
            val quiet = rate * gap / 1000; val head = rate * lead / 1000
            val n = head + parts.sumOf { it.size } + quiet * maxOf(0, parts.size - 1)
            val b = ByteBuffer.allocate(44 + n * 2).order(ByteOrder.LITTLE_ENDIAN)
            b.put("RIFF".toByteArray()).putInt(36 + n * 2).put("WAVEfmt ".toByteArray()).putInt(16).putShort(1).putShort(1).putInt(rate).putInt(rate * 2).putShort(2).putShort(16).put("data".toByteArray()).putInt(n * 2)
            b.position(44 + head * 2)
            parts.forEachIndexed { i, p ->
                if (i > 0) b.position(b.position() + quiet * 2)
                var top = 0f; for (x in p) { val a = if (x < 0) -x else x; if (a > top) top = a }
                val k = if (top < 0.02f) 32000f else 32000f / top       // auf volle Lautstärke; fast Stilles nicht hochziehen
                for (x in p) b.putShort((x * k).toInt().coerceIn(-32767, 32767).toShort())
            }
            RandomAccessFile(file, "rw").use { it.setLength(0); it.write(b.array()) }
        }
    }
}
