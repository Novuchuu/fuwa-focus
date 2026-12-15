# Google Play listing checklist (Fuwa Focus)

Build-side pieces for a Play Store upload are in the repo. **Account, store art, and Console forms still need Novu** — track the umbrella issue [#21](https://github.com/Novuchuu/fuwa-focus/issues/21).

## Build an App Bundle (.aab)

Play requires an **Android App Bundle**, signed with your **existing upload key** (the same `signing/fuwa-focus-release.keystore` / CI secrets used for APKs). Play App Signing keeps the app-signing key on Google’s side.

### On Novu’s PC (fuwa-dev)

After a normal release build environment is set up (`build-apk.bat` works):

```bat
cd app
npm run tauri android build -- --aab --target aarch64
```

Sign the unsigned bundle the same way you sign APKs (release keystore, alias `fuwa`). The GitHub **Release** workflow also produces a signed `.aab` artifact when Android release secrets are present (alongside the APK).

APKs remain the GitHub-release format for direct install; AAB is for Play upload only.

### Exact alarms (Play policy)

Fuwa Focus is a **focus timer**. The manifest uses **`SCHEDULE_EXACT_ALARM`** (not `USE_EXACT_ALARM`). People can allow or deny exact timing in system settings; `ExactAlarm.kt` + `native.ts` check `AlarmManager.canScheduleExactAlarms()` and schedule with **inexact** delivery when exact alarms are unavailable, so the timer still works.

**`POST_NOTIFICATIONS`** is declared for the lock-screen timer, session-end alerts, and daily reminders — requested when those features are turned on, not at first launch.

In Play Console → App content, declare exact alarm use if prompted: **timer / alarm** functionality for session-end and daily reminder notifications.

## Privacy policy URL

Host or link **`PRIVACY.md`** at a stable HTTPS URL for the store listing (for example a `raw.githubusercontent.com` link on `main`, or a project site). The same text is in the repo root.

## Store listing art (`app/art-source/store/`)

Prepare exports at these **exact** sizes:

| Asset | Size | Notes |
| --- | --- | --- |
| App icon | **512×512** px | PNG, 32-bit, no transparency tricks; source from launcher artwork |
| Feature graphic | **1024×500** px | JPG or 24-bit PNG; `feature-graphic-1024x500.png` is a starting layout |
| Phone screenshots | **2–8** images | Minimum **320 px** short side; **16:9 or 9:16**; show timer, habits, and settings |

Tablet/TV assets are optional for the first listing.

## Data safety form (prefill from real behavior)

Answer Play’s questionnaire to match the app:

| Question area | Answer |
| --- | --- |
| Data collected | **No** data collected or shared for analytics, ads, or account management |
| Data shared with third parties | **No** |
| Data encrypted in transit | **N/A** for app data (no cloud backend). Sync is device-to-device on your LAN or your own encrypted folder |
| Data deletion | User deletes app data by clearing app storage or uninstalling; backups are files the user controls |
| Account required | **No** |
| Personal info / financial / health / etc. | **None** collected |
| App activity / diagnostics | **None** |
| Device or other IDs | **None** |

Permissions that touch sensitive APIs (usage stats, notification listener) are **optional** and off until the user enables them in Settings.

## Still on Novu before publish

1. Google Play developer account (one-time fee)
2. Upload signed `.aab`, complete store listing text and graphics above
3. Content rating questionnaire (no mature content; no online interaction between users)
4. Privacy policy URL pointing at `PRIVACY.md`
5. Exact-alarm declaration aligned with timer use
6. Internal testing track → production when ready

Do **not** create a new keystore; use the existing upload key so updates match GitHub APK releases.