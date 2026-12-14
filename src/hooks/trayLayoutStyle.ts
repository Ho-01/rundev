import type { TrayCanvas, TrayFrame } from "../services/trayPanels";

export function applyCanvas(root: HTMLElement | null, canvas: TrayCanvas) {
  if (!root) return;
  root.style.setProperty("--canvas-left", `${canvas.left}px`);
  root.style.setProperty("--canvas-right", `${canvas.right}px`);
  root.style.setProperty("--canvas-height", `${canvas.height}px`);
  root.style.setProperty("--canvas-padding", `${canvas.padding}px`);
  root.style.setProperty("--drawer-width", `${Math.min(320, canvas.left)}px`);
  root.style.setProperty("--stats-width", `${Math.min(172, canvas.left)}px`);
  root.style.setProperty("--system-width", `${Math.min(172, canvas.right)}px`);
  root.style.setProperty("--canvas-visibility", "visible");
}
const horizontalMotion = new WeakMap<HTMLElement, Animation>();
function clipFor(root: HTMLElement, frame: TrayFrame) {
  const css = getComputedStyle(root);
  return `inset(0px ${parseFloat(css.getPropertyValue("--canvas-right")) - frame.right}px 0px ${parseFloat(css.getPropertyValue("--canvas-left")) - frame.left}px)`;
}
export function captureTrayFrame(root: HTMLElement | null, fallback: TrayFrame): TrayFrame {
  if (!root) return fallback;
  const animation = horizontalMotion.get(root);
  const css = getComputedStyle(root);
  const left = parseFloat(css.getPropertyValue("--panel-left-width"));
  const right = parseFloat(css.getPropertyValue("--panel-right-width"));
  let frame = { ...fallback, left: Number.isFinite(left) ? left : fallback.left, right: Number.isFinite(right) ? right : fallback.right, height: parseFloat(css.getPropertyValue("--tray-height")) || fallback.height };
  if (animation) {
    const values = css.clipPath.match(/^inset\(([^)]*)\)/)?.[1].split(/\s+/).map(parseFloat);
    if (values?.length) {
      const right = values.length === 1 ? values[0] : values[1];
      const left = values.length < 4 ? right : values[3];
      const leftCapacity = parseFloat(css.getPropertyValue("--canvas-left"));
      const rightCapacity = parseFloat(css.getPropertyValue("--canvas-right"));
      frame = { ...frame, left: Math.max(0,Math.min(leftCapacity,leftCapacity-left)), right: Math.max(0,Math.min(rightCapacity,rightCapacity-right)) };
    }
    applyTrayFrame(root, frame);
    animation.cancel();
    horizontalMotion.delete(root);
  }
  return frame;
}
export function applyTrayFrame(root: HTMLElement | null, frame: TrayFrame) {
  root?.style.setProperty("--panel-left-width", `${frame.left}px`);
  root?.style.setProperty("--panel-right-width", `${frame.right}px`);
  root?.style.setProperty("--tray-height", `${frame.height}px`);
}
export function trayKeyframes(start: TrayFrame, target: TrayFrame): TrayFrame[] {
  const frames: TrayFrame[] = []; let current = { ...start, request: target.request };
  if (target.height > current.height) { current = { ...current, height: target.height }; frames.push(current); }
  if (current.left !== target.left || current.right !== target.right) { current = { ...current, left: target.left, right: target.right }; frames.push(current); }
  if (target.height !== current.height) frames.push({ ...target });
  return frames;
}
export async function animateTrayFrame(root: HTMLElement | null, start: TrayFrame, target: TrayFrame, animate: boolean, isCurrent: () => boolean, onFrame: (frame: TrayFrame) => void): Promise<TrayFrame | undefined> {
  let current = { ...start, request: target.request };
  if (!isCurrent()) return;
  applyTrayFrame(root, current);
  for (const end of animate && root ? trayKeyframes(current, target) : [target]) {
    const from = current;
    const distance = Math.max(Math.abs(end.height-from.height), Math.abs(end.left-from.left), Math.abs(end.right-from.right));
    const duration = animate && root ? Math.min(300, Math.max(240, 220+distance*0.2)) : 0;
    if (duration && root && typeof root.animate === "function" && from.height === end.height) {
      // A fixed layout plus an inset mask lets the browser compositor reveal
      // panels even when React or a native response occupies the JS thread.
      const animation = root.animate([{ clipPath: clipFor(root, from) }, { clipPath: clipFor(root, end) }], { duration, easing: "cubic-bezier(.4,0,.2,1)", fill: "both" });
      animation.id = "rundev-tray-reveal";
      horizontalMotion.set(root, animation);
      const finished = await animation.finished.then(() => true, () => false);
      if (!finished || !isCurrent()) { if (horizontalMotion.get(root) === animation) captureTrayFrame(root, current); return; }
      current = end;
      applyTrayFrame(root, end); onFrame(end);
      animation.cancel(); horizontalMotion.delete(root);
      continue;
    }
    const completed = await new Promise<boolean>(resolve => {
      let began: number | undefined;
      const step = (now: number) => {
        if (!isCurrent()) { resolve(false); return; }
        began ??= now;
        const t = duration ? Math.min(1,(now-began)/duration) : 1;
        const p = t*t*(3-2*t);
        current = { left: from.left+(end.left-from.left)*p, right: from.right+(end.right-from.right)*p, height: from.height+(end.height-from.height)*p, request: target.request };
        applyTrayFrame(root,current); onFrame(current);
        if (t<1) requestAnimationFrame(step); else resolve(true);
      };
      if (!duration) step(performance.now()); else requestAnimationFrame(step);
    });
    if (!completed) return;
  }
  if (!isCurrent()) return;
  applyTrayFrame(root,target); onFrame(target);
  return target;
}
