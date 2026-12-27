package app.umsicht

import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.AudioPlaybackConfiguration
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.KeyEvent

/**
 * Musiksteuerung in der Zielführung: schickt dieselben Tastendrücke wie ein Kopfhörer. Android gibt sie an die App, die zuletzt
 * Musik gespielt hat. Dafür ist keine Berechtigung nötig; die App erfährt nur, ob etwas läuft, nicht was.
 */
object Music {
    private var callback: AudioManager.AudioPlaybackCallback? = null
    private fun audio(c: Context) = c.applicationContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager

    /** prev | toggle | next */
    fun key(c: Context, what: String): Boolean {
        val code = when (what) {
            "prev" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
            "toggle" -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
            "next" -> KeyEvent.KEYCODE_MEDIA_NEXT
            else -> return false
        }
        val am = audio(c) ?: return false; val t = SystemClock.uptimeMillis()
        return try {
            am.dispatchMediaKeyEvent(KeyEvent(t, t, KeyEvent.ACTION_DOWN, code, 0)); am.dispatchMediaKeyEvent(KeyEvent(t, t, KeyEvent.ACTION_UP, code, 0)); true
        } catch (e: Exception) { Faults.note(e); false }
    }

    // Eigene Ansagen zählen nicht: Sie laufen als Navigationshinweis, nicht als Musik
    private fun playing(list: List<AudioPlaybackConfiguration>?) = list.orEmpty().any { it.audioAttributes?.usage == AudioAttributes.USAGE_MEDIA }
    fun active(c: Context) = try { playing(audio(c)?.activePlaybackConfigurations) } catch (e: Exception) { Faults.note(e); false }

    /** Meldet jede Änderung (Hauptthread), solange die Knöpfe zu sehen sind; null = nicht mehr */
    @Synchronized fun watch(c: Context, change: ((Boolean) -> Unit)?) {
        val am = audio(c) ?: return
        callback?.let { try { am.unregisterAudioPlaybackCallback(it) } catch (e: Exception) { Faults.note(e); /* egal */ } }; callback = null
        if (change == null) return
        val cb = object : AudioManager.AudioPlaybackCallback() { override fun onPlaybackConfigChanged(configs: MutableList<AudioPlaybackConfiguration>?) = change(playing(configs)) }
        try { am.registerAudioPlaybackCallback(cb, Handler(Looper.getMainLooper())); callback = cb } catch (e: Exception) { Faults.note(e); /* dann ohne Anzeige */ }
    }

    /** Musik-App des Geräts öffnen; false = keine da */
    fun open(c: Context): Boolean = try {
        c.startActivity(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_MUSIC).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true
    } catch (e: Exception) { Faults.note(e); false }
}
