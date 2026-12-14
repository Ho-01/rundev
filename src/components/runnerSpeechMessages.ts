export type RunnerSpeech = {
  id: string;
  tone: "warm" | "playful";
  text: string;
};

// Copy and tone live apart from the view so a future personality can supply its own catalog.
export const RUNNER_SPEECH_CATALOG: readonly RunnerSpeech[] = [
  { id: "progress", tone: "warm", text: "버그를 찾는 것도 분명한 진전이에요." },
  { id: "pace", tone: "warm", text: "천천히 해나가도 괜찮아요." },
  { id: "stuck", tone: "warm", text: "안 풀리는 날도 있는거에요." },
  { id: "future", tone: "warm", text: "지금의 고민이 다음의 나를 도와줄 거예요." },
  { id: "rest", tone: "warm", text: "잠깐 쉬어 가도 돼요." },
  { id: "compiler", tone: "playful", text: "컴파일러는 차가워도 저는 응원해요." },
];

export function chooseRunnerSpeech(previous?: RunnerSpeech, catalog = RUNNER_SPEECH_CATALOG): RunnerSpeech {
  if (catalog.length === 0) throw new Error("캐릭터 대사가 필요합니다.");
  const remaining = catalog.filter(candidate => candidate.id !== previous?.id && candidate.text !== previous?.text);
  const candidates = remaining.length ? remaining : catalog;
  return candidates[Math.floor(Math.random() * candidates.length)];
}
