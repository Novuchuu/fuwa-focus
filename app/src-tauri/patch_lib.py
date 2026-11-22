"""Adds the native commands (saved data, downloads, the file store for pictures and sounds) to src-tauri/src/lib.rs, and what they need to Cargo.toml. Safe to run twice."""
import sys
p = sys.argv[1]
s = open(p, encoding='utf-8').read()
already = 'fn load_state' in s
if already:
    print('lib.rs already has the save commands')
else:
    s = s.replace('mod files;\n', 'mod files;\nmod state;\n', 1)
    cmds = '''/// The app's saved data, read once at start. None on a first start. See state.rs.
    #[tauri::command(async)]
    fn load_state(app: tauri::AppHandle) -> Result<Option<String>, String> {
        let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        state::read(&dir)
    }

    /// Save the app's data. Runs off the main thread; state.rs makes sure a save is never half-written.
    /// Returns the space left on the device afterwards (bytes; None if unknown), so the page can warn early.
    #[tauri::command(async)]
    fn save_state(app: tauri::AppHandle, data: String) -> Result<Option<u64>, String> {
        let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        state::write(&dir, &data)?;
        Ok(state::free_space(&dir))
    }

    /// Space left on the device where the data lives (bytes; None if unknown). Checked when the app opens.
    #[tauri::command(async)]
    fn storage_room(app: tauri::AppHandle) -> Option<u64> {
        let dir = app.path().app_data_dir().ok()?;
        state::free_space(&dir)
    }

    '''
    anchor = '/// The home-screen widget cannot read'
    assert anchor in s, 'anchor missing'
    s = s.replace(anchor, cmds + anchor, 1)
    s = s.replace('            save_widget,\n', '            save_widget,\n            load_state,\n            save_state,\n            storage_room,\n', 1)
    assert 'load_state,' in s
    open(p, 'w', encoding='utf-8').write(s)
    print('patched lib.rs')

# Sounds from a link (download.rs).
s = open(p, encoding='utf-8').read()
if 'fn probe_sound' in s:
    print('lib.rs already has the download commands')
else:
    s = s.replace('mod files;\n', 'mod files;\nmod download;\n', 1)
    dl = '''/// "Add a sound from a link", step 1: how big is it, and is it a sound at all. See download.rs.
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

'''
    anchor = '/// The home-screen widget cannot read'
    assert anchor in s, 'anchor missing'
    s = s.replace(anchor, dl + anchor, 1)
    s = s.replace('            save_widget,\n', '            save_widget,\n            probe_sound,\n            fetch_sound,\n            cancel_sound,\n            take_sound,\n', 1)
    open(p, 'w', encoding='utf-8').write(s)
    print('patched lib.rs (downloads)')

# Cargo.toml: libc for the free-space check on Android (already in the build, so nothing new is downloaded),
# and the Windows file-system bindings for the same check on the PC.
if len(sys.argv) > 2:
    c = sys.argv[2]
    t = open(c, encoding='utf-8').read()
    if "[target.'cfg(unix)'.dependencies]" not in t:
        t = t.rstrip('\n') + '\n\n# Free-space check for the saved-data warning (state.rs). Already part of the build.\n[target.\'cfg(unix)\'.dependencies]\nlibc = "0.2"\n'
    if 'ureq' not in t:
        t = t.replace('serde_json = "1"\n', 'serde_json = "1"\n# Sounds from a link (download.rs): a small HTTPS client.\nureq = "2"\n', 1)
        assert 'ureq' in t, 'serde_json line not found'
    if 'Win32_Storage_FileSystem' not in t:
        t = t.replace('"Win32_Foundation",', '"Win32_Foundation", "Win32_Storage_FileSystem",', 1)
        assert 'Win32_Storage_FileSystem' in t, 'windows features not found'
    open(c, 'w', encoding='utf-8').write(t)
    print('patched Cargo.toml')

# Pictures and sounds people add, as files (mine.rs) instead of the web view's IndexedDB.
s = open(p, encoding='utf-8').read()
if 'fn mine_list' in s:
    print('lib.rs already has the file store commands')
else:
    s = s.replace('mod files;\n', 'mod files;\nmod mine;\n', 1)
    mine = '''/// Where people's own pictures and sounds are kept: `mine/` in the app's private data folder. See mine.rs.
fn mine_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(mine::FOLDER))
}

/// Every stored picture and sound: media key, type and size.
#[tauri::command(async)]
fn mine_list(app: tauri::AppHandle) -> Result<Vec<mine::Entry>, String> {
    mine::list(&mine_dir(&app)?)
}

/// One stored file's bytes, sent as raw bytes (not a JSON list of numbers).
#[tauri::command(async)]
fn mine_get(app: tauri::AppHandle, key: String) -> Result<tauri::ipc::Response, String> {
    mine::get(&mine_dir(&app)?, &key).map(tauri::ipc::Response::new)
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
        mine::put(&dir, &key, &kind, &bytes, state::free_space(&parent))?;
        Ok(state::free_space(&parent))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Delete a stored file for good.
#[tauri::command(async)]
fn mine_del(app: tauri::AppHandle, key: String) -> Result<(), String> {
    mine::del(&mine_dir(&app)?, &key)
}

'''
    anchor = '/// The home-screen widget cannot read'
    assert anchor in s, 'anchor missing'
    s = s.replace(anchor, mine + anchor, 1)
    s = s.replace('            save_widget,\n', '            save_widget,\n            mine_list,\n            mine_get,\n            mine_put,\n            mine_del,\n', 1)
    assert 'mine_put,' in s
    open(p, 'w', encoding='utf-8').write(s)
    print('patched lib.rs (file store)')

