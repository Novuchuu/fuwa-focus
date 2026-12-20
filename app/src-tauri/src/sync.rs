//! The app's side of syncing over Wi-Fi. The page drives it:
//!
//! On the PC, while "Pair a phone" is open or once a phone is paired, the PC listens. When a phone connects,
//! the PC's page is asked by event and answers with `sync_reply`:
//!   "fuwa-sync-pair"   {id, name}  → "yes" / "no"         (Pair with this phone?)
//!   "fuwa-sync-begin"  {id}        → the synced data JSON (or "" if it can't right now)
//!   "fuwa-sync-merged" {id, data}  → "ok" once applied and saved
//!   "fuwa-sync-done"   {id, ok, files}
//!
//! On the phone: `sync_pair_link` / `sync_pair_code`, then for each sync `sync_open` (gets the PC's data and
//! the shared base), the page merges (sync.ts), `sync_send` sends the result, the page saves it, and
//! `sync_finish` marks it as shared and swaps pictures and sounds.

use fuwa_core::p2p;
use serde_json::json;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::mpsc;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

fn sync_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("sync"))
}

fn media_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(fuwa_core::mine::FOLDER))
}

/// A phone's name, from the page (the phone's model), shown to the device it pairs or syncs with.
fn phone_name() -> &'static Mutex<String> {
    static N: OnceLock<Mutex<String>> = OnceLock::new();
    N.get_or_init(|| Mutex::new("Phone".into()))
}

/// This device's name as the others see it: the computer's name on a PC, the phone's model on a phone.
fn my_name() -> String {
    if cfg!(mobile) {
        phone_name().lock().unwrap().clone()
    } else {
        pc_name()
    }
}

/// Phone: the page says what this phone is called (its model), for the devices it pairs with.
#[tauri::command]
pub fn sync_set_name(name: String) {
    let n: String = name.chars().filter(|c| !c.is_control()).take(40).collect();
    if n.trim().is_empty() || !cfg!(mobile) {
        return;
    }
    *phone_name().lock().unwrap() = n.clone();
    if let Some(st) = host().lock().unwrap().as_ref() {
        st.set_name(&n);
    }
}

/// This computer's name, shown on the phone ("Pair with Desk-PC?").
fn pc_name() -> String {
    let n = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_default();
    let n: String = n.chars().filter(|c| !c.is_control()).take(40).collect();
    if n.trim().is_empty() { "PC".into() } else { n }
}

/* ---------- waiting for the page's answer ---------- */

fn waiters() -> &'static Mutex<HashMap<&'static str, mpsc::Sender<String>>> {
    static W: OnceLock<Mutex<HashMap<&'static str, mpsc::Sender<String>>>> = OnceLock::new();
    W.get_or_init(Default::default)
}

/// Tell the page something and wait for its answer (None on timeout).
fn ask(app: &AppHandle, kind: &'static str, event: &str, payload: serde_json::Value, wait: Duration) -> Option<String> {
    let (tx, rx) = mpsc::channel();
    waiters().lock().unwrap().insert(kind, tx);
    let _ = app.emit(event, payload);
    let got = rx.recv_timeout(wait).ok();
    waiters().lock().unwrap().remove(kind);
    got
}

/// The page's answer to a "fuwa-sync-*" event. `kind` is "pair", "begin" or "merged".
#[tauri::command]
pub fn sync_reply(kind: String, value: String) {
    if let Some(tx) = waiters().lock().unwrap().remove(kind.as_str()) {
        let _ = tx.send(value);
    }
}

struct PageHost(AppHandle);

impl p2p::Host for PageHost {
    fn pair_request(&self, id: &str, name: &str) -> bool {
        #[cfg(desktop)]
        if let Some(w) = self.0.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
        ask(
            &self.0,
            "pair",
            "fuwa-sync-pair",
            json!({"id": id, "name": name}),
            Duration::from_secs(90),
        )
        .as_deref()
            == Some("yes")
    }
    fn begin(&self, id: &str) -> Option<String> {
        ask(&self.0, "begin", "fuwa-sync-begin", json!({"id": id}), Duration::from_secs(15)).filter(|d| !d.is_empty())
    }
    fn merged(&self, id: &str, data: String) -> bool {
        ask(
            &self.0,
            "merged",
            "fuwa-sync-merged",
            json!({"id": id, "data": data}),
            Duration::from_secs(15),
        )
        .as_deref()
            == Some("ok")
    }
    fn done(&self, id: &str, ok: bool, files: usize) {
        let _ = self.0.emit("fuwa-sync-done", json!({"id": id, "ok": ok, "files": files}));
    }
    fn phone_app(&self) -> Option<PathBuf> {
        fuwa_core::update::phone_app()
    }
}

