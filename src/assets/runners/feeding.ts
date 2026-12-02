import type { RunnerId, RunnerSkinId } from "../../types/activity";
import { runnerMotion } from "../../domain/runnerAnimation";

const feedingFrames = import.meta.glob("./normalized/**/feed-*.png", {
  eager: true,
  query: "?url",
  import: "default"
}) as Record<string, string>;

function frames(runnerId: RunnerId, skinId: RunnerSkinId = "default") {
  const skinPrefix = skinId === "default" ? "" : `${skinId}/`;
  const files = runnerMotion(runnerId, skinId).feedFiles ?? ["feed-ready.png", "feed-bite.png", "feed-chew.png", "feed-swallow.png"];
  return files.map(file => feedingFrames[`./normalized/${runnerId}/${skinPrefix}${file}`]);
}

export const feedingRunnerFramesById: Record<RunnerId, string[]> = {
  "coding-cat": frames("coding-cat"),
  "coding-shrimp": frames("coding-shrimp"),
  "coding-vtuber": frames("coding-vtuber"),
  "coding-chubby-cat": frames("coding-chubby-cat"),
  "coding-hacker": frames("coding-hacker")
};

export function feedingRunnerFrames(runnerId: RunnerId, skinId: RunnerSkinId = "default") {
  const skinFrames = frames(runnerId, skinId);
  return skinFrames.every(Boolean) ? skinFrames : feedingRunnerFramesById[runnerId];
}
