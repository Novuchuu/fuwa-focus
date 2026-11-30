package app.fuwafocus

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.widget.RemoteViews
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import org.json.JSONObject

/**
 * Home-screen widget: today's focused minutes and the first few habits. Tapping it opens the app.
 *
 * The widget cannot read the app's page storage, so the app writes a small summary to widget.json in its
 * private data folder (the save_widget command in src-tauri/src/lib.rs) and the widget reads that file.
 */
class FocusWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) manager.updateAppWidget(id, render(context))
    try { FuwaWidgets.scheduleMidnight(context) } catch (_: Exception) {}
  }

  override fun onDisabled(context: Context) = FuwaWidgets.cancelMidnight(context)

  companion object {
    /** Redraw every placed widget. Called when the app goes to the background. */
    fun refresh(context: Context) {
      try {
        val manager = AppWidgetManager.getInstance(context)
        val ids = manager.getAppWidgetIds(ComponentName(context, FocusWidget::class.java))
        if (ids.isNotEmpty()) manager.updateAppWidget(ids, render(context))
      } catch (e: Exception) {
        // A widget problem must never disturb the app itself.
      }
    }

    private fun render(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.focus_widget)
      var summary = "Tap to start a session"
      var lines = ""
      try {
        val file = File(context.dataDir, "widget.json")
        if (file.exists()) {
          val json = JSONObject(file.readText())
          // A summary written on an earlier day still lists the habits, but nothing counts as done today.
          val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
          val fresh = json.optString("d") == today
          val minutes = if (fresh) json.optInt("min", 0) else 0
          summary = "Today: $minutes min focused"
          val habits = json.optJSONArray("habits")
          if (habits != null) {
            val text = StringBuilder()
            for (i in 0 until minOf(habits.length(), 5)) {
              val habit = habits.optJSONObject(i) ?: continue
              val done = fresh && habit.optBoolean("done", false)
              if (text.isNotEmpty()) text.append('\n')
              text.append(if (done) "● " else "○ ").append(habit.optString("name"))
            }
            lines = text.toString()
          }
        }
      } catch (e: Exception) {
        // Unreadable summary: fall back to the default text.
      }
      views.setTextViewText(R.id.widget_summary, summary)
      views.setTextViewText(R.id.widget_habits, lines)

      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
      if (launch != null) {
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        views.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(context, 0, launch, flags))
      }
      return views
    }
  }
}
