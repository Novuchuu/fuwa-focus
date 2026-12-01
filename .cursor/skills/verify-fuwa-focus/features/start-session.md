# Start a session

The Timer screen starts a focus session. Starting it changes the button to Pause and writes the running clock into the saved data. After a reload, the clock is still running.

## Sub-features

- `session-start` starts the default timer.
- `session-persist` still shows Pause after a reload.
- `session-stored` keeps `run.running` true in the saved data.

## How to get to it (user POV)

- Finish first-run with `Look around first`, so the Timer screen is showing and no session has started.
- Choose `Start 30 min`.

## Driving it with control-focus

Preconditions:

- `control-focus.mjs doctor` is ok and the page is `http://localhost:1420/`.
- First-run used `Look around first`, so the timer has not started. The button `Start 30 min` is visible.
- The isolated data dir is the one doctor printed.

- **Start.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Start 30 min" --exact`. The button `Pause` appears.
- **See it running.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser wait --role button --name "Pause" --exact`.
- **Read the saved clock.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser storage --key fuwa-focus-v1 --contains "\"running\":true" --path .cursor/skills/verify-fuwa-focus/evidence/start-session/storage-before.json`. Do not reload before this succeeds.
- **Reload.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser reload`.
- **Still running.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser wait --role button --name "Pause" --exact`.
- **Still stored.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser storage --key fuwa-focus-v1 --contains "\"running\":true" --path .cursor/skills/verify-fuwa-focus/evidence/start-session/storage-after.json`.
- **Proof.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser screenshot --path .cursor/skills/verify-fuwa-focus/evidence/start-session/after-reload.png --role button --name "Pause"` and `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser snapshot --aria --path .cursor/skills/verify-fuwa-focus/evidence/start-session/after-reload.aria.txt`.

## Gotchas

- `Start 30 min` is the label when the timer style is Timer and the length is still 30. First-run does not change that length. A different length makes a different button name. Do not click a shorter match such as `Start`.
- A finished session is a row in `sessions`. Starting only sets `run.running`. This journey does not wait out the 30 minutes, and it does not use the dev-only fast clock.
- The dev page saves to `localStorage`. It does not write `state.json`. A copied data-file check is a separate read of `fuwa_core::state`, not this screen.
- Reload before `storage` succeeds can drop the running flag.
