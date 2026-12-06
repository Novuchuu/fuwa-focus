package app.fuwafocus

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.DateFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/*
 * Fuwa Focus home-screen widgets. The page writes a small summary to widget.json (save_widget in
 * src-tauri/src/lib.rs, built in src/lib/store.svelte.ts widgetSummary); these only read it and draw.
 * A tap opens the app with an action (WidgetActions.kt), which the page carries out. Nothing here talks to
 * the network or reads anything else.
 *
 * Nine widgets: Start, Today, Garden, Session, Week, Notebook, Quick start, Hana says, Random note.
 * Each is a provider class at the bottom, listed in AndroidManifest.xml with its res/xml/w_*_info.xml.
 *
 * A new day needs no app: the summary also holds the next few days (`ahead`), read() swaps in the one for the
 * date it is now, and a quiet alarm just after midnight (DayChange below) redraws everything.
 */
internal object FuwaWidgets {
  val PROVIDERS: List<Class<out AppWidgetProvider>> = listOf(
    StartWidget::class.java, TodayWidget::class.java, GardenWidget::class.java, SessionWidget::class.java,
    WeekWidget::class.java, NoteWidget::class.java, QuickWidget::class.java, HelloWidget::class.java,
    RandomNoteWidget::class.java
  )

  /** The summary as it should look today, or null before the app has written one. The newest copy wins if both places exist. */
  fun read(ctx: Context): JSONObject? {
    val found = listOf(File(ctx.dataDir, "widget.json"), File(ctx.filesDir, "widget.json"))
      .filter { it.isFile && it.length() in 1..(16 * 1024) }
      .maxByOrNull { it.lastModified() } ?: return null
    return try { forToday(JSONObject(found.readText(Charsets.UTF_8))) } catch (e: Exception) { null }
  }

  /** Today on this phone, "2026-11-30". */
  fun today(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

  /**
   * The summary was written on an earlier day (the app hasn't been opened since midnight): lay today's entry from
   * `ahead` over it. Past the last one (a week or more away), at least nothing counts as done today. The greeting
   * always follows the clock ("Good morning" in the morning, whenever it was written).
   */
  fun forToday(s: JSONObject): JSONObject {
    val t = today()
    if (s.optString("d") != t) {
      val ahead = s.optJSONArray("ahead")
      val entry = (0 until (ahead?.length() ?: 0)).mapNotNull { ahead!!.optJSONObject(it) }.firstOrNull { it.optString("d") == t }
      if (entry != null) {
        for (k in entry.keys()) s.put(k, entry.get(k))
      } else {
        s.put("d", t)
        s.put("min", 0)
        s.put("done", 0)
        s.put("pick", JSONObject.NULL)
        val habits = s.optJSONArray("habits") ?: JSONArray()
        for (i in 0 until habits.length()) habits.optJSONObject(i)?.apply { put("done", false); put("today", 0) }
        s.put("hello2", "Gently does it ✿")
      }
    }
    if (s.has("you")) {
      val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
      val hi = if (hour < 5) "Up late" else if (hour < 12) "Good morning" else if (hour < 18) "Good afternoon" else "Good evening"
      val you = s.optString("you")
      s.put("hello", if (you.isNotEmpty()) "$hi, $you" else hi)
    }
    return s
  }

  /**
   * Ask Android to wake DayChange just after the next midnight. A plain RTC alarm doesn't wake a sleeping phone:
   * it goes off the next time the phone is awake anyway, so it costs no battery. Setting it again replaces it.
   */
  fun scheduleMidnight(ctx: Context) {
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val next = Calendar.getInstance().apply {
      add(Calendar.DAY_OF_YEAR, 1)
      set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 5); set(Calendar.MILLISECOND, 0)
    }
    am.set(AlarmManager.RTC, next.timeInMillis, midnightIntent(ctx))
  }

  /** No Fuwa Focus widget left on the home screen: no need for the alarm. */
  fun cancelMidnight(ctx: Context) {
    val mgr = AppWidgetManager.getInstance(ctx)
    if ((PROVIDERS + FocusWidget::class.java).any { mgr.getAppWidgetIds(ComponentName(ctx, it)).isNotEmpty() }) return
    (ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager)?.cancel(midnightIntent(ctx))
  }

