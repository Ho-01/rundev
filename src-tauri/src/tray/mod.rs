pub(crate) mod layout;
use std::sync::{
    atomic::{AtomicBool, AtomicU32, AtomicU8, Ordering},
    Mutex, OnceLock,
};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App, Emitter, Manager, PhysicalPosition, PhysicalSize, Rect,
};

use crate::{adapters, character_window, database::AppState};

static SELECTED_RUNNER: AtomicU8 = AtomicU8::new(0);
static CONTENT_HEIGHT: AtomicU32 = AtomicU32::new(0);
// Window size changes can be queued by the OS. Never read the old outer width
// back to preserve it during a concurrent content-height update.
static LAYOUT_WIDTH: AtomicU32 = AtomicU32::new(320);
static MAIN_OPENING: AtomicBool = AtomicBool::new(false);
static COMPACT_MAIN_X: OnceLock<Mutex<Option<i32>>> = OnceLock::new();
static FOLLOW_POINTER_ITEM: OnceLock<CheckMenuItem<tauri::Wry>> = OnceLock::new();
static ROAMING_ITEM: OnceLock<CheckMenuItem<tauri::Wry>> = OnceLock::new();

const COMPACT_WIDTH: f64 = 320.0;
const EXPANDED_WIDTH: f64 = 492.0;
const PINNED_SUMMARY_WIDTH: f64 = 52.0;
const PREFERRED_HEIGHT: f64 = 520.0;
const COMPACT_HEIGHT: f64 = 480.0;
const MINIMUM_HEIGHT: f64 = 400.0;
const WORK_AREA_GAP: f64 = 8.0;

const CAT_FRAMES: [&[u8]; 4] = [
    include_bytes!("../../icons/tray/coding/01.png").as_slice(),
    include_bytes!("../../icons/tray/coding/02.png").as_slice(),
    include_bytes!("../../icons/tray/coding/03.png").as_slice(),
    include_bytes!("../../icons/tray/coding/04.png").as_slice(),
];
const SHRIMP_FRAMES: [&[u8]; 4] = [
    include_bytes!("../../icons/tray/coding-shrimp/01.png").as_slice(),
    include_bytes!("../../icons/tray/coding-shrimp/02.png").as_slice(),
    include_bytes!("../../icons/tray/coding-shrimp/03.png").as_slice(),
    include_bytes!("../../icons/tray/coding-shrimp/04.png").as_slice(),
];
const VTUBER_FRAMES: [&[u8]; 4] = [
    include_bytes!("../../icons/tray/coding-vtuber/01.png").as_slice(),
    include_bytes!("../../icons/tray/coding-vtuber/02.png").as_slice(),
    include_bytes!("../../icons/tray/coding-vtuber/03.png").as_slice(),
    include_bytes!("../../icons/tray/coding-vtuber/04.png").as_slice(),
];
const POOL_PARTY_VTUBER_FRAMES: [&[u8]; 4] = [
    include_bytes!("../../icons/tray/coding-vtuber-pool-party/01.png").as_slice(),
    include_bytes!("../../icons/tray/coding-vtuber-pool-party/02.png").as_slice(),
    include_bytes!("../../icons/tray/coding-vtuber-pool-party/03.png").as_slice(),
    include_bytes!("../../icons/tray/coding-vtuber-pool-party/04.png").as_slice(),
];
const SANTA_VTUBER_FRAMES: [&[u8]; 4] = [
    include_bytes!("../../icons/tray/coding-vtuber-santa/01.png").as_slice(),
    include_bytes!("../../icons/tray/coding-vtuber-santa/02.png").as_slice(),
    include_bytes!("../../icons/tray/coding-vtuber-santa/03.png").as_slice(),
    include_bytes!("../../icons/tray/coding-vtuber-santa/04.png").as_slice(),
];
const CHUBBY_CAT_FRAMES: [&[u8]; 4] = [
    include_bytes!("../../icons/tray/coding-chubby-cat/01.png").as_slice(),
    include_bytes!("../../icons/tray/coding-chubby-cat/02.png").as_slice(),
    include_bytes!("../../icons/tray/coding-chubby-cat/03.png").as_slice(),
    include_bytes!("../../icons/tray/coding-chubby-cat/04.png").as_slice(),
];

