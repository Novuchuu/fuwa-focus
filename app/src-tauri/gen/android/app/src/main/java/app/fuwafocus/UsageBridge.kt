@file:Suppress("DEPRECATION")

package app.fuwafocus

import android.app.Activity
import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.os.Process
import android.provider.Settings
import android.webkit.JavascriptInterface

/**
 * Optional record of which app was in front during a focus session. Android calls this usage access.
 * It is off until the person turns it on in Android's settings, after the page explains it.
 * Only an app name is returned: no window title, no web address. If access is denied, [front] is empty
 * and nothing is recorded. Nothing here uses the network.
 */
object UsageBridge {
  private val skip = setOf(
    "com.android.systemui",
    "android",
    "com.android.launcher",
    "com.android.launcher3",
    "com.google.android.apps.nexuslauncher"
  )

  fun allowed(ctx: Context): Boolean {
    val appOps = ctx.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
    return mode == AppOpsManager.MODE_ALLOWED
  }

  /** The app in front, as its label, or "" when access is off or the phone won't say. */
  fun front(ctx: Context): String {
    if (!allowed(ctx)) return ""
    val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val now = System.currentTimeMillis()
    val events = try {
      usm.queryEvents(now - 6 * 60 * 60 * 1000L, now)
    } catch (_: Exception) {
      return ""
    }
    val ev = UsageEvents.Event()
    var pkg = ""
    while (events.hasNextEvent()) {
      events.getNextEvent(ev)
      if (ev.eventType != UsageEvents.Event.MOVE_TO_FOREGROUND) continue
      val name = ev.packageName ?: continue
      if (name in skip) continue
      pkg = name
    }
    return AppLabel.of(ctx, pkg, 60)
  }

  /** Opens Android's own usage-access page. Call only after the page has explained it. */
  fun ask(activity: Activity) {
    activity.runOnUiThread {
      try {
        activity.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
      } catch (_: Exception) {
        /* this phone has no such page; nothing is recorded */
      }
    }
  }

  class Bridge(private val activity: Activity) {
    @JavascriptInterface fun allowed(): Boolean = allowed(activity)

    @JavascriptInterface fun ask() = ask(activity)

    @JavascriptInterface fun front(): String = front(activity)
  }
}
