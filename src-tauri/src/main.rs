#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod workspace;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder, WindowEvent};

#[derive(Debug, Clone, Deserialize)]
struct HitRect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

#[derive(Debug, Clone, Serialize)]
struct WinBounds {
    hwnd: i64,
    title: String,
    proc_name: String,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    minimized: bool,
    maximized: bool,
    active: bool,
}

#[derive(Debug, Clone, Serialize)]
struct MonitorRect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    primary: bool,
}

#[derive(Debug, Clone, Serialize)]
struct ScreenInfo {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    scale: f64,
    monitors: Vec<MonitorRect>,
}

#[derive(Debug, Clone, Serialize)]
struct CompanionTelemetry {
    cursor_x: f64,
    cursor_y: f64,
    click_seq: u32,
    lbtn_down: bool,
    win_x: f64,
    win_y: f64,
    typing_active: bool,
    fullscreen_active: bool,
    paused: bool,
    on_desktop: bool,
    foreground_title: String,
    screen: ScreenInfo,
}

struct CompanionState {
    backend: Arc<Mutex<Option<Child>>>,
    hit_rects: Arc<Mutex<Vec<HitRect>>>,
    dragging: Arc<AtomicBool>,
    focusable: Arc<AtomicBool>,
    pause_fullscreen: Arc<AtomicBool>,
    always_on_top: Arc<AtomicBool>,
    fullscreen_active: Arc<AtomicBool>,
    setup_active: Arc<AtomicBool>,
    last_typing_ms: Arc<AtomicU64>,
    click_seq: Arc<AtomicU32>,
    lbtn_down: Arc<AtomicBool>,
    epoch: Instant,
}

#[cfg(windows)]
mod win32 {
    use super::WinBounds;
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;

    #[repr(C)]
    #[derive(Clone, Copy)]
    pub struct POINT {
        pub x: i32,
        pub y: i32,
    }

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    pub struct RECT {
        pub left: i32,
        pub top: i32,
        pub right: i32,
        pub bottom: i32,
    }

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    pub struct MONITORINFO {
        pub cb_size: u32,
        pub rc_monitor: RECT,
        pub rc_work: RECT,
        pub dw_flags: u32,
    }

    pub const GWL_EXSTYLE: i32 = -20;
    pub const WS_EX_LAYERED: isize = 0x00080000;
    pub const WS_EX_TRANSPARENT: isize = 0x00000020;
    pub const WS_EX_TOOLWINDOW: isize = 0x00000080;
    pub const WS_EX_APPWINDOW: isize = 0x00040000;
    pub const WS_EX_NOACTIVATE: isize = 0x08000000;
    pub const HWND_TOPMOST: isize = -1;
    pub const HWND_NOTOPMOST: isize = -2;
    pub const SWP_NOSIZE: u32 = 0x0001;
    pub const SWP_NOMOVE: u32 = 0x0002;
    pub const SWP_NOZORDER: u32 = 0x0004;
    pub const SWP_NOACTIVATE: u32 = 0x0010;
    pub const SWP_FRAMECHANGED: u32 = 0x0020;
    pub const SW_HIDE: i32 = 0;
    pub const SW_SHOWNOACTIVATE: i32 = 4;
    pub const MONITOR_DEFAULTTONEAREST: u32 = 2;
    pub const DWMWA_EXTENDED_FRAME_BOUNDS: u32 = 9;
    pub const DWMWA_CLOAKED: u32 = 14;
    pub const QUNS_BUSY: i32 = 2;
    pub const QUNS_RUNNING_D3D_FULL_SCREEN: i32 = 3;
    pub const QUNS_PRESENTATION_MODE: i32 = 4;

    extern "system" {
        pub fn GetCursorPos(lp_point: *mut POINT) -> i32;
        pub fn GetAsyncKeyState(v_key: i32) -> i16;
        pub fn GetWindowRect(hwnd: isize, lp_rect: *mut RECT) -> i32;
        pub fn GetWindowLongPtrW(hwnd: isize, n_index: i32) -> isize;
        pub fn SetWindowLongPtrW(hwnd: isize, n_index: i32, dw_new_long: isize) -> isize;
        pub fn SetWindowPos(
            hwnd: isize,
            insert_after: isize,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            flags: u32,
        ) -> i32;
        pub fn ShowWindow(hwnd: isize, n_cmd_show: i32) -> i32;
        pub fn EnumWindows(cb: extern "system" fn(isize, isize) -> i32, lparam: isize) -> i32;
        pub fn IsWindowVisible(hwnd: isize) -> i32;
        pub fn IsIconic(hwnd: isize) -> i32;
        pub fn IsZoomed(hwnd: isize) -> i32;
        pub fn GetWindowTextLengthW(hwnd: isize) -> i32;
        pub fn GetWindowTextW(hwnd: isize, lp_str: *mut u16, n_max: i32) -> i32;
        pub fn GetClassNameW(hwnd: isize, lp_class_name: *mut u16, n_max_count: i32) -> i32;
        pub fn GetForegroundWindow() -> isize;
        pub fn GetWindowThreadProcessId(hwnd: isize, pid: *mut u32) -> u32;
        pub fn MonitorFromWindow(hwnd: isize, dw_flags: u32) -> isize;
        pub fn GetMonitorInfoW(h_monitor: isize, lpmi: *mut MONITORINFO) -> i32;
        pub fn DwmGetWindowAttribute(
            hwnd: isize,
            attr: u32,
            val: *mut core::ffi::c_void,
            size: u32,
        ) -> i32;
    }

