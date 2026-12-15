//! Ephemeral drag velocity and damped billiard motion. No OS or persistence.
use crate::pointer_companion::{Bounds, Point};
use std::collections::VecDeque;

pub const RELEASE_SPEED: f64 = 780.0;
pub const MAX_SPEED: f64 = 2200.0;
const DRAG: f64 = 1.25;
const RESTITUTION: f64 = 0.72;

/// Relative grab point, independent of held size and monitor DPI.
#[derive(Clone, Copy)]
pub struct DragAnchor {
    x: f64,
    y: f64,
}
impl DragAnchor {
    pub fn new(x: f64, y: f64) -> Self {
        fn fraction(value: f64) -> f64 {
            if value.is_finite() {
                value.clamp(0.0, 1.0)
            } else {
                0.5
            }
        }
        Self {
            x: fraction(x),
            y: fraction(y),
        }
    }
    pub fn position(self, cursor: Point, width: f64, height: f64) -> Point {
        Point {
            x: cursor.x - width * self.x,
            y: cursor.y - height * self.y,
        }
    }
}

#[derive(Default)]
pub struct DragVelocity {
    samples: VecDeque<(u64, Point)>,
}
impl DragVelocity {
    pub fn release_scaled(&mut self, scale: f64) -> Option<Point> {
        let scale = if scale.is_finite() {
            scale.max(0.1)
        } else {
            1.0
        };
        for (_, p) in &mut self.samples {
            p.x /= scale;
            p.y /= scale;
        }
        self.release()
    }
    pub fn sample(&mut self, ms: u64, p: Point) {
        if !p.x.is_finite() || !p.y.is_finite() {
            return;
        }
        if self.samples.back().is_some_and(|(t, _)| *t >= ms) {
            self.samples.pop_back();
        }
        self.samples.push_back((ms, p));
        while self
            .samples
            .front()
            .is_some_and(|(t, _)| ms.saturating_sub(*t) > 120)
            || self.samples.len() > 12
        {
            self.samples.pop_front();
        }
    }
    pub fn release(&mut self) -> Option<Point> {
        let samples = std::mem::take(&mut self.samples);
        let &(last_t, last) = samples.back()?;
        let recent: Vec<_> = samples
            .iter()
            .filter(|(t, _)| last_t.saturating_sub(*t) <= 80)
            .collect();
        if recent.len() < 3 {
            return None;
        }
        let (first_t, first) = *recent.first()?;
        let dt = last_t.saturating_sub(*first_t) as f64 / 1000.0;
        if dt < 0.024 || (last.x - first.x).hypot(last.y - first.y) < 22.0 {
            return None;
        }
        // A fast movement followed by a deliberate hold is placement, not a throw.
        let old = recent
            .iter()
            .rev()
            .find(|(t, _)| last_t.saturating_sub(*t) >= 40)
            .map(|(_, p)| *p)?;
        if (last.x - old.x).hypot(last.y - old.y) < 8.0 {
            return None;
        }
        let mut v = Point {
            x: (last.x - first.x) / dt,
            y: (last.y - first.y) / dt,
        };
        let speed = v.x.hypot(v.y);
        if speed < RELEASE_SPEED {
            return None;
        }
        let factor = (MAX_SPEED / speed).min(1.0);
        v.x *= factor;
        v.y *= factor;
        Some(v)
    }
}

