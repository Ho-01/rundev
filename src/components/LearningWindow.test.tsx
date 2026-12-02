import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LearningWindow } from "./LearningWindow";
import * as learningService from "../services/learning";
import { tcpQuizPages } from "./learning/tcp";

beforeEach(() => localStorage.clear());

it("locks future topics while allowing field exploration", async () => {
  await act(async () => { render(<LearningWindow />); });
  expect(screen.getByRole("radio", { name: "TCP" })).toBeChecked();
  expect(screen.queryByRole("radio", { name: "UDP" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /운영체제/ }));
  expect(screen.getByRole("button", { name: "문제 풀기 →" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /네트워크/ }));
  fireEvent.click(screen.getByRole("radio", { name: "TCP" }));
  expect(screen.getByRole("button", { name: "문제 풀기 →" })).toBeEnabled();
});

it("shows exactly one question and two choices, reveals feedback on selection, and waits for next", async () => {
  const reference = vi.spyOn(learningService, "openLearningReference").mockResolvedValue(undefined);
  try {
    await act(async () => { render(<LearningWindow />); });
    fireEvent.click(screen.getByRole("button", { name: "문제 풀기 →" }));
    for (const [i, page] of tcpQuizPages.entries()) {
      const question = page.questions[0];
      expect(screen.getAllByRole("group")).toHaveLength(1);
      expect(screen.getAllByRole("radio")).toHaveLength(2);
      expect(screen.getByRole("heading", { name: question.prompt })).toBeInTheDocument();
      if (i + 1 < tcpQuizPages.length) expect(screen.queryByText(tcpQuizPages[i + 1].questions[0].prompt)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /다음 문제/ })).not.toBeInTheDocument();
      fireEvent.click(screen.getAllByRole("radio")[question.answer]);
      const next = await screen.findByRole("button", { name: /다음 문제|학습 결과 보기/ });
      expect(screen.getByText(/정답이에요/)).toBeInTheDocument();
      expect(screen.getByText(question.example)).toBeInTheDocument();
      expect(screen.getAllByRole("radio")[question.answer]).toBeDisabled();
      expect(screen.getByRole("heading", { name: question.prompt })).toBeInTheDocument();
      if (i === 0) {
        fireEvent.click(screen.getByRole("link", { name: /RFC 9293/ }));
        expect(reference).toHaveBeenCalledWith("2.2");
        fireEvent.click(screen.getByRole("button", { name: "관련 개념 더 보기" }));
        expect(screen.getByLabelText("학습할 개념")).toHaveValue("0");
        fireEvent.click(screen.getByRole("button", { name: "더 알아보기 · 바이트 구조" }));
        expect(screen.getByRole("heading", { name: "TCP 구조 익히기" })).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "문제로 돌아가기 →" }));
        expect(screen.getAllByRole("radio")[question.answer]).toBeChecked();
      }
      expect(JSON.parse(localStorage.getItem("rundev.learning.preview.completions.v1")!)).toHaveLength(i + 1);
      fireEvent.click(screen.getByRole("button", { name: /다음 문제|학습 결과 보기/ }));
      expect(next).not.toBeInTheDocument();
    }
    expect(screen.getByText("14 / 14 정답")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "학습하기" }));
    fireEvent.click(screen.getByRole("button", { name: "문제 풀기" }));
    expect(screen.getByText("14 / 14 정답")).toBeInTheDocument();
  } finally { reference.mockRestore(); }
}, 15000);

it("allows opening an explanation without guessing and excludes it from correct answers", async () => {
  await act(async () => { render(<LearningWindow />); });
  fireEvent.click(screen.getByRole("button", { name: "문제 풀기 →" }));
  fireEvent.click(screen.getByRole("button", { name: "모르겠어요 · 설명 보기" }));
  await screen.findByText(/함께 알아봐요/);
  expect(screen.getAllByRole("radio").every(radio => !(radio as HTMLInputElement).checked)).toBe(true);
  for (let i = 1; i < tcpQuizPages.length; i++) {
    fireEvent.click(screen.getByRole("button", { name: /다음 문제/ }));
    fireEvent.click(screen.getByRole("button", { name: "모르겠어요 · 설명 보기" }));
    await screen.findByText(/함께 알아봐요/);
  }
  fireEvent.click(screen.getByRole("button", { name: "학습 결과 보기" }));
  expect(screen.getByText("0 / 14 정답")).toBeInTheDocument();
});

it("retains graded progress on navigation and remembers completion after remount", async () => {
  const view = render(<LearningWindow />);
  fireEvent.click(screen.getByRole("button", { name: "문제 풀기 →" }));
  fireEvent.click(screen.getAllByRole("radio")[0]);
  await screen.findByRole("button", { name: /다음 문제/ });
  fireEvent.click(screen.getByRole("button", { name: "주제 선택" }));
  expect(screen.getByText("1/14문항 풀이")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "이어서 풀기 →" }));
  expect(screen.getAllByRole("radio")[0]).toBeChecked();
  expect(screen.getByText(/다시 확인해 볼 개념이에요/)).toBeInTheDocument();
  view.unmount();
  render(<LearningWindow />);
  expect(await screen.findByText("1/14문항 풀이")).toBeInTheDocument();
});

it("keeps the selected answer and allows retry after saving fails without recording twice", async () => {
  const record = vi.spyOn(learningService, "recordLearningCompletions").mockRejectedValueOnce(new Error("busy")).mockResolvedValueOnce(["tcp.v2.stream.0"]);
  try {
    await act(async () => { render(<LearningWindow />); });
    fireEvent.click(screen.getByRole("button", { name: "문제 풀기 →" }));
    fireEvent.click(screen.getAllByRole("radio")[1]);
    expect(await screen.findByRole("alert")).toHaveTextContent("풀이 기록을 저장하지 못했습니다");
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 확인" })).toBeEnabled());
    expect(screen.getAllByRole("radio")[1]).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "다시 확인" }));
    await screen.findByRole("button", { name: /다음 문제/ });
    expect(record).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/정답이에요/)).toBeInTheDocument();
  } finally { record.mockRestore(); }
});
