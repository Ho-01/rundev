import type { RunnerId, RunnerSkinId } from "../../types/activity";

// Idle needs only four frames; feeding/grabbed/roaming have their own catalogs.
const masterFrames = import.meta.glob("./normalized/**/0[1-4].png", {
  eager: true,
  query: "?url",
  import: "default"
}) as Record<string, string>;

function frames(runnerId: RunnerId, skinId = "default") {
  const skinPrefix = skinId === "default" ? "" : `${skinId}/`;
  return [1, 2, 3, 4].map((frame) =>
    masterFrames[`./normalized/${runnerId}/${skinPrefix}${String(frame).padStart(2, "0")}.png`]
  );
}

export const desktopRunnerFramesById: Record<RunnerId, string[]> = {
  "coding-cat": frames("coding-cat"),
  "coding-shrimp": frames("coding-shrimp"),
  "coding-vtuber": frames("coding-vtuber"),
  "coding-chubby-cat": frames("coding-chubby-cat"),
  "coding-hacker": frames("coding-hacker")
};

export function desktopRunnerFrames(runnerId: RunnerId, skinId: RunnerSkinId = "default") {
  const skinFrames = frames(runnerId, skinId);
  return skinFrames.every(Boolean) ? skinFrames : desktopRunnerFramesById[runnerId];
}
