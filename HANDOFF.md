# Fuwa Focus: where things stand (22 November 2026)

Written so that anyone picking this up, you or an assistant, can continue without the earlier chats.
`app/README.md` has the file-by-file map; this page has the state of the project and the order of work.

## State

| Piece | State |
| --- | --- |
| Interface (SvelteKit + TypeScript) | Working. Type check, 138 automated tests and the production build pass (19 Nov 2026). Earlier: 66 automated tests and the production build pass, and a 97-step browser run passed (16 Nov 2026). |
| Android app | Builds with `build-apk.bat`. Since 22 Nov 2026 signed with the release key in `signing\` (not in git; back it up). Phones with an earlier test-key build must uninstall once. |
| Windows desktop app | Compiles and packages on this PC: `Install Fuwa Focus.bat` produced `Fuwa Focus Setup.exe` on 16 Nov 2026. Behaviour inside the real window has only been checked by hand, not by tests. |
| Version control | Private GitHub repo `Novuchuu/fuwa-focus` (22 Nov 2026). The PC folder itself is not a git checkout; changes are pushed from a copy. Releases are tagged `v<version>`, see `RELEASING.md`. |
| Payments | None, on purpose: the app is free and stays free (decided 19 Nov 2026). The app talks to no server: the only network use is "add a sound from a link" and syncing with a paired device on the same Wi-Fi. |

## Changed on 27 November 2026

- **Random note widget** (`randomNote.ts`, `Widgets.kt RandomNoteWidget`, `res/layout/w_rnote*.xml`; option A on
  `focus-random-note/options.png`, picked 27 Nov): `widgetSummary` adds `notes`, a handful of 8 notes for the day
  (each note gets a day-seeded hash and the lowest win, so writing a note moves at most one in or out; hidden
  notebooks and photo-only notes are left out). The widget picks one per day per widget and remembers it in
  SharedPreferences `fuwa_random_note` (`id_<widget>`, `day_<widget>`, `note_<widget>`); a new day is noticed on the
  30-minute redraw. ↻ is the `RANDOM_NOTE_NEXT` broadcast. A tap sends `notebook` with the note's id, and
  `notebookGo` (`nav.svelte.ts`) opens its notebook at it. Kotlin compiled against android-all in the cloud; not
  tried on a phone yet.
- **Tasks** (`tasks.ts`, `TasksSection.svelte`, `TaskSheet.svelte`, `TimerPicker.svelte`): things to finish once, like
  "Lab 4", listed in All together above the habits. A task can belong to a habit (`Task.h`; new tasks start on
  None): its sessions then count for that habit and its notes go in that habit's notebook. The timer points at a
  task with `S.task` (device-only) plus `S.link` = the task's habit; `pickedTask()` only counts it while those still
  match. A finished session saves the task as `Session.t`, and "so far" minutes add up from those. Ticking off and
  deleting have Undo; done tasks show under "Done (n)". The Timer's habit dropdown is now one picker sheet: tasks on
  top, habit chips (with Misc) below. **`SYNC_FORMAT` is 4** (an older app would drop `tasks`).
- **Garden is now Settings → Personalize** (`PersonalizePage.svelte`, was `GardenPanel.svelte`). Four tabs now:
  Timer · Habits · Notebook · Settings. Personalize is the first row in Settings; Dark mode's "More themes ›" opens
  it at `#gThemes`. The petals and the Petals widget (still sends `open`/`shop`) open it through `settingsGo` in
  `nav.svelte.ts`. Widget label is "Fuwa Focus · Petals".
- **Edit habits calendars**: the S M T W T F S letters are gone. The month grid's class had been renamed to `.fCal`
  in 0.4.1 while the markup kept `.cal`, so the grid lost its columns; the markup uses `.fCal` again.

## Changed on 26 November 2026

- **Cursor jump** (`NoteComposer.svelte`): the autofocus `$effect` called `editor.focus()`, which reads the text, so
  every keystroke re-ran it and put the caret at the end. Now it focuses once, untracked. UI test
  `src/uitests/caret2.uitest.ts` fails on the old code and passes now.
- **Pasting pictures** (`MdEditor.svelte` `onfiles`): paste, drop, and `insertFromPaste` with files go to
  `NoteComposer.add`.
- **Drafts** (`drafts.svelte.ts`, `draft.json` via `load_draft`/`save_draft` in lib.rs/state.rs): keys `recall`,
  `new`, `edit:<id>`, `add:<id>`; restored by TimerPanel (reopens the recall box with its session), NotebookPanel
  (new note; opens the notebook at a note being edited) and NoteItem. `loadDrafts()` runs before `loadMine()` and
  `wanted()` includes draft media (`wanted(false)` for dropNoteFiles). Never synced.
- **Synced media show at once**: `ensureMedia` remembers misses; `loadMine` retries them.
- **What a sync brought**: `whatCame`/`cameText` in sync.ts → `sync.came` {from, text, at}. Shown by
  `SyncToast.svelte` (design A, picked 26 Nov, from the "Fuwa Focus – Sync popup and phone-to-phone pairing" canvas).
- **Phones host** (mesh groundwork): `sync::start` on all platforms; `p2p.rs` LISTEN_PORT, hello/paired carry
  `port` + `kind`, `Peer.kind`, port-0 peers go straight to discovery; `HostState` name is settable
  (`sync_set_name`, from the page's `deviceName()`); Android MainActivity holds a Wi-Fi multicast lock while open
  (`CHANGE_WIFI_MULTICAST_STATE`). The page hosts on phones (`startSyncHost`), and `begin` answers '' while busy
  (`hosting` tracks the host role). Phone pairing UI built from P1–P3 (approved with the explaining text taken out): SyncPage "Pair a
  device" on phones; pairing links from a phone carry `&t=phone` (`Target.kind`, `LinkInfo.kind`) so the scanning
  phone shows 📱. Fuwa Note has the same Rust/page groundwork but no "Show a code" on its phone screen yet. Rust test
  `two_phones_pair_and_either_can_start_a_sync`. Not tried between two real phones yet.
- **UI tests**: `src/uitests/*.uitest.ts` with `vitest.ui.config.js` (Svelte's browser build); `npm test` runs both.
  207 unit tests + 2 UI tests + 18 Rust p2p tests pass.

## Changed on 22 November 2026

### Version 0.2.0 (later the same day)
- **Sync versions** (`p2p.rs`): "hello" and the PC's "data" carry `v` (app version) and `f` (`SYNC_FORMAT`, now 2
  because habits gained `hide`). Different formats exchange nothing: the PC answers "version", the phone's
  `open` fails with `VERSION <v> <f> <apk>`, and both note the other's version in `peers.json` (`version`,
  `format`, `apk`). **Bump `SYNC_FORMAT` whenever the synced data's shape changes.** The page:
  `versionState()` in `syncRun.svelte.ts`; banner on the PC in `+page.svelte`; cards on the phone in `SyncPage.svelte`.
- **Update from the PC:** connection mode `UPDT` sends `apk/fuwa-focus-latest.apk` in 1 MB pieces, only when
  `apk/fuwa-focus-latest.version` (written by `build-apk.bat`) matches the PC app's version (`update.rs phone_app`).
  The phone saves it to `cache/updates/` and `UpdateInstaller.kt` hands it to Android's installer
  (`REQUEST_INSTALL_PACKAGES`, the existing FileProvider).