const HACKER_FRAMES: [&[u8]; 4] = [
    include_bytes!("../../icons/tray/coding-hacker/01.png").as_slice(),
    include_bytes!("../../icons/tray/coding-hacker/02.png").as_slice(),
    include_bytes!("../../icons/tray/coding-hacker/03.png").as_slice(),
    include_bytes!("../../icons/tray/coding-hacker/04.png").as_slice(),
];
const CHEESE_CAT_FRAMES: [&[u8]; 4] = [
    include_bytes!("../../icons/tray/coding-chubby-cat-cheese-cutlet/01.png").as_slice(),
    include_bytes!("../../icons/tray/coding-chubby-cat-cheese-cutlet/02.png").as_slice(),
    include_bytes!("../../icons/tray/coding-chubby-cat-cheese-cutlet/03.png").as_slice(),
    include_bytes!("../../icons/tray/coding-chubby-cat-cheese-cutlet/04.png").as_slice(),
];
const TEDDY_CAT_FRAMES: [&[u8]; 4] = [
    include_bytes!("../../icons/tray/coding-chubby-cat-teddy-hoodie/01.png").as_slice(),
    include_bytes!("../../icons/tray/coding-chubby-cat-teddy-hoodie/02.png").as_slice(),
    include_bytes!("../../icons/tray/coding-chubby-cat-teddy-hoodie/03.png").as_slice(),
    include_bytes!("../../icons/tray/coding-chubby-cat-teddy-hoodie/04.png").as_slice(),
];

const SPACE_CAT_FRAMES: [&[u8]; 4] = [
    include_bytes!("../../icons/tray/coding-cat-space-cat/01.png").as_slice(),
    include_bytes!("../../icons/tray/coding-cat-space-cat/02.png").as_slice(),
    include_bytes!("../../icons/tray/coding-cat-space-cat/03.png").as_slice(),
    include_bytes!("../../icons/tray/coding-cat-space-cat/04.png").as_slice(),
];
const CRISPY_SHRIMP_FRAMES: [&[u8]; 4] = [
    include_bytes!("../../icons/tray/coding-shrimp-crispy-shrimp/01.png").as_slice(),
    include_bytes!("../../icons/tray/coding-shrimp-crispy-shrimp/02.png").as_slice(),
    include_bytes!("../../icons/tray/coding-shrimp-crispy-shrimp/03.png").as_slice(),
    include_bytes!("../../icons/tray/coding-shrimp-crispy-shrimp/04.png").as_slice(),
];

const POOL_HACKER_FRAMES: [&[u8]; 4] = [
    include_bytes!("../../icons/tray/coding-hacker-pool-party/01.png").as_slice(),
    include_bytes!("../../icons/tray/coding-hacker-pool-party/02.png").as_slice(),
    include_bytes!("../../icons/tray/coding-hacker-pool-party/03.png").as_slice(),
    include_bytes!("../../icons/tray/coding-hacker-pool-party/04.png").as_slice(),
];

pub fn set_runner(runner: &str, skin: &str) {
    let runner_index = match (runner, skin) {
        ("coding-hacker", "pool-party") => 11,
        ("coding-cat", "space-cat") => 9,
        ("coding-shrimp", "crispy-shrimp") => 10,
        ("coding-vtuber", "pool-party") => 5,
        ("coding-vtuber", "santa") => 1,
        ("coding-chubby-cat", "teddy-hoodie") => 8,
        ("coding-chubby-cat", "cheese-cutlet") => 12,
        ("coding-chubby-cat" | "coding-fish", _) => 6,
        ("coding-hacker", _) => 7,
        ("coding-shrimp" | "coding-white-cat", _) => 3,
        ("coding-vtuber", _) => 4,
        _ => 0,
    };
    SELECTED_RUNNER.store(runner_index, Ordering::Relaxed);
}

