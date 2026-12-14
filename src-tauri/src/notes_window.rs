use crate::{database::AppState, notes};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Manager, PhysicalPosition, State, WebviewWindow};

const SNAP_DISTANCE_LOGICAL: f64 = 24.0;
static SNAP_ENABLED: AtomicBool = AtomicBool::new(false);
static MOVE_GENERATION: AtomicU64 = AtomicU64::new(0);

fn dock_position(
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    area_x: i32,
    area_y: i32,
    area_width: u32,
    area_height: u32,
    distance: i32,
) -> (i32, i32) {
    let right = area_x + area_width.saturating_sub(width) as i32;
    let bottom = area_y + area_height.saturating_sub(height) as i32;
    fn snap(value: i32, first: i32, last: i32, distance: i32) -> i32 {
        let first_gap = (i64::from(value) - i64::from(first)).abs();
        let last_gap = (i64::from(value) - i64::from(last)).abs();
        if first_gap.min(last_gap) > i64::from(distance) {
            return value;
        }
        if first_gap <= last_gap {
            first
        } else {
            last
        }
    }
    (
        snap(x, area_x, right, distance),
        snap(y, area_y, bottom, distance),
    )
}

fn snap_window(window: &WebviewWindow) -> Result<(), String> {
    let Some(monitor) = window.current_monitor().map_err(|e| e.to_string())? else {
        return Ok(());
    };
    let area = monitor.work_area();
    let size = window.outer_size().map_err(|e| e.to_string())?;
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let (x, y) = dock_position(
        pos.x,
        pos.y,
        size.width,
        size.height,
        area.position.x,
        area.position.y,
        area.size.width,
        area.size.height,
        (SNAP_DISTANCE_LOGICAL * scale).round() as i32,
    );
    if (x, y) != (pos.x, pos.y) {
        window
            .set_position(PhysicalPosition::new(x, y))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Wait for a drop, including when the pointer pauses mid-drag. Never pull a
/// held window back toward a wall or constrain moving it to another monitor.
pub fn moved(app: &AppHandle) {
    if !SNAP_ENABLED.load(Ordering::Relaxed) {
        return;
    }
    let generation = MOVE_GENERATION.fetch_add(1, Ordering::Relaxed) + 1;
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(100)).await;
        loop {
            if !SNAP_ENABLED.load(Ordering::Relaxed)
                || MOVE_GENERATION.load(Ordering::Relaxed) != generation
            {
                return;
            }
            if !crate::window_pointer::primary_mouse_button_pressed() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(30)).await;
        }
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if SNAP_ENABLED.load(Ordering::Relaxed)
                && MOVE_GENERATION.load(Ordering::Relaxed) == generation
                && !crate::window_pointer::primary_mouse_button_pressed()
            {
                if let Some(window) = handle.get_webview_window("notes") {
                    let _ = snap_window(&window);
                }
            }
        });
    });
}

pub fn apply_mode(window: &WebviewWindow, sticky: bool, always_on_top: bool) -> Result<(), String> {
    window
        .set_always_on_top(always_on_top)
        .map_err(|e| e.to_string())?;
    window.set_resizable(true).map_err(|e| e.to_string())?;
    SNAP_ENABLED.store(sticky, Ordering::Relaxed);
    MOVE_GENERATION.fetch_add(1, Ordering::Relaxed);
    if sticky && !crate::window_pointer::primary_mouse_button_pressed() {
        snap_window(window)?;
    }
    Ok(())
}

pub async fn open(app: AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let note = notes::load(&state.pool).await?;
    let (sender, receiver) = tokio::sync::oneshot::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let result = (|| {
            let window =
                crate::window_lifecycle::ensure(&handle, "notes").map_err(|e| e.to_string())?;
            apply_mode(&window, note.sticky, note.always_on_top)?;
            window.show().map_err(|e| e.to_string())?;
            window.set_focus().map_err(|e| e.to_string())
        })();
        let _ = sender.send(result);
    })
    .map_err(|e| e.to_string())?;
    receiver.await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn open_notes(app: AppHandle) -> Result<(), String> {
    open(app).await
}