  private fun midnightIntent(ctx: Context): PendingIntent {
    val i = Intent(ctx, DayChange::class.java).apply { action = DayChange.MIDNIGHT }
    return PendingIntent.getBroadcast(ctx, 9002, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /** Redraw every placed widget (called when the app goes to the background). */
  fun refreshAll(ctx: Context) {
    val mgr = AppWidgetManager.getInstance(ctx)
    for (cls in PROVIDERS) {
      val ids = mgr.getAppWidgetIds(ComponentName(ctx, cls))
      if (ids.isEmpty()) continue
      ctx.sendBroadcast(Intent(ctx, cls).apply {
        action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
      })
    }
  }

  /** Open the app and ask it to do `act` (see WidgetActions). Each distinct tap gets its own request code. */
  fun open(ctx: Context, act: String, arg: String = "", code: Int): PendingIntent {
    val i = Intent(ctx, MainActivity::class.java).apply {
      action = "app.fuwafocus.WIDGET.$code"
      putExtra(WidgetActions.EXTRA_ACT, act)
      putExtra(WidgetActions.EXTRA_ARG, arg)
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  fun night(ctx: Context) =
    (ctx.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

  fun color(s: String?, fallback: Int): Int = try { if (s.isNullOrEmpty()) fallback else Color.parseColor(s) } catch (e: Exception) { fallback }

  /** 1,450 → 1.4k, 12,300 → 12k, 1,250,000 → 1.2M; rounded down, like the app. */
  fun compact(n: Long): String = when {
    n < 1000 -> n.coerceAtLeast(0).toString()
    n < 10_000 -> trim(Math.floor(n / 100.0) / 10) + "k"
    n < 1_000_000 -> (n / 1000).toString() + "k"
    n < 10_000_000 -> trim(Math.floor(n / 100_000.0) / 10) + "M"
    else -> (n / 1_000_000).toString() + "M"
  }
  private fun trim(v: Double) = if (v % 1.0 == 0.0) v.toLong().toString() else v.toString()

  fun timeOf(ctx: Context, at: Long): String = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(at))

  /** The companion's face, cut into a circle. Companions people made fall back to Hana here. */
  fun face(ctx: Context, look: String?, size: Int = 128): Bitmap {
    val res = when (look) { "aoi" -> R.drawable.fuwa_face_aoi; "mochi" -> R.drawable.fuwa_face_mochi; else -> R.drawable.fuwa_face_default }
    val src = BitmapFactory.decodeResource(ctx.resources, res)
    val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val c = Canvas(out)
    /* The companion is cut out (see-through around them), so a soft tile in the theme's colour goes behind. */
    val tile = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ctx.getColor(R.color.w_face_tile) }
    c.drawCircle(size / 2f, size / 2f, size / 2f, tile)
    val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    val scaled = Bitmap.createScaledBitmap(src, size, size, true)
    p.shader = BitmapShader(scaled, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
    c.drawCircle(size / 2f, size / 2f, size / 2f, p)
    return out
  }

  /** The "2/4" ring for the Today widget. */
  fun ring(done: Int, total: Int, dark: Boolean, size: Int = 220): Bitmap {
    val b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val c = Canvas(b)
    val w = size * 0.1f
    val r = RectF(w, w, size - w, size - w)
    val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = w; strokeCap = Paint.Cap.ROUND }
    p.color = if (dark) 0xFF3D3C4C.toInt() else 0xFFE3E4EA.toInt()
    c.drawArc(r, 0f, 360f, false, p)
    if (total > 0 && done > 0) {
      p.color = 0xFF5AA383.toInt()
      c.drawArc(r, -90f, 360f * done / total, false, p)
    }
    val t = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = if (dark) Color.WHITE else 0xFF2C2B36.toInt(); textSize = size * 0.24f; textAlign = Paint.Align.CENTER; isFakeBoldText = true
    }
    c.drawText(if (total > 0) "$done/$total" else "–", size / 2f, size / 2f + t.textSize * 0.35f, t)
    return b
  }

  /** A five-petal flower for the Garden widget. */
  fun flower(size: Int = 200): Bitmap {
    val b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val c = Canvas(b)
    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFE2A6BD.toInt() }
    val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFC9789A.toInt(); style = Paint.Style.STROKE; strokeWidth = size * 0.02f }
    val cx = size / 2f
    val petal = RectF(cx - size * 0.13f, size * 0.06f, cx + size * 0.13f, size * 0.48f)
    for (i in 0 until 5) {
      c.save(); c.rotate(i * 72f, cx, cx); c.drawOval(petal, fill); c.drawOval(petal, line); c.restore()
    }
    c.drawCircle(cx, cx, size * 0.1f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFF3D58C.toInt() })
    return b
  }

  /** Seven dots for one habit's week, Sunday first: filled done, ringed not done, dashed still to come. */
  fun dots(states: JSONArray?, todayIndex: Int, tint: Int, dark: Boolean, d: Int = 40): Bitmap {
    val gap = d / 3
    val w = 7 * d + 6 * gap + 6
    val b = Bitmap.createBitmap(w, d + 6, Bitmap.Config.ARGB_8888)
    val c = Canvas(b)
    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = tint }
    val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = d * 0.1f; color = tint; alpha = 130 }
    val future = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE; strokeWidth = d * 0.08f; color = if (dark) 0xFF5D5B6C.toInt() else 0xFFCFCBD9.toInt()
      pathEffect = DashPathEffect(floatArrayOf(d * 0.18f, d * 0.12f), 0f)
    }
    val now = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = d * 0.07f; color = if (dark) Color.WHITE else 0xFF2C2B36.toInt() }
    for (i in 0 until 7) {
      val cx = 3 + i * (d + gap) + d / 2f
      val cy = 3 + d / 2f
      val r = d / 2f - d * 0.08f
      when (states?.optInt(i, 0) ?: 0) {
        1 -> c.drawCircle(cx, cy, r, fill)
        2 -> c.drawCircle(cx, cy, r, future)
        else -> c.drawCircle(cx, cy, r, ring)
      }
      if (i == todayIndex) c.drawCircle(cx, cy, r + d * 0.12f, now)
    }
    return b
  }

  /** Let the Session widget redraw itself when the session should be over. No exact-alarm permission needed. */
  fun wakeAt(ctx: Context, at: Long) {
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val ids = AppWidgetManager.getInstance(ctx).getAppWidgetIds(ComponentName(ctx, SessionWidget::class.java))
    val i = Intent(ctx, SessionWidget::class.java).apply {
      action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
      putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
    }
    val pi = PendingIntent.getBroadcast(ctx, 9001, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    am.set(AlarmManager.RTC, at + 1500, pi)
  }
}

