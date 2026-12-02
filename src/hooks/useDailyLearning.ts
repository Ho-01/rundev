import { useCallback, useEffect, useRef, useState } from "react";
import { answerDailyLearning, answerLearningPractice, getDailyLearning, getLearningCompletions, getLearningStats, type QuestionStats, nextDailyLearning, nextLearningPractice, openLearningPractice, type DailyLearningSession } from "../services/learning";

export function useDailyLearning(active: boolean) {
  const [session, setSession] = useState<DailyLearningSession | null>(null);
  const [completions, setCompletions] = useState<string[]>([]);
  const [statistics, setStatistics] = useState<QuestionStats[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const generation = useRef(0);
  const pendingRefresh = useRef(false);
  const refresh = useCallback(async () => {
    if (lock.current) { pendingRefresh.current = true; return; }
    pendingRefresh.current = false;
    const request = ++generation.current;
    try {
      const [value, completed, stats] = await Promise.all([getDailyLearning(), getLearningCompletions(), getLearningStats().catch(() => null)]);
      if (request === generation.current) { setSession(value); setCompletions(completed); setStatistics(stats); setError(null); }
    } catch {
      if (request === generation.current) setError("학습을 불러오지 못했어요. 다시 시도해 주세요.");
    }
  }, []);
  useEffect(() => { if (active) void refresh(); }, [active, refresh]);
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      clearTimeout(timer);
      const now = new Date();
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 50);
      timer = setTimeout(() => { void refresh(); schedule(); }, midnight.getTime() - now.getTime());
    };
    const resume = () => { if (document.visibilityState !== "hidden") { void refresh(); schedule(); } };
    schedule();
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    return () => { clearTimeout(timer); window.removeEventListener("focus", resume); document.removeEventListener("visibilitychange", resume); };
  }, [active, refresh]);
  useEffect(() => () => { generation.current += 1; }, []);
  async function change(action: () => Promise<DailyLearningSession>, completedId?: string) {
    if (lock.current) return false;
    lock.current = true;
    generation.current += 1;
    setBusy(true); setError(null);
    try {
      setSession(await action());
      if (completedId) {
        setCompletions(previous => [...new Set([...previous, completedId])]);
        setStatistics(await getLearningStats().catch(() => null));
      }
      return true;
    } catch {
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      if (session && session.date < today) pendingRefresh.current = true;
      setError("진행을 저장하지 못했어요. 같은 동작을 다시 눌러 주세요."); return false;
    }
    finally { lock.current = false; setBusy(false); if (pendingRefresh.current) void refresh(); }
  }
  return {
    session, completions, statistics, error, busy, refresh,
    answer: (choice: -1 | 0 | 1) => session ? change(() => answerDailyLearning(session, choice), session.questionIds[session.cursor]) : Promise.resolve(false),
    next: () => session ? change(() => nextDailyLearning(session)) : Promise.resolve(false),
    openPractice: (questionId?: string, fieldId?: string) => change(() => openLearningPractice(questionId, fieldId)),
    answerPractice: (choice: -1 | 0 | 1) => session?.practice ? change(() => answerLearningPractice(session.practice!.questionId, choice), session.practice.questionId) : Promise.resolve(false),
    nextPractice: () => session?.practice ? change(() => nextLearningPractice(session.practice!.questionId)) : Promise.resolve(false)
  };
}
export type DailyLearningState = ReturnType<typeof useDailyLearning>;
