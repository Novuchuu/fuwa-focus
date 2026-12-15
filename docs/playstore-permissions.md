# Fuwa Android apps — Play Store permission readiness

Audit date: 2025-12-15. Manifests read from each repo’s committed `app/src-tauri/gen/android/app/src/main/AndroidManifest.xml`, plus Kotlin/Rust/TypeScript call sites. **Merged release manifests were not generated on this VM** (no Android SDK / `processReleaseManifest`); Tauri 2 plugin AAR manifests were not inspected. Permissions below are the committed app manifest plus documented behavior from `fuwa-core` Android helpers merged in Gradle.

## Summary of code changes (this PR series)

| Repo | Change |
|------|--------|
| **fuwa-focus** | `USE_EXACT_ALARM` → `SCHEDULE_EXACT_ALARM`; add `POST_NOTIFICATIONS`; exact-alarm settings UI |
| **fuwa-plan** | Same alarm + notification manifest; `ExactAlarm.kt` bridge; settings hint; needs **fuwa-core** `scheduleNotification` fix |
| **fuwa-note** | Add `ACCESS_NETWORK_STATE` for background sync Wi‑Fi check |
| **Fuwa-card** | Add `ACCESS_NETWORK_STATE` for background sync Wi‑Fi check |
| **fuwa-core** | `scheduleNotification` honors `canScheduleExactAlarms()` via `FuwaExactAlarm` JS bridge |

---

## Fuwa Focus (`app.fuwafocus`)

### Final permission list (committed manifest)

| Permission | Reason |
|------------|--------|
| `RECORD_AUDIO` | WebView audio for optional ambient/chime sounds when you enable sound |
| `MODIFY_AUDIO_SETTINGS` | Companion to playback routing for those sounds |
| `INTERNET` | Device-to-device sync (paired LAN / local sockets only; no cloud backend) |
| `RECEIVE_BOOT_COMPLETED` | Reschedule widget midnight refresh after reboot (`DayChange` receiver) |
| `CHANGE_WIFI_MULTICAST_STATE` | Discover other paired Fuwa devices on Wi‑Fi while app is open (multicast lock in `MainActivity`) |
| `SCHEDULE_EXACT_ALARM` | On-time session-end and daily reminder notifications when allowed; inexact fallback otherwise |
| `POST_NOTIFICATIONS` | Lock-screen timer, session-end notification, daily reminder (requested when those features are enabled) |
| `POST_PROMOTED_NOTIFICATIONS` | Android 16+ status-bar “Live Update” timer chip (`LiveTimer.kt`; not a runtime prompt) |
| `REQUEST_INSTALL_PACKAGES` | “Update from PC” hands APK to system installer (`UpdateInstaller.kt`) |
| `PACKAGE_USAGE_STATS` | Optional app-usage tracking during focus; special settings grant, not install-time |

**Not used (no FGS):** Timer uses a high-priority **ongoing notification** (`LiveTimer.kt`), not `startForegroundService`. No `FOREGROUND_SERVICE*` permissions required.

**Services / special APIs**

- `MediaListen` — notification listener for **optional** now-playing metadata; requires user enabling notification access in system settings (not a manifest permission).
- Widgets, `BackgroundSync` — inexact alarms only; no exact-alarm permission required for sync ticks.

### Removed / avoided

| Item | Why |
|------|-----|
| `USE_EXACT_ALARM` | Replaced by `SCHEDULE_EXACT_ALARM` per current Play guidance for non-clock-store timer apps; user can grant exact timing in settings |
| `SCHEDULE_EXACT_ALARM` `maxSdkVersion="32"` | Removed so API 33+ uses the same permission and runtime check |

No `READ/WRITE_EXTERNAL_STORAGE`, `MANAGE_EXTERNAL_STORAGE`, `CAMERA`, location, `QUERY_ALL_PACKAGES`, or `READ_MEDIA_*` in the app manifest. Anki visibility uses `<queries>` for `com.ichi2.anki` only.

### Play Console — Fuwa Focus

**Permission declarations**

- **Exact alarms:** Declare use for **timer / scheduled notifications** (session end + daily habit reminder). Justification: *“Focus timer: notify when a session ends and optional daily focus reminder; falls back to inexact delivery if exact alarms are denied.”*
- **Foreground service:** None (no FGS).
- **Usage access / Notification listener:** Document as **optional** features enabled only from Settings.

**Data safety (from code)**

| Question | Suggested answer |
|----------|------------------|
| Data collected / shared for analytics or ads | **No** |
| Data shared with third parties | **No** |
| Personal / financial / health data | **None collected** |
| Account required | **No** |
| Data encrypted in transit | **Yes** for device sync: Noise XX / ChaCha20-Poly1305 (`fuwa-core` `p2p.rs`); no app servers |
| Data deletion | User uninstalls or clears app storage; backups are local files the user controls |

