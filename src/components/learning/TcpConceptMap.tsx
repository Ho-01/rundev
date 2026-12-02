import type { TcpFieldId } from "./TcpStudy";

type MapField = TcpFieldId | "options";
type Location = { fields: MapField[]; flags?: string[]; note: string; inspect: TcpFieldId };
const locations: Location[] = [
  { fields: ["data"], note: "메시지 경계는 데이터 영역을 해석하는 앱이 정한다.", inspect: "data" },
  { fields: ["seq", "data"], note: "SEQ로 데이터 순서를 맞춘다.", inspect: "seq" },
  { fields: ["seq", "ack"], note: "SEQ와 ACK로 전송·수신 위치를 확인한다.", inspect: "seq" },
  { fields: ["seq", "flags"], flags: ["SYN", "FIN"], note: "시작·종료 플래그도 SEQ 공간을 사용한다.", inspect: "flags" },
  { fields: ["ack", "flags"], flags: ["ACK"], note: "ACK 플래그가 켜지면 확인 응답 번호가 유효하다.", inspect: "ack" },
  { fields: ["flags", "data"], flags: ["PSH"], note: "PSH는 제어 플래그이며 메시지 경계 필드는 없다.", inspect: "flags" },
  { fields: ["ack", "flags"], flags: ["ACK"], note: "TCP ACK 위치다. 업무 처리 완료 필드는 없다.", inspect: "ack" },
  { fields: ["window"], note: "rwnd는 헤더에 있다. cwnd는 송신 측 내부 상태다.", inspect: "window" },
  { fields: ["flags"], flags: ["FIN"], note: "FIN은 보낸 쪽의 전송 종료 표시다.", inspect: "flags" },
  { fields: [], note: "RTT·RTO는 시간 측정·타이머다. 고정 헤더 필드는 없다.", inspect: "seq" },
  { fields: ["options"], note: "MSS 옵션은 SYN에서 사용한다. 기본 20바이트 헤더 바깥이다.", inspect: "offset" },
  { fields: ["data"], note: "데이터를 모아 보내는 방식이다. Nagle 전용 필드는 없다.", inspect: "data" },
  { fields: ["seq", "ack"], note: "탐색과 응답에 번호를 사용한다. Keepalive 전용 필드는 없다.", inspect: "seq" },
  { fields: ["flags"], flags: ["FIN", "RST"], note: "FIN과 RST는 같은 플래그 바이트의 서로 다른 비트다.", inspect: "flags" },
];

export function TcpConceptMap({ index, onInspect }: { index: number; onInspect: (field: TcpFieldId) => void }) {
  const location = locations[index];
  const cell = (id: MapField, label: string, bits: number) => <span key={id} className={location.fields.includes(id) ? "active" : ""} style={{ gridColumn: `span ${bits}` }} data-field={id}>{label}</span>;
  return <figure className="tcp-concept-map" aria-label="TCP 구조 미니맵">
    <figcaption><span>기본 헤더 · 한 줄 4바이트</span><button type="button" onClick={() => onInspect(location.inspect)}>크게 보기</button></figcaption>
    <div className="tcp-minimap-grid" aria-label="관련 필드 위치">
      {cell("source", "출발지 포트", 16)}{cell("destination", "목적지 포트", 16)}
      {cell("seq", "SEQ · 시퀀스 번호", 32)}
      {cell("ack", "ACK · 확인 응답 번호", 32)}
      {cell("offset", "DO·R", 8)}{cell("flags", "Flags", 8)}{cell("window", "수신 윈도우", 16)}
      {cell("checksum", "체크섬", 16)}{cell("urgent", "긴급 포인터", 16)}
      {cell("options", "옵션 · 가변 (예시에는 없음)", 32)}
      {cell("data", "데이터 · Payload", 32)}
    </div>
    {location.flags && <div className="tcp-minimap-flags" aria-label="관련 플래그 비트">{["CWR", "ECE", "URG", "ACK", "PSH", "RST", "SYN", "FIN"].map(flag => <span key={flag} className={location.flags?.includes(flag) ? "active" : ""}>{flag}</span>)}</div>}
    <p className="tcp-minimap-note">{location.note}</p>
  </figure>;
}
