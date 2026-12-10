# Fuwa Focus — agent guide

## What this repo is

Fuwa Focus is Novu's local-first, anime-styled productivity app: a focus timer and habit tracker with a companion who reacts to sessions. One tree under `app/` ships as a **Windows desktop** app and an **Android** app via **Rust + SvelteKit + Tauri 2**. Data stays on the device; the only intentional network use is **sync and updates between the owner's own devices** (Wi‑Fi / USB / paired transfer)—never telemetry, cloud accounts, or third-party backends.

## Architecture map

| Path | Role |
|------|------|
| `app/` | The product: SvelteKit UI (`src/`), Vitest tests, Vite config, npm scripts. |
| `app/src-tauri/` | Tauri shell: `lib.rs` (commands), `sync.rs`, Windows tray/updater (`pc.rs`, `release.rs`, `update.rs`), `bin/fuwa-syncd` background helper, `tauri.conf.json`, Android gen under `gen/android/`. |
| `app/src/lib/store.svelte.ts` | Saved app state and `save()`; only this file should touch persisted storage from the UI. |
| `app/scripts/` | `stage-syncd.mjs` (bundle helper for Tauri), `tauri-with-syncd.mjs` (desktop build wrapper). |
| `tools/` | Thin wrappers; most logic lives in the sibling **fuwa-dev** repo (see below). |
| Root `*.bat` | Windows entry points that call **fuwa-dev** shared scripts (`build-all.bat`, `build-apk.bat`, `make-release.bat`). |
| `.github/workflows/ci.yml` | Linux CI (no full installer/APK build). |
| `.github/workflows/release.yml` | Manual release builds (Windows NSIS + signed Android APK, checksums, minisign). `workflow_dispatch` with `dry_run` default true; publish uses the `release` environment. |
| `fuwa-app.json` | Slug/name for release notes and workflow env (with `release.yml`). |
| `.cursor/skills/verify-fuwa-focus/` | Optional browser harness around `npm run verify` (port **1420**, isolated profile). |
| `README.md`, `app/README.md`, `RELEASING.md`, `CHANGELOG.md` | User docs and release process (human-oriented detail). |

**fuwa-core** (private sibling checkout `../fuwa-core`, same parent as this repo):

- Rust: `fuwa-core = { path = "../../../fuwa-core/rust" }` in `app/src-tauri/Cargo.toml` — sync, saving, backups, release checksum verification, shared theming hooks.
- TypeScript/Svelte: `@fuwa/core` → `../../fuwa-core/src` (`app/svelte.config.js`, `app/tsconfig.json`) — merge/sync UI pieces (e.g. `SyncPage`, `McpSettings`).
- Android: `app/src-tauri/gen/android/app/build.gradle.kts` adds `fuwa-core/android/src/main/java` to the main source set (status-bar padding shared with other Fuwa apps).

**fuwa-dev** (sibling `../fuwa-dev`, not in git here):

- `tools/bump-version.py`, `build-all.bat`, `build-apk.bat`, `make-release.bat`, `tools/updater.ps1`, etc. delegate to `fuwa-dev/tools/shared/`. Release builds and signing run on Novu's PC through those scripts—not in CI.

## Commands

Prerequisites: **Node 22** (CI) / **20+** (`app/README.md`), **Rust stable**, sibling **fuwa-core** checked out and `npm ci` in both `../fuwa-core` and `app/`. Cloud Agent install is defined in `.cursor/environment.json` (clones fuwa-core, Linux WebKit deps for Tauri).

All npm commands below run from **`app/`**:

| Command | Purpose |
|---------|---------|
| `npm ci` | Install JS deps (after fuwa-core `npm ci`). |
| `npm run dev` | SvelteKit only at `http://localhost:1420` (`strictPort: true` in `vite.config.js`). |
| `npm run tauri dev` | Desktop window with live reload (`npm run tauri …` uses `scripts/tauri-with-syncd.mjs`). |
| `npm run tauri android dev` | Android dev (SDK/NDK required; see `app/README.md`). |
| `npm run check` | `svelte-check` with `--fail-on-warnings`. |
| `npm test` | Vitest: unit (`src/**/*.test.ts`) + UI config (`vitest.ui.config.js`). |
| `npm run verify` | **`check` + `test` + `vite build`** — same gate as CI. |
| `npm run build:syncd` | Build `fuwa-syncd` and stage `src-tauri/binaries/fuwa-syncd-<triple>` for `tauri-build`. |
| `npm run desktop` / `npm run tauri build` | Full Windows/desktop bundle (needs platform toolchain; not run in CI). |
| `cargo check` / `cargo build` | From `app/src-tauri/` (CI runs `cargo +stable check` after `build:syncd`). |

Windows release-style builds (local PC, fuwa-dev): `build-all.bat`, `build-apk.bat`, `make-release.bat` at repo root.

**CI** (`.github/workflows/ci.yml` on `main` and PRs): checkout fuwa-core with secret `FUWA_CORE_TOKEN` → `npm ci` both → **`npm run verify`** → **`npm run build:syncd`** → **`cargo +stable check`**. It does **not** run `tauri build` or Android APK builds.

## Release

