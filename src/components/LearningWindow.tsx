import { useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpen, LockKeyhole, Minus, X } from "lucide-react";
import { closeLearning, dragLearning, getLearningCompletions, minimizeLearning, openLearningReference, recordLearningCompletions } from "../services/learning";
import { canStudy, learningFields } from "./learning/catalog";
import { completionId, tcpExercises as tcpGroups, tcpQuizPages as tcpExercises } from "./learning/tcp";
import "./learning/learning.css";
import { TcpStudy, type TcpFieldId } from "./learning/TcpStudy";
import { TcpConceptStudy } from "./learning/TcpConceptStudy";

type Attempt = { answers: number[] };

export function LearningWindow() {
  const [field, setField] = useState("network");
  const [topic, setTopic] = useState<string | null>("TCP");
  const [screen, setScreen] = useState<"pick" | "study" | "quiz" | "results">("pick");
  const [studyField, setStudyField] = useState<TcpFieldId>("seq");
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [graded, setGraded] = useState(false);
  const [studyKind, setStudyKind] = useState<"concept" | "bytes">("concept");
  const [conceptIndex, setConceptIndex] = useState(0);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const content = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const activeField = learningFields.find(f => f.id === field)!;
  const exercise = tcpExercises[index];
  useEffect(() => { content.current?.scrollTo?.(0, 0); heading.current?.focus(); }, [screen, index]);
  useEffect(() => {
    let cancelled = false;
    void getLearningCompletions().then(ids => { if (!cancelled) setCompleted(previous => [...new Set([...previous, ...ids])]); })
      .catch(() => { if (!cancelled) setError("풀이 기록을 불러오지 못했습니다. 창을 다시 열어 주세요."); });
    return () => { cancelled = true; };
  }, []);

  function start() {
    if (!topic || !canStudy(field, topic)) return;
    if (screen === "results" || (screen === "study" && !hasSession && attempts.length === tcpExercises.length)) { setScreen("results"); return; }
    if (hasSession) { setScreen("quiz"); return; }
    restart();
  }
  function restart() { setAttempts([]); setIndex(0); resetQuestion(); setHasSession(true); setScreen("quiz"); }
  function resetQuestion() { setAnswers([]); setGraded(false); }
  async function advance(selectedAnswers = answers) {
    if (saving) return;
    if (!graded) {
      if (!exercise.questions.every((_, i) => Number.isInteger(selectedAnswers[i]))) return;
      setAnswers(selectedAnswers); setSaving(true); setError(null);
      try {
        const ids = await recordLearningCompletions(exercise.questions.map((_, i) => completionId(exercise, i)));
        setCompleted(previous => [...new Set([...previous, ...ids])]);
        setAttempts(previous => [...previous, { answers: [...selectedAnswers] }]);
        setGraded(true);
      } catch { setError("풀이 기록을 저장하지 못했습니다. 다시 확인을 눌러 주세요."); }
      finally { setSaving(false); }
    } else if (index === tcpExercises.length - 1) { setHasSession(false); setScreen("results"); }
    else { setIndex(index + 1); resetQuestion(); }
  }
  const correct = attempts.reduce((total, attempt, i) => total + tcpExercises[i].questions.filter((q, j) => q.answer === attempt.answers[j]).length, 0);
  const questionCount = tcpExercises.reduce((n, e) => n + e.questions.length, 0);
  const completedCount = tcpExercises.reduce((n, e) => n + e.questions.filter((_, i) => completed.includes(completionId(e, i))).length, 0);
  const exerciseCompleted = exercise.questions.every((_, i) => completed.includes(completionId(exercise, i)));

  function feedback(questionIndex: number) {
    const q = exercise.questions[questionIndex];
    return <div className="learning-feedback" role="status"><strong className={answers[questionIndex] === -1 || answers[questionIndex] === q.answer ? "" : "incorrect"}>{answers[questionIndex] === -1 ? "함께 알아봐요" : answers[questionIndex] === q.answer ? "정답이에요" : "다시 확인해 볼 개념이에요"} · 정답 {q.answer === 0 ? "O" : "X"}</strong><p>{q.explanation}</p><div className="learning-example"><b>예를 들면</b><p>{q.example}</p></div><a href={`https://www.rfc-editor.org/rfc/rfc9293.html#section-${q.section}`} target="_blank" rel="noopener noreferrer" onClick={event => { event.preventDefault(); void openLearningReference(q.section).catch(() => setError("RFC 근거를 열지 못했습니다. 다시 시도해 주세요.")); }}>근거: RFC 9293 §{q.section}</a></div>;
  }

  return <div className={`learning-window learning-screen-${screen}`}>
    <header className="learning-header" onMouseDown={event => {
      if (event.button === 0 && !(event.target as HTMLElement).closest("button")) void dragLearning().catch(() => setError("창을 이동하지 못했습니다."));
    }}><strong><BookOpen size={15} /> RunDev <span>/ Learning</span></strong>{screen !== "pick" && <nav className="learning-modes" aria-label="TCP 모드"><button disabled={saving} aria-pressed={screen === "study"} onClick={() => { setStudyKind("concept"); setConceptIndex(index); setScreen("study"); }}>학습하기</button><button disabled={saving} aria-pressed={screen === "quiz" || screen === "results"} onClick={start}>문제 풀기</button></nav>}<div className="learning-window-controls"><button type="button" aria-label="Learning 최소화" onClick={() => void minimizeLearning().catch(() => setError("창을 최소화하지 못했습니다."))}><Minus size={15} /></button><button type="button" aria-label="Learning 닫기" onClick={() => void closeLearning().catch(() => setError("창을 닫지 못했습니다. 다시 시도해 주세요."))}><X size={16} /></button></div></header>
    {error && <div className="learning-error" role="alert">{error}</div>}
    <main ref={content} className="learning-content">
      {screen === "pick" ? <>
        <h1 ref={heading} tabIndex={-1}>어떤 주제를 풀어볼까요?</h1><p className="learning-intro">한 번에 한 주제씩 집중해 보세요.</p>
        <div className="learning-hierarchy">
          <section className="learning-fields" aria-label="학습 분야"><h2>분야</h2>{learningFields.map(f => {
            const Icon = f.icon;
            return <button type="button" key={f.id} aria-pressed={field === f.id} className="learning-field" onClick={() => { if (field !== f.id) { setField(f.id); setTopic(null); } }}><Icon size={17} /><span><b>{f.name}</b><small>{f.description}</small></span></button>;
          })}</section>
          <section className="learning-topics" aria-label="세부 주제"><h2>주제 <small>{activeField.name}</small></h2><div role="radiogroup" aria-label="학습 주제 하나 선택">{activeField.topics.map(t => {
            const Icon = t.icon, enabled = canStudy(field, t.name);
            return <label key={t.name} className={`learning-topic ${enabled ? "" : "locked"}`}><Icon size={16} /><span><b>{t.name}</b>{enabled && completedCount > 0 && <em className="learning-completed">{completedCount === questionCount ? "전체 풀이 완료" : `${completedCount}/${questionCount}문항 풀이`}</em>}<small>{t.description}</small></span>{enabled ? <input aria-label={t.name} type="radio" name="learning-topic" checked={topic === t.name} onChange={() => setTopic(t.name)} /> : <><LockKeyhole size={14} aria-hidden="true" /><span className="learning-sr-only">준비 중 · 선택 불가</span></>}</label>;
          })}</div><p className="learning-muted learning-availability">첫 버전은 네트워크 › TCP부터 제공해요.</p></section>
        </div>
        <footer className="learning-footer"><div aria-live="polite"><b>{topic ? `${activeField.name} › ${topic}` : "주제를 선택해 주세요"}</b><small>{topic ? "한 화면에 한 문제 · 계산 없는 OX" : "자물쇠가 있는 주제는 준비 중이에요"}</small></div><div className="learning-entry-actions"><button className="learning-secondary" disabled={!topic || !canStudy(field, topic)} onClick={() => { setStudyKind("concept"); setConceptIndex(index); setScreen("study"); }}>학습하기</button><button className="learning-primary" disabled={!topic || !canStudy(field, topic)} onClick={start}>{hasSession ? "이어서 풀기 →" : "문제 풀기 →"}</button></div></footer>
      </> : screen === "study" ? <>
        <button className="learning-quiet learning-study-back" onClick={() => setScreen("pick")}><ArrowLeft size={12} /> 주제 선택</button>
        <nav className="learning-study-tabs" aria-label="학습 자료"><button aria-pressed={studyKind === "concept"} onClick={() => setStudyKind("concept")}>개념 학습</button><button aria-pressed={studyKind === "bytes"} onClick={() => setStudyKind("bytes")}>더 알아보기 · 바이트 구조</button>{hasSession && <button onClick={start}>문제로 돌아가기 →</button>}</nav>
        {studyKind === "concept" ? <TcpConceptStudy index={conceptIndex} onSelect={setConceptIndex} onInspect={field => { setStudyField(field); setStudyKind("bytes"); }} onReference={section => void openLearningReference(section).catch(() => setError("RFC 근거를 열지 못했습니다. 다시 시도해 주세요."))} /> : <TcpStudy selected={studyField} onSelect={setStudyField} onReference={() => void openLearningReference("3.1").catch(() => setError("RFC 근거를 열지 못했습니다. 다시 시도해 주세요."))} />}
      </> : screen === "quiz" ? <>
        <div className="learning-quiz-meta"><button className="learning-quiet" disabled={saving} onClick={() => setScreen("pick")}><ArrowLeft size={12} /> 주제 선택</button><span>TCP / {exercise.kind}{exerciseCompleted ? " · 푼 문제" : ""}</span><span>{index + 1} / {tcpExercises.length}</span></div>
        <div className="learning-progress" role="progressbar" aria-label="학습 진행" aria-valuemin={0} aria-valuemax={tcpExercises.length} aria-valuenow={index}><i style={{ width: `${index / tcpExercises.length * 100}%` }} /></div>
        <section className="learning-focus-card" aria-label="현재 문제">
          <p className="learning-question-label">다음 설명은 맞을까요?</p>
          <h1 ref={heading} tabIndex={-1}>{exercise.questions[0].prompt}</h1>
          <fieldset disabled={graded || saving} className="learning-options ox" aria-label="OX 답 선택">
            {exercise.questions[0].options.map((option, optionIndex) => <label key={option} className={graded && exercise.questions[0].answer === optionIndex ? "correct" : graded && answers[0] === optionIndex ? "incorrect" : ""}>
              <input type="radio" name="learning-answer" value={optionIndex} checked={answers[0] === optionIndex} onChange={() => void advance([optionIndex])} />
              <span><b>{optionIndex === 0 ? "O" : "X"}</b><small>{optionIndex === 0 ? "맞아요" : "아니에요"}</small></span>
            </label>)}
          </fieldset>
          {graded && feedback(0)}
        </section>
        <div className="learning-actions learning-focus-actions">
          {graded ? <button className="learning-quiet" onClick={() => { setConceptIndex(index); setStudyKind("concept"); setScreen("study"); }}><BookOpen size={13} /> 관련 개념 더 보기</button> : <button className="learning-quiet" disabled={saving} onClick={() => void advance([-1])}>모르겠어요 · 설명 보기</button>}
          {saving ? <span role="status">기록 중…</span> : graded ? <button className="learning-primary" onClick={() => void advance()}>{index === tcpExercises.length - 1 ? "학습 결과 보기" : "다음 문제 →"}</button> : answers.length > 0 && <button className="learning-primary" onClick={() => void advance()}>다시 확인</button>}
        </div>
      </> : <>
        <h1 ref={heading} tabIndex={-1}>TCP 학습 결과</h1><p className="learning-score">{correct} / {questionCount} 정답</p><p className="learning-muted">이번 시도의 문항별 결과예요. 전체 역량이나 숙련도 점수로 환산하지 않아요.</p>
        {tcpGroups.map(group => {
          const pages = tcpExercises.map((e, i) => ({ e, attempt: attempts[i] })).filter(p => p.e.id === group.id);
          const right = pages.filter(p => p.e.questions[0].answer === p.attempt?.answers[0]).length;
          return <div className="learning-result" key={group.id}><b>{group.title || "바이트 스트림과 메시지 경계"}</b><span>{right} / {pages.length} 정답</span></div>;
        })}
        <p className="learning-muted">푼 문제는 다음에도 기억해요. 정답 수는 이번 풀이 기준이며, 설명을 바로 본 문제는 정답에 포함하지 않아요.</p><div className="learning-actions"><button className="learning-quiet" onClick={() => setScreen("pick")}><ArrowLeft size={13} /> 주제 선택</button><button className="learning-primary" onClick={restart}>TCP 다시 풀기</button></div>
      </>}
    </main>
  </div>;
}
