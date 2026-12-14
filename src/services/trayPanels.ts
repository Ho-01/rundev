import { invoke } from "@tauri-apps/api/core";
import { animateTrayFrame, applyCanvas, captureTrayFrame } from "../hooks/trayLayoutStyle";

export type TrayPanels = { left: boolean; right: boolean; summaryPinned: boolean };
export type TrayFrame = { left: number; right: number; height: number; request: number };
export type TrayCanvas = { left: number; right: number; height: number; padding: number };
export type TransitionView = { root: HTMLElement | null; start: TrayFrame; isCurrent: () => boolean; onFrame: (frame: TrayFrame) => void; onCanvas?: (canvas: TrayCanvas) => void };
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
export async function transitionTrayLayout(target: TrayFrame, animate: boolean, view?: TransitionView): Promise<TrayFrame | undefined> {
  const start = captureTrayFrame(view?.root ?? null, view?.start ?? { ...target, left: 0, right: 0 });
  view?.onFrame(start);
  const prepared = native()
    ? await invoke<{ frame: TrayFrame; canvas: TrayCanvas }>("prepare_tray_layout", { start, target })
    : { frame: target, canvas: { left: 320, right: 172, height: 480, padding: 12 } };
  if (view && !view.isCurrent()) return;
  applyCanvas(view?.root ?? null, prepared.canvas);
  view?.onCanvas?.(prepared.canvas);
  const result = await animateTrayFrame(view?.root ?? null, start, prepared.frame, animate, view?.isCurrent ?? (() => true), view?.onFrame ?? (() => {}));
  if (!result || (view && !view.isCurrent())) return;
  if (native()) await invoke("finish_tray_layout", { frame: result });
  return result;
}
