import { useState } from "react";
import type { LearningTerm } from "../../domain/learning";
import { openLearningReference } from "../../services/learning";

export function LearningTermEntry({ term }: { term: LearningTerm }) {
  const [error, setError] = useState(false);
  return <details className="learning-term">
    <summary><b>{term.name}</b><span>{term.expanded}</span></summary>
    <p>{term.definition}</p>
    <a href={term.source.url} target="_blank" rel="noreferrer" aria-label={`${term.name} 공식 설명`} title={term.source.title} onClick={event => {
      event.preventDefault();
      void openLearningReference(term.id).then(() => setError(false)).catch(() => setError(true));
    }}>공식 설명 ↗ <span>{term.source.title}</span></a>
    {error && <p role="alert">링크를 열지 못했어요. 다시 눌러 주세요.</p>}
  </details>;
}
