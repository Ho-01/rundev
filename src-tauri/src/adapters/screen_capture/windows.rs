use super::*;
use ::windows::Win32::Graphics::Gdi::*;
use zeroize::{Zeroize, Zeroizing};

pub(super) fn capture(request: Request, cancel: &AtomicBool) -> Option<Pixels> {
    unsafe {
        let screen = GetDC(None);
        if screen.0.is_null() {
            return None;
        }
        let memory = CreateCompatibleDC(Some(screen));
        if memory.0.is_null() {
            let _ = ReleaseDC(None, screen);
            return None;
        }
        let mut info = BITMAPINFO::default();
        info.bmiHeader = BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: request.work.width,
            biHeight: -request.work.height,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        };
        let mut address: *mut std::ffi::c_void = std::ptr::null_mut();
        let bitmap = CreateDIBSection(Some(screen), &info, DIB_RGB_COLORS, &mut address, None, 0);
        let result = if let Ok(bitmap) = bitmap {
            let old = SelectObject(memory, bitmap.into());
            if address.is_null() || old.0.is_null() || old.0 as isize == -1 {
                if !old.0.is_null() && old.0 as isize != -1 {
                    SelectObject(memory, old);
                }
                let _ = DeleteObject(bitmap.into());
                let _ = DeleteDC(memory);
                let _ = ReleaseDC(None, screen);
                return None;
            }
            let bytes = std::slice::from_raw_parts_mut(
                address.cast::<u8>(),
                request.work.width as usize * request.work.height as usize * 4,
            );
            let captured = if !cancel.load(Ordering::Relaxed)
                && BitBlt(
                    memory,
                    0,
                    0,
                    request.work.width,
                    request.work.height,
                    Some(screen),
                    request.work.x,
                    request.work.y,
                    SRCCOPY | CAPTUREBLT,
                )
                .is_ok()
                && !cancel.load(Ordering::Relaxed)
            {
                Some(Pixels {
                    width: request.work.width as usize,
                    height: request.work.height as usize,
                    bgra: Zeroizing::new(bytes.to_vec()),
                })
            } else {
                None
            };
            bytes.zeroize();
            SelectObject(memory, old);
            let _ = DeleteObject(bitmap.into());
            captured
        } else {
            None
        };
        let _ = DeleteDC(memory);
        let _ = ReleaseDC(None, screen);
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "Explicitly authorized interactive desktop capture; pixels are never printed or saved"]
    fn actual_screen_probe() {
        use ::windows::Win32::UI::WindowsAndMessaging::{
            GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN,
        };
        let width = unsafe { GetSystemMetrics(SM_CXSCREEN) };
        let height = unsafe { GetSystemMetrics(SM_CYSCREEN) };
        let request = Request {
            work: crate::screen_space::Rect {
                x: 0,
                y: 0,
                width,
                height,
            },
            character: crate::screen_space::Rect {
                x: 100,
                y: 100,
                width: 48,
                height: 48,
            },
            footprint: crate::screen_space::Rect {
                x: 0,
                y: 0,
                width: 48,
                height: 48,
            },
            pointer: (0.0, 0.0),
            scale: 1.0,
            follow_radius: None,
        };
        let token = AtomicBool::new(false);
        let image = capture(request, &token).expect("interactive desktop must be capturable");
        assert_eq!(image.bgra.len(), width as usize * height as usize * 4);
        assert!(crate::screen_space::locate(request, image, &token).is_some());
    }
}
