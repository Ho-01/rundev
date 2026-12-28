use serde::Serialize;
use sqlx::SqlitePool;
use std::sync::atomic::{AtomicBool, AtomicI8, AtomicU64, Ordering};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition,
};

use crate::database::AppState;
use crate::file_drop;
use crate::pointer_companion::{Bounds, Companion, FollowPreferences, Frame, Point};

use crate::window_pointer::primary_mouse_button_pressed;

const VISIBLE_KEY: &str = "character.window.visible";
const X_KEY: &str = "character.window.x";
const Y_KEY: &str = "character.window.y";
const LAYOUT_KEY: &str = "character.window.layout";
const COMPACT_LAYOUT: &str = "compact-v2";
const FOLLOW_POINTER_KEY: &str = "character.window.follow_pointer";
const FOLLOW_PREFERENCES_KEY: &str = "character.window.pointer_preferences";
const ROAMING_KEY: &str = "character.window.roaming";
const SIZE_KEY: &str = "character.window.size";
const MOTION_EVENT: &str = "character-window-motion-changed";
const DRAG_END_EVENT: &str = "character-window-drag-ended";
const ROAM_IDLE_MIN_MS: u64 = 1_200;
const ROAM_IDLE_MAX_MS: u64 = 7_800;
const ROAM_SPEED_MIN: f64 = 140.0;
const ROAM_SPEED_MAX: f64 = 360.0;
const ROAM_AREA_INSET_RATIO: f64 = 0.12;
const DEFAULT_WINDOW_LOGICAL_SIZE: f64 = 48.0;
const MIN_WINDOW_LOGICAL_SIZE: f64 = 36.0;
const MAX_WINDOW_LOGICAL_SIZE: f64 = 128.0;
const FILE_DROP_MAX_LOGICAL_SIZE: f64 = 160.0;
const FILE_DROP_SIZE_SCALE: f64 = 88.0 / DEFAULT_WINDOW_LOGICAL_SIZE;
const FILE_DROP_GROW_MS: u64 = 15;
const FILE_DROP_SHRINK_MS: u64 = 10;
const FILE_DROP_RESIZE_FRAME_MS: u64 = 14;

static FOLLOW_POINTER: AtomicBool = AtomicBool::new(false);
static ROAMING: AtomicBool = AtomicBool::new(false);
static MOVING: AtomicBool = AtomicBool::new(false);
static MOTION_DIRECTION: AtomicI8 = AtomicI8::new(1);
static CONTEXT_MENU_OPEN: AtomicBool = AtomicBool::new(false);
static DRAGGING: AtomicBool = AtomicBool::new(false);
static DRAG_SESSION: AtomicU64 = AtomicU64::new(0);
static RESIZING: AtomicBool = AtomicBool::new(false);
static WINDOW_LOGICAL_SIZE_BITS: AtomicU64 = AtomicU64::new(DEFAULT_WINDOW_LOGICAL_SIZE.to_bits());
static FILE_DROP_ACTIVE: AtomicBool = AtomicBool::new(false);
static FOLLOW_PREFERENCES: std::sync::Mutex<FollowPreferences> =
    std::sync::Mutex::new(FollowPreferences::DEFAULT);

static THROW: std::sync::Mutex<Option<ActiveThrow>> = std::sync::Mutex::new(None);
static DRAG_TRACKER: std::sync::Mutex<Option<(Instant, crate::throw_motion::DragVelocity)>> =
    std::sync::Mutex::new(None);
static DRAG_SPRING: std::sync::Mutex<Option<crate::throw_motion::ElasticDrag>> =
    std::sync::Mutex::new(None);
static FINISHED_DRAG: AtomicU64 = AtomicU64::new(0);
const THROW_EVENT: &str = "character-window-throw-changed";
fn clear_drag_tension(app: &AppHandle) {
    if let Ok(mut spring) = DRAG_SPRING.lock() {
        *spring = None;
    }
    if let Ok(mut samples) = DRAG_TRACKER.lock() {
        *samples = None;
    }
    let _ = app.emit(THROW_EVENT, get_character_throw_state());
}

