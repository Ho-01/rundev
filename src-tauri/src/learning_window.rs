//! Learning opens inside the existing tray popover. RFC links use the OS browser.
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter};

static LEARNING_REQUESTED: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub async fn open_learning(app: AppHandle) -> Result<(), String> {
    LEARNING_REQUESTED.store(true, Ordering::SeqCst);
    crate::tray::show_main_window(&app);
    // An existing main consumes the event; a newly created view consumes on mount.
    let _ = app.emit_to("main", "rundev-open-learning", ());
    Ok(())
}

#[tauri::command]
pub fn take_learning_request() -> bool {
    LEARNING_REQUESTED.swap(false, Ordering::SeqCst)
}

fn reference_url(section: &str) -> Result<String, String> {
    if let Some(term) = crate::learning::bank()
        .terms
        .iter()
        .find(|term| term.id == section)
    {
        if term.source.url.starts_with("https://") {
            return Ok(term.source.url.clone());
        }
        return Err("등록되지 않은 학습 근거입니다.".into());
    }
    if let Some(question) = crate::learning::bank()
        .questions
        .iter()
        .find(|q| q.id == section)
    {
        if question.source.url.starts_with("https://") {
            return Ok(question.source.url.clone());
        }
        return Err("등록되지 않은 학습 근거입니다.".into());
    }
    if !matches!(
        section,
        "2.2"
            | "3.1"
            | "3.4"
            | "3.6"
            | "3.6.1"
            | "3.7.1"
            | "3.7.4"
            | "3.8.1"
            | "3.8.4"
            | "3.8.6.1"
            | "3.9.1.2"
    ) {
        return Err("등록되지 않은 학습 근거입니다.".into());
    }
    Ok(format!(
        "https://www.rfc-editor.org/rfc/rfc9293.html#section-{section}"
    ))
}

#[tauri::command]
pub fn open_learning_reference(section: String) -> Result<(), String> {
    let url = reference_url(&section)?;
    #[cfg(windows)]
    let mut command = std::process::Command::new("explorer");
    #[cfg(target_os = "macos")]
    let mut command = std::process::Command::new("open");
    #[cfg(not(any(windows, target_os = "macos")))]
    let mut command = std::process::Command::new("xdg-open");
    command
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    #[test]
    fn references_can_only_open_registered_rfc_sections() {
        assert_eq!(
            super::reference_url("3.4").unwrap(),
            "https://www.rfc-editor.org/rfc/rfc9293.html#section-3.4"
        );
        assert!(super::reference_url("https://example.com").is_err());
        assert!(super::reference_url("3.4 & calc.exe").is_err());
        assert_eq!(
            super::reference_url("cs.v1.os.threads").unwrap(),
            "https://docs.python.org/3/library/threading.html"
        );
        assert!(super::reference_url("cs.v1.unknown").is_err());
        assert_eq!(
            super::reference_url("term.network.nagle").unwrap(),
            "https://www.rfc-editor.org/rfc/rfc896.html"
        );
        assert!(super::reference_url("term.unknown").is_err());
    }
}
