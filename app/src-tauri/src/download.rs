//! "Add a sound from a link": the app downloads one audio file the person pasted a link to.
//!
//! The page can't do this itself (other sites don't allow it), so it happens here, carefully:
//! - only https:// links, and only to ordinary internet addresses (no local network, no localhost);
//! - first a quick look (`probe`) so the person sees the size before anything downloads; there is no size cap,
//!   the person decides;
//! - the download streams into the app's own cache folder, can be cancelled, and reports progress;
//! - the page then checks the file by actually playing it before keeping it (mine.svelte.ts checkAudio).
//! Nothing here runs unless the person asks for that one link.

use std::io::{Read, Write};
use std::net::{IpAddr, ToSocketAddrs};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

static CANCEL: AtomicBool = AtomicBool::new(false);
const PART: &str = "sound-download.part";

#[derive(serde::Serialize, Clone, Debug, PartialEq)]
pub struct Probe {
    /// Bytes, when the site says.
    pub size: Option<u64>,
    /// What the site says the file is, e.g. "audio/mpeg".
    pub kind: String,
    /// A name from the link, e.g. "creek-kyoto.mp3".
    pub name: String,
    /// The site's name, to show ("freesound.org").
    pub host: String,
}

/// The parts of a link we accept: https, a host name, and no user name or password in it.
pub fn check_link(url: &str) -> Result<(String, String), String> {
    let rest = url.trim().strip_prefix("https://").ok_or("Only secure links (https://) work.")?;
    let host_port = rest.split(['/', '?', '#']).next().unwrap_or("");
    if host_port.is_empty() || host_port.contains('@') {
        return Err("That doesn't look like a link to a file.".into());
    }
    let host = host_port.rsplit_once(':').map_or(host_port, |(h, p)| if p.chars().all(|c| c.is_ascii_digit()) { h } else { host_port });
    let host = host.trim_start_matches('[').trim_end_matches(']').to_ascii_lowercase();
    if host.is_empty() || host == "localhost" || host.ends_with(".local") || host.ends_with(".localhost") {
        return Err("That link points at this device or a local network.".into());
    }
    let name = rest
        .split(['?', '#'])
        .next()
        .and_then(|p| p.rsplit('/').next())
        .filter(|n| !n.is_empty() && !n.contains(':'))
        .unwrap_or("sound")
        .chars()
        .take(80)
        .collect();
    Ok((host, name))
}

/// Refuse addresses on this device or the local network, so a link can't be used to reach them.
fn public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => !(v.is_private() || v.is_loopback() || v.is_link_local() || v.is_unspecified() || v.is_broadcast() || v.octets()[0] == 100 && (64..128).contains(&v.octets()[1])),
        IpAddr::V6(v) => !(v.is_loopback() || v.is_unspecified() || (v.segments()[0] & 0xfe00) == 0xfc00 || (v.segments()[0] & 0xffc0) == 0xfe80),
    }
}

fn resolve_ok(host: &str) -> Result<(), String> {
    let addrs: Vec<_> = (host, 443).to_socket_addrs().map_err(|_| "Couldn't find that site. Check the link and your connection.".to_string())?.collect();
    if addrs.is_empty() || !addrs.iter().all(|a| public(a.ip())) {
        return Err("That link points at this device or a local network.".into());
    }
    Ok(())
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        /* Every address a name resolves to is checked here, including after redirects, so a link (or a site it
           redirects to) can never reach this device or the local network. */
        .resolver(|addr: &str| -> std::io::Result<Vec<std::net::SocketAddr>> {
            let all: Vec<_> = addr.to_socket_addrs()?.filter(|a| public(a.ip())).collect();
            if all.is_empty() {
                return Err(std::io::Error::new(std::io::ErrorKind::PermissionDenied, "not a public address"));
            }
            Ok(all)
        })
        .timeout_connect(Duration::from_secs(15))
        .timeout_read(Duration::from_secs(30))
        .redirects(5)
        .https_only(true)
        .user_agent("FuwaFocus/0.1 (adds one sound the person asked for)")
        .build()
}

fn friendly(e: ureq::Error) -> String {
    match e {
        ureq::Error::Status(404, _) => "That file isn't there any more (404).".into(),
        ureq::Error::Status(code, _) => format!("The site said no ({code})."),
        ureq::Error::Transport(_) => "Couldn't reach that site. Check the link and your connection.".into(),
    }
}

