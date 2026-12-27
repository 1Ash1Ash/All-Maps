package app.umsicht

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract

/**
 * Sicherungen in einem vom Nutzer gewählten Ordner (Android-Ordnerauswahl, z. B. ein
 * Syncthing- oder Cloud-Ordner). Die App schreibt dort nur ihre eigenen Sicherungsdateien
 * „All-Maps-Backup-JJJJ-MM-TT.json“ und behält die neuesten 10.
 */
object Backup {
    private const val PREFS = "backup"
    private const val KEY_TREE = "tree"
    private const val PREFIX = "All-Maps-Backup-"
    private const val KEEP = 10
    private val NAME_OK = Regex("^All-Maps-Backup-[0-9]{4}-[0-9]{2}-[0-9]{2}\\.json$")

    fun folder(ctx: Context): Uri? = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_TREE, null)?.let { Uri.parse(it) }

    fun setFolder(ctx: Context, tree: Uri) {
        ctx.contentResolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        // alten Ordner freigeben
        folder(ctx)?.let { old -> if (old != tree) try { ctx.contentResolver.releasePersistableUriPermission(old, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) } catch (e: Exception) { Faults.note(e) } }
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_TREE, tree.toString()).apply()
    }

    fun clearFolder(ctx: Context) {
        folder(ctx)?.let { try { ctx.contentResolver.releasePersistableUriPermission(it, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) } catch (e: Exception) { Faults.note(e) } }
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY_TREE).apply()
    }

    fun folderName(ctx: Context): String {
        val tree = folder(ctx) ?: return ""
        return try {
            val doc = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
            ctx.contentResolver.query(doc, arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) else ""
            } ?: ""
        } catch (e: Exception) { Faults.note(e); "" }
    }

    /** Dateien im Ordner: Name → Dokument-Adresse */
    private fun children(ctx: Context, tree: Uri): List<Pair<String, Uri>> {
        val kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
        val out = mutableListOf<Pair<String, Uri>>()
        ctx.contentResolver.query(kids, arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME), null, null, null)?.use { c ->
            while (c.moveToNext()) out += c.getString(1) to DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0))
        }
        return out
    }

    /** Schreibt (oder ersetzt) die Sicherung des Tages. Rückgabe: Fehlertext oder null. */
    fun write(ctx: Context, name: String, content: String): String? {
        if (!NAME_OK.matches(name)) return "Ungültiger Dateiname"
        val tree = folder(ctx) ?: return "Kein Sicherungsordner gewählt"
        return try {
            val existing = children(ctx, tree)
            val target = existing.firstOrNull { it.first == name }?.second
                ?: DocumentsContract.createDocument(ctx.contentResolver,
                    DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree)), "application/json", name)
                ?: return "Datei konnte nicht angelegt werden"
            ctx.contentResolver.openOutputStream(target, "wt")?.use { it.write(content.toByteArray()) } ?: return "Datei nicht beschreibbar"
            // Nur die neuesten Sicherungen behalten (nur eigene Dateien werden angefasst)
            existing.map { it.first }.plus(name).distinct().filter { NAME_OK.matches(it) }.sortedDescending().drop(KEEP).forEach { old ->
                existing.firstOrNull { it.first == old }?.second?.let { try { DocumentsContract.deleteDocument(ctx.contentResolver, it) } catch (e: Exception) { Faults.note(e) } }
            }
            null
        } catch (e: SecurityException) { Faults.note(e)
            "Kein Zugriff mehr auf den Ordner – bitte neu wählen"
        } catch (e: Exception) { Faults.note(e)
            "Sicherung fehlgeschlagen: ${e.message}"
        }
    }

    fun isBackupName(n: String) = n.startsWith(PREFIX)
}
