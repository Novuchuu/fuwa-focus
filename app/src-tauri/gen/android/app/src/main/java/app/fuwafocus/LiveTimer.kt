package app.fuwafocus

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.text.format.DateFormat
import android.webkit.JavascriptInterface
import org.json.JSONObject
import java.util.Date

/*
 * The timer on the lock screen. While a session or break is under way the page sends what to show
 * (src/lib/timer.svelte.ts liveTimer → native.ts pushLive → window.FuwaLive), and this keeps one quiet, ongoing
 * notification up to date. The phone counts the seconds itself (a chronometer), so nothing needs to run in the
 * background. Buttons go back to the app through the same checked path as widget taps (WidgetActions).
 * On Android 16 it also asks to be shown as a "Live Update": a small timer chip in the status bar.
 */
object LiveTimer {
  /*
   * The channel is "default" importance with its sound and vibration turned off, not "low": many phones (Pixels
   * included) leave low-importance ("silent") notifications off the lock screen, which hid the timer there.
   * A channel's importance can't change once made, so this is a new channel and the first one is removed.
   */
  private const val CHANNEL = "fuwa_live_2"
  private const val OLD_CHANNEL = "fuwa_live"
  private const val ID = 4201

  private fun channel(ctx: Context): NotificationManager {
    val nm = ctx.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CHANNEL) == null) {
      val ch = NotificationChannel(CHANNEL, "Timer on the lock screen", NotificationManager.IMPORTANCE_DEFAULT).apply {
        description = "The running focus session or break, with Pause. Silent."
        setShowBadge(false)
        setSound(null, null)
        enableVibration(false)
        enableLights(false)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      }
      nm.createNotificationChannel(ch)
      if (nm.getNotificationChannel(OLD_CHANNEL) != null) nm.deleteNotificationChannel(OLD_CHANNEL)
    }
    return nm
  }

  fun show(ctx: Context, json: String) {
    val d = try { JSONObject(json) } catch (e: Exception) { return }
    val nm = channel(ctx)
    val on = d.optBoolean("on")
    val brk = d.optBoolean("brk")
    val title = d.optString("title").take(40).ifEmpty { if (brk) "Break" else "Focus" }
    val endAt = if (d.isNull("endAt")) 0L else d.optLong("endAt")
    val since = if (d.isNull("since")) 0L else d.optLong("since")
    val left = d.optInt("left").coerceAtLeast(0)
    val next = d.optString("next").take(40)

    val text = when {
      on && endAt > 0 -> "until " + DateFormat.getTimeFormat(ctx).format(Date(endAt)) + if (brk && next.isNotEmpty()) " · $next next" else ""
      on && since > 0 -> "Flowing. Stop when you're ready."
      else -> "${(left + 59) / 60} min left · paused"
    }

    val b = Notification.Builder(ctx, CHANNEL)
      .setSmallIcon(R.drawable.fuwa_notify)
      .setContentTitle(if (brk) title else "$title · focus")
      .setContentText(text)
      .setStyle(Notification.BigTextStyle().bigText(text))
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setCategory(Notification.CATEGORY_STOPWATCH)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setContentIntent(FuwaWidgets.open(ctx, "open", "timer", 902))

    try {
      b.setLargeIcon(FuwaWidgets.face(ctx, d.optString("look"), 128))
    } catch (e: Exception) { /* no picture is fine */ }

    if (on && endAt > 0) {
      b.setShowWhen(true).setWhen(endAt).setUsesChronometer(true).setChronometerCountDown(true)
      /* If the app is asleep when the time is up, the countdown goes away by itself instead of going negative. */
      val ms = endAt - System.currentTimeMillis()
      if (ms > 0) b.setTimeoutAfter(ms + 3000)
    } else if (on && since > 0) {
      b.setShowWhen(true).setWhen(since).setUsesChronometer(true)
    }

    when {
      on && !brk -> b.addAction(Notification.Action.Builder(null, "Pause", FuwaWidgets.open(ctx, "pause", "", 903)).build())
      on && brk -> b.addAction(Notification.Action.Builder(null, "Skip break", FuwaWidgets.open(ctx, "skip", "", 904)).build())
      else -> b.addAction(Notification.Action.Builder(null, "Carry on", FuwaWidgets.open(ctx, "resume", "", 905)).build())
    }

    /* Android 16: ask to be a Live Update (status-bar chip). Needs POST_PROMOTED_NOTIFICATIONS in the manifest. */
    if (d.optBoolean("chip") && Build.VERSION.SDK_INT >= 36) {
      b.extras.putBoolean("android.requestPromotedOngoing", true)
    }

    try {
      nm.notify(ID, b.build())
    } catch (e: SecurityException) {
      /* Notifications not allowed: the page asks for permission when the switch is turned on. */
    }
  }

  fun clear(ctx: Context) {
    ctx.getSystemService(NotificationManager::class.java)?.cancel(ID)
  }

  /** What the page calls. */
  class Bridge(private val activity: Activity) {
    @JavascriptInterface
    fun update(json: String) {
      if (json.length <= 4000) show(activity.applicationContext, json)
    }

    @JavascriptInterface
    fun clear() = clear(activity.applicationContext)
  }
}