- **Syncing more often:** `startAutoSync()` (every 3 minutes while open, and 20 s after a `save()` via `onChange`).
- **Windows tray and autostart:** `pc.rs` (tray menu, `reg.exe` Run key with `--hidden`, close-to-tray). Tauri's
  `tray-icon` feature is on for Windows only. Setting `tray` is device-only.
- **Hidden notebooks:** `Habit.hide`; ⋯ menu in the corner of a notebook (NotebookPanel.svelte); "Hidden notebooks" view.
- **Tapping the current tab** goes back to its first page (`nav.svelte.ts homeTaps`).
- **Timer styles:** Flowtime removed (`styles.ts`); the Timer ('timer') is first and the default; old 'flow' becomes 'timer'.
  Onboarding's "Here's how we'll do it together" step has a Timer / Pomodoro / Habit length switch.
- **Dark mode** switch at the top of Settings (links to Garden → Themes, `#gThemes`). Mosaic Portrait removed.
- **Backups:** "Include videos from notes" (`packBackup(media, videos)`, `videoSize`, restored in `restoreMedia`).
- **Lock-screen timer:** channel `fuwa_live_2` with default importance and no sound (low-importance notifications
  are kept off many lock screens); the old channel is deleted.

### Releases and version control
- Private GitHub repo `Novuchuu/fuwa-focus`; first release `v0.1.0` with the APK and the Windows installer attached.
- `CHANGELOG.md`, `RELEASING.md`, `tools/bump-version.py` (sets the version in package.json, package-lock.json,
  tauri.conf.json and Cargo.toml).
- Android release key: `signing\fuwa-focus-release.keystore` (alias `fuwa`, RSA 4096, valid to 2054), password in
  `signing\keystore-password.txt`. `build-apk.bat` uses it and falls back to the test key only if it is missing.

### Notes: Markdown, photos and videos, questions
- Notes are Markdown with live styling (`src/lib/md.ts` is the parser: tokens are drawn by Svelte, user text is never
  inserted as HTML). Editor: `MdEditor.svelte` (contenteditable plaintext-only, redrawn after each change, caret kept
  by character offset, IME-safe). Toolbar and attachments: `NoteComposer.svelte`; full-screen editor `NoteFull.svelte`.
- Photos (redrawn to at most 2048 px WebP, 40 MB limit) and videos (300 MB limit; mp4, webm, mov) in notes, keys
  `nte:...`, loaded lazily. Viewer: `MediaViewer.svelte`. Full backups carry photos, not videos.
- Questions are lines that start and end with `?`. Answers live in `note.qa`, keyed by the question text. Old notes
  marked as a question are converted on load. Open questions show in a box at the top of the notebook.
- Links open in the system browser via tauri-plugin-opener (http and https only, see `capabilities/default.json`).

### Timer
- "↑ Count up" button under Start on the simple timer (no trip to Settings). The session note box has ⤢ to open the
  full editor.

### First sync between two devices
- With no shared history yet, `sync.ts` estimates what both have in common (`estimateBase`); unrelated devices add
  everything up. Habits with the same name can be combined (sheet F in `SyncSheets.svelte`) and the result sheet (G)
  shows petals from both. Still **not tried between two real devices**.

## Changed on 21 November 2026

### Sync between phone and PC over Wi-Fi

Pair once with the phone's camera (the PC shows a QR code that is a `fuwafocus://pair?...` link, plus 6 digits to type
instead), then the devices sync whenever the app is open on both on the same network. No server, no account.

- **Combining data:** `src/lib/sync.ts` (three-way merge against the data both saved after their last sync; see the
  comment at the top). Device-only settings: `DEVICE_ONLY`. Tests: `src/tests/sync.test.ts`.
- **Running a sync:** `src/lib/syncRun.svelte.ts`. The phone starts every sync and does the merge; the PC answers.
  Order matters so a cut-off sync never counts minutes twice: PC sends data → phone merges → phone sends result →
  PC applies and saves → phone applies and saves → both store the result as the new base → pictures and sounds the
  other lacks are copied. Tests: `src/tests/syncRun.test.ts`.
- **Networking:** `src-tauri/src/p2p.rs` (tests inside, run on localhost). TCP 47321 (falls back to any free port),
  UDP 47322 for "where is the PC" broadcasts. Pairing: SPAKE2 with the 6-digit code (one use, 2 minutes, 3 wrong
  tries), key confirmation, then Noise XXpsk3; the QR also carries the PC key's fingerprint, which the phone checks.
  Every sync after that: Noise XX, and the other side's key must be a saved one. Links and addresses outside the
  local network are refused. Keys in `sync/identity.key`, paired devices in `sync/peers.json` (app data folder).
- **App glue:** `src-tauri/src/sync.rs` (commands `sync_*`, events `fuwa-sync-*`), added to `lib.rs` and `Cargo.toml`
  by `patch_lib.py` (snow, spake2, qrcode, sha2, getrandom: all pure Rust). The PC only opens the port once pairing
  starts or a phone is paired. Windows asks once whether to allow it on the network: allow on private networks.
- **Android:** `PairLinks.kt` + a `fuwafocus://pair` intent filter on MainActivity (`patch_manifest.py` step 4).
- **Screens:** Settings → Sync (`SyncPage.svelte`), the "Pair with ...?" questions (`SyncSheets.svelte`).
- **Checked:** Rust tests (pair, wrong code, expiry, pinned key, stranger refused, 300 KB file in pieces, base reuse),
  159 page tests, type check, desktop build installed and the Pair screen opened on this PC; APK built.
  **Not yet tried between two real devices.** Android 16+ may add a "local network" permission prompt.

### Less explaining text

Trimmed long explanations across the app (habit grid help, Recently deleted, Labs, recorder, merge sheet, settings
descriptions and others) so screens don't over-explain. Warnings about deleting or replacing data were kept.

## Changed on 20 November 2026

### Native instead of browser features (latest)

The owner asked to replace web view features wherever the app has a better native way. The plain-browser
version still works (each one falls back), but it is the lowest priority.

- **Pictures and sounds people add are files now** (`src-tauri/src/mine.rs`, commands `mine_list`, `mine_get`,
  `mine_put`, `mine_del`; `native.ts` `listStoredFiles`/`readStoredFile`/`writeStoredFile`/`removeStoredFile`;
  `mine.svelte.ts` picks the store). They live in `mine/` in the app's private data folder next to `state.json`,
  instead of IndexedDB, which Android may clear when space runs low. File names are the media key in hex plus a
  fixed extension per type, so a key can't reach outside the folder; writes go to a temporary file first; a write
  is refused if it would leave under 100 MB free, and the room left feeds the same early "getting full" warning.
  Bytes cross as raw bytes (key and type in `x-key`/`x-kind` headers), not JSON. Rust tests: 5.
- **Moving old files:** the first start moves pictures and sounds from IndexedDB into the folder and deletes the
  old store only when every one arrived (anything that fails is tried again next start). Tested in the browser
  with a stubbed shell: an old companion's picture moved, showed, survived a restart, and the Storage page counted it.
- **End-of-session buzz:** the phone's haptics (`tauri-plugin-haptics`, mobile only; `native.ts` `buzz()`),
  not `navigator.vibrate`, which iPhones don't have at all.
- **Keep the screen on:** Android's own keep-screen-on flag (`ScreenAwake.kt`, `FuwaScreen` bridge;
  `native.ts` `keepAwake()`), on while the clock runs and off when paused or done. The web view's wake lock was
  never released and isn't dependable on Android; it stays only as the desktop/browser fallback (now released too).
- **Clipboard:** `tauri-plugin-clipboard-manager` (write only; permission `clipboard-manager:allow-write-text`)
  for "Copy backup text" and copying notes. `native.ts` `copyText()`.
