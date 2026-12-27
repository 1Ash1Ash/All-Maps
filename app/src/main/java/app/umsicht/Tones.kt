package app.umsicht

import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.min
import kotlin.math.sin

/**
 * Signaltöne nach Wichtigkeit: je dringender, desto höher, schneller, lauter und schärfer. Gleiche Tabelle in js/voice.js (TONES).
 * Töne: Frequenz in Hz (0 = Pause), Dauer in ms. loud 0–1; sharp: Anteil der Obertöne (klingt schärfer)
 */
object Tones {
    class Tone(val loud: Double, val sharp: Double, vararg val notes: Pair<Int, Int>)
    val ALL = mapOf(
        "info" to Tone(0.35, 0.0, 587 to 160),                                                                  // Hinweis, neue Strecke
        "turn" to Tone(0.45, 0.0, 659 to 130, 0 to 40, 880 to 190),                                             // Abbiegen kommt
        "now" to Tone(0.6, 0.1, 880 to 100, 0 to 50, 880 to 100, 0 to 50, 1175 to 200),                         // jetzt abbiegen
        "warn" to Tone(0.65, 0.25, 784 to 180, 0 to 60, 587 to 260),                                            // Stau, Sperrung, Ausfall
        "exit" to Tone(0.7, 0.1, 659 to 180, 0 to 60, 784 to 180, 0 to 60, 1047 to 320),                        // aussteigen
        "end" to Tone(0.5, 0.0, 659 to 140, 0 to 30, 784 to 140, 0 to 30, 1047 to 300),                         // Ziel erreicht
        "cam" to Tone(0.85, 0.6, 1175 to 110, 0 to 45, 1175 to 110, 0 to 45, 1175 to 110, 0 to 45, 1568 to 200),   // Blitzer voraus
        "camNow" to Tone(1.0, 0.8, 1568 to 80, 1245 to 80, 1568 to 80, 1245 to 80, 1568 to 80, 1245 to 80, 1568 to 80, 1245 to 80, 1568 to 160), // gleich da oder zu schnell
    )
    private const val RATE = 22050
    private const val TAIL_MS = 420L          // bis der letzte Rest aus dem Lautsprecher ist (manche Handys spielen mit Verzögerung)
    /** Warum der letzte Ton nicht zu hören war (leer = alles gut), für die Hörproben und das Fehlerprotokoll */
    @Volatile var fault = ""
        private set
    private val main = Handler(Looper.getMainLooper())
    private var track: AudioTrack? = null
    private var rank = 0
    private var until = 0L
    private var turn = 0
    private val ORDER = listOf("info", "end", "turn", "now", "warn", "exit", "cam", "camNow")

    fun length(kind: String) = ALL[kind]?.notes?.sumOf { it.second } ?: 0

    /** 16-Bit-Mono; jeder Ton blendet kurz ein und aus, damit nichts knackt; lead: Stille davor in ms */
    fun pcm(kind: String, lead: Int = 0): ShortArray {
        val t = ALL[kind] ?: return ShortArray(0)
        var at = lead * RATE / 1000
        val out = ShortArray(at + t.notes.sumOf { it.second * RATE / 1000 })
        for ((hz, ms) in t.notes) {
            val n = ms * RATE / 1000; val fade = min(n / 3, RATE * 8 / 1000)
            if (hz > 0) for (i in 0 until n) {
                val w = 2 * PI * hz * i / RATE
                val s = (sin(w) + t.sharp * (sin(3 * w) / 3 + sin(5 * w) / 5)) / (1 + t.sharp * 0.35)
                val e = min(1.0, min(i, n - 1 - i).toDouble() / fade)
                out[at + i] = (s * e * t.loud * 0.9 * Short.MAX_VALUE).toInt().coerceIn(-32767, 32767).toShort()
            }
            at += n
        }
        return out
    }

    /** Spielt den Ton ab (Hauptthread); ein wichtigerer läuft erst zu Ende, einen unwichtigeren löst er ab. done kommt, wenn er vorbei ist (auch wenn es nicht ging) */
    fun play(kind: String, attrs: AudioAttributes, device: AudioDeviceInfo?, lead: Int, done: () -> Unit) {
        val r = ORDER.indexOf(kind); val left = until - SystemClock.elapsedRealtime()
        if (track != null && left > 0 && r < rank) { val n = turn; main.postDelayed({ if (n == turn) play(kind, attrs, device, 0, done) }, left + 60); return }
        stop()
        val data = pcm(kind, lead)
        if (data.isEmpty()) { done(); return }
        try {
            val t = AudioTrack.Builder().setAudioAttributes(attrs)
                .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(RATE).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(data.size * 2).build()
            val b = ByteBuffer.allocate(data.size * 2).order(ByteOrder.nativeOrder()); b.asShortBuffer().put(data)
            val w = t.write(b.array(), 0, b.capacity()); check(w == b.capacity()) { "write $w" }
            if (device != null) t.preferredDevice = device
            t.play(); track = t; rank = r; until = SystemClock.elapsedRealtime() + lead + length(kind) + 180L; fault = ""
            var heard = false; fun listen() { heard = heard || try { t.playbackHeadPosition > 0 } catch (e: Throwable) { Faults.note(e); true } }
            main.postDelayed({ if (track === t) listen() }, lead + length(kind) / 2 + 100L)
            main.postDelayed({ if (track === t) { listen(); if (!heard) fault = "keine Wiedergabe"; free(); done() } }, lead + length(kind) + TAIL_MS)
        } catch (e: Exception) { Faults.note(e); fault = "${e.javaClass.simpleName} ${e.message ?: ""}".trim(); stop(); done() }
    }

    val on get() = track != null
    private fun free() { try { track?.release() } catch (e: Exception) { Faults.note(e); /* egal */ }; track = null }
    fun stop() { turn++; free() }
}