1. Choose semver (bugfix → patch, features → minor). Run `python3 tools/bump-version.py X.Y.Z` (forwards to fuwa-dev; updates `app/package.json`, `app/package-lock.json`, `app/src-tauri/tauri.conf.json`, `app/src-tauri/Cargo.toml`, Android `versionCode`).
2. Add **`CHANGELOG.md`** section `## [X.Y.Z] - YYYY-MM-DD` and footer link; user-facing highlights can go in **`app/src/lib/whatsNew.ts`** (in-app "What's new" once per device).
3. Commit and push to `main`.
4. On Novu's PC: **`make-release.bat`** (fuwa-dev) pulls, builds via `build-all.bat`, refuses test-key APKs, publishes GitHub release tag **`vX.Y.Z`** with APK, Windows installer, and changelog notes. Optional `TAURI_SIGNING_*` env vars produce signed `latest.json` for in-app updates (`RELEASING.md`).
5. Installer integrity: releases ship **`SHA256SUMS.txt`** verified via **`SHA256SUMS.txt.minisig`** (minisign); app logic delegates to `fuwa_core::release` / `app/src-tauri/src/release.rs`.

Never commit or log **Android keystores**, **keystore passwords**, **Tauri updater private keys** (`.gitignore` covers `signing/`, `*.key`). Never create a new release keystore in agent work.

## Conventions

**UI (Focus-specific):**

- New screens use theme tokens in `app/src/app.css`; each component gets its own class names (no cross-component reuse).
- No unstyled text; check layout at **412px** width.

**Code style:**

- Svelte 5 + TypeScript; Rust **2024** edition in `Cargo.toml`.
- Persisted state flows through `store.svelte.ts`; habit colour ids in `colors.ts` are stored on disk—**do not rename** them.
- `app.fuwafocus` identifier in `tauri.conf.json` and pairing deep links: `fuwa-focus://start?task=…` (task links); device pairing uses `fuwafocus://pair`—do not conflate schemes.
- Deep links and shared files are validated again in Rust / import code after the UI sees them.

**Commits and PRs:**

- Recent history mixes `fix(android): …`, `refactor(focus): …`, `release(focus): …`, and merged PR titles with issue refs. Prefer small, scoped PRs; imperative subjects; mention Android/Windows when platform-specific.

**Guards and gotchas:**

- **`stage-syncd.mjs`**: `tauri-build` fails if `binaries/fuwa-syncd-<host-triple>` is missing; Android and Windows builds both need the prepare → build → copy flow (`npm run build:syncd`).
- **Cargo `default-run = "fuwa-focus"`** — Tauri must bundle the app binary, not `fuwa-syncd` alone.
- **Release APK**: `make-release.bat` aborts if the APK was signed with the debug/test key (`apk/debug.keystore`).
- **Android release**: R8/ProGuard loads every `*.pro` under the Android app dir (`proguard-rules.pro`, generated `proguard-tauri.pro`—latter gitignored); JNI entry points used from Rust must stay reachable after shrink (see fuwa-core Android sources merged into the build).
- **fuwa-core path**: CI and local dev expect `../fuwa-core` beside this repo; wrong layout breaks `@fuwa/core` and the Rust path dep.
- **No second dev server** on 1420; verification harness uses a temp data dir, not the real app data folder.

When npm scripts, CI steps, sibling-repo layout, or release flow change, **update this file** in the same PR.

## Nix / Linux

Root **`flake.nix`** builds the Linux desktop app for NixOS (`x86_64-linux`, and `aarch64-linux` with the same attribute names on AArch64 hosts). It pins **`fuwa-core`** as a flake input (`github:Novuchuu/fuwa-core` — private; use `nix.settings.access-tokens = "github.com=<token>"` in a root-only config file, or `git+ssh://git@github.com/Novuchuu/fuwa-core`). The build lays out `${fuwa-core.lib.flakeSource}` as sibling **`../fuwa-core`**, stages **`fuwa-core.packages.<system>.fuwa-syncd`** for Tauri `externalBin`, and reuses **`fuwa-core.lib.tauriLinuxDeps`**. Nix builds pass **`--no-default-features`** (no Tauri self-updater). The wrapper sets **`WEBKIT_DISABLE_DMABUF_RENDERER=1`** (NVIDIA/Wayland blank-window fix; the Tauri hook also sets **`__NV_DISABLE_EXPLICIT_SYNC=1`**).

| Output | Attribute |
|--------|-----------|
| Package | `packages.<system>.fuwa-focus` (`default`) |
| App | `apps.<system>.default` |
| Dev shell | `devShells.<system>.default` |
| Overlay | `overlays.default` → `pkgs.fuwa-focus` |
| NixOS module | `nixosModules.default` → `programs.fuwa-focus.enable` (optional `openFirewall`, `autostart`) |
| Home Manager | `homeManagerModules.default` → `programs.fuwa-focus.enable` (optional `autostart`) |

```bash
nix flake check
nix build .#fuwa-focus
nix run .#                    # or: nix run github:Novuchuu/fuwa-focus
```

In a system flake: add the input, `nixpkgs.overlays = [ inputs.fuwa-focus.overlays.default ];`, and `modules = [ inputs.fuwa-focus.nixosModules.default { programs.fuwa-focus.enable = true; } ];`. More detail: **`NIXOS.md`**.

**Checks vs local dev:** `npm run verify` in `app/` still gates UI changes; `nix build` is the Linux desktop gate. Sibling **`../fuwa-core`** remains required for non-Nix `cargo` / `npm` workflows.