package app.fuwafocus

import android.app.Activity
import android.view.WindowManager
import android.webkit.JavascriptInterface

/**
 * Keeps the screen on while a session is running, the native way (FLAG_KEEP_SCREEN_ON on the app's window).
 * The web view's own wake lock isn't dependable on Android, and this one also lets go by itself whenever the
 * app isn't on screen. The page calls keep(true) when the timer starts and keep(false) when it stops.
 */
object ScreenAwake {
  class Bridge(private val activity: Activity) {
    @JavascriptInterface
    fun keep(on: Boolean) {
      activity.runOnUiThread {
        if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      }
    }
  }
}
