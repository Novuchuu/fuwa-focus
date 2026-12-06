package app.fuwafocus

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Build
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.webkit.JavascriptInterface
import org.json.JSONObject

/**
 * The music strip on Android. Song title and play buttons come from the phone's current media session.
 * Android only shares that with an app the person has turned on under notification access, so [MediaListen]
 * exists for that switch. It does not read or keep notification text: there is no onNotificationPosted.
 * Nothing here uses the network. If access is off, every call returns nothing and the strip stays hidden.
 */
class MediaListen : NotificationListenerService()

object PhoneMedia {
  fun enabled(ctx: Context): Boolean {
    val flat = Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners") ?: return false
    val me = ComponentName(ctx, MediaListen::class.java).flattenToString()
    return flat.split(':').any { it.equals(me, ignoreCase = true) }
  }

  private fun controller(ctx: Context): MediaController? {
    if (!enabled(ctx)) return null
    return try {
      val msm = ctx.getSystemService(Context.MEDIA_SESSION_SERVICE) as MediaSessionManager
      val list = msm.getActiveSessions(ComponentName(ctx, MediaListen::class.java))
      list.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PLAYING } ?: list.firstOrNull()
    } catch (_: SecurityException) {
      null
    } catch (_: Exception) {
      null
    }
  }

  fun now(ctx: Context): String {
    val c = controller(ctx) ?: return ""
    val md = c.metadata
    val title = AppLabel.clean(md?.getString(MediaMetadata.METADATA_KEY_TITLE).orEmpty(), 120)
    val artist = AppLabel.clean(md?.getString(MediaMetadata.METADATA_KEY_ARTIST).orEmpty(), 80)
    val playing = c.playbackState?.state == PlaybackState.STATE_PLAYING
    val source = AppLabel.of(ctx, c.packageName.orEmpty(), 40)
    return JSONObject()
      .put("title", title)
      .put("artist", artist)
      .put("playing", playing)
      .put("source", source)
      .toString()
  }

  fun act(ctx: Context, what: String): Boolean {
    val controls = controller(ctx)?.transportControls ?: return false
    val playing = controller(ctx)?.playbackState?.state == PlaybackState.STATE_PLAYING
    when (what) {
      "toggle" -> if (playing) controls.pause() else controls.play()
      "next" -> controls.skipToNext()
      "prev" -> controls.skipToPrevious()
      else -> return false
    }
    return true
  }

  fun open(ctx: Context): Boolean {
    val pending = controller(ctx)?.sessionActivity ?: return false
    return try {
      pending.send()
      true
    } catch (_: Exception) {
      false
    }
  }

  /** Opens Android's own notification-access page for this app. Call only after the page has explained it. */
  fun ask(activity: Activity) {
    activity.runOnUiThread {
      val list = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
      val detail = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
          .putExtra(
            Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
            ComponentName(activity, MediaListen::class.java).flattenToString()
          )
      } else {
        list
      }
      try {
        activity.startActivity(detail)
      } catch (_: Exception) {
        try {
          activity.startActivity(list)
        } catch (_: Exception) {
          /* this phone has no such page; the strip stays hidden */
        }
      }
    }
  }

  class Bridge(private val activity: Activity) {
    @JavascriptInterface fun allowed(): Boolean = enabled(activity)

    @JavascriptInterface fun ask() = ask(activity)

    @JavascriptInterface fun now(): String = now(activity)

    @JavascriptInterface fun act(what: String?): Boolean = act(activity, what ?: "")

    @JavascriptInterface fun open(): Boolean = open(activity)
  }
}
