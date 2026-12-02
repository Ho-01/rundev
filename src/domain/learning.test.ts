import { fieldById, learningFields, learningQuestions, learningTerms, termById, questionById, selectDailyQuestions } from "./learning";
import { completionId, tcpQuizPages } from "../components/learning/tcp";

it("provides a sourced OX question for every field and retains every existing TCP fact", () => {
  expect(new Set(learningQuestions.map(question => question.id)).size).toBe(learningQuestions.length);
  for (const field of learningFields) {
    expect(learningQuestions.some(question => question.field === field.id)).toBe(true);
    expect(learningTerms.some(term => term.field === field.id)).toBe(true);
  }
  for (const question of learningQuestions) {
    expect(fieldById.has(question.field)).toBe(true);
    expect([0, 1]).toContain(question.answer);
    for (const text of [question.title, question.prompt, question.explanation, question.example, question.source.title]) expect(text.trim().length).toBeGreaterThan(0);
    expect(new URL(question.source.url).protocol).toBe("https:");
    expect(question.termIds.length).toBeGreaterThan(0);
    expect(question.termIds.every(id => termById.has(id))).toBe(true);
  }
  expect(new Set(learningTerms.map(term => term.id)).size).toBe(learningTerms.length);
  for (const term of learningTerms) {
    expect(fieldById.has(term.field)).toBe(true);
    expect(term.definition.trim()).not.toBe("");
    expect(new URL(term.source.url).protocol).toBe("https:");
  }
  for (const page of tcpQuizPages) expect(questionById.get(completionId(page, 0))).toMatchObject({
    prompt: page.questions[0].prompt, answer: page.questions[0].answer,
    explanation: page.questions[0].explanation, example: page.questions[0].example
  });
});

it("prioritizes unseen questions across fields and reviews three distinct fields when all are complete", () => {
  const fresh = selectDailyQuestions([], 0);
  expect(new Set(fresh.map(id => questionById.get(id)!.field)).size).toBe(3);
  const partly = selectDailyQuestions(fresh, 7);
  expect(partly.every(id => !fresh.includes(id))).toBe(true);
  const review = selectDailyQuestions(learningQuestions.map(question => question.id), 16);
  expect(new Set(review.map(id => questionById.get(id)!.field)).size).toBe(3);
  const onlyNetworkUnseen = learningQuestions.filter(question => question.field !== "network").map(question => question.id);
  expect(selectDailyQuestions(onlyNetworkUnseen, 0).every(id => questionById.get(id)!.field === "network")).toBe(true);
});
