package app.fuwafocus

import android.app.AlarmManager
import android.content.Context
import android.os.Build
import android.webkit.JavascriptInterface

/**
 * Whether scheduled notifications may use an exact alarm. Fuwa Focus declares
 * [android.Manifest.permission.USE_EXACT_ALARM] for end-of-session and daily reminders on API 33+;
 * [android.Manifest.permission.SCHEDULE_EXACT_ALARM] covers API 31–32 where the person can revoke it in settings.
 * If exact alarms are not allowed, the page still schedules with inexact delivery (see native.ts).
 */
object ExactAlarm {
  fun canSchedule(ctx: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
    val am = ctx.getSystemService(AlarmManager::class.java) ?: return false
    return am.canScheduleExactAlarms()
  }

  class Bridge(private val ctx: Context) {
    @JavascriptInterface
    fun canSchedule(): Boolean = canSchedule(ctx.applicationContext)
  }
}