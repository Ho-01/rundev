import { useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Check, ChevronDown, ChevronRight, CircleHelp, Infinity as InfinityIcon, Layers, List, RotateCcw, Zap } from "lucide-react";
import type { DailyLearningState } from "../hooks/useDailyLearning";
import { openLearningReference } from "../services/learning";
import { fieldById, learningQuestions, learningTerms, termById } from "../domain/learning";
import { learningFieldCardById, learningFieldCards } from "./learning/fieldDisplay";
import { LearningTermEntry } from "./learning/LearningTermEntry";
import { PersonalAccuracy } from "./learning/PersonalAccuracy";
import { QuestionCatalogEntry } from "./learning/QuestionCatalogEntry";
import "./learning/daily.css";
import "./learning/navigation.css";

type Props = { learning: DailyLearningState; onHome: () => void };
type Page = "hub" | "collection" | "daily" | "practice";
type Kind = "questions" | "terms";

export function DailyLearning({ learning, onHome }: Props) {
  const { session, completions, statistics, busy, error, refresh, answer, next, openPractice, answerPractice, nextPractice } = learning;
  const [chosenPage, setChosenPage] = useState<Page | null>(null);
  const [kind, setKind] = useState<Kind>("questions");
  const [selectedField, setField] = useState("all");
  const [filter, setFilter] = useState<"all" | "unseen" | "completed">("all");
  const [termSearch, setTermSearch] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const done = !!session && session.cursor === session.questionIds.length;
  const started = !!session && (session.cursor > 0 || session.answer !== null);
  const page = chosenPage ?? "hub";
  const glossary = kind === "terms" && page !== "hub";
  const questionScreen = !glossary && (page === "daily" || page === "practice");
  const questionId = page === "practice" ? session?.practice?.questionId : session?.questionIds[session.cursor];
  const question = learningQuestions.find(question => question.id === questionId);
  const field = page === "practice" && session?.practice?.catalog && question ? question.field : selectedField;
  const selectedAnswer = page === "practice" ? session?.practice?.answer : session?.answer;
  const revealed = selectedAnswer != null;
  const fieldQuestions = learningQuestions.filter(question => field === "all" || question.field === field);
  const fieldCompleted = fieldQuestions.filter(question => completions.includes(question.id)).length;
  const visibleQuestions = fieldQuestions.filter(question => filter === "all" || (filter === "completed" ? completions.includes(question.id) : !completions.includes(question.id)));
  const visibleTerms = learningTerms.filter(term => (field === "all" || term.field === field) && `${term.name} ${term.expanded} ${term.definition}`.toLocaleLowerCase().includes(termSearch.trim().toLocaleLowerCase()));
  const questionTerms = (question?.termIds ?? []).map(id => termById.get(id)).filter(term => term != null);
  const FieldIcon = learningFieldCardById.get(field)?.icon ?? Layers;
  const fieldName = fieldById.get(field)?.name ?? "전체 분야";
  const resumeLabel = session?.practice?.catalog ? "문제풀이 이어하기" : "무한 모드 이어하기";
  const ResumeIcon = session?.practice?.catalog ? CircleHelp : InfinityIcon;

  function openField(id: string) {
    setField(id); setChosenPage("collection"); setTermSearch(""); setFilter("all");
  }
  function openCatalog() {
    if (page === "practice" && session?.practice?.catalog && question) setField(question.field);
    setKind("questions"); setChosenPage("collection");
  }
  function startDaily() { setKind("questions"); setField("all"); setChosenPage("daily"); }
  async function startPractice(id?: string, scope?: string) {
    if (await openPractice(id, scope)) {
      setField(scope ?? session?.practice?.fieldId ?? "all");
      setKind("questions"); setChosenPage("practice");
    }
  }
  useEffect(() => { heading.current?.focus(); content.current?.scrollTo?.(0, 0); }, [page, kind, field, questionId, done]);
  useEffect(() => {
    if (!revealed && questionScreen) { heading.current?.focus(); content.current?.scrollTo?.(0, 0); }
  }, [revealed, questionScreen]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") onHome(); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [onHome]);

  return <section className="daily-learning" aria-label="데일리 간편 학습">
    <header className="daily-header learning-header">
      <button type="button" className="learning-home" aria-label="홈" title="RunDev 홈" onClick={onHome}><ArrowLeft size={14} aria-hidden="true" /></button>
      <strong className="learning-title">학습</strong>
      <nav className="learning-kind-tabs" aria-label="학습 자료">
        <button type="button" disabled={busy} aria-pressed={kind === "questions"} onClick={() => setKind("questions")}><CircleHelp size={13} aria-hidden="true" />문제</button>
        <button type="button" disabled={busy} aria-pressed={kind === "terms"} onClick={() => setKind("terms")}><BookOpen size={13} aria-hidden="true" />용어</button>
      </nav>
    </header>
    {page !== "hub" && <div className="learning-field-context">
      <button type="button" className="learning-field-trigger" disabled={busy} onClick={() => setChosenPage("hub")} aria-label="분야 선택" title={fieldName}><FieldIcon size={16} aria-hidden="true" /><span>{fieldName}</span><ChevronDown size={12} aria-hidden="true" /></button>
      {questionScreen ? <button type="button" className="learning-context-action" disabled={busy} onClick={openCatalog} aria-label="문제 도감"><List size={13} aria-hidden="true" />목록</button>
        : kind === "questions" ? <button type="button" className="learning-context-action" disabled={busy || !session} onClick={() => void startPractice(undefined, field)}><InfinityIcon size={13} aria-hidden="true" />무한 모드</button>
          : <small>{visibleTerms.length}개 용어</small>}
    </div>}
    {error && <div className="daily-error" role="alert">{error}<button type="button" disabled={busy} onClick={() => void refresh()}><RotateCcw size={12} /> 다시 불러오기</button></div>}
    {!session ? <div className="daily-loading" role="status">{error ? "기록을 불러오면 이어서 풀 수 있어요." : "풀던 문제를 불러오는 중…"}</div>
      : page === "hub" ? <div className="learning-hub" ref={content}>
        <div className="learning-shortcuts"><button type="button" className="learning-daily-shortcut" disabled={busy} onClick={startDaily} aria-label={done ? "오늘 학습 완료 보기" : started ? "오늘의 3문제 이어하기" : "오늘의 3문제 시작하기"}>
          {done ? <Check size={16} aria-hidden="true" /> : <Zap size={16} aria-hidden="true" />}<strong>{done ? "오늘의 학습 완료" : "오늘의 3문제"}</strong><small>{done ? "3/3" : started ? `${session.cursor + (session.answer !== null ? 1 : 0)}/3 · 이어하기` : "시작"}</small><ChevronRight size={13} aria-hidden="true" />
        </button>{session.practice && <button type="button" className="learning-practice-shortcut" aria-label={resumeLabel} title={resumeLabel} disabled={busy} onClick={() => void startPractice()}><ResumeIcon size={16} aria-hidden="true" /></button>}</div>
        <div className="learning-hub-heading"><h1 ref={heading} tabIndex={-1}>어떤 분야를 볼까요?</h1><button type="button" onClick={() => openField("all")} aria-label={kind === "questions" ? "문제 도감" : "전체 용어 사전"}>전체 보기<ChevronRight size={10} aria-hidden="true" /></button></div>
        <nav className="learning-field-grid" aria-label="학습 분야">
          {learningFieldCards.map(item => {
            const Icon = item.icon;
            return <button type="button" key={item.id} className="learning-field-tile" disabled={busy} onClick={() => openField(item.id)} aria-label={item.name} aria-description={`문제 ${item.questionCount}개, 용어 ${item.termCount}개`} title={item.name}>
              <Icon size={16} className="learning-field-icon" aria-hidden="true" /><span className="learning-field-name">{item.label}</span>
              <span className="learning-field-counts" aria-hidden="true"><span title={`문제 ${item.questionCount}개`}><CircleHelp size={10} />{item.questionCount}</span><span title={`용어 ${item.termCount}개`}><BookOpen size={10} />{item.termCount}</span></span>
            </button>;
          })}
        </nav>
      </div>
        : glossary ? <div className="learning-catalog learning-glossary" ref={content}>
          <h1 ref={heading} tabIndex={-1}>용어 사전</h1><p>{fieldName} · {visibleTerms.length}개 용어</p>
          <input className="learning-term-search" type="search" aria-label="용어 검색" placeholder="용어·영문 원형·설명 검색" value={termSearch} onChange={event => setTermSearch(event.target.value)} />
          <div className="learning-term-list">{visibleTerms.map(term => <LearningTermEntry key={term.id} term={term} />)}</div>
          {visibleTerms.length === 0 && <p className="learning-catalog-empty">검색 결과가 없어요.</p>}
        </div>
          : page === "collection" ? <div className="learning-catalog" ref={content}>
            <h1 ref={heading} tabIndex={-1}>문제 도감</h1><p>{fieldName} · {fieldCompleted}/{fieldQuestions.length}문항 풀이</p>
            <div className="learning-catalog-filters" role="group" aria-label="도감 필터">{([['all', '전체'], ['unseen', '미풀이'], ['completed', '풀이 완료']] as const).map(([id, label]) => <button type="button" key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}</div>
            <div className="learning-catalog-list">{visibleQuestions.map(item => <QuestionCatalogEntry key={item.id} question={item} completed={completions.includes(item.id)} statistics={statistics} disabled={busy} onOpen={() => void startPractice(item.id, field)} />)}</div>{visibleQuestions.length === 0 && <p className="learning-catalog-empty">이 조건에 해당하는 문제가 없어요.</p>}
          </div>
            : page === "daily" && done ? <div className="daily-done">
              <div className="daily-done-mark"><Check size={26} /></div><h1 ref={heading} tabIndex={-1}>오늘의 학습 완료</h1>
              <div className="daily-done-actions"><button type="button" className="daily-primary" disabled={busy} onClick={() => void startPractice()}>{session.practice ? resumeLabel : "무한 모드 시작"}<ChevronRight size={14} /></button><button type="button" className="daily-secondary" onClick={openCatalog}>문제 도감 보기</button><button type="button" className="daily-home-link" onClick={onHome}>홈으로 돌아가기</button></div>
            </div>
              : question ? <>
                {page === "daily" && <div className="daily-progress" role="progressbar" aria-label="오늘 학습 진행" aria-valuemin={0} aria-valuemax={3} aria-valuenow={session.cursor + (revealed ? 1 : 0)}>{session.questionIds.map((id, i) => <i key={id} className={i < session.cursor || (i === session.cursor && revealed) ? "done" : i === session.cursor ? "current" : ""} />)}</div>}
                <div ref={content} className={`daily-body${revealed ? " revealed" : ""}`}>
                  <div className="daily-question"><span className="daily-eyebrow">{fieldById.get(question.field)?.name} · {question.topic}</span><h1 ref={heading} tabIndex={-1}>{question.prompt}</h1><PersonalAccuracy questionId={question.id} statistics={statistics} /></div>
                  <div className="daily-choices" role="group" aria-label="OX 답 선택">{([0, 1] as const).map(choice => <button type="button" key={choice} disabled={busy || revealed} aria-pressed={selectedAnswer === choice} className={revealed && question.answer === choice ? "correct" : revealed && selectedAnswer === choice ? "incorrect" : ""} onClick={() => void (page === "practice" ? answerPractice(choice) : answer(choice))}><b>{choice === 0 ? "O" : "X"}</b><span>{choice === 0 ? "맞아요" : "아니에요"}</span></button>)}</div>
                  {revealed ? <div className="daily-explanation"><strong role="status">{selectedAnswer === -1 ? "함께 알아봐요" : selectedAnswer === question.answer ? "맞아요!" : "이렇게 기억해 보세요"} <span>정답 {question.answer === 0 ? "O" : "X"}</span></strong><p>{question.explanation}</p><details><summary>예시로 이해하기</summary><p>{question.example}</p></details><a href={question.source.url} target="_blank" rel="noreferrer" onClick={event => { event.preventDefault(); void openLearningReference(question.id).catch(() => {}); }}>근거 보기 ↗</a>{questionTerms.length > 0 && <section className="daily-terms" aria-label="관련 용어" key={question.id}><h2>관련 용어</h2>{questionTerms.map(term => <LearningTermEntry key={term.id} term={term} />)}</section>}</div> : <button type="button" className="daily-unknown" disabled={busy} onClick={() => void (page === "practice" ? answerPractice(-1) : answer(-1))}>모르겠어요 · 설명 보기</button>}
                </div>
                <footer className="daily-footer">{revealed ? <button className="daily-primary" type="button" disabled={busy} onClick={() => void (page === "practice" ? nextPractice() : next())}>{busy ? "저장 중…" : page === "daily" && session.cursor === 2 ? "오늘 학습 마치기" : "다음 문제"}<ChevronRight size={14} /></button> : <span>{busy ? "진행을 저장하는 중…" : page === "practice" ? "원하는 만큼, 한 문제씩" : "하루 3문제, 한 문제씩 가볍게"}</span>}</footer>
              </> : <div className="daily-error" role="alert">문항을 불러오지 못했어요.<button onClick={() => void refresh()}>다시 불러오기</button></div>}
  </section>;
}
