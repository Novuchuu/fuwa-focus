// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Before any window, so a startup entry that falls back to this exe still syncs once and exits.
    if std::env::args().any(|arg| arg == "--fuwa-background") {
        std::process::exit(fuwa_focus_lib::background_sync());
    }
    fuwa_focus_lib::run()
}
