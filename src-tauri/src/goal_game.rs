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

/// The opening is empty space. Contact is only behind it, after the whole
/// character passes the frame and travels into the net along its incoming path.
pub fn enter(from: Point, to: Point, radius: f64) -> Option<Point> {
    let mut bounds = Rect {
        left: MOUTH.left + radius,
        right: MOUTH.right - radius,
        top: MOUTH.top + radius,
        bottom: MOUTH.bottom - radius,
    };
    if bounds.left >= bounds.right || bounds.top >= bounds.bottom {
        return None;
    }
    let dx = to.x - from.x;
    let dy = to.y - from.y;
    let length = dx.hypot(dy);
    if length < 0.000001 {
        return None;
    }
    let nx = dx.abs() / length;
    let ny = dy.abs() / length;
    let depth = 24.0_f64
        .min((bounds.right - bounds.left) * 0.35 / nx.max(0.0001))
        .min((bounds.bottom - bounds.top) * 0.35 / ny.max(0.0001));
    bounds.left += nx * depth;
    bounds.right -= nx * depth;
    bounds.top += ny * depth;
    bounds.bottom -= ny * depth;
    // Starting inside or moving back out is not a new shot into the goal.
    if bounds.contains(from) || dx * (120.0 - from.x) + dy * (95.0 - from.y) <= 0.0 {
        return None;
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
pub fn dropped(point: Point, radius: f64) -> Option<Point> {
    let bounds = Rect {
        left: MOUTH.left + radius + 12.0,
        right: MOUTH.right - radius - 12.0,
        top: MOUTH.top + radius + 12.0,
        bottom: MOUTH.bottom - radius - 12.0,
    };
    (bounds.left < bounds.right && bounds.top < bounds.bottom && bounds.contains(point))
        .then_some(point)
}

/// A loose ball, rather than a point attached to the net. The net absorbs its
/// forward momentum briefly, then gravity and a low floor bounce take over.
#[derive(Clone, Copy)]
pub struct NetBall {
    pub position: Point,
    velocity: Point,
    origin: Point,
    normal: Point,
    floor: f64,
    gravity: f64,
    pub age: f64,
}
impl NetBall {
    pub fn new(position: Point, push: Point, floor: f64, gravity: f64) -> Self {
        let length = push.x.hypot(push.y).max(0.001);
        Self {
            position,
            origin: position,
            velocity: Point {
                x: push.x * 10.5,
                y: push.y * 10.5,
            },
            normal: Point {
                x: push.x / length,
                y: push.y / length,
            },
            floor,
            gravity,
            age: 0.0,
        }
    }
    pub fn step(&mut self, seconds: f64) -> bool {
        let mut remaining = seconds.clamp(0.0, 0.1);
        let rest_speed = self.gravity / 420.0 * 18.0;
        while remaining > 0.000001 {
            let dt = remaining.min(1.0 / 120.0);
            remaining -= dt;
            self.age += dt;
            if self.age < 0.28 {
                let depth = ((self.position.x - self.origin.x) * self.normal.x
                    + (self.position.y - self.origin.y) * self.normal.y)
                    .max(0.0);
                let forward =
                    (self.velocity.x * self.normal.x + self.velocity.y * self.normal.y).max(0.0);
                let resistance = depth * 130.0 + forward * 15.0;
                self.velocity.x -= self.normal.x * resistance * dt;
                self.velocity.y -= self.normal.y * resistance * dt;
            }
            let grounded =
                self.position.y >= self.floor - 0.01 && self.velocity.y.abs() < rest_speed;
            self.velocity.x *= (-(if grounded { 9.0 } else { 2.0 }) * dt).exp();
            if grounded {
                self.position.y = self.floor;
                self.velocity.y = 0.0;
            } else {
                self.velocity.y += self.gravity * dt;
            }
            self.position.x += self.velocity.x * dt;
            self.position.y += self.velocity.y * dt;
            if self.position.y > self.floor {
                self.position.y = self.floor;
                self.velocity.y = if self.velocity.y.abs() < rest_speed {
                    0.0
                } else {
                    -self.velocity.y.abs() * 0.22
                };
                self.velocity.x *= 0.8;
            }
        }
        self.age < 1.2
            && !(self.age > 0.45
                && (self.position.y - self.floor).abs() < 0.1
                && self.velocity.x.abs() < rest_speed
                && self.velocity.y.abs() < rest_speed)
    }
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
            assert!(dropped(center, 16.8).is_some());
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
        .is_none());
        assert!(dropped(Point { x: 120.0, y: 95.0 }, 18.0).is_some());
        assert!(enter(
            Point { x: 120.0, y: 95.0 },
            Point { x: 120.0, y: 95.0 },
            70.0
        )
        .is_none());
    }
    #[test]
    fn brushing_the_opening_does_not_capture_and_outward_motion_does_not_score() {
        assert!(enter(Point { x: 20.0, y: 95.0 }, Point { x: 70.0, y: 95.0 }, 18.0).is_none());
        let back = enter(
            Point { x: 70.0, y: 95.0 },
            Point { x: 120.0, y: 95.0 },
            18.0,
        )
        .unwrap();
        assert!(back.x >= 84.0);
        assert!(enter(
            Point { x: 120.0, y: 95.0 },
            Point { x: 240.0, y: 95.0 },
            18.0
        )
        .is_none());
    }
    #[test]
    fn reception_releases_the_ball_to_gravity_and_floor_instead_of_gluing_it() {
        for push in [
            Point { x: 42.0, y: 0.0 },
            Point { x: -42.0, y: 0.0 },
            Point { x: 0.0, y: -42.0 },
            Point { x: 0.0, y: 42.0 },
        ] {
            let mut ball = NetBall::new(Point { x: 84.0, y: 95.0 }, push, 130.0, 420.0);
            let mut live = true;
            let mut movement: f64 = 0.0;
            for _ in 0..180 {
                live = ball.step(1.0 / 120.0);
                movement = movement.max((ball.position.x - 84.0).hypot(ball.position.y - 95.0));
                assert!(ball.position.y <= 130.00001);
                if !live {
                    break;
                }
            }
            assert!(!live);
            assert!(movement > 10.0);
            assert!(
                (ball.position.y - 130.0).abs() < 0.1,
                "ball must settle on the floor, not remain at impact"
            );
        }
    }
    #[test]
    fn net_ball_motion_is_consistent_across_refresh_rates() {
        let mut a = NetBall::new(
            Point {
                x: -400.0,
                y: -95.0,
            },
            Point { x: 35.0, y: -12.0 },
            -60.0,
            420.0,
        );
        let mut b = a;
        for _ in 0..60 {
            a.step(1.0 / 60.0);
        }
        for _ in 0..120 {
            b.step(1.0 / 120.0);
        }
        assert!(
            (a.position.x - b.position.x).abs() < 0.01
                && (a.position.y - b.position.y).abs() < 0.01
        );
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
    }
}