fn selected_frames() -> &'static [&'static [u8]; 4] {
    match SELECTED_RUNNER.load(Ordering::Relaxed) {
        1 => &SANTA_VTUBER_FRAMES,
        3 => &SHRIMP_FRAMES,
        4 => &VTUBER_FRAMES,
        5 => &POOL_PARTY_VTUBER_FRAMES,
        6 => &CHUBBY_CAT_FRAMES,
        7 => &HACKER_FRAMES,
        8 => &TEDDY_CAT_FRAMES,
        9 => &SPACE_CAT_FRAMES,
        10 => &CRISPY_SHRIMP_FRAMES,
        11 => &POOL_HACKER_FRAMES,
        12 => &CHEESE_CAT_FRAMES,
        _ => &CAT_FRAMES,
    }
}

pub fn create(app: &App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "RunDev 열기", true, None::<&str>)?;
    let notes = MenuItem::with_id(app, "notes", "메모장 열기", true, None::<&str>)?;
    let character =
        MenuItem::with_id(app, "character", "캐릭터 보이기/숨기기", true, None::<&str>)?;
    let follow_pointer = CheckMenuItem::with_id(
        app,
        "tray-follow-pointer",
        "마우스 따라다니기",
        true,
        character_window::is_pointer_following(),
        None::<&str>,
    )?;
    let roaming = CheckMenuItem::with_id(
        app,
        "tray-roam-monitor",
        "모니터 자유롭게 돌아다니기",
        !character_window::is_pointer_following(),
        character_window::is_roaming(),
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", "종료", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&open, &notes, &character, &follow_pointer, &roaming, &quit],
    )?;
    let _ = FOLLOW_POINTER_ITEM.set(follow_pointer);
    let _ = ROAMING_ITEM.set(roaming);
    let icon = tauri::image::Image::from_bytes(selected_frames()[0])?;

    TrayIconBuilder::with_id("rundev-tray")
        .icon(icon)
        .icon_as_template(false)
        .tooltip("RunDev")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_main_window(app),
            "notes" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    if crate::notes_window::open(app).await.is_err() {
                        tracing::warn!("Could not open local notepad");
                    }
                });
            }
            "character" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(error) = character_window::toggle(&app).await {
                        tracing::warn!(%error, "Character window toggle failed");
                    }
                });
            }
            "tray-follow-pointer" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(error) = character_window::toggle_pointer_following(&app).await {
                        tracing::warn!(%error, "Character pointer following toggle failed");
                    }
                });
            }
            "tray-roam-monitor" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(error) = character_window::toggle_roaming(app).await {
                        tracing::warn!(%error, "Character roaming toggle failed");
                    }
                });
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button,
                button_state: MouseButtonState::Up,
                rect,
                ..
            } = event
            {
                match button {
                    MouseButton::Left => toggle_main_window(tray.app_handle(), rect),
                    MouseButton::Middle => {
                        let app = tray.app_handle().clone();
                        tauri::async_runtime::spawn(async move {
                            let state = app.state::<AppState>();
                            if let Err(error) =
                                character_window::set_visible(false, app.clone(), state).await
                            {
                                tracing::warn!(%error, "Character window quick hide failed");
                            }
                        });
                    }
                    _ => {}
                }
            }
        })
        .build(app)?;

    start_animation(app.handle().clone());
    Ok(())
}

pub(crate) fn set_pointer_following(checked: bool) {
    if let Some(item) = FOLLOW_POINTER_ITEM.get() {
        let _ = item.set_checked(checked);
    }
    if let Some(item) = ROAMING_ITEM.get() {
        let _ = item.set_enabled(!checked);
    }
}

pub(crate) fn set_roaming(checked: bool) {
    if let Some(item) = ROAMING_ITEM.get() {
        let _ = item.set_checked(checked);
        let _ = item.set_enabled(!character_window::is_pointer_following());
    }
}

