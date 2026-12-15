package app.fuwafocus

import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.webkit.JavascriptInterface

/**
 * Whether scheduled notifications may use an exact alarm. Fuwa Focus declares
 * [android.Manifest.permission.SCHEDULE_EXACT_ALARM]; on API 31+ the person can revoke it in settings.
 * If exact alarms are not allowed, the page still schedules with inexact delivery (see native.ts).
 */
object ExactAlarm {
  fun canSchedule(ctx: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
    val am = ctx.getSystemService(AlarmManager::class.java) ?: return false
    return am.canScheduleExactAlarms()
  }

  fun openSettings(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    val pkg = ctx.packageName
    val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:$pkg")).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    try {
      ctx.startActivity(intent)
    } catch (_: Exception) {
      try {
        ctx.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$pkg")).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        })
      } catch (_: Exception) { /* settings unavailable */ }
    }
  }

  class Bridge(private val ctx: Context) {
    @JavascriptInterface
    fun canSchedule(): Boolean = canSchedule(ctx.applicationContext)

    @JavascriptInterface
    fun openSettings() = openSettings(ctx.applicationContext)
  }
}