/** Shared by all eight: read the summary once, draw each placed copy. */
abstract class FuwaWidget : AppWidgetProvider() {
  abstract fun build(ctx: Context, d: JSONObject?): RemoteViews
  /** For a widget whose drawing depends on which copy it is (Random note); most don't care. */
  open fun buildFor(ctx: Context, d: JSONObject?, id: Int): RemoteViews = build(ctx, d)

  override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
    val d = FuwaWidgets.read(ctx)
    for (id in ids) {
      try { mgr.updateAppWidget(id, buildFor(ctx, d, id)) } catch (e: Exception) { /* leave the last good drawing */ }
    }
    try { FuwaWidgets.scheduleMidnight(ctx) } catch (_: Exception) {}
  }

  override fun onDisabled(ctx: Context) = FuwaWidgets.cancelMidnight(ctx)
}

/**
 * A new day (the midnight alarm), the clock or time zone changed, the phone restarted or the app was updated:
 * redraw every widget for the day it is now, and set the next midnight alarm.
 */
class DayChange : BroadcastReceiver() {
  companion object { const val MIDNIGHT = "app.fuwafocus.MIDNIGHT" }

  override fun onReceive(ctx: Context, intent: Intent) {
    when (intent.action) {
      MIDNIGHT, Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> {
        FocusWidget.refresh(ctx)
        try { FuwaWidgets.refreshAll(ctx) } catch (_: Exception) {}
        try { FuwaWidgets.scheduleMidnight(ctx) } catch (_: Exception) {}
        try { app.fuwa.core.BackgroundSync.schedule(ctx) } catch (_: Exception) {}
      }
    }
  }
}