fn start_animation(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        const ACTIVE_FRAME_INTERVAL: std::time::Duration = std::time::Duration::from_millis(170);
        const BACKGROUND_FRAME_INTERVAL: std::time::Duration =
            std::time::Duration::from_millis(850);
        const RESUME_GAP: std::time::Duration = std::time::Duration::from_secs(30);

        let mut frame_index = 0;
        let mut cached_runner = u8::MAX;
        let mut decoded_frames = Vec::new();
        let mut last_wall_tick = std::time::SystemTime::now();
        loop {
            let main_visible = app
                .get_webview_window("main")
                .and_then(|window| window.is_visible().ok())
                .unwrap_or(false);
            tokio::time::sleep(if main_visible {
                ACTIVE_FRAME_INTERVAL
            } else {
                BACKGROUND_FRAME_INTERVAL
            })
            .await;

            let wall_now = std::time::SystemTime::now();
            let wall_elapsed = wall_now
                .duration_since(last_wall_tick)
                .unwrap_or(std::time::Duration::ZERO);
            last_wall_tick = wall_now;
            if wall_elapsed > RESUME_GAP {
                crate::diagnostics::record(
                    "tray_animation_resumed_after_gap",
                    &[("gap_seconds", wall_elapsed.as_secs().to_string())],
                );
                crate::diagnostics::heartbeat("tray");
                continue;
            }

            let selected_runner = SELECTED_RUNNER.load(Ordering::Relaxed);
            if selected_runner != cached_runner {
                decoded_frames = selected_frames()
                    .iter()
                    .filter_map(|frame| tauri::image::Image::from_bytes(frame).ok())
                    .collect();
                cached_runner = selected_runner;
                frame_index = 0;
            }
            if decoded_frames.is_empty() {
                continue;
            }
            frame_index = (frame_index + 1) % decoded_frames.len();
            if let Some(tray) = app.tray_by_id("rundev-tray") {
                if tray
                    .set_icon(Some(decoded_frames[frame_index].clone()))
                    .is_ok()
                {
                    crate::diagnostics::heartbeat("tray");
                }
            }
        }
    });
}

pub(crate) fn show_main_window(app: &tauri::AppHandle) {
    open_main_window(app, None);
}

fn open_main_window(app: &tauri::AppHandle, tray_rect: Option<Rect>) {
    crate::window_lifecycle::main_opened();
    if MAIN_OPENING.swap(true, Ordering::Relaxed) {
        return;
    }
    let app = app.clone();
    // WebView2 creation can deadlock inside synchronous native event handlers.
    std::thread::spawn(move || {
        if let Ok(window) = crate::window_lifecycle::ensure(&app, "main") {
            let canvas_tray_rect = tray_rect.or_else(|| {
                app.tray_by_id("rundev-tray")
                    .and_then(|t| t.rect().ok().flatten())
            });
            if let Err(error) = layout::configure_for_open(&app, &window, canvas_tray_rect) {
                tracing::warn!(%error,"Tray canvas setup failed");
            }
            if let Some(rect) = tray_rect {
                position_near_tray(&app, &window, rect);
            } else if let Some(tray) = app.tray_by_id("rundev-tray") {
                if let Ok(Some(rect)) = tray.rect() {
                    position_near_tray(&app, &window, rect);
                }
            }
            let _ = window.show();
            let _ = app.emit_to("main", "rundev-window-visible", true);
            let _ = window.set_focus();
            refresh_usage_on_open(&app);
        }
        MAIN_OPENING.store(false, Ordering::Relaxed);
    });
}

