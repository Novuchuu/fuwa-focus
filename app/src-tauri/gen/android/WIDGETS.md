# Fuwa Focus home-screen widgets

Nine widgets, all reading the same `widget.json` the app already writes (v2, still readable by the old FocusWidget).

| Widget | Size | Tap does |
|---|---|---|
| Start (Hana + next habit, 2 start chips) | 4×2 | chip starts that habit's timer |
| Today ring | 2×2 | opens Habits |
| Petals | 2×2 | opens Settings → Personalize |
| Session (live countdown) | 4×1 | ▶ starts / ❚❚ pauses |
| This week (dots per habit) | 4×2 | opens Habits |
| Hana's note pick | 4×2 | opens the Notebook |
| Quick start | 2×1 | starts your next habit |
| Hello | 2×1 | opens the Timer |
| Random note (a new note each day) | 4×2, resizable | opens the Notebook at that note; ↻ shows another without opening the app |

## Install

1. Copy `main/java/app/fuwafocus/*.kt` and `main/res/**` into `app/src-tauri/gen/android/app/src/main/` (same paths). `MainActivity.kt` and `FileBridge.kt` replace the existing ones.
2. Paste `manifest-widgets.xml` inside `<application>` in `AndroidManifest.xml`.
3. Build the APK, long-press the home screen → Widgets → Fuwa Focus.

## Safety

- Widgets are not exported (`exported="false"`); their tap intents are `FLAG_IMMUTABLE` and go only to MainActivity.
- MainActivity accepts only `start|pause|notebook|open` with an id matching `[A-Za-z0-9_-]{0,64}`, removes the extra after reading it, and hands it to the page once. The page checks the habit id exists before using it.
- `widget.json` is capped at 16 KB and only holds names, counts, the short note pick (≤200 chars) and the Random note widget's handful (8 notes, ≤160 chars each; `widgetSummary` drops notes to stay under 15 KB).
- The Random note's ↻ is a broadcast to its own (not exported) receiver; which note each widget shows is kept in the app's private `fuwa_random_note` preferences.

## Not testable here

The Kotlin and XML were checked for matching ids and well-formed XML, but they have not been compiled. If the build complains, paste the error to Claude.