struct ActiveThrow {
    area: (i32, i32, u32, u32),
    size: tauri::PhysicalSize<u32>,
    caught: Option<crate::goal_game::NetBall>,
    preview_origin: Option<PhysicalPosition<i32>>,
    motion: crate::throw_motion::Flight,
    scale: f64,
    tick: Instant,
    emitted: Instant,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterThrowState {
    flying: bool,
    charging: bool,
    spin_rate: f64,
    impacts: u32,
}
fn throw_view(active: &ActiveThrow) -> CharacterThrowState {
    CharacterThrowState {
        flying: true,
        charging: false,
        spin_rate: if let Some(ball) = active.caught {
            active.motion.spin * 0.4 * (1.0 - ball.age / 0.8).max(0.0)
        } else {
            active.motion.rotation_rate()
        },
        impacts: active.motion.impacts,
    }
}
#[tauri::command]
pub fn get_character_throw_state() -> CharacterThrowState {
    let flight = THROW.lock().ok().and_then(|a| a.as_ref().map(throw_view));
    if let Some(view) = flight {
        return view;
    }
    let rate = if DRAGGING.load(Ordering::Relaxed) {
        DRAG_SPRING
            .lock()
            .ok()
            .and_then(|spring| spring.as_ref().map(|s| s.rotation_rate()))
            .unwrap_or(0.0)
    } else {
        0.0
    };
    CharacterThrowState {
        flying: false,
        charging: rate != 0.0,
        spin_rate: rate,
        impacts: 0,
    }
}

fn cancel_throw(app: &AppHandle) {
    let canceled = THROW.lock().map(|mut active| active.take()).unwrap_or(None);
    if let Some(canceled) = canceled {
        if let (Some(origin), Some(window)) =
            (canceled.preview_origin, app.get_webview_window("character"))
        {
            let _ = window.set_position(origin);
        }
        let _ = app.emit(THROW_EVENT, get_character_throw_state());
        emit_motion(app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
    }
}
fn launch_motion(
    app: &AppHandle,
    velocity: Point,
    reception: Option<crate::goal_window::Catch>,
    curve: f64,
    rotation: f64,
) -> Result<(), String> {
    let window = app
        .get_webview_window("character")
        .ok_or("character window is unavailable")?;
    if !window.is_visible().unwrap_or(false)
        || FILE_DROP_ACTIVE.load(Ordering::Relaxed)
        || RESIZING.load(Ordering::Relaxed)
    {
        return Ok(());
    }
    resize_character_window_centered(&window, window_logical_size())?;
    let p = window.outer_position().map_err(|e| e.to_string())?;
    let size = window.outer_size().map_err(|e| e.to_string())?;
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let monitor = companion_cursor(&window)
        .and_then(|cursor| window.monitor_from_point(cursor.x, cursor.y).ok().flatten())
        .or_else(|| window.current_monitor().ok().flatten())
        .ok_or("monitor is unavailable")?;
    let area = monitor.work_area();
    let gap = 2.0;
    let bounds = Bounds {
        left: area.position.x as f64 / scale + gap,
        top: area.position.y as f64 / scale + gap,
        right: (area.position.x as f64 + area.size.width as f64 - size.width as f64) / scale - gap,
        bottom: (area.position.y as f64 + area.size.height as f64 - size.height as f64) / scale
            - gap,
    };
    let motion = crate::throw_motion::Flight::new(
        Point {
            x: p.x as f64 / scale,
            y: p.y as f64 / scale,
        },
        velocity,
        bounds,
    )
    .with_curve(curve)
    .with_rotation(rotation);
    *THROW.lock().map_err(|e| e.to_string())? = Some(ActiveThrow {
        area: (
            area.position.x,
            area.position.y,
            area.size.width,
            area.size.height,
        ),
        size,
        caught: reception.map(|catch| {
            crate::goal_game::NetBall::new(catch.position, catch.push, catch.floor, catch.gravity)
        }),
        preview_origin: None,
        motion,
        scale,
        tick: Instant::now(),
        emitted: Instant::now(),
    });
    emit_motion(app, true, if velocity.x < 0.0 { -1 } else { 1 });
    let _ = app.emit(THROW_EVENT, get_character_throw_state());
    Ok(())
}
#[tauri::command]
pub fn preview_character_throw(
    app: AppHandle,
    vx: f64,
    vy: f64,
    curve: Option<f64>,
    spin_rate: Option<f64>,
) -> Result<(), String> {
    if !cfg!(debug_assertions) {
        return Err("Throw preview requires a debug build".into());
    }
    if !vx.is_finite() || !vy.is_finite() {
        return Err("Invalid throw velocity".into());
    }
    let speed = vx.hypot(vy);
    if speed < crate::throw_motion::RELEASE_SPEED {
        return Err("Preview throw is too slow".into());
    }
    let factor = (crate::throw_motion::MAX_SPEED / speed).min(1.0);
    let origin = app
        .get_webview_window("character")
        .and_then(|w| w.outer_position().ok());
    launch_motion(
        &app,
        Point {
            x: vx * factor,
            y: vy * factor,
        },
        None,
        curve.unwrap_or(0.0),
        spin_rate.unwrap_or(0.0),
    )?;
    if let Ok(mut active) = THROW.lock() {
        if let Some(active) = active.as_mut() {
            active.preview_origin = origin;
        }
    }
    Ok(())
}
fn tick_throw(app: &AppHandle, window: &tauri::WebviewWindow) -> Option<bool> {
    if THROW.lock().ok()?.is_none() {
        return None;
    }
    // OS access must precede the motion mutex: sync commands can run on the UI
    // thread and cancel a throw while these getters dispatch to that thread.
    let goal_size = window.outer_size().ok()?;
    let goal_dpi = window.scale_factor().ok()?;
    let mut scored = false;
    let (position, live, notify, view, preview) = {
        let mut guard = THROW.lock().ok()?;
        let active = guard.as_mut()?;
        if active.size != goal_size {
            active.size = goal_size;
            let (x, y, width, height) = active.area;
            active.motion.set_bounds(Bounds {
                left: x as f64 / active.scale + 2.0,
                top: y as f64 / active.scale + 2.0,
                right: (x as f64 + width as f64 - goal_size.width as f64) / active.scale - 2.0,
                bottom: (y as f64 + height as f64 - goal_size.height as f64) / active.scale - 2.0,
            });
        }
        let now = Instant::now();
        let dt = now.duration_since(active.tick).as_secs_f64();
        active.tick = now;
        let impacts = active.motion.impacts;
        let live = if let Some(ball) = active.caught.as_mut() {
            let live = ball.step(dt);
            active.motion.position = Point {
                x: ball.position.x / active.scale,
                y: ball.position.y / active.scale,
            };
            live
        } else {
            let from = Point {
                x: active.motion.position.x * active.scale,
                y: active.motion.position.y * active.scale,
            };
            let velocity = active.motion.velocity;
            let live = active.motion.step(dt);
            let to = Point {
                x: active.motion.position.x * active.scale,
                y: active.motion.position.y * active.scale,
            };
            if let Some(catch) = crate::goal_window::receive_frame(
                goal_size,
                goal_dpi,
                from,
                to,
                Point {
                    x: velocity.x * active.scale / goal_dpi,
                    y: velocity.y * active.scale / goal_dpi,
                },
            ) {
                scored = true;
                active.caught = Some(crate::goal_game::NetBall::new(
                    catch.position,
                    catch.push,
                    catch.floor,
                    catch.gravity,
                ));
                active.motion.position = Point {
                    x: catch.position.x / active.scale,
                    y: catch.position.y / active.scale,
                };
                true
            } else {
                live
            }
        };
        let mut position = PhysicalPosition::new(
            (active.motion.position.x * active.scale).round() as i32,
            (active.motion.position.y * active.scale).round() as i32,
        );
        let notify = !live
            || active.motion.impacts != impacts
            || active.emitted.elapsed() >= Duration::from_millis(100);
        if notify {
            active.emitted = now;
        }
        let mut view = throw_view(active);
        view.flying = live;
        let preview = active.preview_origin.is_some();
        if !live {
            if let Some(origin) = active.preview_origin {
                position = origin;
            }
            view.spin_rate = 0.0;
            *guard = None;
        }
        (position, live, notify, view, preview)
    };
    if scored {
        crate::goal_window::publish(app);
    }
    if !DRAGGING.load(Ordering::Relaxed) {
        let _ = window.set_position(position);
    }
    if notify {
        let _ = app.emit(THROW_EVENT, view);
    }
    if !live {
        emit_motion(app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
    }
    if !live && !preview {
        let app = app.clone();
        let pool = app.state::<AppState>().pool.clone();
        tauri::async_runtime::spawn(async move {
            let _ = save_current_position(&app, &pool).await;
        });
    }
    Some(live)
}
fn sample_drag(window: &tauri::WebviewWindow) -> Option<tauri::PhysicalPosition<f64>> {
    if let Ok(p) = window.cursor_position() {
        if let Ok(mut tracker) = DRAG_TRACKER.lock() {
            if let Some((start, history)) = tracker.as_mut() {
                history.sample(start.elapsed().as_millis() as u64, Point { x: p.x, y: p.y });
            }
        }
        return Some(p);
    }
    None
}
fn complete_drag(app: &AppHandle, cancel: bool) -> Result<(), String> {
    let session = DRAG_SESSION.load(Ordering::SeqCst);
    let previous = FINISHED_DRAG.load(Ordering::SeqCst);
    if session == 0
        || previous >= session
        || FINISHED_DRAG
            .compare_exchange(previous, session, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
    {
        return Ok(());
    }
    crate::goal_window::release();
    DRAGGING.store(false, Ordering::SeqCst);
    if let Some(window) = app.get_webview_window("character") {
        let pointer = sample_drag(&window);
        let dpi = window.scale_factor().unwrap_or(1.0);
        let cursor_velocity = DRAG_TRACKER
            .lock()
            .ok()
            .and_then(|mut h| h.take())
            .and_then(|(_, mut h)| if cancel { None } else { h.release_scaled(dpi) });
        let spring = DRAG_SPRING.lock().ok().and_then(|mut s| s.take());
        let curve = spring.as_ref().map_or(0.0, |spring| spring.curve());
        let rotation = spring.as_ref().map_or(0.0, |spring| spring.rotation_rate());
        let velocity = if cancel {
            None
        } else {
            match (spring, pointer) {
                (Some(spring), Some(pointer)) => spring.release(
                    cursor_velocity,
                    Point {
                        x: pointer.x,
                        y: pointer.y,
                    },
                    dpi,
                ),
                _ => cursor_velocity,
            }
        };
        resize_character_window_centered(&window, window_logical_size())?;
        if velocity.is_none() {
            let _ = app.emit(THROW_EVENT, get_character_throw_state());
        }
        if let Some(velocity) = velocity {
            launch_motion(app, velocity, None, curve, rotation)?;
        } else {
            let reception = if !cancel {
                window.outer_position().ok().and_then(|p| {
                    let point = Point {
                        x: p.x as f64,
                        y: p.y as f64,
                    };
                    crate::goal_window::receive(
                        app,
                        &window,
                        point,
                        point,
                        Point { x: 0.0, y: 0.0 },
                    )
                })
            } else {
                None
            };
            if let Some(reception) = reception {
                launch_motion(app, Point { x: 0.0, y: 0.0 }, Some(reception), 0.0, 0.0)?;
            } else {
                let app = app.clone();
                let pool = app.state::<AppState>().pool.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = save_current_position(&app, &pool).await;
                });
            }
        }
    } else {
        clear_drag_tension(&app);
    }
    Ok(())
}

#[tauri::command]
pub fn get_follow_preferences() -> FollowPreferences {
    *FOLLOW_PREFERENCES
        .lock()
        .unwrap_or_else(|error| error.into_inner())
}

#[tauri::command]
pub async fn set_follow_preferences(
    preferences: FollowPreferences,
    state: tauri::State<'_, AppState>,
) -> Result<FollowPreferences, String> {
    let preferences = persist_follow_preferences(&state.pool, preferences).await?;
    *FOLLOW_PREFERENCES
        .lock()
        .unwrap_or_else(|error| error.into_inner()) = preferences;
    Ok(preferences)
}

async fn load_follow_preferences(pool: &SqlitePool) -> Result<FollowPreferences, String> {
    Ok(setting(pool, FOLLOW_PREFERENCES_KEY)
        .await?
        .and_then(|text| serde_json::from_str::<FollowPreferences>(&text).ok())
        .and_then(|preferences| preferences.validate().ok())
        .unwrap_or(FollowPreferences::DEFAULT))
}

async fn persist_follow_preferences(
    pool: &SqlitePool,
    preferences: FollowPreferences,
) -> Result<FollowPreferences, String> {
    let preferences = preferences.validate()?;
    save_setting(
        pool,
        FOLLOW_PREFERENCES_KEY,
        serde_json::to_string(&preferences).map_err(|e| e.to_string())?,
    )
    .await?;
    Ok(preferences)
}

fn clamp_window_logical_size(size: f64) -> f64 {
    if size.is_finite() {
        size.clamp(MIN_WINDOW_LOGICAL_SIZE, MAX_WINDOW_LOGICAL_SIZE)
    } else {
        DEFAULT_WINDOW_LOGICAL_SIZE
    }
}

pub(crate) fn window_logical_size() -> f64 {
    clamp_window_logical_size(f64::from_bits(
        WINDOW_LOGICAL_SIZE_BITS.load(Ordering::Relaxed),
    ))
}

fn set_window_logical_size(size: f64) -> f64 {
    let size = clamp_window_logical_size(size);
    WINDOW_LOGICAL_SIZE_BITS.store(size.to_bits(), Ordering::Relaxed);
    size
}

fn file_drop_logical_size_for(base_size: f64) -> f64 {
    (clamp_window_logical_size(base_size) * FILE_DROP_SIZE_SCALE)
        .min(FILE_DROP_MAX_LOGICAL_SIZE)
        .max(clamp_window_logical_size(base_size))
}

fn file_drop_logical_size() -> f64 {
    file_drop_logical_size_for(window_logical_size())
}

fn resize_character_window_centered(
    window: &tauri::WebviewWindow,
    logical_size: f64,
) -> Result<(), String> {
    let previous_position = window.outer_position().map_err(|error| error.to_string())?;
    let previous_size = window.outer_size().map_err(|error| error.to_string())?;
    window
        .set_size(LogicalSize::new(logical_size, logical_size))
        .map_err(|error| error.to_string())?;
    let resized = window.outer_size().map_err(|error| error.to_string())?;
    let width_delta = i32::try_from(resized.width)
        .unwrap_or(i32::MAX)
        .saturating_sub(i32::try_from(previous_size.width).unwrap_or(i32::MAX));
    let height_delta = i32::try_from(resized.height)
        .unwrap_or(i32::MAX)
        .saturating_sub(i32::try_from(previous_size.height).unwrap_or(i32::MAX));
    window
        .set_position(PhysicalPosition::new(
            previous_position.x.saturating_sub(width_delta / 2),
            previous_position.y.saturating_sub(height_delta / 2),
        ))
        .map_err(|error| error.to_string())
}

fn resize_character_window_from_bottom_left(
    window: &tauri::WebviewWindow,
    logical_size: f64,
) -> Result<(), String> {
    let previous_position = window.outer_position().map_err(|error| error.to_string())?;
    let previous_size = window.outer_size().map_err(|error| error.to_string())?;
    window
        .set_size(LogicalSize::new(logical_size, logical_size))
        .map_err(|error| error.to_string())?;
    let resized = window.outer_size().map_err(|error| error.to_string())?;
    let previous_width = i32::try_from(previous_size.width).unwrap_or(i32::MAX);
    let resized_width = i32::try_from(resized.width).unwrap_or(i32::MAX);
    window
        .set_position(PhysicalPosition::new(
            previous_position
                .x
                .saturating_add(previous_width.saturating_sub(resized_width)),
            previous_position.y,
        ))
        .map_err(|error| error.to_string())
}

pub fn is_pointer_following() -> bool {
    FOLLOW_POINTER.load(Ordering::Relaxed)
}

pub fn is_roaming() -> bool {
    ROAMING.load(Ordering::Relaxed)
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterWindowState {
    pub visible: bool,
    pub follow_pointer: bool,
    pub roaming: bool,
    pub moving: bool,
    pub direction: i8,
    pub size: f64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterMotionState {
    pub moving: bool,
    pub direction: i8,
}

pub async fn restore(app: &AppHandle, pool: &SqlitePool) -> Result<(), String> {
    restore_preferences(pool).await?;
    crate::tray::set_pointer_following(is_pointer_following());
    crate::tray::set_roaming(is_roaming());
    if setting(pool, VISIBLE_KEY).await?.as_deref() != Some("true") {
        return Ok(());
    }
    restore_window(app, pool).await
}

async fn restore_preferences(pool: &SqlitePool) -> Result<(), String> {
    let preferences = load_follow_preferences(pool).await?;
    crate::quiet_space::restore(pool).await;
    *FOLLOW_PREFERENCES
        .lock()
        .unwrap_or_else(|error| error.into_inner()) = preferences;
    set_window_logical_size(
        setting(pool, SIZE_KEY)
            .await?
            .and_then(|value| value.parse().ok())
            .unwrap_or(DEFAULT_WINDOW_LOGICAL_SIZE),
    );
    FOLLOW_POINTER.store(
        setting(pool, FOLLOW_POINTER_KEY).await?.as_deref() == Some("true"),
        Ordering::Relaxed,
    );
    ROAMING.store(
        setting(pool, ROAMING_KEY).await?.as_deref() == Some("true") && !is_pointer_following(),
        Ordering::Relaxed,
    );
    Ok(())
}

async fn restore_window(app: &AppHandle, pool: &SqlitePool) -> Result<(), String> {
    let window =
        crate::window_lifecycle::ensure(app, "character").map_err(|error| error.to_string())?;
    FILE_DROP_ACTIVE.store(false, Ordering::Relaxed);
    DRAGGING.store(false, Ordering::Relaxed);
    clear_drag_tension(&app);
    RESIZING.store(false, Ordering::Relaxed);
    let size = setting(pool, SIZE_KEY)
        .await?
        .and_then(|value| value.parse::<f64>().ok())
        .map(set_window_logical_size)
        .unwrap_or_else(|| set_window_logical_size(DEFAULT_WINDOW_LOGICAL_SIZE));
    window
        .set_size(LogicalSize::new(size, size))
        .map_err(|error| error.to_string())?;
    FOLLOW_POINTER.store(
        setting(pool, FOLLOW_POINTER_KEY).await?.as_deref() == Some("true"),
        Ordering::Relaxed,
    );
    ROAMING.store(
        setting(pool, ROAMING_KEY).await?.as_deref() == Some("true")
            && !FOLLOW_POINTER.load(Ordering::Relaxed),
        Ordering::Relaxed,
    );
    let compact_layout = setting(pool, LAYOUT_KEY).await?.as_deref() == Some(COMPACT_LAYOUT);
    let x = (if compact_layout {
        setting(pool, X_KEY).await?
    } else {
        None
    })
    .and_then(|value| value.parse::<i32>().ok());
    let y = (if compact_layout {
        setting(pool, Y_KEY).await?
    } else {
        None
    })
    .and_then(|value| value.parse::<i32>().ok());
    if let (Some(x), Some(y)) = (x, y) {
        window
            .set_position(PhysicalPosition::new(x, y))
            .map_err(|error| error.to_string())?;
    }
    if setting(pool, VISIBLE_KEY).await?.as_deref() == Some("true") {
        window.show().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn get_state(state: tauri::State<'_, AppState>) -> Result<CharacterWindowState, String> {
    Ok(CharacterWindowState {
        visible: setting(&state.pool, VISIBLE_KEY).await?.as_deref() == Some("true"),
        follow_pointer: FOLLOW_POINTER.load(Ordering::Relaxed),
        roaming: ROAMING.load(Ordering::Relaxed),
        moving: MOVING.load(Ordering::Relaxed),
        direction: MOTION_DIRECTION.load(Ordering::Relaxed),
        size: window_logical_size(),
    })
}

#[tauri::command]
pub async fn set_visible(
    visible: bool,
    app: AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<CharacterWindowState, String> {
    let _focus = crate::window_lifecycle::preserve_main_focus(&app);
    if visible {
        restore_window(&app, &state.pool).await?;
    }
    let window = app.get_webview_window("character");
    if let Some(window) = window {
        let size = window_logical_size();
        window
            .set_size(LogicalSize::new(size, size))
            .map_err(|error| error.to_string())?;
        if visible {
            if setting(&state.pool, LAYOUT_KEY).await?.as_deref() != Some(COMPACT_LAYOUT)
                || setting(&state.pool, X_KEY).await?.is_none()
                || setting(&state.pool, Y_KEY).await?.is_none()
            {
                position_near_main(&app, &window);
                let position = window.outer_position().map_err(|error| error.to_string())?;
                save_setting(&state.pool, X_KEY, position.x.to_string()).await?;
                save_setting(&state.pool, Y_KEY, position.y.to_string()).await?;
                save_setting(&state.pool, LAYOUT_KEY, COMPACT_LAYOUT.to_string()).await?;
            }
            window.show()
        } else {
            window.hide()
        }
        .map_err(|error| error.to_string())?;
        if !visible {
            save_current_position(&app, &state.pool).await?;
        }
    }
    save_setting(&state.pool, VISIBLE_KEY, visible.to_string()).await?;
    if !visible {
        crate::goal_window::clear(&app);
        cancel_throw(&app);
        DRAGGING.store(false, Ordering::Relaxed);
        clear_drag_tension(&app);
        RESIZING.store(false, Ordering::Relaxed);
        FILE_DROP_ACTIVE.store(false, Ordering::Relaxed);
        emit_motion(&app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
    }
    let next = CharacterWindowState {
        visible,
        follow_pointer: FOLLOW_POINTER.load(Ordering::Relaxed),
        roaming: ROAMING.load(Ordering::Relaxed),
        moving: MOVING.load(Ordering::Relaxed),
        direction: MOTION_DIRECTION.load(Ordering::Relaxed),
        size: window_logical_size(),
    };
    let _ = app.emit("character-window-state-changed", &next);
    if !visible {
        crate::window_lifecycle::destroy(&app, "character-salary");
        crate::window_lifecycle::destroy(&app, "character");
    }
    Ok(next)
}

pub fn start_pointer_follower(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut last_position = None;
        let mut roam_segment: Option<RoamSegment> = None;
        let mut next_roam_at = Instant::now();
        let mut was_dragging = false;
        let follow_started = Instant::now();
        let mut follow_profile = (Instant::now(), String::new());
        let mut previous_follow_preferences = get_follow_preferences();
        let mut quiet_planner = crate::quiet_space::Planner::new();
        let mut quiet_segment: Option<RoamSegment> = None;
        let mut quiet_hold: Option<(Instant, PhysicalPosition<f64>)> = None;
        let mut quiet_follow_origin: Option<PhysicalPosition<f64>> = None;
        let mut companion = Companion::new(
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_or(1, |value| value.as_nanos() as u64),
        );
        let mut random_state = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_nanos() as u64)
            .unwrap_or(0)
            ^ 0x9e37_79b9;
        loop {
            let Some(window) = app.get_webview_window("character") else {
                crate::goal_window::clear(&app);
                cancel_throw(&app);
                quiet_planner.interrupt();
                quiet_segment = None;
                quiet_hold = None;
                companion.reset();
                last_position = None;
                tokio::time::sleep(std::time::Duration::from_millis(250)).await;
                continue;
            };
            if !window.is_visible().unwrap_or(false) {
                crate::goal_window::clear(&app);
                cancel_throw(&app);
                quiet_planner.interrupt();
                quiet_segment = None;
                quiet_hold = None;
                companion.reset();
                if roam_segment.take().is_some() {
                    emit_motion(&app, false, 1);
                }
                last_position = None;
                tokio::time::sleep(std::time::Duration::from_millis(250)).await;
                continue;
            }

            if DRAGGING.load(Ordering::Relaxed)
                || RESIZING.load(Ordering::Relaxed)
                || FILE_DROP_ACTIVE.load(Ordering::Relaxed)
                || CONTEXT_MENU_OPEN.load(Ordering::Relaxed)
            {
                cancel_throw(&app);
            }
            crate::goal_window::poll(
                &app,
                &window,
                DRAGGING.load(Ordering::Relaxed),
                get_character_throw_state().flying,
            );
            let throw_tick = Instant::now();
            if let Some(live) = tick_throw(&app, &window) {
                quiet_planner.interrupt();
                quiet_segment = None;
                quiet_hold = None;
                quiet_follow_origin = None;
                roam_segment = None;
                companion.reset();
                last_position = None;
                was_dragging = false;
                if !live {
                    next_roam_at = Instant::now() + Duration::from_millis(900);
                }
                let wait = Duration::from_nanos(16_666_667).saturating_sub(throw_tick.elapsed());
                if !wait.is_zero() {
                    tokio::time::sleep(wait).await;
                }
                continue;
            }

            if DRAGGING.load(Ordering::Relaxed)
                || RESIZING.load(Ordering::Relaxed)
                || FILE_DROP_ACTIVE.load(Ordering::Relaxed)
                || (FOLLOW_POINTER.load(Ordering::Relaxed) && primary_mouse_button_pressed())
            {
                quiet_planner.interrupt();
                quiet_segment = None;
                quiet_hold = None;
                if roam_segment.take().is_some() {
                    emit_motion(&app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
                }
                last_position = None;
                companion.reset();
                if MOVING.load(Ordering::Relaxed) {
                    emit_motion(&app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
                }
                was_dragging = true;
                tokio::time::sleep(Duration::from_millis(33)).await;
                continue;
            }
            if was_dragging {
                was_dragging = false;
                next_roam_at = Instant::now() + next_roam_delay(&mut random_state);
            }

            let automatic =
                FOLLOW_POINTER.load(Ordering::Relaxed) || ROAMING.load(Ordering::Relaxed);
            if automatic
                && (follow_profile.1.is_empty()
                    || follow_profile.0.elapsed() >= Duration::from_secs(2))
            {
                let pool = app.state::<AppState>().pool.clone();
                if let Ok(selection) = crate::runner_skins::selection(&pool).await {
                    follow_profile.1 = if selection.skin_id == "default" {
                        selection.runner_id
                    } else {
                        format!("{}/{}", selection.runner_id, selection.skin_id)
                    };
                }
                follow_profile.0 = Instant::now();
            }
            if quiet_segment.is_some()
                && FOLLOW_POINTER.load(Ordering::Relaxed)
                && (get_follow_preferences() != previous_follow_preferences
                    || quiet_follow_origin.is_some_and(|origin| {
                        window.cursor_position().is_ok_and(|point| {
                            (point.x - origin.x).hypot(point.y - origin.y)
                                > 40.0 * window.scale_factor().unwrap_or(1.0)
                        })
                    }))
            {
                quiet_segment = None;
                quiet_hold = None;
                companion.reset();
                quiet_planner.interrupt();
                emit_motion(&app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
            }
            if !automatic
                || !crate::quiet_space::enabled()
                || CONTEXT_MENU_OPEN.load(Ordering::Relaxed)
            {
                quiet_planner.interrupt();
                if quiet_segment.take().is_some() {
                    emit_motion(&app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
                }
                quiet_hold = None;
            }
            if let Some(destination) = quiet_planner.tick(
                &app,
                &window,
                automatic
                    && quiet_segment.is_none()
                    && !MOVING.load(Ordering::Relaxed)
                    && !CONTEXT_MENU_OPEN.load(Ordering::Relaxed),
            ) {
                if let Ok(from) = window.outer_position() {
                    let to = PhysicalPosition::new(destination.x, destination.y);
                    let distance = f64::from(to.x - from.x).hypot(f64::from(to.y - from.y));
                    if distance >= 24.0 * window.scale_factor().unwrap_or(1.0) {
                        let size = window
                            .outer_size()
                            .map_or(48.0, |size| f64::from(size.width));
                        let scale = window.scale_factor().unwrap_or(1.0);
                        let speed = (walk_speed_for_runner(&follow_profile.1, size)
                            .unwrap_or(80.0 * scale)
                            * 2.5)
                            .clamp(180.0 * scale, 300.0 * scale);
                        quiet_segment = Some(RoamSegment {
                            from,
                            to,
                            started: Instant::now(),
                            duration: Duration::from_secs_f64((distance / speed).max(0.35)),
                            arc_height: 0.0,
                            direction: if to.x >= from.x { 1 } else { -1 },
                            grounded_walk: true,
                        });
                        quiet_follow_origin = window.cursor_position().ok();
                        companion.reset();
                        roam_segment = None;
                        quiet_planner.interrupt();
                        emit_motion(&app, true, if to.x >= from.x { 1 } else { -1 });
                    }
                }
            }
            if let Some(segment) = quiet_segment.as_ref() {
                let progress = (segment.started.elapsed().as_secs_f64()
                    / segment.duration.as_secs_f64())
                .clamp(0.0, 1.0);
                let eased = progress * progress * (3.0 - 2.0 * progress);
                let position = PhysicalPosition::new(
                    (f64::from(segment.from.x) + f64::from(segment.to.x - segment.from.x) * eased)
                        .round() as i32,
                    (f64::from(segment.from.y) + f64::from(segment.to.y - segment.from.y) * eased)
                        .round() as i32,
                );
                let _ = window.set_position(position);
                last_position = Some(position);
                if progress >= 1.0 {
                    emit_motion(&app, false, segment.direction);
                    quiet_segment = None;
                    quiet_planner.arrived();
                    quiet_hold = window
                        .cursor_position()
                        .ok()
                        .map(|point| (Instant::now(), point));
                    next_roam_at = Instant::now() + Duration::from_secs(15);
                }
                tokio::time::sleep(Duration::from_millis(33)).await;
                continue;
            }
            if let Some((since, origin)) = quiet_hold {
                let pointer_moved = FOLLOW_POINTER.load(Ordering::Relaxed)
                    && window.cursor_position().is_ok_and(|p| {
                        (p.x - origin.x).hypot(p.y - origin.y)
                            > 40.0 * window.scale_factor().unwrap_or(1.0)
                    });
                if since.elapsed() < Duration::from_secs(15) && !pointer_moved {
                    tokio::time::sleep(Duration::from_millis(100)).await;
                    continue;
                }
                quiet_hold = None;
            }

            if FOLLOW_POINTER.load(Ordering::Relaxed) {
                roam_segment = None;
                if CONTEXT_MENU_OPEN.load(Ordering::Relaxed) {
                    companion.reset();
                    if MOVING.load(Ordering::Relaxed) {
                        emit_motion(&app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
                    }
                    tokio::time::sleep(Duration::from_millis(100)).await;
                    continue;
                }
                let preferences = get_follow_preferences();
                if preferences != previous_follow_preferences {
                    companion.reset();
                    previous_follow_preferences = preferences;
                }
                if let Some((position, moving, direction)) = pointer_companion_frame(
                    &window,
                    &mut companion,
                    follow_started.elapsed().as_millis() as u64,
                    preferences,
                    &follow_profile.1,
                ) {
                    if last_position != Some(position) {
                        let _ = window.set_position(position);
                        last_position = Some(position);
                    }
                    if MOVING.load(Ordering::Relaxed) != moving
                        || MOTION_DIRECTION.load(Ordering::Relaxed) != direction
                    {
                        emit_motion(&app, moving, direction);
                    }
                } else {
                    companion.reset();
                    if MOVING.load(Ordering::Relaxed) {
                        emit_motion(&app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
                    }
                }
                tokio::time::sleep(Duration::from_millis(33)).await;
                continue;
            }
            companion.reset();

            if ROAMING.load(Ordering::Relaxed) {
                // Let this single bounded settling scan choose the next resting
                // place before beginning another autonomous stroll.
                if !MOVING.load(Ordering::Relaxed) && quiet_planner.pending() {
                    tokio::time::sleep(Duration::from_millis(33)).await;
                    continue;
                }
                if CONTEXT_MENU_OPEN.load(Ordering::Relaxed) {
                    if let Some(segment) = roam_segment.as_mut() {
                        segment.started += Duration::from_millis(100);
                    }
                    tokio::time::sleep(Duration::from_millis(100)).await;
                    continue;
                }

                let now = Instant::now();
                if let Some(segment) = roam_segment.as_ref() {
                    let progress = (now.duration_since(segment.started).as_secs_f64()
                        / segment.duration.as_secs_f64())
                    .clamp(0.0, 1.0);
                    let eased = if segment.grounded_walk {
                        progress
                    } else {
                        progress * progress * (3.0 - 2.0 * progress)
                    };
                    let x = segment.from.x as f64 + (segment.to.x - segment.from.x) as f64 * eased;
                    let y = segment.from.y as f64 + (segment.to.y - segment.from.y) as f64 * eased
                        - (std::f64::consts::PI * eased).sin() * segment.arc_height;
                    let _ = window
                        .set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32));
                    if progress >= 1.0 {
                        let direction = segment.direction;
                        roam_segment = None;
                        emit_motion(&app, false, direction);
                        next_roam_at = now + next_roam_delay(&mut random_state);
                    }
                    tokio::time::sleep(Duration::from_millis(33)).await;
                    continue;
                }

                if now >= next_roam_at {
                    let pool = app.state::<AppState>().pool.clone();
                    let selection = crate::runner_skins::selection(&pool).await.ok();
                    let runner_id = selection
                        .as_ref()
                        .map(|item| item.runner_id.as_str())
                        .unwrap_or("coding-cat");
                    let motion_key = selection
                        .as_ref()
                        .filter(|item| item.skin_id != "default")
                        .map(|item| format!("{}/{}", item.runner_id, item.skin_id))
                        .unwrap_or_else(|| runner_id.to_string());
                    if let Some(next) = next_roam_segment(&window, &mut random_state, &motion_key) {
                        let direction = if next.to.x >= next.from.x { 1 } else { -1 };
                        emit_motion(&app, true, direction);
                        roam_segment = Some(RoamSegment { direction, ..next });
                        continue;
                    }
                }
                tokio::time::sleep(Duration::from_millis(120)).await;
                continue;
            }

            if roam_segment.take().is_some() {
                emit_motion(&app, false, 1);
            }
            last_position = None;
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
    });
}

struct RoamSegment {
    from: PhysicalPosition<i32>,
    to: PhysicalPosition<i32>,
    started: Instant,
    duration: Duration,
    arc_height: f64,
    direction: i8,
    grounded_walk: bool,
}

fn emit_motion(app: &AppHandle, moving: bool, direction: i8) {
    MOVING.store(moving, Ordering::Relaxed);
    MOTION_DIRECTION.store(direction, Ordering::Relaxed);
    let _ = app.emit(MOTION_EVENT, CharacterMotionState { moving, direction });
}

fn next_random(state: &mut u64, max: u64) -> u64 {
    *state = state
        .wrapping_mul(6_364_136_223_846_793_005)
        .wrapping_add(1_442_695_040_888_963_407);
    if max == 0 {
        0
    } else {
        (*state >> 32) % max
    }
}

fn next_roam_delay(random_state: &mut u64) -> Duration {
    let span = ROAM_IDLE_MAX_MS - ROAM_IDLE_MIN_MS + 1;
    Duration::from_millis(ROAM_IDLE_MIN_MS + next_random(random_state, span))
}

fn next_roam_speed(random_state: &mut u64) -> f64 {
    let span = (ROAM_SPEED_MAX - ROAM_SPEED_MIN) as u64 + 1;
    ROAM_SPEED_MIN + next_random(random_state, span) as f64
}

fn walk_speed_for_runner(runner_id: &str, physical_size: f64) -> Option<f64> {
    static MOTION: std::sync::OnceLock<serde_json::Value> = std::sync::OnceLock::new();
    let motion = MOTION.get_or_init(|| {
        serde_json::from_str(include_str!("../../src/content/runner-motion.json"))
            .expect("packaged runner motion")
    });
    let profile = motion.get("runners")?.get(runner_id)?;
    if let Some(speed) = profile
        .get("floating")
        .and_then(|value| value.get("travelPxPerSecond"))
        .and_then(|value| value.as_f64())
    {
        return if physical_size > 0.0 && speed > 0.0 {
            Some(speed * physical_size / 48.0)
        } else {
            None
        };
    }
    let stride = profile.get("walkStridePx")?.as_f64()?;
    let frames = profile
        .get("walkFiles")
        .and_then(|files| files.as_array())
        .map_or(4.0, |files| files.len() as f64);
    let frame_ms = profile.get("walkMs")?.as_f64()?;
    if physical_size <= 0.0 || stride <= 0.0 || frames <= 0.0 || frame_ms <= 0.0 {
        return None;
    }
    let cycle_ms = profile
        .get("walking")
        .and_then(|clip| clip.get("durations"))
        .and_then(|durations| durations.as_array())
        .map(|durations| {
            durations
                .iter()
                .filter_map(|duration| duration.as_f64())
                .sum::<f64>()
        })
        .unwrap_or(frames * frame_ms);
    if cycle_ms <= 0.0 {
        return None;
    }
    Some(stride / 256.0 * physical_size / (cycle_ms / 1000.0))
}

fn next_roam_segment(
    window: &tauri::WebviewWindow,
    random_state: &mut u64,
    runner_id: &str,
) -> Option<RoamSegment> {
    let monitor = window.current_monitor().ok().flatten()?;
    let work = monitor.work_area();
    let size = window.outer_size().ok()?;
    let margin = 12_i32;
    let width = i32::try_from(size.width).ok()?;
    let height = i32::try_from(size.height).ok()?;
    let work_width = i32::try_from(work.size.width).ok()?;
    let work_height = i32::try_from(work.size.height).ok()?;
    let inset_x = (f64::from(work_width) * ROAM_AREA_INSET_RATIO).round() as i32;
    let inset_y = (f64::from(work_height) * ROAM_AREA_INSET_RATIO).round() as i32;
    let min_x = work
        .position
        .x
        .saturating_add(margin)
        .saturating_add(inset_x);
    let min_y = work
        .position
        .y
        .saturating_add(margin)
        .saturating_add(inset_y);
    let max_x = work
        .position
        .x
        .saturating_add(work_width)
        .saturating_sub(width)
        .saturating_sub(margin)
        .saturating_sub(inset_x);
    let max_y = work
        .position
        .y
        .saturating_add(work_height)
        .saturating_sub(height)
        .saturating_sub(margin)
        .saturating_sub(inset_y);
    if max_x < min_x || max_y < min_y {
        return None;
    }

    let current = window.outer_position().ok()?;
    let from = current;
    let bounded_from =
        PhysicalPosition::new(current.x.clamp(min_x, max_x), current.y.clamp(min_y, max_y));
    let mut to = PhysicalPosition::new(
        min_x + next_random(random_state, (max_x - min_x + 1) as u64) as i32,
        min_y + next_random(random_state, (max_y - min_y + 1) as u64) as i32,
    );
    let gait_speed = walk_speed_for_runner(runner_id, f64::from(size.width));
    let grounded_walk = gait_speed.is_some();
    let speed = gait_speed.unwrap_or_else(|| next_roam_speed(random_state));
    let mut distance = (((to.x - from.x) as f64).powi(2) + ((to.y - from.y) as f64).powi(2)).sqrt();
    if grounded_walk && distance > speed * 8.0 {
        let fraction = speed * 8.0 / distance;
        to = PhysicalPosition::new(
            (f64::from(from.x) + f64::from(to.x - from.x) * fraction).round() as i32,
            (f64::from(from.y) + f64::from(to.y - from.y) * fraction).round() as i32,
        );
        distance = (((to.x - from.x) as f64).powi(2) + ((to.y - from.y) as f64).powi(2)).sqrt();
    }
    if distance < 1.0 {
        return None;
    }
    let duration = Duration::from_secs_f64(
        (distance / speed).clamp(if grounded_walk { 0.18 } else { 0.9 }, 8.0),
    );
    let requested_arc = (distance / 12.0).clamp(18.0, 60.0);
    let top_clearance = f64::from(bounded_from.y.min(to.y) - min_y);
    let bottom_clearance = f64::from(max_y - bounded_from.y.max(to.y));
    let arc_height = if grounded_walk {
        0.0
    } else if top_clearance >= requested_arc {
        requested_arc
    } else if bottom_clearance >= requested_arc {
        -requested_arc
    } else if top_clearance >= bottom_clearance {
        top_clearance.max(0.0)
    } else {
        -bottom_clearance.max(0.0)
    };
    Some(RoamSegment {
        from,
        to,
        started: Instant::now(),
        duration,
        arc_height,
        direction: 1,
        grounded_walk,
    })
}

#[tauri::command]
pub fn begin_character_drag(
    anchor_x: Option<f64>,
    anchor_y: Option<f64>,
    app: AppHandle,
) -> Result<(), String> {
    let window = app
        .get_webview_window("character")
        .ok_or("character window is unavailable")?;
    if !primary_mouse_button_pressed() || !window.is_visible().unwrap_or(false) {
        return Err("Drag gesture has already ended".into());
    }
    // Pause automatic movement before any asynchronous native geometry change.
    let session = DRAG_SESSION.fetch_add(1, Ordering::SeqCst) + 1;
    DRAGGING.store(true, Ordering::SeqCst);
    cancel_throw(&app);
    let setup = (|| -> Result<crate::throw_motion::DragAnchor, String> {
        let cursor = window.cursor_position().map_err(|e| e.to_string())?;
        let position = window.outer_position().map_err(|e| e.to_string())?;
        let size = window.outer_size().map_err(|e| e.to_string())?;
        let anchor = crate::throw_motion::DragAnchor::new(
            anchor_x.unwrap_or((cursor.x - f64::from(position.x)) / f64::from(size.width.max(1))),
            anchor_y.unwrap_or((cursor.y - f64::from(position.y)) / f64::from(size.height.max(1))),
        );
        // Grabbing/winding must preserve the user's configured size. The old
        // per-skin held multiplier caused the window to jump larger on press.
        let logical_size = window_logical_size();
        let dpi = window.scale_factor().map_err(|e| e.to_string())?;
        let physical_size = (logical_size * dpi).round();
        let target = anchor.position(
            Point {
                x: cursor.x,
                y: cursor.y,
            },
            physical_size,
            physical_size,
        );
        resize_around_fixed_center(
            &window,
            logical_size,
            (
                (target.x * 2.0 + physical_size).round() as i64,
                (target.y * 2.0 + physical_size).round() as i64,
            ),
            dpi,
        )?;
        *DRAG_TRACKER.lock().map_err(|e| e.to_string())? =
            Some((Instant::now(), crate::throw_motion::DragVelocity::default()));
        *DRAG_SPRING.lock().map_err(|e| e.to_string())? =
            Some(crate::throw_motion::ElasticDrag::new(
                target,
                Point {
                    x: cursor.x,
                    y: cursor.y,
                },
            ));
        let _ = sample_drag(&window);
        Ok(anchor)
    })();
    let anchor = match setup {
        Ok(anchor) => anchor,
        Err(error) => {
            DRAGGING.store(false, Ordering::SeqCst);
            clear_drag_tension(&app);
            return Err(error);
        }
    };
    emit_motion(&app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
    tauri::async_runtime::spawn(async move {
        let mut tick = Instant::now();
        let mut spin_emitted = tick;
        loop {
            if !DRAGGING.load(Ordering::SeqCst) || DRAG_SESSION.load(Ordering::SeqCst) != session {
                return;
            }
            let Some(window) = app.get_webview_window("character") else {
                let _ = complete_drag(&app, true);
                let _ = app.emit(DRAG_END_EVENT, ());
                return;
            };
            crate::goal_window::track(&app, &window);
            if let (Some(cursor), Ok(size)) = (sample_drag(&window), window.outer_size()) {
                // Absolute anchoring avoids accumulating deltas or inheriting the
                // cursor offset from a delayed OS startDragging call. Use the
                // current physical size so mixed-DPI monitors keep the same grip.
                let target = anchor.position(
                    Point {
                        x: cursor.x,
                        y: cursor.y,
                    },
                    f64::from(size.width),
                    f64::from(size.height),
                );
                let now = Instant::now();
                let dt = now.duration_since(tick).as_secs_f64();
                tick = now;
                let dpi = window.scale_factor().unwrap_or(1.0);
                let target = DRAG_SPRING
                    .lock()
                    .ok()
                    .and_then(|mut s| {
                        s.as_mut().map(|s| {
                            s.advance(
                                target,
                                Point {
                                    x: cursor.x,
                                    y: cursor.y,
                                },
                                dt,
                                dpi,
                            )
                        })
                    })
                    .unwrap_or(target);
                let target =
                    PhysicalPosition::new(target.x.round() as i32, target.y.round() as i32);
                if window.outer_position().ok() != Some(target) && DRAGGING.load(Ordering::SeqCst) {
                    if window.set_position(target).is_err() {
                        let _ = complete_drag(&app, true);
                        let _ = app.emit(DRAG_END_EVENT, ());
                        return;
                    }
                }
            }
            if spin_emitted.elapsed() >= Duration::from_millis(50) {
                spin_emitted = Instant::now();
                let _ = app.emit(THROW_EVENT, get_character_throw_state());
            }
            if !primary_mouse_button_pressed() {
                let _ = complete_drag(&app, false);
                let _ = app.emit(DRAG_END_EVENT, ());
                return;
            }
            tokio::time::sleep(Duration::from_millis(8)).await;
        }
    });
    Ok(())
}

#[tauri::command]
pub fn end_character_drag(app: AppHandle) -> Result<(), String> {
    // Capture cancellation is not a physical release. The native drag loop
    // remains authoritative until the user lets go of the button.
    if DRAGGING.load(Ordering::Relaxed) && primary_mouse_button_pressed() {
        return Ok(());
    }
    complete_drag(&app, false)
}

#[tauri::command]
pub fn resize_character_window(size: f64, app: AppHandle) -> Result<f64, String> {
    cancel_throw(&app);
    let window = app
        .get_webview_window("character")
        .ok_or_else(|| "character window is unavailable".to_string())?;
    let size = set_window_logical_size(size);
    RESIZING.store(true, Ordering::Relaxed);
    emit_motion(&app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
    resize_character_window_from_bottom_left(&window, size)?;
    Ok(size)
}

#[tauri::command]
pub async fn finish_character_resize(
    size: f64,
    app: AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<f64, String> {
    let size = set_window_logical_size(size);
    RESIZING.store(false, Ordering::Relaxed);
    save_setting(&state.pool, SIZE_KEY, size.to_string()).await?;
    let visible = setting(&state.pool, VISIBLE_KEY).await?.as_deref() == Some("true");
    let _ = app.emit(
        "character-window-state-changed",
        CharacterWindowState {
            visible,
            follow_pointer: FOLLOW_POINTER.load(Ordering::Relaxed),
            roaming: ROAMING.load(Ordering::Relaxed),
            moving: MOVING.load(Ordering::Relaxed),
            direction: MOTION_DIRECTION.load(Ordering::Relaxed),
            size,
        },
    );
    Ok(size)
}

#[tauri::command]
pub async fn begin_character_file_drop(app: AppHandle) -> Result<(), String> {
    cancel_throw(&app);
    let window = app
        .get_webview_window("character")
        .ok_or_else(|| "character window is unavailable".to_string())?;
    FILE_DROP_ACTIVE.store(true, Ordering::Relaxed);
    emit_motion(&app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
    if let Err(error) =
        animate_window_size(&window, file_drop_logical_size(), FILE_DROP_GROW_MS).await
    {
        FILE_DROP_ACTIVE.store(false, Ordering::Relaxed);
        return Err(error);
    }
    Ok(())
}

#[tauri::command]
pub async fn end_character_file_drop(app: AppHandle) -> Result<(), String> {
    let window = app.get_webview_window("character").ok_or_else(|| {
        FILE_DROP_ACTIVE.store(false, Ordering::Relaxed);
        "character window is unavailable".to_string()
    })?;
    let result = animate_window_size(&window, window_logical_size(), FILE_DROP_SHRINK_MS).await;
    FILE_DROP_ACTIVE.store(false, Ordering::Relaxed);
    result
}

#[tauri::command]
pub fn trash_dropped_files(paths: Vec<String>) -> Result<u32, String> {
    if !FILE_DROP_ACTIVE.load(Ordering::Relaxed) {
        return Err("파일 드롭 상태가 활성화되어 있지 않습니다.".to_string());
    }
    file_drop::trash_paths(&paths)
}

#[tauri::command]
pub fn show_context_menu(app: AppHandle) -> Result<(), String> {
    cancel_throw(&app);
    let window = app
        .get_webview_window("character")
        .ok_or_else(|| "character window is unavailable".to_string())?;
    let follow = CheckMenuItem::with_id(
        &app,
        "character-follow-pointer",
        "마우스 따라다니기",
        true,
        FOLLOW_POINTER.load(Ordering::Relaxed),
        None::<&str>,
    )
    .map_err(|error| error.to_string())?;
    let roaming = CheckMenuItem::with_id(
        &app,
        "character-roam-monitor",
        "모니터 자유롭게 돌아다니기",
        !FOLLOW_POINTER.load(Ordering::Relaxed),
        ROAMING.load(Ordering::Relaxed),
        None::<&str>,
    )
    .map_err(|error| error.to_string())?;
    let hide = MenuItem::with_id(
        &app,
        "character-context-hide",
        "캐릭터 숨기기",
        true,
        None::<&str>,
    )
    .map_err(|error| error.to_string())?;
    let menu =
        Menu::with_items(&app, &[&follow, &roaming, &hide]).map_err(|error| error.to_string())?;
    CONTEXT_MENU_OPEN.store(true, Ordering::Relaxed);
    let result = window.popup_menu(&menu).map_err(|error| error.to_string());
    CONTEXT_MENU_OPEN.store(false, Ordering::Relaxed);
    result
}

pub async fn toggle_pointer_following(app: &AppHandle) -> Result<(), String> {
    apply_pointer_following(app, !FOLLOW_POINTER.load(Ordering::Relaxed))
        .await
        .map(|_| ())
}

#[tauri::command]
pub async fn set_pointer_following(
    follow: bool,
    app: AppHandle,
) -> Result<CharacterWindowState, String> {
    apply_pointer_following(&app, follow).await
}

async fn apply_pointer_following(
    app: &AppHandle,
    follow: bool,
) -> Result<CharacterWindowState, String> {
    let _focus = crate::window_lifecycle::preserve_main_focus(app);
    let state = app.state::<AppState>();
    if follow && setting(&state.pool, VISIBLE_KEY).await?.as_deref() != Some("true") {
        set_visible(true, app.clone(), app.state::<AppState>()).await?;
    }
    FOLLOW_POINTER.store(follow, Ordering::Relaxed);
    crate::tray::set_pointer_following(follow);
    save_setting(&state.pool, FOLLOW_POINTER_KEY, follow.to_string()).await?;
    if follow {
        DRAGGING.store(false, Ordering::Relaxed);
        clear_drag_tension(&app);
        RESIZING.store(false, Ordering::Relaxed);
        ROAMING.store(false, Ordering::Relaxed);
        crate::tray::set_roaming(false);
        save_setting(&state.pool, ROAMING_KEY, "false".to_string()).await?;
        emit_motion(app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
    }
    if !follow {
        save_current_position(app, &state.pool).await?;
        emit_motion(app, false, MOTION_DIRECTION.load(Ordering::Relaxed));
    }
    let visible = setting(&state.pool, VISIBLE_KEY).await?.as_deref() == Some("true");
    let next = CharacterWindowState {
        visible,
        follow_pointer: follow,
        roaming: ROAMING.load(Ordering::Relaxed),
        moving: MOVING.load(Ordering::Relaxed),
        direction: MOTION_DIRECTION.load(Ordering::Relaxed),
        size: window_logical_size(),
    };
    let _ = app.emit("character-window-state-changed", &next);
    Ok(next)
}

#[tauri::command]
pub async fn toggle_roaming(app: AppHandle) -> Result<(), String> {
    if FOLLOW_POINTER.load(Ordering::Relaxed) {
        return Err("포인터 따라다니기 모드에서는 모니터 자유 이동을 사용할 수 없습니다".into());
    }
    let roaming = !ROAMING.load(Ordering::Relaxed);
    DRAGGING.store(false, Ordering::Relaxed);
    clear_drag_tension(&app);
    RESIZING.store(false, Ordering::Relaxed);
    ROAMING.store(roaming, Ordering::Relaxed);
    crate::tray::set_roaming(roaming);
    let state = app.state::<AppState>();
    save_setting(&state.pool, ROAMING_KEY, roaming.to_string()).await?;
    if !roaming {
        save_current_position(&app, &state.pool).await?;
        emit_motion(&app, false, 1);
    }
    let visible = setting(&state.pool, VISIBLE_KEY).await?.as_deref() == Some("true");
    let _ = app.emit(
        "character-window-state-changed",
        CharacterWindowState {
            visible,
            follow_pointer: false,
            roaming,
            moving: MOVING.load(Ordering::Relaxed),
            direction: MOTION_DIRECTION.load(Ordering::Relaxed),
            size: window_logical_size(),
        },
    );
    Ok(())
}

#[cfg(target_os = "macos")]
pub(crate) fn companion_cursor(_window: &tauri::WebviewWindow) -> Option<Point> {
    // CGEvent and monitor_from_point both use global top-left logical points on macOS.
    let event = objc2_core_graphics::CGEvent::new(None)?;
    let point = objc2_core_graphics::CGEvent::location(Some(&event));
    Some(Point {
        x: point.x,
        y: point.y,
    })
}
#[cfg(not(target_os = "macos"))]
pub(crate) fn companion_cursor(window: &tauri::WebviewWindow) -> Option<Point> {
    let point = window.cursor_position().ok()?;
    Some(Point {
        x: point.x,
        y: point.y,
    })
}

fn pointer_companion_frame(
    window: &tauri::WebviewWindow,
    companion: &mut Companion,
    now: u64,
    preferences: FollowPreferences,
    runner: &str,
) -> Option<(PhysicalPosition<i32>, bool, i8)> {
    let pointer = companion_cursor(window)?;
    let monitor = window
        .monitor_from_point(pointer.x, pointer.y)
        .ok()
        .flatten()?;
    let work = monitor.work_area();
    let native_size = window.outer_size().ok()?;
    let native_current = window.outer_position().ok()?;
    // Tao's macOS monitor lookup uses logical points, while its window/work-area
    // accessors return physical values at each object's own backing scale.
    #[cfg(target_os = "macos")]
    let (scale, window_scale, monitor_scale) =
        (1.0, window.scale_factor().ok()?, monitor.scale_factor());
    #[cfg(not(target_os = "macos"))]
    let (scale, window_scale, monitor_scale) = (monitor.scale_factor(), 1.0, 1.0);
    let current = Point {
        x: f64::from(native_current.x) / window_scale,
        y: f64::from(native_current.y) / window_scale,
    };
    let width = f64::from(native_size.width) / window_scale;
    let height = f64::from(native_size.height) / window_scale;
    let left = f64::from(work.position.x) / monitor_scale;
    let top = f64::from(work.position.y) / monitor_scale;
    let work_width = f64::from(work.size.width) / monitor_scale;
    let work_height = f64::from(work.size.height) / monitor_scale;
    if pointer.x >= current.x
        && pointer.x <= current.x + width
        && pointer.y >= current.y
        && pointer.y <= current.y + height
    {
        companion.reset();
        return Some((
            native_current,
            false,
            MOTION_DIRECTION.load(Ordering::Relaxed),
        ));
    }
    let half_x = width / 2.0;
    let half_y = height / 2.0;
    let motion = companion.tick(
        now,
        Frame {
            pointer,
            current: Point {
                x: current.x + half_x,
                y: current.y + half_y,
            },
            bounds: Bounds {
                left: left + half_x + 8.0 * scale,
                top: top + half_y + 8.0 * scale,
                right: left + work_width - half_x - 8.0 * scale,
                bottom: top + work_height - half_y - 8.0 * scale,
            },
            scale,
            size: width.max(height),
            roam_speed: walk_speed_for_runner(runner, width).unwrap_or(90.0 * scale),
        },
        preferences,
    );
    Some((
        PhysicalPosition::new(
            ((motion.center.x - half_x) * window_scale).round() as i32,
            ((motion.center.y - half_y) * window_scale).round() as i32,
        ),
        motion.moving,
        motion.direction,
    ))
}

fn position_near_main(app: &AppHandle, window: &tauri::WebviewWindow) {
    const GAP: i32 = 6;
    let Some(main) = app.get_webview_window("main") else {
        return;
    };
    let (Ok(main_position), Ok(main_size), Ok(character_size)) = (
        main.outer_position(),
        main.outer_size(),
        window.outer_size(),
    ) else {
        return;
    };

    let mut x = main_position
        .x
        .saturating_add(i32::try_from(main_size.width).unwrap_or(i32::MAX))
        .saturating_add(GAP);
    let mut y = main_position
        .y
        .saturating_add(i32::try_from(main_size.height).unwrap_or(i32::MAX))
        .saturating_sub(i32::try_from(character_size.height).unwrap_or(i32::MAX));

    if let Ok(Some(monitor)) = main.current_monitor() {
        let work = monitor.work_area();
        let min_x = work.position.x.saturating_add(GAP);
        let min_y = work.position.y.saturating_add(GAP);
        let max_x = work
            .position
            .x
            .saturating_add(i32::try_from(work.size.width).unwrap_or(i32::MAX))
            .saturating_sub(i32::try_from(character_size.width).unwrap_or(i32::MAX))
            .saturating_sub(GAP);
        let max_y = work
            .position
            .y
            .saturating_add(i32::try_from(work.size.height).unwrap_or(i32::MAX))
            .saturating_sub(i32::try_from(character_size.height).unwrap_or(i32::MAX))
            .saturating_sub(GAP);
        x = x.clamp(min_x, max_x.max(min_x));
        y = y.clamp(min_y, max_y.max(min_y));
    }
    let _ = window.set_position(PhysicalPosition::new(x, y));
}

fn resize_around_fixed_center(
    window: &tauri::WebviewWindow,
    logical_size: f64,
    center_twice: (i64, i64),
    scale_factor: f64,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_NOACTIVATE, SWP_NOZORDER};

        let physical_size = (logical_size * scale_factor).round() as i64;
        let next_x = (center_twice.0 - physical_size).div_euclid(2);
        let next_y = (center_twice.1 - physical_size).div_euclid(2);
        let x = i32::try_from(next_x)
            .map_err(|_| "캐릭터 창 위치가 범위를 벗어났습니다.".to_string())?;
        let y = i32::try_from(next_y)
            .map_err(|_| "캐릭터 창 위치가 범위를 벗어났습니다.".to_string())?;
        let size = i32::try_from(physical_size)
            .map_err(|_| "캐릭터 창 크기가 범위를 벗어났습니다.".to_string())?;
        let hwnd = window.hwnd().map_err(|error| error.to_string())?;

        unsafe {
            SetWindowPos(hwnd, None, x, y, size, size, SWP_NOACTIVATE | SWP_NOZORDER)
                .map_err(|error| error.to_string())
        }
    }

    #[cfg(not(windows))]
    {
        window
            .set_size(LogicalSize::new(logical_size, logical_size))
            .map_err(|error| error.to_string())?;
        let next_size = window.outer_size().map_err(|error| error.to_string())?;
        let next_x = (center_twice.0 - i64::from(next_size.width)).div_euclid(2);
        let next_y = (center_twice.1 - i64::from(next_size.height)).div_euclid(2);
        let x = i32::try_from(next_x)
            .map_err(|_| "캐릭터 창 위치가 범위를 벗어났습니다.".to_string())?;
        let y = i32::try_from(next_y)
            .map_err(|_| "캐릭터 창 위치가 범위를 벗어났습니다.".to_string())?;
        window
            .set_position(PhysicalPosition::new(x, y))
            .map_err(|error| error.to_string())
    }
}

async fn animate_window_size(
    window: &tauri::WebviewWindow,
    target_logical_size: f64,
    duration_ms: u64,
) -> Result<(), String> {
    let scale_factor = window.scale_factor().map_err(|error| error.to_string())?;
    let position = window.outer_position().map_err(|error| error.to_string())?;
    let current_size = window.outer_size().map_err(|error| error.to_string())?;
    let center_twice = (
        i64::from(position.x) * 2 + i64::from(current_size.width),
        i64::from(position.y) * 2 + i64::from(current_size.height),
    );
    let start_logical_size = f64::from(current_size.width) / scale_factor;
    if (start_logical_size - target_logical_size).abs() < 0.5 {
        return resize_around_fixed_center(window, target_logical_size, center_twice, scale_factor);
    }

    let steps = (duration_ms / FILE_DROP_RESIZE_FRAME_MS).max(1);
    let frame_ms = (duration_ms / steps).max(1);
    let growing = target_logical_size > start_logical_size;

    for step in 1..=steps {
        let progress = step as f64 / steps as f64;
        let eased = if growing {
            1.0 - (1.0 - progress).powi(3)
        } else {
            progress * progress * (3.0 - 2.0 * progress)
        };
        let next_size = start_logical_size + (target_logical_size - start_logical_size) * eased;
        resize_around_fixed_center(window, next_size, center_twice, scale_factor)?;
        if step < steps {
            tokio::time::sleep(Duration::from_millis(frame_ms)).await;
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn save_position(
    app: AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    // A native drag can return after the release watcher launched the flight.
    // Persist its resting position in tick_throw, never an in-flight point.
    if get_character_throw_state().flying {
        return Ok(());
    }
    save_current_position(&app, &state.pool).await
}

async fn save_current_position(app: &AppHandle, pool: &SqlitePool) -> Result<(), String> {
    let Some(window) = app.get_webview_window("character") else {
        return Ok(());
    };
    let position = window.outer_position().map_err(|error| error.to_string())?;
    save_setting(pool, X_KEY, position.x.to_string()).await?;
    save_setting(pool, Y_KEY, position.y.to_string()).await
}

pub async fn toggle(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let visible = setting(&state.pool, VISIBLE_KEY).await?.as_deref() == Some("true");
    set_visible(!visible, app.clone(), state).await?;
    Ok(())
}

async fn setting(pool: &SqlitePool, key: &str) -> Result<Option<String>, String> {
    sqlx::query_scalar("SELECT value FROM app_settings WHERE key = ?")
        .bind(key)
        .fetch_optional(pool)
        .await
        .map_err(|error| error.to_string())
}

async fn save_setting(pool: &SqlitePool, key: &str, value: String) -> Result<(), String> {
    sqlx::query("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(key).bind(value).execute(pool).await.map_err(|error| error.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{clamp_window_logical_size, file_drop_logical_size_for, walk_speed_for_runner};

    #[tokio::test]
    async fn follow_preferences_roundtrip_and_invalid_save_preserve_last_choice() {
        use crate::pointer_companion::{FollowPreferences, FollowSpeed};
        let pool = crate::database::connect("sqlite::memory:").await.unwrap();
        assert_eq!(
            super::load_follow_preferences(&pool).await.unwrap(),
            FollowPreferences::DEFAULT
        );
        let wanted = FollowPreferences {
            radius: 240.0,
            speed: FollowSpeed::Quick,
        };
        super::persist_follow_preferences(&pool, wanted)
            .await
            .unwrap();
        assert!(super::persist_follow_preferences(
            &pool,
            FollowPreferences {
                radius: -1.0,
                ..wanted
            }
        )
        .await
        .is_err());
        assert_eq!(super::load_follow_preferences(&pool).await.unwrap(), wanted);
        super::save_setting(&pool, super::FOLLOW_PREFERENCES_KEY, "invalid".into())
            .await
            .unwrap();
        assert_eq!(
            super::load_follow_preferences(&pool).await.unwrap(),
            FollowPreferences::DEFAULT
        );
    }

    #[test]
    fn hacker_travel_matches_one_stride_per_animation_cycle_at_each_size() {
        let speed = walk_speed_for_runner("coding-hacker", 48.0).unwrap();
        let cycle_seconds = 8.0 * 0.09;
        assert!((speed * cycle_seconds - 112.0 / 256.0 * 48.0).abs() < 1e-9);
        assert_eq!(
            walk_speed_for_runner("coding-hacker", 96.0),
            Some(speed * 2.0)
        );
        assert_eq!(walk_speed_for_runner("coding-hacker", 0.0), None);
        assert_eq!(walk_speed_for_runner("coding-fish", 48.0), None);
    }

    #[test]
    fn teddy_hoodie_uses_its_own_gentle_walk_speed() {
        let speed = walk_speed_for_runner("coding-chubby-cat/teddy-hoodie", 96.0).unwrap();
        assert!((speed * (4.0 * 0.21) - 64.0 / 256.0 * 96.0).abs() < 1e-9);
        assert_eq!(walk_speed_for_runner("coding-chubby-cat", 96.0), None);
    }

    #[test]
    fn approved_floating_skins_match_preview_speed_at_each_size() {
        for (runner, speed) in [
            ("coding-cat/space-cat", 24.0),
            ("coding-shrimp/crispy-shrimp", 36.0),
        ] {
            assert_eq!(walk_speed_for_runner(runner, 48.0), Some(speed));
            assert_eq!(walk_speed_for_runner(runner, 96.0), Some(speed * 2.0));
            assert_eq!(walk_speed_for_runner(runner, 0.0), None);
        }
    }

    #[test]
    fn clamps_user_selected_character_size() {
        assert_eq!(clamp_window_logical_size(12.0), 36.0);
        assert_eq!(clamp_window_logical_size(72.0), 72.0);
        assert_eq!(clamp_window_logical_size(250.0), 128.0);
    }

    #[test]
    fn file_drop_growth_respects_the_resized_character_limit() {
        assert_eq!(file_drop_logical_size_for(48.0), 88.0);
        assert_eq!(file_drop_logical_size_for(128.0), 160.0);
    }
}
