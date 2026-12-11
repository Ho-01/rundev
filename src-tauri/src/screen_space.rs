//! Geometry only: temporary pixels -> a conservative quiet destination. No text/OCR.
use std::sync::atomic::{AtomicBool, Ordering};
use zeroize::Zeroizing;

#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}
impl Rect {
    pub fn right(self) -> i32 {
        self.x + self.width
    }
    pub fn bottom(self) -> i32 {
        self.y + self.height
    }
    fn contains(self, other: Self) -> bool {
        other.x >= self.x
            && other.y >= self.y
            && other.right() <= self.right()
            && other.bottom() <= self.bottom()
    }
    fn overlaps(self, other: Self) -> bool {
        self.x < other.right()
            && other.x < self.right()
            && self.y < other.bottom()
            && other.y < self.bottom()
    }
}
#[derive(Clone, Copy, PartialEq)]
pub struct Request {
    pub work: Rect,
    pub character: Rect,
    /// Union of sprite + visible salary bubble, relative to sprite origin.
    pub footprint: Rect,
    pub pointer: (f64, f64),
    pub scale: f64,
    pub follow_radius: Option<f64>,
}
impl Request {
    fn occupied_at(self, x: i32, y: i32) -> Rect {
        Rect {
            x: x + self.footprint.x,
            y: y + self.footprint.y,
            ..self.footprint
        }
    }
    fn allowed(self, x: i32, y: i32) -> bool {
        if !self.work.contains(self.occupied_at(x, y)) {
            return false;
        }
        if let Some(radius) = self.follow_radius {
            let distance = (x as f64 + self.character.width as f64 / 2.0 - self.pointer.0)
                .hypot(y as f64 + self.character.height as f64 / 2.0 - self.pointer.1);
            let inner =
                60.0 * self.scale + self.character.width.max(self.character.height) as f64 / 2.0;
            return distance >= inner && distance <= radius.max(inner + 16.0 * self.scale);
        }
        true
    }
    fn candidate_bounds(self) -> Rect {
        let mut left = self.work.x - self.footprint.x;
        let mut top = self.work.y - self.footprint.y;
        let mut right = self.work.right() - self.footprint.right();
        let mut bottom = self.work.bottom() - self.footprint.bottom();
        if let Some(radius) = self.follow_radius {
            let radius = radius.max(
                76.0 * self.scale + self.character.width.max(self.character.height) as f64 / 2.0,
            );
            left = left
                .max((self.pointer.0 - radius - self.character.width as f64 / 2.0).ceil() as i32);
            right = right
                .min((self.pointer.0 + radius - self.character.width as f64 / 2.0).floor() as i32);
            top = top
                .max((self.pointer.1 - radius - self.character.height as f64 / 2.0).ceil() as i32);
            bottom = bottom
                .min((self.pointer.1 + radius - self.character.height as f64 / 2.0).floor() as i32);
        }
        Rect {
            x: left,
            y: top,
            width: (right - left).max(0),
            height: (bottom - top).max(0),
        }
    }
}
/// No Debug/Serialize implementation: pixel buffers must never enter diagnostics.
pub struct Pixels {
    pub width: usize,
    pub height: usize,
    pub bgra: Zeroizing<Vec<u8>>,
}
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Destination {
    pub x: i32,
    pub y: i32,
}

