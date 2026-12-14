import { act, fireEvent, render, screen } from "@testing-library/react";
import { RunnerSpeech } from "./RunnerSpeech";
import { SPEECH_CHARACTER_INTERVAL_MS } from "../hooks/useTypewriter";
import type { RunnerSpeech as Speech } from "./runnerSpeechMessages";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
it("clicks finish the current speech first and advance only once it is complete", () => {
  const onNext = vi.fn(), onClose = vi.fn();
  const speech: Speech = { id: "support", tone: "warm", text: "버그를 찾는 것도 분명한 진전이에요." };
  const props = { speech, onNext, onClose };
  const view = render(<RunnerSpeech {...props} />);
  const visible = () => view.container.querySelector(".runner-speech-message-text")!.textContent;
  expect(visible()).toBe("");
  act(() => vi.advanceTimersByTime(SPEECH_CHARACTER_INTERVAL_MS));
  expect(visible()).toBe("버");
  fireEvent.click(screen.getByRole("button", { name: "대사 끝까지 보기" }));
  expect(visible()).toBe(speech.text);
  expect(onNext).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "다른 한마디 듣기" }));
  expect(onNext).toHaveBeenCalledOnce();
  expect(screen.queryByText(/눌러서.*한마디/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "말풍선 닫기" }));
  expect(onClose).toHaveBeenCalledOnce();
});