    #[link(name = "shell32")]
    extern "system" {
        pub fn SHQueryUserNotificationState(pquns: *mut i32) -> i32;
    }

    pub fn get_window_title(hwnd: isize) -> String {
        unsafe {
            let len = GetWindowTextLengthW(hwnd);
            if len <= 0 {
                return String::new();
            }
            let mut buf = vec![0u16; (len + 1) as usize];
            let read = GetWindowTextW(hwnd, buf.as_mut_ptr(), len + 1);
            if read <= 0 {
                return String::new();
            }
            OsString::from_wide(&buf[..read as usize])
                .to_string_lossy()
                .trim()
                .to_string()
        }
    }

    pub fn get_window_class(hwnd: isize) -> String {
        unsafe {
            let mut buf = [0u16; 128];
            let read = GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
            if read <= 0 {
                return String::new();
            }
            OsString::from_wide(&buf[..read as usize])
                .to_string_lossy()
                .trim()
                .to_string()
        }
    }

    pub fn get_visual_rect(hwnd: isize) -> RECT {
        unsafe {
            let mut ext = RECT::default();
            let hr = DwmGetWindowAttribute(
                hwnd,
                DWMWA_EXTENDED_FRAME_BOUNDS,
                (&mut ext as *mut RECT).cast(),
                std::mem::size_of::<RECT>() as u32,
            );
            if hr == 0 && ext.right > ext.left && ext.bottom > ext.top {
                return ext;
            }
            let mut r = RECT::default();
            let _ = GetWindowRect(hwnd, &mut r);
            r
        }
    }

    /// Always forces WS_EX_TOOLWINDOW and strips WS_EX_APPWINDOW so Chibi NEVER shows on the taskbar or Alt+Tab!
    pub fn apply_click_through(hwnd: isize, ignore: bool, no_activate: bool, topmost: bool) {
        unsafe {
            let mut ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            ex |= WS_EX_LAYERED | WS_EX_TOOLWINDOW;
            ex &= !WS_EX_APPWINDOW;
            if ignore {
                ex |= WS_EX_TRANSPARENT;
            } else {
                ex &= !WS_EX_TRANSPARENT;
            }
            if no_activate {
                ex |= WS_EX_NOACTIVATE;
            } else {
                ex &= !WS_EX_NOACTIVATE;
            }
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex);
            let insert_after = if topmost { HWND_TOPMOST } else { HWND_NOTOPMOST };
            SetWindowPos(
                hwnd,
                insert_after,
                0,
                0,
                0,
                0,
                SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }

    pub fn ensure_topmost(hwnd: isize, topmost: bool) {
        unsafe {
            SetWindowPos(
                hwnd,
                if topmost { HWND_TOPMOST } else { HWND_NOTOPMOST },
                0,
                0,
                0,
                0,
                SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE,
            );
        }
    }

    pub fn is_fullscreen_active(self_pid: u32) -> (bool, String) {
        unsafe {
            let fg = GetForegroundWindow();
            if fg == 0 {
                return (false, String::new());
            }
            let mut fg_pid: u32 = 0;
            GetWindowThreadProcessId(fg, &mut fg_pid);
            let fg_title = get_window_title(fg);
            if fg_pid == self_pid {
                return (false, fg_title);
            }
            let cls = get_window_class(fg);
            if matches!(
                cls.as_str(),
                "Progman"
                    | "WorkerW"
                    | "Shell_TrayWnd"
                    | "Shell_SecondaryTrayWnd"
                    | "NotifyIconOverflowWindow"
                    | "Windows.UI.Core.CoreWindow"
            ) {
                return (false, fg_title);
            }
            if IsWindowVisible(fg) == 0 || IsIconic(fg) != 0 {
                return (false, fg_title);
            }

            let mut state: i32 = 0;
            if SHQueryUserNotificationState(&mut state) == 0 {
                if state == QUNS_RUNNING_D3D_FULL_SCREEN || state == QUNS_PRESENTATION_MODE {
                    return (true, fg_title);
                }
            }

            let mut r = RECT::default();
            if GetWindowRect(fg, &mut r) == 0 {
                return (false, fg_title);
            }
            let mon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
            if mon == 0 {
                return (false, fg_title);
            }
            let mut mi = MONITORINFO {
                cb_size: std::mem::size_of::<MONITORINFO>() as u32,
                ..MONITORINFO::default()
            };
            if GetMonitorInfoW(mon, &mut mi) == 0 {
                return (false, fg_title);
            }
            let covers_full_monitor = r.left <= mi.rc_monitor.left + 2
                && r.top <= mi.rc_monitor.top + 2
                && r.right >= mi.rc_monitor.right - 2
                && r.bottom >= mi.rc_monitor.bottom - 2;

            if covers_full_monitor {
                return (true, fg_title);
            }
            if state == QUNS_BUSY && r.right - r.left >= (mi.rc_work.right - mi.rc_work.left) - 4 {
                let ext = get_visual_rect(fg);
                if ext.left <= mi.rc_monitor.left + 2
                    && ext.top <= mi.rc_monitor.top + 2
                    && ext.right >= mi.rc_monitor.right - 2
                    && ext.bottom >= mi.rc_monitor.bottom - 2
                {
                    return (true, fg_title);
                }
            }
            (false, fg_title)
        }
    }

    pub fn sample_typing_keys(prev: &mut [bool; 256]) -> bool {
        let mut typed = false;
        let ranges: &[(i32, i32)] = &[
            (0x08, 0x08),
            (0x0D, 0x0D),
            (0x20, 0x20),
            (0x30, 0x39),
            (0x41, 0x5A),
            (0x60, 0x6F),
            (0xBA, 0xC0),
            (0xDB, 0xDF),
        ];
        unsafe {
            for &(lo, hi) in ranges {
                for vk in lo..=hi {
                    let down = (GetAsyncKeyState(vk) as u16 & 0x8000) != 0;
                    let idx = vk as usize;
                    if down && !prev[idx] {
                        typed = true;
                    }
                    prev[idx] = down;
                }
            }
        }
        typed
    }

    struct EnumCtx {
        list: Vec<WinBounds>,
        fg: isize,
        self_pid: u32,
        scale: f64,
        occluded_monitors: Vec<isize>,
    }

    extern "system" fn enum_cb(hwnd: isize, lparam: isize) -> i32 {
        unsafe {
            let ctx = &mut *(lparam as *mut EnumCtx);
            if IsWindowVisible(hwnd) == 0 {
                return 1;
            }
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            if (ex & WS_EX_TOOLWINDOW) != 0 {
                return 1;
            }
            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, &mut pid);
            if pid == ctx.self_pid {
                return 1;
            }
            let mut cloaked: i32 = 0;
            let _ = DwmGetWindowAttribute(
                hwnd,
                DWMWA_CLOAKED,
                (&mut cloaked as *mut i32).cast(),
                4,
            );
            if cloaked != 0 {
                return 1;
            }
            let title = get_window_title(hwnd);
            if title.is_empty() {
                return 1;
            }
            let tl = title.to_lowercase();
            if title == "Program Manager"
                || title == "Windows Input Experience"
                || title == "Microsoft Text Input Application"
                || title == "Settings"
                || title == "Nahimic"
                || tl.contains("nvidia geforce overlay")
                || title == "Chibi"
                || title.starts_with("Chibi ")
                || title == "KIRA Companion"
                || title.starts_with("KIRA Companion ")
            {
                return 1;
            }
            let minimized = IsIconic(hwnd) != 0;
            let maximized = IsZoomed(hwnd) != 0;
            let r = get_visual_rect(hwnd);
            let mon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
            if !minimized && mon != 0 && ctx.occluded_monitors.contains(&mon) {
                return 1;
            }
            let w = (r.right - r.left).max(0) as f64 / ctx.scale;
            let h = (r.bottom - r.top).max(0) as f64 / ctx.scale;
            if !minimized && (w < 160.0 || h < 100.0) {
                return 1;
            }
            if !minimized && maximized && mon != 0 && !ctx.occluded_monitors.contains(&mon) {
                ctx.occluded_monitors.push(mon);
            }
            ctx.list.push(WinBounds {
                hwnd: hwnd as i64,
                title,
                proc_name: String::new(),
                x: r.left as f64 / ctx.scale,
                y: r.top as f64 / ctx.scale,
                w,
                h,
                minimized,
                maximized,
                active: hwnd == ctx.fg,
            });
        }
        1
    }

