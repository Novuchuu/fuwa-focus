---
name: verify-fuwa-focus
description: "Drive Fuwa Focus in the browser at http://localhost:1420 on an isolated profile, and wrap the repo's own npm run verify plus sibling fuwa-core cargo test. Use when a Focus change needs a live check that a habit or session survives reload, or when those existing checks must be run without inventing another test runner."
---

# Verify Fuwa Focus

Fuwa Focus is a local focus timer and habit tracker (SvelteKit page, Tauri shell). Verification drives the dev page the way a person does. It does not open Fuwa Plan, and it does not add a test runner. Checks that already exist are wrapped. The feature map is `features/README.md`.

The dev page keeps its data in `localStorage` under the key `fuwa-focus-v1` (`app/src/lib/store.svelte.ts`). The installed app keeps the same data in a private data folder, one file `state.json`, plus `backups/` with one file a day and `mine/` for pictures and sounds. That folder is the daily data dir. A verification run never uses it.

- Linux: `$XDG_DATA_HOME/app.fuwafocus` or `~/.local/share/app.fuwafocus`
- macOS: `~/Library/Application Support/app.fuwafocus`
- Windows: `%APPDATA%\app.fuwafocus`

The identifier in `app/src-tauri/tauri.conf.json` is `app.fuwafocus`. Do not change it from this skill.

Two Focus windows cannot share port 1420 (`vite.config.js` sets `strictPort: true`). If something else is listening, launch fails and leaves that process alone. Do not start a second server on another port.

`fuwa-core` must be the sibling checkout the app aliases. From `app/`, `@fuwa/core` is `../../fuwa-core/src`, and the crate is `app/src-tauri` path `../../../fuwa-core/rust`. Clone `https://github.com/Novuchuu/fuwa-core` next to this repo when that directory is missing. Do not point the alias at another app's tree. `fuwa-core` needs `npm ci` or `svelte-check` fails when the page loads a shared Svelte file.

## Launch

From any working directory:

```
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs launch
```

The first time in a checkout, install the harness. Playwright drives the Chrome already on the machine. Session video also needs Playwright's ffmpeg, which is a small download, not a second browser:

```
npm install --prefix .cursor/skills/verify-fuwa-focus
npx --prefix .cursor/skills/verify-fuwa-focus playwright install ffmpeg
```

`app/` needs its own install (`npm ci` in `app/`) or the dev server cannot start.

Launch refuses when port 1420 is taken or when an engine from this skill is already running. It creates an empty directory at `$TMPDIR/fuwa-focus-verify/data` (never the daily data dir), starts `npm run dev` in `app/` with `TAURI_DEV_HOST` unset, and opens Chrome on `http://localhost:1420/`. The dev server listens on `127.0.0.1:1420`. Chrome is started with a host rule that maps `localhost` to that address, so an IPv6 localhost cannot miss the server. The address bar is still `http://localhost:1420/`.

Ready is not the port opening. Ready means the page title is `Fuwa Focus` and the first-run screen shows the button `Nice to meet you!`. An empty data dir has not finished onboarding, so it does not contain a habit yet. That empty onboarding screen is the seed. Do not inject `localStorage` to skip it.

Vite's own line `Local: http://127.0.0.1:1420/` is the server log. The launch command returns only after the page is usable. The engine log is `$TMPDIR/fuwa-focus-verify/engine.log`.

Launch prints JSON: `url`, `dataDir`, `dailyDataDir`, `version`, `revision`, `pid`, `ready`.

## Doctor

```
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs doctor
```

Read-only. Run it before driving, and again after anything surprising. It fails, and does not kill anyone, when:

- no run was launched, or the engine pid is not this skill's process
- port 1420 is free, or the listener is not a process this run started
- the isolated data dir is missing or overlaps the daily data dir
- the daily data dir's files changed since launch
- `app/package.json` version changed since launch
- the open page is not titled `Fuwa Focus`, is not `http://localhost:1420`, or says the app is already open in another window

There is no account. `auth` is `none`. Exit 0 means this instance is worth driving.

## Drive

