//! One transient monitor image. No encoders, files, logging, OCR or networking.
use crate::screen_space::{Pixels, Request};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;
pub fn supported() -> bool {
    #[cfg(target_os = "macos")]
    {
        return macos::supported();
    }
    #[cfg(not(target_os = "macos"))]
    {
        cfg!(windows)
    }
}
pub fn permitted() -> bool {
    #[cfg(target_os = "macos")]
    {
        return macos::permitted();
    }
    #[cfg(not(target_os = "macos"))]
    {
        cfg!(windows)
    }
}
pub fn request_permission() -> bool {
    #[cfg(target_os = "macos")]
    {
        return macos::request_permission();
    }
    #[cfg(not(target_os = "macos"))]
    {
        permitted()
    }
}
pub fn capture(request: Request, cancel: Arc<AtomicBool>) -> Option<Pixels> {
    if cancel.load(Ordering::Relaxed)
        || !permitted()
        || request.work.width <= 1
        || request.work.height <= 1
        || (request.work.width as u64) * (request.work.height as u64) > 16_000_000
    {
        return None;
    }
    #[cfg(windows)]
    {
        return windows::capture(request, &cancel);
    }
    #[cfg(target_os = "macos")]
    {
        return macos::capture(request, cancel);
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        None
    }
}
