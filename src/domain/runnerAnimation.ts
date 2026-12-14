import motion from "../content/runner-motion.json";
import type { RunnerId, RunnerSkinId } from "../types/activity";

export type FrameClip = { frames: number[]; durations: number[] };
export const flyingClip: FrameClip = motion.flying;
export const heldClip: FrameClip = motion.grabbed;
export const feedClip: FrameClip = motion.feeding;
export const typingClip: FrameClip = motion.typing;
export type RunnerMotionProfile = {
  direction: number; walkMs: number; blink: number | null; heldScale: number;
  walkFiles?: string[]; feedFiles?: string[]; feeding?: FrameClip; walkStridePx?: number;
  grabbed?: FrameClip;
  walking?: FrameClip;
  floating?: { periodMs: number; bobPx: number; tiltDeg: number; travelPxPerSecond: number };
};

export function runnerMotion(runnerId: RunnerId, skinId: RunnerSkinId = "default"): RunnerMotionProfile {
  const key = skinId === "default" ? runnerId : `${runnerId}/${skinId}`;
  return motion.runners[key as keyof typeof motion.runners] ?? motion.runners[runnerId];
}

export function runnerFeedClip(runnerId: RunnerId, skinId: RunnerSkinId = "default"): FrameClip {
  return runnerMotion(runnerId, skinId).feeding ?? feedClip;
}

export function runnerWalkClip(runnerId: RunnerId, skinId: RunnerSkinId = "default", count?: number): FrameClip {
  const profile = runnerMotion(runnerId, skinId);
  const length = count ?? profile.walkFiles?.length ?? 4;
  return profile.walking ?? { frames: Array.from({ length }, (_, index) => index), durations: Array(length).fill(profile.walkMs) };
}

export function idleClip(runnerId: RunnerId, skinId: RunnerSkinId = "default"): FrameClip {
  const blink = runnerMotion(runnerId, skinId).blink;
  return { frames: motion.idle.frames, durations: motion.idle.durations.map((ms, i) => motion.idle.frames[i] === blink ? 120 : ms) };
}

/** Each frame owns [start,end), so an exact boundary advances only once. */
export function clipFrameAt(clip: FrameClip, elapsedMs: number) {
  const total = clip.durations.reduce((sum, ms) => sum + ms, 0);
  let remaining = ((elapsedMs % total) + total) % total;
  for (let index = 0; index < clip.frames.length; index++) {
    if (remaining < clip.durations[index]) return clip.frames[index];
    remaining -= clip.durations[index];
  }
  return clip.frames[0];
}
