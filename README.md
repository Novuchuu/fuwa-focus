<div align="center">

# Fuwa Focus

**ふわ集中 · a soft little focus timer**

<img src="docs/images/welcome.png" width="380" alt="Welcome screen: Hana greets you and offers Start fresh, Restore a backup, or Sync from my other device">

*A floral focus timer and habit tracker with a companion who cheers you on—on **Windows** and **Android**, from one cozy codebase.*

[![Releases](https://img.shields.io/github/v/release/Novuchuu/fuwa-focus?label=latest%20release)](https://github.com/Novuchuu/fuwa-focus/releases)
[![Privacy](https://img.shields.io/badge/privacy-local--first-9ed4b8)](PRIVACY.md)

</div>

---

## What is Fuwa Focus?

Fuwa Focus is for quiet study sessions, gentle routines, and habits you actually want to keep. Pick a task, start a timer, and **Hana** (or another companion you choose) reacts along the way—petals, little lines, and calm colors instead of noise.

Under the hood, one tree in [`app/`](app/) ships as a **Tauri 2** desktop app and an **Android** app (SvelteKit + Rust). Your sessions, habits, notes, and settings stay **on your device**. No accounts, no ads, no analytics, no cloud backend—see **[PRIVACY.md](PRIVACY.md)** for the full picture.

## A peek inside

<table>
<tr>
<td width="50%"><img src="docs/images/timer-running.png" alt="Timer tab during an active Reading session, with Hana cheering you on"></td>
<td width="50%"><img src="docs/images/habits.png" alt="Habits tab with sample tasks, weekly goals, and progress rings"></td>
</tr>
<tr>
<td colspan="2"><img src="docs/images/timer-session.png" alt="Android home-screen widget while a focus session is running"></td>
</tr>
</table>

<small>Screenshots use sample data from a browser dev build; your habits and companions will look like your own.</small>

- **Timer** — Pomodoro, simple timers, flowtime-style counting, breaks, and chimes you can tame in Settings.
- **Habits** — weekly goals, streak-friendly views, and “all together” summaries when you want the big picture.
- **Notebook** — light notes tied to your weeks, on device.
- **Personalize** — soft themes, companion packs, and optional sounds (everything bundled; no phone-home fonts).
- **Widgets (Android)** — glanceable timer and habit progress on your home screen.

## Local-first, yours alone

Everything you create lives in your profile on that PC or phone. Backups are ordinary files you control. Fuwa Focus does **not** upload your focus history to Novuchuu or anyone else.

The only network use is **between your own devices**: optional **sync** on your Wi‑Fi (pair with a code or QR), plus an optional **encrypted away folder** (for example a directory in your cloud drive) when you are not on the same network. Updates can be fetched from this repo’s **Releases** when you turn that on. That is it—no sign-in, no telemetry.

## Get Fuwa Focus

Ready-made builds are on the **[Releases](https://github.com/Novuchuu/fuwa-focus/releases)** page (`CHANGELOG.md` has version notes). Latest published tag is usually the one on that page (for example **v0.10.9** with `fuwa-focus-*-setup.exe` and `fuwa-focus-*.apk`). Verify downloads with `SHA256SUMS.txt` and `SHA256SUMS.txt.minisig` when you want extra assurance.

### Windows

1. Download **`fuwa-focus-<version>-setup.exe`** from [Releases](https://github.com/Novuchuu/fuwa-focus/releases).
2. Run the installer. Windows may warn about an unknown publisher (the installer is not EV code-signed); choose **More info**, then **Run anyway**.
3. Open **Fuwa Focus** from the Start menu. The taskbar title shows time left; **Space** starts and pauses; Settings can keep the window on top.

**Already have this repository on your PC?** Double-click **`Install Fuwa Focus.bat`**—a small window builds the app the first time (several minutes), then runs the installer. A copy is saved as **`Fuwa Focus Setup.exe`** you can share. **`Fuwa Focus.bat`** launches the installed app. After you pull changes, use **`Update desktop app.bat`** or Settings → **Updates** on this machine; other PCs can use Settings → **Updates from GitHub** when enabled.

### Android

1. Download **`fuwa-focus-<version>.apk`** from [Releases](https://github.com/Novuchuu/fuwa-focus/releases).
2. Install the APK (sideload). Grant permissions only for features you turn on—notifications, exact alarms for on-time timer alerts, optional usage access, and **local network** when you pair or sync on Wi‑Fi (Android 17+ will ask on trusted networks).
3. Optionally add home-screen widgets for quick starts and today’s habit ring.

Building and signing your own APK from source uses **`build-apk.bat`** (release key in `signing/`, not in git). Play Store packaging notes live in [`docs/play-store.md`](docs/play-store.md).

### Linux / NixOS

The root **`flake.nix`** builds the desktop app: `nix build .#fuwa-focus`, `nix run .#`. It needs private **fuwa-core** as a flake input—see **`NIXOS.md`** and the Nix section in **`AGENTS.md`**.

---

## Sync with your other devices

On a fresh install you can **Start fresh**, **Restore a backup**, or **Sync from my other device** before the main screen opens—nothing is written until you finish, so an empty install will not duplicate junk.

Day to day, open **Settings → Sync**:

- **Same Wi‑Fi** — pair Focus with another phone or PC you own; discovery uses your LAN (six-digit code and QR). Payloads are encrypted device-to-device; nothing transits Novuchuu’s servers.
- **Away folder (optional)** — point at a folder you control; data is encrypted on the device before it is written. Export a key code from a device that already uses the folder to add a new one.

Background sync can run while paired devices are on the same network. Details and permissions: [`docs/android-permissions.md`](docs/android-permissions.md).

---

## Open Focus on a task

**Fuwa Plan** can hand off a task name on the same device (no network):

```text
fuwa-focus://start?task=<urlencoded name>
```

- Scheme `fuwa-focus`, host `start`, query `task` (UTF-8, `encodeURIComponent`—spaces as `%20`, e.g. `fuwa-focus://start?task=Lab%204`).
- Focus selects or creates that task (up to 40 characters, one line); the timer does not auto-start.
- Device pairing uses a different scheme: `fuwafocus://pair`.

---

## For developers

| Path | What it is |
|------|------------|
| [`app/README.md`](app/README.md) | Run `npm run dev` / `npm run tauri dev`, tests, Android pieces |
| [`RELEASING.md`](RELEASING.md) | Version bumps and release builds (often via sibling **fuwa-dev** scripts) |
| [`CHANGELOG.md`](CHANGELOG.md) | What shipped each version |
| `build-all.bat` / `make-release.bat` | Windows build windows into `release/<version>/` and GitHub publish |

Prerequisites: Node 20+, Rust, and sibling **[fuwa-core](https://github.com/Novuchuu/fuwa-core)** beside this repo. From `app/`: `npm ci`, then `npm run verify` before you open a PR.

---

<div align="center">

*Made with care by [Novuchuu](https://github.com/Novuchuu). If Fuwa Focus helps you focus a little easier, a star on the repo is a sweet thank-you.*

</div>