/* ---------- the PC listening ---------- */

fn host() -> &'static Mutex<Option<Arc<p2p::HostState>>> {
    static H: OnceLock<Mutex<Option<Arc<p2p::HostState>>>> = OnceLock::new();
    H.get_or_init(Default::default)
}

/// Start listening, if not already. Done when pairing starts, and at start-up once a device is paired, so the
/// network port is only opened by people who use sync. Phones listen too (while the app runs), so two phones
/// can pair and sync with each other.
fn ensure_host(app: &AppHandle) -> Result<Arc<p2p::HostState>, String> {
    let mut h = host().lock().unwrap();
    if let Some(st) = h.as_ref() {
        return Ok(st.clone());
    }
    let dir = sync_dir(app)?;
    let keys = p2p::keys(&dir)?;
    let id = keys.id();
    let st = p2p::host_state(dir, media_dir(app)?, my_name());
    let port = p2p::listen(st.clone(), Arc::new(PageHost(app.clone())), keys, fuwa_core::app().tcp_port)?;
    let _ = p2p::answer_discovery(st.clone(), id, port);
    *h = Some(st.clone());
    Ok(st)
}

fn shared_root() -> Option<std::path::PathBuf> {
    fuwa_core::shared_folder()
}

/// Keep an existing identity.key. Share the trusted list both ways. A revoked device is not brought back.
fn adopt(app: &AppHandle) {
    let (Some(root), Ok(dir)) = (shared_root(), sync_dir(app)) else {
        return;
    };
    let _ = fuwa_core::share::adopt_keys(&dir, &root);
    let _ = fuwa_core::share::share_peers(&dir, &root);
}

/// After a pairing: register this app's saved data, and pull any bundles already on this computer.
fn after_pair(app: &AppHandle) {
    adopt(app);
    let Some(root) = shared_root() else { return };
    let _ = fuwa_core::share::ensure_background_default(&root);
    apply_startup(&root);
    #[cfg(target_os = "android")]
    if fuwa_core::share::background_enabled(&root) {
        android_background(true).ok();
    }
    if let Ok(dir) = app.path().app_data_dir() {
        if let Ok(bytes) = std::fs::read(dir.join("state.json")) {
            let _ = fuwa_core::share::register_bundle(&root, "fuwa-focus", "Fuwa Focus", &bytes);
        }
        let _ = fuwa_core::share::pull_bundle(&root, &dir);
    }
}

/// At start-up: share the pairing key, listen if a device is already paired, and reschedule background sync.
pub fn start(app: &AppHandle) {
    adopt(app);
    if let Some(root) = shared_root() {
        let _ = fuwa_core::share::ensure_background_default(&root);
    }
    #[cfg(target_os = "android")]
    if shared_root().is_some_and(|root| fuwa_core::share::background_enabled(&root)) {
        android_background(true).ok();
    }
    if let Some(root) = shared_root() {
        apply_startup(&root);
    }
    let Ok(dir) = sync_dir(app) else { return };
    if !p2p::peers(&dir).is_empty() {
        let _ = ensure_host(app);
    }
}

/// "Pair a phone": the QR code, the code and how long it lasts.
#[tauri::command(async)]
pub fn sync_offer(app: AppHandle) -> Result<p2p::PairOffer, String> {
    let st = ensure_host(&app)?;
    st.offer(&p2p::keys(&sync_dir(&app)?)?)
}

#[tauri::command]
pub fn sync_offer_cancel() {
    if let Some(st) = host().lock().unwrap().as_ref() {
        st.cancel_offer();
    }
}

/* ---------- both ---------- */

#[derive(serde::Serialize)]
pub struct Me {
    id: String,
    name: String,
    /// This app's version and the shape of its synced data.
    version: String,
    format: u64,
    app_id: String,
}

