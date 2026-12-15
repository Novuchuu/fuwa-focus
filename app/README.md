# Fuwa Focus (app)

A soft, floral focus timer and habit tracker. This folder is the real app: a Tauri 2 shell around a
SvelteKit + TypeScript interface, so one codebase builds the desktop app and the Android app.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer.

    npm install
    npm run dev          # the interface alone, in a browser at http://localhost:1420

To run it as a desktop window you also need Rust (https://rustup.rs) and, on Windows, the
"Desktop development with C++" build tools and WebView2 (already present on Windows 11):

    npm run tauri dev    # desktop window with live reload
    npm run tauri build  # installer in src-tauri/target/release/bundle

Android needs Android Studio with the SDK and NDK:

    npm run tauri android init
    npm run tauri android dev

## Where things are

    src/app.css                all styling; each theme is one :root[data-skin="..."] block of colour tokens
    src/lib/skins.ts           theme list (name, swatch)
    src/lib/store.svelte.ts    saved state and save(); the only file that touches storage
    src/lib/timer.svelte.ts    timer logic: ticking, finishing, petals, breaks, flip-to-focus, chime, custom timers
    src/lib/styles.ts          the four timer styles (Pomodoro, Simple timer, Habit length, Flowtime) and their wording
    src/lib/habits.ts          week / month / grid calculations for habits, and minute targets (creditSession)
    src/lib/NowPlaying.svelte  the music strip (Windows media keys, or Android notification access)
    src/lib/apps.ts            opt-in: which programs were in front during focus (Windows, or Android usage access)
    src-tauri/src/release.rs   Windows: optional signed update from this repo's GitHub releases
    src-tauri/src/lib.rs       native commands: widget data, media_now / media_act (music strip), front_app
    src-tauri/src/front.rs     the program in front, and bringing a program's window forward (Windows)
    src-tauri/src/update.rs    update from the project folder on this PC (Settings > Updates)
    ..\tools\updater.ps1       the update window that builds, installs and reopens the app
    src/lib/clock.svelte.ts    today's date as state, so an app left open overnight moves on at midnight
    src/lib/Bouquet.svelte     the growing bouquet (canvas)
    src/lib/Mascot.svelte      the companion's face and speech line
    src/lib/companions/        one file per built-in companion pack: name, sound and everything they say
    src/lib/pack.ts            the shape of a pack
    src/lib/looks.ts           finds the packs and hands out their images, sound and words
    src/lib/lines.ts           the eight moments a companion speaks at
    COMPANIONS.md              how to add a built-in companion pack (npm run new-companion)
    src/lib/mine.svelte.ts     companions and sounds people make in the app: files in IndexedDB, picture and
                               sound checks, and face() / pose() / linesOf() / speak() for any companion
    src/lib/CompanionMaker.svelte  the Make your own form in Personalize
    src/lib/DurationRibbon.svelte  the Simple timer's length slider
    src/lib/share.ts           .fuwa files (share a companion or sound) and backups with pictures and sounds;
                               everything opened is checked again
    src/lib/ShareSheet.svelte, ImportView.svelte, CompanionSummary.svelte   share, open, and "see everything"
    src/lib/labels.ts          names for pictures, moments and voice clips, shared by those screens
    src/lib/CompanionMaker.svelte, StartFrom.svelte, PictureCrop.svelte, Recorder.svelte, TryIt.svelte,
      OutfitEditor.svelte      the companion maker and its screens
    src-tauri/src/files.rs     desktop: save a file to Downloads (checked name, never overwrites), show it
    src-tauri/gen/android/app/src/main/java/app/fuwafocus/FileBridge.kt   phone: share menu and Downloads
    art-source/                full-size original art; not shipped in the app. store/ holds the Play Store banner
    src/lib/TimerPanel.svelte  Timer tab
    src/lib/HabitsPanel.svelte, HabitCard.svelte   Habits tab
    src/lib/colors.ts, ColorPick.svelte   the eight habit colours and the picker in a habit's Edit form
    src/lib/GoalFields.svelte  the "how often + minutes" fields shared by the habit forms
    src/lib/dates.ts           date keys, the current week, clock text
    src/lib/PersonalizePage.svelte Settings → Personalize: themes, companions, sounds, and adding your own
    src/lib/Onboarding.svelte  first-run question (one habit, or skip)
    src/lib/native.ts          notifications, widget data, and the desktop window (title, keep on top);
                               does nothing in a plain browser
    src/lib/audio.ts, sounds.ts chimes, background sounds and each companion's own sound, generated in code;
                               also plays sounds and voice clips people added
                               (no audio files)
    src/lib/SettingsPanel.svelte  Settings screen: flip to focus, sound, reminder, backup
    src/lib/together.ts        the All together view's numbers: weeks per habit, Misc, the session list, the recap line
    src/lib/AllHabits.svelte   Habits > All together, and the pages it opens
    src/lib/Overview.svelte    All together itself: the companion's line, three numbers, one row per habit
    src/lib/WeekChart.svelte, HabitPage.svelte   a habit's 8-week chart, and its own page with every session
    src/lib/fmt.ts             short dates and times, and short petal counts (1.4k)
    src/lib/notes.ts           the notebook's notes: questions and answers, weeks, search, Hana's pick
    src/lib/NotebookPanel.svelte, NoteItem.svelte   the Notebook tab, and one note in it
    src/lib/NavIcon.svelte     the top bar's icons
    src/lib/insights.ts, Insights.svelte   Habits > All together > Looking back: totals, twelve weeks, usual week, each habit and program by day, apps
    src/lib/startLink.ts       fuwa-focus://start?task=… fills the timer's task (see the repo README)
    src-tauri/src/lib.rs      save, backup, and mine commands. The files themselves live in sibling fuwa-core
    src/tests/                 automated tests for the timer and saved data
    src/lib/Backup.svelte      back up and restore as text
    src/routes/+page.svelte    page shell: top bar, swipe between screens, Space to start and pause
    src-tauri/                 the native shell (window size, app name, icons)
    src-tauri/capabilities/    what the page may ask the shell to do: default.json everywhere, desktop.json on desktop only
    app-icon.png               icon source; `npm run tauri icon app-icon.png` regenerates every icon size,
                               including the Android and iOS ones (only the desktop sizes are checked in)

## Tests

    npm test
    npm run verify       # type check + tests + production build, the one to run before a release

Runs the checks in `src/tests`: the timer catching up after the phone slept or the app closed, petals,
flip to focus, Misc, and that saved data and backups are cleaned on the way in. `npm run verify` fails if
svelte-check reports a warning. Run it before a release
and after any change to `timer.svelte.ts` or `store.svelte.ts`.

In `npm run dev` two extra controls appear, marked "Dev only": a fast clock (one minute per second) and a
button that stands in for turning the phone face down.

## Android pieces

- **Timer in the background.** The clock is stored as an end time (`timer.svelte.ts`), so it is still right after
  Android freezes the page. A notification is scheduled for that end time, and the session is credited the
  next time the app opens. `S.run` keeps the session across the app being closed.
- **Daily reminder.** A repeating notification at the chosen time (Advanced on the Timer screen).
- **Home-screen widget.** Lives in the generated Android project, which `tauri android init` creates once and
  then leaves alone:
  `src-tauri/gen/android/app/src/main/java/app/fuwafocus/FocusWidget.kt`, `res/layout/focus_widget.xml`,
  `res/xml/focus_widget_info.xml`, `res/drawable/focus_widget_bg.xml`, a `<receiver>` in `AndroidManifest.xml`
  and an `onPause` in `MainActivity.kt`. The page sends it a summary through the `save_widget` command in
  `src-tauri/src/lib.rs`. To remove the widget, delete those four files and the two marked edits.
- **Exact alarms.** The manifest uses `USE_EXACT_ALARM` (API 33+) and `SCHEDULE_EXACT_ALARM` with `maxSdkVersion="32"` so session-end and daily reminder notifications can fire on time. `ExactAlarm.kt` checks `canScheduleExactAlarms()`; if the person revoked exact alarms on older Android, scheduling falls back to inexact delivery. See `docs/play-store.md` for Play Console wording.
  Google allows this for timer apps; it has to be declared in the Play Console at submission.

## Security

- **No network.** The app makes no requests. Fonts are bundled, and there is no analytics or tracking. All data stays on the device.
- **Content Security Policy** (`svelte.config.js`): the page can only load its own bundled files. Loosen it one line at a time, only when a feature needs it.
- **Reads from other programs are narrow.** The music strip reads title, artist and play state; app tracking
  reads a program's file name, only while switched on and only during focus sessions. Neither leaves the device.
- **Minimal native permissions** (`src-tauri/capabilities/default.json`): Tauri's core defaults plus notifications. The one custom command, `save_widget`, only writes a size-capped summary into the app's private folder. Add a plugin or permission only for a feature that uses it.
- **Saved data and backups are untrusted** (`src/lib/store.svelte.ts`): `sanitize()` rebuilds them field by field on load and on restore.
- **No `{@html}`.** User text (habit names, notes, timer names) is always rendered as text. Keep it that way.
- **Secrets stay out of git.** Signing keys and `.env` files are ignored. Never put a key or password in the source; the app is easy to unpack.
- **Dependencies:** install with `npm ci` so the lockfile is respected, and run `npm audit` before a release.

## Desktop pieces

- **Installing and updating.** `..\Install Fuwa Focus.bat`, `..\Update desktop app.bat` and Settings > Updates all
  open `..\tools\updater.ps1`: a small window that runs `npm run tauri build -- --bundles nsis`, installs the
  result from `src-tauri\target\release\bundle\nsis\` (silently when updating) and reopens the app. Saved data
  lives in the user profile under the app identifier, so it survives reinstalling and uninstalling.
- **Notifications.** The notification plugin cannot schedule on desktop, so nothing is scheduled there. The page
  keeps running in the background on a PC, and posts a notification itself when a session or break ends while
  the window is not in front (`notifyNow` in `native.ts`).
- **Music strip.** `media_now` and `media_act` ask Windows for its current media session (title, artist, play
  state) and press its buttons. The title comes from another program, so the page only ever shows it as text.
- **Apps used while focusing.** Off by default. `front_app` returns the file name of the program in front;
  `apps.ts` samples it every 5 seconds while a focus session counts. Names and seconds only.
- **Window.** The time left is written to the window title, so it shows in the taskbar. Settings has
  "Keep this window on top". Space starts and pauses. Flip to focus and the daily reminder are phone-only.

## Status

Checked on 16 November 2026: type check (`npm run check`), 66 tests (`npm test`) and the production build
(`npm run build`) all pass. The built interface was also driven in a browser through 58 checks at phone,
desktop-window and wide sizes. The Android APK was last built on 12 November 2026 (`..\build-apk.bat`).
