# Fuwa Focus privacy policy

Fuwa Focus is local-first. Novuchuu built it for people who want a focus timer and habit tracker without accounts, ads, analytics, or cloud backends.

## What we do not do

- No user accounts or sign-in
- No analytics, telemetry, crash reporters, or advertising SDKs
- No selling or sharing of personal data
- No server that stores your focus sessions, notes, or habits

## Where your data lives

Everything you create stays on your device: sessions, habits, notebooks, settings, and backups you choose to save. Backups are ordinary files you control.

The only network use is **optional sync between your own paired devices on your Wi‑Fi**, or an encrypted folder you set up yourself. Sync does not send data to Novuchuu or to any other company.

## Permissions (Android)

| Permission | Why |
| --- | --- |
| **Notifications** | End-of-session alert and optional daily reminder at a time you pick |
| **USE_EXACT_ALARM** (API 33+) | Lets session-end and reminder notifications fire on time for a timer app |
| **SCHEDULE_EXACT_ALARM** (API 31–32) | Same on older Android where exact alarms can be revoked; inexact fallback if needed |
| **POST_NOTIFICATIONS** (Android 13+) | Lock-screen timer, session-end chime, and daily reminder notifications — only after you turn those features on |
| **RECORD_AUDIO / MODIFY_AUDIO_SETTINGS** | Optional ambient sounds during focus (only when you turn sound on) |
| **INTERNET** | Loading app assets and opening links you tap in notes; not used for telemetry |
| **CHANGE_WIFI_MULTICAST_STATE** | Finding your other paired Fuwa devices on the local network while the app is open |
| **RECEIVE_BOOT_COMPLETED** | Redraw home-screen widgets after a reboot |
| **REQUEST_INSTALL_PACKAGES** | “Update from the PC” when you explicitly install an update file from a device you paired |
| **PACKAGE_USAGE_STATS** | Optional “what app is in front” during focus; only if you enable it in Settings and grant usage access in Android |
| **POST_PROMOTED_NOTIFICATIONS** | Optional lock-screen timer chip on Android 16; silent ongoing notification only |
| **BIND_NOTIFICATION_LISTENER_SERVICE** | Optional music title strip; only after you enable notification access for Fuwa Focus |

You can use the timer without granting optional permissions; features that need them explain why before opening system settings.

## Contact

Fuwa Focus is an open-source project by Novuchuu: [github.com/Novuchuu/fuwa-focus](https://github.com/Novuchuu/fuwa-focus).

_Last updated: December 2026._