export type Question = { prompt: string; options: string[]; answer: number; explanation: string; example: string; section: string };
export type Exercise = { id: string; kind: string; title?: string; questions: Question[]; hint: string; sourceQuestionIndex?: number };
export const completionId = (exercise: Exercise, index: number) => `tcp.v2.${exercise.id}.${exercise.sourceQuestionIndex ?? index}`;
export const tcpExercises: Exercise[] = [
  {
    "id": "stream",
    "kind": "개념 OX",
    "hint": "TCP는 메시지 큐가 아니라 스트림을 제공합니다.",
    "questions": [
      {
        "prompt": "데이터를 두 번 나눠 보내면, 받는 앱도 반드시 두 번 나눠 읽는다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 1,
        "explanation": "TCP(Transmission Control Protocol, 전송 제어 프로토콜)는 데이터의 순서를 지키지만, 보낼 때의 구분까지 지켜 주지는 않아요.",
        "section": "2.2",
        "example": "채팅 두 개를 따로 보내도 한 번에 읽힐 수 있어요. 앱이 메시지를 나누는 규칙을 정해야 해요."
      }
    ]
  },
  {
    "id": "rules",
    "kind": "개념 OX",
    "title": "순서·재전송·ACK 규칙",
    "hint": "망에 도착한 데이터와 앱이 읽을 수 있는 데이터는 다를 수 있어요.",
    "questions": [
      {
        "prompt": "앞 구간이 빠지면, 뒤 구간이 도착해도 앱으로의 순서 있는 전달이 지연될 수 있다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 0,
        "explanation": "TCP는 빠진 구간을 건너뛰어 앱에 전달하지 않습니다. 뒤 데이터가 기다리는 현상을 Head-of-Line Blocking이라고 합니다.",
        "section": "2.2",
        "example": "A와 C가 먼저 도착해도 B가 빠져 있다면, C는 B를 기다려요."
      },
      {
        "prompt": "재전송으로 같은 바이트가 두 번 도착하면 앱도 같은 바이트를 두 번 받는다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 1,
        "explanation": "TCP는 SEQ(Sequence Number, 순서 번호)로 중복을 처리해요. TCP 재전송과 앱이 요청을 새로 보내 생기는 업무 중복은 별개예요.",
        "section": "3.4",
        "example": "수신 확인이 사라져 같은 내용이 재전송돼도, 앱은 그 데이터를 한 번만 읽어요."
      },
      {
        "prompt": "연결 시작·종료 표시인 SYN과 FIN도 TCP의 순서 번호를 사용한다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 0,
        "explanation": "SYN은 Synchronize(동기화), FIN은 Finish(종료)를 줄인 이름이에요. 시작·끝 표시에도 순서 번호를 써서 상대의 수신을 확인할 수 있어요.",
        "section": "3.4",
        "example": "편지 내용뿐 아니라 시작과 끝 표시에도 확인할 자리를 남기는 셈이에요. 번호 계산은 필요 없어요."
      },
      {
        "prompt": "중간 구간이 빠져도, 누적 ACK는 도착한 가장 뒤쪽 데이터 다음 번호로 전진한다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 1,
        "explanation": "ACK(Acknowledgment, 수신 확인)는 연속해서 받은 구간 다음의 기대 번호를 알려줘요. SACK(Selective Acknowledgment, 선택적 수신 확인)는 뒤에 따로 받은 구간도 알려줘요.",
        "section": "3.4",
        "example": "A와 C만 받았다면 B도 받았다고 할 수 없어요. B가 도착할 때까지 연속 수신 확인은 기다려요."
      },
      {
        "prompt": "PSH 플래그만으로 애플리케이션 메시지의 끝을 항상 구별할 수 있다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 1,
        "explanation": "PSH는 Push(밀어 보내기)를 줄인 플래그 이름이에요. 앱 쪽으로 데이터를 전달하도록 하는 표시이며, 메시지 끝을 구분하려면 별도 규칙이 필요해요.",
        "section": "3.9.1.2",
        "example": "채팅 메시지를 나누려면 길이나 구분자 같은 별도 규칙이 필요해요."
      }
    ]
  },
  {
    "id": "delivery",
    "kind": "개념 OX",
    "title": "ACK를 받았는데 응답은 없어요",
    "hint": "TCP가 확인하는 수신과 서버가 수행하는 업무 처리를 구분해 보세요.",
    "questions": [
      {
        "prompt": "주문 요청의 TCP ACK를 받았다면, 서버의 주문 처리가 끝났다는 뜻이다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 1,
        "explanation": "ACK(Acknowledgment, 수신 확인)는 상대 TCP가 데이터를 받았다는 뜻이에요. 앱의 처리 완료까지 보장하지 않아요.",
        "section": "2.2",
        "example": "주문 요청이 도착했어도 결제와 저장은 아직 진행 중일 수 있어요. 주문 완료 응답을 따로 확인해야 해요."
      }
    ]
  },
  {
    "id": "flow",
    "kind": "개념 OX",
    "title": "수신 윈도우가 0이라면?",
    "hint": "흐름 제어는 받는 쪽의 여유, 혼잡 제어는 네트워크 상황을 다룹니다.",
    "questions": [
      {
        "prompt": "상대의 수신 윈도우가 0이면, 받는 앱이 데이터를 읽지 못하고 있는지 확인할 필요가 있다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 0,
        "explanation": "rwnd(Receive Window, 수신 윈도우)는 데이터를 더 받을 여유예요. 0이라고 연결이 끊겼다는 뜻은 아니에요.",
        "section": "3.8.6.1",
        "example": "앱이 데이터를 읽지 않아 임시 보관 공간이 가득 찼을 수 있어요. 공간이 생기면 전송을 이어갈 수 있어요."
      }
    ]
  },
  {
    "id": "close",
    "kind": "개념 OX",
    "title": "보내기만 닫고 응답을 받을 수 있나요?",
    "hint": "TCP의 두 전송 방향은 독립적으로 닫힐 수 있어요.",
    "questions": [
      {
        "prompt": "내가 보내는 방향만 닫아도, 상대가 보내는 응답은 계속 받을 수 있다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 0,
        "explanation": "TCP는 보내는 방향과 받는 방향을 따로 닫을 수 있어요. FIN은 Finish(종료)를 줄인 이름으로, 보낸 쪽이 더는 데이터를 보내지 않는다는 표시예요.",
        "section": "3.6.1",
        "example": "요청을 다 보냈다고 FIN으로 알린 뒤에도, 열려 있는 수신 방향으로 서버 응답을 받을 수 있어요."
      }
    ]
  },
  {
    "id": "terms",
    "kind": "개념 OX",
    "title": "용어와 흔한 오해",
    "hint": "이름이 비슷해도 측정하는 값·목적·보장 범위가 다릅니다.",
    "questions": [
      {
        "prompt": "RTT는 왕복 시간이고, RTO는 재전송을 기다리는 타이머의 기준 시간이다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 0,
        "explanation": "RTT(Round-Trip Time)는 왕복 시간이에요. RTO(Retransmission Timeout)는 재전송 대기 기준으로, RTT의 추정치와 변동을 반영해 정해요. 둘은 같은 값이 아니에요.",
        "section": "3.8.1",
        "example": "답장이 오가는 데 걸린 시간과 답장이 없을 때 다시 보낼 때까지 기다리는 시간은 달라요."
      },
      {
        "prompt": "MSS는 TCP·IP 헤더를 포함한 패킷 전체 크기의 상한이다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 1,
        "explanation": "MSS(Maximum Segment Size, 최대 세그먼트 크기)는 TCP 데이터 크기의 상한이에요. TCP·IP(Internet Protocol, 인터넷 프로토콜) 헤더는 제외해요. MTU(Maximum Transmission Unit, 최대 전송 단위)와 구분해야 해요.",
        "section": "3.7.1",
        "example": "택배 상자로 비유하면, 포장까지 합친 크기가 아니라 안에 담는 내용물 쪽의 제한이에요."
      },
      {
        "prompt": "Nagle 알고리즘은 작은 쓰기를 모아 보낼 수 있어 전송 시점에 영향을 준다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 0,
        "explanation": "ACK(Acknowledgment, 수신 확인)를 기다리는 동안 작은 데이터를 모아 패킷 수를 줄일 수 있어요. 수신 확인을 늦추는 지연 ACK와 함께 전송이 늦어질 수도 있어요. 이 기능을 꺼도 메시지 경계가 생기지는 않아요.",
        "section": "3.7.4",
        "example": "아직 수신 확인을 기다리는 동안에는 짧은 데이터를 쓸 때마다 따로 보내기보다 모아둘 수 있어요."
      },
      {
        "prompt": "TCP Keepalive 응답이 오면 상대 앱의 업무 처리도 정상임이 보장된다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 1,
        "explanation": "Keepalive(연결 생존 확인)는 사용하지 않는 연결에서 상대 TCP의 응답을 확인해요. 앱의 업무 처리가 정상인지는 앱 수준의 상태 점검으로 따로 확인해야 해요.",
        "section": "3.8.4",
        "example": "연결은 살아 있어도 주문 처리 기능은 멈춰 있을 수 있어요. 앱의 상태는 따로 점검해야 해요."
      },
      {
        "prompt": "RST는 FIN처럼 정상적인 종료 절차로 남은 데이터 전달을 보장한다.",
        "options": [
          "O · 맞다",
          "X · 아니다"
        ],
        "answer": 1,
        "explanation": "RST는 Reset(재설정), FIN은 Finish(종료)를 줄인 플래그 이름이에요. RST는 연결을 중단하고 상태를 폐기해요. 정상 종료와 다르며 중단의 근본 원인까지 알려주지는 않아요.",
        "section": "3.6",
        "example": "통화가 갑자기 끊긴 것과 비슷해요. 하려던 말을 상대가 끝까지 들었다고 단정할 수 없어요."
      }
    ]
  }
];