- **One copy at a time on computers:** `tauri-plugin-single-instance`; a second start brings the open window
  forward. The `BroadcastChannel` "already open in another tab?" check now runs only in a plain browser.
- **Permissions:** `capabilities/default.json` gains clipboard write; new `capabilities/mobile.json` (Android/iOS)
  allows `haptics:allow-notification-feedback`. The haptics plugin adds Android's VIBRATE permission itself.
- **Installing on the PC:** run `python patch_lib.py src/lib.rs Cargo.toml` again (adds `mod mine`, the four
  commands, the three plugins and their Cargo lines), copy `mine.rs`, `capabilities/mobile.json`, `ScreenAwake.kt`
  and `MainActivity.kt`, and run `npm install` (two new packages in `package.json`). The whole `lib.rs` was
  compile-checked against Tauri on Linux (with stand-ins for `front.rs` and `update.rs`); Kotlin wasn't compiled here.
- **Built 20 Nov 2026** (`apk/fuwa-focus-2026-11-20-native.apk`), first try. `build-apk.bat` now runs `npm install` first. The cut-out widget faces are `fuwa_face_{default,aoi,mochi}.webp`: Windows wouldn't let the old `fuwa_w_{default,aoi,mochi}.webp` be overwritten (Controlled Folder Access or a read-only flag), so they stay unused and can be deleted by hand.
- **Still the web view's, on purpose:** playing sounds (Web Audio/`<audio>`), recording voice clips
  (`getUserMedia`: needs a check on a phone that the microphone prompt appears), drawing pictures on a canvas,
  and following the device's dark mode (`matchMedia`). These work in the app's web view and a native version
  wouldn't be better. On Apple devices the canvas can't make WebP, so pictures would save as PNG (bigger, works).

### Cut-out companions

The white square behind every companion was hard on the eyes in dark mode. Now:

- **Built-in pictures are cut out** (`static/mascot/*/*.webp`, RGBA WebP). Only white touching the top edge or the upper 70% of the sides was removed (flood fill), with a soft edge and the white taken out of the edge colours; white inside the drawing and white clothes at the bottom stay. Originals were kept outside the project.
- **A soft tile goes behind them everywhere**: new `--pic` token in `app.css` (accent-soft mixed into the card), used by every picture spot (timer buddy, onboarding hero, look faces, pickers, maker tiles, outfit rows, share screens, crop box). No more `background:#fff` behind pictures.
- **"Remove white background" switch** on the picture crop screen (`PictureCrop.svelte`, so the companion maker and outfits both get it). Off by default. `lib/cutout.ts` does the same cut in the browser (canvas, full size up to 2048 px, position and zoom kept when switching); notes when nothing or nearly everything was removed. Tests: `tests/cutout.test.ts`.
- **Dark themes dim pictures people added** a little (`:root[data-dark] img[src^="blob:"]`), since those may still have a white background. `applySkin()` sets `data-dark` on `<html>`.
- **Widgets and the lock-screen notification**: `fuwa_w_{default,aoi,mochi}.webp` are the cut-out joy faces; `FuwaWidgets.face()` draws a `w_face_tile` circle (light `#E7F1EC`, night `#34483F`) behind them.
- **Widget picker previews**: the face in the hello/session/start/note previews and `w_prev_face.png` (now also a night version) repainted with the cut-out on the tile.
- **App icons**: all 12 foregrounds redrawn from the cut-outs on their tile colour with no white circle (the head fits the safe zone, the body runs off the bottom); legacy PNGs to match. The App icon page uses the same framing.

### The big build after the design review

Built from the canvas sections the owner approved (with "use your judgement" on details). Nothing below has run on a phone yet.

- **Recently deleted** (`RecentlyDeleted.svelte`, Settings → More): notes, habits and sessions for 30 days, filters, Restore, delete one or all for good (asks first). **Not in backups** (`exportBackup` leaves `trash` out).
- **Sessions** (`sessions.ts`, `SessionSheet.svelte`, `HabitPage.svelte`): "＋ Add one" (habit, day, time, length; counts toward days, no petals; marked "added afterwards"), ⋯ on every session to change habit/length/day or delete (to Recently deleted, with Undo). Every change rebuilds that habit's minutes and day ticks, the day's total and Misc, keeping hand ticks and older un-itemised minutes. On the Misc page: "Which habit was it? ›" sorts a session with one tap (Undo).
- **Archive** (`HabitCard` ×: Archive / Delete / Keep; `HabitsPanel` "Archived (n)" fold with Bring back): archived habits leave All together, the timer picker and widgets; their notebook stays on the shelf, softer, after the others.
- **Experimental features** (`LabsPage.svelte`, Settings → More): switches for Chapters and Merge notebooks (off by default), and "Soon" rows for habit groups and the Anki deck link. `S.labs`.
- **Chapters** (`chapters.ts`, `ChapterSheet.svelte`): on the habit page, a Chapters card (current chapter highlighted, dates, minutes, days; ⋯ rename/remove) and "＋ Start a new chapter" (the first time also names the time before). The current chapter shows under the habit name. In the notebook, chapters are tabs (current first) plus All. `Habit.ch`, `Note.c`.
- **Merge notebooks** (`MergeSheet.svelte`, notebook ⋯ → "Move all notes to another notebook…"): pick the notebook, as its own chapter (if Chapters is on) or mixed in by date, then a confirm screen with "Also archive"; Undo after. Notes get a "from …" tag (`Note.from`). One note: ⋯ → Move to….
- **Dark mode and themes** (`appearance.svelte.ts`, Garden → Themes): Follow device / Light / Dark, a light and a dark theme (`S.skin`, `S.skinDark`, `S.dark`). New built-in **Night Bouquet**. Older data keeps its look (a dark theme becomes the dark theme with Dark on).
- **Theme maker** (`themes.ts`, `ThemeMaker.svelte`): four colours with a live preview, start from a built-in theme or colours from a picture, a readability check with "Make it readable", optional matching night/day version, edit and delete. `S.mine.themes`; text colours are always worked out, never stored.
- **Sounds from a link** (`SoundFromLink.svelte`, `native.ts`, `src-tauri/src/download.rs`): https only, local/private addresses refused (checked at every DNS lookup, redirects included), the size is shown before downloading, "I'm allowed to use this sound" tick, progress + Cancel, then checked by playing it. **No size cap on sounds** (`LIMITS.sound`); added-from-file also shows its size. Uses the `ureq` crate (rustls). Download code is unit-tested; a live download couldn't be tried here (no internet in the build box).
- **Storage** (`StoragePage.svelte`, Settings → More): what added sounds and companions take, biggest first, with Delete (frees the space at once via `dropFiles`), plus notes, themes and Recently deleted.
- **Timer on the lock screen** (`LiveTimer.kt`, `timer.svelte.ts` `liveTimer`, Settings → Phone switches): an ongoing, silent notification with a countdown (or count-up for Flowtime), Pause / Carry on / Skip break, the companion's face, auto-removed when the time is up. On Android 16 it asks to be a Live Update (status-bar chip). Option to hide the habit name. New widget-tap actions `resume` and `skip`.
- **App icon** (`icons.ts`, `AppIconPage.svelte`, `IconSwitcher.kt`, Settings → More, Android only): Hana, Aoi or Mochi × Hello/Calm/Happy/Oh!, as real launcher icons (activity-aliases). Icons in `res/mipmap-anydpi-v26`, `res/drawable-nodpi/fuwa_icon_*_fg.png`, `res/mipmap-xxxhdpi` (older phones), colours in `values/fuwa_icon_colors.xml`. The flower comes later.
- **To put on the PC:** copy the files, then `python app/src-tauri/patch_lib.py src-tauri/src/lib.rs src-tauri/Cargo.toml` (save-file, storage-room and download commands; libc, ureq, Win32_Storage_FileSystem) and `python app/src-tauri/gen/android/patch_manifest.py <AndroidManifest.xml>` (icon aliases, POST_PROMOTED_NOTIFICATIONS, AnkiDroid query). Both are safe to run twice.
- Tests: `sessions.test.ts`, `chapters.test.ts`, plus the earlier ones (138). Browser-checked with a pretend phone: every new screen and flow above.

