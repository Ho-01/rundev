import type { RunnerId, RunnerSkinId } from "../../types/activity";

const grabbedFrames = import.meta.glob("./normalized/**/grabbed*.png", {
  eager: true,
  query: "?url",
  import: "default"
}) as Record<string, string>;

function frames(runnerId: RunnerId, skinId: RunnerSkinId = "default") {
  const skinPrefix = skinId === "default" ? "" : `${skinId}/`;
  return ["grabbed.png", "grabbed-2.png", "grabbed-3.png"].map(
    (frame) => grabbedFrames[`./normalized/${runnerId}/${skinPrefix}${frame}`]
  );
}

export const grabbedRunnerFramesById: Record<RunnerId, string[]> = {
  "coding-cat": frames("coding-cat"),
  "coding-shrimp": frames("coding-shrimp"),
  "coding-vtuber": frames("coding-vtuber"),
  "coding-chubby-cat": frames("coding-chubby-cat"),
  "coding-hacker": frames("coding-hacker")
};

export function grabbedRunnerFrames(runnerId: RunnerId, skinId: RunnerSkinId = "default") {
  const skinFrames = frames(runnerId, skinId);
  return skinFrames.every(Boolean) ? skinFrames : grabbedRunnerFramesById[runnerId];
}