The harness is one Chrome window left open by launch, on the isolated profile. Later commands talk to that window. They do not open a second profile and they do not call the network except the page load from this dev server.

```
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Nice to meet you!"
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Reading"
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Add Reading"
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser reload
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Habits"
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser wait --role button --name "Mark Reading done today"
```

`click`, `fill`, `wait --role`, and `name` require exactly one match. A substring is enough unless `--exact` is set. `wait --text` waits until that text is visible. `reload` waits until onboarding or the Habits tab button is back. Prefer these roles and names over coordinates.

Recipes for each feature are in `features/`. Drive one feature at a time on this single instance. A path that is not in the map is not verified by driving a different one.

## Evidence

Write proof under `.cursor/skills/verify-fuwa-focus/evidence/`. Paths passed to the harness are relative to the repo root and must stay inside that directory.

```
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser screenshot --path .cursor/skills/verify-fuwa-focus/evidence/first-habit/before-reload.png --role button --name "Look around first"
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser snapshot --aria --path .cursor/skills/verify-fuwa-focus/evidence/first-habit/before-reload.aria.txt
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser storage --key fuwa-focus-v1 --contains "Reading" --path .cursor/skills/verify-fuwa-focus/evidence/first-habit/storage-before.json
```

Proof standards:

- Use the page a person uses. Do not call store helpers and do not write `localStorage` from the harness.
- Capture the action and the state after it, then reload and capture the state again. The last screen alone is not the proof.
- The side effect is the `fuwa-focus-v1` value in the isolated profile. `storage` waits until that value contains `--contains` (the write is batched, 300ms). Reloading before that wait drops the habit.
- An aria snapshot starts with `document-title:` and `url:`. The home screen does not paint the words Fuwa Focus as a heading after onboarding. The document title is the app identity, and it must be `Fuwa Focus`.
- `doctor` must still report `dailyUntouched: true` after the drive. A run that changes the daily data dir is a failure even if the screenshot looks right.
- Cleanup saves `evidence/session.webm` for the session. Commands also append `evidence/commands.log`.

The dev page does not call `load_state` / `save_state`. Those commands run inside the Tauri shell and write `state.json` through `fuwa_core::state`. A browser proof does not by itself show that a copied `state.json` still loads. When that check is required, write the saved JSON into an empty directory as `state.json` and read it back with `fuwa_core::state::read` from the sibling crate. Do not point that read at the daily data dir.

## Cleanup

```
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs cleanup
```

Cleanup stops the engine and the `npm run dev` process group this run started, and deletes the isolated profile. It identifies those processes by the pid it recorded and by a command line that contains `control-focus` and `--engine`. It does not kill by process name, and it does not kill a port 1420 listener it does not own.

Cleanup leaves `.cursor/skills/verify-fuwa-focus/evidence/` in place, including screenshots, aria snapshots, storage JSON, `commands.log`, and `session.webm`. After cleanup, check that those files are still there. A cleanup that deletes them has failed.

Run cleanup after a failed launch too, so a broken attempt does not keep the port.

## Helpers

The only helper is the executable `bin/control-focus.mjs`. Invoke it as

```
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs <command>
```

`control-focus.mjs --help` lists every command. Output is JSON.

`verify` wraps the existing checks and prints wall-clock seconds. It is not a new runner.

```
.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs verify
```

That runs, in order:

1. `npm run verify` in `app/` (`svelte-check`, `vitest run`, `vite build`)
2. `cargo +stable test` in the sibling `fuwa-core/rust`

Edition 2024 needs rustc 1.85 or newer (`rustup toolchain install stable`). If stable is older or missing, `verify` stops. It does not substitute another harness. Run `verify` with the dev server stopped so the production build is not racing the dev server. `baselines.md` records measured runs of these commands.

The dev server does not sync. In a browser, sync has no paired device, so a verification run does not open a socket to another device. Do not add telemetry or point the page at a network service. There is no phone on this machine. Pairing with a real phone is a gap this skill cannot close.

## When the app changes

Run `/maintain-verification-skill` so the map stays honest. That pass edits this skill, not product code.