/** Start: the companion suggests what's next, with a start button for up to two habits not done today. */
class StartWidget : FuwaWidget() {
  override fun build(ctx: Context, d: JSONObject?): RemoteViews {
    val v = RemoteViews(ctx.packageName, R.layout.w_start)
    v.setImageViewBitmap(R.id.w_face, FuwaWidgets.face(ctx, d?.optString("look")))
    val habits = d?.optJSONArray("habits") ?: JSONArray()
    val total = habits.length()
    v.setTextViewText(R.id.w_title, d?.optString("hello2")?.takeIf { it.isNotEmpty() } ?: "Open Fuwa Focus to begin")
    v.setTextViewText(R.id.w_sub, if (total > 0) "${d?.optInt("done") ?: 0} of $total done today · ${d?.optInt("min") ?: 0} min" else "Add a habit in the app")
    val open = (0 until total).map { habits.getJSONObject(it) }.filter { !it.optBoolean("done") }.sortedBy { it.optInt("week") >= it.optInt("goal", 7) }
    val chips = listOf(R.id.w_chip1 to R.id.w_chip1_text, R.id.w_chip2 to R.id.w_chip2_text)
    for ((i, ids) in chips.withIndex()) {
      val h = open.getOrNull(i)
      if (h == null) { v.setViewVisibility(ids.first, View.GONE); continue }
      v.setViewVisibility(ids.first, View.VISIBLE)
      v.setTextViewText(ids.second, "▶  " + h.optString("name"))
      val tint = FuwaWidgets.color(h.optString("color"), 0xFF4C7D67.toInt())
      /* Habit colours are made for light cards; on the dark card they are lightened so the name stays readable. */
      v.setTextColor(ids.second, if (FuwaWidgets.night(ctx)) androidx.core.graphics.ColorUtils.blendARGB(tint, Color.WHITE, 0.4f) else tint)
      v.setContentDescription(ids.first, "Start " + h.optString("name"))
      v.setOnClickPendingIntent(ids.first, FuwaWidgets.open(ctx, "start", h.optString("id"), 100 + i))
    }
    v.setViewVisibility(R.id.w_alldone, if (total > 0 && open.isEmpty()) View.VISIBLE else View.GONE)
    v.setOnClickPendingIntent(R.id.w_root, FuwaWidgets.open(ctx, "open", "habits", 109))
    return v
  }
}

/** Today: a ring of habits done today, and today's minutes. */
class TodayWidget : FuwaWidget() {
  override fun build(ctx: Context, d: JSONObject?): RemoteViews {
    val v = RemoteViews(ctx.packageName, R.layout.w_today)
    val total = d?.optJSONArray("habits")?.length() ?: 0
    val done = d?.optInt("done") ?: 0
    v.setImageViewBitmap(R.id.w_ring, FuwaWidgets.ring(done, total, FuwaWidgets.night(ctx)))
    v.setContentDescription(R.id.w_ring, "$done of $total habits done today")
    v.setTextViewText(R.id.w_sub, "${d?.optInt("min") ?: 0} min today")
    v.setOnClickPendingIntent(R.id.w_root, FuwaWidgets.open(ctx, "open", "habits", 200))
    return v
  }
}

/** Garden: the petals, short form for big numbers. */
class GardenWidget : FuwaWidget() {
  override fun build(ctx: Context, d: JSONObject?): RemoteViews {
    val v = RemoteViews(ctx.packageName, R.layout.w_garden)
    val n = d?.optLong("petals") ?: 0L
    v.setImageViewBitmap(R.id.w_flower, FuwaWidgets.flower())
    v.setTextViewText(R.id.w_count, "✿ " + FuwaWidgets.compact(n))
    v.setContentDescription(R.id.w_root, "$n petals. Open the Garden")
    v.setOnClickPendingIntent(R.id.w_root, FuwaWidgets.open(ctx, "open", "shop", 300))
    return v
  }
}

