//! Ephemeral drag velocity and damped billiard motion. No OS or persistence.
use crate::pointer_companion::{Bounds, Point};
use std::collections::VecDeque;

pub const RELEASE_SPEED: f64 = 780.0;
pub const BASE_MAX_SPEED: f64 = 2200.0;
pub const MAX_SPEED: f64 = 3800.0;
const MAX_DRAG_LAG: f64 = 300.0;
const ELASTIC_START_SPEED: f64 = 120.0;
const PULL_STIFFNESS: f64 = 80.0;
const RETURN_STIFFNESS: f64 = 40.0;
const SPRING_DAMPING: f64 = 16.0;
const RELEASE_ACCELERATION_TIME: f64 = 0.04;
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

/// Physical screen coordinates; all tuning is in logical px so a high-DPI
/// monitor doesn't create more tension. The original grab anchor stays intact.
pub struct ElasticDrag {
    position: Point,
    target: Point,
    pointer: Point,
    velocity: Point,
    stiffness: f64,
    last_scale: f64,
    energized: bool,
}
impl ElasticDrag {
    pub fn new(position: Point, pointer: Point) -> Self {
        Self {
            position,
            target: position,
            pointer,
            velocity: Point { x: 0.0, y: 0.0 },
            stiffness: PULL_STIFFNESS,
            last_scale: 1.0,
            energized: false,
        }
    }
    pub fn advance(&mut self, target: Point, pointer: Point, seconds: f64, scale: f64) -> Point {
        let dt = seconds.clamp(0.001, 0.25);
        let scale = scale.max(0.1);
        let delta = Point {
            x: pointer.x - self.pointer.x,
            y: pointer.y - self.pointer.y,
        };
        // A resized grip moves independently of the pointer; compensate it
        // immediately instead of treating a DPI change as a fast mouse flick.
        self.position.x += target.x - self.target.x - delta.x;
        self.position.y += target.y - self.target.y - delta.y;
        self.velocity.x *= scale / self.last_scale;
        self.velocity.y *= scale / self.last_scale;
        self.last_scale = scale;
        let speed = delta.x.hypot(delta.y) / dt / scale;
        let max = MAX_DRAG_LAG * scale;
        let lag = (target.x - self.position.x).hypot(target.y - self.position.y) / scale;
        if speed >= ELASTIC_START_SPEED {
            self.energized = true;
        }
        if !self.energized && lag < 10.0 {
            self.position = target;
            self.velocity = Point {
                x: delta.x / dt,
                y: delta.y / dt,
            };
        } else {
            self.stiffness = if speed >= ELASTIC_START_SPEED {
                PULL_STIFFNESS
            } else {
                RETURN_STIFFNESS
            };
            let steps = (dt / (1.0 / 240.0)).ceil() as u32;
            let step = dt / f64::from(steps);
            // Follow the moving target from the first sample. Acceleration is
            // redirected every substep; do not wait, integrate cursor deltas,
            // or place the character at an artificial offset from the pointer.
            for i in 1..=steps {
                let progress = f64::from(i) / f64::from(steps);
                let goal = Point {
                    x: target.x - delta.x * (1.0 - progress),
                    y: target.y - delta.y * (1.0 - progress),
                };
                let acceleration = Point {
                    x: (goal.x - self.position.x) * self.stiffness
                        - self.velocity.x * SPRING_DAMPING,
                    y: (goal.y - self.position.y) * self.stiffness
                        - self.velocity.y * SPRING_DAMPING,
                };
                self.velocity.x += acceleration.x * step;
                self.velocity.y += acceleration.y * step;
                self.position.x += self.velocity.x * step;
                self.position.y += self.velocity.y * step;
            }
            if speed < ELASTIC_START_SPEED
                && (target.x - self.position.x).hypot(target.y - self.position.y) / scale < 1.0
                && self.velocity.x.hypot(self.velocity.y) / scale < 8.0
            {
                self.position = target;
                self.velocity = Point { x: 0.0, y: 0.0 };
                self.energized = false;
            }
        }
        let dx = target.x - self.position.x;
        let dy = target.y - self.position.y;
        let length = dx.hypot(dy);
        if length > max {
            self.position = Point {
                x: target.x - dx / length * max,
                y: target.y - dy / length * max,
            };
        }
        self.target = target;
        self.pointer = pointer;
        self.position
    }
    pub fn release(self, cursor: Option<Point>, pointer: Point, scale: f64) -> Option<Point> {
        let scale = scale.max(0.1);
        let delta = Point {
            x: pointer.x - self.pointer.x,
            y: pointer.y - self.pointer.y,
        };
        let mut gap = Point {
            x: (self.target.x - self.position.x + delta.x) / scale,
            y: (self.target.y - self.position.y + delta.y) / scale,
        };
        let length = gap.x.hypot(gap.y);
        if length > MAX_DRAG_LAG {
            gap.x *= MAX_DRAG_LAG / length;
            gap.y *= MAX_DRAG_LAG / length;
        }
        let charged = gap.x.hypot(gap.y) >= 24.0
            && (self.energized || delta.x.hypot(delta.y) / scale >= 12.0);
        let carried = Point {
            x: self.velocity.x / scale,
            y: self.velocity.y / scale,
        };
        if cursor.is_none() && !charged && !(self.energized && carried.x.hypot(carried.y) >= 480.0)
        {
            return None;
        }
        let mut velocity = if self.energized {
            carried
        } else {
            cursor.unwrap_or(Point { x: 0.0, y: 0.0 })
        };
        if self.energized {
            let stiffness = if delta.x.hypot(delta.y) > 0.0 {
                PULL_STIFFNESS
            } else {
                self.stiffness
            };
            // Preserve the current pursuit momentum AND the current force after
            // a turn. Old averaged pointer motion must not replace either.
            velocity.x +=
                (gap.x * stiffness - carried.x * SPRING_DAMPING) * RELEASE_ACCELERATION_TIME;
            velocity.y +=
                (gap.y * stiffness - carried.y * SPRING_DAMPING) * RELEASE_ACCELERATION_TIME;
        }
        if gap.x.hypot(gap.y) >= 12.0 {
            velocity.x += gap.x * 20.0;
            velocity.y += gap.y * 20.0;
        }
        let speed = velocity.x.hypot(velocity.y);
        if speed < 480.0 {
            return None;
        }
        let factor = (MAX_SPEED / speed).min(1.0);
        Some(Point {
            x: velocity.x * factor,
            y: velocity.y * factor,
        })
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
        let factor = (BASE_MAX_SPEED / speed).min(1.0);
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
    fn pulled(scale: f64) -> ElasticDrag {
        let mut spring = ElasticDrag::new(
            Point { x: 0.0, y: 0.0 },
            Point {
                x: 20.0 * scale,
                y: 20.0 * scale,
            },
        );
        for i in 1..=20 {
            spring.advance(
                Point {
                    x: i as f64 * 24.0 * scale,
                    y: 0.0,
                },
                Point {
                    x: (i as f64 * 24.0 + 20.0) * scale,
                    y: 20.0 * scale,
                },
                0.016,
                scale,
            );
        }
        spring
    }
    #[test]
    fn elastic_fast_pull_lags_and_adds_power_but_slow_placement_stays_under_the_grip() {
        let mut slow = ElasticDrag::new(Point { x: 0.0, y: 0.0 }, Point { x: 20.0, y: 20.0 });
        for i in 1..=20 {
            let p = slow.advance(
                Point {
                    x: i as f64,
                    y: 0.0,
                },
                Point {
                    x: 20.0 + i as f64,
                    y: 20.0,
                },
                0.016,
                1.0,
            );
            assert!((p.x - i as f64).abs() < 0.1);
        }
        let fast = pulled(1.0);
        let gap = fast.target.x - fast.position.x;
        assert!(gap > 220.0 && gap <= MAX_DRAG_LAG);
        let release = fast
            .release(
                Some(Point { x: 1500.0, y: 0.0 }),
                Point { x: 500.0, y: 20.0 },
                1.0,
            )
            .unwrap();
        assert!(
            release.x > 2300.0 && release.x <= MAX_SPEED + 0.001,
            "release speed: {}",
            release.x
        );
    }
    #[test]
    fn spring_pull_is_continuous_bounded_and_responds_from_the_first_sample() {
        for speed in [150.0, 375.0, 1500.0] {
            for scale in [1.0, 2.0] {
                for dt in [0.008, 0.016, 0.032] {
                    let mut spring = ElasticDrag::new(
                        Point { x: 0.0, y: 0.0 },
                        Point {
                            x: 20.0 * scale,
                            y: 20.0 * scale,
                        },
                    );
                    let mut target = 0.0;
                    for _ in 0..(650.0_f64 / speed / dt).ceil() as usize {
                        let before = spring.position.x;
                        let movement = speed * dt * scale;
                        target += movement;
                        spring.advance(
                            Point { x: target, y: 0.0 },
                            Point {
                                x: target + 20.0 * scale,
                                y: 20.0 * scale,
                            },
                            dt,
                            scale,
                        );
                        assert!(
                            spring.position.x >= before - 0.001,
                            "activation must not move backward"
                        );
                        assert!(
                            spring.position.x - before <= movement * 1.1 + 0.001,
                            "pursuit must not jump ahead"
                        );
                        assert!(spring.position.x >= -0.001 && spring.position.x <= target + 0.001);
                        assert!((target - spring.position.x).abs() / scale <= MAX_DRAG_LAG + 0.001);
                    }
                    let gap = (target - spring.position.x) / scale;
                    assert!(gap > 20.0 && gap <= MAX_DRAG_LAG + 0.001);
                    assert!(
                        spring
                            .release(
                                None,
                                Point {
                                    x: target + 20.0 * scale,
                                    y: 20.0 * scale
                                },
                                scale
                            )
                            .unwrap()
                            .x
                            >= 480.0
                    );
                }
            }
        }
    }
    #[test]
    fn circular_drag_follows_the_cursor_and_a_turn_changes_acceleration_immediately() {
        let mut spring = ElasticDrag::new(Point { x: 0.0, y: 0.0 }, Point { x: 20.0, y: 20.0 });
        let first = spring.advance(
            Point { x: 8.0, y: 0.0 },
            Point { x: 28.0, y: 20.0 },
            0.008,
            1.0,
        );
        assert!(first.x > 0.0 && first.x < 8.0);
        let mut xs = Vec::new();
        let mut ys = Vec::new();
        for i in 1..=250 {
            let angle = i as f64 * 0.008 * std::f64::consts::TAU;
            let target = Point {
                x: angle.sin() * 100.0,
                y: (1.0 - angle.cos()) * 100.0,
            };
            let p = spring.advance(
                target,
                Point {
                    x: target.x + 20.0,
                    y: target.y + 20.0,
                },
                0.008,
                1.0,
            );
            if i > 125 {
                xs.push(p.x);
                ys.push(p.y);
            }
        }
        for values in [xs, ys] {
            let span = values.iter().copied().fold(f64::NEG_INFINITY, f64::max)
                - values.iter().copied().fold(f64::INFINITY, f64::min);
            assert!(
                span > 100.0,
                "circular pursuit must not stay at the center: {span}"
            );
        }
        let before = spring.position;
        let target = Point {
            x: spring.target.x,
            y: spring.target.y - 100.0,
        };
        let pointer = Point {
            x: target.x + 20.0,
            y: target.y + 20.0,
        };
        let previous_velocity = spring.velocity.y;
        spring.advance(target, pointer, 0.008, 1.0);
        assert!(spring.velocity.y < previous_velocity);
        assert!(spring.position.x.is_finite() && (spring.position.y - before.y).abs() < 20.0);
        let shot = spring
            .release(
                Some(Point {
                    x: 1500.0,
                    y: 1500.0,
                }),
                pointer,
                1.0,
            )
            .unwrap();
        assert!(
            shot.y < 0.0,
            "launch must use current turn force, not stale pointer velocity"
        );
    }
    #[test]
    fn remaining_stretch_stays_charged_during_slow_return_and_discharges_after_settling() {
        let fast = pulled(1.0);
        assert!(
            fast.release(None, Point { x: 500.0, y: 20.0 }, 1.0)
                .unwrap()
                .x
                > 480.0
        );
        let mut held = pulled(1.0);
        for _ in 0..20 {
            held.advance(
                Point { x: 480.0, y: 0.0 },
                Point { x: 500.0, y: 20.0 },
                0.016,
                1.0,
            );
        }
        let remaining = held.target.x - held.position.x;
        assert!(remaining > 50.0 && remaining < 150.0);
        // No cursor speed remains after 320ms; the visible gap still has power.
        assert!(
            held.release(None, Point { x: 500.0, y: 20.0 }, 1.0)
                .unwrap()
                .x
                > 1000.0
        );
        let mut settled = pulled(1.0);
        for _ in 0..120 {
            settled.advance(
                Point { x: 480.0, y: 0.0 },
                Point { x: 500.0, y: 20.0 },
                0.016,
                1.0,
            );
        }
        assert!((settled.target.x - settled.position.x).abs() < 1.0);
        assert!(settled
            .release(None, Point { x: 500.0, y: 20.0 }, 1.0)
            .is_none());
    }
    #[test]
    fn elastic_power_is_dpi_independent_bounded_and_follows_a_sharp_reversal() {
        let mut speeds = Vec::new();
        for scale in [1.0, 1.25, 2.0] {
            let s = pulled(scale);
            speeds.push(
                s.release(
                    Some(Point { x: 1500.0, y: 0.0 }),
                    Point {
                        x: 500.0 * scale,
                        y: 20.0 * scale,
                    },
                    scale,
                )
                .unwrap()
                .x,
            );
        }
        assert!(speeds.iter().all(|v| (v - speeds[0]).abs() < 0.001));
        let mut reverse = pulled(1.0);
        for i in 1..=16 {
            let x = 480.0 - i as f64 * 48.0;
            reverse.advance(
                Point { x, y: 0.0 },
                Point {
                    x: x + 20.0,
                    y: 20.0,
                },
                0.016,
                1.0,
            );
            assert!((reverse.target.x - reverse.position.x).abs() <= MAX_DRAG_LAG + 0.001);
        }
        assert!(
            reverse
                .release(
                    Some(Point { x: 1500.0, y: 0.0 }),
                    Point { x: -268.0, y: 20.0 },
                    1.0
                )
                .unwrap()
                .x
                < 0.0
        );
        let mut large = pulled(1.0);
        large.advance(
            Point { x: 10000.0, y: 0.0 },
            Point {
                x: 10020.0,
                y: 20.0,
            },
            0.008,
            1.0,
        );
        assert!(
            (large
                .release(
                    Some(Point { x: 2200.0, y: 0.0 }),
                    Point {
                        x: 10020.0,
                        y: 20.0
                    },
                    1.0
                )
                .unwrap()
                .x
                - MAX_SPEED)
                .abs()
                < 0.001
        );
        let mut geometry =
            ElasticDrag::new(Point { x: 40.0, y: 40.0 }, Point { x: 100.0, y: 100.0 });
        geometry.advance(
            Point { x: 10.0, y: 10.0 },
            Point { x: 100.0, y: 100.0 },
            0.016,
            2.0,
        );
        assert!(geometry
            .release(None, Point { x: 100.0, y: 100.0 }, 2.0)
            .is_none());
    }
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
        assert!((v.x.hypot(v.y) - BASE_MAX_SPEED).abs() < 0.001);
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
