//! Optional signed updates for the Windows app, from this repo's GitHub releases only.
//!
//! Nothing here runs unless the person turns the setting on and presses Check. The request goes to one
//! address, `MANIFEST`, with no account, no device id, and no version in the link. The installer is
//! downloaded only after its address is checked, and only if its Tauri updater signature matches the
//! public key this copy was built with (`TAURI_SIGNING_PUBLIC_KEY`). The installer is then fetched
//! again through `fuwa_core::release`, which keeps it only when `SHA256SUMS.txt.minisig` matches
//! the checksum file and the file matches that checksum. A copy built without the Tauri key never
//! contacts GitHub. The minisign public key is `release.pub`, set at startup.

use serde::Serialize;

/// The only manifest this app will fetch. GitHub serves it from the latest release of this repo.
pub const MANIFEST: &str = "https://github.com/Novuchuu/fuwa-focus/releases/latest/download/latest.json";

/// The public half of the updater key, compiled in when the release build set `TAURI_SIGNING_PUBLIC_KEY`.
/// Empty when that variable was unset: the app then refuses to check, instead of trusting an unsigned file.
pub fn pubkey() -> Option<&'static str> {
    let key = option_env!("TAURI_SIGNING_PUBLIC_KEY").unwrap_or("").trim();
    if key.is_empty() { None } else { Some(key) }
}

fn version_token(v: &str) -> bool {
    let mut chars = v.chars();
    match chars.next() {
        Some(c) if c.is_ascii_digit() => {}
        _ => return false,
    }
    !v.is_empty() && v.len() <= 32 && v.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
}

/// The installer URL inside `latest.json` may only be this repo's Windows setup on GitHub Releases.
pub fn allowed_installer_url(raw: &str) -> bool {
    let Some(rest) = raw.strip_prefix("https://github.com/Novuchuu/fuwa-focus/releases/download/") else {
        return false;
    };
    if rest.chars().any(|c| c.is_whitespace() || matches!(c, '?' | '#' | '\\' | '@' | '%')) {
        return false;
    }
    let Some((tag, name)) = rest.split_once('/') else { return false };
    if name.contains('/') {
        return false;
    }
    let Some(ver) = tag.strip_prefix('v') else { return false };
    version_token(ver) && name == format!("fuwa-focus-{ver}-setup.exe")
}

fn plain_notes(notes: &str) -> String {
    let mut out = String::new();
    for ch in notes.chars() {
        if out.len() >= 600 {
            break;
        }
        if ch == '\n' || ch == '\t' || ch >= ' ' {
            out.push(ch);
        }
    }
    out.trim().to_string()
}

/// What Settings shows after a check. The download address stays here; the page cannot choose one.
#[derive(Serialize)]
pub struct ReleaseOffer {
    pub version: String,
    pub notes: String,
}

fn no_key() -> String {
    "This copy was built without an update key, so it can't check a signature. Nothing was downloaded.".into()
}

fn not_windows() -> String {
    "GitHub updates are only in the Windows app.".into()
}

#[cfg(all(desktop, feature = "self-update"))]
fn human_update_error(err: tauri_plugin_updater::Error) -> String {
    let lower = err.to_string().to_ascii_lowercase();
    if lower.contains("signature") || lower.contains("signed") || lower.contains("public key") || lower.contains("pubkey") {
        "The download's signature didn't match this app's update key. It was not installed.".into()
    } else {
        "Couldn't reach this app's GitHub releases. Check the connection and try again.".into()
    }
}

