//! ScreenCaptureKit is loaded dynamically so older macOS can still run RunDev.
//! Only one screenshot is requested; no SCStream, file URL or recording output.
use super::*;
use block2::RcBlock;
use objc2::{
    msg_send,
    rc::{Allocated, Retained},
    runtime::{AnyClass, AnyObject},
};
use objc2_core_graphics::CGImage;
use objc2_foundation::{NSArray, NSError, NSPoint, NSRect, NSSize};
use std::{
    ffi::c_void,
    sync::{mpsc, OnceLock},
    time::{Duration, Instant},
};
use zeroize::Zeroizing;
#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGPreflightScreenCaptureAccess() -> bool;
    fn CGRequestScreenCaptureAccess() -> bool;
    fn CGColorSpaceCreateDeviceRGB() -> *mut c_void;
    fn CGColorSpaceRelease(space: *mut c_void);
    fn CGBitmapContextCreate(
        data: *mut c_void,
        width: usize,
        height: usize,
        bits: usize,
        stride: usize,
        space: *mut c_void,
        info: u32,
    ) -> *mut c_void;
    fn CGContextDrawImage(context: *mut c_void, rect: NSRect, image: *const CGImage);
    fn CGContextRelease(context: *mut c_void);
}
extern "C" {
    fn dlopen(path: *const i8, mode: i32) -> *mut c_void;
}
pub(super) fn supported() -> bool {
    static LOADED: OnceLock<bool> = OnceLock::new();
    *LOADED.get_or_init(|| unsafe {
        !dlopen(
            c"/System/Library/Frameworks/ScreenCaptureKit.framework/ScreenCaptureKit".as_ptr(),
            1,
        )
        .is_null()
    }) && AnyClass::get(c"SCScreenshotManager").is_some()
}
pub(super) fn permitted() -> bool {
    supported() && unsafe { CGPreflightScreenCaptureAccess() }
}
pub(super) fn request_permission() -> bool {
    supported() && unsafe { CGRequestScreenCaptureAccess() }
}
unsafe fn copy_pixels(
    image: *const CGImage,
    request: Request,
    cancel: &AtomicBool,
) -> Option<Pixels> {
    if image.is_null() || cancel.load(Ordering::Relaxed) {
        return None;
    }
    let width = request.work.width as usize;
    let height = request.work.height as usize;
    let mut pixels = Zeroizing::new(vec![0u8; width * height * 4]);
    let space = CGColorSpaceCreateDeviceRGB();
    if space.is_null() {
        return None;
    }
    // Native little-endian premultiplied-first is BGRA, matching the Windows path.
    let context = CGBitmapContextCreate(
        pixels.as_mut_ptr().cast(),
        width,
        height,
        8,
        width * 4,
        space,
        2 | (2 << 12),
    );
    CGColorSpaceRelease(space);
    if context.is_null() {
        return None;
    }
    CGContextDrawImage(
        context,
        NSRect::new(
            NSPoint::new(0.0, 0.0),
            NSSize::new(width as f64, height as f64),
        ),
        image,
    );
    CGContextRelease(context);
    if cancel.load(Ordering::Relaxed) {
        return None;
    }
    Some(Pixels {
        width,
        height,
        bgra: pixels,
    })
}
pub(super) fn capture(request: Request, cancel: Arc<AtomicBool>) -> Option<Pixels> {
    if !permitted() {
        return None;
    }
    let (sender, receiver) = mpsc::sync_channel(1);
    let token = cancel.clone();
    let share = RcBlock::new(move |content: *mut AnyObject, error: *mut NSError| unsafe {
        if content.is_null() || !error.is_null() || token.load(Ordering::Relaxed) {
            let _ = sender.try_send(None);
            return;
        }
        objc2::rc::autoreleasepool(|_| {
            let displays: Retained<NSArray<AnyObject>> = msg_send![content, displays];
            let windows: Retained<NSArray<AnyObject>> = msg_send![content, windows];
            let logical_x =
                (request.work.x as f64 + request.work.width as f64 / 2.0) / request.scale;
            let logical_y =
                (request.work.y as f64 + request.work.height as f64 / 2.0) / request.scale;
            let display = (0..displays.count())
                .map(|i| displays.objectAtIndex(i))
                .find(|d| {
                    let frame: NSRect = msg_send![&**d, frame];
                    logical_x >= frame.origin.x
                        && logical_x < frame.origin.x + frame.size.width
                        && logical_y >= frame.origin.y
                        && logical_y < frame.origin.y + frame.size.height
                });
            let Some(display) = display else {
                let _ = sender.try_send(None);
                return;
            };
            let frame: NSRect = msg_send![&*display, frame];
            let excluded: Vec<_> = (0..windows.count())
                .map(|i| windows.objectAtIndex(i))
                .filter(|window| {
                    let owner: Option<Retained<AnyObject>> =
                        msg_send![&**window, owningApplication];
                    owner.is_some_and(|owner| {
                        let pid: i32 = msg_send![&*owner, processID];
                        pid as u32 == std::process::id()
                    })
                })
                .collect();
            let excluded = NSArray::from_retained_slice(&excluded);
            let Some(filter_class) = AnyClass::get(c"SCContentFilter") else {
                let _ = sender.try_send(None);
                return;
            };
            let Some(config_class) = AnyClass::get(c"SCStreamConfiguration") else {
                let _ = sender.try_send(None);
                return;
            };
            let Some(manager) = AnyClass::get(c"SCScreenshotManager") else {
                let _ = sender.try_send(None);
                return;
            };
            let allocated: Allocated<AnyObject> = msg_send![filter_class, alloc];
            let filter: Retained<AnyObject> =
                msg_send![allocated,initWithDisplay:&*display,excludingWindows:&*excluded];
            let config: Retained<AnyObject> = msg_send![config_class, new];
            let _: () = msg_send![&*config,setWidth:request.work.width as usize];
            let _: () = msg_send![&*config,setHeight:request.work.height as usize];
            let _: () = msg_send![&*config,setShowsCursor:false];
            let rect = NSRect::new(
                NSPoint::new(
                    request.work.x as f64 / request.scale - frame.origin.x,
                    request.work.y as f64 / request.scale - frame.origin.y,
                ),
                NSSize::new(
                    request.work.width as f64 / request.scale,
                    request.work.height as f64 / request.scale,
                ),
            );
            let _: () = msg_send![&*config,setSourceRect:rect];
            if token.load(Ordering::Relaxed) {
                return;
            }
            let sender = sender.clone();
            let image_token = token.clone();
            let finished = RcBlock::new(move |image: *mut CGImage, error: *mut NSError| {
                let pixels = if error.is_null() {
                    copy_pixels(image, request, &image_token)
                } else {
                    None
                };
                let _ = sender.try_send(pixels);
            });
            let _: () = msg_send![manager,captureImageWithFilter:&*filter,configuration:&*config,completionHandler:&*finished];
        });
    });
    unsafe {
        let class = AnyClass::get(c"SCShareableContent")?;
        let _: () = msg_send![class,getShareableContentExcludingDesktopWindows:true,onScreenWindowsOnly:true,completionHandler:&*share];
    }
    let started = Instant::now();
    loop {
        if cancel.load(Ordering::Relaxed) || started.elapsed() > Duration::from_secs(3) {
            cancel.store(true, Ordering::Relaxed);
            return None;
        }
        match receiver.recv_timeout(Duration::from_millis(20)) {
            Ok(image) => return image,
            Err(mpsc::RecvTimeoutError::Disconnected) => return None,
            Err(mpsc::RecvTimeoutError::Timeout) => {}
        }
    }
}
