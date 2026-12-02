export type TcpConcept = { title: string; meaning: string; example: string; takeaway: string };
// Same order as the fourteen question pages, with each prerequisite explained first.
export const tcpConcepts: TcpConcept[] = [
  {
    title: "바이트 스트림과 메시지 경계",
    meaning: "바이트는 데이터의 작은 단위이고, 스트림은 그 바이트들이 이어진 흐름입니다. TCP(Transmission Control Protocol, 전송 제어 프로토콜)는 순서를 유지하지만 어디까지가 메시지 하나인지는 정하지 않습니다.",
    example: '보내기: [HELLO] [WORLD]\n읽기 예: [HEL] [LOWORLD]\n읽기 예: [HELLOWORLD]',
    takeaway: "받는 앱은 길이 필드나 구분자로 메시지를 나눠야 합니다. 보내기 횟수와 읽기 횟수를 맞추려고 하면 안 됩니다.",
  },
  {
    title: "순서 보장과 앞 구간 대기",
    meaning: "네트워크에서는 뒤 데이터가 먼저 올 수도 있습니다. TCP는 앱이 데이터를 순서대로 읽도록 빠진 앞 구간을 기다립니다.",
    example: "보낸 순서: [A] [B] [C]\n도착 상황: [A] [빈칸] [C]\n앱에 전달: A까지 · C는 B를 기다림",
    takeaway: "앞부분 때문에 뒤 데이터도 기다리는 현상을 Head-of-Line Blocking이라고 합니다. 뒤 데이터가 도착했다고 즉시 읽을 수 있는 것은 아닙니다.",
  },
  {
    title: "재전송과 중복 제거",
    meaning: "보낸 데이터의 수신 확인이 오지 않으면 TCP는 다시 보낼 수 있습니다. 데이터는 도착했지만 확인 응답만 유실됐다면 같은 데이터가 또 도착합니다.",
    example: "보낸 쪽: ABC 전송 → 확인 응답을 못 받음\n보낸 쪽: 같은 번호의 ABC 재전송\n받는 앱: ABC 한 번만 읽음",
    takeaway: "TCP는 번호로 같은 바이트를 구별합니다. 반면 앱이 요청 자체를 새로 보내면 새로운 바이트이므로, 업무 중복은 앱에서 막아야 합니다.",
  },
  {
    title: "SYN·FIN과 시퀀스 번호",
    meaning: "SEQ(Sequence Number, 순서 번호)는 전송 흐름에서의 위치 번호입니다. 번호를 붙일 수 있는 자리들을 ‘시퀀스 번호 공간’이라 부릅니다. 플래그는 켜짐·꺼짐 표시입니다. SYN(Synchronize, 동기화)은 시작 번호를 맞추는 플래그, FIN(Finish, 종료)은 이쪽에서 더 보낼 데이터가 없다는 플래그입니다.",
    example: "SYN: SEQ 100 → 다음 번호 101\n데이터 AB: 101=A, 102=B → 다음 103\nFIN: SEQ 103 → 다음 번호 104",
    takeaway: "SYN·FIN은 데이터 바이트를 담지 않아도 번호 자리 하나를 씁니다. 상대가 시작·끝 표시를 받았는지도 ACK로 확인할 수 있게 하는 규칙입니다. 순수 ACK는 번호 자리를 쓰지 않습니다.",
  },
  {
    title: "누적 ACK는 ‘다음에 필요한 번호’",
    meaning: "ACK(Acknowledgment)는 수신 확인입니다. 누적 ACK 번호는 ‘여기 앞까지 빠짐없이 받았고, 이제 이 번호를 기다린다’는 뜻입니다. 가장 나중에 도착한 데이터의 번호가 아닙니다.",
    example: "100~104 수신 → ACK 105\n110~114도 도착, 105~109 없음 → ACK 105\n105~109까지 채워짐 → ACK 115",
    takeaway: "중간 빈칸이 있으면 누적 ACK는 그 앞에서 멈춥니다. 뒤 구간을 보관했다가 빈칸이 채워지면 한꺼번에 전진할 수 있습니다. SACK(Selective Acknowledgment, 선택적 수신 확인)는 뒤에 받은 구간을 별도로 알리는 기능입니다.",
  },
  {
    title: "PSH는 메시지 끝 표시가 아니다",
    meaning: "플래그는 TCP 헤더에 있는 켜짐·꺼짐 표시입니다. PSH(Push, 밀어 보내기)는 수신 TCP가 데이터를 더 모으려고 기다리지 않고 앱 쪽으로 전달하도록 하는 표시입니다.",
    example: '전송 데이터: [메시지 A][메시지 B]\nPSH가 있어도 읽기 결과의 경계는 보장 안 됨\n메시지 분리: 길이 필드 또는 구분자로 처리',
    takeaway: "PSH가 켜졌다고 read() 한 번이 메시지 하나라는 뜻은 아닙니다. TCP 헤더의 PSH는 일반적인 소켓 읽기에서 메시지 구분자로 제공되지 않습니다.",
  },
  {
    title: "TCP 수신 확인과 업무 완료",
    meaning: "TCP는 상대 TCP까지의 바이트 전달을 다룹니다. 상대 프로그램이 그 데이터를 읽었는지, 결제를 완료했는지, 데이터베이스에 저장했는지는 ACK(Acknowledgment, 수신 확인)로 알 수 없습니다.",
    example: "요청 바이트 수신 → TCP ACK\n앱에서 업무 처리 → 업무 응답\n업무 응답 유실 → 클라이언트는 타임아웃",
    takeaway: "응답이 없어도 처리는 끝났을 수 있습니다. 재시도 전에 상태를 조회하거나, 같은 작업을 두 번 실행하지 않게 멱등 키 같은 장치를 설계합니다.",
  },
  {
    title: "수신 윈도우와 흐름 제어",
    meaning: "수신 버퍼는 받은 데이터를 앱이 읽기 전 잠시 보관하는 공간입니다. rwnd(Receive Window, 수신 윈도우)는 상대가 지금 받아들일 여유를 알립니다. 받는 쪽이 넘치지 않게 조절하는 것이 흐름 제어입니다.",
    example: "앱의 읽기 지연 → 수신 버퍼가 참\n상대가 rwnd=0 광고 → 일반 새 데이터 제한\n앱이 읽어 여유가 생김 → 윈도우 갱신",
    takeaway: "0은 네트워크 단절 확정이 아닙니다. 송신 측은 탐색으로 윈도우 재개를 확인할 수 있습니다. 네트워크 혼잡에 맞춰 조절하는 cwnd(Congestion Window, 혼잡 윈도우)와 구분하세요.",
  },
  {
    title: "Half-close: 한쪽 방향만 닫기",
    meaning: "TCP 연결에는 보내는 방향과 받는 방향이 있습니다. FIN(Finish, 종료)은 ‘나는 더 보내지 않는다’는 뜻이며, 반대쪽의 전송까지 즉시 막지는 않습니다.",
    example: "클라이언트 → 서버: 요청 + FIN\n서버 → 클라이언트: 응답 전송 가능\n서버 → 클라이언트: 전송 완료 후 FIN",
    takeaway: "송신 방향만 종료하면 응답을 계속 받을 수 있습니다. 소켓 전체를 닫는 함수와 송신만 종료하는 함수는 구별해야 합니다.",
  },
  {
    title: "RTT와 RTO는 다르다",
    meaning: "RTT(Round-Trip Time)는 보내고 확인이 돌아오기까지의 왕복 지연입니다. RTO(Retransmission Timeout)는 확인이 없을 때 재전송을 판단하는 타이머의 기준 시간입니다.",
    example: "전송 → 확인 응답 도착: 왕복 지연 RTT\n전송 → RTO 만료, 확인 없음: 재전송 판단\nRTO는 RTT 추정치와 변동 등을 반영",
    takeaway: "RTO는 관측한 RTT와 항상 같은 값이 아닙니다. 웹 요청 등에 설정하는 앱 타임아웃과도 별개입니다.",
  },
  {
    title: "MSS와 MTU가 나타내는 크기",
    meaning: "세그먼트는 TCP가 데이터를 나눠 전송하는 단위입니다. MSS(Maximum Segment Size, 최대 세그먼트 크기)는 그 안의 TCP 데이터 크기 상한입니다. MTU(Maximum Transmission Unit, 최대 전송 단위)는 링크에서 보낼 수 있는 IP(Internet Protocol, 인터넷 프로토콜) 패킷 크기와 관련됩니다.",
    example: "IP 패킷 = IP 헤더 + TCP 헤더 + TCP 데이터\nMSS가 가리키는 부분: TCP 데이터\n헤더 공간은 MSS에 포함하지 않음",
    takeaway: "MSS와 패킷 전체 크기를 혼동하지 마세요. 실제 데이터 길이는 옵션과 경로의 제약 때문에 MSS보다 작아질 수도 있습니다.",
  },
  {
    title: "작은 전송을 모으는 Nagle",
    meaning: "작은 데이터마다 패킷을 보내면 헤더 비용이 커집니다. Nagle 알고리즘은 아직 확인받지 못한 데이터가 있을 때 작은 쓰기를 모아 보낼 수 있게 합니다.",
    example: "작은 쓰기 A → 전송, 확인 대기\n그동안 작은 쓰기 B·C → 모아둘 수 있음\n확인 도착 또는 충분한 데이터 → 전송 가능",
    takeaway: "전송 시점에 영향을 줄 수 있고 지연 ACK와 상호작용하기도 합니다. Nagle을 꺼도 혼잡·흐름 제어는 적용되며 메시지 경계도 생기지 않습니다.",
  },
  {
    title: "Keepalive와 앱의 건강 상태",
    meaning: "Keepalive는 한동안 통신하지 않은 연결의 상대 TCP가 응답하는지 탐색하는 기능입니다. 앱이 하는 업무까지 검사하는 요청은 아닙니다.",
    example: "상대 TCP: 탐색에 응답 가능\n상대 앱: 처리 루프가 멈춰 있을 수도 있음\n업무 정상 여부: 앱 수준 상태 점검 필요",
    takeaway: "연결 유지 확인과 서비스의 정상 동작 확인을 구분하세요. 앱 수준 Heartbeat도 무엇을 실제로 점검하는지에 따라 보장 범위가 달라집니다.",
  },
  {
    title: "FIN과 RST: 정상 종료와 중단",
    meaning: "FIN(Finish, 종료)은 해당 방향의 정상적인 전송 종료 표시입니다. RST(Reset, 재설정)는 연결을 중단하고 상태를 폐기하는 표시입니다. 둘은 같은 종료 절차가 아닙니다.",
    example: "FIN: 더 보낼 데이터 없음 → 정상 종료 절차\nRST: 연결 중단 → 연결 상태 폐기\n중단 원인 확인: 양쪽 로그·통신 흐름 조사",
    takeaway: "RST는 남은 데이터가 모두 전달됐다는 보장이 아닙니다. RST 하나만 보고 앱 오류·네트워크 장비 등 근본 원인을 확정해서도 안 됩니다.",
  },
];
