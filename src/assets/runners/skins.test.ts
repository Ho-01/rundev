import { describe, expect, it } from "vitest";
import { desktopRunnerFrames } from "./desktop";
import { feedingRunnerFrames } from "./feeding";
import { grabbedRunnerFrames } from "./grabbed";
import { runnerFrames } from "./index";
import { flyingRunnerFrames } from "./flying";
import { roamingRunnerFrames } from "./roaming";

describe("approved floating skins", () => {
  it.each([['coding-cat', 'space-cat'], ['coding-shrimp', 'crispy-shrimp']] as const)("loads %s/%s assets for every state", (runner, skin) => {
    for (const load of [runnerFrames, desktopRunnerFrames, feedingRunnerFrames, grabbedRunnerFrames, roamingRunnerFrames]) {
      const frames = load(runner, skin);
      expect(frames.every(Boolean)).toBe(true);
      expect(frames).not.toEqual(load(runner, 'default'));
      expect(frames).toHaveLength(load === grabbedRunnerFrames ? 3 : 4);
    }
  });
});

describe("Blue Hacker pool party skin", () => {
  it("provides the approved eight walking poses and every desktop action", () => {
    for (const load of [runnerFrames, desktopRunnerFrames, feedingRunnerFrames, grabbedRunnerFrames, roamingRunnerFrames]) {
      const frames = load('coding-hacker', 'pool-party');
      expect(frames.every(Boolean)).toBe(true);
      expect(frames).not.toEqual(load('coding-hacker', 'default'));
      expect(frames).toHaveLength(load === roamingRunnerFrames ? 8 : load === grabbedRunnerFrames ? 3 : 4);
    }
  });
});

describe("teddy hoodie chubby cat skin", () => {
  it("uses the approved skin for every visual state", () => {
    for (const load of [runnerFrames, desktopRunnerFrames, feedingRunnerFrames, grabbedRunnerFrames, roamingRunnerFrames]) {
      const frames = load("coding-chubby-cat", "teddy-hoodie");
      expect(frames.every(Boolean)).toBe(true);
      expect(frames).not.toEqual(load("coding-chubby-cat", "default"));
      expect(frames).toHaveLength(load === grabbedRunnerFrames ? 3 : 4);
    }
  });
});

describe("Santa pink vtuber skin", () => {
  it("uses Santa assets for the tray header and every desktop action", () => {
    for (const load of [runnerFrames, desktopRunnerFrames, feedingRunnerFrames, grabbedRunnerFrames, roamingRunnerFrames]) {
      const frames = load("coding-vtuber", "santa");
      expect(frames.every(Boolean)).toBe(true);
      expect(frames).not.toEqual(load("coding-vtuber", "default"));
      expect(frames).toHaveLength(load === grabbedRunnerFrames ? 3 : 4);
    }
  });
});

describe("pool party pink vtuber skin", () => {
  it("provides every visual state without falling back to the base skin", () => {
    const runnerId = "coding-vtuber" as const;
    const skinId = "pool-party" as const;

    expect(runnerFrames(runnerId, skinId)).toHaveLength(4);
    expect(desktopRunnerFrames(runnerId, skinId)).toHaveLength(4);
    expect(feedingRunnerFrames(runnerId, skinId)).toHaveLength(4);
    expect(grabbedRunnerFrames(runnerId, skinId)).toHaveLength(3);
    expect(roamingRunnerFrames(runnerId, skinId)).toHaveLength(4);

    for (const frames of [
      runnerFrames(runnerId, skinId),
      desktopRunnerFrames(runnerId, skinId),
      feedingRunnerFrames(runnerId, skinId),
      grabbedRunnerFrames(runnerId, skinId),
      roamingRunnerFrames(runnerId, skinId)
    ]) {
      expect(frames.every(Boolean)).toBe(true);
    }
  });
});

describe("chubby cat character", () => {
  it("provides every visual state", () => {
    const runnerId = "coding-chubby-cat" as const;

    const visualStates = [
      runnerFrames(runnerId),
      desktopRunnerFrames(runnerId),
      feedingRunnerFrames(runnerId),
      grabbedRunnerFrames(runnerId),
      roamingRunnerFrames(runnerId)
    ];

    expect(visualStates.map((frames) => frames.length)).toEqual([4, 4, 4, 3, 4]);
    expect(visualStates.every((frames) => frames.every(Boolean))).toBe(true);
  });
});

describe("cheese cutlet chubby cat skin", () => {
  it("loads its own approved frames for every visual state including flight", () => {
    for (const load of [runnerFrames, desktopRunnerFrames, feedingRunnerFrames, grabbedRunnerFrames, roamingRunnerFrames, flyingRunnerFrames]) {
      const frames = load("coding-chubby-cat", "cheese-cutlet");
      expect(frames.every(Boolean)).toBe(true);
      expect(frames).not.toEqual(load("coding-chubby-cat", "default"));
      expect(frames).toHaveLength(load === grabbedRunnerFrames || load === flyingRunnerFrames ? 3 : 4);
    }
  });
});
