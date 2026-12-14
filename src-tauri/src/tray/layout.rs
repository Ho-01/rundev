//! One owner for popover geometry. A newer request cancels the old animation.
use super::*;
use serde::{Deserialize, Serialize};
use std::sync::atomic::AtomicU64;

static GENERATION: AtomicU64 = AtomicU64::new(0);
static FRAME: Mutex<(f64, f64)> = Mutex::new((0.0, 0.0));

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutFrame {
    pub left: f64,
    pub right: f64,
    pub height: f64,
    pub request: u64,
}

fn eased(t: f64) -> f64 {
    let t = t.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// Undecorated Windows windows with shadows still have invisible native borders.
/// CSS sizes describe the client area; SetWindowPos describes the outer frame.
#[derive(Clone, Copy)]
struct FrameMargins {
    width: u32,
    height: u32,
}

impl FrameMargins {
    fn between(outer: PhysicalSize<u32>, inner: PhysicalSize<u32>) -> Self {
        Self {
            width: outer.width.saturating_sub(inner.width),
            height: outer.height.saturating_sub(inner.height),
        }
    }

    fn outer_size(self, width: f64, height: f64, scale: f64) -> PhysicalSize<u32> {
        PhysicalSize::new(
            ((width * scale).round() as u32).saturating_add(self.width),
            ((height * scale).round() as u32).saturating_add(self.height),
        )
    }
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutPhase {
    start: LayoutFrame,
    end: LayoutFrame,
    axis: &'static str,
}

fn keyframes(start: LayoutFrame, target: LayoutFrame) -> Vec<LayoutFrame> {
    let mut current = start;
    let mut frames = Vec::new();
    if target.height > current.height {
        current.height = target.height;
        frames.push(current);
    }
    // One horizontal axis at a time lets CSS derive its width from the actual
    // webview viewport. No per-frame IPC or React commit is needed.
    if target.left != current.left {
        current.left = target.left;
        frames.push(current);
    }
    if target.right != current.right {
        current.right = target.right;
        frames.push(current);
    }
    if target.height != current.height {
        current.height = target.height;
        frames.push(current);
    }
    frames
}

fn remaining_frame_budget(elapsed: std::time::Duration) -> std::time::Duration {
    std::time::Duration::from_nanos(16_666_667).saturating_sub(elapsed)
}

fn pace_frame(started: std::time::Instant) {
    #[cfg(windows)]
    {
        #[link(name = "dwmapi")]
        extern "system" {
            fn DwmFlush() -> i32;
        }
        let flush_started = std::time::Instant::now();
        // This runs on a blocking worker, never on the UI or async executor.
        if unsafe { DwmFlush() } == 0
            && flush_started.elapsed() >= std::time::Duration::from_millis(1)
        {
            return;
        }
    }
    // Unsupported/disabled composition: deduct work time instead of adding a
    // fresh 16ms delay after every resize. Never queue missed frames.
    let remaining = remaining_frame_budget(started.elapsed());
    if !remaining.is_zero() {
        std::thread::sleep(remaining);
    }
}

fn bounds(
    window: &tauri::WebviewWindow,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    _generation: u64,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_NOACTIVATE, SWP_NOZORDER};
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        unsafe {
            SetWindowPos(
                hwnd,
                None,
                x,
                y,
                width as i32,
                height as i32,
                SWP_NOACTIVATE | SWP_NOZORDER,
            )
        }
        .map_err(|e| e.to_string())
    }
    #[cfg(target_os = "macos")]
    {
        let handle = window.clone();
        let (send, receive) = std::sync::mpsc::sync_channel(1);
        window
            .run_on_main_thread(move || {
                let result = (|| -> Result<(), String> {
                    if GENERATION.load(Ordering::SeqCst) != _generation {
                        return Ok(());
                    }
                    // AppKit uses logical points and a bottom-left origin.
                    let ptr = handle.ns_window().map_err(|e| e.to_string())?;
                    let old = handle.outer_position().map_err(|e| e.to_string())?;
                    let old_size = handle.outer_size().map_err(|e| e.to_string())?;
                    let scale = handle.scale_factor().map_err(|e| e.to_string())?;
                    let native = unsafe { &*(ptr as *const objc2_app_kit::NSWindow) };
                    let mut frame = native.frame();
                    frame.origin.x += f64::from(x - old.x) / scale;
                    frame.origin.y -= (f64::from(y - old.y) + f64::from(height)
                        - f64::from(old_size.height))
                        / scale;
                    frame.size.width = f64::from(width) / scale;
                    frame.size.height = f64::from(height) / scale;
                    native.setFrame_display(frame, true);
                    Ok(())
                })();
                let _ = send.send(result);
            })
            .map_err(|e| e.to_string())?;
        // Keep at most one UI-thread resize in flight, including on slow Macs.
        receive.recv().map_err(|e| e.to_string())?
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let outer = window.outer_size().map_err(|e| e.to_string())?;
        let inner = window.inner_size().map_err(|e| e.to_string())?;
        let margins = FrameMargins::between(outer, inner);
        window
            .set_position(PhysicalPosition::new(x, y))
            .map_err(|e| e.to_string())?;
        window
            .set_size(PhysicalSize::new(
                width.saturating_sub(margins.width),
                height.saturating_sub(margins.height),
            ))
            .map_err(|e| e.to_string())
    }
}

