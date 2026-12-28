use std::sync::Mutex;
use tauri::{AppHandle, Manager, PhysicalPosition, State, WebviewUrl, WebviewWindowBuilder};

// Only the workspace can consume a request. No prompt text goes into a URL or script.
#[derive(Default)]
pub struct Inbox(Mutex<Option<serde_json::Value>>);

#[tauri::command]
pub fn take_workspace_request(
    window: tauri::WebviewWindow,
    inbox: State<'_, Inbox>,
) -> Option<serde_json::Value> {
    if window.label() != "workspace" {
        return None;
    }
    inbox.0.lock().ok()?.take()
}

#[tauri::command]
pub async fn open_workspace(
    app: AppHandle,
    request: Option<serde_json::Value>,
) -> Result<(), String> {
    let inbox = app.state::<Inbox>();
    *inbox.0.lock().map_err(|_| "Workspace busy")? = request;
    if let Some(win) = app.get_webview_window("workspace") {
        win.unminimize().map_err(|e| e.to_string())?;
        win.show().map_err(|e| e.to_string())?;
        win.set_focus().map_err(|e| e.to_string())?;
        win.eval("window.chibiReadRequest?.()")
            .map_err(|e| e.to_string())?;
    } else {
        WebviewWindowBuilder::new(
            &app,
            "workspace",
            WebviewUrl::External("http://127.0.0.1:47230/workspace.html".parse().unwrap()),
        )
        .title("Chibi AI Workspace")
        .inner_size(1150.0, 740.0)
        .min_inner_size(720.0, 480.0)
        .center()
        .build()
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn set_overlay(
    app: AppHandle,
    visible: bool,
    x: Option<i32>,
    y: Option<i32>,
) -> Result<(), String> {
    let existing = app.get_webview_window("overlay");
    if !visible {
        if let Some(win) = existing {
            win.destroy().map_err(|e| e.to_string())?;
        }
        return Ok(());
    }
    let win = match existing {
        Some(w) => w,
        None => WebviewWindowBuilder::new(
            &app,
            "overlay",
            WebviewUrl::External(
                "http://127.0.0.1:47230/overlay.html?native=1"
                    .parse()
                    .unwrap(),
            ),
        )
        .title("Chibi Overlay")
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .focused(false)
        .focusable(false)
        .visible(false)
        .build()
        .map_err(|e| e.to_string())?,
    };
    let monitors = win.available_monitors().map_err(|e| e.to_string())?;
    let target = monitors.into_iter().find(|m| {
        let p = m.position();
        let (x, y) = (x.unwrap_or(0), y.unwrap_or(0));
        x >= p.x && x < p.x + m.size().width as i32 && y >= p.y && y < p.y + m.size().height as i32
    });
    if let Some(m) = target {
        let p = m.position();
        win.set_position(PhysicalPosition::new(p.x, p.y))
            .map_err(|e| e.to_string())?;
        win.set_size(*m.size()).map_err(|e| e.to_string())?;
    }
    win.set_ignore_cursor_events(true)
        .map_err(|e| e.to_string())?;
    #[cfg(windows)]
    if let Ok(hwnd) = win.hwnd() {
        super::win32::apply_click_through(hwnd.0 as isize, true, true, true);
        unsafe {
            super::win32::ShowWindow(hwnd.0 as isize, super::win32::SW_SHOWNOACTIVATE);
        }
    }
    #[cfg(not(windows))]
    win.show().map_err(|e| e.to_string())?;
    Ok(())
}
