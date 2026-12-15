//! OS adapter for a temporary, click-through goal. All state is memory-only.
use crate::{
    goal_game::{self, Rect, HEIGHT, WIDTH},
    pointer_companion::Point,
};
use serde::Serialize;
use std::{
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize};

static GOAL: Mutex<Option<Goal>> = Mutex::new(None);
// Only background workers hold this lock; the UI thread must never wait for it.
static VIEW: Mutex<()> = Mutex::new(());
static NEXT: AtomicU64 = AtomicU64::new(1);
const LABEL: &str = "character-goal";
const EVENT: &str = "character-goal-changed";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Impact {
    pub id: u64,
    pub x: f64,
    pub y: f64,
    pub push_x: f64,
    pub push_y: f64,
    pub elapsed_ms: f64,
}
#[derive(Clone, Default, Serialize)]
pub struct View {
    pub visible: bool,
    pub impact: Option<Impact>,
}
struct Goal {
    id: u64,
    monitor: (i32, i32, u32, u32, u64),
    origin: Point,
    factor: f64,
    physical_position: PhysicalPosition<i32>,
    physical_size: PhysicalSize<u32>,
    checked: Instant,
    held: Instant,
    scored: Option<Instant>,
    impact: Option<Impact>,
    released: bool,
    hold_timeout: Duration,
}
#[derive(Clone, Copy)]
pub struct Catch {
    pub position: Point,
    pub push: Point,
    pub floor: f64,
    pub gravity: f64,
}

#[tauri::command]
pub fn get_character_goal() -> View {
    GOAL.lock()
        .ok()
        .and_then(|g| {
            g.as_ref().map(|g| {
                let mut impact = g.impact.clone();
                if let (Some(impact), Some(at)) = (&mut impact, g.scored) {
                    impact.elapsed_ms = at.elapsed().as_secs_f64() * 1000.0;
                }
                View {
                    visible: true,
                    impact,
                }
            })
        })
        .unwrap_or_default()
}
pub(crate) fn publish(app: &AppHandle) {
    let _ = app.emit_to(LABEL, EVENT, get_character_goal());
}

