//! Webviews are disposable views; durable state lives in Rust/SQLite.
use std::{
    sync::atomic::{AtomicU64, Ordering},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, WebviewWindowBuilder};

static MAIN_GENERATION: AtomicU64 = AtomicU64::new(0);
static MAIN_FOCUS_OPERATIONS: AtomicU64 = AtomicU64::new(0);
const MAIN_IDLE_SECONDS: u64 = 30;

pub struct MainFocusGuard {
    app: AppHandle,
    active: bool,
}

pub fn preserve_main_focus(app: &AppHandle) -> MainFocusGuard {
    let active = app
        .get_webview_window("main")
        .is_some_and(|window| window.is_visible().unwrap_or(false));
    if active {
        MAIN_FOCUS_OPERATIONS.fetch_add(1, Ordering::Relaxed);
    }
    MainFocusGuard {
        app: app.clone(),
        active,
    }
}

impl Drop for MainFocusGuard {
    fn drop(&mut self) {
        if !self.active {
            return;
        }
        let app = self.app.clone();
        if self
            .app
            .run_on_main_thread(move || {
                if let Some(main) = app.get_webview_window("main") {
                    if main.is_visible().unwrap_or(false) {
                        let _ = main.set_focus();
                    }
                }
                MAIN_FOCUS_OPERATIONS.fetch_sub(1, Ordering::Relaxed);
            })
            .is_err()
        {
            MAIN_FOCUS_OPERATIONS.fetch_sub(1, Ordering::Relaxed);
        }
    }
}

pub fn main_blurred(app: &AppHandle) {
    if MAIN_FOCUS_OPERATIONS.load(Ordering::Relaxed) > 0 {
        return;
    }
    let generation = MAIN_GENERATION.load(Ordering::Relaxed);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        // Let the paired focus event settle before dismissing the popover.
        tokio::time::sleep(Duration::from_millis(80)).await;
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if MAIN_FOCUS_OPERATIONS.load(Ordering::Relaxed) > 0
                || MAIN_GENERATION.load(Ordering::Relaxed) != generation
            {
                return;
            }
            if let Some(main) = handle.get_webview_window("main") {
                if main.is_visible().unwrap_or(false) && !main.is_focused().unwrap_or(true) {
                    hide_main(&handle);
                }
            }
        });
    });
}

pub fn ensure(app: &AppHandle, label: &str) -> tauri::Result<WebviewWindow> {
    if let Some(window) = app.get_webview_window(label) {
        return Ok(window);
    }
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|config| config.label == label)
        .expect("configured RunDev window");
    WebviewWindowBuilder::from_config(app, config)?.build()
}

pub fn main_opened() {
    MAIN_GENERATION.fetch_add(1, Ordering::Relaxed);
}

pub fn hide_main(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let _ = window.hide();
    let _ = app.emit_to("main", "rundev-window-visible", false);
    let _ = crate::host_metrics::set_sampling_mode("background");
    let generation = MAIN_GENERATION.fetch_add(1, Ordering::Relaxed) + 1;
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(MAIN_IDLE_SECONDS)).await;
        // Serialize the final visibility check and destruction with tray clicks.
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if MAIN_GENERATION.load(Ordering::Relaxed) != generation {
                return;
            }
            if let Some(window) = handle.get_webview_window("main") {
                if !window.is_visible().unwrap_or(true) {
                    let _ = window.destroy();
                }
            }
        });
    });
}

pub fn destroy(app: &AppHandle, label: &str) {
    if let Some(window) = app.get_webview_window(label) {
        let _ = window.destroy();
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn all_views_are_created_on_demand_instead_of_at_startup() {
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let windows = config["app"]["windows"].as_array().unwrap();
        assert_eq!(windows.len(), 5);
        let goal = windows
            .iter()
            .find(|w| w["label"] == "character-goal")
            .unwrap();
        assert_eq!(goal["focus"], false);
        assert_eq!(goal["focusable"], false);
        assert_eq!(goal["transparent"], true);
        assert_eq!(goal["skipTaskbar"], true);
        assert!(windows.iter().all(|window| window["create"] == false));
        let character = windows
            .iter()
            .find(|window| window["label"] == "character")
            .unwrap();
        assert_eq!(
            character["focus"], false,
            "Showing the character must not blur and dismiss the tray"
        );
    }
}
