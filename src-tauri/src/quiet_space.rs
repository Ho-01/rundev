//! Application scheduling. A single cancellable CPU job owns all screen bytes.
use crate::{
    adapters::screen_capture,
    screen_space::{self, Destination, Rect, Request},
};
use sqlx::SqlitePool;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
const KEY: &str = "character.window.quiet_space";
static ENABLED: AtomicBool = AtomicBool::new(false);
pub fn enabled() -> bool {
    ENABLED.load(Ordering::Relaxed)
}
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    enabled: bool,
    permitted: bool,
    supported: bool,
}
#[tauri::command]
pub fn get_quiet_space_settings() -> Settings {
    Settings {
        enabled: ENABLED.load(Ordering::Relaxed),
        permitted: screen_capture::permitted(),
        supported: screen_capture::supported(),
    }
}
#[tauri::command]
pub async fn set_quiet_space_enabled(
    enabled: bool,
    state: tauri::State<'_, crate::database::AppState>,
) -> Result<Settings, String> {
    if enabled {
        screen_capture::request_permission();
    }
    sqlx::query("INSERT INTO app_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(KEY).bind(enabled.to_string()).execute(&state.pool).await.map_err(|_|"설정을 저장하지 못했어요.".to_string())?;
    ENABLED.store(enabled, Ordering::Relaxed);
    Ok(get_quiet_space_settings())
}
pub async fn restore(pool: &SqlitePool) {
    let enabled = sqlx::query_scalar::<_, String>("SELECT value FROM app_settings WHERE key=?")
        .bind(KEY)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten()
        .is_some_and(|s| s == "true");
    ENABLED.store(enabled, Ordering::Relaxed);
}

struct Job {
    cancel: Arc<AtomicBool>,
    receiver: tokio::sync::oneshot::Receiver<Option<Destination>>,
    request: Request,
    started: Instant,
}
impl Drop for Job {
    fn drop(&mut self) {
        self.cancel.store(true, Ordering::Relaxed);
    }
}
pub struct Planner {
    job: Option<Job>,
    rest: Option<Instant>,
    last_attempt: Option<Instant>,
    attempted_this_rest: bool,
}
fn due(rested: Duration, since_attempt: Option<Duration>) -> bool {
    rested >= Duration::from_millis(700)
        && since_attempt.is_none_or(|elapsed| elapsed >= Duration::from_secs(30))
}
impl Planner {
    pub fn new() -> Self {
        Self {
            job: None,
            rest: None,
            last_attempt: None,
            attempted_this_rest: false,
        }
    }
    pub fn interrupt(&mut self) {
        self.rest = None;
        self.attempted_this_rest = false;
        if let Some(job) = &self.job {
            job.cancel.store(true, Ordering::Relaxed);
        }
    }
    pub fn arrived(&mut self) {
        self.last_attempt = Some(Instant::now());
        self.interrupt();
    }
    pub fn pending(&self) -> bool {
        self.job.as_ref().is_some_and(|job| {
            !job.cancel.load(Ordering::Relaxed) && job.started.elapsed() < Duration::from_secs(3)
        })
    }
    /// Called on each movement-loop tick; never waits on a capture or CPU scan.
    pub fn tick(
        &mut self,
        app: &AppHandle,
        window: &tauri::WebviewWindow,
        ready: bool,
    ) -> Option<Destination> {
        if !ready || !ENABLED.load(Ordering::Relaxed) {
            self.interrupt();
        }
        if let Some(job) = self.job.as_mut() {
            if job.started.elapsed() >= Duration::from_secs(3) {
                job.cancel.store(true, Ordering::Relaxed);
            }
            match job.receiver.try_recv() {
                Ok(value) => {
                    let valid = ready
                        && ENABLED.load(Ordering::Relaxed)
                        && !job.cancel.load(Ordering::Relaxed)
                        && snapshot(app, window)
                            .is_some_and(|current| same_place(job.request, current));
                    self.job = None;
                    if valid {
                        return value;
                    }
                }
                Err(tokio::sync::oneshot::error::TryRecvError::Closed) => {
                    self.job = None;
                }
                Err(tokio::sync::oneshot::error::TryRecvError::Empty) => return None,
            }
        }
        if !ready || !ENABLED.load(Ordering::Relaxed) || self.attempted_this_rest {
            return None;
        }
        let now = Instant::now();
        let rested = *self.rest.get_or_insert(now);
        if !due(
            now.duration_since(rested),
            self.last_attempt.map(|time| now.duration_since(time)),
        ) {
            return None;
        }
        self.last_attempt = Some(now);
        self.attempted_this_rest = true;
        if crate::activity::screen_is_locked() {
            return None;
        }
        let request = snapshot(app, window)?;
        let cancel = Arc::new(AtomicBool::new(false));
        let token = cancel.clone();
        let (sender, receiver) = tokio::sync::oneshot::channel();
        tauri::async_runtime::spawn_blocking(move || {
            let destination = if let Some(pixels) = screen_capture::capture(request, token.clone())
            {
                screen_space::locate(request, pixels, &token)
            } else if !token.load(Ordering::Relaxed) {
                screen_space::fallback(request, &token)
            } else {
                None
            };
            if !token.load(Ordering::Relaxed) {
                let _ = sender.send(destination);
            }
        });
        self.job = Some(Job {
            cancel,
            receiver,
            request,
            started: Instant::now(),
        });
        None
    }
}
fn same_place(a: Request, b: Request) -> bool {
    a.work == b.work
        && a.character == b.character
        && a.footprint == b.footprint
        && a.scale == b.scale
        && a.follow_radius == b.follow_radius
        && (a.follow_radius.is_none()
            || (a.pointer.0 - b.pointer.0).hypot(a.pointer.1 - b.pointer.1) < 40.0 * a.scale)
}
fn snapshot(app: &AppHandle, window: &tauri::WebviewWindow) -> Option<Request> {
    let pos = window.outer_position().ok()?;
    let size = window.outer_size().ok()?;
    let monitor = window.current_monitor().ok().flatten()?;
    let work = monitor.work_area();
    let scale = monitor.scale_factor();
    let character = Rect {
        x: pos.x,
        y: pos.y,
        width: size.width as i32,
        height: size.height as i32,
    };
    let mut left = pos.x;
    let mut top = pos.y;
    let mut right = character.right();
    let mut bottom = character.bottom();
    if let Some(overlay) = app
        .get_webview_window("character-salary")
        .filter(|w| w.is_visible().unwrap_or(false))
    {
        if let (Ok(p), Ok(s)) = (overlay.outer_position(), overlay.outer_size()) {
            left = left.min(p.x);
            top = top.min(p.y);
            right = right.max(p.x + s.width as i32);
            bottom = bottom.max(p.y + s.height as i32);
        }
    }
    let pointer = window.cursor_position().ok()?;
    Some(Request {
        work: Rect {
            x: work.position.x,
            y: work.position.y,
            width: work.size.width as i32,
            height: work.size.height as i32,
        },
        character,
        footprint: Rect {
            x: left - pos.x,
            y: top - pos.y,
            width: right - left,
            height: bottom - top,
        },
        pointer: (pointer.x, pointer.y),
        scale,
        follow_radius: crate::character_window::is_pointer_following()
            .then(|| crate::character_window::get_follow_preferences().radius * scale),
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn captures_only_after_settling_and_never_more_than_once_per_cooldown() {
        assert!(!due(Duration::from_millis(699), None));
        assert!(due(Duration::from_millis(700), None));
        assert!(!due(Duration::from_secs(20), Some(Duration::from_secs(29))));
        assert!(due(Duration::from_secs(20), Some(Duration::from_secs(30))));
    }
    #[test]
    fn interruption_cancels_without_detaching_another_worker() {
        let mut p = Planner::new();
        let (sender, receiver) = tokio::sync::oneshot::channel();
        let token = Arc::new(AtomicBool::new(false));
        let rect = Rect {
            x: 0,
            y: 0,
            width: 48,
            height: 48,
        };
        p.job = Some(Job {
            cancel: token.clone(),
            receiver,
            request: Request {
                work: rect,
                character: rect,
                footprint: rect,
                pointer: (0.0, 0.0),
                scale: 1.0,
                follow_radius: None,
            },
            started: Instant::now(),
        });
        p.rest = Some(Instant::now());
        p.interrupt();
        assert!(token.load(Ordering::Relaxed));
        assert!(p.job.is_some());
        assert!(p.rest.is_none());
        drop(sender);
    }
    #[test]
    fn late_result_is_invalid_after_resize_monitor_or_cursor_change() {
        let rect = Rect {
            x: 0,
            y: 0,
            width: 48,
            height: 48,
        };
        let a = Request {
            work: rect,
            character: rect,
            footprint: rect,
            pointer: (0.0, 0.0),
            scale: 1.0,
            follow_radius: Some(160.0),
        };
        let mut b = a;
        b.character.width = 64;
        assert!(!same_place(a, b));
        b = a;
        b.work.x = -1920;
        assert!(!same_place(a, b));
        b = a;
        b.pointer.0 = 100.0;
        assert!(!same_place(a, b));
        assert!(same_place(a, a));
    }
}
