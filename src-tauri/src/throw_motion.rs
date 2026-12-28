//! Ephemeral spring drag, winding charge, curved flight and damped reflection. No OS or persistence.
use crate::pointer_companion::{Bounds, Point};
use std::collections::VecDeque;

pub const RELEASE_SPEED: f64 = 780.0;
pub const BASE_MAX_SPEED: f64 = 2200.0;
pub const MAX_SPEED: f64 = 6000.0;
const STRAIGHT_MAX_SPEED: f64 = 3800.0;
const MAX_DRAG_LAG: f64 = 300.0;
const ELASTIC_START_SPEED: f64 = 120.0;
const PULL_STIFFNESS: f64 = 80.0;
const RETURN_STIFFNESS: f64 = 40.0;
const SPRING_DAMPING: f64 = 16.0;
const RELEASE_ACCELERATION_TIME: f64 = 0.04;
const DRAG: f64 = 1.25;
const TURN_IDLE_GRACE: f64 = 0.18;
const TURN_SAMPLE_DISTANCE: f64 = 2.0;
const TURN_START_SPEED: f64 = 20.0;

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
    previous_direction: Option<Point>,
    turn_charge: f64,
    turn_rate: f64,
    turn_idle: f64,
    turn_delta: Point,
    turn_elapsed: f64,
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
            previous_direction: None,
            turn_charge: 0.0,
            turn_rate: 0.0,
            turn_idle: 0.0,
            turn_delta: Point { x: 0.0, y: 0.0 },
            turn_elapsed: 0.0,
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
        // Cursor reports are sample-and-hold: zero-distance polls are not
        // separate gestures. Smooth headings over 2 logical px, so tight circles
        // still work with integer mouse coordinates and do not flicker on jitter.
        let distance = delta.x.hypot(delta.y) / scale;
        self.turn_elapsed = (self.turn_elapsed + dt).min(0.25);
        if distance > 0.01 {
            // Restart immediately after any real report. Never divide a new
            // movement by an unbounded preceding idle interval.
            self.turn_idle = 0.0;
            self.turn_delta.x += delta.x / scale;
            self.turn_delta.y += delta.y / scale;
            let chord = self.turn_delta.x.hypot(self.turn_delta.y);
            if chord >= TURN_SAMPLE_DISTANCE && speed >= TURN_START_SPEED {
                let direction = Point {
                    x: self.turn_delta.x / chord,
                    y: self.turn_delta.y / chord,
                };
                if let Some(previous) = self.previous_direction {
                    let angle = (previous.x * direction.y - previous.y * direction.x)
                        .atan2(previous.x * direction.x + previous.y * direction.y);
                    // Quantized tight circles can turn 90 degrees between reports;
                    // only near-180-degree straight reversals are discarded.
                    if angle.abs() < std::f64::consts::PI * 0.85 {
                        self.turn_charge = (self.turn_charge + angle)
                            .clamp(-std::f64::consts::TAU * 4.0, std::f64::consts::TAU * 4.0);
                        let blend = 1.0 - (-12.0 * self.turn_elapsed).exp();
                        self.turn_rate += (angle / self.turn_elapsed - self.turn_rate) * blend;
                    } else {
                        self.turn_rate *= (-8.0 * self.turn_elapsed).exp();
                    }
                }
                self.previous_direction = Some(direction);
                self.turn_delta = Point { x: 0.0, y: 0.0 };
                self.turn_elapsed = 0.0;
            }
        } else {
            let previous_idle = self.turn_idle;
            self.turn_idle += dt;
            let decay_dt = (self.turn_idle - TURN_IDLE_GRACE).max(0.0)
                - (previous_idle - TURN_IDLE_GRACE).max(0.0);
            if decay_dt > 0.0 {
                self.previous_direction = None;
                self.turn_delta = Point { x: 0.0, y: 0.0 };
                self.turn_elapsed = 0.0;
                self.turn_charge *= (-3.0 * decay_dt).exp();
                self.turn_rate *= (-8.0 * decay_dt).exp();
            }
        }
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
    /// Signed display rate only; raw cursor geometry never leaves this module.
    pub fn rotation_rate(&self) -> f64 {
        let turns = self.turn_charge.abs() / std::f64::consts::TAU;
        if turns < 0.04 {
            return 0.0;
        }
        self.turn_charge.signum() * (0.7 + turns * 1.6).min(5.5)
    }
    pub fn curve(&self) -> f64 {
        let confidence = (self.turn_charge.abs() / 0.8).min(1.0);
        (self.turn_rate * 0.16).clamp(-1.5, 1.5) * confidence
    }
    pub fn release(self, cursor: Option<Point>, pointer: Point, scale: f64) -> Option<Point> {
        let scale = scale.max(0.1);
        let turns = self.turn_charge.abs() / std::f64::consts::TAU;
        let winding_release = turns >= 0.20 && self.previous_direction.is_some();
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
        if cursor.is_none()
            && !charged
            && !winding_release
            && !(self.energized && carried.x.hypot(carried.y) >= 480.0)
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
        // Winding stores launch energy even in a small circle where the cursor
        // never reaches the straight-flick threshold. Keep the release direction
        // from the current pursuit; use the last tangent when momentum is tiny.
        if winding_release {
            let speed = velocity.x.hypot(velocity.y);
            let direction = if speed >= 20.0 {
                Point {
                    x: velocity.x / speed,
                    y: velocity.y / speed,
                }
            } else {
                self.previous_direction.unwrap()
            };
            let winding_speed = (700.0 + turns * 700.0).min(STRAIGHT_MAX_SPEED);
            if speed < winding_speed {
                velocity = Point {
                    x: direction.x * winding_speed,
                    y: direction.y * winding_speed,
                };
            }
        }
        let speed = velocity.x.hypot(velocity.y);
        if speed < 480.0 {
            return None;
        }
        let boost = 1.0 + (turns * 0.30).min(0.8);
        let factor = ((speed.min(STRAIGHT_MAX_SPEED) * boost).min(MAX_SPEED)) / speed;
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
    curve: f64,
    charged_rotation: f64,
    launch_speed: f64,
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
            curve: 0.0,
            charged_rotation: 0.0,
            launch_speed: velocity.x.hypot(velocity.y),
        }
    }
    pub fn with_curve(mut self, curve: f64) -> Self {
        self.curve = if curve.is_finite() {
            curve.clamp(-1.5, 1.5)
        } else {
            0.0
        };
        self
    }
    pub fn with_rotation(mut self, rate: f64) -> Self {
        self.charged_rotation = if rate.is_finite() {
            rate.abs().min(5.5)
        } else {
            0.0
        };
        if self.charged_rotation > 0.0 {
            self.spin = rate.signum();
        }
        self
    }
    pub fn rotation_rate(&self) -> f64 {
        let rate = if self.charged_rotation > 0.0 {
            self.charged_rotation * (self.speed() / self.launch_speed.max(1.0)).clamp(0.0, 1.0)
        } else {
            (self.speed() / 800.0).clamp(0.15, 2.8)
        };
        self.spin * rate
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
            // Rotate velocity without adding kinetic energy; spin fades in flight.
            let angle = self.curve * dt * (self.speed() / 1200.0).min(1.0);
            let (sin, cos) = angle.sin_cos();
            self.velocity = Point {
                x: self.velocity.x * cos - self.velocity.y * sin,
                y: self.velocity.x * sin + self.velocity.y * cos,
            };
            self.curve *= (-1.4 * dt).exp();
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
                self.curve *= -0.6;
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
    let restitution = 0.50 + 0.34 * (v.abs() / 2400.0).clamp(0.0, 1.0);
    if *p < min {
        *p = (min + (min - *p) * restitution).min(max);
        *v = v.abs() * restitution;
        true
    } else if *p > max {
        *p = (max - (*p - max) * restitution).max(min);
        *v = -v.abs() * restitution;
        true
    } else {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn winding(turns: usize, sign: f64, scale: f64, hz: usize) -> ElasticDrag {
        let mut drag = ElasticDrag::new(
            Point {
                x: 120.0 * scale,
                y: 0.0,
            },
            Point {
                x: 120.0 * scale,
                y: 0.0,
            },
        );
        for i in 1..=turns * hz {
            let angle = sign * i as f64 / hz as f64 * std::f64::consts::TAU;
            let point = Point {
                x: angle.cos() * 120.0 * scale,
                y: angle.sin() * 120.0 * scale,
            };
            drag.advance(point, point, 1.0 / hz as f64, scale);
        }
        drag
    }
    #[test]
    fn repeated_winding_adds_speed_and_spin_is_directional_and_dpi_independent() {
        let one = winding(1, 1.0, 1.0, 120);
        let three = winding(3, 1.0, 1.0, 120);
        assert!(one.curve() > 0.5 && three.curve() > 0.5);
        assert!(winding(3, -1.0, 1.0, 120).curve() < -0.5);
        let release = |drag: ElasticDrag, scale: f64| {
            let pointer = drag.pointer;
            let v = drag.release(None, pointer, scale).unwrap();
            v.x.hypot(v.y)
        };
        let a = release(one, 1.0);
        let b = release(three, 1.0);
        assert!(b > a * 1.2, "one turn {a}, three turns {b}");
        assert!(b <= MAX_SPEED);
        assert!((release(winding(3, 1.0, 2.0, 120), 2.0) - b).abs() < 0.01);
        assert!((release(winding(3, 1.0, 1.0, 60), 1.0) - b).abs() / b < 0.04);
    }
    #[test]
    fn mouse_reports_with_repeated_polls_still_accumulate_rotation_and_power() {
        fn reports(turns: usize, poll_hz: usize, report_every: usize) -> ElasticDrag {
            let mut drag = ElasticDrag::new(Point { x: 120.0, y: 0.0 }, Point { x: 120.0, y: 0.0 });
            let mut point = Point { x: 120.0, y: 0.0 };
            for i in 1..=turns * poll_hz {
                if i % report_every == 0 {
                    let a = i as f64 / poll_hz as f64 * std::f64::consts::TAU;
                    point = Point {
                        x: a.cos() * 120.0,
                        y: a.sin() * 120.0,
                    };
                }
                drag.advance(point, point, 1.0 / poll_hz as f64, 1.0);
            }
            drag
        }
        for cadence in [2, 4, 8] {
            let one = reports(1, 240, cadence);
            let three = reports(3, 240, cadence);
            assert!(
                one.rotation_rate() > 1.0,
                "one turn lost at cadence {cadence}: {}",
                one.rotation_rate()
            );
            assert!(three.rotation_rate() > one.rotation_rate() * 1.5);
            let release = |d: ElasticDrag| {
                let p = d.pointer;
                let v = d.release(None, p, 1.0).unwrap();
                v.x.hypot(v.y)
            };
            assert!(release(three) > release(one) * 1.2);
        }
    }
    #[test]
    fn native_125hz_polling_keeps_quantized_mouse_charge_through_a_short_pause() {
        for mouse_hz in [30.0, 60.0, 90.0, 500.0] {
            let mut drag = ElasticDrag::new(Point { x: 120.0, y: 0.0 }, Point { x: 120.0, y: 0.0 });
            for i in 1..=375 {
                let report_time = ((i as f64 / 125.0) * mouse_hz).floor() / mouse_hz;
                let a = report_time * std::f64::consts::TAU;
                let point = Point {
                    x: (a.cos() * 120.0).round(),
                    y: (a.sin() * 120.0).round(),
                };
                drag.advance(point, point, 0.008, 1.0);
            }
            let before = drag.rotation_rate();
            assert!(before > 4.0, "mouse {mouse_hz}Hz, rotation {before}");
            for _ in 0..15 {
                drag.advance(drag.target, drag.pointer, 0.008, 1.0);
            }
            assert!((drag.rotation_rate() - before).abs() < 0.001);
            assert!(drag.curve() > 0.5);
            let pointer = drag.pointer;
            assert!(drag.release(None, pointer, 1.0).is_some());
        }
    }
    #[test]
    fn small_circles_charge_after_holding_still_and_restart_after_a_pause() {
        for radius in [8.0, 16.0, 32.0] {
            for scale in [1.0, 1.5, 2.0] {
                let initial = Point {
                    x: radius * scale,
                    y: 0.0,
                };
                let mut drag = ElasticDrag::new(initial, initial);
                for _ in 0..375 {
                    drag.advance(initial, initial, 0.008, scale);
                }
                for pass in 0..2 {
                    for i in 1..=375 {
                        let report = ((i as f64 / 125.0) * 60.0).floor() / 60.0;
                        let a = report * std::f64::consts::TAU;
                        let point = Point {
                            x: (a.cos() * radius * scale).round(),
                            y: (a.sin() * radius * scale).round(),
                        };
                        drag.advance(point, point, 0.008, scale);
                    }
                    assert!(
                        drag.rotation_rate() > 3.5,
                        "radius {radius}, DPI {scale}, pass {pass}: {}",
                        drag.rotation_rate()
                    );
                    for _ in 0..375 {
                        drag.advance(drag.target, drag.pointer, 0.008, scale);
                    }
                    assert_eq!(drag.rotation_rate(), 0.0);
                }
            }
        }
    }
    #[test]
    fn tight_winding_can_launch_without_a_fast_flick_and_more_turns_store_more_power() {
        let release = |turns: usize| {
            let mut drag = ElasticDrag::new(Point { x: 8.0, y: 0.0 }, Point { x: 8.0, y: 0.0 });
            for _ in 0..375 {
                drag.advance(drag.target, drag.pointer, 0.008, 1.0);
            }
            for i in 1..=turns * 125 {
                let time = ((i as f64 / 125.0) * 60.0).floor() / 60.0;
                let a = time * std::f64::consts::TAU;
                let point = Point {
                    x: (a.cos() * 8.0).round(),
                    y: (a.sin() * 8.0).round(),
                };
                drag.advance(point, point, 0.008, 1.0);
            }
            let pointer = drag.pointer;
            let v = drag
                .release(None, pointer, 1.0)
                .expect("winding itself must provide launch energy");
            v.x.hypot(v.y)
        };
        let one = release(1);
        let three = release(3);
        assert!(one > 1200.0);
        assert!(three > one * 1.5 && three <= MAX_SPEED);
    }
    #[test]
    fn stationary_drag_discharges_winding_and_straight_reversals_do_not_charge() {
        let mut drag = winding(3, 1.0, 1.0, 120);
        for _ in 0..360 {
            drag.advance(drag.target, drag.pointer, 1.0 / 120.0, 1.0);
        }
        assert!(drag.curve().abs() < 0.001);
        assert!(drag.turn_charge.abs() < 0.01);
        let mut drag = ElasticDrag::new(Point { x: 0.0, y: 0.0 }, Point { x: 0.0, y: 0.0 });
        for i in 0..120 {
            let point = Point {
                x: if i % 2 == 0 { 80.0 } else { 0.0 },
                y: 0.0,
            };
            drag.advance(point, point, 1.0 / 120.0, 1.0);
        }
        assert_eq!(drag.turn_charge, 0.0);
        assert_eq!(drag.curve(), 0.0);
    }
    #[test]
    fn curves_mirror_without_adding_energy_and_remain_stable_across_refresh_rates() {
        let bounds = Bounds {
            left: -10000.0,
            top: -10000.0,
            right: 10000.0,
            bottom: 10000.0,
        };
        let mut a = Flight::new(
            Point { x: 0.0, y: 0.0 },
            Point { x: 1800.0, y: 0.0 },
            bounds,
        )
        .with_curve(1.2);
        let mut b = Flight::new(a.position, a.velocity, bounds).with_curve(-1.2);
        let mut c = Flight::new(a.position, a.velocity, bounds).with_curve(1.2);
        let initial = a.speed();
        for _ in 0..120 {
            a.step(1.0 / 120.0);
            b.step(1.0 / 120.0);
        }
        for _ in 0..60 {
            c.step(1.0 / 60.0);
        }
        assert!(a.position.y > 100.0 && b.position.y < -100.0);
        assert!((a.position.x - b.position.x).abs() < 0.001);
        assert!((a.position.y + b.position.y).abs() < 0.001);
        assert!((a.position.y - c.position.y).abs() < 0.001);
        assert!(a.speed() < initial);
    }
    #[test]
    fn faster_impacts_keep_more_speed_but_never_create_energy() {
        let mut ratios = Vec::new();
        for speed in [200.0, 1200.0, 4000.0] {
            let mut position = 101.0;
            let mut velocity = speed;
            assert!(bounce(&mut position, &mut velocity, 0.0, 100.0));
            assert!(velocity < 0.0 && velocity.abs() < speed);
            assert!((0.0..=100.0).contains(&position));
            ratios.push(velocity.abs() / speed);
        }
        assert!(ratios[0] < ratios[1] && ratios[1] < ratios[2]);
    }
    #[test]
    fn winding_rotation_grows_with_charge_and_disappears_after_waiting() {
        let one = winding(1, 1.0, 1.0, 120).rotation_rate();
        let three = winding(3, 1.0, 1.0, 120).rotation_rate();
        assert!(one > 0.0 && three > one * 1.5);
        assert!((winding(3, -1.0, 2.0, 120).rotation_rate() + three).abs() < 0.001);
        assert!(winding(20, 1.0, 1.0, 120).rotation_rate() <= 5.5);
        let mut drag = winding(3, 1.0, 1.0, 120);
        for _ in 0..360 {
            drag.advance(drag.target, drag.pointer, 1.0 / 120.0, 1.0);
        }
        assert_eq!(drag.rotation_rate(), 0.0);
    }
    #[test]
    fn charged_rotation_carries_into_flight_then_slows_with_motion() {
        let bounds = Bounds {
            left: -10000.0,
            top: -10000.0,
            right: 10000.0,
            bottom: 10000.0,
        };
        let drag = winding(3, -1.0, 1.0, 120);
        let rate = drag.rotation_rate();
        let pointer = drag.pointer;
        let velocity = drag.release(None, pointer, 1.0).unwrap();
        let mut flight =
            Flight::new(Point { x: 0.0, y: 0.0 }, velocity, bounds).with_rotation(rate);
        assert!((flight.rotation_rate() - rate).abs() < 0.001);
        let mut previous = flight.rotation_rate().abs();
        for _ in 0..60 {
            flight.step(1.0 / 60.0);
            assert!(flight.rotation_rate().abs() <= previous);
            previous = flight.rotation_rate().abs();
        }
        assert!(previous < rate.abs() * 0.4);
        assert_eq!(
            Flight::new(flight.position, velocity, bounds)
                .with_rotation(f64::NAN)
                .charged_rotation,
            0.0
        );
    }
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
                - STRAIGHT_MAX_SPEED)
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