    pub fn is_on_desktop(self_pid: u32) -> bool {
        let fg = unsafe { GetForegroundWindow() };
        let fg_cls = if fg != 0 { get_window_class(fg) } else { String::new() };
        let desktop_fg = fg_cls == "Progman" || fg_cls == "WorkerW";
        let wins = list_windows(1.0);
        let visible_wins: Vec<&WinBounds> = wins.iter().filter(|w| !w.minimized).collect();
        if visible_wins.is_empty() {
            return true;
        }
        if visible_wins.iter().any(|w| w.maximized) {
            return false;
        }
        let _ = self_pid;
        desktop_fg
    }

    pub fn list_windows(scale: f64) -> Vec<WinBounds> {
        unsafe {
            let mut ctx = EnumCtx {
                list: Vec::new(),
                fg: GetForegroundWindow(),
                self_pid: std::process::id(),
                scale: if scale > 0.1 { scale } else { 1.0 },
                occluded_monitors: Vec::new(),
            };
            EnumWindows(enum_cb, &mut ctx as *mut EnumCtx as isize);
            ctx.list
        }
    }
}

fn data_dir_path() -> PathBuf {
    let app_data = std::env::var("APPDATA").unwrap_or_else(|_| {
        std::env::var("USERPROFILE")
            .map(|home| format!(r"{home}\AppData\Roaming"))
            .unwrap_or_else(|_| ".".to_string())
    });
    PathBuf::from(app_data).join("KIRA-Companion")
}

fn find_node_executable(app_dir: &Path) -> String {
    let bundled = app_dir.join("node.exe");
    if bundled.exists() {
        return bundled.to_string_lossy().to_string();
    }
    let bundled_app = app_dir.join("resources").join("app").join("node.exe");
    if bundled_app.exists() {
        return bundled_app.to_string_lossy().to_string();
    }
    let standard = Path::new(r"C:\Program Files\nodejs\node.exe");
    if standard.exists() {
        return standard.to_string_lossy().to_string();
    }
    "node".to_string()
}