/** Session: a running session counts down here, with pause. Otherwise: start a focus session. */
class SessionWidget : FuwaWidget() {
  override fun build(ctx: Context, d: JSONObject?): RemoteViews {
    val v = RemoteViews(ctx.packageName, R.layout.w_session)
    v.setImageViewBitmap(R.id.w_face, FuwaWidgets.face(ctx, d?.optString("look"), 96))
    val run = d?.optJSONObject("run")
    val endAt = if (run != null && !run.isNull("endAt")) run.optLong("endAt") else 0L
    val now = System.currentTimeMillis()
    val label = run?.optString("label")?.takeIf { it.isNotEmpty() } ?: "Focus"
    val mode = when (run?.optString("mode")) { "short", "long" -> "Break"; else -> label }
    if (run != null && run.optBoolean("on") && endAt > now) {
      v.setTextViewText(R.id.w_title, mode)
      v.setViewVisibility(R.id.w_clock, View.VISIBLE)
      v.setChronometer(R.id.w_clock, SystemClock.elapsedRealtime() + (endAt - now), null, true)
      v.setChronometerCountDown(R.id.w_clock, true)
      v.setTextViewText(R.id.w_sub, "until " + FuwaWidgets.timeOf(ctx, endAt))
      v.setTextViewText(R.id.w_btn, "❚❚")
      v.setContentDescription(R.id.w_btn, "Pause")
      v.setOnClickPendingIntent(R.id.w_btn, FuwaWidgets.open(ctx, "pause", "", 400))
      FuwaWidgets.wakeAt(ctx, endAt)
    } else if (run != null && run.optBoolean("on") && run.optBoolean("flow")) {
      v.setTextViewText(R.id.w_title, label)
      v.setViewVisibility(R.id.w_clock, View.GONE)
      v.setTextViewText(R.id.w_sub, "Flowing. Stop when you're ready.")
      v.setTextViewText(R.id.w_btn, "❚❚")
      v.setContentDescription(R.id.w_btn, "Pause")
      v.setOnClickPendingIntent(R.id.w_btn, FuwaWidgets.open(ctx, "pause", "", 400))
    } else {
      val paused = run != null && run.optBoolean("began") && !run.optBoolean("on")
      v.setTextViewText(R.id.w_title, if (paused) "$label · paused" else "Ready when you are")
      v.setViewVisibility(R.id.w_clock, View.GONE)
      val left = run?.optInt("left") ?: 0
      v.setTextViewText(R.id.w_sub, if (paused) "${(left + 59) / 60} min left" else "Focus ${d?.optInt("focus", 25) ?: 25} min · $label")
      v.setTextViewText(R.id.w_btn, "▶")
      v.setContentDescription(R.id.w_btn, if (paused) "Carry on" else "Start a focus session")
      v.setOnClickPendingIntent(R.id.w_btn, FuwaWidgets.open(ctx, "start", "", 401))
    }
    v.setOnClickPendingIntent(R.id.w_root, FuwaWidgets.open(ctx, "open", "timer", 402))
    return v
  }
}

/** Week: each habit's week as seven dots, with how many days of its goal. */
class WeekWidget : FuwaWidget() {
  override fun build(ctx: Context, d: JSONObject?): RemoteViews {
    val v = RemoteViews(ctx.packageName, R.layout.w_week)
    v.removeAllViews(R.id.w_rows)
    val habits = d?.optJSONArray("habits") ?: JSONArray()
    val dark = FuwaWidgets.night(ctx)
    val todayIndex = java.util.Calendar.getInstance().get(java.util.Calendar.DAY_OF_WEEK) - 1
    for (i in 0 until minOf(habits.length(), 5)) {
      val h = habits.getJSONObject(i)
      val row = RemoteViews(ctx.packageName, R.layout.w_week_row)
      row.setTextViewText(R.id.w_name, h.optString("name"))
      row.setImageViewBitmap(R.id.w_dots, FuwaWidgets.dots(h.optJSONArray("days"), todayIndex, FuwaWidgets.color(h.optString("color"), 0xFF4C7D67.toInt()), dark))
      row.setTextViewText(R.id.w_count, "${h.optInt("week")}/${h.optInt("goal", 7)}")
      row.setContentDescription(R.id.w_dots, "${h.optString("name")}: ${h.optInt("week")} of ${h.optInt("goal", 7)} days this week")
      v.addView(R.id.w_rows, row)
    }
    v.setViewVisibility(R.id.w_empty, if (habits.length() == 0) View.VISIBLE else View.GONE)
    v.setOnClickPendingIntent(R.id.w_root, FuwaWidgets.open(ctx, "open", "habits", 500))
    return v
  }
}

