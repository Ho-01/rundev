import { describe, expect, it } from "vitest";
import { feedingRunnerFramesById } from "./feeding";

describe("feeding runner frames", () => {
  it("provides all feeding poses including the hacker's intermediate and return frames", () => {
    for (const [id, frames] of Object.entries(feedingRunnerFramesById)) {
      expect(frames).toHaveLength(id === "coding-hacker" ? 8 : 4);
      expect(frames.every(Boolean)).toBe(true);
      expect(new Set(frames).size).toBe(frames.length);
    }
  });
});