#[cfg(all(desktop, feature = "self-update"))]
async fn fetch(app: &tauri::AppHandle) -> Result<Option<tauri_plugin_updater::Update>, String> {
    use tauri_plugin_updater::UpdaterExt;

    if !cfg!(windows) {
        return Err(not_windows());
    }
    if !fuwa_core::release::pubkey_is_set() {
        return Err("This copy has no release key, so it won't download an update.".into());
    }
    let Some(key) = pubkey() else { return Err(no_key()) };
    let manifest: url::Url = MANIFEST
        .parse()
        .map_err(|_| "The update address is not a secure link.".to_string())?;
    let updater = app
        .updater_builder()
        .pubkey(key)
        .clear_headers()
        .timeout(std::time::Duration::from_secs(20))
        .endpoints(vec![manifest])
        .map_err(|_| "The update address is not a secure link.".to_string())?
        .build()
        .map_err(|_| "Updates aren't available in this copy.".to_string())?;
    let update = updater.check().await.map_err(human_update_error)?;
    if let Some(ref found) = update {
        if !allowed_installer_url(found.download_url.as_str()) {
            return Err("That file is not one of this app's GitHub releases, so it was not downloaded.".into());
        }
    }
    Ok(update)
}

#[cfg(all(desktop, feature = "self-update"))]
fn offer_from(update: &tauri_plugin_updater::Update) -> Result<ReleaseOffer, String> {
    let version = update.version.trim();
    if !version_token(version) {
        return Err("That release didn't look right, so nothing was downloaded.".into());
    }
    Ok(ReleaseOffer {
        version: version.to_string(),
        notes: plain_notes(update.body.as_deref().unwrap_or("")),
    })
}

/// Look at the latest release. `Ok(None)` means this copy is already current. Does not download the installer.
#[cfg(all(desktop, feature = "self-update"))]
pub async fn check(app: tauri::AppHandle) -> Result<Option<ReleaseOffer>, String> {
    Ok(fetch(&app).await?.as_ref().map(offer_from).transpose()?)
}

#[cfg(all(desktop, not(feature = "self-update")))]
pub async fn check(_app: tauri::AppHandle) -> Result<Option<ReleaseOffer>, String> {
    Err(not_windows())
}

#[cfg(all(desktop, feature = "self-update"))]
fn human_core_error(err: String) -> String {
    let lower = err.to_ascii_lowercase();
    if lower.contains("signature")
        || lower.contains("key")
        || lower.contains("checksum")
        || lower.contains("sha256")
        || lower.contains("minisign")
    {
        "The download's signature didn't match this app's update key. It was not installed.".into()
    } else if lower.contains("newer") {
        "You're already on the latest version.".into()
    } else {
        "Couldn't reach this app's GitHub releases. Check the connection and try again.".into()
    }
}

/// Download the installer named by a fresh check. `latest.json` has to match the Tauri updater key,
/// and `SHA256SUMS.txt.minisig` has to match the release key, before the installer is opened.
/// On success this closes the app so the installer can replace it.
#[cfg(all(desktop, feature = "self-update"))]
pub async fn install(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;
    let Some(update) = fetch(&app).await? else {
        return Err("You're already on the latest version.".into());
    };
    let offer = offer_from(&update)?;
    let version = offer.version;
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("sync");
    let fetch_dir = dir.clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        fuwa_core::release::fetch(&fetch_dir, fuwa_core::release::FetchMode::Install { version })
    })
    .await
    .map_err(|_| "Couldn't reach this app's GitHub releases. Check the connection and try again.".to_string())?
    .map_err(human_core_error)?;
    fuwa_core::release::launch(&dir, &path).map_err(human_core_error)?;
    app.exit(0);
    Ok(())
}

#[cfg(all(desktop, not(feature = "self-update")))]
pub async fn install(_app: tauri::AppHandle) -> Result<(), String> {
    Err(not_windows())
}

#[cfg(not(desktop))]
pub async fn check(_app: tauri::AppHandle) -> Result<Option<ReleaseOffer>, String> {
    Err(not_windows())
}

#[cfg(not(desktop))]
pub async fn install(_app: tauri::AppHandle) -> Result<(), String> {
    Err(not_windows())
}

#[cfg(all(desktop, feature = "self-update"))]
pub fn plugin<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R, tauri_plugin_updater::Config> {
    let mut plugin = tauri_plugin_updater::Builder::new();
    if let Some(key) = pubkey() {
        plugin = plugin.pubkey(key);
    }
    plugin.build()
}

#[cfg(test)]
mod tests {
    use super::{MANIFEST, allowed_installer_url, version_token};