/// Look before downloading: how big, what kind, what name.
pub fn probe(url: &str) -> Result<Probe, String> {
    let (host, name) = check_link(url)?;
    resolve_ok(&host)?;
    let ag = agent();
    /* Some sites don't answer HEAD; a GET that is dropped straight after the headers works everywhere. */
    let res = match ag.head(url.trim()).call() {
        Ok(r) => r,
        Err(_) => ag.get(url.trim()).call().map_err(friendly)?,
    };
    let kind = res.content_type().to_ascii_lowercase();
    if kind.starts_with("text/html") {
        return Err("That's a web page, not a sound file. Links to YouTube, Spotify or SoundCloud pages can't be downloaded; look for a link that ends in .mp3 or similar.".into());
    }
    let size = res.header("Content-Length").and_then(|v| v.trim().parse::<u64>().ok());
    Ok(Probe { size, kind, name, host })
}

/// Stop a download in progress.
pub fn cancel() {
    CANCEL.store(true, Ordering::SeqCst);
}

/// Download into `dir`, calling `progress(got, total)` now and then. Returns the file's path.
pub fn fetch(dir: &Path, url: &str, mut progress: impl FnMut(u64, Option<u64>)) -> Result<PathBuf, String> {
    let (host, _) = check_link(url)?;
    resolve_ok(&host)?;
    CANCEL.store(false, Ordering::SeqCst);
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let path = dir.join(PART);
    let res = agent().get(url.trim()).call().map_err(friendly)?;
    if res.content_type().to_ascii_lowercase().starts_with("text/html") {
        return Err("That's a web page, not a sound file.".into());
    }
    let total = res.header("Content-Length").and_then(|v| v.trim().parse::<u64>().ok());
    let mut reader = res.into_reader();
    let mut out = std::fs::File::create(&path).map_err(|e| e.to_string())?;
    let mut buf = vec![0u8; 64 * 1024];
    let mut got: u64 = 0;
    let mut last = 0u64;
    loop {
        if CANCEL.load(Ordering::SeqCst) {
            drop(out);
            let _ = std::fs::remove_file(&path);
            return Err("cancelled".into());
        }
        let n = match reader.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => n,
            Err(_) => {
                drop(out);
                let _ = std::fs::remove_file(&path);
                return Err("The download stopped. Check your connection and try again; nothing was added.".into());
            }
        };
        if let Err(e) = out.write_all(&buf[..n]) {
            drop(out);
            let _ = std::fs::remove_file(&path);
            return Err(format!("Couldn't save it: {e}. Is the device full?"));
        }
        got += n as u64;
        if got - last >= 256 * 1024 {
            last = got;
            progress(got, total);
        }
    }
    out.sync_all().map_err(|e| e.to_string())?;
    progress(got, total);
    if got == 0 {
        let _ = std::fs::remove_file(&path);
        return Err("That link gave an empty file.".into());
    }
    Ok(path)
}

/// The downloaded bytes, once, then the file is removed.
pub fn take(dir: &Path) -> Result<Vec<u8>, String> {
    let path = dir.join(PART);
    let bytes = std::fs::read(&path).map_err(|_| "Nothing downloaded.".to_string())?;
    let _ = std::fs::remove_file(&path);
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_secure_public_links() {
        assert_eq!(check_link("https://freesound.org/data/creek-kyoto.mp3?x=1").unwrap(), ("freesound.org".into(), "creek-kyoto.mp3".into()));
        assert_eq!(check_link("https://Example.com:8443/a/b.ogg").unwrap().0, "example.com");
        assert!(check_link("http://example.com/a.mp3").is_err());
        assert!(check_link("file:///etc/passwd").is_err());
        assert!(check_link("https://user:pw@example.com/a.mp3").is_err());
        assert!(check_link("https://localhost/a.mp3").is_err());
        assert!(check_link("https://printer.local/a.mp3").is_err());
        assert!(check_link("https:///a.mp3").is_err());
        assert_eq!(check_link("https://example.com/").unwrap().1, "sound");
    }

    #[test]
    fn local_addresses_are_refused() {
        for ip in ["127.0.0.1", "10.0.0.5", "192.168.1.20", "172.16.3.4", "169.254.1.1", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1"] {
            assert!(!public(ip.parse().unwrap()), "{ip}");
        }
        for ip in ["93.184.216.34", "2606:4700::6810:84e5"] {
            assert!(public(ip.parse().unwrap()), "{ip}");
        }
    }
}
