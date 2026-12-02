import { act, renderHook } from "@testing-library/react";
import { useRunnerSpeech } from "./useRunnerSpeech";

it("keeps speech stable while open, changes on demand without repeating and refreshes on reopening", () => {
  const random = vi.spyOn(Math, "random").mockReturnValue(0);
  try {
    const { result, rerender } = renderHook(({ active }) => useRunnerSpeech(active), { initialProps: { active: true } });
    const first = result.current.speech;
    rerender({ active: true });
    expect(result.current.speech).toEqual(first);
    act(() => result.current.nextSpeech());
    const second = result.current.speech;
    expect(second.id).not.toBe(first.id);
    expect(second.text).not.toBe(first.text);
    rerender({ active: false });
    expect(result.current.speech).toEqual(second);
    rerender({ active: true });
    expect(result.current.speech.id).not.toBe(second.id);
  } finally { random.mockRestore(); }
});
