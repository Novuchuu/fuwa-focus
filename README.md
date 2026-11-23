# Fuwa Focus

A focus timer and habit tracker with a companion who reacts to your sessions.
One codebase (`app/`) builds the Windows desktop app and the Android app.

Ready-made builds (APK and Windows installer) are on the repository's **Releases** page; `CHANGELOG.md` lists what
changed. `RELEASING.md` explains how to make a new release. On NixOS, install it from this flake: see `NIXOS.md`.

## Install it on this PC

Double-click **`Install Fuwa Focus.bat`**. A small Fuwa Focus window shows the steps while it builds the app
(several minutes the first time), then the installer opens. After that Fuwa Focus is a normal program: Start
menu, Desktop shortcut, and an entry under Settings > Apps > Installed apps.

A copy of the installer is saved here as `Fuwa Focus Setup.exe`. It works on any Windows 10 or 11 PC, so you
can send it to friends. Windows will warn that it is from an unknown publisher, because it is not code-signed;
"More info" then "Run anyway" continues.

## Updating

After the code in `app/` changes, either:

- open Fuwa Focus > Settings > **Updates** and press **Update now**, or
- double-click **`Update desktop app.bat`**.

Both open the same update window: it rebuilds, installs the new version over the old one without any questions,
and opens the app again. Your data is kept. If something goes wrong the window shows the reason, and
`tools\last-update-log.txt` has the full output.

Updates come from this folder, so the Updates section only appears on this PC. Friends need a new
`Fuwa Focus Setup.exe` until updates are published online (see `HANDOFF.md`).

`Fuwa Focus.bat` opens the installed app (and installs it first if it is missing).

The desktop app shows the time left in the taskbar, can stay on top of other windows (Settings), and
starts or pauses with the Space key. Your data is kept on this PC only; Settings has backup and restore.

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
    HANDOFF.md               where the project stands and what to do next
    index.html               the very first single-file prototype; kept for reference, not used by the app
