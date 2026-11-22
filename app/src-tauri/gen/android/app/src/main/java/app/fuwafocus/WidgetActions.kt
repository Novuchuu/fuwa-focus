package app.fuwafocus

import android.content.Intent
import android.webkit.JavascriptInterface
import org.json.JSONObject

/*
 * A widget tap opens the app with an action ("start" a habit, "pause", open the "notebook" or a tab). The
 * activity hands the intent here; the page asks once with window.FuwaWidget.take() and carries it out
 * (src/lib/native.ts takeWidgetAction, src/routes/+page.svelte widgetTap). Only these actions, with a short
 * plain argument, are ever passed on.
 */
object WidgetActions {
  const val EXTRA_ACT = "fuwa_act"
  const val EXTRA_ARG = "fuwa_arg"
  private val ACTS = setOf("start", "pause", "resume", "skip", "notebook", "open")
  private val ARG = Regex("^[A-Za-z0-9_-]{0,64}$")

  @Volatile private var pending: String? = null

  fun take(intent: Intent?) {
    val act = intent?.getStringExtra(EXTRA_ACT) ?: return
    val arg = intent.getStringExtra(EXTRA_ARG) ?: ""
    if (act !in ACTS || !ARG.matches(arg)) return
    pending = JSONObject().put("act", act).put("arg", arg).toString()
    /* Handled once: a later restart of the activity must not repeat it. */
    intent.removeExtra(EXTRA_ACT)
  }

  /** What the page reads. Empty when there is nothing to do. */
  class Bridge {
    @JavascriptInterface
    fun take(): String {
      val p = pending ?: return ""
      pending = null
      return p
    }
  }
}
