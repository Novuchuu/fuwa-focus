# Fuwa Focus verification map

This directory is the maintained source for verifying what a person can do in Fuwa Focus. Read the index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch Focus with `control-focus.mjs launch` so the page is `http://localhost:1420/` and the profile is a new directory under `$TMPDIR/fuwa-focus-verify/data`.
- The daily data dir (`app.fuwafocus`, including `backups/` and `state.json`) must be unchanged. `control-focus.mjs doctor` reports `dailyUntouched: true`.
- A fresh profile is on the first-run screen. The button `Nice to meet you!` is visible. No habit is stored yet.
- Never drive an instance that was not started by this verification run. Port 1420 is exclusive.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions say otherwise.
- Prefer ARIA roles and accessible names. The commands are `control-focus.mjs browser …` as written in each feature.
- Treat every command as literal. Keep quoted names and flags unchanged.
- Paths are relative to the fuwa-focus repo root.
- The helper is `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs`.
- Do not remove proof artifacts during cleanup.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- UI proof includes an aria snapshot (with `document-title: Fuwa Focus`) and a screenshot.
- A saved habit is also proved by the `fuwa-focus-v1` storage JSON in the isolated profile, read again after reload.
- Record the feature id with the artifacts.
- Report an unreachable path with the command that failed and the unmet precondition.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 and one paragraph. It then uses exactly four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with control-focus`, `Gotchas`.

## Features

- [First habit](./first-habit.md) saves a habit during first-run and shows it again after reload.
- [Add a habit](./add-habit.md) saves another habit from Habits, Edit.
- [Start a session](./start-session.md) starts the timer and keeps that running clock after reload.

Settings, the notebook, and Wi-Fi sync are real screens and are not in this map yet. Sync stays between the owner's own paired devices. A verification run does not exercise it. No phone is attached on this machine.