pub(crate) fn set_system_panel_expanded(
    app: &tauri::AppHandle,
    expanded: bool,
    expansion_side: Option<&str>,
    previous_expansion_side: Option<&str>,
    summary_pinned: bool,
    wide_left_panel: bool,
) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "main window is unavailable".to_string())?;
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    let monitor = window.current_monitor().ok().flatten();
    let current_position = window.outer_position().map_err(|error| error.to_string())?;
    let previous_width = LAYOUT_WIDTH.load(Ordering::Relaxed);
    let target_width =
        (main_window_width(expanded, summary_pinned, wide_left_panel) * scale).round() as u32;
    LAYOUT_WIDTH.store(
        main_window_width(expanded, summary_pinned, wide_left_panel) as u32,
        Ordering::Relaxed,
    );
    let target_height = desired_main_window_height(
        scale,
        monitor
            .as_ref()
            .map(|monitor| monitor.work_area().size.height),
    );
    // Outer sizes can include native frame/shadow margins. Use the selected
    // logical layout to locate the visible main panel at every DPI.
    let current_left_inset = left_panel_inset(
        previous_width,
        scale,
        previous_expansion_side == Some("left"),
    );
    let target_left_inset = left_panel_inset(
        main_window_width(expanded, summary_pinned, wide_left_panel) as u32,
        scale,
        expanded && expansion_side == Some("left"),
    );
    let inferred_main_x = current_position
        .x
        .saturating_add(i32::try_from(current_left_inset).unwrap_or(i32::MAX));
    let anchor = COMPACT_MAIN_X.get_or_init(|| Mutex::new(None));
    let main_x = {
        let mut saved = anchor.lock().map_err(|error| error.to_string())?;
        // A right panel may have been clamped by the screen edge. The widget drawer
        // anchors to the main panel's current position, not the older origin.
        if wide_left_panel || (expanded && saved.is_none()) {
            *saved = Some(inferred_main_x);
        }
        saved.unwrap_or(inferred_main_x)
    };
    let mut x = main_x.saturating_sub(i32::try_from(target_left_inset).unwrap_or(i32::MAX));
    let mut y = current_position.y;

    if let Some(monitor) = monitor {
        let work = monitor.work_area();
        let gap = (WORK_AREA_GAP * scale).round() as i32;
        let min_x = work.position.x.saturating_add(gap);
        let min_y = work.position.y.saturating_add(gap);
        let max_x = work
            .position
            .x
            .saturating_add(i32::try_from(work.size.width).unwrap_or(i32::MAX))
            .saturating_sub(i32::try_from(target_width).unwrap_or(i32::MAX))
            .saturating_sub(gap);
        let max_y = work
            .position
            .y
            .saturating_add(i32::try_from(work.size.height).unwrap_or(i32::MAX))
            .saturating_sub(i32::try_from(target_height).unwrap_or(i32::MAX))
            .saturating_sub(gap);
        x = x.clamp(min_x, max_x.max(min_x));
        y = y.clamp(min_y, max_y.max(min_y));
    }

    window
        .set_size(PhysicalSize::new(target_width, target_height))
        .map_err(|error| error.to_string())?;
    window
        .set_position(PhysicalPosition::new(x, y))
        .map_err(|error| error.to_string())?;
    if !expanded {
        *anchor.lock().map_err(|error| error.to_string())? = None;
    }
    Ok(())
}

fn main_window_width(expanded: bool, summary_pinned: bool, wide_left_panel: bool) -> f64 {
    if wide_left_panel {
        COMPACT_WIDTH + 320.0
    } else if expanded {
        EXPANDED_WIDTH
    } else if summary_pinned {
        COMPACT_WIDTH + PINNED_SUMMARY_WIDTH
    } else {
        COMPACT_WIDTH
    }
}

fn left_panel_inset(logical_width: u32, scale: f64, left: bool) -> u32 {
    if left {
        (f64::from(logical_width.saturating_sub(COMPACT_WIDTH as u32)) * scale).round() as u32
    } else {
        0
    }
}

fn preferred_main_window_height(scale: f64, work_area_height: Option<u32>) -> u32 {
    let preferred = (PREFERRED_HEIGHT * scale).round() as u32;
    let compact = (COMPACT_HEIGHT * scale).round() as u32;
    let minimum = (MINIMUM_HEIGHT * scale).round() as u32;
    let reserved_gap = (WORK_AREA_GAP * 2.0 * scale).round() as u32;

    match work_area_height {
        Some(height) => {
            let available = height.saturating_sub(reserved_gap);
            if available >= preferred {
                preferred
            } else {
                available.min(compact).max(minimum.min(available))
            }
        }
        None => preferred,
    }
}

fn fitted_main_window_height(
    scale: f64,
    work_area_height: Option<u32>,
    content_height: u32,
) -> u32 {
    let desired = (f64::from(content_height.clamp(128, 1200)) * scale).ceil() as u32;
    let gap = (WORK_AREA_GAP * 2.0 * scale).ceil() as u32;
    work_area_height
        .map(|height| desired.min(height.saturating_sub(gap).max(1)))
        .unwrap_or(desired)
}

fn desired_main_window_height(scale: f64, work_area_height: Option<u32>) -> u32 {
    match CONTENT_HEIGHT.load(Ordering::Relaxed) {
        0 => preferred_main_window_height(scale, work_area_height),
        height => fitted_main_window_height(scale, work_area_height, height),
    }
}

fn layout_size(scale: f64, logical_width: u32, height: u32) -> PhysicalSize<u32> {
    PhysicalSize::new((f64::from(logical_width) * scale).round() as u32, height)
}

