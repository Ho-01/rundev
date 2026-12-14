import { animateTrayFrame, trayKeyframes } from "./trayLayoutStyle";
import type { TrayFrame } from "../services/trayPanels";

const compact: TrayFrame = { left: 0, right: 0, height: 176, request: 1 };
const expanded: TrayFrame = { left: 172, right: 172, height: 480, request: 2 };
afterEach(() => vi.useRealTimers());
it("grows before revealing and closes before shrinking within one fixed canvas", () => {
  expect(trayKeyframes(compact, expanded).map(f => [f.left, f.right, f.height])).toEqual([[0,0,480],[172,172,480]]);
  expect(trayKeyframes(expanded, compact).map(f => [f.left, f.right, f.height])).toEqual([[0,0,480],[0,0,176]]);
});
it("cancels interrupted browser animation without a late write over the next animation", async () => {
  vi.useFakeTimers();
  const root = document.createElement("main");
  let current = true;
  let midway = compact;
  const old = animateTrayFrame(root, compact, expanded, true, () => current, f => { midway = f; });
  await vi.advanceTimersByTimeAsync(120);
  expect(midway.height).toBeGreaterThan(176);
  expect(midway.height).toBeLessThan(480);
  current = false;
  const next = animateTrayFrame(root, midway, compact, true, () => true, () => {});
  await vi.advanceTimersByTimeAsync(800);
  expect(await old).toBeUndefined();
  expect(await next).toEqual(compact);
  expect(root.style.getPropertyValue("--panel-left-width")).toBe("0px");
  expect(root.style.getPropertyValue("--tray-height")).toBe("176px");
});