#[tauri::command(async)]
pub fn sync_me(app: AppHandle) -> Result<Me, String> {
    let info = fuwa_core::sync_me_info();
    Ok(Me {
        id: p2p::keys(&sync_dir(&app)?)?.id(),
        name: my_name(),
        version: info
            .get("version")
            .and_then(|v| v.as_str())
            .unwrap_or(fuwa_core::app().version)
            .to_string(),
        format: info.get("format").and_then(|v| v.as_u64()).unwrap_or(fuwa_core::app().format),
        app_id: info
            .get("app_id")
            .and_then(|v| v.as_str())
            .unwrap_or(fuwa_core::app().slug)
            .to_string(),
    })
}

#[tauri::command(async)]
pub fn sync_peers(app: AppHandle) -> Result<Vec<p2p::Peer>, String> {
    Ok(p2p::peers(&sync_dir(&app)?))
}

/// Unpair. The other device can no longer connect with its saved key.
#[tauri::command(async)]
pub fn sync_forget(app: AppHandle, id: String) -> Result<(), String> {
    p2p::forget(&sync_dir(&app)?, &id)
}

/* ---------- the phone ---------- */

#[derive(serde::Serialize)]
pub struct LinkInfo {
    name: String,
    host: String,
    /// "phone" when another phone showed the code, "" for a PC.
    kind: String,
}

/// What a scanned link says, to show "Pair with <PC>?" before connecting. None if it isn't a pairing link.
#[tauri::command]
pub fn sync_read_link(link: String) -> Option<LinkInfo> {
    p2p::parse_link(&link).map(|t| LinkInfo {
        name: if !t.name.is_empty() {
            t.name
        } else if t.kind == "phone" {
            "Phone".into()
        } else {
            "PC".into()
        },
        host: t.host,
        kind: t.kind,
    })
}

fn clean_name(name: &str) -> String {
    let n: String = name.chars().filter(|c| !c.is_control()).take(40).collect();
    if n.trim().is_empty() { "Phone".into() } else { n }
}

/// Pair from a scanned QR link. Waits while the PC's person answers.
#[tauri::command(async)]
pub fn sync_pair_link(app: AppHandle, link: String, name: String) -> Result<p2p::Peer, String> {
    let t = p2p::parse_link(&link).ok_or("That isn't a Fuwa Focus pairing code.")?;
    let dir = sync_dir(&app)?;
    let peer = p2p::pair(&dir, &p2p::keys(&dir)?, &t, &clean_name(&name))?;
    after_pair(&app);
    Ok(peer)
}

/// Pair from the 6 digits typed in by hand (finds the PC showing a code on this network).
#[tauri::command(async)]
pub fn sync_pair_code(app: AppHandle, code: String, name: String) -> Result<p2p::Peer, String> {
    let dir = sync_dir(&app)?;
    let peer = p2p::pair_code(&dir, &p2p::keys(&dir)?, code.trim(), &clean_name(&name))?;
    after_pair(&app);
    Ok(peer)
}

fn session() -> &'static Mutex<Option<p2p::Session>> {
    static S: OnceLock<Mutex<Option<p2p::Session>>> = OnceLock::new();
    S.get_or_init(Default::default)
}

/// Start a sync: the PC's data and the shared base, for the page to merge.
#[tauri::command(async)]
pub fn sync_open(
    app: AppHandle,
    id: String,
    allow_tailnet: Option<bool>,
) -> Result<p2p::Opened, String> {
    if let Some(old) = session().lock().unwrap().take() {
        p2p::cancel(old);
    }
    let dir = sync_dir(&app)?;
    let keys = p2p::keys(&dir)?;
    let (s, opened) = if allow_tailnet == Some(true) {
        p2p::open_with_tailnet(&dir, &keys, &id)?
    } else {
        p2p::open(&dir, &keys, &id)?
    };
    *session().lock().unwrap() = Some(s);
    Ok(opened)
}

/// Send the merged data. When this succeeds the PC has it; the page then applies and saves it here.
#[tauri::command(async)]
pub fn sync_send(merged: String) -> Result<(), String> {
    let mut g = session().lock().unwrap();
    let s = g.as_mut().ok_or("The sync was interrupted. Try again.")?;
    let r = p2p::send_merged(s, &merged);
    if r.is_err() {
        *g = None;
    }
    r
}

/// Once the page has saved the merged data: remember it as shared, and swap pictures and sounds.
/// `wanted`: every media key it uses. Returns how many files moved.
#[tauri::command(async)]
pub fn sync_finish(app: AppHandle, merged: String, wanted: Vec<String>) -> Result<usize, String> {
    let s = session().lock().unwrap().take().ok_or("The sync was interrupted. Try again.")?;
    p2p::finish(&sync_dir(&app)?, &media_dir(&app)?, s, &merged, &wanted)
}

