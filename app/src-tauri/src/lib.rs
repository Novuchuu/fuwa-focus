use tauri::{Emitter, Manager};

mod download;
mod files;
mod front;
mod pc;
mod release;
mod sync;

/// The shape of the synced data (src/lib/sync.ts). Bump it whenever that changes: devices only sync with the
/// same format, because an older app would drop what it doesn't know about and the result is saved on both.
/// Devices from before this existed send none, which means 1.
/// 1: 0.1.0. 2: 0.2.0 (habits can hide their notebook: `hide`). 3: 0.3.0 (merging habits: `moved`, `apart`).
/// 4: 0.6.0 (tasks: `tasks`, and a session's task `t`).
/// 5: 0.10.0 (version stamps `_fuwa` on fields that are not counts). A device still on format 4
/// does not send `compat`, so sync waits until that device updates. Counts stay additive.
pub const SYNC_FORMAT: u64 = 5;

/// Identifier `app.fuwafocus`, sync TCP 47321, discovery 47322. The helper bin copies these.
const APP_INFO: fuwa_core::AppInfo = fuwa_core::AppInfo {
    scheme: "fuwafocus",
    slug: "fuwa-focus",
    version: env!("CARGO_PKG_VERSION"),
    format: SYNC_FORMAT,
    tcp_port: 47321,
    discovery_port: 47322,
};

/// The page's list keys (`src/lib/sync.ts`).
const SYNC_LISTS: &[&str] = &["habits", "sessions", "notes", "tasks", "timers", "trash"];

fn syncd_data_dir() -> Option<std::path::PathBuf> {
    fuwa_core::syncd::app_data_dir("app.fuwafocus")
}

/// One quiet sync, then exit. No window. `--fuwa-background` calls this before any window exists.
pub fn background_sync() -> i32 {
    fuwa_core::configure(APP_INFO);
    fuwa_core::syncd::run(fuwa_core::syncd::SyncdConfig {
        app_id: APP_INFO.slug,
        data_dir_resolver: syncd_data_dir,
        lists: SYNC_LISTS,
    })
}

/// The app's saved data, read once at start. None on a first start.
#[tauri::command(async)]
fn load_state(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fuwa_core::state::read(&dir)
}

/// Save the app's data. Runs off the main thread; fuwa_core::state makes sure a save is never half-written.
/// Returns the space left on the device afterwards (bytes; None if unknown), so the page can warn early.
#[tauri::command(async)]
fn save_state(app: tauri::AppHandle, data: String) -> Result<Option<u64>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fuwa_core::state::write(&dir, &data)?;
    Ok(fuwa_core::state::free_space(&dir))
}

/// The notes being written (drafts.svelte.ts), kept as they're typed so a crash doesn't lose them.
#[tauri::command(async)]
fn load_draft(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fuwa_core::state::read_small(&dir, fuwa_core::state::DRAFT)
}

#[tauri::command(async)]
fn save_draft(app: tauri::AppHandle, data: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fuwa_core::state::write_small(&dir, fuwa_core::state::DRAFT, &data)
}

/// Space left on the device where the data lives (bytes; None if unknown). Checked when the app opens.
#[tauri::command(async)]
fn storage_room(app: tauri::AppHandle) -> Option<u64> {
    let dir = app.path().app_data_dir().ok()?;
    fuwa_core::state::free_space(&dir)
}

/// "Add a sound from a link", step 1: how big is it, and is it a sound at all. See download.rs.
#[tauri::command(async)]
fn probe_sound(url: String) -> Result<download::Probe, String> {
    download::probe(&url)
}

/// Step 2: download it into the app's cache folder, telling the page how far along it is ("fuwa-download").
#[tauri::command(async)]
fn fetch_sound(app: tauri::AppHandle, url: String) -> Result<u64, String> {
    use tauri::Emitter;
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    let path = download::fetch(&dir, &url, |got, total| {
        let _ = app.emit("fuwa-download", serde_json::json!({ "got": got, "total": total }));
    })?;
    Ok(std::fs::metadata(path).map(|m| m.len()).unwrap_or(0))
}

/// Stop a download in progress.
#[tauri::command]
fn cancel_sound() {
    download::cancel();
}

/// Step 3: hand the downloaded bytes to the page (which checks them by playing them before keeping them).
#[tauri::command(async)]
fn take_sound(app: tauri::AppHandle) -> Result<tauri::ipc::Response, String> {
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    download::take(&dir).map(tauri::ipc::Response::new)
}

