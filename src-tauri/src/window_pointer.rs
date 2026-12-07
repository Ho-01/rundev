//! Ephemeral button state for native drag completion; never stored or counted.
#[cfg(windows)]
pub fn primary_mouse_button_pressed() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    unsafe { GetAsyncKeyState(i32::from(VK_LBUTTON.0)) < 0 }
}

#[cfg(target_os = "macos")]
pub fn primary_mouse_button_pressed() -> bool {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceButtonState(state_id: u32, button: u32) -> bool;
    }
    unsafe { CGEventSourceButtonState(0, 0) }
}

#[cfg(not(any(windows, target_os = "macos")))]
pub fn primary_mouse_button_pressed() -> bool {
    false
}
