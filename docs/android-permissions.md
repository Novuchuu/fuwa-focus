# Fuwa Android — permissions reference (sideload / PC install)

Fuwa Focus, Plan, Note, and Card ship as **signed APKs** from GitHub releases and installs from your own PC. There is **no Google Play distribution** for these apps.

This document lists permissions in each app’s committed manifest (`app/src-tauri/gen/android/app/src/main/AndroidManifest.xml`), plus behavior from shared `fuwa-core` Android code. Merged release manifests from a full Gradle build were not regenerated here; dependency AARs may add minor entries.

**Sync and encryption:** Optional sync is device-to-device on your LAN (or an encrypted folder you choose). Payloads use Noise handshakes and ChaCha20-Poly1305 (`fuwa-core` `p2p.rs`); nothing goes to Novuchuu or third-party servers.

---

## Fuwa Focus (`app.fuwafocus`)

| Permission | Why |
|------------|-----|
| `RECORD_AUDIO` | Optional ambient sounds in the WebView when you enable sound |
| `MODIFY_AUDIO_SETTINGS` | Audio routing for those sounds |
| `INTERNET` | Paired-device sync only; not used for telemetry |
| `RECEIVE_BOOT_COMPLETED` | Reschedule home-screen widget midnight refresh after reboot |
| `CHANGE_WIFI_MULTICAST_STATE` | Find other paired Fuwa devices on Wi‑Fi while the app is open |
| `USE_EXACT_ALARM` | API 33+: on-time session-end and daily reminders (timer app; auto-granted) |
| `SCHEDULE_EXACT_ALARM` (`maxSdkVersion="32"`) | API 31–32: same reminders; user can revoke in settings — app falls back to inexact delivery |
| `POST_NOTIFICATIONS` | Lock-screen timer, session-end alert, daily reminder — requested when you turn those on |
| `POST_PROMOTED_NOTIFICATIONS` | Android 16+ optional status-bar timer chip (`LiveTimer.kt`) |
| `REQUEST_INSTALL_PACKAGES` | Install an update APK from a paired PC when you choose |
| `PACKAGE_USAGE_STATS` | Optional “which app is in front” during focus — only after you enable it and grant usage access |

The running timer uses an **ongoing notification**, not a foreground service. Optional **notification listener** (`MediaListen`) is enabled only from Settings for the music strip.

---

## Fuwa Plan (`com.novuchuu.fuwaplan`)

| Permission | Why |
|------------|-----|
| `INTERNET` | Paired-device sync |
| `RECEIVE_BOOT_COMPLETED` | Widget day rollover after reboot |
| `CHANGE_WIFI_MULTICAST_STATE` | Multicast discovery while the app is open |
| `ACCESS_NETWORK_STATE` | Background sync runs only when Wi‑Fi is up |
| `USE_EXACT_ALARM` | API 33+: on-time event reminders |
| `SCHEDULE_EXACT_ALARM` (`maxSdkVersion="32"`) | API 31–32: reminders with inexact fallback if revoked |
| `POST_NOTIFICATIONS` | Event reminders when enabled in Settings |
| `REQUEST_INSTALL_PACKAGES` | Install an update from a paired PC |

`<queries>` lists other Fuwa apps and `fuwa-focus://` links — not broad package visibility.

---

## Fuwa Note (`app.fuwanote`)

| Permission | Why |
|------------|-----|
| `INTERNET` | Paired-device sync |
| `CHANGE_WIFI_MULTICAST_STATE` | Multicast while the app is open |
| `ACCESS_NETWORK_STATE` | Background sync Wi‑Fi check |
| `REQUEST_INSTALL_PACKAGES` | PC-delivered update install |

No exact-alarm or notification permissions in the manifest; the UI does not schedule Android notifications on phone.

---

## Fuwa Card

| Permission | Why |
|------------|-----|
| `INTERNET` | Paired-device sync |
| `CHANGE_WIFI_MULTICAST_STATE` | Multicast while the app is open |
| `ACCESS_NETWORK_STATE` | Background sync Wi‑Fi check |

No install-package, exact-alarm, or notification permissions in the manifest.

---

## Shared notes

- **Background sync** (`app.fuwa.core.BackgroundSync`): inexact alarms only; no extra alarm permissions.
- **Not used** across these manifests: storage, camera, location, `QUERY_ALL_PACKAGES`, foreground-service types.
- **Hints in Focus / Plan:** “Allow exact alarms” in Settings appears only on **Android 12L–12** (API 31–32) when exact alarms were revoked. On API 33+ with `USE_EXACT_ALARM`, there is no settings step and the hint is hidden.