struct Density {
    width: usize,
    height: usize,
    cell: i32,
    sums: Zeroizing<Vec<u32>>,
}
impl Density {
    fn from_pixels(pixels: &Pixels, scale: f64, cancel: &AtomicBool) -> Option<Self> {
        if pixels.width < 2
            || pixels.height < 2
            || pixels.bgra.len() != pixels.width.checked_mul(pixels.height)?.checked_mul(4)?
        {
            return None;
        }
        let cell = (4.0 * scale).round().max(2.0) as usize;
        let width = pixels.width.div_ceil(cell);
        let height = pixels.height.div_ceil(cell);
        let mut occupied = Zeroizing::new(vec![0u8; width * height]);
        for y in 1..pixels.height {
            if y % 16 == 0 && cancel.load(Ordering::Relaxed) {
                return None;
            }
            for x in 1..pixels.width {
                let index = (y * pixels.width + x) * 4;
                let contrast = (0..3).any(|c| {
                    pixels.bgra[index + c].abs_diff(pixels.bgra[index - 4 + c]) >= 18
                        || pixels.bgra[index + c]
                            .abs_diff(pixels.bgra[index - pixels.width * 4 + c])
                            >= 18
                });
                if contrast {
                    occupied[(y / cell) * width + x / cell] = 1;
                }
            }
        }
        let mut sums = Zeroizing::new(vec![0u32; (width + 1) * (height + 1)]);
        for y in 0..height {
            if cancel.load(Ordering::Relaxed) {
                return None;
            }
            let mut row = 0;
            for x in 0..width {
                row += occupied[y * width + x] as u32;
                sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row;
            }
        }
        Some(Self {
            width,
            height,
            cell: cell as i32,
            sums,
        })
    }
    fn score(&self, work: Rect, rect: Rect) -> u32 {
        // One-cell safety margin covers the whitespace around glyphs and icons.
        let left = ((rect.x - work.x) / self.cell - 1).max(0) as usize;
        let top = ((rect.y - work.y) / self.cell - 1).max(0) as usize;
        let right = (((rect.right() - work.x + self.cell - 1) / self.cell + 1).max(0) as usize)
            .min(self.width);
        let bottom = (((rect.bottom() - work.y + self.cell - 1) / self.cell + 1).max(0) as usize)
            .min(self.height);
        let pitch = self.width + 1;
        self.sums[bottom * pitch + right] + self.sums[top * pitch + left]
            - self.sums[top * pitch + right]
            - self.sums[bottom * pitch + left]
    }
}
fn candidates(request: Request) -> Vec<Destination> {
    let bounds = request.candidate_bounds();
    let step = (24.0 * request.scale).round().max(8.0) as usize;
    let mut result = Vec::new();
    for y in (bounds.y..=bounds.bottom()).step_by(step) {
        for x in (bounds.x..=bounds.right()).step_by(step) {
            if request.allowed(x, y) {
                result.push(Destination { x, y });
            }
        }
    }
    // Include exact edges, even when monitor dimensions are not a grid multiple.
    for x in (bounds.x..=bounds.right()).step_by(step) {
        for y in [bounds.y, bounds.bottom()] {
            if request.allowed(x, y) {
                result.push(Destination { x, y });
            }
        }
    }
    for y in (bounds.y..=bounds.bottom()).step_by(step) {
        for x in [bounds.x, bounds.right()] {
            if request.allowed(x, y) {
                result.push(Destination { x, y });
            }
        }
    }
    result
}
fn distance(request: Request, p: Destination) -> f64 {
    ((p.x - request.character.x) as f64).hypot((p.y - request.character.y) as f64)
}
fn edge_distance(request: Request, p: Destination) -> i32 {
    let footprint = request.occupied_at(p.x, p.y);
    (footprint.x - request.work.x)
        .min(request.work.right() - footprint.right())
        .min(footprint.y - request.work.y)
        .min(request.work.bottom() - footprint.bottom())
}
pub fn fallback(request: Request, cancel: &AtomicBool) -> Option<Destination> {
    candidates(request)
        .into_iter()
        .take_while(|_| !cancel.load(Ordering::Relaxed))
        .min_by(|a, b| {
            edge_distance(request, *a)
                .cmp(&edge_distance(request, *b))
                .then_with(|| distance(request, *a).total_cmp(&distance(request, *b)))
        })
}
pub fn locate(request: Request, pixels: Pixels, cancel: &AtomicBool) -> Option<Destination> {
    if pixels.width != request.work.width as usize
        || pixels.height != request.work.height as usize
        || cancel.load(Ordering::Relaxed)
    {
        return None;
    }
    let density = Density::from_pixels(&pixels, request.scale, cancel)?;
    // Destroy the original screenshot before searching candidates.
    drop(pixels);
    let old = request.occupied_at(request.character.x, request.character.y);
    let choices = candidates(request);
    let mut quiet = None;
    let mut edge = None;
    for candidate in choices {
        if cancel.load(Ordering::Relaxed) {
            return None;
        }
        let rect = request.occupied_at(candidate.x, candidate.y);
        let score = density.score(request.work, rect);
        let travel = distance(request, candidate);
        // Our own always-on-top pixels conceal what is below them: do not assume
        // that area is blank or let the sprite classify itself as screen text.
        if score == 0 && !rect.overlaps(old) && quiet.as_ref().is_none_or(|(_, d)| travel < *d) {
            quiet = Some((candidate, travel));
        }
        let rank = (edge_distance(request, candidate), score);
        if edge
            .as_ref()
            .is_none_or(|(_, r, d)| rank < *r || (rank == *r && travel < *d))
        {
            edge = Some((candidate, rank, travel));
        }
    }
    quiet.map(|(p, _)| p).or_else(|| edge.map(|(p, _, _)| p))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn request() -> Request {
        Request {
            work: Rect {
                x: -800,
                y: 0,
                width: 800,
                height: 600,
            },
            character: Rect {
                x: -400,
                y: 300,
                width: 48,
                height: 48,
            },
            footprint: Rect {
                x: -36,
                y: -70,
                width: 120,
                height: 118,
            },
            pointer: (-400.0, 250.0),
            scale: 1.0,
            follow_radius: None,
        }
    }
    fn pixels(value: u8) -> Pixels {
        Pixels {
            width: 800,
            height: 600,
            bgra: Zeroizing::new(vec![value; 800 * 600 * 4]),
        }
    }
    #[test]
    fn quiet_region_fits_entire_bubble_and_negative_monitor() {
        let r = request();
        let p = locate(r, pixels(40), &AtomicBool::new(false)).unwrap();
        assert!(r.work.contains(r.occupied_at(p.x, p.y)));
        assert!(!r
            .occupied_at(p.x, p.y)
            .overlaps(r.occupied_at(r.character.x, r.character.y)));
    }
    #[test]
    fn dense_text_uses_edge_and_small_colored_glyphs_are_not_blank() {
        let r = request();
        let mut image = pixels(40);
        for y in 0..600 {
            for x in 0..800 {
                if x % 7 < 2 && y % 11 < 7 {
                    image.bgra[(y * 800 + x) * 4 + 1] = 220;
                }
            }
        }
        let p = locate(r, image, &AtomicBool::new(false)).unwrap();
        assert_eq!(edge_distance(r, p), 0);
    }
    #[test]
    fn text_on_left_sends_sprite_to_clear_right_half() {
        let r = request();
        let mut image = pixels(255);
        for y in (0..600).step_by(11) {
            for x in (0..400).step_by(7) {
                for offset in 0..5 {
                    image.bgra[((y + offset) * 800 + x) * 4..((y + offset) * 800 + x) * 4 + 3]
                        .fill(0);
                }
            }
        }
        let p = locate(r, image, &AtomicBool::new(false)).unwrap();
        assert!(r.occupied_at(p.x, p.y).x >= -400);
    }
    #[test]
    fn cancelled_and_wrong_sized_buffers_produce_no_position() {
        let mut r = request();
        r.work.width = 799;
        assert!(locate(r, pixels(0), &AtomicBool::new(false)).is_none());
        assert!(locate(request(), pixels(0), &AtomicBool::new(true)).is_none());
        assert!(fallback(request(), &AtomicBool::new(true)).is_none());
    }
    #[test]
    fn follow_candidates_respect_cursor_clearance_and_scale() {
        let mut r = request();
        r.footprint = Rect {
            x: 0,
            y: 0,
            width: 48,
            height: 48,
        };
        r.follow_radius = Some(160.0);
        let p = locate(r, pixels(60), &AtomicBool::new(false)).unwrap();
        assert!(r.allowed(p.x, p.y));
        r.scale = 2.0;
        r.follow_radius = Some(320.0);
        let p = fallback(r, &AtomicBool::new(false)).unwrap();
        assert!(r.allowed(p.x, p.y));
    }
}
