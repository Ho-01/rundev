import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CharacterThrowState } from "../services/characterWindow";
import { CharacterWindow } from "./CharacterWindow";

const bridge = vi.hoisted(() => ({ apply: null as null | ((state: CharacterThrowState) => void) }));
vi.mock("../services/characterWindow", async original => ({
  ...await original<typeof import("../services/characterWindow")>(),
  getCharacterWindowState: async () => ({ visible:true, followPointer:false, roaming:false, moving:false, direction:1, size:48 }),
  subscribeCharacterWindowState: async () => () => {},
  subscribeCharacterThrow: async (callback: (state: CharacterThrowState) => void) => { bridge.apply = callback; return () => { bridge.apply = null; }; },
}));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches:false }));
  Object.defineProperty(Image.prototype, "decode", { configurable:true, value:vi.fn().mockResolvedValue(undefined) });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); delete (Image.prototype as unknown as Record<string, unknown>).decode; delete (HTMLElement.prototype as unknown as Record<string, unknown>).animate; });

it("increases held rotation and keeps the same animation and angle when flight starts", async () => {
  const animation = { id:"", playbackRate:0, currentTime:245, cancel:vi.fn(), updatePlaybackRate:vi.fn() };
  const animate = vi.fn(() => animation);
  vi.stubGlobal("Animation", class {});
  Object.defineProperty(HTMLElement.prototype, "animate", { configurable:true, value:animate });
  const view = render(<CharacterWindow />);
  await waitFor(() => expect(bridge.apply).toBeTypeOf("function"));
  await act(async () => { bridge.apply!({ flying:false, charging:true, spinRate:-1.2, impacts:0 }); });
  await waitFor(() => expect(animate).toHaveBeenCalledOnce());
  expect(screen.getByAltText("RunDev 캐릭터")).toHaveAttribute("src", expect.stringContaining("grabbed"));
  expect(animation.playbackRate).toBe(-1.2);
  expect(animation.currentTime).toBeGreaterThan(1_000_000);
  animation.currentTime = 700_000_245;
  await act(async () => { bridge.apply!({ flying:false, charging:true, spinRate:-4.5, impacts:0 }); });
  expect(animation.updatePlaybackRate).toHaveBeenLastCalledWith(-4.5);
  await act(async () => { bridge.apply!({ flying:true, charging:false, spinRate:-4.5, impacts:0 }); });
  expect(animate).toHaveBeenCalledOnce();
  expect(screen.getByAltText("RunDev 캐릭터")).toHaveAttribute("src", expect.stringContaining("flight"));
  expect(animation.currentTime).toBe(700_000_245);
  expect(animation.cancel).not.toHaveBeenCalled();
  await act(async () => { bridge.apply!({ flying:false, charging:false, spinRate:0, impacts:0 }); });
  expect(animation.cancel).toHaveBeenCalledOnce();
  view.unmount();
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).animate;
});

it("keeps charging static when reduced motion is enabled", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches:true }));
  const animate = vi.fn();
  Object.defineProperty(HTMLElement.prototype, "animate", { configurable:true, value:animate });
  const view = render(<CharacterWindow />);
  await waitFor(() => expect(bridge.apply).toBeTypeOf("function"));
  await act(async () => { bridge.apply!({ flying:false, charging:true, spinRate:5, impacts:0 }); });
  expect(animate).not.toHaveBeenCalled();
  view.unmount();
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).animate;
});
