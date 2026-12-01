# First habit

First-run asks for a name, a companion, and one habit. Choosing Reading and then Look around first saves that habit on this device. After a reload, Reading is still on the Habits screen.

## Sub-features

- `first-open` shows the first-run screen on an empty profile.
- `first-save` keeps Reading as a habit.
- `first-persist` shows Reading again after a reload.
- `first-stored` keeps Reading in the isolated profile's saved data.

## How to get to it (user POV)

- Open Fuwa Focus with no saved data. The first screen is Hana's hello.
- Choose `Nice to meet you!`, then continue without a name, keep Hana, pick Reading, and choose `Look around first`.

## Driving it with control-focus

Preconditions:

- `control-focus.mjs doctor` is ok and the page is `http://localhost:1420/`.
- The isolated data dir is the one doctor printed, not the daily data dir.
- The button `Nice to meet you!` is visible. No habit is named `Reading`.

- **Hello.** Choose `Nice to meet you!`. Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Nice to meet you!" --exact`. A textbox for the name appears.
- **Skip the name.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Next without a name" --exact`. The companion choices appear.
- **Keep Hana.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Hana it is!" --exact`. The habit ideas appear.
- **Pick Reading.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Reading"`. The button `Add Reading` enables.
- **Add it.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Add Reading" --exact`. The next step says how a session works.
- **Continue.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Got it" --exact`. The last step offers to start a session.
- **Save without starting.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Look around first" --exact`. The Timer screen appears.
- **Read the saved data.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser storage --key fuwa-focus-v1 --contains "Reading" --path .cursor/skills/verify-fuwa-focus/evidence/first-habit/storage-before.json`. The JSON has one habit named `Reading`, `onboarded` true, and `goal` 3. Do not reload before this succeeds.
- **Capture the save.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser screenshot --path .cursor/skills/verify-fuwa-focus/evidence/first-habit/before-reload.png` and `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser snapshot --aria --path .cursor/skills/verify-fuwa-focus/evidence/first-habit/before-reload.aria.txt`.
- **Reload.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser reload`.
- **Open Habits, Edit.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Habits" --exact` and `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser click --role button --name "Edit" --exact`.
- **See Reading.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser wait --role button --name "Mark Reading done today"`.
- **Still stored.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser storage --key fuwa-focus-v1 --contains "Reading" --path .cursor/skills/verify-fuwa-focus/evidence/first-habit/storage-after.json`. The habit name, goal, and minutes match the file from before the reload.
- **Proof.** Run `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser screenshot --path .cursor/skills/verify-fuwa-focus/evidence/first-habit/after-reload.png --role button --name "Mark Reading done today"` and `.cursor/skills/verify-fuwa-focus/bin/control-focus.mjs browser snapshot --aria --path .cursor/skills/verify-fuwa-focus/evidence/first-habit/after-reload.aria.txt`. Both name the document `Fuwa Focus` and the button `Mark Reading done today`. `control-focus.mjs doctor` still reports `dailyUntouched: true`.

## Gotchas

- The first screen can also say the app is already open in another window. That profile is not empty. Clean up and launch again. Do not choose `Check again` as a substitute.
- The save is batched, about 300ms. `storage` waits for the name. A reload issued before that wait loses the habit.
- `Look around first` saves the habit and does not start a session. `Start Reading` starts the clock. This journey uses `Look around first`.
- The stored name is trimmed, and the length is at most 40 characters.
- On a wide window the Habits panel is already on screen beside the timer. The `Habits` button is still the entry this recipe uses.
- Default days per week on this screen is 3, and the default length is 25 minutes. Assert `goal` 3 and `mins` 25, not only the name.