fn start_backend_server() -> Option<Child> {
    let exe_path = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("."));
    let app_dir = exe_path.parent().unwrap_or_else(|| Path::new("."));
    let server_entry = app_dir
        .join("resources")
        .join("app")
        .join("dist")
        .join("server.cjs");
    let fallback_entry = app_dir.join("dist").join("server.cjs");
    let entry = if server_entry.exists() {
        server_entry
    } else if fallback_entry.exists() {
        fallback_entry
    } else {
        return None;
    };

    let data_dir = data_dir_path();
    let app_root = app_dir.join("resources").join("app");
    let node_bin = find_node_executable(app_dir);

    #[cfg(windows)]
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let mut cmd = Command::new(node_bin);
    cmd.current_dir(app_dir)
        .arg("--max-old-space-size=256")
        .arg(&entry)
        .env("NODE_ENV", "production")
        .env("MYRAA_LAUNCHED_BY", "chibi-tauri")
        .env("MYRAA_EXECUTABLE", &exe_path)
        .env("MYRAA_DATA_DIR", data_dir)
        .env("MYRAA_APP_ROOT", app_root)
        .env("MYRAA_PORT", "47230")
        .env("DESKTOP_AGENT_URL", "http://127.0.0.1:8768")
        .env("DESKTOP_OBSERVER_URL", "http://127.0.0.1:8769");

    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.spawn().ok()
}

fn wait_for_server(port: u16, max_seconds: u64) -> bool {
    let addr = format!("127.0.0.1:{}", port);
    for _ in 0..(max_seconds * 10) {
        if TcpStream::connect_timeout(&addr.parse().unwrap(), Duration::from_millis(100)).is_ok() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    false
}

fn http_get_local(path: &str) -> String {
    if let Ok(mut s) = TcpStream::connect_timeout(&"127.0.0.1:47230".parse().unwrap(), Duration::from_millis(500)) {
        let _ = s.set_read_timeout(Some(Duration::from_millis(1200)));
        let req = format!("GET {} HTTP/1.1\r\nHost: 127.0.0.1:47230\r\nConnection: close\r\n\r\n", path);
        if s.write_all(req.as_bytes()).is_ok() {
            let mut buf = String::new();
            let _ = s.read_to_string(&mut buf);
            return buf;
        }
    }
    String::new()
}

fn needs_first_run_setup() -> bool {
    // Check API key status first
    let cfg = http_get_local("/api/config");
    let has_key = cfg.contains("\"hasApiKey\":true") || cfg.contains("\"hasApiKey\": true");
    if !has_key {
        return true;
    }
    // Check setupComplete flag in companion/state.json (existing installs with key skip setup!)
    let state_file = data_dir_path().join("companion").join("state.json");
    if let Ok(raw) = fs::read_to_string(&state_file) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
            if let Some(done) = v.get("setupComplete").and_then(|x| x.as_bool()) {
                return !done;
            }
            // Existing user who already has an API key and old state.json -> don't force setup unless asked!
            return false;
        }
    }
    true
}

fn reg_get_auto_start() -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        if let Ok(out) = Command::new("reg.exe")
            .args([
                "query",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                "/v",
                "Chibi",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            return out.status.success();
        }
    }
    false
}

fn reg_set_auto_start(enabled: bool) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        if enabled {
            if let Ok(exe) = std::env::current_exe() {
                let val = format!("\"{}\"", exe.to_string_lossy());
                return Command::new("reg.exe")
                    .args([
                        "add",
                        r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                        "/v",
                        "Chibi",
                        "/t",
                        "REG_SZ",
                        "/d",
                        &val,
                        "/f",
                    ])
                    .creation_flags(CREATE_NO_WINDOW)
                    .status()
                    .map(|s| s.success())
                    .unwrap_or(false);
            }
        } else {
            return Command::new("reg.exe")
                .args([
                    "delete",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "Chibi",
                    "/f",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .status()
                .map(|_| true)
                .unwrap_or(false);
        }
    }
    false
}

fn kill_backend(backend: &Arc<Mutex<Option<Child>>>) {
    if let Ok(mut lock) = backend.lock() {
        if let Some(ref mut child) = *lock {
            let _ = child.kill();
        }
        *lock = None;
    }
}

fn open_setup_window(app: &tauri::AppHandle) {
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Some(w) = handle.get_webview_window("setup") {
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
            let _ = w.center();
            return;
        }
        let _ = WebviewWindowBuilder::new(
            &handle,
            "setup",
            WebviewUrl::External("http://127.0.0.1:47230/setup.html".parse().unwrap()),
        )
        .title("Welcome to Chibi")
        .inner_size(840.0, 520.0)
        .resizable(false)
        .center()
        .background_color(tauri::window::Color(11, 16, 32, 255))
        .build();
    });
}

fn open_settings_window(app: &tauri::AppHandle) {
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Some(w) = handle.get_webview_window("settings") {
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
            let _ = w.navigate(tauri::Url::parse("http://127.0.0.1:47230/settings.html").unwrap());
            return;
        }
        let _ = WebviewWindowBuilder::new(
            &handle,
            "settings",
            WebviewUrl::External("http://127.0.0.1:47230/settings.html".parse().unwrap()),
        )
        .title("Chibi Settings")
        .inner_size(820.0, 640.0)
        .min_inner_size(680.0, 500.0)
        .resizable(true)
        .background_color(tauri::window::Color(11, 16, 32, 255))
        .build();
    });
}

fn show_companion_window(app: &tauri::AppHandle, drop_in: bool) {
    if let Some(win) = app.get_webview_window("companion") {
        let _ = win.set_skip_taskbar(true);
        let _ = win.show();
        #[cfg(windows)]
        if let Ok(hwnd) = win.hwnd() {
            win32::apply_click_through(hwnd.0 as isize, false, true, true);
            unsafe {
                win32::ShowWindow(hwnd.0 as isize, win32::SW_SHOWNOACTIVATE);
            }
            win32::ensure_topmost(hwnd.0 as isize, true);
        }
        if drop_in {
            let _ = win.eval("window.__kira?.dropInFromAbove?.()");
        }
    }
}

