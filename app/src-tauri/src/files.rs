//! Saving a file the person asked for: a shared companion or sound (.fuwa), a full backup (.json), or notes
//! exported as Markdown, plain text or Org (.md, .txt, .org).
//! It goes into their Downloads folder, under a name this module checks, and never over an existing file.
//! Only the last saved file can be shown in the file manager, so the page cannot ask to open any other path.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// The largest file the page may hand over: a companion with long voice clips, or a backup with sounds.
pub const MAX_BYTES: usize = 160_000_000;

static LAST: Mutex<Option<PathBuf>> = Mutex::new(None);

/// The only kinds of file the page may save.
const ENDINGS: [&str; 5] = [".fuwa", ".json", ".md", ".txt", ".org"];

/// A plain file name: letters, digits, spaces, dots, dashes and underscores, ending in one of `ENDINGS`.
/// Anything else is refused rather than cleaned, so a strange name is a bug to fix, not a file to write.
pub fn safe_name(name: &str) -> Option<&str> {
    let ok_chars = name.chars().all(|c| c.is_alphanumeric() || " ._-()".contains(c));
    let ok_end = ENDINGS.iter().any(|e| name.ends_with(e));
    let ok = !name.is_empty() && name.len() <= 90 && ok_chars && ok_end && !name.starts_with('.') && !name.contains("..");
    ok.then_some(name)
}

/// `dir/name`, or `dir/stem (2).ext` and so on if that name is taken.
fn free_path(dir: &Path, name: &str) -> PathBuf {
    let first = dir.join(name);
    if !first.exists() {
        return first;
    }
    let (stem, ext) = name.rsplit_once('.').unwrap_or((name, ""));
    (2..1000)
        .map(|n| dir.join(format!("{stem} ({n}).{ext}")))
        .find(|p| !p.exists())
        .unwrap_or(first)
}

/// Write the file into `dir` (the Downloads folder) and return where it went.
pub fn save(dir: &Path, name: &str, data: &str) -> Result<PathBuf, String> {
    let name = safe_name(name).ok_or("not a file name this app writes")?;
    if data.is_empty() || data.len() > MAX_BYTES {
        return Err("file is empty or too large".into());
    }
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let path = free_path(dir, name);
    std::fs::write(&path, data).map_err(|e| e.to_string())?;
    if let Ok(mut last) = LAST.lock() {
        *last = Some(path.clone());
    }
    Ok(path)
}

/// Show the last saved file, selected, in File Explorer.
pub fn show_last() -> bool {
    let Some(path) = LAST.lock().ok().and_then(|l| l.clone()) else { return false };
    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe").arg("/select,").arg(&path).spawn().is_ok()
    }
    #[cfg(all(unix, not(target_os = "android")))]
    {
        std::process::Command::new("xdg-open").arg(&path).spawn().is_ok()
    }
    #[cfg(not(any(windows, all(unix, not(target_os = "android")))))]
    {
        let _ = path;
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names() {
        assert!(safe_name("kiri.fuwa").is_some());
        assert!(safe_name("Fuwa Focus backup 2026-11-19.json").is_some());
        for ok in ["fuwa-notes-piano-2026-11-20.md", "fuwa-notes-all-2026-11-20.txt", "fuwa-notes-school.org"] {
            assert!(safe_name(ok).is_some(), "{ok}");
        }
        for bad in ["", "x.exe", "../kiri.fuwa", "a/b.fuwa", "a\\b.fuwa", ".fuwa", "kiri..fuwa", "con:.fuwa", "notes.md.exe", "x.html"] {
            assert!(safe_name(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn never_overwrites() {
        let dir = std::env::temp_dir().join(format!("fuwa-files-test-{}", std::process::id()));
        let a = save(&dir, "kiri.fuwa", "one").unwrap();
        let b = save(&dir, "kiri.fuwa", "two").unwrap();
        assert_ne!(a, b);
        assert_eq!(std::fs::read_to_string(&a).unwrap(), "one");
        assert!(b.ends_with("kiri (2).fuwa"));
        assert!(save(&dir, "../x.fuwa", "x").is_err());
        assert!(save(&dir, "empty.fuwa", "").is_err());
        let _ = std::fs::remove_dir_all(dir);
    }
}
