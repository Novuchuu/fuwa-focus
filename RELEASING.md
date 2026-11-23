# Making a release

Releases live on GitHub under **Releases**, one per version tag (`v0.1.0`, `v0.2.0`, ...). Each one carries:

- `fuwa-focus-<version>.apk` for Android
- `fuwa-focus-<version>-setup.exe` for Windows
- the notes for that version from `CHANGELOG.md`

## Steps

1. **Pick the version.** Bug fixes only: bump the last number (0.1.0 → 0.1.1). New features: the middle one
   (0.1.0 → 0.2.0). Then:

       python3 tools/bump-version.py 0.2.0

   This updates `app/package.json`, `app/package-lock.json`, `app/src-tauri/tauri.conf.json` and
   `app/src-tauri/Cargo.toml`. Android's versionCode comes from it, so phones see it as newer.

2. **Write the changes** at the top of `CHANGELOG.md` under a new `## [0.2.0] - YYYY-MM-DD` heading, and add the
   link line at the bottom.

3. **Commit and push** the version bump and changelog to `main` on GitHub.

4. **Build and publish** on the PC: double-click **`make-release.bat`**. It:
   - gets the latest code from GitHub (the first time, it links the folder to GitHub; the signing key, builds
     and backups stay where they are),
   - stops if this version is already released or `CHANGELOG.md` has no section for it,
   - builds both apps with `build-all.bat` (the Windows installer, then the signed APK) into `release\<version>\`,
   - stops if the APK was signed with the test key,
   - shows what it's about to publish and asks, then creates the GitHub release `v<version>` with the three
     files and the changelog section as the notes.

   `make-release.bat nobuild` skips the build and publishes what `build-all.bat` already put in `release\<version>\`.

   Needed once on the PC: Git and the GitHub CLI (`winget install Git.Git GitHub.cli`); the first run asks you to
   sign in to GitHub in the browser.

   To only build (no release), double-click `build-all.bat`: a window asks for the version (it sets the app's
   version if you type a new one), builds both apps into `release\<version>\`, and can update the app on this PC
   too. `build-all.bat console` does the same in a console window. `build-apk.bat` builds just the APK, and
   Settings → Updates (or `Update desktop app.bat`) builds and installs the desktop app.

## What a developer needs

- **Node.js** (LTS) and **Rust** (rustup.rs) for both apps.
- **Android Studio** with the Android SDK and NDK for the APK (`build-apk.bat` finds them in their usual places,
  or set `JAVA_HOME`, `ANDROID_HOME` and `NDK_HOME`), plus the Rust Android targets:
  `rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android`.
- On NixOS: `nix build` builds the Linux desktop app (see `NIXOS.md`).

## The signing key

Android releases are signed with `signing\fuwa-focus-release.keystore` (alias `fuwa`), password in
`signing\keystore-password.txt`. That folder is **never** committed (see `.gitignore`).

Keep a backup of both files somewhere private. Every future APK must be signed with this same key, or phones that
already have Fuwa Focus can't update to it. If the key is ever leaked, someone could make an APK that installs as an
update of yours.

If the key is missing, `build-apk.bat` falls back to the test key in `apk\debug.keystore` and says so in
`apk\build-log.txt`. Don't publish an APK built that way.

The Windows installer is not code-signed (that needs a paid certificate), so Windows shows an "unknown publisher"
warning: More info → Run anyway.
