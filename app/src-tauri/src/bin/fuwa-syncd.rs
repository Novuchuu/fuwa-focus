//! Quiet background sync. No window. Exits when the pass finishes.
//! Keep this in step with `APP_INFO` and `SYNC_LISTS` in `lib.rs`.
#![cfg_attr(windows, windows_subsystem = "windows")]

const INFO: fuwa_core::AppInfo = fuwa_core::AppInfo {
    scheme: "fuwafocus",
    slug: "fuwa-focus",
    version: env!("CARGO_PKG_VERSION"),
    format: 5, // SYNC_FORMAT in lib.rs
    tcp_port: 47321,
    discovery_port: 47322,
};

/// The page's list keys (`src/lib/sync.ts`).
const LISTS: &[&str] = &["habits", "sessions", "notes", "tasks", "timers", "trash"];

fn data_dir() -> Option<std::path::PathBuf> {
    fuwa_core::syncd::app_data_dir("app.fuwafocus")
}

fn main() {
    fuwa_core::configure(INFO);
    std::process::exit(fuwa_core::syncd::run(fuwa_core::syncd::SyncdConfig {
        app_id: INFO.slug,
        data_dir_resolver: data_dir,
        lists: LISTS,
    }));
}