fn screen_info_for_app(app: &tauri::AppHandle) -> ScreenInfo {
    if let Some(w) = app.get_webview_window("companion") {
        let scale = w.scale_factor().unwrap_or(1.0);
        let safe_scale = if scale > 0.1 { scale } else { 1.0 };
        let primary_wa = w.primary_monitor().ok().flatten().map(|mon| {
            let wa = mon.work_area();
            (wa.position.x, wa.position.y, wa.size.width, wa.size.height)
        });
        let mut monitors: Vec<MonitorRect> = Vec::new();
        if let Ok(avail) = w.available_monitors() {
            for mon in avail {
                let wa = mon.work_area();
                let is_primary = primary_wa
                    .map(|(px, py, _, _)| px == wa.position.x && py == wa.position.y)
                    .unwrap_or(false);
                monitors.push(MonitorRect {
                    x: wa.position.x as f64 / safe_scale,
                    y: wa.position.y as f64 / safe_scale,
                    w: wa.size.width as f64 / safe_scale,
                    h: wa.size.height as f64 / safe_scale,
                    primary: is_primary,
                });
            }
        }
        monitors.sort_by(|a, b| {
            a.x.partial_cmp(&b.x)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.y.partial_cmp(&b.y).unwrap_or(std::cmp::Ordering::Equal))
        });
        if let Some((px, py, pw, ph)) = primary_wa {
            let prim = MonitorRect {
                x: px as f64 / safe_scale,
                y: py as f64 / safe_scale,
                w: pw as f64 / safe_scale,
                h: ph as f64 / safe_scale,
                primary: true,
            };
            if monitors.is_empty() {
                monitors.push(prim.clone());
            } else if !monitors.iter().any(|m| m.primary) {
                monitors[0].primary = true;
            }
            return ScreenInfo {
                x: prim.x,
                y: prim.y,
                w: prim.w,
                h: prim.h,
                scale: safe_scale,
                monitors,
            };
        }
        if let Some(first) = monitors.first().cloned() {
            return ScreenInfo {
                x: first.x,
                y: first.y,
                w: first.w,
                h: first.h,
                scale: safe_scale,
                monitors,
            };
        }
    }
    ScreenInfo {
        x: 0.0,
        y: 0.0,
        w: 1536.0,
        h: 816.0,
        scale: 1.0,
        monitors: vec![MonitorRect {
            x: 0.0,
            y: 0.0,
            w: 1536.0,
            h: 816.0,
            primary: true,
        }],
    }
}

#[tauri::command]
fn set_hit_rects(state: tauri::State<'_, CompanionState>, rects: Vec<HitRect>) {
    if let Ok(mut lock) = state.hit_rects.lock() {
        *lock = rects;
    }
}

#[tauri::command]
fn set_dragging(state: tauri::State<'_, CompanionState>, dragging: bool) {
    state.dragging.store(dragging, Ordering::Relaxed);
}

#[tauri::command]
fn set_focusable(app: tauri::AppHandle, state: tauri::State<'_, CompanionState>, focusable: bool) {
    state.focusable.store(focusable, Ordering::Relaxed);
    if focusable {
        if let Some(w) = app.get_webview_window("companion") {
            let _ = w.set_focus();
        }
    }
}

