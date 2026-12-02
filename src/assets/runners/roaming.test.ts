import { describe, expect, it } from "vitest";
import { roamingRunnerFramesById } from "./roaming";

describe("roaming runner frames", () => {
  it("loads eight hacker walking poses and preserves the other movement cycles", () => {
    for (const [id, frames] of Object.entries(roamingRunnerFramesById)) {
      expect(frames).toHaveLength(id === "coding-hacker" ? 8 : 4);
      expect(frames.every(Boolean)).toBe(true);
      expect(new Set(frames).size).toBe(frames.length);
    }
  });
});