**Content rating / audience**

- Productivity / timer / habits; no user-generated public content, no online interaction between users. Typical: **Everyone** / low maturity.

### Unverified

- Permissions merged from Tauri/WebKit/dependency AARs (if any beyond committed manifest).
- Whether `RECORD_AUDIO` triggers a runtime prompt on all API levels for WebView-only playback (manifest retained because ambient audio is a real feature).

---

## Fuwa Plan (`com.novuchuu.fuwaplan`)

### Final permission list

| Permission | Reason |
|------------|--------|
| `INTERNET` | Paired device sync only |
| `RECEIVE_BOOT_COMPLETED` | Widget day rollover after reboot (`DayChange`) |
| `CHANGE_WIFI_MULTICAST_STATE` | Multicast discovery while app is open |
| `ACCESS_NETWORK_STATE` | `BackgroundSync` checks Wi‑Fi before syncing |
| `SCHEDULE_EXACT_ALARM` | Calendar/task reminder notifications when allowed |
| `POST_NOTIFICATIONS` | Event reminders when enabled in Settings |
| `REQUEST_INSTALL_PACKAGES` | PC-sideloaded update install flow |

No foreground services. Reminders use Tauri notification scheduling + `ExactAlarm` bridge.

### Removed

- `USE_EXACT_ALARM` and API-32-capped `SCHEDULE_EXACT_ALARM` (same as Focus).

### Play Console — Fuwa Plan

- **Exact alarms:** Calendar/reminder app — *“Notify at scheduled times for planner items; inexact fallback if denied.”*
- **Data safety:** Same local-first / encrypted P2P sync as Focus; no analytics.
- **Queries:** Explicit `<queries>` for other Fuwa apps and `fuwa-focus://` — not `QUERY_ALL_PACKAGES`.

### Unverified

- Merged dependency manifests.

---

## Fuwa Note (`app.fuwanote`)

### Final permission list

| Permission | Reason |
|------------|--------|
| `INTERNET` | Paired device sync |
| `CHANGE_WIFI_MULTICAST_STATE` | Multicast while app is open |
| `ACCESS_NETWORK_STATE` | `BackgroundSync` Wi‑Fi check |
| `REQUEST_INSTALL_PACKAGES` | PC update install |

**No** `POST_NOTIFICATIONS` in manifest: UI does not schedule or show notifications on Android (notification plugin is initialized but unused on phone). Haptics only.

No exact alarms, no FGS, no `RECEIVE_BOOT_COMPLETED` (widgets do not reschedule on boot in this manifest).

### Play Console — Fuwa Note

- **Exact alarms / FGS / notifications:** None required for current features.
- **Data safety:** Notes and media stay on device; sync encrypted P2P as above; optional encrypted “away” folder (`fuwa-core` `away.rs`).

### Unverified

- Whether Tauri notification plugin merges `POST_NOTIFICATIONS` at build time despite no UI use (if merged, declare “not used” or remove plugin from Android build in a follow-up).

---

## Fuwa Card (`app.fuwacards` — package from `build.gradle.kts`)

### Final permission list

| Permission | Reason |
|------------|--------|
| `INTERNET` | Paired device sync |
| `CHANGE_WIFI_MULTICAST_STATE` | Multicast while app is open |
| `ACCESS_NETWORK_STATE` | `BackgroundSync` Wi‑Fi check |

No notifications, exact alarms, install packages, or boot receivers in manifest.

### Play Console — Fuwa Card

- **Permissions:** Network for owner device sync only.
- **Data safety:** Flashcard data local; encrypted sync as above.

### Unverified

- Same notification-plugin merge question as Note if Play lists extra permissions in a built AAB.

---

## Shared sync networking (all apps)

| Permission | When needed |
|------------|-------------|
| `INTERNET` | TCP/UDP between paired devices on LAN; no third-party servers |
| `CHANGE_WIFI_MULTICAST_STATE` | Broadcast discovery while the app is in the foreground |
| `ACCESS_NETWORK_STATE` | Optional background sync runs only on Wi‑Fi |

**Not declared:** `ACCESS_WIFI_STATE`, `NEARBY_WIFI_DEVICES` — current code uses `ConnectivityManager` + multicast lock without those permissions.

---

## fuwa-core (sibling library)

No Android manifest permissions. Android Java: `BackgroundSync` uses **inexact** `AlarmManager.set` only. This audit changed TypeScript `scheduleNotification` to respect `FuwaExactAlarm` on Plan (and any app that registers the bridge).