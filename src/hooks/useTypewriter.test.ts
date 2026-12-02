import { act, renderHook } from "@testing-library/react";
import { SPEECH_CHARACTER_INTERVAL_MS, useTypewriter } from "./useTypewriter";

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("reveals whole Korean characters and emoji, finishes immediately and resets on a new message", () => {
  const { result, rerender, unmount } = renderHook(({ text }) => useTypewriter(text), { initialProps: { text: "한🙂글" } });
  expect(result.current.displayedText).toBe("");
  expect(result.current.complete).toBe(false);
  act(() => vi.advanceTimersByTime(SPEECH_CHARACTER_INTERVAL_MS));
  expect(result.current.displayedText).toBe("한");
  act(() => vi.advanceTimersByTime(SPEECH_CHARACTER_INTERVAL_MS));
  expect(result.current.displayedText).toBe("한🙂");
  act(() => result.current.finish());
  expect(result.current.displayedText).toBe("한🙂글");
  expect(result.current.complete).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
  rerender({ text: "다음 대사" });
  expect(result.current.displayedText).toBe("");
  act(() => vi.advanceTimersByTime(SPEECH_CHARACTER_INTERVAL_MS));
  expect(result.current.displayedText).toBe("다");
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
it("completes automatically and respects reduced motion", () => {
  const view = renderHook(() => useTypewriter("안녕"));
  act(() => vi.advanceTimersByTime(SPEECH_CHARACTER_INTERVAL_MS * 2));
  expect(view.result.current.displayedText).toBe("안녕");
  expect(view.result.current.complete).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
  view.unmount();
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));
  const reduced = renderHook(() => useTypewriter("바로 보여줘요"));
  expect(reduced.result.current.displayedText).toBe("바로 보여줘요");
  expect(reduced.result.current.complete).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});