/// Where people's own pictures and sounds are kept: `mine/` in the app's private data folder.
fn mine_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(fuwa_core::mine::FOLDER))
}

/// Every stored picture and sound: media key, type and size.
#[tauri::command(async)]
fn mine_list(app: tauri::AppHandle) -> Result<Vec<fuwa_core::mine::Entry>, String> {
    fuwa_core::mine::list(&mine_dir(&app)?)
}

/// One stored file's bytes, sent as raw bytes (not a JSON list of numbers).
#[tauri::command(async)]
fn mine_get(app: tauri::AppHandle, key: String) -> Result<tauri::ipc::Response, String> {
    fuwa_core::mine::get(&mine_dir(&app)?, &key).map(tauri::ipc::Response::new)
}

/// Store a file. The page sends the raw bytes as the body, with the media key and type in the
/// `x-key` and `x-kind` headers. Returns the space left on the device afterwards (None if unknown).
#[tauri::command]
async fn mine_put(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<Option<u64>, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected the file's bytes".into());
    };
    let header = |name: &str| request.headers().get(name).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let (key, kind, bytes) = (header("x-key"), header("x-kind"), bytes.clone());
    let dir = mine_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || -> Result<Option<u64>, String> {
        let parent = dir.parent().unwrap_or(&dir).to_path_buf();
        fuwa_core::mine::put(&dir, &key, &kind, &bytes, fuwa_core::state::free_space(&parent))?;
        Ok(fuwa_core::state::free_space(&parent))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Delete a stored file for good.
#[tauri::command(async)]
fn mine_del(app: tauri::AppHandle, key: String) -> Result<(), String> {
    fuwa_core::mine::del(&mine_dir(&app)?, &key)
}

/// The home-screen widget cannot read the page's own storage, so the page hands it a small summary here.
/// It is written inside the app's private data folder, where only this app and its widget can read it.
#[tauri::command]
fn save_widget(app: tauri::AppHandle, data: String) -> Result<(), String> {
    if data.len() > 16 * 1024 {
        return Err("widget data too large".into());
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    std::fs::write(dir.join("widget.json"), data).map_err(|e| e.to_string())
}

/// What another program is playing, for the music strip on the Timer screen.
#[derive(serde::Serialize)]
pub struct Playing {
    pub title: String,
    pub artist: String,
    pub playing: bool,
    /// The program doing the playing, as Windows names it (e.g. "chrome.exe", "Spotify.exe", or a Store app id).
    pub source: String,
}

/// Windows keeps track of the "current" media player (the one the keyboard media keys control).
/// This module reads it, presses its buttons and brings its program to the front.
/// Nothing is read beyond title, artist, play state and which program it is.
#[cfg(windows)]
mod media {
    use super::Playing;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager as Manager, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };

    pub fn now() -> windows::core::Result<Option<Playing>> {
        let mgr = Manager::RequestAsync()?.join()?;
        let Ok(s) = mgr.GetCurrentSession() else { return Ok(None) };
        let playing = s.GetPlaybackInfo()?.PlaybackStatus()? == Status::Playing;
        let source = s.SourceAppUserModelId().map(|v| v.to_string()).unwrap_or_default();
        let props = s.TryGetMediaPropertiesAsync()?.join()?;
        Ok(Some(Playing {
            title: props.Title()?.to_string(),
            artist: props.Artist()?.to_string(),
            playing,
            source,
        }))
    }

    pub fn act(what: &str) -> windows::core::Result<bool> {
        let mgr = Manager::RequestAsync()?.join()?;
        let Ok(s) = mgr.GetCurrentSession() else { return Ok(false) };
        match what {
            "toggle" => s.TryTogglePlayPauseAsync()?.join(),
            "next" => s.TrySkipNextAsync()?.join(),
            "prev" => s.TrySkipPreviousAsync()?.join(),
            _ => Ok(false),
        }
    }

    /// Bring the program that is playing to the front. Browsers and most players report their file name
    /// ("chrome.exe"); Store apps report an id, which Windows can open through its Apps folder.
    pub fn open_source() -> windows::core::Result<bool> {
        let Some(now) = now()? else { return Ok(false) };
        let id = now.source;
        let last = id.rsplit('!').next().unwrap_or(&id);
        let stem = last.strip_suffix(".exe").or_else(|| last.strip_suffix(".EXE")).unwrap_or(last);
        let stem = match stem {
            "MSEdge" => "msedge",
            s if s.starts_with("Firefox") || s == "308046B0AF4A39CB" => "firefox",
            s => s,
        };
        if !stem.is_empty() && crate::front::focus_app(stem) {
            return Ok(true);
        }
        /* Not a plain program name: let Windows open the app by its id. Only ever a plain id, never a path. */
        let plain = !id.is_empty() && id.len() <= 200 && id.chars().all(|c| c.is_ascii_alphanumeric() || "._!-".contains(c));
        if plain && !id.to_ascii_lowercase().ends_with(".exe") {
            return Ok(std::process::Command::new("explorer.exe")
                .arg(format!("shell:AppsFolder\\{id}"))
                .spawn()
                .is_ok());
        }
        Ok(false)
    }
}

/// The phone reads the player in MediaListen.kt. Other systems have no player to ask, so the strip stays hidden.
#[cfg(not(windows))]
mod media {
    use super::Playing;

    pub fn now() -> Result<Option<Playing>, ()> {
        Ok(None)
    }

    pub fn act(_what: &str) -> Result<bool, ()> {
        Ok(false)
    }

    pub fn open_source() -> Result<bool, ()> {
        Ok(false)
    }
}

/// The current media player, or nothing. Async so it runs off the main thread (the calls wait on Windows).
#[tauri::command]
async fn media_now() -> Option<Playing> {
    media::now().ok().flatten()
}

/// Press "toggle", "next" or "prev" on the current media player. Anything else is ignored.
#[tauri::command]
async fn media_act(what: String) -> bool {
    media::act(&what).unwrap_or(false)
}

/// Bring the program that is playing to the front (the music strip's title is a button).
#[tauri::command]
async fn media_open() -> bool {
    media::open_source().unwrap_or(false)
}

/// Whether this copy can update itself from the project folder on this PC, and whether there is anything new.
#[tauri::command]
fn update_info() -> fuwa_core::update::UpdateInfo {
    fuwa_core::update::info()
}

#[tauri::command]
fn hub_write_command(app: String, name: String, json: String) -> Result<(), String> {
    fuwa_core::hub::write_command(&app, &name, &json)
}

#[tauri::command]
fn hub_inbox_list(app: String) -> Result<Vec<fuwa_core::hub::InboxFile>, String> {
    fuwa_core::hub::inbox_list(&app)
}

#[tauri::command]
fn hub_inbox_delete(app: String, name: String) -> Result<(), String> {
    fuwa_core::hub::inbox_delete(&app, &name)
}

#[tauri::command]
fn hub_inbox_reject(app: String, name: String, body: String, err: String) -> Result<(), String> {
    fuwa_core::hub::inbox_reject(&app, &name, &body, &err)
}

#[tauri::command]
fn hub_read_today(app: String) -> Result<Option<String>, String> {
    fuwa_core::hub::read_today(&app)
}

#[tauri::command]
fn hub_write_today(app: String, json: String) -> Result<(), String> {
    fuwa_core::hub::write_today(&app, &json)
}

#[tauri::command]
fn hub_commands_enabled(app: tauri::AppHandle) -> bool {
    app.path()
        .app_data_dir()
        .ok()
        .map(|d| fuwa_core::hub::hub_commands_enabled(&d))
        .unwrap_or(true)
}

#[tauri::command]
fn hub_set_commands_enabled(app: tauri::AppHandle, on: bool) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fuwa_core::hub::set_hub_commands_enabled(&dir, on)
}

