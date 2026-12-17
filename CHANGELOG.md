# Changelog

All notable changes to Fuwa Focus. Versions follow [semantic versioning](https://semver.org/);
the newest release is at the top.

## Unreleased

## [0.10.9] - 2026-12-17

- Fixed the local network address used for six-digit discovery and QR pairing on Linux and Android. If discovery fails, enter the six digits and the local address shown alongside them.
- Android 17 asks for local network access when you start pairing or sync. Allow it on your trusted Wi-Fi network.

## [0.10.8] - 2026-12-16

- **Away folder on Android with Google Drive.** The folder is written in a way Google Drive accepts, and if it still can't be written, the Sync status now shows the real reason instead of "unknown error". If it says the folder permission was lost, pick the folder again (fuwa-core#65).

## [0.10.7] - 2026-12-16

- **Fixed: the app closed a few seconds after opening on Android when the away folder was on.** A problem with the chosen folder (for example a Google Drive folder) could close the app. Now the app stays open, and the away folder just reports that it could not be used (fuwa-core#63).

## [0.10.6] - 2026-12-16

- **The away folder now actually syncs.** It writes after every save, after syncing on your Wi-Fi, every few minutes, and as soon as you pick the folder. Everything is encrypted before it leaves your device.
- **One Fuwa folder for every app.** Pick your Drive "Fuwa" folder once, and each app uses its own subfolder (focus, plan, note, cards).
- **Choose folder on PC.** There is a "Choose folder" button on the computer now.
- **Same key code on both devices.** Export the code on one device and import it on the other, with the same passphrase.

## [0.10.5] - 2026-12-15

- **Away folder, optional and off by default.** Pick a folder, for example one in Google Drive, and your devices can sync through it when they are not on the same Wi‑Fi. Everything is encrypted on your device before it is written to the folder, so the folder only ever holds encrypted files. To add a new device, export the key code on a device that already uses the folder and enter it on the new one (core 0.12.1, fuwa-core#58).

## [0.10.4] - 2026-12-15

### Added
- **First-run sync from your other device.** On a new install you can **Start fresh** (the guided setup), **Restore a backup**, or **Sync from my other device** before the main screen opens. Sync uses the same Wi‑Fi pairing as Settings and only lists other **Fuwa Focus** devices. Nothing is written to disk until you finish, so an empty install is not duplicated on sync.

### Changed
- **Hana's daily note on the Notebook home is a reminder again.** Long notes expand when you tap them (or Read all), resurfaced notes no longer ask "Still how you see it?" with **Still true** / **Add to it**, and the header uses your relative time (for example "You wrote this a week ago 🌸"). Open questions still work as before.

### Sideload and Hub
- **Fuwa Hub.** Fuwa Hub on your PC can start sessions and read today's summary through a local command inbox (fuwa-core 0.12.1). Nothing leaves your devices, and you can turn it off in Settings.
- **Android (sideload APK only, no Play Store).** Permissions reviewed for sideloading: notifications are asked for on Android 13+, and background sync declares network-state access. Reminders use exact alarms (USE_EXACT_ALARM), with an inexact fallback if exact alarms are unavailable.
- Background sync is on by default when you already have paired devices.

## [0.10.3] - 2026-12-12

### Fixed
- **LAN sync on a Linux PC with Docker or VM bridges no longer tells paired phones they are on a different network.** The shared fuwa-core sync layer now picks the real Ethernet/Wi‑Fi address for pairing, sends discovery on each local subnet, keeps listening on TCP 47321 (with a clear error if that port is taken), and still accepts reachable peers on another private subnet.

## [0.10.2] - 2026-12-09

### Fixed
- **Background sync on Android no longer closes the app.** Turning the switch on (or opening the app when it was already on) clears JNI errors instead of leaving a pending exception, keeps the shared flag off when scheduling fails, and shows a short message when permission is denied.
- **Sync version notices only compare Fuwa Focus devices.** Paired Fuwa Plan or Fuwa Cards builds no longer trigger a wrong "newer version" banner.
- **The paired-device list no longer shows duplicates** after re-pairing or stale entries (fuwa-core peer handling).
- **Android release builds keep a single `fuwa-focus://start` intent-filter** (Tauri deep-link config is the source; the manifest patch drops extras).

## [0.10.1] - 2026-12-06

The first release since 0.7.1. It includes the sync, calendar, and update work from 0.8.0 through 0.10.0, plus a checked installer and the Windows background helper.

### Added
- **Updates are checked before they open.** A paired phone can hand this computer a Windows installer, Settings can download one release from GitHub, and Check for updates on Windows does the same. Each one is kept only when the checksum file's signature matches this app, and the installer matches that file. A file signed by some other key is refused. Nothing is installed until you ask, and it is not run silently.
- **Background sync on Windows, still off until you turn it on.** The installer includes a small helper that syncs once with devices you already paired and then exits. There is no notification and no account. If the helper is missing, the app itself can do that one pass. Turning the switch off removes the startup entry. The Sync page lists what the helper did.
- **Looking back.** Habits → All together → Looking back lists each habit and each program for the last 14 days, one day at a time.
- **Open on a task.** A link can open Fuwa Focus with a task name already filled in. It stays on this device.
- **Music on Android.** The strip can show the song that's playing and use play, pause, and skip. The app explains notification access first, reads only the current song, and hides the strip if you say no.
- **Apps during focus on Android.** While the focus clock runs, Fuwa Focus can record the name of the app in front and for how long. Usage access is off unless you turn it on, it stays on the phone, and nothing is recorded if you say no.
- **Sync that keeps both edits.** A habit renamed on one device and recolored on another both stick. Minutes, ticks, and petals still add. A large sync can be undone for a few minutes, and the last few syncs stay on this device. You can type a hotspot or USB address. A public address is refused. Unpair still forgets a device, and Lost stops another of your devices from introducing it again.
- **Away from home.** An encrypted file in a folder you choose. It stays off until you turn it on. Nothing is uploaded.
- **A local helper for other apps on this computer.** Settings can turn on a local MCP server. It listens only on this computer, it is read-only, and it stays off until you ask.

### Changed
- **Petals come only from focused minutes.** Starting a session, or opening the app, no longer adds extra petals. Petal totals you already have are left as they are.
- The sync format is 5. A device still on 0.7.1 waits until it updates. A saved file from that version still opens here.

### Notes
- No signing key and no keystore are in this repository. The file here is the public half of the release key.

## [0.10.0] - 2026-12-06

### Added
- **Sync across the devices you already paired.** Edits to a habit's name, colour and the rest meet up with version stamps, so a wrong clock cannot throw one away. Minutes, ticks and petals still add. A large sync can be undone for a few minutes, and the last few syncs are listed on this device.
- **Background sync and away-from-home, both off until you turn them on.** Background sync uses an inexact Wi-Fi alarm on Android and a small helper on Windows. Neither shows a notification. Away-from-home writes an encrypted file in a folder you choose. Nothing is uploaded.
- **Hotspot or USB.** Settings → Sync can use an address you type, such as a phone hotspot. A public address is refused.
- **Lost device.** Unpair still forgets a device. Lost also stops another of your devices from introducing it again.
- **Experimental MCP on the computer.** Settings can turn on a local server at 127.0.0.1. It stays off until you ask. A paired phone can offer this computer a checked installer, and this computer can fetch a signed GitHub release when you ask.
- The sync format is 5. A paired device still on 0.9.0 waits until it updates, because that build does not say it can keep fields it does not know. A saved file from 0.9.0 still opens here.

### Notes
- Installers downloaded from GitHub are refused until a minisign release public key is added. No signing key is in this repository.

## [0.9.0] - 2026-12-06

### Added
- **Signed updates on Windows.** Settings → Updates from GitHub can look for a newer installer on this app's GitHub releases. It is off until you turn it on, and it only checks when you press the button. The download has to match a Tauri updater signature. Nothing about this PC is sent.
- **Music controls on Android.** The strip can show the song that's playing and use play, pause, and skip. Android calls this notification access. The app explains that before opening the setting, reads only the current song, and hides the strip if you say no.
- **Apps during focus on Android.** While the focus clock runs, Fuwa Focus can record the name of the app in front and for how long. Android calls this usage access. It is off unless you turn it on, it stays on the phone, and nothing is recorded if you say no.

## [0.8.0] - 2026-12-06

### Changed
- **Petals come only from focused minutes.** Starting a session, or opening the app, no longer adds extra petals. Petal totals you already have are left as they are.

### Added
- **Looking back, by day.** Habits → All together → Looking back lists each habit and each program for the last 14 days, one day at a time.
- **Open on a task.** `fuwa-focus://start?task=<urlencoded name>` opens Fuwa Focus (or the window that's already open) with that name filled in as the timer's task. It stays on this device. See README.

## [0.7.1] - 2026-12-02

### Fixed
- The app opens again on Android. 0.7.0 closed itself the moment it was launched.

## [0.7.0] - 2026-12-01

### Added
- **Random note widget** (Android): a note from your notebooks, a different one each day. ↻ shows another one
  right on the home screen; tapping the note opens the Notebook at it. Hidden notebooks are left out.

### Changed
- Saving and syncing now use the same shared code as the other Fuwa apps. The sync format is 4, the same as
  0.6.0, so a paired device on 0.6.0 can keep syncing.
- The top bar shows icons. Each tab keeps its name as its label and tooltip.
- The Flip calendar Timer look is gone. A saved choice of it falls back to the slip.
- Settings no longer has its own Dark mode row. Dark mode stays in Personalize.
- Updating this PC and building a release now follow the same steps as the other Fuwa apps.

### Fixed
- A change made during a sync (a session finishing, a note saved in that second or so) is no longer
  overwritten by the sync's result, on either device. It is kept on top and goes over at the next sync.
- Home-screen widgets move on to the new day at midnight by themselves. Before, Start, Today and Week still
  showed yesterday's habits as done until the app was opened. The app now leaves the widgets the week ahead, a
  quiet alarm redraws them just after midnight (also after a restart, an update, or a clock or time-zone change),
  and Hana greets you for the time it is now.
- A new day reached on both devices while a sync is running (a session crossing midnight, or each device
  logging that day before the next sync) keeps both devices' minutes and ticks. The week on the widgets still
  counts each of those days once. The long-break count starts from the sessions on the new day.

## [0.6.0] - 2026-11-27

### Added
- **Tasks**: things you finish once, like "Lab 4", listed in Habits → All together above your habits. Tick one off
  (with Undo), Start it, or tap its name to rename it, move it to a habit or delete it. Finished ones are under
  "Done". A task can belong to a habit: its time then counts for that habit too, and its notes go in that habit's
  notebook. Each task shows how long you've spent on it so far.
- **One picker on the Timer**: the habit menu became "What are you working on?", with your tasks on top and your
  habits (and Misc) below.
- **Scan a code** next to Show a code on a phone opens the camera to scan another device's pairing code.

### Changed
- **Personalize**: the Garden tab is gone. Themes, companions and sounds are in Settings → Personalize, and the
  petals open it. The top bar has four tabs now.
- "Edit habits" is now just **Edit**.
- **Update every device**: tasks changed what syncs, so a phone and a PC only sync once both have 0.6.0. The app
  says which one needs the update.

### Fixed
- The month calendars under Edit lost their columns in 0.4.1 and the S M T W T F S letters ran together. The
  calendars line up again, without the letters.

## [0.5.0] - 2026-11-26

### Fixed
- Editing a line higher up in a note no longer throws the cursor to the last line (in the full-page editor and
  when writing a new note from the Notebook). The box's "focus when it opens" was running again on every keystroke.
- Photos and videos that arrive by sync show straight away, without reopening the app.
- A photo added to a note you're still writing could be tidied away by a sync happening at the same time.

### Added
- **Paste pictures into notes**: a copied photo or video (or one from the keyboard's clipboard) goes onto the note,
  like one picked with 📷.
- **What synced drops down from the top**: when a sync brings something, a card slides down ("Synced with Pixel 8 ·
  3 notes · 2 sessions") for about four seconds; tap it or flick it up to send it away sooner. Nothing shows when a
  sync brings nothing. On the PC too, for what a phone sent.
- **Notes come back after a crash**: what you were writing (after a session, a new note, or editing or adding to a
  note), photos included, is kept as you type and brought back when the app opens again, the way the timer is.
  The note after a session comes back with its session. Kept on this device only, for up to two weeks.

### Changed
- **Phone-to-phone sync.** A phone's Settings → Sync now has **Pair a device**: **Show a code** puts up a QR code
  and the 6 digits for another phone to scan or type (the other phone gets the same "Pair with …?" a PC shows).
  Paired devices show 📱 or 🖥 for what they are. Phones answer sync while the app is open, so every device syncs
  with whichever others are on the Wi-Fi, and changes travel across all of them like a mesh. A sync that runs
  into another one already going is turned away and tried again later.
- Less explaining text on the phone's pairing screens and in "Pair with …?".

## [0.4.2] - 2026-11-24

### Fixed
- Opening the app no longer flickers. On Android the opening screen stays up until the timer is ready, then goes
  straight to it: no black screen, no empty page, no 25:00 for a moment and no ring sweeping round as it opens.
  The opening screen and the space behind the app now use the app's own background colour.

### Changed
- The app opens faster: only the tab on screen is built at first, the others a moment later, and it no longer
  waits to check the free space on the phone before showing anything.

## [0.4.1] - 2026-11-23

### Added
- Three more Timer looks: **Flip calendar** (the minutes as the big date, the mode on the coloured band),
  **Bookmark** (a ribbon that fills from the top as the session goes) and **Round window** (the time in a round
  window, with a ring filling around it).
- Settings → Timer look shows a small preview of every look to pick from.
- **Rearrange** links on Habits and on the Notebook shelf, to put them in order with the ≡ handles.
- One place for files shared from Fuwa Focus: Garden → **Shared with you** opens a companion or a sound.

### Changed
- On a phone, the menu you get by holding a habit, notebook or note is now in Settings → Experimental → "Hold for
  a menu on the phone", off unless you switch it on (everything in it is still on the buttons). On a computer it
  always works, as does right-click. Holding a habit or notebook and sliding it to move it works everywhere.
- Your own companions can have as many lines for a moment as you like (up to 12): two boxes to start, "+ Add a
  line" for more, and × to remove one. A moment without lines stays quiet (it no longer borrows Hana's words).
- The paper slip keeps the same size whatever time it shows (up to 999:59).

### Fixed
- Words in notes can be selected and copied on a computer. On a phone this is in Experimental ("Select words in
  notes on the phone").

## [0.4.0] - 2026-11-23

### Added
- Each device says when another paired device has a newer version ("Desktop has a newer version 0.3.2",
  Update / Later), or an older one (OK). Every sync passes along the newest version any device has heard of, so
  the news reaches all your devices. Later waits for an even newer one.

### Changed
- A new look for the Timer: a paper slip with the mode as a little stamp (集中) and a strip along the bottom
  that fills as the session goes. The old look, a ticket among flowers, is in Settings → Timer look → Flowers.
- Merging notebooks (and moving single notes) is no longer experimental: it's in for everyone.
- Putting habits and notebooks in order: hold one until the menu opens, then keep holding and slide it where it
  goes. Or pick **Rearrange** in the menu: each gets a ≡ handle to drag (or arrow keys), and a Done bar.
- The hold menu opens a little sooner (before Android's own long-press).
- "How this works" is gone from Edit habits.
- The ✎ by the Timer's length turns the big number into a box with the number pad up: type the minutes, Enter.
- Android builds are for 64-bit phones only: about four times faster to build, and a much smaller download.

### Fixed
- On phones, holding a habit or notebook could start a drag instead of opening the menu: a drag now only starts
  once the finger really slides.
- The "newer version" banner on the phone said "Update this PC". It now says "Update this phone", names the
  device that has the newer version, and its Update button gets the new version from the PC over Wi-Fi.
- The top row of squares in the Grid view was cut off a little.
- Dragging a habit or notebook around a lot could leave it stuck out of place. Dragging past the edge of the
  window, letting go outside it, or pressing Esc now cancels the move and puts everything back.
- Holding the same notebook a second time didn't open its menu.
- The bottom of Settings always said "Fuwa Focus 0.1.0". It now shows the real version.
- The warning about the two devices' clocks being apart (0.3.0) never showed.
- In the Flowers look, 集中 could turn sideways and read backwards on short screens.

## [0.3.0] - 2026-11-22

Sync data format 3: a 0.3.0 device only syncs with 0.3.0 or newer. Update both (the phone can update from the PC).

### Added
- Merge habits: two habits that are really the same (say "Study" and "School") become one. Ticked days, minutes,
  sessions and notes all move over, and you pick which name to keep. From a habit's Edit form, from holding it, or
  from the question that appears when two habits have the same name. Undo, or restore it from Recently deleted.
- Renaming a habit to the name of another one asks whether to merge them instead.
- Hold anything: press and hold a habit, a notebook or a note for its menu (with a small buzz). Right-click on a PC.
- Drag to reorder: hold a habit or notebook and move it. The Notebook shelf and the widget follow the order.
- The phone's back gesture closes menus and sheets, goes back from a notebook or a Settings page, then to the Timer.
- Sync warns when the two devices' clocks are more than 5 minutes apart.

### Changed
- Onboarding: "For how long each time?" has Custom (type the minutes) in place of 40 min.
- The Timer fits on a phone screen without scrolling: a smaller clock and Hana, and no label over the habit picker.
- The clock follows the length slider while you drag it, instead of after you let go.

### Fixed
- A session that runs past midnight is split between the two days instead of counting all on the second.
- A merge made on one device can't be undone or double-counted by the other device using the old habit meanwhile.
- The welcome screens no longer run under the phone's status bar.

### Security
- Every name in the app (habits, chapters, timers, themes, companions, sounds, your name, device names from sync)
  is cleaned: one line, no invisible or right-to-left trick characters, and a length limit.

## [0.2.0] - 2026-11-22

Sync data format 2: a 0.2.0 device only syncs with 0.2.0 or newer. Update both.

### Sync
- Devices tell each other their version. If one has a newer sync format, nothing is exchanged and the Sync page says
  which one needs to update, instead of an older app quietly dropping data it doesn't know.
- **Update from the PC:** a phone on an older version can copy the new phone app from your PC over Wi-Fi and
  install it (Android checks it's signed with the same key). The PC shows a banner when the phone is newer.
- With "Sync on this Wi-Fi" on, the phone also syncs every few minutes while the app is open, and about 20 seconds
  after a change.
- Windows: **Start with Windows** (opens quietly in the tray) and **Closing keeps it in the tray**, with a tray
  menu that shows when the phone last synced.

### Notebook
- **Hide a notebook from the shelf:** ⋯ in the notebook's corner → Hide from the shelf. Hidden ones are under
  "Hidden notebooks", still open, and still get notes. The same menu has Move all notes and Export.
- Tapping Notebook (or Settings) at the top while inside it goes back to its first page.

### Timer and look
- **Timer** (was "Simple timer") is now the first choice and the default for new people. Flowtime is gone: the
  Timer's ↑ Count up does the same (anyone on Flowtime moves to the Timer).
- Onboarding asks how you'll focus: Timer, Pomodoro or Habit length.
- Pomodoro shows where you are in the round: four dots under the clock (then ☕ for the long break) and
  "Focus 2 of 4 · then a 5-min break".
- **Dark mode** (Follow phone / Light / Dark) is now at the top of Settings too, with a link to the themes.
- Mosaic Portrait is gone from the themes (anyone using it gets White Bouquet).

### What's new
- After an update, a few cards with your companion show what changed (once per device).

### Backups
- **Include videos from notes:** an option in Make a backup, off unless ticked, offered when they fit in one file.
  Notes' photos now go in even when no companions or sounds were added.

### Android
- The timer now shows on the lock screen too (it was sent as a silent notification, which many phones keep off
  the lock screen).

## [0.1.0] - 2026-11-22

First tagged release. Android (APK) and Windows (installer), plus a Nix flake for NixOS (see `NIXOS.md`).

### Focus
- Simple timer with a slider up to 3 hours, plus a **↑ Count up** button right under Start for open-ended sessions.
- Breaks, a session note when a session ends (with **⤢** to open a full editor), chimes and background sounds.
- Desktop: time left in the taskbar, stay-on-top window, Space to start or pause.

### Habits and garden
- Habits with a combined view of all habits, streaks and a garden that grows with petals earned from focus time.
- Companions (including cut-out companions and the companion maker) that react to your sessions.

### Notebook
- Notes written in **Markdown** with live styling: headings, bold, italic, lists, checklists, quotes, links.
- **Photos and videos** in notes, with a full-screen viewer.
- **Questions:** any line that starts and ends with `?` becomes a question. Open questions gather in a box at the top
  of the notebook; answer, edit, snooze or send them to Anki.
- Export notes as Markdown, plain text, Org or Anki cards. Recently deleted keeps removed notes for a while.

### Sync and backups
- Pair a phone and a PC once (QR code or 6 digits) and they sync over Wi-Fi. No server, no account.
- First sync between two devices can combine habits with the same name, and petals and progress from both add up.
- Backups to a file (with pictures and sounds), daily automatic copies on the PC, restore from Settings.

### Android
- Eight home-screen widgets.
- Release APKs are signed with the project's own release key (earlier test builds used a debug key, so a phone with a
  test build installed must uninstall it once before installing this one; make a backup in Settings first).

[0.10.1]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.10.1
[0.10.0]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.10.0
[0.9.0]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.9.0
[0.8.0]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.8.0
[0.7.1]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.7.1
[0.7.0]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.7.0
[0.6.0]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.6.0
[0.5.0]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.5.0
[0.4.2]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.4.2
[0.4.1]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.4.1
[0.4.0]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.4.0
[0.3.0]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.3.0
[0.2.0]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.2.0
[0.1.0]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.1.0