pub(crate) fn set_main_window_content_height(
    app: &tauri::AppHandle,
    height: u32,
) -> Result<(), String> {
    CONTENT_HEIGHT.store(height.clamp(128, 1200), Ordering::Relaxed);
    let window = app
        .get_webview_window("main")
        .ok_or("main window is unavailable")?;
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    let current = window.outer_size().map_err(|error| error.to_string())?;
    let origin = window.outer_position().map_err(|error| error.to_string())?;
    let monitor = window.current_monitor().ok().flatten();
    let target =
        desired_main_window_height(scale, monitor.as_ref().map(|m| m.work_area().size.height));
    let target_size = layout_size(scale, LAYOUT_WIDTH.load(Ordering::Relaxed), target);
    if current == target_size {
        return Ok(());
    }
    let mut y = origin.y;
    if let Some(monitor) = monitor {
        let area = monitor.work_area();
        let gap = (WORK_AREA_GAP * scale).round() as i32;
        let top = area.position.y.saturating_add(gap);
        let bottom = area
            .position
            .y
            .saturating_add(area.size.height as i32)
            .saturating_sub(gap);
        // Keep a bottom-tray popover attached to its bottom edge; top-menu popovers keep their top edge.
        if i64::from(origin.y) + i64::from(current.height / 2)
            > i64::from(area.position.y) + i64::from(area.size.height / 2)
        {
            y = origin
                .y
                .saturating_add(current.height as i32)
                .saturating_sub(target as i32);
        }
        y = y.clamp(top, bottom.saturating_sub(target as i32).max(top));
    }
    window
        .set_size(target_size)
        .map_err(|error| error.to_string())?;
    window
        .set_position(PhysicalPosition::new(origin.x, y))
        .map_err(|error| error.to_string())
}

fn toggle_main_window(app: &tauri::AppHandle, tray_rect: Rect) {
    if app
        .get_webview_window("main")
        .is_some_and(|window| window.is_visible().unwrap_or(false))
    {
        crate::window_lifecycle::hide_main(app);
        return;
    }
    open_main_window(app, Some(tray_rect));
}

fn refresh_usage_on_open(app: &tauri::AppHandle) {
    let pool = app.state::<AppState>().pool.clone();
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::join!(
            adapters::usage_limits::refresh(&pool),
            adapters::cursor::refresh_codex_and_cursor_on_open(pool.clone()),
        );
        let _ = app.emit("usage-refreshed", ());
    });
}

fn position_near_tray(app: &tauri::AppHandle, window: &tauri::WebviewWindow, tray_rect: Rect) {
    let Ok(window_size) = window.outer_size() else {
        return;
    };
    let Ok(monitors) = app.available_monitors() else {
        return;
    };

    let tray_position = tray_rect.position.to_physical::<f64>(1.0);
    let tray_size = tray_rect.size.to_physical::<f64>(1.0);
    let tray_center_x = tray_position.x + tray_size.width / 2.0;
    let tray_center_y = tray_position.y + tray_size.height / 2.0;
    let Some(monitor) = monitors.iter().find(|monitor| {
        let position = monitor.position();
        let size = monitor.size();
        tray_center_x >= f64::from(position.x)
            && tray_center_x <= f64::from(position.x) + f64::from(size.width)
            && tray_center_y >= f64::from(position.y)
            && tray_center_y <= f64::from(position.y) + f64::from(size.height)
    }) else {
        return;
    };

    let work = monitor.work_area();
    let work_left = f64::from(work.position.x);
    let work_top = f64::from(work.position.y);
    let work_right = work_left + f64::from(work.size.width);
    let work_bottom = work_top + f64::from(work.size.height);
    let width = f64::from(window_size.width);
    let height = f64::from(window_size.height);
    let gap = WORK_AREA_GAP;

    let mut x = tray_center_x - width / 2.0;
    let mut y;

    if tray_center_y >= work_bottom {
        // Windows taskbar at the bottom.
        y = tray_position.y - height - gap;
    } else if tray_center_y <= work_top {
        // macOS menu bar or a top-aligned Windows taskbar.
        y = tray_position.y + tray_size.height + gap;
    } else if tray_center_x >= work_right {
        // Right-aligned Windows taskbar.
        x = tray_position.x - width - gap;
        y = tray_center_y - height / 2.0;
    } else {
        // Left-aligned Windows taskbar.
        x = tray_position.x + tray_size.width + gap;
        y = tray_center_y - height / 2.0;
    }

    x = x.clamp(work_left + gap, work_right - width - gap);
    y = y.clamp(work_top + gap, work_bottom - height - gap);
    let _ = window.set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32));
}

