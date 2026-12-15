//! Temporary goal geometry and swept collision. No OS, persistence or telemetry.
use crate::pointer_companion::Point;
pub const WIDTH: f64 = 240.0;
pub const HEIGHT: f64 = 190.0;
pub const MOUTH: Rect = Rect {
    left: 42.0,
    top: 42.0,
    right: 198.0,
    bottom: 148.0,
};

#[derive(Clone, Copy, Debug)]
pub struct Rect {
    pub left: f64,
    pub top: f64,
    pub right: f64,
    pub bottom: f64,
}
impl Rect {
    pub fn contains(self, p: Point) -> bool {
        p.x >= self.left && p.x <= self.right && p.y >= self.top && p.y <= self.bottom
    }
}

fn random(seed: &mut u64) -> f64 {
    *seed ^= *seed << 13;
    *seed ^= *seed >> 7;
    *seed ^= *seed << 17;
    (*seed >> 11) as f64 / ((1u64 << 53) as f64)
}
pub fn place(area: Rect, cursor: Point, width: f64, height: f64, seed: &mut u64) -> Point {
    let left = area.left + 20.0;
    let top = area.top + 20.0;
    let right = (area.right - width - 20.0).max(left);
    let bottom = (area.bottom - height - 20.0).max(top);
    let mut best = Point { x: left, y: top };
    let mut distance = -1.0;
    for _ in 0..32 {
        let p = Point {
            x: left + random(seed) * (right - left),
            y: top + random(seed) * (bottom - top),
        };
        let d = (p.x + width / 2.0 - cursor.x).hypot(p.y + height / 2.0 - cursor.y);
        if d > distance {
            best = p;
            distance = d;
        }
        if d > width.max(height) * 1.15 {
            return p;
        }
    }
    best
}

/// Segment/slab intersection prevents a fast throw tunneling across the mouth.
pub fn enter(from: Point, to: Point, radius: f64) -> Option<Point> {
    let bounds = Rect {
        left: MOUTH.left + radius,
        right: MOUTH.right - radius,
        top: MOUTH.top + radius,
        bottom: MOUTH.bottom - radius,
    };
    if bounds.left >= bounds.right || bounds.top >= bounds.bottom {
        return None;
    }
    if bounds.contains(from) {
        return Some(from);
    }
    let mut lo: f64 = 0.0;
    let mut hi: f64 = 1.0;
    for (p, d, min, max) in [
        (from.x, to.x - from.x, bounds.left, bounds.right),
        (from.y, to.y - from.y, bounds.top, bounds.bottom),
    ] {
        if d.abs() < 0.000001 {
            if p < min || p > max {
                return None;
            }
        } else {
            let a = (min - p) / d;
            let b = (max - p) / d;
            lo = lo.max(a.min(b));
            hi = hi.min(a.max(b));
            if lo > hi {
                return None;
            }
        }
    }
    Some(Point {
        x: from.x + (to.x - from.x) * lo,
        y: from.y + (to.y - from.y) * lo,
    })
}
pub fn impulse(velocity: Point) -> Point {
    let speed = velocity.x.hypot(velocity.y);
    if speed < 1.0 {
        return Point { x: 0.0, y: -10.0 };
    }
    let amplitude = (speed * 0.035).clamp(10.0, 42.0);
    Point {
        x: velocity.x / speed * amplitude,
        y: velocity.y / speed * amplitude,
    }
}
pub fn spring(seconds: f64) -> f64 {
    (-4.5 * seconds).exp() * (11.0 * seconds).sin()
}
pub fn local_center(origin: Point, factor: f64, position: Point, size: Point) -> Point {
    Point {
        x: (position.x + size.x / 2.0 - origin.x) / factor,
        y: (position.y + size.y / 2.0 - origin.y) / factor,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn changing_between_three_monitors_keeps_the_target_inside_each_real_rectangle() {
        let mut seed = 92372;
        for area in [
            Rect {
                left: -1920.0,
                top: 0.0,
                right: 0.0,
                bottom: 1080.0,
            },
            Rect {
                left: 0.0,
                top: 0.0,
                right: 2560.0,
                bottom: 1440.0,
            },
            Rect {
                left: 0.0,
                top: -1080.0,
                right: 1920.0,
                bottom: 0.0,
            },
        ] {
            let cursor = Point {
                x: (area.left + area.right) / 2.0,
                y: (area.top + area.bottom) / 2.0,
            };
            let target = place(area, cursor, 300.0, 237.5, &mut seed);
            assert!(area.contains(target));
            assert!(area.contains(Point {
                x: target.x + 300.0,
                y: target.y + 237.5
            }));
        }
    }
    #[test]
    fn mixed_dpi_negative_monitors_map_the_same_hit_into_goal_coordinates() {
        for scale in [1.0, 1.25, 2.0] {
            let origin = Point {
                x: -1920.0 * scale,
                y: 120.0 * scale,
            };
            let size = Point {
                x: 48.0 * scale,
                y: 48.0 * scale,
            };
            let position = Point {
                x: origin.x + 120.0 * scale - size.x / 2.0,
                y: origin.y + 95.0 * scale - size.y / 2.0,
            };
            let center = local_center(origin, scale, position, size);
            assert!((center.x - 120.0).abs() < 0.001 && (center.y - 95.0).abs() < 0.001);
            assert!(enter(center, center, 16.8).is_some());
        }
    }
    #[test]
    fn seeded_positions_are_fresh_inside_negative_origin_monitors_and_avoid_cursor() {
        let area = Rect {
            left: -1920.0,
            top: -200.0,
            right: 0.0,
            bottom: 880.0,
        };
        let cursor = Point {
            x: -900.0,
            y: 200.0,
        };
        let mut seed = 7629;
        let mut previous = None;
        for _ in 0..100 {
            let p = place(area, cursor, 240.0, 190.0, &mut seed);
            assert!(area.contains(p));
            assert!(area.contains(Point {
                x: p.x + 240.0,
                y: p.y + 190.0
            }));
            assert!((p.x + 120.0 - cursor.x).hypot(p.y + 95.0 - cursor.y) > 276.0);
            assert_ne!(previous, Some((p.x, p.y)));
            previous = Some((p.x, p.y));
        }
    }
    #[test]
    fn fast_crossings_score_but_post_grazes_and_overlarge_characters_do_not() {
        assert!(enter(
            Point { x: -200.0, y: 95.0 },
            Point { x: 500.0, y: 95.0 },
            18.0
        )
        .is_some());
        assert!(enter(
            Point { x: -200.0, y: 45.0 },
            Point { x: 500.0, y: 45.0 },
            18.0
        )
        .is_none());
        assert!(enter(
            Point { x: 120.0, y: 95.0 },
            Point { x: 120.0, y: 95.0 },
            18.0
        )
        .is_some());
        assert!(enter(
            Point { x: 120.0, y: 95.0 },
            Point { x: 120.0, y: 95.0 },
            70.0
        )
        .is_none());
    }
    #[test]
    fn net_receives_direction_and_energy_then_settles() {
        let soft = impulse(Point { x: 250.0, y: 0.0 });
        let hard = impulse(Point {
            x: -1800.0,
            y: 900.0,
        });
        assert!(soft.x > 0.0);
        assert!(hard.x < 0.0 && hard.y > 0.0);
        assert!(hard.x.hypot(hard.y) > soft.x);
        assert!(spring(0.12) > 0.0);
        assert!(spring(0.4) < 0.0);
        assert!(spring(1.4).abs() < 0.003);
    }
}