/** Notebook: Hana's pick for today, if there is one. Tapping opens the Notebook. */
class NoteWidget : FuwaWidget() {
  override fun build(ctx: Context, d: JSONObject?): RemoteViews {
    val v = RemoteViews(ctx.packageName, R.layout.w_note)
    v.setImageViewBitmap(R.id.w_face, FuwaWidgets.face(ctx, d?.optString("look"), 80))
    val pick = d?.optJSONObject("pick")
    if (pick != null && pick.optString("text").isNotEmpty()) {
      val book = pick.optString("book")
      v.setTextViewText(R.id.w_title, "From your notebook" + if (book.isNotEmpty()) " · $book" else "")
      v.setTextViewText(R.id.w_text, pick.optString("text"))
      v.setTextViewText(R.id.w_action, if (pick.optString("kind") == "question") "Did you find out? Tap to answer ›" else "Still true? Tap to look ›")
    } else {
      v.setTextViewText(R.id.w_title, "Your notebook")
      v.setTextViewText(R.id.w_text, "Nothing to bring back today. Now and then, an older note shows up here.")
      v.setTextViewText(R.id.w_action, "Open the notebook ›")
    }
    v.setOnClickPendingIntent(R.id.w_root, FuwaWidgets.open(ctx, "notebook", "", 600))
    return v
  }
}

/** Quick start: one tap starts a focus session for the next habit. */
class QuickWidget : FuwaWidget() {
  override fun build(ctx: Context, d: JSONObject?): RemoteViews {
    val v = RemoteViews(ctx.packageName, R.layout.w_quick)
    val next = d?.optJSONObject("next")
    v.setTextViewText(R.id.w_title, "Focus ${d?.optInt("focus", 25) ?: 25}")
    v.setTextViewText(R.id.w_sub, next?.optString("name") ?: "Any habit")
    v.setContentDescription(R.id.w_root, "Start a ${d?.optInt("focus", 25) ?: 25} minute focus session" + (next?.let { " for " + it.optString("name") } ?: ""))
    v.setOnClickPendingIntent(R.id.w_root, FuwaWidgets.open(ctx, "start", next?.optString("id") ?: "", 700))
    return v
  }
}

/** Hana says: a tiny greeting. */
class HelloWidget : FuwaWidget() {
  override fun build(ctx: Context, d: JSONObject?): RemoteViews {
    val v = RemoteViews(ctx.packageName, R.layout.w_hello)
    v.setImageViewBitmap(R.id.w_face, FuwaWidgets.face(ctx, d?.optString("look"), 96))
    v.setTextViewText(R.id.w_title, d?.optString("hello")?.takeIf { it.isNotEmpty() } ?: "Hello")
    v.setTextViewText(R.id.w_sub, d?.optString("hello2")?.takeIf { it.isNotEmpty() } ?: "Gently does it ✿")
    v.setOnClickPendingIntent(R.id.w_root, FuwaWidgets.open(ctx, "open", "timer", 800))
    return v
  }
}

/*
 * Random note: one note from the notebooks, a new one each day. ↻ swaps in another straight away, on the home
 * screen. Tapping the note opens the app at it.
 *
 * The page hands over a handful of notes in widget.json ("notes", from src/lib/randomNote.ts, the same handful
 * all day). Which one this widget shows, and on which day it was picked, is kept here in the widget's own small
 * settings file, per widget, so two Random note widgets can show different notes. When the day changes (the
 * widget is redrawn at least every 30 minutes) a different note is picked.
 */
class RandomNoteWidget : FuwaWidget() {
  companion object {
    const val NEXT = "app.fuwafocus.RANDOM_NOTE_NEXT"
    private const val PREFS = "fuwa_random_note"
  }

  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  private fun todayKey(): String = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(Date())

  private fun pool(d: JSONObject?): List<JSONObject> {
    val a = d?.optJSONArray("notes") ?: return emptyList()
    return (0 until a.length()).mapNotNull { a.optJSONObject(it) }.filter { it.optString("id").isNotEmpty() && it.optString("t").isNotEmpty() }
  }