#[tauri::command]
pub async fn get_note(state: State<'_, AppState>) -> Result<notes::Note, String> {
    notes::load(&state.pool).await
}

#[tauri::command]
pub async fn save_note(
    state: State<'_, AppState>,
    document: notes::Document,
    revision: i64,
) -> Result<i64, String> {
    notes::save(&state.pool, &document, revision).await
}

#[tauri::command]
pub async fn export_note(
    window: WebviewWindow,
    title: String,
    markdown: String,
) -> Result<bool, String> {
    use tauri_plugin_dialog::DialogExt;
    if window.label() != "notes" || markdown.len() > 2_000_000 {
        return Err("메모를 파일로 저장할 수 없어요.".into());
    }
    let filename = crate::notes_export::suggested_name(&title);
    let (sender, receiver) = tokio::sync::oneshot::channel();
    window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("메모를 다른 이름으로 저장")
        .add_filter("Markdown", &["md"])
        .set_file_name(filename)
        .save_file(move |path| {
            let _ = sender.send(path);
        });
    let Some(path) = receiver
        .await
        .map_err(|_| "저장 창을 열지 못했어요.".to_string())?
    else {
        return Ok(false);
    };
    let path = path
        .into_path()
        .map_err(|_| "저장할 파일 위치를 확인해 주세요.".to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        crate::notes_export::write_markdown(&path, &markdown)
    })
    .await
    .map_err(|_| "파일 저장을 완료하지 못했어요.".to_string())??;
    Ok(true)
}

#[tauri::command]
pub async fn set_note_mode(
    app: AppHandle,
    state: State<'_, AppState>,
    sticky: bool,
    always_on_top: bool,
) -> Result<(), String> {
    let previous = notes::load(&state.pool).await?;
    let window = app
        .get_webview_window("notes")
        .ok_or("메모장이 열려 있지 않아요.")?;
    apply_mode(&window, sticky, always_on_top)?;
    if let Err(error) = notes::set_mode(&state.pool, sticky, always_on_top).await {
        let _ = apply_mode(&window, previous.sticky, previous.always_on_top);
        return Err(error);
    }
    Ok(())
}

#[tauri::command]
pub fn hide_notes(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("notes") {
        window.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::dock_position;
    #[test]
    fn only_snaps_near_walls_and_handles_both_corner_axes() {
        let snap = |x, y| dock_position(x, y, 420, 560, 0, 0, 1920, 1040, 24);
        assert_eq!(snap(100, 200), (100, 200));
        assert_eq!(snap(24, 200), (0, 200));
        assert_eq!(snap(25, 200), (25, 200));
        assert_eq!(snap(-10, 200), (0, 200));
        assert_eq!(snap(1480, 200), (1500, 200));
        assert_eq!(snap(100, 20), (100, 0));
        assert_eq!(snap(100, 465), (100, 480));
        assert_eq!(snap(12, 14), (0, 0));
        assert_eq!(snap(1480, 466), (1500, 480));
        assert_eq!(snap(12, 466), (0, 480));
        assert_eq!(snap(1480, 14), (1500, 0));
        // Pulling well away from a previously snapped edge remains free.
        assert_eq!(snap(85, 90), (85, 90));
    }
    #[test]
    fn respects_negative_monitor_origins_and_physical_dpi_thresholds() {
        assert_eq!(
            dock_position(-435, 100, 420, 560, -1920, 0, 1920, 1040, 24),
            (-420, 100)
        );
        assert_eq!(
            dock_position(-1900, 10, 420, 560, -1920, 0, 1920, 1040, 24),
            (-1920, 0)
        );
        assert_eq!(
            dock_position(35, 100, 630, 840, 0, 0, 2880, 1560, 36),
            (0, 100)
        );
        assert_eq!(
            dock_position(37, 100, 630, 840, 0, 0, 2880, 1560, 36),
            (37, 100)
        );
    }
}
