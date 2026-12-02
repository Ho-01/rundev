import { learningQuestions, questionById, selectDailyQuestions, selectNextCatalogQuestion, termById } from "../domain/learning";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

export type DailyLearningSession = {
  date: string;
  questionIds: string[];
  cursor: number;
  answer: -1 | 0 | 1 | null;
  completedDate?: string | null;
  practice?: LearningPractice | null;
};
export type LearningPractice = { questionId: string; answer: -1 | 0 | 1 | null; fieldId?: string | null; catalog?: boolean };
export type QuestionStats = { questionId: string; correct: number; incorrect: number };
const PREVIEW_STATS_KEY = "rundev.learning.preview.stats.v1";
export async function getLearningStats(): Promise<QuestionStats[]> {
  if (isNative()) return invoke<QuestionStats[]>("get_learning_stats");
  return JSON.parse(localStorage.getItem(PREVIEW_STATS_KEY) ?? "[]");
}
async function recordPreviewAnswer(questionId: string, answer: -1 | 0 | 1) {
  if (answer === -1) return;
  const question = questionById.get(questionId);
  if (!question) throw new Error("등록되지 않은 학습 문항입니다.");
  const rows = await getLearningStats();
  const stats = rows.find(row => row.questionId === questionId) ?? { questionId, correct: 0, incorrect: 0 };
  if (answer === question.answer) stats.correct += 1; else stats.incorrect += 1;
  localStorage.setItem(PREVIEW_STATS_KEY, JSON.stringify([...rows.filter(row => row.questionId !== questionId), stats]));
}
const PREVIEW_COMPLETIONS_KEY = "rundev.learning.preview.completions.v1";
const PREVIEW_DAILY_KEY = "rundev.learning.preview.daily.v1";
const isNative = () => "__TAURI_INTERNALS__" in window;

export async function getLearningCompletions(): Promise<string[]> {
  if (isNative()) return invoke<string[]>("get_learning_completions");
  const stored: unknown = JSON.parse(localStorage.getItem(PREVIEW_COMPLETIONS_KEY) || "[]");
  return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [];
}
export async function recordLearningCompletions(questionIds: string[]): Promise<string[]> {
  if (isNative()) return invoke<string[]>("record_learning_completions", { questionIds });
  const completed = [...new Set([...await getLearningCompletions(), ...questionIds])];
  localStorage.setItem(PREVIEW_COMPLETIONS_KEY, JSON.stringify(completed));
  return completed;
}
const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};
function savePreview(session: DailyLearningSession) {
  localStorage.setItem(PREVIEW_DAILY_KEY, JSON.stringify(session));
  return session;
}
export async function getDailyLearning(): Promise<DailyLearningSession> {
  if (isNative()) return invoke<DailyLearningSession>("get_daily_learning");
  const allIds = learningQuestions.map(question => question.id);
  const today = localDate();
  const stored: DailyLearningSession | null = JSON.parse(localStorage.getItem(PREVIEW_DAILY_KEY) || "null");
  if (stored && stored.questionIds.length === 3 && stored.questionIds.every(id => allIds.includes(id)) && stored.cursor >= 0 && stored.cursor <= 3 && [null, -1, 0, 1].includes(stored.answer)) {
    if (stored.date >= today) return stored;
  }
  const done = await getLearningCompletions();

  const dateDay = Math.floor(Date.UTC(...[Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10))] as [number, number, number]) / 86400000);
  const offset = ((dateDay - Date.UTC(2026, 0, 1) / 86400000) % allIds.length + allIds.length) % allIds.length;
  const ids = selectDailyQuestions(done, offset, 3, stored?.questionIds);
  return savePreview({ date: today, questionIds: ids, cursor: 0, answer: null, practice: stored?.practice ?? null });
}
export async function answerDailyLearning(session: DailyLearningSession, answer: -1 | 0 | 1): Promise<DailyLearningSession> {
  const questionId = session.questionIds[session.cursor];
  if (isNative()) return invoke<DailyLearningSession>("answer_daily_learning", { date: session.date, questionId, answer });
  const current = await getDailyLearning();
  if (current.date !== session.date || current.questionIds[current.cursor] !== questionId || !questionId) throw new Error("학습 진행을 다시 불러와 주세요.");
  if (current.answer !== null) return current;
  await recordPreviewAnswer(questionId, answer);
  await recordLearningCompletions([questionId]);
  return savePreview({ ...current, answer });
}
export async function nextDailyLearning(session: DailyLearningSession): Promise<DailyLearningSession> {
  const questionId = session.questionIds[session.cursor];
  if (isNative()) return invoke<DailyLearningSession>("next_daily_learning", { date: session.date, questionId });
  const current = await getDailyLearning();
  if (current.date !== session.date || !questionId) throw new Error("학습 진행을 다시 불러와 주세요.");
  if (current.cursor > 0 && current.questionIds[current.cursor - 1] === questionId) return current;
  if (current.questionIds[current.cursor] !== questionId || current.answer === null) throw new Error("현재 문제의 설명을 먼저 확인해 주세요.");
  return savePreview({ ...current, cursor: current.cursor + 1, answer: null, completedDate: current.cursor + 1 === current.questionIds.length ? localDate() : null });
}