#[tauri::command]
fn set_pause_fullscreen(state: tauri::State<'_, CompanionState>, enabled: bool) {
    state.pause_fullscreen.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
fn set_always_on_top(
    app: tauri::AppHandle,
    state: tauri::State<'_, CompanionState>,
    enabled: bool,
) {
    state.always_on_top.store(enabled, Ordering::Relaxed);
    #[cfg(windows)]
    if let Some(w) = app.get_webview_window("companion") {
        if let Ok(hwnd) = w.hwnd() {
            win32::ensure_topmost(hwnd.0 as isize, enabled);
        }
    }
    #[cfg(not(windows))]
    let _ = app;
}

#[tauri::command]
fn get_screen_info(app: tauri::AppHandle) -> ScreenInfo {
    screen_info_for_app(&app)
}

#[tauri::command]
fn get_companion_telemetry(
    app: tauri::AppHandle,
    state: tauri::State<'_, CompanionState>,
) -> CompanionTelemetry {
    let screen = screen_info_for_app(&app);
    let scale = if screen.scale > 0.1 { screen.scale } else { 1.0 };
    let (mut win_x, mut win_y) = (0.0, 0.0);
    if let Some(w) = app.get_webview_window("companion") {
        if let Ok(pos) = w.outer_position() {
            win_x = pos.x as f64 / scale;
            win_y = pos.y as f64 / scale;
        }
    }
    let now_ms = state.epoch.elapsed().as_millis() as u64;
    let last_type = state.last_typing_ms.load(Ordering::Relaxed);
    let typing_active =
        last_type > 0 && now_ms.saturating_sub(last_type) < 1500 && !state.focusable.load(Ordering::Relaxed);
    let fs_active = state.fullscreen_active.load(Ordering::Relaxed);
    let paused = state.setup_active.load(Ordering::Relaxed)
        || (fs_active && state.pause_fullscreen.load(Ordering::Relaxed));

    #[cfg(windows)]
    let (cursor_x, cursor_y, foreground_title, on_desktop) = {
        let mut pt = win32::POINT { x: 0, y: 0 };
        let ok = unsafe { win32::GetCursorPos(&mut pt) != 0 };
        let fg = unsafe { win32::GetForegroundWindow() };
        let title = if fg != 0 {
            win32::get_window_title(fg)
        } else {
            String::new()
        };
        let desk = !fs_active && win32::is_on_desktop(std::process::id());
        if ok {
            (pt.x as f64 / scale, pt.y as f64 / scale, title, desk)
        } else {
            (win_x + 170.0, win_y + 210.0, title, desk)
        }
    };
    #[cfg(not(windows))]
    let (cursor_x, cursor_y, foreground_title, on_desktop) = (win_x + 170.0, win_y + 210.0, String::new(), false);

    CompanionTelemetry {
        cursor_x,
        cursor_y,
        click_seq: state.click_seq.load(Ordering::Relaxed),
        lbtn_down: state.lbtn_down.load(Ordering::Relaxed),
        win_x,
        win_y,
        typing_active,
        fullscreen_active: fs_active,
        paused,
        on_desktop,
        foreground_title,
        screen,
    }
}

#[tauri::command]
fn move_companion(
    app: tauri::AppHandle,
    state: tauri::State<'_, CompanionState>,
    x: f64,
    y: f64,
) {
    if let Some(w) = app.get_webview_window("companion") {
        let scale = w.scale_factor().unwrap_or(1.0);
        let px = (x * scale).round() as i32;
        let py = (y * scale).round() as i32;
        #[cfg(windows)]
        {
            if let Ok(hwnd) = w.hwnd() {
                let top = state.always_on_top.load(Ordering::Relaxed);
                let paused = state.setup_active.load(Ordering::Relaxed)
                    || (state.fullscreen_active.load(Ordering::Relaxed)
                        && state.pause_fullscreen.load(Ordering::Relaxed));
                unsafe {
                    win32::SetWindowPos(
                        hwnd.0 as isize,
                        if top && !paused {
                            win32::HWND_TOPMOST
                        } else {
                            0
                        },
                        px,
                        py,
                        0,
                        0,
                        win32::SWP_NOSIZE
                            | win32::SWP_NOACTIVATE
                            | if top && !paused {
                                0
                            } else {
                                win32::SWP_NOZORDER
                            },
                    );
                }
                return;
            }
        }
        #[cfg(not(windows))]
        let _ = state;
        let _ = w.set_position(PhysicalPosition::new(px, py));
    }
}

#[tauri::command]
fn list_windows(app: tauri::AppHandle) -> Vec<WinBounds> {
    let scale = app
        .get_webview_window("companion")
        .and_then(|w| w.scale_factor().ok())
        .unwrap_or(1.0);
    #[cfg(windows)]
    {
        return win32::list_windows(scale);
    }
    #[cfg(not(windows))]
    {
        let _ = scale;
        Vec::new()
    }
}

#[tauri::command]
async fn open_settings(app: tauri::AppHandle) {
    open_settings_window(&app);
}

#[tauri::command]
fn reopen_setup(app: tauri::AppHandle, state: tauri::State<'_, CompanionState>) {
    state.setup_active.store(true, Ordering::Relaxed);
    if let Some(w) = app.get_webview_window("companion") {
        let _ = w.hide();
    }
    open_setup_window(&app);
}

#[tauri::command]
fn open_external_url(url: String) -> bool {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") && !trimmed.starts_with("http://") {
        return false;
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        return Command::new("cmd.exe")
            .args(["/C", "start", "", trimmed])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .is_ok();
    }
    #[cfg(not(windows))]
    false
}

#[tauri::command]
fn set_auto_start(enabled: bool) -> bool {
    reg_set_auto_start(enabled)
}

#[tauri::command]
fn get_auto_start() -> bool {
    reg_get_auto_start()
}

#[tauri::command]
fn complete_setup(
    app: tauri::AppHandle,
    state: tauri::State<'_, CompanionState>,
    auto_start: bool,
) -> bool {
    let _ = reg_set_auto_start(auto_start);
    // Persist setupComplete & autoStart in state.json immediately
    let state_file = data_dir_path().join("companion").join("state.json");
    let mut val = fs::read_to_string(&state_file)
        .ok()
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .unwrap_or_else(|| serde_json::json!({}));
    if let Some(obj) = val.as_object_mut() {
        obj.insert("setupComplete".to_string(), serde_json::json!(true));
        obj.insert("autoStart".to_string(), serde_json::json!(auto_start));
        let voice = obj.get("voiceMode").and_then(|v| v.as_bool()).unwrap_or(false);
        obj.insert("voiceEnabled".to_string(), serde_json::json!(voice));
    }
    if let Some(parent) = state_file.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let _ = fs::write(&state_file, serde_json::to_string_pretty(&val).unwrap_or_default());

    state.setup_active.store(false, Ordering::Relaxed);
    if let Some(sw) = app.get_webview_window("setup") {
        let _ = sw.close();
    }
    show_companion_window(&app, true);
    true
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle, state: tauri::State<'_, CompanionState>) {
    kill_backend(&state.backend);
    app.exit(0);
}