pub struct Flight {
    pub position: Point,
    pub velocity: Point,
    pub impacts: u32,
    pub spin: f64,
    bounds: Bounds,
    age: f64,
}
impl Flight {
    pub fn set_bounds(&mut self, bounds: Bounds) {
        self.bounds = bounds;
        self.position.x = self
            .position
            .x
            .clamp(bounds.left, bounds.right.max(bounds.left));
        self.position.y = self
            .position
            .y
            .clamp(bounds.top, bounds.bottom.max(bounds.top));
    }
    pub fn new(position: Point, velocity: Point, bounds: Bounds) -> Self {
        Self {
            position: Point {
                x: position.x.clamp(bounds.left, bounds.right.max(bounds.left)),
                y: position.y.clamp(bounds.top, bounds.bottom.max(bounds.top)),
            },
            velocity,
            impacts: 0,
            spin: if velocity.x < 0.0 { -1.0 } else { 1.0 },
            bounds,
            age: 0.0,
        }
    }
    pub fn speed(&self) -> f64 {
        self.velocity.x.hypot(self.velocity.y)
    }
    pub fn step(&mut self, seconds: f64) -> bool {
        if !seconds.is_finite() || seconds <= 0.0 {
            return true;
        }
        let mut left = seconds.min(0.1);
        while left > 0.000001 {
            let dt = left.min(1.0 / 120.0);
            left -= dt;
            self.age += dt;
            let decay = (-DRAG * dt).exp();
            self.position.x += self.velocity.x * (1.0 - decay) / DRAG;
            self.position.y += self.velocity.y * (1.0 - decay) / DRAG;
            self.velocity.x *= decay;
            self.velocity.y *= decay;
            let bx = bounce(
                &mut self.position.x,
                &mut self.velocity.x,
                self.bounds.left,
                self.bounds.right,
            );
            let by = bounce(
                &mut self.position.y,
                &mut self.velocity.y,
                self.bounds.top,
                self.bounds.bottom,
            );
            self.impacts += u32::from(bx) + u32::from(by);
            if bx || by {
                self.spin = -self.spin;
            }
        }
        if self.speed() < 45.0 || self.age >= 5.0 {
            self.velocity = Point { x: 0.0, y: 0.0 };
            return false;
        }
        true
    }
}
fn bounce(p: &mut f64, v: &mut f64, min: f64, max: f64) -> bool {
    if max <= min {
        *p = min;
        *v = 0.0;
        return false;
    }
    if *p < min {
        *p = (min + (min - *p) * RESTITUTION).min(max);
        *v = v.abs() * RESTITUTION;
        true
    } else if *p > max {
        *p = (max - (*p - max) * RESTITUTION).max(min);
        *v = -v.abs() * RESTITUTION;
        true
    } else {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn grab_point_stays_under_cursor_through_fast_motion_size_and_dpi_changes() {
        let anchor = DragAnchor::new(0.37, 0.22);
        for (cursor, size) in [
            (Point { x: 120.0, y: 80.0 }, 48.0),
            (
                Point {
                    x: 1780.0,
                    y: 950.0,
                },
                96.0,
            ),
            (
                Point {
                    x: -1200.0,
                    y: -200.0,
                },
                144.0,
            ),
            (
                Point {
                    x: -1199.0,
                    y: -199.0,
                },
                192.0,
            ),
        ] {
            let position = anchor.position(cursor, size, size);
            assert!((position.x + size * 0.37 - cursor.x).abs() < 0.001);
            assert!((position.y + size * 0.22 - cursor.y).abs() < 0.001);
        }
        let position =
            DragAnchor::new(f64::NAN, 2.0).position(Point { x: 20.0, y: 30.0 }, 40.0, 20.0);
        assert_eq!((position.x, position.y), (0.0, 10.0));
    }
    #[test]
    fn slow_placement_and_fast_then_hold_do_not_throw() {
        for (step, hold) in [(3.0, false), (30.0, true)] {
            let mut t = DragVelocity::default();
            for i in 0..8 {
                t.sample(
                    i * 16,
                    Point {
                        x: i as f64 * step,
                        y: 0.0,
                    },
                );
            }
            if hold {
                for i in 8..15 {
                    t.sample(i * 16, Point { x: 210.0, y: 0.0 });
                }
            }
            assert!(t.release().is_none());
        }
    }
    #[test]
    fn fast_release_is_capped_and_consumed_only_once() {
        let mut t = DragVelocity::default();
        for i in 0..7 {
            t.sample(
                i * 16,
                Point {
                    x: i as f64 * 120.0,
                    y: i as f64 * 40.0,
                },
            );
        }
        let v = t.release().unwrap();
        assert!((v.x.hypot(v.y) - MAX_SPEED).abs() < 0.001);
        assert!(v.y > 0.0);
        assert!(t.release().is_none());
    }
    #[test]
    fn reflections_stay_inside_negative_monitor_and_lose_energy_until_rest() {
        let bounds = Bounds {
            left: -900.0,
            top: -400.0,
            right: -200.0,
            bottom: 100.0,
        };
        let mut f = Flight::new(
            Point {
                x: -210.0,
                y: -390.0,
            },
            Point {
                x: 1500.0,
                y: -900.0,
            },
            bounds,
        );
        let mut speed = f.speed();
        let mut active = true;
        for _ in 0..600 {
            active = f.step(1.0 / 120.0);
            assert!(f.position.x >= bounds.left && f.position.x <= bounds.right);
            assert!(f.position.y >= bounds.top && f.position.y <= bounds.bottom);
            assert!(f.speed() <= speed + 0.0001);
            speed = f.speed();
            if !active {
                break;
            }
        }
        assert!(!active);
        assert!(f.impacts >= 2);
    }
    #[test]
    fn decay_is_independent_of_refresh_rate_and_handles_degenerate_bounds() {
        let bounds = Bounds {
            left: 0.0,
            top: 0.0,
            right: 10000.0,
            bottom: 10000.0,
        };
        let mut a = Flight::new(
            Point { x: 100.0, y: 100.0 },
            Point {
                x: 1200.0,
                y: 600.0,
            },
            bounds,
        );
        let mut b = Flight::new(a.position, a.velocity, bounds);
        for _ in 0..60 {
            a.step(1.0 / 60.0);
        }
        for _ in 0..120 {
            b.step(1.0 / 120.0);
        }
        assert!((a.position.x - b.position.x).abs() < 0.001);
        let mut tiny = Flight::new(
            Point { x: 0.0, y: 0.0 },
            Point {
                x: 2000.0,
                y: 2000.0,
            },
            Bounds {
                left: 1.0,
                top: 2.0,
                right: 0.0,
                bottom: 0.0,
            },
        );
        assert!(!tiny.step(1.0 / 60.0));
        assert_eq!((tiny.position.x, tiny.position.y), (1.0, 2.0));
    }
}
