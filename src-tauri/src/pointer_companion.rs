//! Ephemeral motion planning only. No OS handles, input history or persistence.
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum FollowSpeed {
    Relaxed,
    Normal,
    Quick,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
pub struct FollowPreferences {
    pub radius: f64,
    pub speed: FollowSpeed,
}
impl FollowPreferences {
    pub const DEFAULT: Self = Self {
        radius: 160.0,
        speed: FollowSpeed::Normal,
    };
    pub fn validate(self) -> Result<Self, String> {
        if !self.radius.is_finite() || !(80.0..=320.0).contains(&self.radius) {
            return Err("배회 범위는 80~320px로 설정해 주세요.".into());
        }
        Ok(self)
    }
    fn delay_ms(self) -> u64 {
        match self.speed {
            FollowSpeed::Relaxed => 550,
            FollowSpeed::Normal => 300,
            FollowSpeed::Quick => 150,
        }
    }
    fn speed_factor(self) -> f64 {
        match self.speed {
            FollowSpeed::Relaxed => 0.75,
            FollowSpeed::Normal => 1.0,
            FollowSpeed::Quick => 1.4,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}
impl Point {
    fn distance(self, other: Self) -> f64 {
        (self.x - other.x).hypot(self.y - other.y)
    }
}
fn segment_clearance(point: Point, from: Point, to: Point) -> f64 {
    let dx = to.x - from.x;
    let dy = to.y - from.y;
    let fraction = if dx * dx + dy * dy > 0.0 {
        ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy)
    } else {
        0.0
    };
    point.distance(Point {
        x: from.x + dx * fraction.clamp(0.0, 1.0),
        y: from.y + dy * fraction.clamp(0.0, 1.0),
    })
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bounds {
    pub left: f64,
    pub top: f64,
    pub right: f64,
    pub bottom: f64,
}
impl Bounds {
    fn clamp(self, p: Point) -> Point {
        Point {
            x: p.x.clamp(self.left, self.right.max(self.left)),
            y: p.y.clamp(self.top, self.bottom.max(self.top)),
        }
    }
}
pub struct Frame {
    pub pointer: Point,
    pub current: Point,
    /// Work area with the character's half-size already inset (center positions).
    pub bounds: Bounds,
    pub scale: f64,
    pub size: f64,
    pub roam_speed: f64,
}
pub struct Motion {
    pub center: Point,
    pub moving: bool,
    pub direction: i8,
}

pub struct Companion {
    environment: Option<(Bounds, f64, f64)>,
    anchor: Option<Point>,
    position: Option<Point>,
    target: Option<Point>,
    anchor_at: u64,
    last_tick: u64,
    idle_until: u64,
    random: u64,
    direction: i8,
    speed: f64,
}
impl Companion {
    pub fn new(seed: u64) -> Self {
        Self {
            environment: None,
            anchor: None,
            position: None,
            target: None,
            anchor_at: 0,
            last_tick: 0,
            idle_until: 0,
            random: seed,
            direction: 1,
            speed: 0.0,
        }
    }
    pub fn reset(&mut self) {
        self.environment = None;
        self.anchor = None;
        self.position = None;
        self.target = None;
        self.speed = 0.0;
    }
    fn random(&mut self) -> f64 {
        self.random = self
            .random
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        (self.random >> 32) as f64 / u32::MAX as f64
    }
    fn destination(
        &mut self,
        center: Point,
        pointer: Point,
        current: Point,
        bounds: Bounds,
        inner: f64,
        outer: f64,
        chase: bool,
    ) -> Point {
        let start = (current.y - center.y).atan2(current.x - center.x);
        let mut best = bounds.clamp(current);
        let mut clearance = -1.0;
        for index in 0..24 {
            let angle = if chase {
                start + index as f64 * std::f64::consts::TAU / 24.0
            } else {
                self.random() * std::f64::consts::TAU
            };
            let distance = if chase {
                (inner + outer) * 0.5
            } else {
                inner + (outer - inner) * self.random()
            };
            let candidate = bounds.clamp(Point {
                x: center.x + angle.cos() * distance,
                y: center.y + angle.sin() * distance,
            });
            let safe = candidate.distance(pointer);
            if current.distance(pointer) >= inner
                && segment_clearance(pointer, current, candidate) < inner - 2.0
            {
                continue;
            }
            if safe >= inner
                && candidate.distance(center) <= outer + 1.0
                && candidate.distance(current) > 12.0
            {
                return candidate;
            }
            if safe > clearance {
                clearance = safe;
                best = candidate;
            }
        }
        best
    }
    pub fn tick(&mut self, now: u64, frame: Frame, preferences: FollowPreferences) -> Motion {
        let environment = (frame.bounds, frame.scale, frame.size);
        if self.environment != Some(environment) {
            self.reset();
            self.environment = Some(environment);
        }
        let scale = frame.scale;
        let initial = self.anchor.is_none();
        if initial {
            self.anchor = Some(frame.pointer);
            self.position = Some(frame.current);
            self.anchor_at = now;
            self.last_tick = now;
            self.idle_until = now + preferences.delay_ms();
        }
        let dt = (now.saturating_sub(self.last_tick) as f64 / 1000.0).min(0.1);
        self.last_tick = now;
        let position = self.position.unwrap();
        let mut anchor = self.anchor.unwrap();
        let inner = 60.0 * scale + frame.size / 2.0;
        let outer = (preferences.radius * scale).max(inner + 16.0 * scale);
        // Sample a new center at most once per delay, without waiting for movement to stop.
        if now.saturating_sub(self.anchor_at) >= preferences.delay_ms()
            && anchor.distance(frame.pointer) > 40.0 * scale
        {
            anchor = frame.pointer;
            self.anchor = Some(anchor);
            self.anchor_at = now;
            // Nearby cursor movements should not cancel a stroll or interrupt a rest.
            // Replan only when the existing destination no longer fits the new area.
            if self
                .target
                .is_some_and(|target| target.distance(anchor) > outer)
            {
                self.target = None;
            }
            if position.distance(anchor) > outer + 24.0 * scale {
                self.idle_until = now;
            }
        }
        let obstructing = position.distance(frame.pointer) < inner - 2.0 * scale;
        let chasing = position.distance(anchor) > outer + 24.0 * scale;
        let blocked = self.target.is_some_and(|target| {
            position.distance(frame.pointer) >= inner
                && segment_clearance(frame.pointer, position, target) < inner - 2.0 * scale
        });
        if !initial
            && (obstructing
                || blocked
                || ((chasing && now >= self.idle_until)
                    && self.target.is_none_or(|p| p.distance(anchor) > outer + 1.0)))
        {
            let center = if obstructing || blocked {
                frame.pointer
            } else {
                anchor
            };
            self.target = Some(self.destination(
                center,
                frame.pointer,
                position,
                frame.bounds,
                inner + 8.0 * scale,
                outer,
                true,
            ));
        }
        if self.target.is_none() && now >= self.idle_until {
            self.target = Some(self.destination(
                anchor,
                frame.pointer,
                position,
                frame.bounds,
                inner,
                outer,
                chasing,
            ));
        }
        if let Some(target) = self.target {
            let distance = position.distance(target);
            if distance <= 2.0 * scale {
                self.target = None;
                self.idle_until = now + 1200 + (self.random() * 3000.0) as u64;
            } else {
                // Follow at a pace close to this character's gait instead of sprinting
                // at a fixed 260px/s regardless of its size or animation.
                let pace = if chasing || obstructing {
                    (frame.roam_speed * 1.5).clamp(60.0 * scale, 120.0 * scale)
                } else {
                    frame.roam_speed
                };
                let factor = preferences.speed_factor();
                let acceleration = 240.0 * scale * factor;
                let deceleration = 360.0 * scale * factor;
                let desired =
                    (pace * factor).min((2.0 * deceleration * (distance - 2.0 * scale)).sqrt());
                self.speed += (desired - self.speed).clamp(-deceleration * dt, acceleration * dt);
                let step = (self.speed * dt).min(distance);
                let next = Point {
                    x: position.x + (target.x - position.x) / distance * step,
                    y: position.y + (target.y - position.y) / distance * step,
                };
                if (next.x - position.x).abs() > 0.5 * scale {
                    self.direction = if next.x > position.x { 1 } else { -1 };
                }
                self.position = Some(next);
                return Motion {
                    center: next,
                    moving: step > 0.01,
                    direction: self.direction,
                };
            }
        }
        self.speed = 0.0;
        Motion {
            center: position,
            moving: false,
            direction: self.direction,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn frame(pointer: Point, current: Point, scale: f64) -> Frame {
        Frame {
            pointer,
            current,
            bounds: Bounds {
                left: 24.0 * scale,
                top: 24.0 * scale,
                right: 1900.0 * scale,
                bottom: 1000.0 * scale,
            },
            scale,
            size: 48.0 * scale,
            roam_speed: 90.0 * scale,
        }
    }
    #[test]
    fn waits_then_follows_continuous_movement_without_teleporting() {
        let mut pet = Companion::new(7);
        let current = Point { x: 100.0, y: 100.0 };
        let first = pet.tick(
            0,
            frame(Point { x: 600.0, y: 300.0 }, current, 1.0),
            FollowPreferences::DEFAULT,
        );
        assert!(!first.moving);
        let still = pet.tick(
            200,
            frame(Point { x: 650.0, y: 300.0 }, current, 1.0),
            FollowPreferences::DEFAULT,
        );
        assert_eq!(still.center, current);
        let moving = pet.tick(
            300,
            frame(Point { x: 700.0, y: 300.0 }, current, 1.0),
            FollowPreferences::DEFAULT,
        );
        assert!(moving.moving);
        assert!(moving.center.distance(current) <= 26.01);
        let next = pet.tick(
            333,
            frame(Point { x: 710.0, y: 300.0 }, current, 1.0),
            FollowPreferences::DEFAULT,
        );
        assert!(next.moving);
        assert!(next.center.distance(moving.center) <= 8.59);
    }
    #[test]
    fn idle_pointer_gets_roaming_and_resting_inside_safe_ring() {
        let mut pet = Companion::new(3);
        let pointer = Point { x: 700.0, y: 400.0 };
        let current = Point { x: 810.0, y: 400.0 };
        let mut moved = false;
        let mut rested = false;
        for now in (0..20000).step_by(33) {
            let result = pet.tick(
                now,
                frame(pointer, current, 1.0),
                FollowPreferences::DEFAULT,
            );
            moved |= result.moving;
            rested |= now > 1000 && !result.moving;
            assert!(result.center.distance(pointer) >= 82.0);
            assert!(result.center.distance(pointer) <= 161.0);
        }
        assert!(moved && rested);
    }
    #[test]
    fn scale_and_negative_monitor_origins_preserve_logical_motion() {
        let mut a = Companion::new(3);
        let mut b = Companion::new(3);
        for now in (0..5000).step_by(33) {
            let p = Point { x: 700.0, y: 400.0 };
            let c = Point { x: 810.0, y: 400.0 };
            let ar = a.tick(now, frame(p, c, 1.0), FollowPreferences::DEFAULT);
            let br = b.tick(
                now,
                frame(
                    Point {
                        x: p.x * 2.0,
                        y: p.y * 2.0,
                    },
                    Point {
                        x: c.x * 2.0,
                        y: c.y * 2.0,
                    },
                    2.0,
                ),
                FollowPreferences::DEFAULT,
            );
            assert!((ar.center.x * 2.0 - br.center.x).abs() < 0.001);
            assert!((ar.center.y * 2.0 - br.center.y).abs() < 0.001);
        }
        let mut pet = Companion::new(4);
        let pointer = Point {
            x: -1910.0,
            y: 10.0,
        };
        let current = Point {
            x: -1800.0,
            y: 100.0,
        };
        for now in (0..10000).step_by(33) {
            let mut f = frame(pointer, current, 1.0);
            f.bounds = Bounds {
                left: -1896.0,
                top: 24.0,
                right: -24.0,
                bottom: 1056.0,
            };
            let r = pet.tick(now, f, FollowPreferences::DEFAULT);
            assert!((-1896.0..=-24.0).contains(&r.center.x));
            assert!(r.center.y >= 24.0);
        }
    }
    #[test]
    fn reset_discards_targets_and_restarts_delay_after_interaction() {
        let mut pet = Companion::new(2);
        let current = Point { x: 100.0, y: 100.0 };
        pet.tick(0, frame(current, current, 1.0), FollowPreferences::DEFAULT);
        pet.reset();
        let dropped = Point { x: 900.0, y: 800.0 };
        let result = pet.tick(
            9000,
            frame(current, dropped, 1.0),
            FollowPreferences::DEFAULT,
        );
        assert_eq!(result.center, dropped);
        assert!(!result.moving);
    }
    #[test]
    fn rejects_invalid_preferences() {
        for radius in [f64::NAN, 0.0, 500.0] {
            assert!(FollowPreferences {
                radius,
                ..FollowPreferences::DEFAULT
            }
            .validate()
            .is_err());
        }
    }
    #[test]
    fn following_accelerates_gently_and_respects_character_pace_at_each_scale() {
        for scale in [1.0, 2.0] {
            let mut pet = Companion::new(7);
            let pointer = Point {
                x: 1400.0 * scale,
                y: 500.0 * scale,
            };
            let mut current = Point {
                x: 100.0 * scale,
                y: 100.0 * scale,
            };
            let mut previous_speed = 0.0;
            for now in (0..2500).step_by(33) {
                let result = pet.tick(
                    now,
                    frame(pointer, current, scale),
                    FollowPreferences::DEFAULT,
                );
                let speed = current.distance(result.center) / 0.033 / scale;
                assert!(speed <= 120.001, "follow speed {speed}");
                assert!(speed - previous_speed <= 240.0 * 0.033 + 0.001);
                current = result.center;
                previous_speed = speed;
            }
            assert!(previous_speed > 100.0);
        }
        let mut pet = Companion::new(7);
        let pointer = Point {
            x: 1400.0,
            y: 500.0,
        };
        let current = Point { x: 100.0, y: 100.0 };
        for now in (0..2000).step_by(33) {
            let mut f = frame(pointer, current, 1.0);
            f.roam_speed = 40.0;
            pet.tick(now, f, FollowPreferences::DEFAULT);
            assert!(
                pet.speed <= 60.001,
                "slow walking animation must not sprint"
            );
        }
    }
    #[test]
    fn arrival_slows_before_rest_and_reset_discards_speed() {
        let mut pet = Companion::new(7);
        let pointer = Point { x: 700.0, y: 400.0 };
        let mut current = Point { x: 100.0, y: 100.0 };
        let mut previous_speed = 0.0;
        let mut previous_target = None;
        let mut moved = false;
        for now in (0..15000).step_by(33) {
            let result = pet.tick(
                now,
                frame(pointer, current, 1.0),
                FollowPreferences::DEFAULT,
            );
            if moved && !result.moving {
                assert!(previous_speed < 40.0, "must brake before arriving");
                assert!(result.center.distance(previous_target.unwrap()) <= 2.001);
                pet.reset();
                assert_eq!(pet.speed, 0.0);
                return;
            }
            moved |= result.moving;
            previous_speed = pet.speed;
            previous_target = pet.target;
            current = result.center;
        }
        panic!("companion did not arrive");
    }
    #[test]
    fn nearby_pointer_motion_preserves_rest_and_valid_destination() {
        let mut pet = Companion::new(7);
        let current = Point { x: 810.0, y: 400.0 };
        pet.tick(
            0,
            frame(Point { x: 700.0, y: 400.0 }, current, 1.0),
            FollowPreferences::DEFAULT,
        );
        pet.idle_until = 5000;
        let pointer = Point { x: 650.0, y: 400.0 };
        let resting = pet.tick(
            1000,
            frame(pointer, current, 1.0),
            FollowPreferences::DEFAULT,
        );
        assert!(!resting.moving);
        assert_eq!(pet.idle_until, 5000);
        let target = Point { x: 780.0, y: 440.0 };
        pet.target = Some(target);
        pet.tick(
            1400,
            frame(Point { x: 700.0, y: 400.0 }, current, 1.0),
            FollowPreferences::DEFAULT,
        );
        assert_eq!(pet.target, Some(target));
    }
    #[test]
    fn speed_choices_change_delay_without_waiting_for_cursor_to_stop() {
        let current = Point { x: 100.0, y: 100.0 };
        let pointer = Point { x: 700.0, y: 300.0 };
        for (speed, delay) in [
            (FollowSpeed::Quick, 150),
            (FollowSpeed::Normal, 300),
            (FollowSpeed::Relaxed, 550),
        ] {
            let preferences = FollowPreferences {
                speed,
                ..FollowPreferences::DEFAULT
            };
            let mut pet = Companion::new(4);
            pet.tick(0, frame(pointer, current, 1.0), preferences);
            assert!(
                !pet.tick(delay - 1, frame(pointer, current, 1.0), preferences)
                    .moving
            );
            let next_pointer = Point {
                x: 750.0,
                ..pointer
            };
            // A single millisecond of acceleration has sub-pixel displacement.
            pet.tick(delay, frame(next_pointer, current, 1.0), preferences);
            assert!(pet.target.is_some() && pet.speed > 0.0);
            assert!(
                pet.tick(delay + 33, frame(next_pointer, current, 1.0), preferences)
                    .moving
            );
        }
    }
    #[test]
    fn new_pointer_area_interrupts_a_long_rest_after_tracking_delay() {
        let mut pet = Companion::new(2);
        let pointer = Point { x: 700.0, y: 400.0 };
        let current = Point { x: 810.0, y: 400.0 };
        for now in (0..10000).step_by(33) {
            let result = pet.tick(
                now,
                frame(pointer, current, 1.0),
                FollowPreferences::DEFAULT,
            );
            if now > 1000 && !result.moving {
                let moved = pet.tick(
                    now + 300,
                    frame(
                        Point {
                            x: 1400.0,
                            y: 700.0,
                        },
                        result.center,
                        1.0,
                    ),
                    FollowPreferences::DEFAULT,
                );
                assert!(moved.moving);
                assert!(moved.center.distance(result.center) < 26.1);
                return;
            }
        }
        panic!("companion never rested");
    }
    #[test]
    fn switching_monitors_resets_target_and_moves_from_actual_location() {
        let mut pet = Companion::new(3);
        let current = Point { x: 810.0, y: 400.0 };
        pet.tick(
            0,
            frame(Point { x: 700.0, y: 400.0 }, current, 1.0),
            FollowPreferences::DEFAULT,
        );
        let next_frame = || {
            let mut f = frame(
                Point {
                    x: -1200.0,
                    y: 400.0,
                },
                current,
                2.0,
            );
            f.bounds = Bounds {
                left: -1800.0,
                top: 48.0,
                right: -48.0,
                bottom: 2000.0,
            };
            f
        };
        let start = pet.tick(1000, next_frame(), FollowPreferences::DEFAULT);
        assert_eq!(start.center, current);
        assert!(!start.moving);
        let next = pet.tick(1300, next_frame(), FollowPreferences::DEFAULT);
        assert!(next.moving);
        assert!(next.center.distance(current) <= 52.1);
        let target = pet.target.unwrap();
        assert!((-1800.0..=-48.0).contains(&target.x));
    }
}