#[tauri::command]
fn hub_seen_ids(app: tauri::AppHandle) -> Vec<String> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|d| fuwa_core::hub::hub_seen_ids(&d))
        .unwrap_or_default()
}

#[tauri::command]
fn hub_seen_add(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fuwa_core::hub::hub_seen_remember(&dir, &id)
}

/// Look for a signed GitHub release. Nothing is downloaded until [release_install], and only on Windows.
#[tauri::command]
async fn release_check(app: tauri::AppHandle) -> Result<Option<release::ReleaseOffer>, String> {
    release::check(app).await
}

/// Download and install that release. The signature is checked first; a bad file is not run.
#[tauri::command]
async fn release_install(app: tauri::AppHandle) -> Result<(), String> {
    release::install(app).await
}

/// Open the updater window and close the app so it can be replaced.
#[tauri::command]
fn update_start(app: tauri::AppHandle) -> bool {
    let started = fuwa_core::update::start();
    if started {
        app.exit(0);
    }
    started
}

/// Today's automatic backup on the desktop: one file per day in the app's data folder.
#[tauri::command]
fn save_backup(app: tauri::AppHandle, day: String, data: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("backups");
    fuwa_core::backup::write(&dir, &day, &data)
}

/// Show the folder of automatic backups in File Explorer.
#[tauri::command]
fn open_backups(app: tauri::AppHandle) -> bool {
    let Ok(base) = app.path().app_data_dir() else { return false };
    let dir = base.join("backups");
    let _ = std::fs::create_dir_all(&dir);
    #[cfg(windows)]
    let opened = std::process::Command::new("explorer.exe").arg(&dir).spawn().is_ok();
    #[cfg(all(unix, not(target_os = "android")))]
    let opened = std::process::Command::new("xdg-open").arg(&dir).spawn().is_ok();
    #[cfg(not(any(windows, all(unix, not(target_os = "android")))))]
    let opened = false;
    opened
}

