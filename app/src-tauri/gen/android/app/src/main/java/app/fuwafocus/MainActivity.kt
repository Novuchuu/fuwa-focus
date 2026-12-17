package app.fuwafocus

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.wifi.WifiManager
import android.os.Bundle
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import android.webkit.JavascriptInterface
import androidx.appcompat.app.AppCompatActivity
import app.fuwa.core.AwayPicker
import app.fuwa.core.LocalNetworkPermission
import app.fuwa.core.BackgroundSync
import app.fuwa.core.padForSystemBars

class MainActivity : TauriActivity() {
  private val localNetwork = LocalNetworkPermission(this)

  // Sync: many phones drop broadcasts on the Wi-Fi unless an app asks for them. While the app is open it does,
  // so other devices can find this phone (phone-to-phone sync); let go as soon as it's in the background.
  private var wifiLock: WifiManager.MulticastLock? = null
  private var web: WebView? = null
  private var awayPicker: AwayPicker? = null

  override fun onResume() {
    super.onResume()
    // A background tick only sets a flag. The page syncs, then clears it. No notification.
    if (BackgroundSync.due(this)) {
      web?.evaluateJavascript("window.__fuwaBackgroundSync&&window.__fuwaBackgroundSync()", null)
    }
    try {
      val lock = wifiLock ?: (applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager)
        .createMulticastLock("fuwa-sync").also { it.setReferenceCounted(false); wifiLock = it }
      lock.acquire()
    } catch (_: Exception) {
      // No Wi-Fi here: sync just won't find anything.
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    // Fuwa Focus: keep the opening screen up until the app's first picture is ready (Launch.kt).
    Launch.starting()
    super.onCreate(savedInstanceState)
    // Clear of the status bar, the gesture bar and the keyboard. The page colour stays this app's.
    padForSystemBars()
    Launch.hold(this)
    awayPicker = AwayPicker(this as AppCompatActivity)
    // Fuwa Focus: opened from a home-screen widget (WidgetActions.kt) or the PC's pairing QR code (PairLinks.kt).
    WidgetActions.take(intent)
    PairLinks.take(intent)
  }

  // Fuwa Focus: a widget tap while the app is already open.
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    WidgetActions.take(intent)
    PairLinks.take(intent)
  }

  // Fuwa Focus: redraw the home-screen widgets whenever the app goes to the background.
  override fun onPause() {
    super.onPause()
    try { wifiLock?.release() } catch (_: Exception) {}
    FocusWidget.refresh(this)
    FuwaWidgets.refreshAll(this)
  }

  // Fuwa Focus: let the page share and save files (FileBridge.kt) and pick up widget taps (WidgetActions.kt).
  // The web view only loads the app's own pages.
  @SuppressLint("JavascriptInterface")
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    localNetwork.attach(webView)
    web = webView
    webView.addJavascriptInterface(BackgroundBridge(this), "FuwaBackground")
    webView.addJavascriptInterface(FileBridge(this), "FuwaFiles")
    webView.addJavascriptInterface(WidgetActions.Bridge(), "FuwaWidget")
    // The timer on the lock screen (LiveTimer.kt) and the app icon picker (IconSwitcher.kt).
    webView.addJavascriptInterface(LiveTimer.Bridge(this), "FuwaLive")
    webView.addJavascriptInterface(IconSwitcher.Bridge(this), "FuwaIcon")
    // Keep the screen on while a session runs (ScreenAwake.kt).
    webView.addJavascriptInterface(ScreenAwake.Bridge(this), "FuwaScreen")
    // A scanned pairing link from the PC (PairLinks.kt).
    webView.addJavascriptInterface(PairLinks.Bridge(this), "FuwaPair")
    // "Update from the PC" (UpdateInstaller.kt): hands a copied update to Android's installer.
    webView.addJavascriptInterface(UpdateInstaller.Bridge(this), "FuwaUpdate")
    // The music strip (MediaListen.kt) and which app is in front during focus (UsageBridge.kt).
    webView.addJavascriptInterface(PhoneMedia.Bridge(this), "FuwaMedia")
    webView.addJavascriptInterface(UsageBridge.Bridge(this), "FuwaUsage")
    // The page's first picture is ready, so the opening screen can go (Launch.kt).
    webView.addJavascriptInterface(Launch.Bridge(this), "FuwaLaunch")
    webView.addJavascriptInterface(ExactAlarm.Bridge(this), "FuwaExactAlarm")
    awayPicker?.let { webView.addJavascriptInterface(it.js, "FuwaAway") }
  }
}

/** The page asks whether a background tick is waiting. The alarm itself shows nothing. */
class BackgroundBridge(private val activity: MainActivity) {
  @JavascriptInterface fun due(): Boolean = BackgroundSync.due(activity)

  @JavascriptInterface fun clearDue() {
    BackgroundSync.clearDue(activity)
  }

  @JavascriptInterface fun setEnabled(on: Boolean) {
    BackgroundSync.setEnabled(activity, on)
  }
}