pub async fn transition(
    app: tauri::AppHandle,
    target: LayoutFrame,
    animate: bool,
) -> Result<LayoutFrame, String> {
    tauri::async_runtime::spawn_blocking(move || transition_blocking(app, target, animate))
        .await
        .map_err(|e| e.to_string())?
}

fn transition_blocking(
    app: tauri::AppHandle,
    mut target: LayoutFrame,
    animate: bool,
) -> Result<LayoutFrame, String> {
    if ![0.0, 172.0, 320.0].contains(&target.left) || ![0.0, 52.0, 172.0].contains(&target.right) {
        return Err("Invalid tray panel geometry".into());
    }
    let generation = target.request;
    // Executor scheduling must not allow an older request to supersede a new one.
    if GENERATION.fetch_max(generation, Ordering::SeqCst) >= generation {
        return Ok(target);
    }
    let window = app
        .get_webview_window("main")
        .ok_or("main window is unavailable")?;
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let origin = window.outer_position().map_err(|e| e.to_string())?;
    let size = window.outer_size().map_err(|e| e.to_string())?;
    let inner_size = window.inner_size().map_err(|e| e.to_string())?;
    let margins = FrameMargins::between(size, inner_size);
    let monitor = window.current_monitor().ok().flatten();
    target.height = f64::from(fitted_main_window_height(
        scale,
        monitor
            .as_ref()
            .map(|m| m.work_area().size.height.saturating_sub(margins.height)),
        target.height.round() as u32,
    )) / scale;
    let (left, right) = *FRAME.lock().map_err(|e| e.to_string())?;
    let mut current = LayoutFrame {
        left,
        right,
        height: f64::from(inner_size.height) / scale,
        request: target.request,
    };
    let main_x = f64::from(origin.x) + left * scale;
    let bottom_anchor = monitor.as_ref().is_some_and(|m| {
        i64::from(origin.y) + i64::from(size.height / 2)
            > i64::from(m.work_area().position.y) + i64::from(m.work_area().size.height / 2)
    });
    let bottom = f64::from(origin.y) + f64::from(size.height);
    // Grow vertically before revealing panels; collapse panels before shrinking.
    let phases = if animate {
        keyframes(current, target)
    } else {
        vec![target]
    };
    for end in phases {
        let start = current;
        let changed = (start.left - end.left).abs()
            + (start.right - end.right).abs()
            + (start.height - end.height).abs()
            > 0.5;
        let distance = (start.left - end.left).abs()
            + (start.right - end.right).abs()
            + (start.height - end.height).abs();
        let duration = if animate && changed {
            (220.0 + distance * 0.2).clamp(240.0, 300.0)
        } else {
            0.0
        };
        let axis = if !animate {
            "settle"
        } else if start.left != end.left {
            "left"
        } else if start.right != end.right {
            "right"
        } else {
            "height"
        };
        window
            .emit("rundev-layout-phase", LayoutPhase { start, end, axis })
            .map_err(|e| e.to_string())?;
        let began = std::time::Instant::now();
        loop {
            let frame_started = std::time::Instant::now();
            if GENERATION.load(Ordering::SeqCst) != generation {
                return Ok(current);
            }
            let t = if duration == 0.0 {
                1.0
            } else {
                (began.elapsed().as_secs_f64() * 1000.0 / duration).min(1.0)
            };
            let p = eased(t);
            current = LayoutFrame {
                left: start.left + (end.left - start.left) * p,
                right: start.right + (end.right - start.right) * p,
                height: start.height + (end.height - start.height) * p,
                request: target.request,
            };
            let outer =
                margins.outer_size(320.0 + current.left + current.right, current.height, scale);
            let width = outer.width;
            let height = outer.height;
            let mut x = (main_x - current.left * scale).round() as i32;
            let mut y = if bottom_anchor {
                (bottom - f64::from(height)).round() as i32
            } else {
                origin.y
            };
            if let Some(m) = &monitor {
                let area = m.work_area();
                let gap = (8.0 * scale).round() as i32;
                let min_x = area.position.x + gap;
                let min_y = area.position.y + gap;
                x = x.clamp(
                    min_x,
                    (area.position.x + area.size.width as i32 - width as i32 - gap).max(min_x),
                );
                y = y.clamp(
                    min_y,
                    (area.position.y + area.size.height as i32 - height as i32 - gap).max(min_y),
                );
            }
            *FRAME.lock().map_err(|e| e.to_string())? = (current.left, current.right);
            LAYOUT_WIDTH.store(
                (320.0 + current.left + current.right).round() as u32,
                Ordering::Relaxed,
            );
            CONTENT_HEIGHT.store(current.height.round() as u32, Ordering::Relaxed);
            bounds(&window, x, y, width, height, generation)?;
            if t >= 1.0 {
                break;
            }
            pace_frame(frame_started);
        }
    }
    Ok(current)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shadow_borders_never_reduce_the_client_width_when_opening_or_closing() {
        for scale in [1.0, 1.25, 1.5, 2.0] {
            let shadow = (8.0_f64 * scale).round() as u32;
            let inner = PhysicalSize::new((320.0 * scale) as u32, (176.0 * scale) as u32);
            let margins = FrameMargins::between(
                PhysicalSize::new(inner.width + shadow * 2, inner.height + shadow),
                inner,
            );
            for (left, right) in [
                (0.0, 172.0),
                (0.0, 0.0),
                (0.0, 52.0),
                (172.0, 172.0),
                (320.0, 172.0),
            ] {
                let logical_width = 320.0 + left + right;
                let outer = margins.outer_size(logical_width, 480.0, scale);
                assert_eq!(
                    outer.width - margins.width,
                    (logical_width * scale).round() as u32
                );
                assert_eq!(
                    outer.height - margins.height,
                    (480.0 * scale).round() as u32
                );
            }
        }
        let no_shadow =
            FrameMargins::between(PhysicalSize::new(320, 176), PhysicalSize::new(320, 176));
        assert_eq!(
            no_shadow.outer_size(492.0, 480.0, 1.0),
            PhysicalSize::new(492, 480)
        );
    }
    #[test]
    fn grows_before_revealing_both_panels_and_folds_before_shrinking() {
        let compact = LayoutFrame {
            left: 0.0,
            right: 0.0,
            height: 176.0,
            request: 1,
        };
        let expanded = LayoutFrame {
            left: 172.0,
            right: 172.0,
            height: 480.0,
            request: 1,
        };
        let open = keyframes(compact, expanded);
        assert_eq!(
            (open[0].left, open[0].right, open[0].height),
            (0.0, 0.0, 480.0)
        );
        assert_eq!(
            (open[1].left, open[1].right, open[1].height),
            (172.0, 0.0, 480.0)
        );
        let close = keyframes(expanded, compact);
        assert_eq!(
            (close[1].left, close[1].right, close[1].height),
            (0.0, 0.0, 480.0)
        );
        assert_eq!(close[2].height, 176.0);
        assert_eq!((open[2].left, open[2].right), (172.0, 172.0));
    }
    #[test]
    fn resize_work_is_deducted_and_slow_frames_are_not_queued() {
        use std::time::Duration;
        assert_eq!(
            remaining_frame_budget(Duration::from_millis(8)),
            Duration::from_nanos(8_666_667)
        );
        assert_eq!(
            remaining_frame_budget(Duration::from_millis(24)),
            Duration::ZERO
        );
    }

    #[test]
    fn swapping_sides_without_changing_total_width_still_has_distinct_axes() {
        let start = LayoutFrame {
            left: 172.0,
            right: 0.0,
            height: 480.0,
            request: 1,
        };
        let target = LayoutFrame {
            left: 0.0,
            right: 172.0,
            ..start
        };
        let phases = keyframes(start, target);
        assert_eq!(phases.len(), 2);
        assert_eq!((phases[0].left, phases[0].right), (0.0, 0.0));
        assert_eq!((phases[1].left, phases[1].right), (0.0, 172.0));
    }

    #[test]
    fn easing_has_stable_endpoints_and_never_overshoots() {
        assert_eq!(eased(0.0), 0.0);
        assert_eq!(eased(1.0), 1.0);
        assert!(
            eased(0.05) < 0.01,
            "start gently instead of jumping on the first frame"
        );
        assert!(eased(0.95) > 0.99, "decelerate gently before the next axis");
        for i in 0..100 {
            assert!(eased(i as f64 / 100.0) <= eased((i + 1) as f64 / 100.0));
        }
    }
}
