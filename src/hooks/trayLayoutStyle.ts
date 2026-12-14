import type { TrayFrame, TrayPhase } from "../services/trayPanels";

export function applyTrayFrame(root: HTMLElement | null, frame: TrayFrame) {
  root?.style.setProperty("--panel-left-width", `${frame.left}px`);
  root?.style.setProperty("--panel-right-width", `${frame.right}px`);
}

/** One changing axis follows the real webview viewport, with no React frame loop. */
export function applyTrayPhase(root: HTMLElement | null, phase: TrayPhase) {
  if (!root) return;
  const { start, end, axis } = phase;
  applyTrayFrame(root, axis === "settle" ? end : start);
  if (axis === "left" || axis === "right") {
    const fixed = axis === "left" ? start.right : start.left;
    root.style.setProperty(`--panel-${axis}-width`, `clamp(${Math.min(start[axis], end[axis])}px, calc(100vw - 320px - ${fixed}px), ${Math.max(start[axis], end[axis])}px)`);
  }
}
