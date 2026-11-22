# Changelog

All notable changes to Fuwa Focus. Versions follow [semantic versioning](https://semver.org/);
the newest release is at the top.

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

[0.1.0]: https://github.com/Novuchuu/fuwa-focus/releases/tag/v0.1.0