/// Save a file the person asked for (a shared companion or sound, or a full backup) into their Downloads
/// folder, and return where it went. See files.rs. Phones save through the Android bridge instead.
#[tauri::command]
fn save_file(app: tauri::AppHandle, name: String, data: String) -> Result<String, String> {
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    files::save(&dir, &name, &data).map(|p| p.to_string_lossy().into_owned())
}

/// Show the file save_file last wrote, selected in File Explorer.
#[tauri::command]
fn show_saved() -> bool {
    files::show_last()
}

/// The name of the program in front, for the optional "apps used while focusing" record. See front.rs.
#[tauri::command]
fn front_app() -> Option<String> {
    front::front_app_name()
}

/// Experimental local MCP. Off until Settings turns it on. Desktop only; the server binds to 127.0.0.1.
#[tauri::command]
fn mcp_status() -> fuwa_core::mcp::Status {
    fuwa_core::mcp::status()
}
#[tauri::command]
fn mcp_set(patch: fuwa_core::mcp::Patch) -> Result<fuwa_core::mcp::Status, String> {
    fuwa_core::mcp::apply(patch)
}
#[tauri::command]
fn mcp_disable() -> fuwa_core::mcp::Status {
    fuwa_core::mcp::disable()
}
#[tauri::command]
fn mcp_log() -> Vec<fuwa_core::mcp::LogEntry> {
    fuwa_core::mcp::log()
}

#[tauri::command(async)]
fn sync_get_pc_update(app: tauri::AppHandle, id: String) -> Result<String, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("sync");
    let a = app.clone();
    let path = fuwa_core::p2p::get_setup(&dir, &fuwa_core::p2p::keys(&dir)?, &id, |got, total| {
        let _ = a.emit("fuwa-sync-pc-update", serde_json::json!({"got": got, "total": total}));
    })?;
    Ok(path.to_string_lossy().into_owned())
}
#[tauri::command(async)]
fn update_fetch_release(app: tauri::AppHandle, version: String) -> Result<String, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("sync");
    let path = fuwa_core::release::fetch(&dir, fuwa_core::release::FetchMode::Install { version })?;
    Ok(path.to_string_lossy().into_owned())
}
#[tauri::command(async)]
fn update_cache_release(app: tauri::AppHandle) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("sync");
    fuwa_core::release::fetch(&dir, fuwa_core::release::FetchMode::CacheThisVersion)?;
    Ok(())
}
/// Notes the background helper wrote (`sync/history.json`). The Sync page shows them with its own.
#[tauri::command]
fn sync_history(app: tauri::AppHandle) -> Vec<fuwa_core::syncd::Note> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|dir| fuwa_core::syncd::read_history(&dir.join("sync")))
        .unwrap_or_default()
}

