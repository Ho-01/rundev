import { render, screen } from "@testing-library/react";
import { learningQuestions } from "../../domain/learning";
import { QuestionCatalogEntry } from "./QuestionCatalogEntry";

it.each([
  { completed: false, stats: [], description: "미풀이 · 정답률 기록 없음", rate: null },
  { completed: true, stats: [], description: "풀이 완료 · 정답률 기록 없음", rate: null },
  { completed: true, stats: [{ correct: 0, incorrect: 2 }], description: "풀이 완료 · 정답률 0%", rate: 0 },
  { completed: true, stats: [{ correct: 3, incorrect: 1 }], description: "풀이 완료 · 정답률 75%", rate: 75 },
  { completed: true, stats: null, description: "풀이 완료 · 정답률 확인 불가", rate: null }
])("keeps topic and distinguishes $description", ({ completed, stats, description, rate }) => {
  const question = learningQuestions[0];
  const view = render(<QuestionCatalogEntry question={question} completed={completed} statistics={stats?.map(row => ({ ...row, questionId: question.id })) ?? null} disabled={false} onOpen={() => {}} />);
  expect(screen.getByRole("button")).toHaveAccessibleDescription(description);
  expect(screen.getByRole("img", { name: description })).toBeInTheDocument();
  expect(screen.getByText(question.topic)).toBeInTheDocument();
  expect(screen.queryByText(/풀이 완료|미풀이/)).not.toBeInTheDocument();
  const ring = view.container.querySelector(".learning-question-ring-value");
  if (rate === null) {
    expect(screen.queryByText(/정답률/)).not.toBeInTheDocument();
    expect(ring).toBeNull();
    expect(view.container.querySelector(".no-record")).toBeInTheDocument();
  } else {
    expect(screen.getByText(`· 정답률 ${rate}%`)).toBeInTheDocument();
    expect(ring).toHaveAttribute("stroke-dasharray", `${rate} 100`);
  }
});