#[cfg(test)]
mod tests {
    use super::{
        fitted_main_window_height, layout_size, left_panel_inset, main_window_width,
        preferred_main_window_height,
    };

    #[test]
    fn wide_left_panel_uses_the_visible_main_position_without_native_shadow_margins() {
        for scale in [1.0, 1.25, 1.5, 2.0] {
            let main_x = 1200;
            for old_width in [320, 372, 492, 640] {
                for old_left in [false, true] {
                    let previous_inset = left_panel_inset(old_width, scale, old_left) as i32;
                    let window_x = main_x - previous_inset;
                    let inferred_main_x = window_x + previous_inset;
                    let drawer_inset = left_panel_inset(640, scale, true) as i32;
                    let drawer_window_x = inferred_main_x - drawer_inset;
                    assert_eq!(drawer_window_x + drawer_inset, main_x);
                }
            }
        }
        assert_eq!(left_panel_inset(492, 1.25, true), 215);
        assert_eq!(left_panel_inset(640, 1.25, true), 400);
        assert_eq!(left_panel_inset(492, 1.25, false), 0);
    }

    #[test]
    fn content_height_updates_keep_the_collapsed_pinned_width_at_each_dpi() {
        for scale in [1.0, 1.25, 1.5, 2.0] {
            // The OS may still report the old 492px expanded window after
            // collapse. Content-height changes must use the chosen layout.
            let width = main_window_width(false, true, false) as u32;
            for height in [446, 460, 446] {
                let target =
                    layout_size(scale, width, fitted_main_window_height(scale, None, height));
                assert_eq!(target.width, (372.0 * scale).round() as u32);
                assert_ne!(target.width, (492.0 * scale).round() as u32);
            }
        }
    }

    #[test]
    fn fits_measured_content_and_clamps_to_monitor_work_area() {
        assert_eq!(fitted_main_window_height(1.0, Some(800), 164), 164);
        assert_eq!(fitted_main_window_height(1.5, Some(1200), 164), 246);
        assert_eq!(fitted_main_window_height(1.0, Some(800), 0), 128);
        assert_eq!(fitted_main_window_height(1.0, Some(800), 446), 446);
        assert_eq!(fitted_main_window_height(1.5, Some(1200), 446), 669);
        assert_eq!(fitted_main_window_height(1.0, Some(430), 446), 414);
        assert_eq!(fitted_main_window_height(1.0, Some(800), 600), 600);
    }

    #[test]
    fn preserves_space_for_pinned_summary_when_details_close() {
        assert_eq!(main_window_width(false, false, false), 320.0);
        assert_eq!(main_window_width(false, true, false), 372.0);
        assert_eq!(main_window_width(true, true, false), 492.0);
        assert_eq!(main_window_width(true, false, false), 492.0);
        for scale in [1.0, 1.25, 1.5, 2.0] {
            let width = main_window_width(true, true, true) as u32;
            for height in [400, 446, 520] {
                let target =
                    layout_size(scale, width, fitted_main_window_height(scale, None, height));
                assert_eq!(target.width, (640.0 * scale).round() as u32);
                assert_eq!(target.height, (f64::from(height) * scale).ceil() as u32);
            }
        }
    }

    #[test]
    fn uses_preferred_height_when_the_work_area_has_room() {
        assert_eq!(preferred_main_window_height(1.0, Some(800)), 520);
        assert_eq!(preferred_main_window_height(1.5, Some(1_200)), 780);
    }

    #[test]
    fn falls_back_to_compact_height_for_short_work_areas() {
        assert_eq!(preferred_main_window_height(1.0, Some(510)), 480);
        assert_eq!(preferred_main_window_height(1.0, Some(450)), 434);
    }
}
