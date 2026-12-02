import { forwardRef, useEffect, useId, useImperativeHandle, useRef } from "react";
import { BookOpen, X } from "lucide-react";
import { useTypewriter } from "../hooks/useTypewriter";
import type { DailyLearningSession } from "../services/learning";
import type { RunnerSpeech as Speech } from "./runnerSpeechMessages";

type Props = { speech: Speech; session: DailyLearningSession | null; onLearn: () => void; onNext: () => void; onClose: () => void };
export type RunnerSpeechHandle = { advance: () => void };
export const RunnerSpeech = forwardRef<RunnerSpeechHandle, Props>(function RunnerSpeech({ speech, onLearn, onNext, onClose }, ref) {
  const panel = useRef<HTMLDivElement>(null);
  const announcementId = useId();
  const { displayedText, complete, finish } = useTypewriter(speech.text);
  const advance = () => { if (complete) onNext(); else finish(); };
  useImperativeHandle(ref, () => ({ advance }), [complete, finish, onNext]);
  const learningLabel = "학습 열기";
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || (!panel.current?.contains(event.target) && !event.target.closest(".runner"))) onClose();
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); onClose(); } };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("pointerdown", outside); window.removeEventListener("keydown", escape); };
  }, [onClose]);
  return <div ref={panel} className="runner-speech-panel" role="region" aria-label="캐릭터 한마디">
    <button type="button" className="runner-speech-close" aria-label="말풍선 닫기" onClick={onClose}><X size={13} /></button>
    <span id={announcementId} className="runner-speech-announcement" role="status">{speech.text}</span>
    <div className="runner-speech-text-layout">
      <div className="runner-speech-reserve" aria-hidden="true">{speech.text}{speech.kind === "learning" && <span className="runner-speech-learn-reserve" />}</div>
      <div className="runner-speech-visible">
        <span role="button" tabIndex={0} className="runner-speech-message" onClick={advance}
          onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (!event.repeat) advance(); } }}
          aria-label={complete ? "다른 한마디 듣기" : "대사 끝까지 보기"} aria-describedby={announcementId}>
          <span className="runner-speech-message-text" aria-hidden="true">{displayedText}</span>
        </span>
        {speech.kind === "learning" && complete && <button type="button" className="runner-speech-learn" onClick={onLearn} aria-label={learningLabel} title={learningLabel}><BookOpen size={13} aria-hidden="true" /></button>}
      </div>
    </div>
  </div>;
});