fn make_goal(window: &tauri::WebviewWindow) -> Option<Goal> {
    let cursor = crate::character_window::companion_cursor(window)?;
    let monitor = window
        .monitor_from_point(cursor.x, cursor.y)
        .ok()
        .flatten()?;
    let area = monitor.work_area();
    let dpi = monitor.scale_factor();
    #[cfg(target_os = "macos")]
    let divisor = dpi;
    #[cfg(not(target_os = "macos"))]
    let divisor = 1.0;
    let work = Rect {
        left: area.position.x as f64 / divisor,
        top: area.position.y as f64 / divisor,
        right: (area.position.x as f64 + area.size.width as f64) / divisor,
        bottom: (area.position.y as f64 + area.size.height as f64) / divisor,
    };
    let character_size = crate::character_window::window_logical_size();
    let scale = (character_size / 64.0).clamp(0.85, 1.6);
    let world_dpi = dpi / divisor;
    let factor = (scale * world_dpi)
        .min(((work.right - work.left - 40.0) / WIDTH).max(0.1))
        .min(((work.bottom - work.top - 40.0) / HEIGHT).max(0.1));
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let mut seed = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_nanos() as u64
        ^ id.wrapping_mul(0x9e3779b97f4a7c15);
    if seed == 0 {
        seed = 1;
    }
    let origin = goal_game::place(work, cursor, WIDTH * factor, HEIGHT * factor, &mut seed);
    Some(Goal {
        id,
        monitor: (
            monitor.position().x,
            monitor.position().y,
            monitor.size().width,
            monitor.size().height,
            monitor.scale_factor().to_bits(),
        ),
        origin,
        factor,
        physical_position: PhysicalPosition::new(
            (origin.x * divisor).round() as i32,
            (origin.y * divisor).round() as i32,
        ),
        physical_size: PhysicalSize::new(
            (WIDTH * factor * divisor).round() as u32,
            (HEIGHT * factor * divisor).round() as u32,
        ),
        checked: Instant::now(),
        held: Instant::now(),
        scored: None,
        impact: None,
        released: false,
        hold_timeout: Duration::from_millis(300),
    })
}
fn show(app: &AppHandle, id: u64) {
    let app = app.clone();
    let handle = app.clone();
    let _ = tauri::async_runtime::spawn_blocking(move || {
        let Ok(_view) = VIEW.lock() else {
            return;
        };
        let frame = GOAL.lock().ok().and_then(|g| {
            g.as_ref().filter(|g| g.id == id).map(|g| {
                #[cfg(target_os = "macos")]
                {
                    (
                        tauri::Position::Logical(tauri::LogicalPosition::new(
                            g.origin.x, g.origin.y,
                        )),
                        tauri::Size::Logical(tauri::LogicalSize::new(
                            WIDTH * g.factor,
                            HEIGHT * g.factor,
                        )),
                    )
                }
                #[cfg(not(target_os = "macos"))]
                {
                    (
                        tauri::Position::Physical(g.physical_position),
                        tauri::Size::Physical(g.physical_size),
                    )
                }
            })
        });
        let Some((position, size)) = frame else {
            return;
        };
        if let Ok(window) = crate::window_lifecycle::ensure(&handle, LABEL) {
            // A newer monitor/press may have arrived while the WebView loaded.
            if !GOAL
                .lock()
                .ok()
                .is_some_and(|g| g.as_ref().is_some_and(|g| g.id == id))
            {
                return;
            }
            if window.set_ignore_cursor_events(true).is_err() {
                clear(&handle);
                return;
            }
            let _ = window.set_position(position);
            let _ = window.set_size(size);
            let _ = window.show();
            publish(&handle);
        }
    });
}
#[tauri::command]
pub async fn begin_character_goal(app: AppHandle) -> Result<(), String> {
    if !crate::window_pointer::primary_mouse_button_pressed() {
        return Ok(());
    }
    let window = app
        .get_webview_window("character")
        .ok_or("character unavailable")?;
    if !window.is_visible().unwrap_or(false) {
        return Ok(());
    }
    let goal = make_goal(&window).ok_or("pointer monitor unavailable")?;
    let id = goal.id;
    *GOAL.lock().map_err(|e| e.to_string())? = Some(goal);
    show(&app, id);
    Ok(())
}
#[tauri::command]
pub async fn preview_character_goal(app: AppHandle, vx: f64, vy: f64) -> Result<View, String> {
    if !cfg!(debug_assertions) {
        return Err("Goal preview requires a debug build".into());
    }
    if !vx.is_finite() || !vy.is_finite() {
        return Err("Invalid preview velocity".into());
    }
    let window = app
        .get_webview_window("character")
        .ok_or("character unavailable")?;
    let mut goal = make_goal(&window).ok_or("pointer monitor unavailable")?;
    goal.released = true;
    goal.hold_timeout = Duration::from_secs(10);
    let size = window.outer_size().map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    let divisor = window.scale_factor().map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "macos"))]
    let divisor = 1.0;
    let point = Point {
        x: (goal.origin.x + 120.0 * goal.factor) * divisor - size.width as f64 / 2.0,
        y: (goal.origin.y + 95.0 * goal.factor) * divisor - size.height as f64 / 2.0,
    };
    let id = goal.id;
    *GOAL.lock().map_err(|e| e.to_string())? = Some(goal);
    if vx.hypot(vy) > 0.0 {
        let speed = vx.hypot(vy);
        let from = Point {
            x: point.x - vx / speed * goal_game::WIDTH * divisor,
            y: point.y - vy / speed * goal_game::WIDTH * divisor,
        };
        let _ = receive(&app, &window, from, point, Point { x: vx, y: vy });
    }
    show(&app, id);
    Ok(get_character_goal())
}
pub fn track(app: &AppHandle, window: &tauri::WebviewWindow) {
    {
        let Ok(mut g) = GOAL.lock() else {
            return;
        };
        let Some(g) = g.as_mut() else {
            return;
        };
        if g.released || g.scored.is_some() || g.checked.elapsed() < Duration::from_millis(50) {
            return;
        }
        g.checked = Instant::now();
        g.held = Instant::now();
    }
    let Some(cursor) = crate::character_window::companion_cursor(window) else {
        return;
    };
    let Some(monitor) = window.monitor_from_point(cursor.x, cursor.y).ok().flatten() else {
        return;
    };
    let key = (
        monitor.position().x,
        monitor.position().y,
        monitor.size().width,
        monitor.size().height,
        monitor.scale_factor().to_bits(),
    );
    let changed = GOAL.lock().ok().is_some_and(|g| {
        g.as_ref()
            .is_some_and(|g| g.monitor != key && g.scored.is_none())
    });
    if changed {
        if let Some(next) = make_goal(window) {
            let id = next.id;
            if let Ok(mut g) = GOAL.lock() {
                *g = Some(next);
            }
            show(app, id);
        }
    }
}
pub fn clear(app: &AppHandle) {
    let removed = GOAL.lock().ok().and_then(|mut g| g.take()).is_some();
    if !removed {
        return;
    }
    publish(app);
    let app = app.clone();
    let handle = app.clone();
    let _ = tauri::async_runtime::spawn_blocking(move || {
        let Ok(_view) = VIEW.lock() else {
            return;
        };
        if GOAL.lock().ok().is_some_and(|g| g.is_none()) {
            crate::window_lifecycle::destroy(&handle, LABEL);
        }
    });
}
pub fn release() {
    if let Ok(mut g) = GOAL.lock() {
        if let Some(g) = g.as_mut() {
            g.released = true;
        }
    }
}