  /** Today's note for this widget: the one already picked today if it's still there, otherwise a new pick. */
  private fun current(ctx: Context, d: JSONObject?, id: Int, next: Boolean): JSONObject? {
    val notes = pool(d)
    if (notes.isEmpty()) return null
    val p = prefs(ctx)
    val shown = p.getString("id_$id", "") ?: ""
    val today = todayKey()
    if (!next && p.getString("day_$id", "") == today) {
      /* Today's note stays all day: from the newest summary when it's there (its words may have been edited),
         otherwise the copy kept when it was picked. */
      notes.firstOrNull { it.optString("id") == shown }?.let { return it }
      try { return JSONObject(p.getString("note_$id", "") ?: "") } catch (e: Exception) { }
    }
    /* Something other than what was on screen, when there is a choice. */
    val choices = notes.filter { it.optString("id") != shown }.ifEmpty { notes }
    val pick = choices[kotlin.random.Random.nextInt(choices.size)]
    p.edit().putString("id_$id", pick.optString("id")).putString("day_$id", today).putString("note_$id", pick.toString()).apply()
    return pick
  }

  override fun build(ctx: Context, d: JSONObject?): RemoteViews = buildFor(ctx, d, 0)

  override fun buildFor(ctx: Context, d: JSONObject?, id: Int): RemoteViews = draw(ctx, d, id, false)

  private fun draw(ctx: Context, d: JSONObject?, id: Int, next: Boolean): RemoteViews {
    val v = RemoteViews(ctx.packageName, R.layout.w_rnote)
    val n = current(ctx, d, id, next)
    if (n == null) {
      v.setTextViewText(R.id.w_title, "Your notebook")
      v.setViewVisibility(R.id.w_when, View.GONE)
      v.setTextViewText(R.id.w_text, "Your notes show up here.")
      v.setViewVisibility(R.id.w_next, View.GONE)
      v.setOnClickPendingIntent(R.id.w_root, FuwaWidgets.open(ctx, "notebook", "", 900))
      return v
    }
    val book = n.optString("b")
    v.setTextViewText(R.id.w_title, book.ifEmpty { "Loose notes" })
    val day = dayText(n.optString("d"))
    v.setViewVisibility(R.id.w_when, if (day.isEmpty()) View.GONE else View.VISIBLE)
    v.setTextViewText(R.id.w_when, "· $day")
    v.setTextViewText(R.id.w_text, n.optString("t"))
    v.setInt(R.id.w_text, "setMaxLines", lines(ctx, id))
    v.setViewVisibility(R.id.w_next, if (pool(d).size > 1) View.VISIBLE else View.GONE)
    /* ↻ comes back here (not to the app): a broadcast to this widget only, which can't be sent from outside. */
    val again = Intent(ctx, RandomNoteWidget::class.java).apply {
      action = NEXT
      putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
    }
    v.setOnClickPendingIntent(R.id.w_next, PendingIntent.getBroadcast(ctx, 100_000 + id, again, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
    /* Each widget's tap carries its own note, so each gets its own request code. */
    v.setOnClickPendingIntent(R.id.w_root, FuwaWidgets.open(ctx, "notebook", n.optString("id"), 200_000 + id))
    return v
  }

  /** "12 Oct", or "12 Oct 2025" from another year. */
  private fun dayText(key: String): String = try {
    val date = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).parse(key) ?: return ""
    val sameYear = key.take(4) == todayKey().take(4)
    java.text.SimpleDateFormat(if (sameYear) "d MMM" else "d MMM yyyy", java.util.Locale.getDefault()).format(date)
  } catch (e: Exception) { "" }

  /** How many lines of the note fit: more when the widget is made taller. */
  private fun lines(ctx: Context, id: Int): Int {
    val h = if (id == 0) 0 else AppWidgetManager.getInstance(ctx).getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0)
    return if (h <= 0) 3 else ((h - 64) / 21).coerceIn(2, 12)
  }

  override fun onReceive(ctx: Context, intent: Intent) {
    if (intent.action == NEXT) {
      val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
      if (id == AppWidgetManager.INVALID_APPWIDGET_ID) return
      try { AppWidgetManager.getInstance(ctx).updateAppWidget(id, draw(ctx, FuwaWidgets.read(ctx), id, true)) } catch (e: Exception) { }
      return
    }
    super.onReceive(ctx, intent)
  }

  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, options: Bundle) {
    try { mgr.updateAppWidget(id, buildFor(ctx, FuwaWidgets.read(ctx), id)) } catch (e: Exception) { }
  }

  override fun onDeleted(ctx: Context, ids: IntArray) {
    val e = prefs(ctx).edit()
    for (id in ids) e.remove("id_$id").remove("day_$id").remove("note_$id")
    e.apply()
  }
}