# Native replacements for browser features: the phone's haptics, the clipboard, and one copy of the app on the PC.
s = open(p, encoding='utf-8').read()
if 'tauri_plugin_single_instance' in s:
    print('lib.rs already has the haptics, clipboard and single-copy plugins')
else:
    old = '    tauri::Builder::default()\n        .plugin(tauri_plugin_notification::init())\n'
    assert old in s, 'builder start not found'
    new = '''    let builder = tauri::Builder::default();
    // On the PC a second start doesn't open a second copy (two copies would overwrite each other's saved data):
    // it brings the window that's already open to the front. Registered first, as the plugin asks.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
    }));
    // The phone's own haptics, for the buzz when a session ends.
    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_haptics::init());
    builder
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_clipboard_manager::init())
'''
    s = s.replace(old, new, 1)
    open(p, 'w', encoding='utf-8').write(s)
    print('patched lib.rs (plugins)')
if len(sys.argv) > 2:
    c = sys.argv[2]
    t = open(c, encoding='utf-8').read()
    if 'tauri-plugin-clipboard-manager' not in t:
        t = t.replace('tauri-plugin-notification = "2"\n', 'tauri-plugin-notification = "2"\n# Copying a backup or notes (the app\'s own clipboard access, not the web view\'s).\ntauri-plugin-clipboard-manager = "2"\n', 1)
        assert 'tauri-plugin-clipboard-manager' in t, 'notification plugin line not found'
        t = t.rstrip('\n') + '''

# Phones only: the phone's own haptics for the end-of-session buzz.
[target.'cfg(any(target_os = "android", target_os = "ios"))'.dependencies]
tauri-plugin-haptics = "2"

# Computers only: one copy of the app at a time (a second start brings the open window forward).
[target.'cfg(not(any(target_os = "android", target_os = "ios")))'.dependencies]
tauri-plugin-single-instance = "2"
'''
        open(c, 'w', encoding='utf-8').write(t)
        print('patched Cargo.toml (plugins)')

# Syncing with a paired phone over Wi-Fi (p2p.rs does the networking, sync.rs is the app's side).
s = open(p, encoding='utf-8').read()
if 'mod sync;' in s:
    print('lib.rs already has sync')
else:
    s = s.replace('mod files;\n', 'mod files;\nmod p2p;\nmod sync;\n', 1)
    names = ['sync_reply', 'sync_offer', 'sync_offer_cancel', 'sync_me', 'sync_peers', 'sync_forget',
             'sync_read_link', 'sync_pair_link', 'sync_pair_code', 'sync_open', 'sync_send', 'sync_finish', 'sync_cancel']
    s = s.replace('            save_widget,\n', '            save_widget,\n' + ''.join(f'            sync::{n},\n' for n in names), 1)
    old = '        .invoke_handler(tauri::generate_handler!['
    assert old in s, 'invoke_handler not found'
    s = s.replace(old, '''        // On the PC, listen for a paired phone (only once one is paired; see sync.rs).
        .setup(|app| {
            #[cfg(desktop)]
            sync::start(app.handle());
            #[cfg(mobile)]
            let _ = app;
            Ok(())
        })
''' + old, 1)
    open(p, 'w', encoding='utf-8').write(s)
    print('patched lib.rs (sync)')
if len(sys.argv) > 2:
    c = sys.argv[2]
    t = open(c, encoding='utf-8').read()
    if 'snow' not in t:
        t = t.replace('tauri-plugin-notification = "2"\n', '''tauri-plugin-notification = "2"
# Syncing with a paired device over Wi-Fi (p2p.rs): the Noise encrypted channel, SPAKE2 for the pairing code,
# the QR code picture, and hashes. All pure Rust, so the phone build needs nothing extra.
snow = "0.10"
spake2 = "0.4"
qrcode = { version = "0.14", default-features = false, features = ["svg"] }
sha2 = "0.10"
getrandom = "0.2"
''', 1)
        assert 'snow' in t
        open(c, 'w', encoding='utf-8').write(t)
        print('patched Cargo.toml (sync)')

# Opening a link from a note in the device's browser (only http and https; see capabilities/default.json).
s = open(p, encoding='utf-8').read()
if 'tauri_plugin_opener' in s:
    print('lib.rs already has the opener plugin')
else:
    old = '        .plugin(tauri_plugin_clipboard_manager::init())\n'
    assert old in s, 'clipboard plugin line not found'
    s = s.replace(old, old + '        .plugin(tauri_plugin_opener::init())\n', 1)
    open(p, 'w', encoding='utf-8').write(s)
    print('patched lib.rs (opener)')
if len(sys.argv) > 2:
    c = sys.argv[2]
    t = open(c, encoding='utf-8').read()
    if 'tauri-plugin-opener' not in t:
        t = t.replace('tauri-plugin-notification = "2"\n', 'tauri-plugin-notification = "2"\n# Links in notes open in the browser.\ntauri-plugin-opener = "2"\n', 1)
        assert 'tauri-plugin-opener' in t
        open(c, 'w', encoding='utf-8').write(t)
        print('patched Cargo.toml (opener)')
