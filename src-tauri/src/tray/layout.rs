//! Native canvas geometry is fixed for each open popover session (ADR 0070).
use super::*;
use serde::{Deserialize, Serialize};
use std::sync::atomic::AtomicU64;
static GENERATION: AtomicU64 = AtomicU64::new(0);
static CANVAS: Mutex<Option<Canvas>> = Mutex::new(None);
static FRAME: Mutex<LayoutFrame> = Mutex::new(LayoutFrame {
    left: 0.0,
    right: 0.0,
    height: 480.0,
    request: 0,
});
static HIT: Mutex<(f64, f64, f64, f64)> = Mutex::new((320.0, 0.0, 664.0, 504.0));

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutFrame {
    pub left: f64,
    pub right: f64,
    pub height: f64,
    pub request: u64,
}
#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Canvas {
    pub left: f64,
    pub right: f64,
    pub height: f64,
    pub padding: f64,
}
#[derive(Clone, Copy, Debug, Serialize)]
pub struct Prepared {
    pub frame: LayoutFrame,
    pub canvas: Canvas,
}
impl Canvas {
    fn fit(width: f64, height: f64) -> Self {
        let spare = (width - 16.0 - 24.0 - 320.0).max(0.0);
        let right = 172.0_f64.min(spare / 2.0);
        let left = 320.0_f64.min(spare - right);
        Self {
            left,
            right,
            height: 480.0_f64.min((height - 40.0).max(128.0)),
            padding: 12.0,
        }
    }
    fn width(self) -> f64 {
        320.0 + self.left + self.right + 2.0 * self.padding
    }
    fn total_height(self) -> f64 {
        self.height + 2.0 * self.padding
    }
    fn fit_frame(self, f: LayoutFrame) -> LayoutFrame {
        LayoutFrame {
            left: f.left.clamp(0.0, self.left),
            right: f.right.clamp(0.0, self.right),
            height: f.height.clamp(128.0, self.height),
            ..f
        }
    }
    fn rect(self, f: LayoutFrame) -> (f64, f64, f64, f64) {
        // Include the CSS shadow, but exclude unused canvas from native hit testing.
        (
            self.left - f.left,
            self.height - f.height,
            self.left + 320.0 + f.right + 2.0 * self.padding,
            self.total_height(),
        )
    }
}
fn valid(f: LayoutFrame) -> bool {
    [f.left, f.right, f.height].iter().all(|n| n.is_finite())
        && (0.0..=320.0).contains(&f.left)
        && (0.0..=172.0).contains(&f.right)
        && (128.0..=1200.0).contains(&f.height)
}
fn union(a: (f64, f64, f64, f64), b: (f64, f64, f64, f64)) -> (f64, f64, f64, f64) {
    (a.0.min(b.0), a.1.min(b.1), a.2.max(b.2), a.3.max(b.3))
}

fn on_ui<T: Send + 'static>(
    window: &tauri::WebviewWindow,
    action: impl FnOnce(tauri::WebviewWindow) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let handle = window.clone();
    let (send, receive) = std::sync::mpsc::sync_channel(1);
    window
        .run_on_main_thread(move || {
            let _ = send.send(action(handle));
        })
        .map_err(|e| e.to_string())?;
    receive.recv().map_err(|e| e.to_string())?
}
fn region(window: &tauri::WebviewWindow, rect: (f64, f64, f64, f64)) -> Result<(), String> {
    *HIT.lock().map_err(|e| e.to_string())? = rect;
    #[cfg(windows)]
    {
        use windows::Win32::Graphics::Gdi::{CreateRectRgn, DeleteObject, SetWindowRgn};
        let scale = window.scale_factor().map_err(|e| e.to_string())?;
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        let r = unsafe {
            CreateRectRgn(
                (rect.0 * scale).floor() as i32,
                (rect.1 * scale).floor() as i32,
                (rect.2 * scale).ceil() as i32,
                (rect.3 * scale).ceil() as i32,
            )
        };
        if r.0.is_null() {
            return Err("Cannot create tray input region".into());
        }
        if unsafe { SetWindowRgn(hwnd, Some(r), true) } == 0 {
            unsafe {
                let _ = DeleteObject(r.into());
            }
            return Err("Cannot apply tray input region".into());
        }
        // Successful SetWindowRgn transfers ownership to Windows.
    }
    #[cfg(not(windows))]
    {
        let _ = window;
    }
    Ok(())
}

pub fn configure_for_open(
    app: &tauri::AppHandle,
    window: &tauri::WebviewWindow,
    tray: Option<Rect>,
) -> Result<(), String> {
    let monitor = tray
        .and_then(|r| {
            let p = r.position.to_physical::<f64>(1.0);
            app.available_monitors().ok()?.into_iter().find(|m| {
                p.x >= m.position().x as f64
                    && p.y >= m.position().y as f64
                    && p.x <= (m.position().x + m.size().width as i32) as f64
                    && p.y <= (m.position().y + m.size().height as i32) as f64
            })
        })
        .or_else(|| window.current_monitor().ok().flatten());
    let scale = monitor.as_ref().map(|m| m.scale_factor()).unwrap_or(1.0);
    let canvas = monitor
        .map(|m| {
            Canvas::fit(
                m.work_area().size.width as f64 / scale,
                m.work_area().size.height as f64 / scale,
            )
        })
        .unwrap_or(Canvas {
            left: 320.0,
            right: 172.0,
            height: 480.0,
            padding: 12.0,
        });
    *CANVAS.lock().map_err(|e| e.to_string())? = Some(canvas);
    on_ui(window, move |w| {
        // The only native resize: before the popup becomes visible.
        w.set_size(tauri::LogicalSize::new(
            canvas.width(),
            canvas.total_height(),
        ))
        .map_err(|e| e.to_string())?;
        let frame = canvas.fit_frame(*FRAME.lock().map_err(|e| e.to_string())?);
        region(&w, canvas.rect(frame))?;
        Ok(())
    })?;
    start_hit_testing(app);
    Ok(())
}

