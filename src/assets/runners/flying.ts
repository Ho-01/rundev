import type { RunnerId, RunnerSkinId } from "../../types/activity";
const sources = import.meta.glob("./normalized/**/flight*.png", { eager: true, query: "?url", import: "default" }) as Record<string,string>;
export function flyingRunnerFrames(runnerId: RunnerId, skinId: RunnerSkinId = "default") {
  const prefix = skinId === "default" ? runnerId : `${runnerId}/${skinId}`;
  return ["flight.png","flight-2.png","flight-3.png"].map(file => sources[`./normalized/${prefix}/${file}`]);
}