#[tauri::command]
pub fn sync_cancel() {
    if let Some(s) = session().lock().unwrap().take() {
        p2p::cancel(s);
    }
}

/// Phone: "Update from the PC". Copies the phone app the paired PC offers into this app's cache, sending
/// "fuwa-sync-update" {got, total} as it arrives, and returns where it is (the page then asks Android to install it).
#[tauri::command(async)]
pub fn sync_get_update(app: AppHandle, id: String) -> Result<String, String> {
    let dir = sync_dir(&app)?;
    let out = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("updates")
        .join("fuwa-focus.apk");
    let _ = std::fs::remove_file(&out);
    let a = app.clone();
    let last = std::sync::atomic::AtomicU64::new(0);
    p2p::get_update(&dir, &p2p::keys(&dir)?, &id, &out, |got, total| {
        use std::sync::atomic::Ordering::Relaxed;
        // About every 1%: enough for a smooth bar without flooding the page.
        if got == total || got >= last.load(Relaxed) + total / 100 {
            last.store(got, Relaxed);
            let _ = a.emit("fuwa-sync-update", json!({"got": got, "total": total}));
        }
    })?;
    Ok(out.to_string_lossy().into_owned())
}

/// Forget a lost device and mark it so a later introduction cannot put it back.
#[tauri::command]
pub fn sync_revoke(app: AppHandle, id: String) -> Result<(), String> {
    p2p::revoke(&sync_dir(&app)?, &id)
}

/// Background sync is off until someone turns it on. The flag lives in the shared folder, not in this app's data.
#[tauri::command]
pub fn sync_background() -> bool {
    shared_root().as_deref().is_some_and(fuwa_core::share::background_enabled)
}

#[tauri::command]
pub fn sync_set_background(on: bool) -> Result<(), String> {
    let Some(root) = shared_root() else {
        return Err("No home folder for background sync.".into());
    };
    fuwa_core::share::set_background(&root, on)?;
    apply_startup(&root);
    #[cfg(target_os = "android")]
    if let Err(e) = android_background(on) {
        if on {
            let _ = fuwa_core::share::set_background(&root, false);
            apply_startup(&root);
        }
        return Err(android_background_message(&e));
    }
    Ok(())
}

#[tauri::command]
pub fn sync_tailnet_address(app: AppHandle, id: String) -> Result<Option<String>, String> {
    Ok(p2p::tailnet_address(&sync_dir(&app)?, &id))
}

#[tauri::command]
pub fn sync_set_tailnet_address(
    app: AppHandle,
    id: String,
    address: Option<String>,
) -> Result<(), String> {
    p2p::set_tailnet_address(&sync_dir(&app)?, &id, address.as_deref())
}

/// Remember a hotspot or USB address for the next sync. A public address is refused.
#[tauri::command]
pub fn sync_remember_direct(app: AppHandle, host: String) -> Result<(), String> {
    fuwa_core::near::remember_direct(&sync_dir(&app)?, &host).map(|_| ())
}

/// Pair using an address the person typed.
#[tauri::command(async)]
pub fn sync_pair_at(app: AppHandle, host: String, code: String, name: String) -> Result<p2p::Peer, String> {
    let dir = sync_dir(&app)?;
    let peer = p2p::pair_at(&dir, &p2p::keys(&dir)?, &host, &code, &clean_name(&name))?;
    after_pair(&app);
    Ok(peer)
}

#[derive(serde::Serialize)]
pub struct AwayState {
    on: bool,
    path: String,
}

/// Away-from-home sync. Off until a folder on this device is chosen.
#[tauri::command]
pub fn sync_away(app: AppHandle) -> Result<AwayState, String> {
    let dir = sync_dir(&app)?;
    let path = fuwa_core::away::folder_label(&dir);
    Ok(AwayState {
        on: fuwa_core::away::enabled(&dir),
        path,
    })
}

#[tauri::command]
pub fn sync_set_away(app: AppHandle, path: Option<String>) -> Result<(), String> {
    fuwa_core::away::set_folder(&sync_dir(&app)?, path.as_deref())
}

#[derive(serde::Serialize)]
pub struct AwayPart {
    id: String,
    data: String,
}

