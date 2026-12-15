import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type GoalImpact = { id:number; x:number; y:number; pushX:number; pushY:number; elapsedMs:number };
export type GoalView = { visible:boolean; impact:GoalImpact | null };
export async function getCharacterGoal(): Promise<GoalView> {
  if ("__TAURI_INTERNALS__" in window) return invoke("get_character_goal");
  return {visible:true,impact:null};
}
export async function subscribeCharacterGoal(callback:(view:GoalView)=>void) {
  if (!("__TAURI_INTERNALS__" in window)) return () => {};
  return listen<GoalView>("character-goal-changed",event=>callback(event.payload));
}
