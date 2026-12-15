# Making a release

Releases live on GitHub under **Releases**, one per version tag (`v0.1.0`, `v0.2.0`, ...). Each one carries:

- `fuwa-focus-<version>.apk` for Android
- `fuwa-focus-<version>.aab` for Google Play (signed with the same upload keystore; see `docs/play-store.md`)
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
warning: More info → Run anyway. A signed in-app update uses a different key, below, and Windows may still show
that same warning when the installer runs.

## Signed updates for Windows

Settings → **Updates from GitHub** (0.9.0 and later) can offer a newer installer to someone who doesn't have this
folder. It is off until they turn it on, and it only looks when they press **Check for updates**. The app requests
one address and nothing else:

`https://github.com/Novuchuu/fuwa-focus/releases/latest/download/latest.json`

It sends no account, no device id, and no version in that address. The installer URL inside `latest.json` has to be
`https://github.com/Novuchuu/fuwa-focus/releases/download/v<version>/fuwa-focus-<version>-setup.exe`. Anything else
is refused. The file has to match a Tauri updater signature, including the version written into the signature.
The installer is opened only after `SHA256SUMS.txt.minisig` on that release matches the checksum file and the
installer matches the checksum. The public key is `app/src-tauri/release.pub`, compiled into the app. The same
check is used when a paired phone sends the installer and when Settings downloads one release. The private key
is not in this repository.
GitHub may redirect the download to its own release-asset host (`release-assets.githubusercontent.com` or
`objects.githubusercontent.com`). That redirect is how GitHub delivers a release file. The app does not use any
other update server.

`build-all.bat` and `make-release.bat` in fuwa-dev are unchanged. A build without the key below still succeeds,
and that copy's Check button says it has no update key and does not contact GitHub.

### The key (once, not in git)

On the PC that builds releases, from `app\`:

```
npm run tauri signer generate -w %USERPROFILE%\.fuwa\fuwa-focus-updater.key
```

Needs the Tauri CLI 2.12 or newer (`@tauri-apps/cli` in `app\package.json` is `^2`). The command prints a public
key, one line. The file it writes is the private key. Do not commit either. `.gitignore` ignores `*.key`.

Before the build that you ship, set these in that terminal. The public key is compiled into the app, so it has to
be set before `tauri build`, not after:

```
set TAURI_SIGNING_PRIVATE_KEY=<the contents of the .key file>
set TAURI_SIGNING_PUBLIC_KEY=<the public key line>
```

Set `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` as well only if you gave the key a password. Leave it unset otherwise.
Do not put the private key on the command line.

`make-release.bat` in this folder still calls fuwa-dev's script. If `TAURI_SIGNING_PRIVATE_KEY` is set when that
finishes, it then runs `tools\updater-release.ps1` and uploads `latest.json` onto the release it just published.
If the variable is not set, it publishes exactly what it did before and prints one line saying there is no in-app
update file.

You can also sign an installer that `build-all.bat` already put in `release\<version>\`:

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\updater-release.ps1
```

That writes `release\<version>\latest.json`. The signature is inside that file. The setup exe keeps the name
`fuwa-focus-<version>-setup.exe`.

### If a GitHub Actions workflow builds the installer later

The same names, which `tauri signer sign` and this app already read:

| Name | Kind | What it is |
| --- | --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | Actions secret | Private key contents |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Actions secret | Only when the key has a password |
| `TAURI_SIGNING_PUBLIC_KEY` | Variable, not a secret | Public key line, present for the build |

Do not generate the key in Actions, and do not commit it. The workflow should upload `latest.json` next to the
setup exe. `createUpdaterArtifacts` stays off in `tauri.conf.json`, so a normal `tauri build` does not require
the private key and does not fail the existing build.
