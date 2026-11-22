//! The PC staying ready for a paired phone (Windows): it can start with Windows, quietly, in the tray, and
//! closing the window can keep it running there. The tray icon's menu opens the app, shows when the phone last
//! synced, and quits. On other computers these do nothing and the page doesn't offer them.

use std::sync::atomic::{AtomicBool, Ordering};

/// Passed by the "start with Windows" entry, so the app opens in the tray instead of in front of everything.
#[cfg_attr(not(windows), allow(dead_code))]
pub const HIDDEN_ARG: &str = "--hidden";

static TO_TRAY: AtomicBool = AtomicBool::new(false);

/// Whether closing the window keeps the app running in the tray (the page's setting).
pub fn to_tray() -> bool {
    TO_TRAY.load(Ordering::Relaxed)
}

/// The page tells the app its "Closing keeps it in the tray" setting at start-up and when it changes.
#[tauri::command]
pub fn pc_close_to_tray(on: bool) {
    TO_TRAY.store(on && cfg!(windows), Ordering::Relaxed);
}

/// Whether the app starts with Windows.
#[tauri::command(async)]
pub fn pc_autostart() -> bool {
    imp::autostart_get()
}

/// Turn starting with Windows on or off. Returns whether it is now on.
#[tauri::command(async)]
pub fn pc_set_autostart(on: bool) -> bool {
    imp::autostart_set(on);
    imp::autostart_get()
}

/// The tray menu's line about syncing ("Pixel 8 synced at 5:08 PM"). Plain text, kept short.
#[tauri::command]
pub fn pc_tray_status(app: tauri::AppHandle, text: String) {
    let text: String = text.chars().filter(|c| !c.is_control()).take(60).collect();
    imp::tray_status(&app, &text);
}

#[cfg(windows)]
mod imp {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    use tauri::{AppHandle, Manager, Wry};

    const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
    const NAME: &str = "Fuwa Focus";
    /// No console window flashes up for reg.exe.
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    fn reg(args: &[&str]) -> Option<std::process::Output> {
        Command::new("reg.exe").args(args).creation_flags(CREATE_NO_WINDOW).output().ok()
    }

    pub fn autostart_get() -> bool {
        let Ok(exe) = std::env::current_exe() else { return false };
        reg(&["query", RUN_KEY, "/v", NAME])
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).to_lowercase().contains(&exe.to_string_lossy().to_lowercase()))
            .unwrap_or(false)
    }

    pub fn autostart_set(on: bool) {
        if on {
            let Ok(exe) = std::env::current_exe() else { return };
            let value = format!("\"{}\" {}", exe.display(), super::HIDDEN_ARG);
            let _ = reg(&["add", RUN_KEY, "/v", NAME, "/t", "REG_SZ", "/d", &value, "/f"]);
        } else {
            let _ = reg(&["delete", RUN_KEY, "/v", NAME, "/f"]);
        }
    }

    struct Status(MenuItem<Wry>);

    fn show(app: &AppHandle) {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
    }

    pub fn tray(app: &tauri::App) -> tauri::Result<()> {
        let open = MenuItem::with_id(app, "open", "Open", true, None::<&str>)?;
        let status = MenuItem::with_id(app, "status", "", false, None::<&str>)?;
        let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
        let menu = Menu::with_items(app, &[&open, &status, &quit])?;
        let _ = status.set_text("Not synced yet");
        app.manage(Status(status));
        let mut b = TrayIconBuilder::with_id("main")
            .tooltip("Fuwa Focus")
            .menu(&menu)
            .show_menu_on_left_click(false)
            .on_menu_event(|app, e| match e.id.as_ref() {
                "open" => show(app),
                "quit" => app.exit(0),
                _ => {}
            })
            .on_tray_icon_event(|t, e| {
                if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                    show(t.app_handle());
                }
            });
        if let Some(icon) = app.default_window_icon() {
            b = b.icon(icon.clone());
        }
        b.build(app)?;
        Ok(())
    }

    pub fn tray_status(app: &AppHandle, text: &str) {
        if let Some(s) = app.try_state::<Status>() {
            let _ = s.0.set_text(if text.is_empty() { "Not synced yet" } else { text });
        }
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn autostart_get() -> bool {
        false
    }
    pub fn autostart_set(_on: bool) {}
    pub fn tray_status(_app: &tauri::AppHandle, _text: &str) {}
}

#[cfg(windows)]
pub use imp::tray;
