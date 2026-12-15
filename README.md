# Fuwa Focus

Privacy: [PRIVACY.md](PRIVACY.md). Play Store build checklist: [docs/play-store.md](docs/play-store.md).

A focus timer and habit tracker with a companion who reacts to your sessions.
One codebase (`app/`) builds the Windows desktop app and the Android app.

Ready-made builds (APK and Windows installer) are on the repository's **Releases** page; `CHANGELOG.md` lists what
changed. `RELEASING.md` explains how to make a new release.

**Linux / NixOS:** root `flake.nix` builds the desktop app (`nix build .#fuwa-focus`, `nix run .`). It pulls private
**fuwa-core** as a flake input — set `access-tokens = github.com=<token>` in Nix config or use SSH flake URLs. See
`NIXOS.md` and the **Nix / Linux** section in `AGENTS.md`.

## Install it on this PC

Double-click **`Install Fuwa Focus.bat`**. A small Fuwa Focus window shows the steps while it builds the app
(several minutes the first time), then the installer opens. After that Fuwa Focus is a normal program: Start
menu, Desktop shortcut, and an entry under Settings > Apps > Installed apps.

A copy of the installer is saved here as `Fuwa Focus Setup.exe`. It works on any Windows 10 or 11 PC, so you
can send it to friends. Windows will warn that it is from an unknown publisher, because it is not code-signed;
"More info" then "Run anyway" continues.

## Updating

On the PC that has this folder, after the code in `app/` changes, either:

- open Fuwa Focus > Settings > **Updates** and press **Update now**, or
- double-click **`Update desktop app.bat`**.

Both open the same update window: it rebuilds, installs the new version over the old one without any questions,
and opens the app again. Your data is kept. If something goes wrong the window shows the reason, and
`tools\last-update-log.txt` has the full output.

That rebuild only exists on the PC with this folder. On other Windows PCs, Settings > **Updates from GitHub**
can download a signed installer from this repo's GitHub releases. It is off until someone turns it on, and it
only checks when they press the button. See `RELEASING.md` for the signing key and `latest.json`. The first
copy of a version that includes this still has to be installed from `Fuwa Focus Setup.exe`.

`Fuwa Focus.bat` opens the installed app (and installs it first if it is missing).

The desktop app shows the time left in the taskbar, can stay on top of other windows (Settings), and
starts or pauses with the Space key. Your data is kept on this PC only; Settings has backup and restore.

## Opening Focus on a task

Fuwa Plan can open Fuwa Focus with a task name already filled in. This stays on the device. There is no network request.

```
fuwa-focus://start?task=<urlencoded name>
```

- The scheme is `fuwa-focus`, the host is `start`, and the query parameter is `task`.
- The name is UTF-8, percent-encoded the way `encodeURIComponent` does it. A space is `%20`. Example: `fuwa-focus://start?task=Lab%204`.
- Windows registers the scheme for the current user (Tauri deep link), including when Focus is already installed. Android registers `fuwa-focus://start` on the app. If Focus is already open, the same link is handed to that window and the window comes forward.
- Focus sets the timer's task to that name. An open task with the same name is selected. Otherwise a new task with that name is added and selected. The timer does not start by itself.
- The name is cleaned like other names in the app: one line, at most 40 characters. An empty name does not change the task.
- A link that is not `fuwa-focus://start` is ignored here. Pairing still uses `fuwafocus://pair`.

When the session ends, it is saved under the task that was selected, the same as picking that task under "What are you working on?".

## What is in this folder

    Install Fuwa Focus.bat   build and install, in the update window
    Update desktop app.bat   rebuild and reinstall after code changes (same window)
    Fuwa Focus.bat           open the installed app
    Fuwa Focus Setup.exe     the installer itself, once built; safe to share
    tools\updater.ps1        the update window
    tools\install-plain.bat  the same build in a console window, for troubleshooting
    build-all.bat            opens the build window: type the version, it builds both apps into release\<version>\
                             (and can update the app on this PC); "build-all.bat console" for the console
    make-release.bat         get the code from GitHub, build both, and publish a GitHub release (asks first)
    build-apk.bat            build and sign the Android APK into apk\
    apk\                     built Android packages and the old test signing key (not in git)
    signing\                 the release signing key and its password (not in git: back it up!)
    CHANGELOG.md             what changed in each version
    RELEASING.md             how to make a release
    tools\bump-version.py    set the version number everywhere at once
    flake.nix, nix\          build and install on NixOS (see NIXOS.md)
    app\                     the real app: source, tests, art. Start with app\README.md
