import type { QuestionStats } from "../../services/learning";

export function PersonalAccuracy({ questionId, statistics }: { questionId: string; statistics: QuestionStats[] | null }) {
  const stats = statistics?.find(row => row.questionId === questionId);
  const correct = stats?.correct ?? 0, incorrect = stats?.incorrect ?? 0;
  const total = correct + incorrect;
  return <span className="learning-personal-accuracy" title="직접 고른 O/X만 집계해요. 모르겠어요는 제외해요.">
    {statistics === null ? "내 정답률 확인 불가" : total === 0 ? "내 정답률 아직 없음" : `내 정답률 ${Math.round(correct / total * 100)}% · 정답 ${correct} / 오답 ${incorrect}`}
  </span>;
}