#[tauri::command]
pub fn sync_away_collect(app: AppHandle) -> Result<Vec<AwayPart>, String> {
    let dir = sync_dir(&app)?;
    let id = p2p::keys(&dir)?.id();
    let parts = fuwa_core::away::collect(&dir, &id)?;
    Ok(parts
        .into_iter()
        .filter_map(|(id, bytes)| String::from_utf8(bytes).ok().map(|data| AwayPart { id, data }))
        .collect())
}

#[tauri::command]
pub fn sync_away_publish(app: AppHandle, data: String) -> Result<(), String> {
    let dir = sync_dir(&app)?;
    let id = p2p::keys(&dir)?.id();
    fuwa_core::away::publish_mine(&dir, &id, data.as_bytes())
}

#[tauri::command]
pub fn sync_away_foreign(app: AppHandle) -> Result<usize, String> {
    let dir = sync_dir(&app)?;
    let id = p2p::keys(&dir)?.id();
    Ok(fuwa_core::away::foreign_locked_count(&dir, &id))
}

#[tauri::command]
pub fn sync_pick_away_folder(_app: AppHandle) -> Result<Option<String>, String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = _app;
        Err("Pick the folder from the Sync page.".into())
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        Ok(rfd::FileDialog::new()
            .set_title("Away folder")
            .pick_folder()
            .map(|p| p.to_string_lossy().into_owned()))
    }
}

#[derive(serde::Serialize)]
pub struct AwayKeyExport {
    text: String,
    qr: String,
}

#[tauri::command]
pub fn sync_away_key_export(app: AppHandle, passphrase: String) -> Result<AwayKeyExport, String> {
    let dir = sync_dir(&app)?;
    let text = fuwa_core::away::export_key_code(&dir, &passphrase)?;
    let qr = fuwa_core::away::key_export_qr(&text)?;
    Ok(AwayKeyExport { text, qr })
}

#[tauri::command]
pub fn sync_away_key_import(app: AppHandle, passphrase: String, text: String) -> Result<(), String> {
    fuwa_core::away::import_key_code(&sync_dir(&app)?, &passphrase, &text)
}

#[tauri::command]
pub fn sync_away_snapshots(app: AppHandle, keep: usize) -> Result<(), String> {
    fuwa_core::away::set_snapshot_keep(&sync_dir(&app)?, keep)
}

/// Ask Android to schedule or cancel the inexact Wi-Fi alarm. No notification.
#[cfg(target_os = "android")]
fn android_background(on: bool) -> Result<(), String> {
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.map_err(|e| e.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
    let activity = unsafe { jni::objects::JObject::from_raw(ctx.context().cast()) };
    if let Err(e) = env.call_static_method(
        "app/fuwa/core/BackgroundSync",
        "setEnabled",
        "(Landroid/content/Context;Z)V",
        &[jni::objects::JValue::Object(&activity), jni::objects::JValue::Bool(u8::from(on))],
    ) {
        jni_clear_exception(&mut env);
        return Err(e.to_string());
    }
    jni_clear_exception(&mut env);
    Ok(())
}

#[cfg(target_os = "android")]
fn jni_clear_exception(env: &mut jni::JNIEnv) {
    if env.exception_check().unwrap_or(false) {
        let _ = env.exception_describe();
        let _ = env.exception_clear();
    }
}

#[cfg(target_os = "android")]
fn android_background_message(err: &str) -> String {
    let l = err.to_ascii_lowercase();
    if l.contains("permission") || l.contains("securityexception") {
        return "Background sync needs permission on this phone. It stays off until you allow it in Settings.".into();
    }
    if l.contains("nosuchmethod") {
        return "Background sync could not start on this phone. Update the app and try again.".into();
    }
    "Background sync could not start on this phone. It stays off.".into()
}

/// Point Windows startup at fuwa-syncd, or at this exe with `--fuwa-background` when the helper is missing.
/// Removes the entry when background sync is off. Also drops the older "Fuwa Sync" value.
fn apply_startup(root: &std::path::Path) {
    #[cfg(windows)]
    clear_legacy_startup();
    if let Ok(exe) = std::env::current_exe() {
        let _ = fuwa_core::syncd::apply_windows_startup(root, &exe, fuwa_core::app().slug);
    }
}

/// The previous helper registered one shared name. The new value is `fuwa-syncd-<slug>`.
#[cfg(windows)]
fn clear_legacy_startup() {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let _ = std::process::Command::new("reg.exe")
        .args([
            "delete",
            r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
            "/v",
            "Fuwa Sync",
            "/f",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
}
