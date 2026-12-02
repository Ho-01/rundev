import { tcpConcepts } from "./concepts";
import { tcpQuizPages } from "./tcp";
import { TcpConceptMap } from "./TcpConceptMap";
import type { TcpFieldId } from "./TcpStudy";

export function TcpConceptStudy({ index, onSelect, onReference, onInspect }: { index: number; onSelect: (index: number) => void; onReference: (section: string) => void; onInspect: (field: TcpFieldId) => void }) {
  const concept = tcpConcepts[index];
  const section = tcpQuizPages[index].questions[0].section;
  return <section className="tcp-concept-study" aria-label="TCP 개념 학습">
    <div className="learning-concept-picker"><label htmlFor="tcp-concept">학습할 개념</label><select id="tcp-concept" value={index} onChange={e => onSelect(Number(e.target.value))}>{tcpConcepts.map((c, i) => <option key={c.title} value={i}>{i + 1}. {c.title}</option>)}</select></div>
    <h1 tabIndex={-1}>{concept.title}</h1>
    <h2>먼저 알아두기</h2><p>{concept.meaning}</p>
    <h2>예시로 이해하기</h2><div className="tcp-concept-example"><pre>{concept.example}</pre><TcpConceptMap index={index} onInspect={onInspect} /></div>
    <h2>기억할 점</h2><p>{concept.takeaway}</p>
    <a href={`https://www.rfc-editor.org/rfc/rfc9293.html#section-${section}`} target="_blank" rel="noopener noreferrer" onClick={e => { e.preventDefault(); onReference(section); }}>근거: RFC 9293 §{section}</a>
    <nav className="learning-actions" aria-label="개념 이동"><button className="learning-quiet" disabled={index === 0} onClick={() => onSelect(index - 1)}>← 이전 개념</button><span>{index + 1} / {tcpConcepts.length}</span><button className="learning-quiet" disabled={index === tcpConcepts.length - 1} onClick={() => onSelect(index + 1)}>다음 개념 →</button></nav>
  </section>;
}
