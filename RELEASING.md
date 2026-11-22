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

3. **Build both apps** on the PC: double-click **`build-all.bat`**. It builds the Windows installer, then the
   signed APK, and puts both in `release\` with the version in their names, plus `SHA256SUMS.txt`. It takes a
   while; the window says what it's doing and waits at the end. (It only builds; to install the new version on
   this PC, use Settings → Updates in the app.)

   The two halves can also be run on their own: `build-apk.bat` for the APK only, and Settings → Updates (or
   `Update desktop app.bat`) to build and install the desktop app.

4. **Commit, tag and publish:** commit the version bump and changelog, tag `v<version>`, push, then create the GitHub
   release from the tag with the two files attached and the changelog section as the notes.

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
