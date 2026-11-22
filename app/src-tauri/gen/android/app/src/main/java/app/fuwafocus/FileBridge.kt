package app.fuwafocus

import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.JavascriptInterface
import androidx.core.content.FileProvider
import java.io.File

/**
 * Fuwa Focus: lets the page hand a finished file to Android, for sharing a companion or sound (.fuwa) and
 * for full backups (.json), and for exported notes (.md, .txt, .org). The page calls window.FuwaFiles.send(...) or window.FuwaFiles.save(...)
 * (see src/lib/native.ts). The web view only ever shows the app's own pages, and this can do two things:
 * open the share menu with one file, or put one file in Downloads/Fuwa Focus. It cannot read anything.
 * It can also open AnkiDroid's Add screen with a question and its answer filled in (toAnki).
 */
class FileBridge(private val activity: Activity) {
  private val maxChars = 160_000_000
  private val okName = Regex("^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,85}\\.(fuwa|json|md|txt|org)$")

  /** Exported notes are text, so other apps (notes, mail, editors) can open them; everything else is a plain file. */
  private fun mimeOf(name: String): String = when (name.substringAfterLast('.')) {
    "md" -> "text/markdown"
    "txt", "org" -> "text/plain"
    else -> "application/octet-stream"
  }

  private fun checked(name: String, text: String): Boolean =
    okName.matches(name) && !name.contains("..") && text.isNotEmpty() && text.length <= maxChars

  /** Open Android's share menu (Discord, Messages, Drive...) with the file. False if it couldn't. */
  @JavascriptInterface
  fun send(name: String, text: String): Boolean {
    if (!checked(name, text)) return false
    return try {
      val dir = File(activity.cacheDir, "share").apply { mkdirs() }
      dir.listFiles()?.forEach { it.delete() }
      val file = File(dir, name)
      file.writeText(text, Charsets.UTF_8)
      val uri = FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", file)
      val intent = Intent(Intent.ACTION_SEND).apply {
        type = mimeOf(name)
        putExtra(Intent.EXTRA_STREAM, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      activity.runOnUiThread { activity.startActivity(Intent.createChooser(intent, null)) }
      true
    } catch (e: Exception) {
      false
    }
  }

  /** Put the file in Downloads/Fuwa Focus. Needs Android 10 or newer; older phones use send() instead. */
  @JavascriptInterface
  fun save(name: String, text: String): Boolean {
    if (!checked(name, text) || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
    return try {
      val values = ContentValues().apply {
        put(MediaStore.MediaColumns.DISPLAY_NAME, name)
        put(MediaStore.MediaColumns.MIME_TYPE, mimeOf(name))
        put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Fuwa Focus")
      }
      val resolver = activity.contentResolver
      val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return false
      resolver.openOutputStream(uri)?.use { it.write(text.toByteArray(Charsets.UTF_8)) } ?: return false
      true
    } catch (e: Exception) {
      false
    }
  }

  /**
   * "Send to Anki": opens AnkiDroid's Add screen with the question as the front and the answer as the back
   * (AnkiDroid reads the share's subject as the front and its text as the back). The person checks it and
   * taps save in AnkiDroid; nothing is added without them. Needs no permission. Returns "ok", "none" when
   * AnkiDroid isn't installed, or "fail".
   */
  @JavascriptInterface
  fun toAnki(front: String, back: String): String {
    if (front.isBlank() || front.length > 20_000 || back.length > 40_000) return "fail"
    /* Seeing whether AnkiDroid is installed needs the <queries> entry for com.ichi2.anki in AndroidManifest.xml. */
    if (!installed()) return "none"
    val intent = Intent(Intent.ACTION_SEND).apply {
      type = "text/plain"
      setPackage(ANKI)
      putExtra(Intent.EXTRA_SUBJECT, front)
      putExtra(Intent.EXTRA_TEXT, back)
    }
    activity.runOnUiThread {
      try { activity.startActivity(intent) } catch (e: Exception) { /* AnkiDroid went away in between: nothing to do */ }
    }
    return "ok"
  }

  private fun installed(): Boolean = try {
    activity.packageManager.getPackageInfo(ANKI, 0); true
  } catch (e: Exception) { false }

  private companion object { const val ANKI = "com.ichi2.anki" }

  /** Whether save() can work on this phone, so the page can hide the button where it can't. */
  @JavascriptInterface
  fun canSave(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
}
