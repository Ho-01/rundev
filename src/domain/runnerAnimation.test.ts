import { describe, expect, it } from "vitest";
import { clipFrameAt, flyingClip, feedClip, heldClip, idleClip, runnerFeedClip, runnerMotion, runnerWalkClip } from "./runnerAnimation";

describe("character playback", () => {
  it("returns through the centered flying pose at the loop seam", () => {
    expect([0,140,280,420,560].map(ms => clipFrameAt(flyingClip,ms))).toEqual([0,1,0,2,0]);
  });
  it("keeps one 720ms walk cycle while matching summer foot contact spacing", () => {
    const base = runnerWalkClip('coding-hacker');
    const summer = runnerWalkClip('coding-hacker', 'pool-party');
    expect(base.durations.reduce((a,b)=>a+b,0)).toBe(720);
    expect(summer.durations.reduce((a,b)=>a+b,0)).toBe(720);
    let elapsed=0;
    summer.frames.forEach((frame,index)=>{expect(clipFrameAt(summer,elapsed)).toBe(frame);elapsed+=summer.durations[index];});
    expect(clipFrameAt(summer,elapsed)).toBe(0);
    expect(base.durations.every(ms=>ms===90)).toBe(true);
  });
  it.each([['coding-cat', 'space-cat'], ['coding-shrimp', 'crispy-shrimp']] as const)("keeps %s/%s relaxed while floating and holds neutral longer when grabbed", (runner, skin) => {
    const profile = runnerMotion(runner, skin);
    expect(profile.floating!.travelPxPerSecond).toBeGreaterThan(0);
    expect(profile.floating!.periodMs).toBeGreaterThan(1000);
    const clip = profile.grabbed!;
    expect(clipFrameAt(clip, 599)).toBe(0);
    expect(clipFrameAt(clip, 600)).toBe(1);
    expect(clipFrameAt(clip, 800)).toBe(0);
    expect(clipFrameAt(clip, 1400)).toBe(2);
    expect(clipFrameAt(clip, 1600)).toBe(0);
  });
  it("holds a human blink briefly and returns to open eyes across the seam", () => {
    const clip = idleClip("coding-hacker");
    const blinkStep = clip.frames.indexOf(3);
    const start = clip.durations.slice(0, blinkStep).reduce((a, b) => a + b, 0);
    expect(clipFrameAt(clip, start - 1)).toBe(0);
    expect(clipFrameAt(clip, start)).toBe(3);
    expect(clipFrameAt(clip, start + 119)).toBe(3);
    expect(clipFrameAt(clip, start + 120)).toBe(0);
    expect(clipFrameAt(clip, clip.durations.reduce((a, b) => a + b, 0))).toBe(0);
  });
  it("returns through the neutral held pose between opposite sways", () => {
    expect(clipFrameAt(heldClip, 279)).toBe(0);
    expect(clipFrameAt(heldClip, 280)).toBe(1);
    expect(clipFrameAt(heldClip, 460)).toBe(0);
    expect(clipFrameAt(heldClip, 740)).toBe(2);
    expect(clipFrameAt(heldClip, 920)).toBe(0);
  });
  it("returns promptly after swallowing instead of holding a long freeze", () => {
    const start = feedClip.durations.slice(0, -1).reduce((a, b) => a + b, 0);
    expect(clipFrameAt(feedClip, start)).toBe(3);
    expect(clipFrameAt(feedClip, start + 179)).toBe(3);
    expect(clipFrameAt(feedClip, start + 180)).toBe(0);
  });
  it("plays the hacker's reach, bite, chew and idle return without skipping intermediate poses", () => {
    const clip = runnerFeedClip("coding-hacker");
    expect(clip.frames).toEqual([0, 1, 2, 3, 4, 5, 4, 5, 6, 7]);
    let start = 0;
    clip.frames.forEach((frame, index) => {
      expect(clipFrameAt(clip, start)).toBe(frame);
      expect(clipFrameAt(clip, start + clip.durations[index] - 1)).toBe(frame);
      start += clip.durations[index];
    });
    expect(clipFrameAt(clip, start)).toBe(0);
    expect(runnerFeedClip("coding-cat")).toBe(feedClip);
  });
});
