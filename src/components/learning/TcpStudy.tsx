import type { ReactNode } from "react";
import { hex, tcpSegment } from "./tcp";
import "./study.css";

const bytes = tcpSegment();
const fields = {
  source: { name: "출발지 포트", label: "출발지 포트", raw: hex(bytes.slice(0, 2)), value: "50000", range: "0–1바이트 · 16비트", note: "보내는 쪽의 포트 번호입니다." },
  destination: { name: "목적지 포트", label: "목적지 포트", raw: hex(bytes.slice(2, 4)), value: "8080", range: "2–3바이트 · 16비트", note: "받는 쪽의 포트 번호입니다." },
  seq: { name: "시퀀스 번호 · SEQ", label: "SEQ · 첫 데이터 번호", raw: hex(bytes.slice(4, 8)), value: "1000", range: "4–7바이트 · 32비트", note: "이 예시의 첫 데이터 바이트 번호입니다. SYN은 꺼져 있습니다." },
  ack: { name: "확인 응답 번호 · ACK", label: "ACK · 반대 방향의 다음 번호", raw: hex(bytes.slice(8, 12)), value: "5000", range: "8–11바이트 · 32비트", note: "이 세그먼트를 보낸 쪽이 반대 방향에서 다음에 받을 번호입니다. 지금 계산할 응답 ACK와는 다릅니다." },
  offset: { name: "헤더 길이 · Data Offset / 예약 비트", label: "DO·R", raw: "50", value: "5 × 4 = 헤더 20바이트", range: "12바이트 · 앞 4비트: 길이 / 뒤 4비트: 예약", note: "0101 │ 0000 → 길이 5 │ 예약 0. 앞의 5는 4바이트 단위의 길이입니다." },
  flags: { name: "제어 플래그", label: "Flags", raw: "18", value: "00011000 → ACK·PSH 켜짐", range: "13바이트 · 8비트", note: "SYN·FIN은 모두 0이므로 이 예시에서는 추가 시퀀스 공간을 차지하지 않습니다." },
  window: { name: "수신 윈도우", label: "수신 윈도우", raw: hex(bytes.slice(14, 16)), value: "원시 값 4096", range: "14–15바이트 · 16비트", note: "받을 수 있는 데이터 양을 알립니다. 윈도우 스케일이 협상됐다면 실제 크기에 배율을 적용합니다." },
  checksum: { name: "체크섬", label: "체크섬", raw: hex(bytes.slice(16, 18)), value: "오류 검사용 값", range: "16–17바이트 · 16비트", note: "헤더·데이터와 IP 정보의 의사 헤더를 포함해 오류를 검사합니다." },
  urgent: { name: "긴급 포인터", label: "긴급 포인터", raw: hex(bytes.slice(18, 20)), value: "0 · URG 꺼짐", range: "18–19바이트 · 16비트", note: "URG 플래그가 켜진 경우에만 해석하는 필드입니다." },
  data: { name: "실제 데이터 · Payload", label: "데이터 · 길이는 가변", raw: hex(bytes.slice(20)), value: "ASCII: H E L L O · 5바이트", range: "20–24바이트 · 헤더 바깥", note: "전체 25바이트에서 헤더 20바이트를 빼면 데이터는 5바이트입니다." },
} as const;
export type TcpFieldId = keyof typeof fields;

export function TcpStudy({ selected, onSelect, onReference }: {
  selected: TcpFieldId; onSelect: (field: TcpFieldId) => void; onReference: () => void;
}) {
  const field = fields[selected];
  const cell = (id: TcpFieldId, bits: number) => <button type="button" key={id} className="tcp-study-field" style={{ gridColumn: `span ${bits}` }} aria-label={fields[id].name} aria-pressed={selected === id} onClick={() => onSelect(id)}><span>{fields[id].label}</span><code>{fields[id].raw}</code></button>;
  const line = (range: string, cells: ReactNode) => <div className="tcp-study-line"><span className="tcp-study-offset">{range}</span><div className="tcp-study-word">{cells}</div></div>;
  return <section className="tcp-study" aria-label="TCP 필드 학습">
    <h1 className="learning-sr-only">TCP 구조 익히기</h1><p className="learning-muted">TCP 헤더 · 구간을 눌러 읽어보세요 · 16진수 두 자리 = 1바이트 = 8비트</p>
    <div className="tcp-study-ruler"><span>바이트</span><span>한 줄 = 4바이트 · 32비트</span></div>
    <div className="tcp-study-packet" aria-label="TCP 헤더 20바이트의 필드 구조">
      {line("0–3", <>{cell("source", 16)}{cell("destination", 16)}</>)}
      {line("4–7", cell("seq", 32))}
      {line("8–11", cell("ack", 32))}
      {line("12–15", <>{cell("offset", 8)}{cell("flags", 8)}{cell("window", 16)}</>)}
      {line("16–19", <>{cell("checksum", 16)}{cell("urgent", 16)}</>)}
    </div>
    <div className="tcp-study-options">옵션 없음 · 헤더 20바이트</div>
    {line("20–24", cell("data", 32))}
    <section className="tcp-study-detail" role="status" aria-label="선택한 필드 해석"><header><strong>{field.name}</strong><span>{field.range}</span></header><div className="tcp-study-value"><code>{field.raw}</code><span>→ {field.value}</span></div>
      {selected === "flags" && <div className="tcp-study-flags">{["CWR", "ECE", "URG", "ACK", "PSH", "RST", "SYN", "FIN"].map((name, i) => <span key={name} className={i === 3 || i === 4 ? "on" : ""}>{name}<b>{i === 3 || i === 4 ? 1 : 0}</b></span>)}</div>}
      <p>{field.note}</p>
    </section>
    <div className="tcp-study-received" aria-label="데이터 바이트와 다음 ACK"><div className="tcp-study-byte-strip">{bytes.slice(20).map((byte, i) => <div key={i}><span><code>{hex([byte])}</code> · {"HELLO"[i]}</span><small>{1000 + i}번</small></div>)}</div><span>다음 기대 번호 → <b>ACK 1005</b></span></div>
    <a href="https://www.rfc-editor.org/rfc/rfc9293.html#section-3.1" target="_blank" rel="noopener noreferrer" onClick={event => { event.preventDefault(); onReference(); }}>TCP 필드 명세 · RFC 9293 §3.1</a>
  </section>;
}