    #[test]
    fn manifest_is_this_repos_latest_release() {
        assert_eq!(
            MANIFEST,
            "https://github.com/Novuchuu/fuwa-focus/releases/latest/download/latest.json"
        );
        assert!(!MANIFEST.contains('?'));
    }

    #[test]
    fn accepts_the_published_setup_name() {
        assert!(allowed_installer_url(
            "https://github.com/Novuchuu/fuwa-focus/releases/download/v0.9.0/fuwa-focus-0.9.0-setup.exe"
        ));
        assert!(allowed_installer_url(
            "https://github.com/Novuchuu/fuwa-focus/releases/download/v0.9.0-rc.1/fuwa-focus-0.9.0-rc.1-setup.exe"
        ));
    }

    #[test]
    fn rejects_anything_that_is_not_this_repos_setup() {
        let no = [
            "http://github.com/Novuchuu/fuwa-focus/releases/download/v0.9.0/fuwa-focus-0.9.0-setup.exe",
            "https://github.com/Novuchuu/fuwa-focus/releases/download/v0.9.0/fuwa-focus-0.9.0-setup.exe?x=1",
            "https://github.com/other/fuwa-focus/releases/download/v0.9.0/fuwa-focus-0.9.0-setup.exe",
            "https://github.com/Novuchuu/fuwa-focus/releases/download/v0.9.0/fuwa-focus-0.9.1-setup.exe",
            "https://github.com/Novuchuu/fuwa-focus/releases/download/0.9.0/fuwa-focus-0.9.0-setup.exe",
            "https://objects.githubusercontent.com/Novuchuu/fuwa-focus/releases/download/v0.9.0/fuwa-focus-0.9.0-setup.exe",
            "https://github.com/Novuchuu/fuwa-focus/releases/latest/download/fuwa-focus-0.9.0-setup.exe",
            "https://evil.example/fuwa-focus-0.9.0-setup.exe",
            "https://github.com/Novuchuu/fuwa-focus/releases/download/v0.9.0/fuwa-focus-0.9.0-setup.exe/extra",
            "https://user@github.com/Novuchuu/fuwa-focus/releases/download/v0.9.0/fuwa-focus-0.9.0-setup.exe",
        ];
        for url in no {
            assert!(!allowed_installer_url(url), "{url}");
        }
    }

    #[test]
    fn a_checksum_signed_by_a_different_key_is_refused() {
        let key = include_str!("../release.pub");
        assert_eq!(
            key,
            "untrusted comment: minisign public key 3708C89C8B70D38D\nRWSN03CLnMgIN8rq+RsYDunRnAH0lh1MSnABtFNEhzHP6xBbLqarR0lw\n"
        );
        fuwa_core::release::clear_pubkey();
        fuwa_core::release::set_pubkey(key).expect("release.pub");
        let slug = fuwa_core::app().slug;
        let version = "9.9.9";
        let name = format!("{slug}-{version}-setup.exe");
        let sums = format!("{}  {name}\n", "ab".repeat(32));
        // A well-formed minisign blob whose key id is not release.pub.
        let sig = "\
untrusted comment: signature from minisign secret key
RUQRERERERERESIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiI=
trusted comment: timestamp:1\tfile:SHA256SUMS.txt
MzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMw==
";
        let root = std::env::temp_dir().join(format!("fuwa-focus-other-key-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let sync = root.join("sync");
        std::fs::create_dir_all(&sync).unwrap();
        let tmp = root.join("setup.part");
        std::fs::write(&tmp, b"not-the-installer").unwrap();
        let err = fuwa_core::release::accept_installer(&sync, version, &sums, sig, &tmp, fuwa_core::release::VersionRule::NewerThanThisApp)
            .unwrap_err();
        assert!(err.contains("different key"), "{err}");
        assert!(!sync.join("releases").join(version).join(&name).exists());
        fuwa_core::release::clear_pubkey();
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn version_token_stays_short_and_plain() {
        assert!(version_token("0.9.0"));
        assert!(!version_token(""));
        assert!(!version_token("v0.9.0"));
        assert!(!version_token(".9.0"));
        assert!(!version_token("0.9.0/../x"));
    }
}