pub fn poll(app: &AppHandle, window: &tauri::WebviewWindow, dragging: bool, flying: bool) {
    if GOAL.lock().map(|g| g.is_none()).unwrap_or(true) {
        return;
    }
    if crate::window_pointer::primary_mouse_button_pressed() {
        track(app, window);
    } else {
        release();
    }
    let expired = GOAL.lock().ok().is_some_and(|g| {
        g.as_ref().is_some_and(|g| match g.scored {
            Some(at) => at.elapsed() > Duration::from_millis(1400),
            None => !dragging && !flying && g.held.elapsed() > g.hold_timeout,
        })
    });
    if expired {
        clear(app);
    }
}
/// Inputs are physical window positions and logical velocity. The view receives
/// only canonical local coordinates, never desktop geometry or pointer history.
pub fn receive(
    app: &AppHandle,
    window: &tauri::WebviewWindow,
    from: Point,
    to: Point,
    velocity: Point,
) -> Option<Catch> {
    let size = window.outer_size().ok()?;
    let dpi = window.scale_factor().ok()?;
    let result = receive_frame(size, dpi, from, to, velocity)?;
    publish(app);
    Some(result)
}
pub fn receive_frame(
    size: PhysicalSize<u32>,
    dpi: f64,
    from: Point,
    to: Point,
    velocity: Point,
) -> Option<Catch> {
    #[cfg(target_os = "macos")]
    let divisor = dpi;
    #[cfg(not(target_os = "macos"))]
    let divisor = 1.0;
    let mut guard = GOAL.lock().ok()?;
    let g = guard.as_mut()?;
    if g.scored.is_some() {
        return None;
    }
    let local = |p: Point| {
        goal_game::local_center(
            g.origin,
            g.factor,
            Point {
                x: p.x / divisor,
                y: p.y / divisor,
            },
            Point {
                x: size.width as f64 / divisor,
                y: size.height as f64 / divisor,
            },
        )
    };
    let radius = size.width.max(size.height) as f64 / divisor / g.factor * 0.35;
    let hit = if velocity.x.hypot(velocity.y) < 1.0 {
        goal_game::dropped(local(to), radius)
    } else {
        goal_game::enter(local(from), local(to), radius)
    }?;
    let push = goal_game::impulse(Point {
        x: velocity.x * dpi / divisor / g.factor,
        y: velocity.y * dpi / divisor / g.factor,
    });
    g.scored = Some(Instant::now());
    g.impact = Some(Impact {
        id: g.id,
        x: hit.x,
        y: hit.y,
        push_x: push.x,
        push_y: push.y,
        elapsed_ms: 0.0,
    });
    let result = Catch {
        floor: (g.origin.y + goal_game::MOUTH.bottom * g.factor) * divisor
            - size.height as f64 * 0.85,
        gravity: 420.0 * g.factor * divisor,
        position: Point {
            x: (g.origin.x + hit.x * g.factor) * divisor - size.width as f64 / 2.0,
            y: (g.origin.y + hit.y * g.factor) * divisor - size.height as f64 / 2.0,
        },
        push: Point {
            x: push.x * g.factor * divisor,
            y: push.y * g.factor * divisor,
        },
    };
    drop(guard);
    Some(result)
}
