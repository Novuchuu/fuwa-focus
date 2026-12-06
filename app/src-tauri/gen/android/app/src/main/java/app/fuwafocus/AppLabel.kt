package app.fuwafocus

import android.content.Context

/**
 * The name Android shows for a program. Never a window title, a web address, or anything typed.
 * Used by the music strip and by app tracking. It stays on this phone.
 */
object AppLabel {
  fun of(ctx: Context, pkg: String, max: Int): String {
    if (pkg.isBlank()) return ""
    if (pkg == ctx.packageName) return "Fuwa Focus"
    val raw = try {
      val pm = ctx.packageManager
      pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Exception) {
      pkg.substringAfterLast('.')
    }
    return clean(raw, max)
  }

  fun clean(s: String, max: Int): String {
    val out = StringBuilder()
    for (ch in s) {
      if (out.length >= max) break
      if (ch == '\n' || ch == '\t' || ch >= ' ') out.append(ch)
    }
    return out.toString().trim()
  }
}