fn main() {
    let backend = Arc::new(Mutex::new(start_backend_server()));
    let hit_rects = Arc::new(Mutex::new(Vec::<HitRect>::new()));
    let dragging = Arc::new(AtomicBool::new(false));
    let focusable = Arc::new(AtomicBool::new(false));
    let pause_fullscreen = Arc::new(AtomicBool::new(true));
    let always_on_top = Arc::new(AtomicBool::new(true));
    let fullscreen_active = Arc::new(AtomicBool::new(false));
    let setup_active = Arc::new(AtomicBool::new(false));
    let last_typing_ms = Arc::new(AtomicU64::new(0));
    let click_seq = Arc::new(AtomicU32::new(0));
    let lbtn_down = Arc::new(AtomicBool::new(false));
    let epoch = Instant::now();
    let _ = wait_for_server(47230, 15);
    let run_setup = needs_first_run_setup();
    setup_active.store(run_setup, Ordering::Relaxed);

    let backend_cleanup = Arc::clone(&backend);
    let rects_poll = Arc::clone(&hit_rects);
    let drag_poll = Arc::clone(&dragging);
    let focus_poll = Arc::clone(&focusable);
    let pause_fs_poll = Arc::clone(&pause_fullscreen);
    let top_poll = Arc::clone(&always_on_top);
    let fs_state_poll = Arc::clone(&fullscreen_active);
    let setup_poll = Arc::clone(&setup_active);
    let typing_poll = Arc::clone(&last_typing_ms);
    let click_poll = Arc::clone(&click_seq);
    let lbtn_poll = Arc::clone(&lbtn_down);

    tauri::Builder::default()
        .manage(workspace::Inbox::default())
        .manage(CompanionState {
            backend: Arc::clone(&backend),
            hit_rects,
            dragging,
            focusable,
            pause_fullscreen,
            always_on_top,
            fullscreen_active,
            setup_active,
            last_typing_ms,
            click_seq,
            lbtn_down,
            epoch,
        })
        .invoke_handler(tauri::generate_handler![
            workspace::open_workspace,
            workspace::take_workspace_request,
            workspace::set_overlay,
            set_hit_rects,
            set_dragging,
            set_focusable,
            set_pause_fullscreen,
            set_always_on_top,
            get_screen_info,
            get_companion_telemetry,
            move_companion,
            list_windows,
            open_settings,
            open_external_url,
            set_auto_start,
            get_auto_start,
            complete_setup,
            reopen_setup,
            quit_app
        ])
        .setup(move |app| {
            if let Some(win) = app.get_webview_window("companion") {
                let scale = win.scale_factor().unwrap_or(1.0);
                let win_w = 340.0;
                let win_h = 420.0;
                let _ = win.set_skip_taskbar(true);
                let _ = win.set_size(PhysicalSize::new(
                    (win_w * scale).round() as u32,
                    (win_h * scale).round() as u32,
                ));
                if let Ok(Some(mon)) = win.primary_monitor() {
                    let wa = mon.work_area();
                    let sx = wa.position.x + wa.size.width as i32 - (win_w * scale).round() as i32 - 24;
                    let sy = wa.position.y + wa.size.height as i32 - (win_h * scale).round() as i32;
                    let _ = win.set_position(PhysicalPosition::new(
                        sx.max(wa.position.x),
                        sy.max(wa.position.y),
                    ));
                }
                let _ = win.set_always_on_top(true);
                let _ = win.navigate(tauri::Url::parse("http://127.0.0.1:47230/companion.html").unwrap());

                #[cfg(windows)]
                {
                    if let Ok(hwnd) = win.hwnd() {
                        win32::apply_click_through(hwnd.0 as isize, false, true, true);
                        if run_setup {
                            unsafe { win32::ShowWindow(hwnd.0 as isize, win32::SW_HIDE); }
                        } else {
                            let _ = win.show();
                            win32::apply_click_through(hwnd.0 as isize, false, true, true);
                            unsafe { win32::ShowWindow(hwnd.0 as isize, win32::SW_SHOWNOACTIVATE); }
                        }
                    }
                    let win_clone = win.clone();
                    let self_pid = std::process::id();
                    std::thread::spawn(move || {
                        let mut last_ignore = false;
                        let mut last_noact = true;
                        let mut hold_interactive = false;
                        let mut last_paused = run_setup;
                        let mut escape_down = false;
                        let mut key_prev = [false; 256];
                        let mut mb_prev = [false; 3];
                        let mut tick: u64 = 0;

                        loop {
                            std::thread::sleep(Duration::from_millis(20));
                            tick = tick.wrapping_add(1);

                            if setup_poll.load(Ordering::Relaxed) {
                                last_paused = true;
                                continue;
                            }

                            // Observe the rising edge without consuming Escape in the foreground app.
                            let esc = unsafe { win32::GetAsyncKeyState(0x1b) } < 0;
                            if esc && !escape_down {
                                let _ = win_clone.eval("window.__kira?.emergencyStop?.()");
                            }
                            escape_down = esc;
                            if tick % 3 == 0 && !last_paused && !focus_poll.load(Ordering::Relaxed) {
                                if win32::sample_typing_keys(&mut key_prev) {
                                    let ms = epoch.elapsed().as_millis() as u64;
                                    typing_poll.store(ms.max(1), Ordering::Relaxed);
                                }
                            }

                            if tick % 20 == 0 {
                                let (is_fs, _fg_title) = win32::is_fullscreen_active(self_pid);
                                fs_state_poll.store(is_fs, Ordering::Relaxed);
                                let should_pause = is_fs && pause_fs_poll.load(Ordering::Relaxed);
                                if should_pause != last_paused {
                                    last_paused = should_pause;
                                    if let Ok(hwnd) = win_clone.hwnd() {
                                        if should_pause {
                                            unsafe { win32::ShowWindow(hwnd.0 as isize, win32::SW_HIDE); }
                                            let _ = win_clone.eval("window.__kira?.setFullscreenPaused?.(true)");
                                        } else {
                                            unsafe { win32::ShowWindow(hwnd.0 as isize, win32::SW_SHOWNOACTIVATE); }
                                            if top_poll.load(Ordering::Relaxed) {
                                                win32::ensure_topmost(hwnd.0 as isize, true);
                                            }
                                            let _ = win_clone.eval("window.__kira?.setFullscreenPaused?.(false)");
                                        }
                                    }
                                } else if !should_pause {
                                    if let Ok(hwnd) = win_clone.hwnd() {
                                        if unsafe { win32::IsWindowVisible(hwnd.0 as isize) } == 0 {
                                            unsafe { win32::ShowWindow(hwnd.0 as isize, win32::SW_SHOWNOACTIVATE); }
                                            win32::apply_click_through(hwnd.0 as isize, last_ignore, last_noact, top_poll.load(Ordering::Relaxed));
                                        } else if top_poll.load(Ordering::Relaxed) {
                                            win32::ensure_topmost(hwnd.0 as isize, true);
                                        }
                                    }
                                }
                            }

                            if last_paused {
                                continue;
                            }

                            let mut pt = win32::POINT { x: 0, y: 0 };
                            if unsafe { win32::GetCursorPos(&mut pt) == 0 } {
                                continue;
                            }
                            let lbtn = unsafe { (win32::GetAsyncKeyState(0x01) as u16 & 0x8000) != 0 };
                            let rbtn = unsafe { (win32::GetAsyncKeyState(0x02) as u16 & 0x8000) != 0 };
                            let mbtn = unsafe { (win32::GetAsyncKeyState(0x04) as u16 & 0x8000) != 0 };
                            lbtn_poll.store(lbtn, Ordering::Relaxed);
                            if (lbtn && !mb_prev[0]) || (rbtn && !mb_prev[1]) || (mbtn && !mb_prev[2]) {
                                click_poll.fetch_add(1, Ordering::Relaxed);
                            }
                            mb_prev = [lbtn, rbtn, mbtn];
                            if !lbtn {
                                hold_interactive = false;
                            }
                            let scale = win_clone.scale_factor().unwrap_or(1.0);
                            let pos = win_clone
                                .outer_position()
                                .unwrap_or(PhysicalPosition::new(0, 0));
                            let lx = (pt.x - pos.x) as f64 / scale;
                            let ly = (pt.y - pos.y) as f64 / scale;
                            let is_drag = drag_poll.load(Ordering::Relaxed);
                            let is_focus = focus_poll.load(Ordering::Relaxed);
                            let over_rect = rects_poll
                                .lock()
                                .map(|rs| {
                                    if rs.is_empty() {
                                        lx >= 85.0 && lx <= 255.0 && ly >= 100.0 && ly <= 415.0
                                    } else {
                                        rs.iter().any(|r| {
                                            lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h
                                        })
                                    }
                                })
                                .unwrap_or(false);
                            if lbtn && (over_rect || !last_ignore) {
                                hold_interactive = true;
                            }
                            let hit = is_drag || is_focus || hold_interactive || over_rect;
                            let ignore = !hit;
                            let noact = !is_focus;
                            if ignore != last_ignore || noact != last_noact {
                                let _ = win_clone.set_ignore_cursor_events(ignore);
                                if let Ok(hwnd) = win_clone.hwnd() {
                                    win32::apply_click_through(
                                        hwnd.0 as isize,
                                        ignore,
                                        noact,
                                        top_poll.load(Ordering::Relaxed),
                                    );
                                }
                                last_ignore = ignore;
                                last_noact = noact;
                            }
                        }
                    });
                }
            }

            if run_setup {
                open_setup_window(app.handle());
            }

            let chat_item = MenuItem::with_id(app, "chat", "Chat with Chibi", true, None::<&str>)?;
            let voice_on = MenuItem::with_id(app, "voice_on", "Turn voice on", true, None::<&str>)?;
            let voice_off = MenuItem::with_id(app, "voice_off", "Turn voice off", true, None::<&str>)?;
            let screen_off = MenuItem::with_id(app, "screen_off", "Stop screen sharing", true, None::<&str>)?;
            let settings_item = MenuItem::with_id(app, "settings", "Settings", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Chibi", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&chat_item, &voice_on, &voice_off, &screen_off, &settings_item, &quit_item])?;

            if let Some(icon) = app.default_window_icon().cloned() {
                let _ = TrayIconBuilder::new()
                    .icon(icon)
                    .tooltip("Chibi")
                    .menu(&menu)
                    .on_menu_event(|app_handle, event| match event.id().as_ref() {
                        "chat" => {
                            if let Some(w) = app_handle.get_webview_window("companion") {
                                let _ = w.eval("window.__kira?.openChat?.()");
                            }
                        }
                        "voice_on" | "voice_off" | "screen_off" => {
                            if let Some(w) = app_handle.get_webview_window("companion") {
                                let command = match event.id().as_ref() {
                                    "voice_on" => "window.__kira?.setLiveMode?.(true)",
                                    "voice_off" => "window.__kira?.setLiveMode?.(false)",
                                    _ => "window.__kira?.stopSharing?.()",
                                };
                                let _ = w.eval(command);
                            }
                        }
                        "settings" => open_settings_window(app_handle),
                        "quit" => {
                            let st = app_handle.state::<CompanionState>();
                            kill_backend(&st.backend);
                            app_handle.exit(0);
                        }
                        _ => {}
                    })
                    .build(app);
            }

            Ok(())
        })
        .on_window_event(move |window, event| {
            if window.label() == "companion" {
                if let WindowEvent::Destroyed = event {
                    kill_backend(&backend_cleanup);
                }
            }
            if window.label() == "setup" {
                if let WindowEvent::Destroyed = event {
                    let st = window.app_handle().state::<CompanionState>();
                    if st.setup_active.load(Ordering::Relaxed) {
                        kill_backend(&st.backend);
                        window.app_handle().exit(0);
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Chibi");
}
