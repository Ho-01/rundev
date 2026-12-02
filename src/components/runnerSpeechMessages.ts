export const LEARNING_INVITATIONS = [
  "오늘의 개발력 체크해볼까요?",
  "오늘의 뇌 빌드 돌려볼까요?",
  "생체 컴파일러 테스트해 볼까요?",
  "인공 지능 vs 유기농 몽총이 대결?"
] as const;

export type RunnerSpeech = {
  id: string;
  kind: "learning" | "encouragement";
  tone: "warm" | "playful";
  text: string;
};

// Copy and tone live apart from the view so a future personality can supply its own catalog.
export const RUNNER_SPEECH_CATALOG: readonly RunnerSpeech[] = [
  ...LEARNING_INVITATIONS.map((text, index) => ({ id: `learning-${index}`, kind: "learning" as const, tone: "playful" as const, text })),
  { id: "progress", kind: "encouragement", tone: "warm", text: "버그를 찾는 것도 분명한 진전이에요." },
  { id: "pace", kind: "encouragement", tone: "warm", text: "천천히 해나가도 괜찮아요." },
  { id: "stuck", kind: "encouragement", tone: "warm", text: "안 풀리는 날도 있는거에요." },
  { id: "future", kind: "encouragement", tone: "warm", text: "지금의 고민이 다음의 나를 도와줄 거예요." },
  { id: "rest", kind: "encouragement", tone: "warm", text: "잠깐 쉬어 가도 돼요." },
  { id: "compiler", kind: "encouragement", tone: "playful", text: "컴파일러는 차가워도 저는 응원해요." },
];

export function chooseRunnerSpeech(previous?: RunnerSpeech, catalog = RUNNER_SPEECH_CATALOG): RunnerSpeech {
  if (catalog.length === 0) throw new Error("캐릭터 대사가 필요합니다.");
  const remaining = catalog.filter(candidate => candidate.id !== previous?.id && candidate.text !== previous?.text);
  const candidates = remaining.length ? remaining : catalog;
  return candidates[Math.floor(Math.random() * candidates.length)];
}