#[tauri::command]
fn update_launch(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("sync");
    fuwa_core::release::launch(&dir, std::path::Path::new(&path))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    fuwa_core::configure(APP_INFO);
    // Public half only (`release.pub`). Before any path that can download or open an installer.
    fuwa_core::release::set_pubkey(include_str!("../release.pub")).expect("release.pub");
    // The project folder is only on the PC that has the source. A phone's copy was built on Windows, so the
    // baked-in path uses `\`, which is not a folder separator here. Expecting a parent used to abort before
    // the window opened. The reason is printed and updating from source stays off.
    if let Err(e) = fuwa_core::update::set_root_from_manifest(env!("CARGO_MANIFEST_DIR")) {
        eprintln!("Fuwa Focus: {e}");
    }
    let builder = tauri::Builder::default();
    // On the PC a second start doesn't open a second copy (two copies would overwrite each other's saved data):
    // it brings the window that's already open to the front. Registered first, as the plugin asks.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        // The deep-link feature forwards a fuwa-focus:// link to the open window before this runs.
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
    }));
    // Windows: signed updates from this repo's GitHub releases. The page only calls it when asked (release.rs).
    // Nix builds disable this with `--no-default-features` (no `self-update`).
    #[cfg(all(desktop, feature = "self-update"))]
    let builder = builder.plugin(release::plugin());
    // The phone's own haptics, for the buzz when a session ends.
    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_haptics::init());
    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        // Listen for paired devices (only once one is paired; see sync.rs). Phones too, for phone-to-phone sync.
        .setup(|app| {
            // Local MCP, desktop only, after configure. Off until Settings turns it on. Listens on 127.0.0.1.
            #[cfg(desktop)]
            fuwa_core::mcp::start();
            sync::start(app.handle());
            // Windows: the tray icon, and opening quietly there when started with Windows (pc.rs).
            #[cfg(windows)]
            {
                let _ = pc::tray(app);
                if std::env::args().any(|a| a == pc::HIDDEN_ARG) {
                    if let Some(w) = app.get_webview_window("main") {
                        let _ = w.hide();
                    }
                }
            }
            // Register fuwa-focus:// for this user (desktop; includes when Focus is already installed).
            #[cfg(desktop)]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                if let Err(e) = app.deep_link().register_all() {
                    eprintln!("Fuwa Focus: fuwa-focus:// was not registered: {e}");
                }
            }
            Ok(())
        })
        // Windows: with "Closing keeps it in the tray" on, closing hides the window instead of quitting.
        .on_window_event(|w, e| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                if pc::to_tray() {
                    api.prevent_close();
                    let _ = w.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            save_widget,
            sync::sync_reply,
            sync::sync_set_name,
            sync::sync_offer,
            sync::sync_offer_cancel,
            sync::sync_me,
            sync::sync_peers,
            sync::sync_forget,
            sync::sync_read_link,
            sync::sync_pair_link,
            sync::sync_pair_code,
            sync::sync_open,
            sync::sync_send,
            sync::sync_finish,
            sync::sync_cancel,
            sync::sync_get_update,
            sync::sync_revoke,
            sync::sync_background,
            sync::sync_set_background,
            sync::sync_remember_direct,
            sync::sync_tailnet_address,
            sync::sync_set_tailnet_address,
            sync::sync_pair_at,
            sync::sync_away,
            sync::sync_set_away,
            sync::sync_away_collect,
            sync::sync_away_publish,
            sync::sync_pick_away_folder,
            sync::sync_away_key_export,
            sync::sync_away_key_import,
            sync::sync_away_snapshots,
            sync::sync_away_foreign,
            sync_history,
            mcp_status,
            mcp_set,
            mcp_disable,
            mcp_log,
            sync_get_pc_update,
            update_fetch_release,
            update_cache_release,
            update_launch,
            pc::pc_close_to_tray,
            pc::pc_autostart,
            pc::pc_set_autostart,
            pc::pc_tray_status,
            mine_list,
            mine_get,
            mine_put,
            mine_del,
            probe_sound,
            fetch_sound,
            cancel_sound,
            take_sound,
            load_state,
            save_state,
            load_draft,
            save_draft,
            storage_room,
            media_now,
            media_act,
            media_open,
            front_app,
            update_info,
            update_start,
            hub_write_command,
            hub_inbox_list,
            hub_inbox_delete,
            hub_inbox_reject,
            hub_read_today,
            hub_write_today,
            hub_commands_enabled,
            hub_set_commands_enabled,
            hub_seen_ids,
            hub_seen_add,
            release_check,
            release_install,
            save_backup,
            open_backups,
            save_file,
            show_saved
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod identity {
    use super::{APP_INFO, SYNC_FORMAT, SYNC_LISTS};

    #[test]
    fn the_helper_uses_this_apps_id_ports_and_lists() {
        assert_eq!(APP_INFO.scheme, "fuwafocus");
        assert_eq!(APP_INFO.slug, "fuwa-focus");
        assert_eq!(APP_INFO.tcp_port, 47321);
        assert_eq!(APP_INFO.discovery_port, 47322);
        assert_eq!(APP_INFO.format, SYNC_FORMAT);
        let src = include_str!("bin/fuwa-syncd.rs");
        assert!(src.contains("app.fuwafocus"));
        assert!(src.contains(&format!("format: {SYNC_FORMAT}")));
        assert!(src.contains("47321"));
        assert!(src.contains("47322"));
        assert!(src.contains("fuwafocus"));
        assert!(src.contains("fuwa-focus"));
        for key in SYNC_LISTS {
            assert!(src.contains(&format!("\"{key}\"")), "{key}");
        }
    }
}
