import { Check, ChevronRight, CircleDashed } from "lucide-react";
import type { LearningQuestion } from "../../domain/learning";
import type { QuestionStats } from "../../services/learning";

type Props = { question: LearningQuestion; completed: boolean; statistics: QuestionStats[] | null; disabled: boolean; onOpen: () => void };

export function QuestionCatalogEntry({ question, completed, statistics, disabled, onOpen }: Props) {
  const stats = statistics?.find(row => row.questionId === question.id);
  const total = (stats?.correct ?? 0) + (stats?.incorrect ?? 0);
  const rate = total > 0 ? Math.round(stats!.correct / total * 100) : null;
  const status = completed ? "풀이 완료" : "미풀이";
  const accuracy = statistics === null ? "정답률 확인 불가" : rate === null ? "정답률 기록 없음" : `정답률 ${rate}%`;
  return <button type="button" disabled={disabled} onClick={onOpen} aria-label={`문제 풀기: ${question.title}`} aria-description={`${status} · ${accuracy}`}>
    <span className={`learning-question-status${rate === null ? " no-record" : ""}`} role="img" aria-label={`${status} · ${accuracy}`}>
      <svg className="learning-question-ring" viewBox="0 0 34 34" aria-hidden="true">
        <circle className="learning-question-ring-track" cx="17" cy="17" r="14" pathLength="100" />
        {rate !== null && <circle className="learning-question-ring-value" cx="17" cy="17" r="14" pathLength="100" strokeDasharray={`${rate} 100`} />}
      </svg>
      {completed ? <Check size={15} aria-hidden="true" /> : <CircleDashed size={14} className="learning-question-unseen" aria-hidden="true" />}
    </span>
    <span className="learning-question-copy"><b>{question.title}</b><span className="learning-question-meta"><span>{question.topic}</span>{rate !== null && <span className="learning-question-accuracy"> · 정답률 {rate}%</span>}</span></span>
    <ChevronRight size={13} aria-hidden="true" />
  </button>;
}