async function choosePracticeQuestion(after?: string, fieldId?: string | null): Promise<string> {
  const ids = learningQuestions.filter(question => !fieldId || fieldId === "all" || question.field === fieldId).map(question => question.id);
  if (!ids.length) throw new Error("해당 분야의 문항이 없습니다.");
  const done = await getLearningCompletions();
  return ids.find(id => !done.includes(id)) ?? ids[(ids.indexOf(after ?? "") + 1) % ids.length];
}
export async function openLearningPractice(questionId?: string, fieldId?: string): Promise<DailyLearningSession> {
  if (isNative()) return invoke<DailyLearningSession>("open_learning_practice", { questionId: questionId ?? null, fieldId: fieldId ?? null });
  const current = await getDailyLearning();
  const scope = fieldId === "all" ? undefined : fieldId;
  if (scope && !learningQuestions.some(question => question.field === scope)) throw new Error("등록되지 않은 학습 분야입니다.");
  if (questionId && scope && questionById.get(questionId)?.field !== scope) throw new Error("선택한 분야의 문항이 아닙니다.");
  if (!questionId && current.practice && (fieldId === undefined || ((current.practice.fieldId ?? undefined) === scope && !current.practice.catalog))) return current;
  if (questionId && !questionById.has(questionId)) throw new Error("등록되지 않은 학습 문항입니다.");
  return savePreview({ ...current, practice: { questionId: questionId ?? await choosePracticeQuestion(undefined, scope), answer: null, ...(scope ? { fieldId: scope } : {}), ...(questionId ? { catalog: true } : {}) } });
}
export async function answerLearningPractice(questionId: string, answer: -1 | 0 | 1): Promise<DailyLearningSession> {
  if (isNative()) return invoke<DailyLearningSession>("answer_learning_practice", { questionId, answer });
  const current = await getDailyLearning();
  if (!current.practice || current.practice.questionId !== questionId) throw new Error("추가 학습을 다시 불러와 주세요.");
  if (current.practice.answer !== null) return current;
  await recordPreviewAnswer(questionId, answer);
  await recordLearningCompletions([questionId]);
  return savePreview({ ...current, practice: { ...current.practice, questionId, answer } });
}
export async function nextLearningPractice(questionId: string): Promise<DailyLearningSession> {
  if (isNative()) return invoke<DailyLearningSession>("next_learning_practice", { questionId });
  const current = await getDailyLearning();
  if (!current.practice || current.practice.questionId !== questionId || current.practice.answer === null) throw new Error("현재 문제의 설명을 먼저 확인해 주세요.");
  const nextId = current.practice.catalog ? selectNextCatalogQuestion(await getLearningCompletions(), questionId) : await choosePracticeQuestion(questionId, current.practice.fieldId);
  return savePreview({ ...current, practice: { ...current.practice, questionId: nextId, answer: null, ...(current.practice.catalog ? { fieldId: questionById.get(nextId)!.field } : {}) } });
}

export async function openLearning() {
  if (isNative()) return invoke<void>("open_learning");
  window.dispatchEvent(new Event("rundev-open-learning"));
}
export async function subscribeLearningRequests(onOpen: () => void): Promise<() => void> {
  if (!isNative()) {
    window.addEventListener("rundev-open-learning", onOpen);
    return () => window.removeEventListener("rundev-open-learning", onOpen);
  }
  const consume = async () => { if (await invoke<boolean>("take_learning_request")) onOpen(); };
  const unlisten = await listen("rundev-open-learning", () => { void consume(); });
  try { await consume(); } catch (error) { unlisten(); throw error; }
  return unlisten;
}
// Retained for the optional reference components; no standalone view is created.
export async function closeLearning() { window.dispatchEvent(new Event("rundev-learning-home")); }
export async function minimizeLearning() { return closeLearning(); }
export async function dragLearning() { if (isNative()) await getCurrentWindow().startDragging(); }
export async function openLearningReference(section: string) {
  if (isNative()) return invoke<void>("open_learning_reference", { section });
  window.open(questionById.get(section)?.source.url ?? termById.get(section)?.source.url ?? `https://www.rfc-editor.org/rfc/rfc9293.html#section-${section}`, "_blank", "noopener,noreferrer");
}
