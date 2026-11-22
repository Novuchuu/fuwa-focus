//! Small Windows-only helpers about other programs' windows: which program is in front, and bringing a
//! program's window to the front. Only program file names are read: never window titles' text, web addresses
//! or anything typed.

#[cfg(windows)]
mod win {
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM};
    use windows::Win32::System::Threading::{
        OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetForegroundWindow, GetWindowTextLengthW, GetWindowThreadProcessId, IsIconic, IsWindowVisible, SW_RESTORE,
        SetForegroundWindow, ShowWindow,
    };
    use windows::core::{BOOL, PWSTR};

    /// File name without ".exe" of the program that owns a window, e.g. "chrome".
    fn stem_of(hwnd: HWND) -> Option<String> {
        unsafe {
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid == 0 {
                return None;
            }
            let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let mut buf = [0u16; 512];
            let mut len = buf.len() as u32;
            let read = QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len);
            let _ = CloseHandle(process);
            read.ok()?;
            let path = String::from_utf16_lossy(&buf[..len as usize]);
            std::path::Path::new(&path)
                .file_stem()
                .map(|s| s.to_string_lossy().chars().take(60).collect())
        }
    }

    pub fn front_app_name() -> Option<String> {
        let hwnd = unsafe { GetForegroundWindow() };
        if hwnd.0.is_null() {
            return None;
        }
        stem_of(hwnd)
    }

    struct Search {
        stem: String,
        found: Option<HWND>,
    }

    unsafe extern "system" fn visit(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let search = unsafe { &mut *(lparam.0 as *mut Search) };
        let candidate = unsafe { IsWindowVisible(hwnd).as_bool() && GetWindowTextLengthW(hwnd) > 0 };
        if candidate && stem_of(hwnd).is_some_and(|s| s.eq_ignore_ascii_case(&search.stem)) {
            search.found = Some(hwnd);
            return BOOL(0);
        }
        BOOL(1)
    }

    /// Bring the most recently used window of a program (by file name without ".exe") to the front.
    pub fn focus_app(stem: &str) -> bool {
        let mut search = Search {
            stem: stem.to_string(),
            found: None,
        };
        unsafe {
            /* EnumWindows reports an error when the callback stops it early, which is exactly the success case. */
            let _ = EnumWindows(Some(visit), LPARAM(&mut search as *mut Search as isize));
            let Some(hwnd) = search.found else { return false };
            if IsIconic(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_RESTORE);
            }
            SetForegroundWindow(hwnd).as_bool()
        }
    }
}

#[cfg(windows)]
pub use win::{focus_app, front_app_name};

#[cfg(not(windows))]
pub fn front_app_name() -> Option<String> {
    None
}

#[cfg(not(windows))]
pub fn focus_app(_stem: &str) -> bool {
    false
}
