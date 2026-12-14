import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type TrayPanels = { left: boolean; right: boolean; summaryPinned: boolean };
export type TrayFrame = { left: number; right: number; height: number; request: number };
export type TrayPhase = { start: TrayFrame; end: TrayFrame; axis: "left" | "right" | "height" | "settle" };
const native = () => "__TAURI_INTERNALS__" in window;
const key = "rundev.tray-panels.preview.v1";
export const legacyPanels = (): TrayPanels => ({ left: localStorage.getItem("rundev.statsExpanded") === "true", right: localStorage.getItem("rundev.systemPanelExpanded") === "true", summaryPinned: localStorage.getItem("rundev.systemSummaryPinned") === "true" });
export async function getTrayPanels(): Promise<TrayPanels> {
  const stored = native() ? await invoke<TrayPanels | null>("get_tray_panels") : JSON.parse(localStorage.getItem(key) || "null") as TrayPanels | null;
  if (stored) return stored;
  return legacyPanels();
}
export async function setTrayPanels(panels: TrayPanels): Promise<void> {
  if (native()) return invoke("set_tray_panels", { panels });
  localStorage.setItem(key, JSON.stringify(panels));
}
export async function subscribeTrayPhases(callback: (phase: TrayPhase) => void) {
  if (native()) return listen<TrayPhase>("rundev-layout-phase", event => callback(event.payload));
  return () => {};
}
export async function transitionTrayLayout(target: TrayFrame, animate: boolean): Promise<TrayFrame | undefined> {
  if (native()) return invoke<TrayFrame>("transition_tray_layout", { target, animate });
  return target;
}