### Saving in batches, and saving to a file

- `store.svelte.ts` `save()` no longer writes on every change: it waits 300 ms (`SAVE_WAIT`) and writes once for a burst of changes, and stringifies the state directly instead of copying it first. `flushSave()` writes anything waiting at once; it runs when the app is hidden (`visibilitychange`), on `pagehide`/`beforeunload`, and before the desktop updater closes the app. The widget and desktop backup already batched on their own. Test in `store.test.ts`; browser-checked that a change survives an immediate reload.
- **Saved data is now a file** (fixed the 5 MB risk): `src-tauri/src/state.rs` keeps it as `state.json` in the app's private data folder on Android and desktop. Each save writes `state.json.tmp`, moves the current file to `state.prev.json`, then puts the new one in place, so a save cut short never leaves a broken file (start-up reads `state.prev.json` if needed). Commands `load_state` / `save_state` (run off the main thread; added to `lib.rs` by `src-tauri/patch_lib.py`). Up to 64 MB.
- Page side (`store.svelte.ts` `openStorage`, `storage`): the page reads the file before showing anything (`+page.svelte` waits, then `boot()`). First start on this version: what was in the web view's storage is written to the file, and only after that works is the old copy removed. File saves run in order (`queue`). If the app shell is older and has no `load_state`, it carries on with the old storage. Only the plain browser version uses localStorage now.
- **Early warning, before anything can fail:** `save_state` returns the space left on the device and `storage_room` checks it on start (`state.rs` `free_space`: statvfs on Android, GetDiskFreeSpaceExW on Windows). `lowOnRoom` warns below 300 MB free, below 5× the data's size, or when the data passes 80% of the 64 MB file limit. A soft amber note says everything is still saved and how much room is left, with "Okay" to hide it until the next start. The browser version warns past about 4 MB of data.
- If a save still fails (device full), a stronger warning shows at the top until a save works again (`storage.failed`, `.saveTrouble` in app.css).
- `patch_lib.py` takes two paths: `python patch_lib.py src/lib.rs Cargo.toml`. It adds the three commands (`load_state`, `save_state`, `storage_room`), `libc` for Unix/Android (already in the build) and the `Win32_Storage_FileSystem` feature for Windows. The Windows free-space code was checked against the windows 0.62.2 source but not compiled here.
- Limits raised to match: backups up to 60 MB (`BACKUP_MAX`), desktop daily backups up to 64 MB (`backup.rs`).
- Tests: Rust `state.rs` (4, with libc; `cargo test`), `lowOnRoom` in store.test.ts; browser-checked with a pretend app shell: first-start move, reload from the file, the warning, and the fallback.

### Groundwork for editing sessions, archive and Recently deleted (nothing new on screen yet)

- **Session ids** (`types.ts` `Session.id`, `together.ts` `newSessionId`, `timer.svelte.ts`): every session has an id, so one can be edited or deleted later. Older saved sessions get a stable id made from when they ended (`sanitize`).
- **Archive** (`Habit.arch`, ms or 0; `habits.ts` `activeHabits`, `archiveHabit`, `unarchiveHabit`): archived habits keep all history. So far only the widgets leave them out (`widgetSummary`); the Edit habits fold, Today and the start buttons follow when the archive screens are built.
- **Recently deleted** (`trash.ts`, `AppState.trash`): deleting a habit or a note now moves it to the trash for 30 days (`TRASH_DAYS`, at most `KEEP_TRASH` = 500 things). The existing Undo restores from there, so nothing looks different. A deleted habit leaves its notes in place (shown as Loose notes meanwhile) and its sessions are kept while it waits, so a restore brings everything back. `sanitize` checks the trash like everything else and drops anything past 30 days when the app opens. Still to decide: whether backups include it. The Recently deleted screen comes after the design review.
- Tests: `src/tests/trash.test.ts`; the session tests now expect ids. Browser-checked: delete + Undo for habits and notes, and a deleted habit's session survives a reload.

### Anki

- **Export → Anki** (`notesExport.ts` `anki`, `isCard`, `cardCount`; `ExportNotes.svelte`): answered questions only, as a tab-separated `.txt` that Anki imports (File → Import): question on the front, answer (plus anything added later) on the back, tags `Fuwa_Focus <notebook>`. File headers (Anki 2.1.54+): `#separator:tab`, `#html:true`, `#guid column:1`, `#tags column:4`. Each card's guid is `fuwa-<note id>`, so importing a newer export updates cards instead of doubling them. Words are HTML-escaped; fields are quoted CSV-style. With no answered questions the buttons are off and it says why. Name: `fuwa-anki-<notebook>-<date>.txt`.
- **Send to Anki** (`NoteItem.svelte` ⋯ menu, on answered questions; `native.ts` `canSendToAnki`/`sendToAnki`; `FileBridge.kt` `toAnki`): opens AnkiDroid's Add screen with the question as front and the answer as back (AnkiDroid reads a share's subject as the front and its text as the back). Nothing is added until the person saves it in AnkiDroid; no permission needed. If AnkiDroid isn't installed it says so and points to Export → Anki.
- **Needs in `AndroidManifest.xml`** (inside `<manifest>`, before `<application>`), so the app may see whether AnkiDroid is installed: `<queries><package android:name="com.ichi2.anki" /></queries>`.
- Tests: two more in `notesExport.test.ts`. Browser-checked with a stub bridge.
- **Planned for "Trying out":** link a habit to an Anki deck (due counts on the habit/widget, "Review in Anki" after a session) through AnkiDroid's own API, which needs the `com.ichi2.anki.permission.READ_WRITE_DATABASE` permission, asked only when switched on.

### Widget previews

- Each widget has a filled-in preview for the widget picker: `res/layout/w_*_preview.xml` (Android 12+, follows light/dark) and `res/drawable(-night)-nodpi/w_*_preview_img.png` (older Android). Picture pieces in `w_prev_*.png`. The Start widget lightens habit colours on the dark card so names stay readable.
- Still to do: the old FocusWidget (3×2) preview shows grid lines; its files are only on the PC.

### New onboarding (onboarding A on the canvas)

- `Onboarding.svelte` rewritten: six steps with Hana. 1 Hello (plus "I have a backup to restore"), 2 your name, 3 pick a companion, 4 your first habit (idea chips or your own, days a week, 15/25/40/any minutes), 5 how it works (3 cards), 6 ready: "▶ Start <habit>" starts the timer straight away, or "Look around first". Petal dots show progress; Skip and Back on every step. Checked in the browser (both the full path and Skip).

### Home-screen widgets (Android)

