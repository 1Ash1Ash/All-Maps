package app.umsicht

import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.service.notification.NotificationListenerService

/**
 * Android verrät den Songtitel anderer Apps nur einer App mit „Zugriff auf Benachrichtigungen“. Dieser Dienst ist dafür da und tut
 * sonst nichts: Er liest keine Benachrichtigung, und laut Manifest bekommt er ab Android 12 auch gar keine zugestellt.
 */
class SongService : NotificationListenerService()

/** Titel und Interpret der laufenden Musik (nur mit Zustimmung, nur solange die Musikknöpfe zu sehen sind) */
object Song {
    private val main = Handler(Looper.getMainLooper())
    private var sessions: MediaSessionManager.OnActiveSessionsChangedListener? = null
    private var control: MediaController? = null
    private var tell: ((String, String) -> Unit)? = null
    private var last = ""
    private val changed = object : MediaController.Callback() {
        override fun onMetadataChanged(metadata: MediaMetadata?) = report()
        override fun onPlaybackStateChanged(state: PlaybackState?) = report()
        override fun onSessionDestroyed() = report()
    }

    private fun name(c: Context) = ComponentName(c.applicationContext, SongService::class.java)
    private fun manager(c: Context) = c.applicationContext.getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager

    fun allowed(c: Context): Boolean = try {
        if (Build.VERSION.SDK_INT >= 27) (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).isNotificationListenerAccessGranted(name(c))
        else Settings.Secure.getString(c.contentResolver, "enabled_notification_listeners").orEmpty().split(":").any { ComponentName.unflattenFromString(it) == name(c) }
    } catch (e: Exception) { Faults.note(e); false }

    /** Seite in den Android-Einstellungen öffnen, auf der man zustimmt oder die Zustimmung zurücknimmt */
    fun ask(c: Context): Boolean {
        val list = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
        val own = if (Build.VERSION.SDK_INT >= 30) Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, name(c).flattenToString()) else list
        for (i in listOf(own, list)) try { c.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return true } catch (e: Exception) { Faults.note(e); /* nächste */ }
        return false
    }

    /** change(Titel, Interpret) bei jeder Änderung auf dem Hauptthread; null = nicht mehr */
    fun watch(c: Context, change: ((String, String) -> Unit)?) { main.post { stop(c); if (change != null && allowed(c)) start(c, change) } }

    private fun stop(c: Context) {
        sessions?.let { try { manager(c)?.removeOnActiveSessionsChangedListener(it) } catch (e: Exception) { Faults.note(e); /* egal */ } }; sessions = null
        pick(null); tell = null; last = ""
    }
    private fun start(c: Context, change: (String, String) -> Unit) {
        val m = manager(c) ?: return; tell = change
        val l = MediaSessionManager.OnActiveSessionsChangedListener { list -> choose(list) }
        try { m.addOnActiveSessionsChangedListener(l, name(c), main); sessions = l; choose(m.getActiveSessions(name(c))) } catch (e: Exception) { Faults.note(e); stop(c) }   // Zustimmung zurückgenommen
    }
    private fun playing(x: MediaController) = x.playbackState?.state == PlaybackState.STATE_PLAYING
    private fun choose(list: List<MediaController>?) { val l = list.orEmpty(); pick(l.firstOrNull { playing(it) } ?: l.firstOrNull()); report() }
    private fun pick(x: MediaController?) {
        control?.let { try { it.unregisterCallback(changed) } catch (e: Exception) { Faults.note(e); /* egal */ } }; control = x
        try { x?.registerCallback(changed, main) } catch (e: Exception) { Faults.note(e); control = null }
    }
    private fun report() {
        val d = try { control?.metadata } catch (e: Exception) { Faults.note(e); null }
        fun text(vararg k: String) = k.firstNotNullOfOrNull { try { d?.getText(it)?.toString()?.trim()?.takeIf { s -> s.isNotEmpty() } } catch (e: Exception) { Faults.note(e); null } }.orEmpty().take(120)
        val title = text(MediaMetadata.METADATA_KEY_TITLE, MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
        val artist = text(MediaMetadata.METADATA_KEY_ARTIST, MediaMetadata.METADATA_KEY_ALBUM_ARTIST, MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE)
        val key = "$title\n$artist"; if (key == last) return; last = key; tell?.invoke(title, artist)
    }
}