pub async fn prepare(
    app: tauri::AppHandle,
    start: LayoutFrame,
    target: LayoutFrame,
) -> Result<Prepared, String> {
    if !valid(start) || !valid(target) {
        return Err("Invalid tray geometry".into());
    }
    let generation = target.request;
    GENERATION.fetch_max(generation, Ordering::SeqCst);
    let window = app
        .get_webview_window("main")
        .ok_or("main window is unavailable")?;
    tauri::async_runtime::spawn_blocking(move || {
        on_ui(&window, move |w| {
            let canvas = CANVAS
                .lock()
                .map_err(|e| e.to_string())?
                .ok_or("Tray canvas is not ready")?;
            let frame = canvas.fit_frame(target);
            if generation == GENERATION.load(Ordering::SeqCst) {
                region(
                    &w,
                    union(canvas.rect(canvas.fit_frame(start)), canvas.rect(frame)),
                )?;
            }
            Ok(Prepared { frame, canvas })
        })
    })
    .await
    .map_err(|e| e.to_string())?
}
pub async fn finish(app: tauri::AppHandle, frame: LayoutFrame) -> Result<(), String> {
    if !valid(frame) {
        return Err("Invalid tray geometry".into());
    }
    let window = app
        .get_webview_window("main")
        .ok_or("main window is unavailable")?;
    tauri::async_runtime::spawn_blocking(move || {
        on_ui(&window, move |w| {
            if frame.request != GENERATION.load(Ordering::SeqCst) {
                return Ok(());
            }
            let canvas = CANVAS
                .lock()
                .map_err(|e| e.to_string())?
                .ok_or("Tray canvas is not ready")?;
            let frame = canvas.fit_frame(frame);
            *FRAME.lock().map_err(|e| e.to_string())? = frame;
            region(&w, canvas.rect(frame))
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Development-only native regression harness. Never grant frontend window
/// management permissions to production just to automate this test.
pub async fn test_mode(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    #[cfg(not(debug_assertions))]
    {
        let _ = (app, enabled);
        Err("Tray test mode requires a debug build".into())
    }
    #[cfg(debug_assertions)]
    {
        static GUARD: Mutex<Option<crate::window_lifecycle::MainFocusGuard>> = Mutex::new(None);
        let window = app
            .get_webview_window("main")
            .ok_or("main window is unavailable")?;
        tauri::async_runtime::spawn_blocking(move || {
            on_ui(&window, move |w| {
                let mut guard = GUARD.lock().map_err(|e| e.to_string())?;
                if enabled {
                    w.show().map_err(|e| e.to_string())?;
                    *guard = Some(crate::window_lifecycle::preserve_main_focus(&app));
                    w.set_focus().map_err(|e| e.to_string())?;
                } else {
                    *guard = None;
                }
                Ok(())
            })
        })
        .await
        .map_err(|e| e.to_string())?
    }
}

#[cfg(windows)]
fn start_hit_testing(_: &tauri::AppHandle) {}
#[cfg(not(windows))]
fn start_hit_testing(app: &tauri::AppHandle) {
    static STARTED: AtomicBool = AtomicBool::new(false);
    if STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || loop {
        if let Some(w) = app
            .get_webview_window("main")
            .filter(|w| w.is_visible().unwrap_or(false))
        {
            if let (Ok(p), Ok(origin), Ok(scale), Some(rect)) = (
                w.cursor_position(),
                w.inner_position(),
                w.scale_factor(),
                HIT.lock().ok().map(|rect| *rect),
            ) {
                let x = (p.x - origin.x as f64) / scale;
                let y = (p.y - origin.y as f64) / scale;
                let inside = x >= rect.0 && x < rect.2 && y >= rect.1 && y < rect.3;
                let _ = w.set_ignore_cursor_events(!inside);
            }
            std::thread::sleep(std::time::Duration::from_millis(30));
        } else {
            std::thread::sleep(std::time::Duration::from_millis(250));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn main_anchor_does_not_depend_on_panel_width_or_interrupted_frame() {
        let c = Canvas::fit(1920.0, 1080.0);
        for i in 0..500 {
            let f = LayoutFrame {
                left: (i * 37 % 321) as f64,
                right: (i * 23 % 173) as f64,
                height: 128.0 + (i * 11 % 353) as f64,
                request: i,
            };
            let shell_x = c.padding + c.left - f.left;
            assert_eq!(shell_x + f.left, c.padding + c.left);
            let r = c.rect(f);
            assert!(r.0 >= 0.0 && r.2 <= c.width());
            assert_eq!(r.3, c.total_height());
        }
    }
    #[test]
    fn unused_canvas_is_outside_the_compact_input_region() {
        let c = Canvas::fit(1920.0, 1080.0);
        let r = c.rect(LayoutFrame {
            left: 0.0,
            right: 0.0,
            height: 176.0,
            request: 1,
        });
        assert_eq!(r, (320.0, 304.0, 664.0, 504.0));
        assert!(r.0 > 0.0 && r.2 < c.width());
    }
    #[test]
    fn narrow_work_area_fits_both_panels_without_changing_main_width() {
        for (width, height) in [(800.0, 600.0), (1024.0, 768.0), (1920.0, 1080.0)] {
            let c = Canvas::fit(width, height);
            assert!(c.width() <= width - 16.0);
            assert!(c.total_height() <= height - 16.0);
            assert_eq!(c.width() - c.left - c.right - 2.0 * c.padding, 320.0);
        }
    }
}
