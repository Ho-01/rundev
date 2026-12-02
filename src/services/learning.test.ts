import { learningQuestions } from "../domain/learning";
import { answerDailyLearning, getDailyLearning, nextDailyLearning, openLearningPractice, answerLearningPractice, nextLearningPractice, getLearningCompletions, getLearningStats } from "./learning";
beforeEach(() => localStorage.clear());
it("continues a catalog selection into the next field and preserves its mode on resume", async () => {
  const question = learningQuestions.find(item => item.field === "os")!;
  const daily = await getDailyLearning();
  let session = await openLearningPractice(question.id, "os");
  expect(session.practice?.catalog).toBe(true);
  session = await answerLearningPractice(question.id, -1);
  expect(await openLearningPractice()).toEqual(session);
  session = await nextLearningPractice(question.id);
  expect(session.practice).toMatchObject({ questionId: learningQuestions.find(item => item.field === "db")!.id, fieldId: "db", catalog: true, answer: null });
  expect(session.questionIds).toEqual(daily.questionIds);
  expect(session.cursor).toBe(daily.cursor);
  expect(await getLearningStats()).toEqual([]);
  const infinite = await openLearningPractice(undefined, "db");
  expect(infinite.practice?.catalog).toBeUndefined();
});
it("moves to the next field for catalog review even after every question has been completed", async () => {
  localStorage.setItem("rundev.learning.preview.completions.v1", JSON.stringify(learningQuestions.map(q => q.id)));
  const question = learningQuestions.find(q => q.field === "db")!;
  await openLearningPractice(question.id, "db");
  await answerLearningPractice(question.id, -1);
  const session = await nextLearningPractice(question.id);
  expect(session.practice?.questionId).toBe(learningQuestions.find(q => q.field === "algo")!.id);
});
it("keeps infinite practice within its saved field and rejects mismatched selections", async () => {
  let current = await openLearningPractice(undefined, "os");
  const id = current.practice!.questionId;
  for (let i = 0; i < 4; i++) {
    current = await answerLearningPractice(id, -1);
    expect(await openLearningPractice()).toEqual(current);
    current = await nextLearningPractice(id);
    expect(current.practice).toEqual({ questionId: id, answer: null, fieldId: "os" });
  }
  await expect(openLearningPractice("tcp.v2.stream.0", "os")).rejects.toThrow();
  await expect(openLearningPractice(undefined, "unknown")).rejects.toThrow();
  expect(await getDailyLearning()).toEqual(current);
  expect((await openLearningPractice(undefined, "all")).practice?.fieldId).toBeUndefined();
});
it("counts correct and incorrect attempts once and leaves unknown answers out of accuracy", async () => {
  const question = learningQuestions.find(item => item.id === "cs.v1.os.threads")!;
  await openLearningPractice(question.id);
  await answerLearningPractice(question.id, question.answer as 0 | 1);
  await answerLearningPractice(question.id, (1 - question.answer) as 0 | 1);
  await openLearningPractice(question.id);
  await answerLearningPractice(question.id, (1 - question.answer) as 0 | 1);
  await openLearningPractice(question.id);
  await answerLearningPractice(question.id, -1);
  expect(await getLearningStats()).toEqual([{ questionId: question.id, correct: 1, incorrect: 1 }]);
  expect((await getDailyLearning()).practice?.answer).toBe(-1);
});
it("continues beyond three, resumes practice and revisits any catalog question without resetting daily completion", async () => {
  let daily = await getDailyLearning();
  for (let i = 0; i < 3; i++) daily = await nextDailyLearning(await answerDailyLearning(daily, -1));
  let session = await openLearningPractice();
  expect(daily.questionIds).not.toContain(session.practice!.questionId);
  await expect(nextLearningPractice(session.practice!.questionId)).rejects.toThrow();
  for (let i = 0; i < learningQuestions.length + 2; i++) {
    session = await answerLearningPractice(session.practice!.questionId, -1);
    expect((await openLearningPractice()).practice).toEqual(session.practice);
    session = await nextLearningPractice(session.practice!.questionId);
  }
  expect(session.cursor).toBe(3);
  expect(session.completedDate).toBe(daily.completedDate);
  expect(await getLearningCompletions()).toHaveLength(learningQuestions.length);
  session = await openLearningPractice(daily.questionIds[0]);
  expect(session.practice).toEqual({ questionId: daily.questionIds[0], answer: null, catalog: true });
  expect((await getDailyLearning()).practice).toEqual(session.practice);
  await expect(openLearningPractice("unknown")).rejects.toThrow();
});
it("keeps a fixed three-question bundle, current answer and cursor across reloads", async () => {
  const initial = await getDailyLearning();
  expect(initial.questionIds).toHaveLength(3);
  expect(new Set(initial.questionIds).size).toBe(3);
  const answered = await answerDailyLearning(initial, -1);
  expect((await getDailyLearning()).answer).toBe(-1);
  expect(await answerDailyLearning(initial, 0)).toEqual(answered);
  const moved = await nextDailyLearning(answered);
  expect(moved.cursor).toBe(1);
  expect(moved.answer).toBeNull();
  expect(await nextDailyLearning(answered)).toEqual(moved);
  expect(await getDailyLearning()).toEqual(moved);
});
it("renews unfinished and completed bundles and avoids yesterday’s questions", async () => {
  const initial = await getDailyLearning();
  localStorage.setItem("rundev.learning.preview.daily.v1", JSON.stringify({ ...initial, date: "2000-01-01", cursor: 1 }));
  expect((await getDailyLearning()).cursor).toBe(0);
  expect((await getDailyLearning()).date).not.toBe("2000-01-01");
  localStorage.setItem("rundev.learning.preview.daily.v1", JSON.stringify({ ...initial, date: "2000-01-01", cursor: 3 }));
  localStorage.setItem("rundev.learning.preview.completions.v1", JSON.stringify(initial.questionIds));
  const fresh = await getDailyLearning();
  expect(fresh.cursor).toBe(0);
  expect(fresh.date).not.toBe("2000-01-01");
  expect(fresh.questionIds.every(id => !initial.questionIds.includes(id))).toBe(true);
});
it("does not skip unanswered questions or apply stale answers", async () => {
  const session = await getDailyLearning();
  await expect(nextDailyLearning(session)).rejects.toThrow();
  const answered = await answerDailyLearning(session, 0);
  const moved = await nextDailyLearning(answered);
  await expect(answerDailyLearning(session, 1)).rejects.toThrow();
  expect(await getDailyLearning()).toEqual(moved);
});
it("finishes after three and keeps the completed daily bundle on repeated visits", async () => {
  let session = await getDailyLearning();
  for (let i = 0; i < 3; i++) {
    session = await answerDailyLearning(session, -1);
    session = await nextDailyLearning(session);
  }
  expect(session.cursor).toBe(3);
  expect(await getDailyLearning()).toEqual(session);
});
it("replaces unfinished bundles at midnight while preserving practice, completions and accuracy", async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026, 10, 28, 23, 58));
    let session = await getDailyLearning();
    session = await nextDailyLearning(await answerDailyLearning(session, 0));
    session = await openLearningPractice(undefined, "os");
    const stats = await getLearningStats();
    const completed = await getLearningCompletions();
    vi.setSystemTime(new Date(2026, 10, 29, 0, 0));
    await expect(answerDailyLearning(session, 1)).rejects.toThrow();
    await expect(nextDailyLearning(session)).rejects.toThrow();
    const fresh = await getDailyLearning();
    expect(fresh).toMatchObject({ date: "2026-11-29", cursor: 0, answer: null, practice: session.practice });
    expect(fresh.questionIds.every(id => !session.questionIds.includes(id))).toBe(true);
    expect(await getLearningStats()).toEqual(stats);
    expect(await getLearningCompletions()).toEqual(completed);
    expect(await getDailyLearning()).toEqual(fresh);
    vi.setSystemTime(new Date(2026, 10, 28, 23, 0));
    expect(await getDailyLearning()).toEqual(fresh);
  } finally { vi.useRealTimers(); }
});
