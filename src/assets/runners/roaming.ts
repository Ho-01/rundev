import type { RunnerId, RunnerSkinId } from "../../types/activity";
import { runnerMotion } from "../../domain/runnerAnimation";

const assets = import.meta.glob("./normalized/**/roam*.png", {
  eager: true, query: "?url", import: "default"
}) as Record<string, string>;
function frames(runnerId: RunnerId, skinId: RunnerSkinId = "default") {
  const prefix = skinId === "default" ? "" : `${skinId}/`;
  const files = runnerMotion(runnerId, skinId).walkFiles ?? ["roam.png", "roam-02.png", "roam-03.png", "roam-04.png"];
  return files.map(file => assets[`./normalized/${runnerId}/${prefix}${file}`]);
}
export const roamingRunnerFramesById: Record<RunnerId, string[]> = {
  "coding-cat": frames("coding-cat"),
  "coding-shrimp": frames("coding-shrimp"), "coding-vtuber": frames("coding-vtuber"),
  "coding-chubby-cat": frames("coding-chubby-cat"), "coding-hacker": frames("coding-hacker")
};
export function roamingRunnerFrames(runnerId: RunnerId, skinId: RunnerSkinId = "default") {
  const skinFrames = frames(runnerId, skinId);
  return skinFrames.every(Boolean) ? skinFrames : roamingRunnerFramesById[runnerId];
}