- Eight widgets in `Widgets.kt` (Start, Today ring, Petal garden, Session with a live countdown, This week, Hana's note pick, Quick start, Hello), with layouts `res/layout/w_*.xml`, picker info `res/xml/w_*_info.xml`, colours with a night version (`values-night/w_colors.xml`), and companion faces in `drawable-nodpi`. The old FocusWidget stays.
- `widget.json` is now v2 (`store.svelte.ts` `widgetSummary`, timer part from `timer.svelte.ts` via `widgetHooks`); the old fields are still there.
- Taps: `WidgetActions.kt` + `MainActivity.kt` pass one action (`start|pause|notebook|open` + a plain id) to the page through `FuwaWidget.take()`; `native.ts` `takeWidgetAction` checks it again and `+page.svelte` `widgetTap` acts on it. Browser-tested with a stub: start, pause, open tab, and a bad action ignored.
- **To install:** see `android/WIDGETS.md`. The 8 `<receiver>` entries are in `AndroidManifest.xml` (added 20 Nov 2026) and the APK builds. Not yet tried on a phone.

### Designed, not built yet (canvas)

- Dark mode: "Night Bouquet" (a dark partner for White Bouquet) and Settings → Look → Dark mode: Follow phone / Light / Dark, with one light and one dark theme chosen. Everscape Dusk stays as a dark option.
- Theme maker: four colours (background, cards, main colour, petals) with a live preview, "Colours from a picture", a readability check that offers a fix, and an automatic night partner.
- Sounds from a link: paste an https link to an audio file (≤40 MB), download once with progress and Cancel, check it by playing it (`checkAudio`, as files already are), name it, tick "I'm allowed to use this sound". Page links (YouTube, Spotify) are explained, not supported. Needs a native download (Rust or Kotlin), since the page itself makes no network requests.

## Changed on 19 November 2026

### Export notes (latest)

- **Export** (`notesExport.ts`, `ExportNotes.svelte`): "Export all notes" at the bottom of the Notebook page, and "Export Piano" (etc.) at the bottom of each notebook. Choose **Markdown**, **Plain text** or **Org mode**, then Save to files, Share… (phone) or Copy. Oldest first, by month; with all notes, one section per notebook (loose notes last). Answers sit right under their question and "Add to it" lines under their note. In Org, questions are TODO / DONE headings (DONE with CLOSED: and the answer as a sub-heading), every note has :CREATED:, :HABIT: and :SESSION: properties, and the words are indented under their heading so a line starting with "*" can't become a heading. File names: `fuwa-notes-<notebook>-<date>.md|txt|org`.
- To save those, the desktop file saver (`src-tauri/src/files.rs`, `ENDINGS`) and the Android bridge (`FileBridge.kt`, `okName`, `mimeOf`) now also accept .md, .txt and .org. Notes are shared as text (text/markdown or text/plain) so notes apps and editors offer to open them. Rust tests pass (`rustc --test`); the Kotlin is untested until the next APK build.
- Tests: `src/tests/notesExport.test.ts`.

### Notebook tab, new top bar, 3-hour slider

Designed on the "Fuwa Focus – All habits view" canvas (Notebook sections, header 10 / P1, question flow 8), then built.

- **Top bar** (`+page.svelte`, `NavIcon.svelte`, app.css `.tabs`, `.petals`): five tabs, each an icon with its name under it (Timer · Habits · Notebook · Garden · Settings); the open one is green with a line under it. Petals have their own slot after the tabs, behind a thin divider: a flower with the count under it. From 1,000 the count is shortened and always rounded down (`fmt.ts` `compact`: 1.4k, 12k, 1.2M); the exact number is in its label for screen readers. On a wide window the Timer tab hides as before.
- **Notes** (`notes.ts`, `types.ts` `Note`): plain notes, optionally a question. A question stays open until answered; the answer (optional) is kept on the same note (`a`, `ad`), and "Not answered after all" reopens it. Notes remember their habit (id and name, so a deleted habit's notes become "Loose notes"), the session they were written after (`s`, `m`), and anything added later ("Add to it", `adds`). Kept up to 2,000 notes of 2,000 characters (was 30 notes of 140). Old one-line notes are converted on load and matched to their habit by name.
- **After a session** (`TimerPanel.svelte`): a bigger note box with "This is a question", Save note / Skip.
- **Notebook tab** (`NotebookPanel.svelte`, `NoteItem.svelte`):
  - Home: "＋ New note"; Hana's pick (at most one a day, `pickFor`: an open question asked 2+ days ago, else a note from exactly a day / a week / a month ago, else nothing; "Not yet" puts a question off for 3 days); **Open questions** with "In Piano ›" (opens that notebook at the note, highlighted) and **Answered** (answer right there; the pair stays with "See it in Piano ›" until the page is left); "Answered · N ›" list; **This week**: newest 3, "Show all N, by day" opens the rest in place (rows already shown stay put; no motion if the phone asks for less); **Your notebooks**: a coloured cover per habit, plus Loose notes.
  - A notebook: "＋ Write", search, **This week** and **Last week** in full, **Everything before** as one timeline (dots: purple open question, green answered).
  - Each note: "⋯" for Edit (and the question tick), Add to it, Edit answer / Not answered after all, Delete (asks first; Undo after).
  - No counts to chase, no streaks for notes, no "add a note" on every past session.
- The "Recent notes" list under Edit habits is gone (the Notebook replaces it).
- **Simple timer slider** (`DurationRibbon.svelte`) now goes to 3 hours (marks 25, 45, 60, 90, 120, 180); everything else already capped focus at 180 minutes.
- Backups may now be up to 5 MB (notes can be long).
- Tests: `src/tests/notes.test.ts`, and the session-note check in `timer.test.ts`.

### All habits together

Designed on the "Fuwa Focus – All habits view" canvas, then built. The page follows layout A ("One list") from the "All together: 3 layouts" section.

- Habits has a switch: **All together · Edit habits**. Habits opens on All together every time the app starts; while the app is open it stays on whichever you last picked (a plain `$state` in `HabitsPanel.svelte`, not saved).
- **All together** (`Overview.svelte`): the companion's line (today, the week so far against the same point last week, one habit doing well, one to nudge), three numbers (min today, min this week, vs last week so far), then **each habit once**. A row shows today's progress with Start / Keep going / Done, and this week's days as dots, "x/y days" or "Goal met", the week's minutes and the change from last week. Tapping anywhere on the row (one button stretched over it, with the row read out as its label) opens its 8-week chart in place: tap a week for its numbers, days this week / avg a week / best week, and "See all of …". Misc gets a row too, without Start.
- Start makes that habit the one the timer counts toward, switches to the Timer screen and starts the clock. If a session is already under way it is left alone and the button says "Go to timer".
- **Habit page** (`HabitPage.svelte`, "‹ All together"): 8 weeks / 6 months / Year, the chart (tapping a week jumps the list to it), this week next to last week day by day, and **every session in the weeks the chart shows**, grouped by week, including weeks with nothing in them.
- **Looking back** is the last row; it opens a page (`Insights.svelte`) with all-time totals, all habits' last twelve weeks, your usual week, and apps during focus (desktop, when switched on).
- **Edit habits** is only for keeping habits: Calendars / Grid, the habit cards (tick days, Month, edit, delete, companion), Misc, Add habit and recent notes. The old week bars summary, apps-this-week list and Insights view were removed from it as repeats (`S.view` is 'cal' or 'grid'; a saved 'stats' becomes 'cal').
- To list sessions with their times, the app now keeps each finished focus session (`S.sessions`: habit id, end time, minutes) for about a year (`together.ts`: `KEEP_DAYS`, `KEEP_SESSIONS`). Days from before this update only have their daily total, so they appear as "time not kept". Clearing a day by hand drops its sessions too. Saved sessions are cleaned on load like everything else.
- A habit ticked only by hand (no minutes) is drawn in days per week instead of minutes.
- **First week:** the recap works from day one. Before anything was logged before this Sunday (`startedBefore`), the companion counts check-ins and minutes so far ("Your first week so far: …"), the third number is check-ins instead of "vs last week", and a habit with nothing in earlier weeks shows "new" instead of a change. Opening a new habit's row shows this week day by day (it fills in as the week goes) instead of an empty 8-week line, and "this week so far / today" until a week has finished, after which avg a week and best week appear.
- The numbers and the companion's line are in `together.ts`, covered by `src/tests/together.test.ts`.

### The companion maker, redone

Designed on the "Fuwa Focus – Companion maker" canvas, then built.

- **Start from**: New companion asks first: start blank, or a copy of any companion: Hana, Aoi, Mochi, ones you made,
  or ones opened from a friend's file ("From friends"). The copy gets its pictures, words, sound, voice clips and
  Advanced choices; outfits are not copied; the original never changes (`StartFrom.svelte`, `copyFrom()` in `mine.svelte.ts`).
- **Maker** (`CompanionMaker.svelte`): picture tiles say where each picture comes from (Yours, From Hana, Uses main);
  **Try it** button; **fill-in words** `{habit}` `{minutes}` `{you}` `{today}` (`fill()` in `lines.ts`; `{you}` is
  set in Settings, Sound, and quietly left out when empty); a **52-character counter** per line that turns red past
  52 (lines may be up to 80); moments fold away.
- **Four new moments** for every companion: First session today, Late at night (10 PM to 4 AM), Long break, Weekly
  goal reached. Built-in companions use shared words for them (`EXTRA_LINES`); a pack may add its own.
- **Fit the picture** (`PictureCrop.svelte`): drag, pinch, slider or arrow keys; previews at the two sizes the app
  uses; saved as a 512 px square.
- **Voice clips** can be **recorded** in the app (`Recorder.svelte`, any length) or chosen as a file. There is no
  length cap; each clip shows its length (`clipSecs`). Files are capped at 40 MB only so nothing fills the device.
  Android: `RECORD_AUDIO` and `MODIFY_AUDIO_SETTINGS` are in `AndroidManifest.xml` (added 19 Nov 2026). If `gen/android` is ever regenerated, add them back.
- **Try it** (`TryIt.svelte`): every moment with its picture, line (filled in, with a pretend habit) and sound.
- **Advanced** (folded): per moment, which **picture** (any of theirs) and which **sound** (their notes, any voice
  clip, or silent); a Changed tag and Reset; lines **take turns** or are **picked at random**. Stored as
  `MyCompanion.moments` and `.order`. Moments with no sound of their own are silent unless one is chosen here.
- **Outfits for your own companions** (`OutfitEditor.svelte`): a name and up to four faces; words, sound and poses
  stay the companion's. Added once the companion is saved; shown as their own cards in the Garden.
- **Companion per habit**: in a habit's Edit form. While that habit is picked on the Timer screen its companion
  shows; otherwise your usual one (the default, chosen in the Garden). A deleted one falls back (`activeLook()`).
- **Settings, Sound**: companion volume, "Quiet while focusing", and the name for `{you}`.
- Share sheet: a line about only sharing art you're allowed to share. Shared files and backups now carry outfits,
  Advanced choices and clip lengths.
- Checked: type check, 86 tests and the build pass; a 30-step browser run (copy from Hana, crop, fill-ins, counter,
  clip from a file, recording with a test microphone, Advanced and Reset, Try it, save, outfit, habit companion on
  the timer, share and open on a fresh device, start from a friend's companion) passed with no console errors.
  Not tried on Android or in the desktop app yet; recording there is the main thing to try.

### Sharing (earlier the same day)

### Sharing companions and sounds, and backups with pictures and sounds (later the same day)

Designed first on the "Fuwa Focus – Share companions" canvas, then built.

- **Share** on your own companions' and sounds' cards opens a sheet with what goes in the file (pictures, lines,
  voice clips, size) and the file name (`kiri.fuwa`). Phone: **Send…** (Android's share menu) and **Save to files**
  (Downloads/Fuwa Focus, Android 10+). Desktop app: **Save to Downloads**, then **Show in folder**. Browser: a download.
- **Open a file** (Garden, Make your own; and "Open a shared file" under Sounds) reads a `.fuwa` file. A companion
  shows two previews (While you focus, Session done: picture, line and sound) and **See all pictures, lines and
  sounds** (`CompanionSummary.svelte`, built to be reused by the companion maker). A name already in use is added
  as "Kiri 2". "Make … my companion now" is ticked by default. A sound gets its own small screen.
- **Backups are files now**, with "Include pictures and sounds you added" (on by default, size shown). Restore takes
  the file and brings the pictures and sounds back. Copy-as-text (without pictures and sounds) is still there.
  The daily automatic PC backup stays text only.
- **Safety.** Shared files and backups are untrusted: words go through the same cleaning as saved data, every picture
  is redrawn and every sound load-tested before anything is shown, only the keys the app writes are read, no device
  ids go into a shared file, and data: addresses are decoded by hand (never fetched). Code: `src/lib/share.ts`.
- **Native pieces.** Desktop: `save_file` / `show_saved` in `lib.rs`, logic in `src-tauri/src/files.rs` (checked
  file names, never overwrites, only the last saved file can be shown; unit-tested). Android: `FileBridge.kt` plus a
  few lines in `MainActivity.kt` (both in `gen/android/app/src/main/java/app/fuwafocus/`), exposed to the page as
  `window.FuwaFiles` with `send`, `save` and `canSave`. The page side is in `native.ts` (`fileWays`, `sendFile`,
  `saveFile`, `showSaved`).
- Checked: type check, 78 tests and the build pass. A browser run covered sharing a companion and a sound, opening
  them as a friend (previews, See all, name clash, sound), a full backup carried to a fresh device and restored, and
  the phone buttons through a stand-in for the Android bridge: 24 of 24, no console errors.
  **Not yet built or tried:** the Kotlin bridge (no Android build here) and the Rust command on Windows. If the APK
  build fails in `FileBridge.kt`, the message names the line; removing the `onWebViewCreate` lines from
  `MainActivity.kt` turns the bridge off (the phone then shows no Send button and Save falls back to nothing).

### Earlier on 19 November

- **Free for good.** `unlocks.ts` and every price are gone: themes, companions and sounds have no `cost`, and
  saved data no longer keeps `owned`, `looks` or `sound.owned` (older saves simply drop them). Petals are still
  earned and shown, just to collect.
- **Make your own companion** (Garden > Make your own). A name and one picture are all that is needed; other
  expressions fall back to that picture. Optional: five more pictures, up to three lines for each of the eight
  moments, a kind and pitch for their notes, and voice clips for five moments that play instead of the notes.
  Anything left empty uses Hana's. Edit and delete (asks first, with Undo) from the companion's card.
- **Add your own sound** (Garden > Sounds > Add your own): any audio file, looped during focus, renamed in place,
  listed in Settings too. Delete asks first, with Undo.
- **Where the files go.** Pictures, sounds and clips live in the webview's IndexedDB (`fuwa-focus-media`), not in
  the saved state. Pictures are redrawn to 512 px WebP on the way in; sounds are checked by loading them; size
  caps are 15 MB per picture, 40 MB per sound, 3 MB per clip. Deleting only removes the entry (so Undo works);
  files nothing points to are cleared the next time the app opens. All of it is `src/lib/mine.svelte.ts`.
  The page's security policy now allows `blob:` for images and media, and nothing else changed there.
  **Backups do not include these files yet**: a restore brings the companion and its words back, with Hana's
  pictures standing in.
- **Simple timer**: the length is picked on a slider (`DurationRibbon.svelte`, 5 to 120 in fives, a pencil to
  type 1 to 180).
- **Less text.** Removed explanations that repeat what the screen already shows (Simple timer and Flowtime
  lines on the Timer screen; Garden intros; several Settings notes; the onboarding footnote).
- Checked: type check, tests (including new `mine.test.ts`) and the production build pass; the Garden flows
  (add, rename, use, delete and undo a sound; make, edit, delete and undo a companion; reload) were run in
  Chromium at phone and desktop width with no console errors. Not yet tried on Android or in the desktop app.

## Changed on 16 November 2026

- `Install Fuwa Focus.bat`: builds a Windows installer (NSIS, per-user, no admin rights needed) and runs it.
  The app then has a Start menu entry, a Desktop shortcut and an uninstaller. `Fuwa Focus.bat` opens it.
- Desktop notifications. The notification plugin cannot schedule on desktop and would have posted
  "Focus session done" the moment a session *started*. Scheduling is now phone-only; the desktop app posts a
  notification when a session or break ends while its window is in the background (`native.ts`, `timer.svelte.ts`).
- The time left shows in the window title, the taskbar and the browser tab (`titleText()` in `timer.svelte.ts`).
- Settings on desktop: "Keep this window on top" replaces Flip to focus; the daily reminder is phone-only,
  because it relies on scheduling.
- Space starts and pauses the timer when the focus is not in a field or on a button (`+page.svelte`).
- The desktop window opens centred at 460 x 780 so it fits a 1080p screen with display scaling.
- New capability file `src-tauri/capabilities/desktop.json` (desktop only): set title, set always-on-top.
- **Minute targets for habits.** A habit can be "3 times a week, 40 min". Finished sessions add up per day
  (`Habit.min`), and the day is ticked when they reach the target (`Habit.mins`; 0 = any session ticks it).
  A partway day shows a ring. Ticking by hand still works. Logic: `creditSession()` in `habits.ts`.
- **Midnight.** The app can now stay open for days: `clock.svelte.ts` holds today's date as state, so the
  calendars, the week summary and "Today: ..." move on at midnight. Before, they kept yesterday until restart,
  and the tick button would have marked the wrong day.
- **Music strip (desktop).** When another program on the PC is playing something (YouTube Music in a browser,
  Spotify, a video), a small strip on the Timer screen shows the title and artist with previous, play/pause
  and next. It uses the Windows "current media session", the same thing the keyboard media keys control, so
  there is no account, no network and no YouTube API. Rust: `media` module in `src-tauri/src/lib.rs`;
  page: `NowPlaying.svelte`; switch: Settings > Window.
- **Apps used while focusing (desktop, off by default).** With the Settings switch on, every 5 seconds of a
  running focus session the app notes which program is in front (file name only, e.g. `chrome`) and adds the
  seconds to `S.apps[date][program]`. No window titles or web addresses are read. Habits shows a simple
  "Where your focus time went this week" list; the data is shaped for richer graphs later.
  Rust: `src-tauri/src/front.rs`; page: `apps.ts`, `AppsWeek.svelte`.
- **Open the player.** The title in the music strip is a button that brings the playing program's window to
  the front (`media_open`; `focus_app` in `front.rs`). For a browser that is the browser window, not the tab.
- **Update window and in-app updates (this PC only).** `tools\updater.ps1` is a small themed window that runs
  the build, installs silently over the old copy and reopens the app; the two `.bat` files and
  Settings > Updates all start it. The app knows where its project folder was at compile time
  (`src-tauri/src/update.rs`): if the folder is still there, Settings shows when this copy was built, whether
  the source is newer, and an Update button. On other PCs the section is hidden. No network is involved.
  The window script was syntax-checked and its step detection tested, but its looks and the full run have
  not been seen on Windows from where it was written. `tools\install-plain.bat` is the console fallback.
- Seven new tests (window title, keep-on-top, minute targets, midnight, cleaning of saved minute and app data,
  app-time totals).

The two Rust additions were type-checked against the same `windows` crate version the app locks (0.62.2),
but not built or run on Windows from where they were written. If the installer build fails in `lib.rs` or
`front.rs`, the message will point at the line. Android has neither feature yet; see the order of work.

### Last additions of the day

- **Insights** (Habits > Insights): totals, minutes per week for the last twelve weeks, the usual week by
  weekday, each habit over 30 days with how many of the last 8 weeks met its goal, and apps during focus.
  No streaks, on purpose: the app counts weeks against a goal, so a day off never "breaks" anything.
  Sums are in `insights.ts` (tested); the view is `Insights.svelte`.
- **Long break hint.** The Today line says "long break in 3 sessions". The count toward the long break now
  starts fresh each day instead of carrying over from yesterday (`untilLongBreak()` in `timer.svelte.ts`).
- **Only one window runs the clock.** A second window of the app sees that one is already open and shows a
  notice instead of starting a second timer that would save over the first (`+page.svelte`, BroadcastChannel).
  Confirmed with two browser windows; two copies of the installed desktop app should behave the same but
  that has not been tried.
- **Automatic backups on the desktop.** A few seconds after a change, and then at most every ten minutes,
  today's backup is written to the app's data folder (`backups\fuwa-focus-YYYY-MM-DD.json`, newest 14 kept).
  Settings > Your data has "Open the backups folder"; restoring is the existing "choose a file".
  Rust: `src-tauri/src/backup.rs` (its file handling is unit-tested).

- **Habit colours.** Each habit has a colour (`Habit.color`, an id from `colors.ts`). The weekly bars are
  stacked by habit in those colours with a legend; Insights and a dot beside each habit's name use them too.
  The colour is chosen in the habit's Edit form (eight dots). New habits take the first colour not in use.
  The eight colours and their order were checked with a palette validator for colour-blind separation and
  for contrast on the light and dark cards; the note in `colors.ts` says to re-check after any change.
  Time with no habit, and time logged before habits kept their own minutes, is the grey "Other".

- **Four ways to time a session** (Settings > How you focus; `S.style`). Pomodoro is unchanged and still the
  default. The other three never start a break by themselves; each has a "Take a break" button instead.
  - *Simple timer*: one countdown of a chosen length (`S.plain`).
  - *Habit length*: the countdown is whatever the chosen habit still needs today (its minutes minus what is
    already in), or its full minutes once the day is done; with no minutes set it falls back to the simple length.
  - *Flowtime*: counts up; Finish ends it, and the break on offer is a fifth of the time worked (1 to 30 min).
  In these three, **Finish** ends a session early and counts the whole minutes done. Under the hood Flowtime
  is a 180-minute countdown shown as time gone by, so pausing, sleeping and reopening all work as before; a
  forgotten session stops itself at 180 minutes. Words for each style are in `styles.ts`; the logic is the
  "styles other than Pomodoro" block in `timer.svelte.ts`, with six tests.

**Not yet built on Windows as of this writing:** everything Rust-side added after 9:11 on 16 Nov, namely
`update.rs`, opening the player (`focus_app` in `front.rs`, `open_source` in `lib.rs`), `backup.rs`, the two
backup commands and the faster release profile. Each piece was type-checked or tested on its own, but the
first `Update desktop app.bat` run is the first full compile. If it fails, the update window shows the
compiler's message and leaves the installed app alone.

### Interface pass

Reviewed every screen at phone, desktop-window and wide sizes, with long names and empty states. Changed:

- **Reset and Skip ask first** once a focus session has a minute on the clock ("The 3 min so far won't be
  counted"), with Keep going. No question when there is nothing to lose.
- **Habit cards.** Minute progress has its own line ("25 of 40 min today"); the edit form puts the name on a
  full row so long names are not cut off on a phone.
- **Habits screen.** The long explanation is folded into "How this works". The weekly chart no longer shows an
  empty box before anything has been logged.
- **Music strip.** Drawn icons instead of font symbols, which rendered small and differently per system.
- **Settings on desktop.** One heading per subject (Window, Music, Apps during focus); the chime option no
  longer mentions vibrating on a PC.
- **Petals counter** is a button that opens the Garden.

Left as it is, on purpose: calendar day buttons are 36 px (slightly under the 44 px touch guideline) because
seven of them plus the tally have to fit a narrow phone.

### Speed and tidy-up pass

Measured first (Chromium, desktop window size): the app loads in about 0.2 s from 245 KB; it uses about 1% of
one CPU core idle and 2.5% during a focus session. The one hot spot was the swaying bouquet during breaks,
which redrew 60 times a second (26% of a core in the test). It now redraws 20 times a second (12.5%), with
no visible difference because the sway is slow.

- **Faster updates.** The release profile in `src-tauri/Cargo.toml` asked for whole-program optimisation,
  which made every rebuild redo minutes of work. It is now tuned for quick rebuilds; the comment there gives
  the settings to switch back to for a store release. The first build after this change recompiles everything once.
- **Less repetition.** Week and clock arithmetic live in `dates.ts` (`weekStart`, `weekDays`, `clockText`);
  habits are created by `newHabit()`; the "how often + minutes" fields are one component (`GoalFields.svelte`);
  the Garden has one `unlock()` rule for themes, companions and sounds.
- **Stricter checks.** The type check now fails on unused variables and parameters. `npm run verify` runs the
  type check, the tests and the production build in one go: run it before every build.
- Rust files are formatted with `cargo fmt` (`src-tauri/rustfmt.toml`). New `habits.test.ts` (5 tests).

### Quality check on 16 November 2026

The production build was driven in a real browser (Chromium) with a controlled clock: first-run question,
a full session into a break, petals, recall note, add / rename / delete / undo a habit, month calendar, grid,
minute targets, Garden, Settings, backup and restore (including refusing junk), overnight roll-over and reload.
Run at phone size with touch, at the desktop window size with a stand-in for the native shell (to confirm
nothing is notified at session start, one notification at the end, title and keep-on-top calls), and wide.
Later extended with the music strip and app tracking (through the stand-in shell). 97 of 97 passed, with no
console errors and no sideways scrolling.

Found and fixed during the check: the midnight bug above and the desktop notification bug. Noted, not changed:
`npm audit` reports 5 low-severity advisories, all in build-time tooling (not shipped in the app); the fix is
a major SvelteKit upgrade, so leave it for a planned update. The Android manifest asks for INTERNET, which
the Tauri shell needs to load the app's own pages; the page itself is blocked from the network by its
Content Security Policy.

The desktop changes were written without access to a Windows build. They are type-checked, tested and
exercised in a browser with a stand-in for the native shell; the compile itself has since succeeded.

## If the first desktop compile fails

The installer script prints the compiler's message and stops. Likely causes:

1. **Missing C++ build tools.** Rust on Windows needs "Desktop development with C++" from the Visual Studio
   installer. The Android build working does not prove this is installed.
2. **A capability name is rejected.** The message names the file; the permissions are in
   `src-tauri/capabilities/desktop.json`. Removing that file only disables the taskbar title and keep-on-top.
3. **The app is still running.** The launcher closes it first; if Windows still locks the file, close it by hand.

4. **The installer step cannot download its tools.** The first build fetches NSIS from GitHub; it needs
   the internet once.

The installer is not code-signed, so Windows SmartScreen warns about an unknown publisher on other people's
PCs. Removing that warning needs a paid code-signing certificate; it is not worth it before a public release.

## Merging habits (built in 0.3.0)

`habitMerge.ts` merges one habit into another and keeps a record in `moved` so every device finishes the merge
on sync (`applyMoves`, run inside `sync.merge`). Undo and Recently deleted use `unmerge`. Sync format 3.
Hold menus: `hold.svelte.ts` + `HoldMenu.svelte`. Back gesture: `back.svelte.ts`. Names: `names.ts`.

## Suggested order of work

1. **Install and open the desktop app once** and try: a full session with the window in the background (notification),
   keep-on-top, Space, the taskbar title.
2. **Put the folder under git** before the next round of changes. `app/.gitignore` already keeps build output
   and signing keys out. Until then, copy the folder somewhere before large edits.
3. **Play Store release build.** The APK is signed with `apk\debug.keystore` (password `android`), which the
   Play Store will not accept. Needed: your own upload key kept outside this folder, an `.aab` instead of an
   `.apk` (`npm run tauri android build -- --aab`), the exact-alarm declaration in the Play Console
   (see `app/README.md`), a privacy policy page (easy: the app collects nothing), and the store listing art in
   `app/art-source/store/`.
4. **Test flip to focus on a real phone**, screen on and screen off, and note the result here.
5. ~~Backup to a file on Android~~: done with the file bridge (19 Nov); still to be tried on a phone.
6. **Music controls and app tracking on Android.** Both need Kotlin in the generated Android project (like the
   widget). Music: `AudioManager.isMusicActive()` to know something is playing and
   `dispatchMediaKeyEvent()` for play/pause/next work with no permission; showing the song title needs
   notification access, which is a heavy permission to ask for. App tracking needs the special "usage access"
   permission (`UsageStatsManager`), and matters less on a phone that is face down while focusing.
7. **More from the data.** Insights covers the basics. With a few weeks of app tracking, per-habit and
   per-program breakdowns by day become worth adding. A proper single-instance lock for the desktop app
   (Tauri's single-instance plugin, which also brings the first window forward) would improve on the notice.
8. **Updates for other people.** Today updates are rebuilt from this folder. For friends, add Tauri's updater
   plugin: a signing key pair (`npm run tauri signer generate`), `createUpdaterArtifacts` in `tauri.conf.json`,
   and a public place for the installers (a GitHub repository's Releases works and can hold installers only,
   with the code kept private). Settings > Updates can then check that address instead. This is the first
   feature that needs network access, and the private key must never go in the project folder.
9. ~~Restyle the companion maker~~: done (19 Nov). Try recording on a phone and on the PC.
10. **Try sharing on a real phone**: Send to another app, Save to files, then open the file on a second device.

## Rules the code already follows

- Saved data and backups are untrusted: everything goes through `sanitize()` in `store.svelte.ts`.
- The clock is an end time, never a countdown, so it survives the app sleeping. Keep `finish(at)` dated from
  `at`, not from now.
- Anything that needs the native shell goes in `native.ts` and does nothing in a plain browser. Use
  `onPhone()` and `onDesktopApp()` there to split behaviour.
- No `{@html}` and no network. Built-in sounds are generated in `audio.ts`; the only audio files are ones people
  add themselves, kept on their device.
- A new saved field needs `types.ts`, `defaults()` and `sanitize()`; a new kind of added file also needs a
  media key in `mine.svelte.ts` and a line in `wanted()`, or it is cleared at the next start.
- Run `npm run verify` in `app/` before building either app.
