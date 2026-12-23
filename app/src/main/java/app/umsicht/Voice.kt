package app.umsicht

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/**
 * Sprachansagen (Abbiegehinweise, Ausstiegs-Wecker) mit der Sprachausgabe des Geräts. Der Text bleibt auf dem Gerät,
 * soweit die eingestellte Sprachausgabe offline arbeitet. Musik wird während einer Ansage nur leiser gestellt.
 */
object Voice {
    private val main = Handler(Looper.getMainLooper())
    private val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    private var tts: TextToSpeech? = null
    private var ready = false
    private var focus: AudioFocusRequest? = null
    private var waiting: String? = null      // Ansage, die beim Starten der Sprachausgabe schon ansteht
    private var seq = 0
    /** "" = noch nicht gestartet, "wait", "ok", "none" (keine deutsche Sprachausgabe vorhanden) */
    @Volatile var state = ""
        private set

    /** Vorbereiten (dauert auf manchen Geräten eine Sekunde), damit die erste Ansage pünktlich kommt. */
    fun prepare(ctx: Context) = main.post { start(ctx.applicationContext) }.let { }

    private fun start(app: Context) {
        if (tts != null || state == "none") return
        state = "wait"
        try {
            tts = TextToSpeech(app) { status ->
                main.post {
                    val t = tts
                    val ok = status == TextToSpeech.SUCCESS && t != null &&
                        t.setLanguage(Locale.GERMANY) !in listOf(TextToSpeech.LANG_MISSING_DATA, TextToSpeech.LANG_NOT_SUPPORTED)
                    if (!ok || t == null) {
                        state = "none"; waiting = null
                        try { t?.shutdown() } catch (e: Exception) { /* egal */ }
                        tts = null
                    } else {
                        t.setAudioAttributes(attrs)
                        t.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                            override fun onStart(id: String?) {}
                            override fun onDone(id: String?) = finished(app, id)
                            @Deprecated("alte Android-Versionen") override fun onError(id: String?) = finished(app, id)
                            override fun onStop(id: String?, interrupted: Boolean) = finished(app, id)
                        })
                        ready = true; state = "ok"
                        waiting?.let { speak(app, it, true) }
                        waiting = null
                    }
                }
            }
        } catch (e: Exception) { state = "none"; tts = null }
    }

    /** Ansage; now = laufende Ansage abbrechen, sonst danach sprechen */
    fun say(ctx: Context, text: String, now: Boolean) {
        val s = text.trim().take(300)
        if (s.isEmpty()) return
        val app = ctx.applicationContext
        main.post {
            start(app)
            if (ready) speak(app, s, now) else if (state == "wait") waiting = s
        }
    }

    private fun speak(app: Context, text: String, now: Boolean) {
        val t = tts ?: return
        val am = app.getSystemService(AudioManager::class.java)
        if (focus == null) {
            val f = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(attrs).setOnAudioFocusChangeListener { }.build()
            if (am?.requestAudioFocus(f) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) focus = f
        }
        val r = try { t.speak(text, if (now) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD, null, "u" + (++seq)) } catch (e: Exception) { TextToSpeech.ERROR }
        if (r == TextToSpeech.ERROR) release(app)
    }

    // Erst nach der letzten Ansage die Musik wieder lauter stellen
    private fun finished(app: Context, id: String?) { main.post { if (id == "u$seq") release(app) } }

    private fun release(app: Context) {
        focus?.let { app.getSystemService(AudioManager::class.java)?.abandonAudioFocusRequest(it) }
        focus = null
    }

    fun stop() = main.post { waiting = null; try { tts?.stop() } catch (e: Exception) { /* egal */ } }.let { }
}
