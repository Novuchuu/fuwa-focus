package app.fuwafocus

import android.app.Activity
import android.content.ComponentName
import android.content.pm.PackageManager
import android.webkit.JavascriptInterface

/*
 * Settings → App icon. Each icon is its own launcher entry in AndroidManifest.xml (an <activity-alias> named
 * ".Icon_<id>" pointing at MainActivity, with its own mipmap); exactly one is switched on. Android can only
 * switch between icons packed into the app, so these are the built-in companions (src/lib/icons.ts).
 */
object IconSwitcher {
  /** "" is the usual icon. Must match ICONS in src/lib/icons.ts. */
  val IDS = listOf("") + listOf("default", "aoi", "mochi").flatMap { c -> listOf("open", "calm", "joy", "oh").map { f -> "$c-$f" } }

  private fun alias(id: String) = if (id.isEmpty()) "app.fuwafocus.Icon_usual" else "app.fuwafocus.Icon_" + id.replace('-', '_')

  fun set(activity: Activity, id: String): Boolean {
    if (id !in IDS) return false
    val pm = activity.packageManager
    return try {
      /* Turn the new one on first, so there's never a moment with no icon at all. */
      pm.setComponentEnabledSetting(ComponentName(activity, alias(id)), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
      for (other in IDS) if (other != id) {
        pm.setComponentEnabledSetting(ComponentName(activity, alias(other)), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP)
      }
      true
    } catch (e: Exception) {
      false
    }
  }

  class Bridge(private val activity: Activity) {
    @JavascriptInterface
    fun set(id: String): Boolean = IconSwitcher.set(activity, id)
  }
}