// Presentation changes must preserve the original per-question completion IDs.
export const tcpQuizPages: Exercise[] = tcpExercises.flatMap(exercise => exercise.questions.map((question, sourceQuestionIndex) => ({
  ...exercise, questions: [question], sourceQuestionIndex,
})));

/** Authored TCP bytes, with a checksum over the displayed IPv4 pseudo-header. */
export function tcpSegment(seq = 1000, payload = "HELLO", offset = 5): number[] {
  const bytes = [0xc3, 0x50, 0x1f, 0x90, (seq >>> 24) & 255, (seq >>> 16) & 255, (seq >>> 8) & 255, seq & 255, 0, 0, 0x13, 0x88, offset << 4, 0x18, 0x10, 0, 0, 0, 0, 0, ...Array.from(payload, c => c.charCodeAt(0))];
  const all = [192, 0, 2, 10, 198, 51, 100, 20, 0, 6, 0, bytes.length, ...bytes];
  let sum = 0;
  for (let i = 0; i < all.length; i += 2) sum += (all[i] << 8) + (all[i + 1] || 0);
  while (sum >>> 16) sum = (sum & 65535) + (sum >>> 16);
  const checksum = (~sum) & 65535;
  bytes[16] = checksum >>> 8; bytes[17] = checksum & 255;
  return bytes;
}
export const hex = (bytes: number[]) => bytes.map(b => b.toString(16).padStart(2, "0").toUpperCase()).join(" ");
