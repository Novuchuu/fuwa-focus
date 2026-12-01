# Add a habit

Habits, Edit has a form for another habit. Submitting it saves the name. After a reload, the habit is still in the list.

## Sub-features

- `add-open` opens the Edit list.
- `add-save` stores a habit named from the form.
- `add-persist` shows that habit again after a reload.

## How to get to it (user POV)

- Finish first-run, or open an app that already has.
- Choose `Habits` in the top bar, then `Edit`.
- Type a name and choose `Add habit`.

## Driving it with control-focus

Preconditions:

- `control-focus.mjs doctor` is ok and the page is `http://localhost:1420/`.
- First-run is finished, so the `Habits` button is visible. The [first habit](./first-habit.md) journey leaves the page there.
- No habit is named `Verify pages`.

- **Open Habits.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Habits" --exact`.
- **Open Edit.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Edit" --exact`. The textbox `Habit name` is visible. There may be more than one control with that name once a habit card is expanded, so use the empty form before expanding a card.
- **Name it.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser fill --role textbox --name "Habit name" --value "Verify pages"`. If that matches more than one textbox, the card editor is open. Close it and fill the form at the bottom.
- **Add.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Add habit" --exact`.
- **See it.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser wait --role button --name "Mark Verify pages done today"`.
- **Stored and reloaded.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser storage --key fuwa-focus-v1 --contains "Verify pages" --path .cursor/skills/verify-fuwa-focus/evidence/add-habit/storage-before.json`, then `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser reload`, then `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Habits" --exact`, then `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Edit" --exact`, then `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser wait --role button --name "Mark Verify pages done today"`.

## Gotchas

- An empty name does not add a habit. The button stays, and storage does not gain a blank name.
- The form's default goal is 3 days and no minutes until the minute field is changed. Assert the stored name. Do not assume 25 minutes. That default belongs to first-run, not this form.
- `Habit name` is also the label inside an expanded card. `--exact` still matches every textbox with that name. Fill only when one is on screen.
- The save is batched. Wait for storage before reload.
