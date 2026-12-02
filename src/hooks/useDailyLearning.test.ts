import { act, renderHook } from "@testing-library/react";
import { useDailyLearning } from "./useDailyLearning";
import { getDailyLearning } from "../services/learning";

beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
afterEach(() => vi.useRealTimers());

it("refreshes an open session at local midnight and preserves infinite practice", async () => {
  vi.setSystemTime(new Date(2026, 10, 28, 23, 59, 59));
  const view = renderHook(() => useDailyLearning(true));
  await act(async () => {});
  const old = view.result.current.session!;
  await act(async () => { await view.result.current.openPractice(undefined, "os"); });
  const practice = view.result.current.session!.practice;
  await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
  expect(view.result.current.session).toMatchObject({ date: "2026-11-29", cursor: 0, answer: null, practice });
  expect(view.result.current.session!.questionIds.every(id => !old.questionIds.includes(id))).toBe(true);
  expect(await getDailyLearning()).toEqual(view.result.current.session);
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it("resynchronizes after sleep and when an inactive tray reopens", async () => {
  vi.setSystemTime(new Date(2026, 10, 28, 23, 0));
  const view = renderHook(({ active }) => useDailyLearning(active), { initialProps: { active: true } });
  await act(async () => {});
  vi.setSystemTime(new Date(2026, 10, 29, 8, 0));
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  expect(view.result.current.session!.date).toBe("2026-11-29");
  view.rerender({ active: false });
  vi.setSystemTime(new Date(2026, 10, 30, 8, 0));
  view.rerender({ active: true });
  await act(async () => {});
  expect(view.result.current.session!.date).toBe("2026-11-30");
  view.unmount();
});
