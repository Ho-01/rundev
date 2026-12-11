# 프론트엔드

## 로컬 메모장

`main.tsx`는 notes 창에서만 `NotesWindow`와 Tiptap 편집기를 지연 로드한다. 트레이 앱 메뉴와 네이티브 메뉴에서 같은 notes 창을 연다. Markdown 단축 입력·붙여넣기·서식 도구는 하나의 문서를 편집하며 별도의 미리보기 영역은 두지 않는다. 외부 이미지를 로드하지 않고 링크 클릭으로 웹뷰를 이동하지 않는다.

`services/notes.ts`가 command 호출을 캡슐화한다. `NoteWriter`는 in-flight 저장 중 발생한 수정까지 순서대로 비운다. 자동 저장은 350ms 지연하며 한글 조합 중에는 예약을 미룬다. X와 OS 닫기 이벤트는 flush 후 hide하고 실패 시 문서를 유지한다. 저장·재시도 상태와 항상 위·사이드 스티키 상태는 헤더/하단에 표시한다. 브라우저 미리보기만 별도 localStorage를 사용한다. ADR 0063 참고.

## 책임

React는 다음 역할만 담당한다.

- 트레이 팝오버 렌더링
- 투명 캐릭터 창 렌더링과 드래그 시작 요청
- 오늘 활동, AI 사용량, 캐릭터 상태 표시
- 개발자 캐릭터 채찍질 연출과 오늘 횟수 표시
- G 키 기반 핑 모드와 방향별 액션 선택 연출
- 사용자 설정 입력
- command 결과의 로딩 및 오류 상태 관리

백그라운드 수집, XP 계산, DB 쓰기를 담당하지 않는다.

Claude 계정 한도는 `adapters/usage_limits`의 메모리 캐시와 갱신 간격을 유지하고, `adapters/claude_quota`가 읽기 전용 인증 선택·HTTP 요청·고정 오류 분류를 담당한다. macOS는 현재 사용자·설정 프로필의 키체인을 먼저 읽는다. 토큰은 Rust 안에서만 사용하며 React에는 집계와 안전한 안내 문구만 전달한다. 로컬 진단에는 고정 실패 코드·HTTP 상태·인증 출처 종류만 기록한다(ADR 0065).

## 현재 구조

`main.tsx`는 현재 창의 React 트리만 동적 import한다. 도감·통계·특성 화면과
채찍 물리 엔진은 첫 사용 시 로딩한다. 메인 창이 비활성일 때 AI 캐시·급여·부스트·
업데이트 조회 타이머를 멈추며 급여 카드와 헤더 캐릭터가 스냅샷 하나를 공유한다.
모듈 캐시는 해당 웹뷰를 파괴할 때 해제된다.

```text
src/
├─ App.tsx
├─ main.tsx
├─ styles.css
├─ components/
│  ├─ SystemStatusStrip.tsx
│  ├─ CharacterWindow.tsx
│  ├─ WhipCrackOverlay.tsx
│  ├─ PingModeOverlay.tsx
│  └─ pingMode.ts
├─ services/
│  ├─ characterWindow.ts
│  └─ rundev.ts
├─ store/
│  └─ dashboard.ts
├─ types/
│  ├─ activity.ts
│  └─ system.ts
└─ lib/
   └─ cn.ts
```

## 데이터 흐름

```mermaid
flowchart LR
    View[React view] --> Store[Zustand store]
    Store --> Service[service wrapper]
    Service --> Command[Tauri command]
    Command --> Rust[Rust service]
```

- Tauri 환경이 아닌 Vite 브라우저 미리보기에서는 service가 안전한 preview 데이터를
  반환한다.
- command payload는 TypeScript와 Rust 양쪽에서 camelCase 직렬화 규칙을 맞춘다.
- 화면 단위 비동기 상태는 Zustand store에 둔다.
- `main`과 `character` 창은 같은 진입점을 사용하되 window label로 렌더링할 view를
  분리한다. 캐릭터 창의 표시 여부와 마지막 물리 좌표는 Rust가 SQLite에 저장한다.
- `character` 창은 `characterWindow` service를 통해 Tauri의 파일 드롭 이벤트를 구독한다.
  React는 파일 드롭 준비/먹기 상태와 runner별 PNG 프레임 전환만 관리하며, 파일 이동·
  창 크기·이동 잠금은 Rust command에 위임한다.
- 모니터 자유 이동 중 React는 Rust가 보낸 이동 여부·방향에 맞춰 runner별 `roam` PNG 프레임과 좌우 반전을 렌더링한다. 좌표와 이동 경로는 React가 소유하지 않는다.
- 마우스 따라다니기도 같은 이동 이벤트와 애니메이션을 사용한다. Rust `pointer_companion`이 지연 추적과 주변 배회·안전거리를 계산하고 `character_window`가 OS 좌표와 창 이동을 연결한다. 설정 UI는 `PointerFollowSettings` → `services/characterWindow` → Rust command를 통해 범위·속도만 읽고 저장한다. 기본 160px·300ms이며 좌표는 메모리에만 유지한다(ADR 0064).
- 수동 플로팅 상태의 더블클릭은 `characterWindow` service를 통해 기존 `record_whip`
  command를 호출한다. React는 짧은 중복 입력 제한과 반응 애니메이션만 소유한다.

## 디자인 원칙

- RunCat 계열 메뉴바 유틸리티의 작은 정보 패널 밀도를 따른다.
- 기본 팝오버는 320×520을 선호하며, 모니터 작업 영역이 짧으면 높이를 480 이하로
  줄인다. 좌우 상세 패널을 펼치면 본문 폭을 유지한 채 492px 너비로 확장한다.
- 별도 캐릭터 창은 여백이 보존된 master 프레임을 사용하며 48×48 창에 표시한다.
- 큰 관리자 페이지형 카드보다 구분선, 짧은 행, 얇은 meter를 사용한다.
- AI provider 첫 화면은 이름과 오늘 토큰만 비교하고, 주간 집계·상태·출처·복구 기능은
  인라인 상세 영역에서 접고 펼친다.
- 반복 활동 보상은 `기준 활동량마다 지급 XP`, `오늘 달성 횟수`, `현재 회차의 남은 양`을
  함께 표시하여 진행 막대를 하루 최대치로 오해하지 않게 한다.
- 요약 행은 설명과 값을 화면 양 끝으로 벌리지 않고 가까운 고정 열에 배치하며, 반복 보상
  진행 막대는 상태 문구와 줄을 분리해 값 길이가 막대 너비를 바꾸지 않게 한다.
- 장치 상태는 기본 52px 요약 레일에서 대표값만 보여주고, 상단 화살표로 224px 상세
  카드 패널을 펼친다. 펼침 선택은 localStorage에만 기억한다.
- 초록색은 상태와 진행률 강조에만 제한적으로 사용한다.
- 핑 원판은 방향 슬롯과 실행 액션을 분리하여 이후 사용자별 액션 배치를 지원한다.
- 기본 창에는 타이틀바와 네이티브 window control을 표시하지 않는다.
- 활동 통계와 시스템 메트릭 패널은 동시에 하나만 열며, 반대편 패널로 전환할 때
  닫기 애니메이션이 끝난 뒤 새 패널과 창 크기를 적용한다.

## 컴포넌트 추가 기준

- 데일리 학습은 main 트레이 팝오버 헤더의 책 아이콘/말풍선에서 바로 진입하는 내부 화면이다.
  별도 WebView나 분야 선택을 거치지 않는다. DailyLearning은 필요할 때 지연 로딩하며
  대시보드는 홈으로 돌아올 때 다시 표시한다. 학습 중에는 폭 320px을 유지하며
  좌우 통계·시스템 패널은 표시하지 않고 홈 복귀 시 원래 레이아웃을 복원한다.
- useDailyLearning은 Rust가 반환한 날짜·문항 묶음·현재 위치·현재 선택만 표시한다.
  services/learning.ts가 get/answer/next_daily_learning command를 캡슐화하며,
  화면 이동은 저장 성공 후 적용한다. 홈 복귀, 트레이 숨김, WebView 재생성 후에도
  동일 문제와 해설 상태를 복원한다. 브라우저 미리보기만 별도 localStorage를 쓴다.
- 하루 3문제는 Rust가 미풀이 우선으로 선정한다. 미완료 묶음은 자정에도 유지하고,
  완료한 다음 날짜에 새 묶음으로 갱신한다. 정오답 이력과 XP는 기록하지 않는다.
- 캐릭터 메뉴의 open_learning은 main을 표시하고 일회성 진입 요청을 보낸다.
  subscribeLearningRequests는 리스너 등록 후 Rust의 pending 플래그를 소비해
  main이 새로 생성되는 동안 들어온 요청도 놓치지 않는다.
- 한 화면에 OX 한 문항만 표시하고, 답 선택 또는 모르겠어요로 해설을 연다.
  이유는 바로 보이고 예시는 같은 문제 안의 펼치기에서 확인한다. 홈 버튼과 Esc로
  언제든 돌아갈 수 있다. 문항 완료 원장은 기존 tcp.v2 ID를 유지한다.
  수집 범위와 진행 슬롯은 ADR 0050을 따른다.

- 개발자 특성은 중앙 허브와 원형 노드 16개로 표시하며 현재 특성 3개만 실제 강화에
  연결한다. 나머지 13개는 Coming soon 자리 표시자로 DB나 XP를 변경하지 않는다.
  선택·카메라 이동·확대는 화면 상태이며 강화 비용과 보상은 Rust 응답을 사용한다.
  보드는 기존 팝오버 안에 최대 380×340 모달로 겹쳐 표시하며 좁은 창에서는 폭을
  제한한다. 열기·닫기는 네이티브 창의 위치나 크기를 변경하지 않는다.

- 활동 통계의 오늘·이번 주·최근 20주는 동일한 합계·XP 구성·개발 도구 목록을 사용한다.
  20주 상세 통계는 탭을 열 때 `get_activity_stats`의 `history` 기간으로 요청하고 패널이
  열린 동안 재사용한다. 집계는 Rust가 담당하며 오늘을 포함한 최근 140일을 조회한다.
  장기 활동 그래프는 기존 일별 잔디를 유지한다.

- 두 화면 이상에서 반복될 때 공통 컴포넌트로 추출한다.
- shadcn/ui는 Dialog, Tabs, Switch, Tooltip, Progress, Dropdown Menu 범위에서 우선
  검토한다.
- 컴포넌트에서 직접 `invoke`하지 않는다.
- 접근 가능한 label과 keyboard interaction을 유지한다.

- Tailwind 클래스 탐색은 src/styles.css의 source(".")로 src 아래에 한정한다.
  문서, 별도 website와 로컬 산출물은 트레이 UI 스타일 생성 입력에 포함하지 않는다.

- 활동 상태는 캐릭터 헤더의 원래 줄에서 앱 이름과 전체 상태 문구를 표시하며 필요한
  경우 줄바꿈한다. 로고 옆 축약 배지와 대사의 표시 상태를 공유하지 않는다.
- 캐릭터를 누르면 RunnerSpeech가 레이아웃 높이에 영향을 주지 않는 겹침 말풍선으로
  열린다. 기존 채찍 상호작용은 유지한다. 대사 클릭은 다른 대사를 고르고, 학습 제안의
  명시적인 버튼과 상시 책 아이콘만 학습으로 진입한다.
- runnerSpeechMessages는 대사의 ID/종류/톤/본문을 UI에서 분리한다. 기본 목록에는
  사용자가 고른 학습 제안 4개와 응원·장난 대사를 두며 직전 대사는 연속 선택하지 않는다.
  useRunnerSpeech는 사용자 클릭과 트레이 재진입에만 대사를 변경한다.
- 대사/선택 상태는 임시 UI 상태다. 서버·모델 호출·새 영속 데이터는 추가하지 않는다.
  말풍선은 공통 글꼴 변수 --rundev-font-ui를 사용하며 12px/500 굵기로 표시한다.

- useTypewriter는 한글 자모/이모지를 사용자에게 보이는 글자 단위로 분리해 36ms마다
  표시한다. 출력 중 클릭은 현재 대사를 즉시 완성하고, 완료 후 클릭만 다음 대사를 고른다.
  캐릭터와 말풍선은 같은 advance 동작을 사용한다. 전체 문장 공간은 미리 확보해
  말풍선 크기를 유지하고, 스크린 리더에는 문장을 한 번에 전달한다. 닫힘/대사 변경 시
  타이머를 정리하며 동작 줄이기 설정에서는 전체 문장을 즉시 표시한다.

- 확인이 필요한 알림은 테마와 독립적인 --rundev-attention 앰버색을 사용한다.
  업데이트는 점, 특성 잔여 포인트는 숫자 배지로 표시하며 특성 배지는 화살표 앞에 둔다.
  학습은 시작 전 배지를 숨기고 진행 중에는 중립색 분수, 완료 시에는 중립색 체크를 쓴다.
  테마색은 선택/진행 강조로 유지하며 완료 상태를 미확인 알림 점으로 표시하지 않는다.

- 학습 제안의 바로가기는 출력 완료 후 문장 끝의 인라인 책 아이콘으로 표시한다.
  대사와 아이콘은 독립된 포커스/클릭 대상이며 대사는 Enter/Space로도 완성/진행한다.
  전체 문장과 인라인 아이콘 공간을 미리 확보해 출력 중 말풍선 높이가 변하지 않는다.

- ActivityAppsDialog는 활동 시간 버튼에서 여는 팝오버 내부 모달이다. services/activityApps.ts가 인정 목록/추가·제외/기본값 복원 및 요청 시 앱 탐색 command를 캡슐화한다. 실행 중·설치 목록 검색은 메모리에서 처리하며 저장 실패 시 기존 목록을 유지한다.
- DailyLearning은 오늘의 3문제, 문제 도감, 추가 학습 모드를 제공한다. 도감은 completion ID로 풀이 여부를 표시하며 임의 문항을 추가 학습 슬롯에서 연다. useDailyLearning이 Rust에 저장된 practice를 복원하고 일일 완료 표시는 별도로 유지한다.

- 공통 문제은행은 src/content/learning/bank.json이며 domain/learning.ts가 분야·문항 조회와 브라우저 미리보기의 선정 규칙을 제공한다. DailyLearning은 TCP 인덱스 대신 안정적인 문항 ID로 표시하고 도감의 분야/풀이 상태 필터를 함께 적용한다. 기본 학습과 추가 학습은 같은 문제은행을 사용한다.

- 용어 사전과 관련 용어 접기/펼치기는 동일한 bank.terms를 읽는다. LearningTermEntry가 등록된 용어 ID를 services/learning.ts에 넘겨 공식 출처를 연다. 분야와 이름·영문 원형·정의 검색은 화면에서 처리하며 열람 이력을 저장하지 않는다.
- PersonalAccuracy는 Rust에서 읽은 문항별 correct/incorrect 횟수로 표시만 계산한다. useDailyLearning은 답 저장 성공 후 통계를 다시 읽고, 통계 읽기 실패를 진행 저장 실패와 분리한다. 통계 없음과 로드 실패도 구분한다. 무한 모드는 일일 묶음과 별도의 기존 practice 슬롯을 그대로 사용한다.

## 분야 우선 학습 탐색

문제 도감의 지정 문항은 Rust가 practice.catalog=true로 저장한다. 일반 문제풀이는 문제풀이 이어하기로 표시하고 다음 문항의 분야로 컨텍스트를 동기화한다. 부제에 무한 모드 문구를 붙이지 않는다. 브라우저 미리보기는 domain/learning.ts의 동일한 분야 순서 규칙을 사용한다(ADR 0058). 앱 메뉴의 오늘의 3문제 항목은 제거하고 헤더 책 버튼과 말풍선 학습 버튼을 유지한다.

ADR 0057에 따라 DailyLearning은 메인 왼쪽의 320px 패널로 표시한다. 메인과 캐릭터를 함께 유지하고 학습을 닫으면 기존 통계·장치 패널 상태를 복원한다. 창 높이는 메인 콘텐츠 측정을 계속 사용하고 학습 본문·목록의 초과 내용은 내부 스크롤로 처리한다. 학습 활성 상태는 services/rundev.ts의 learningPanel 인자로 네이티브 창 레이아웃에 반영한다.

ADR 0055에 따라 DailyLearning의 page(hub/collection/daily/practice)와 kind(questions/terms)를 분리한다. 모든 새 진입은 hub이며 같은 page에서 kind만 바꾸면 분야와 현재 답을 유지한다. fieldDisplay는 bank.json의 같은 분야 목록에 아이콘·짧은 표시 이름·총 개수를 연결한다. 타일의 기본 아이콘은 16px, 보조 개수 아이콘과 숫자는 10px이다. 오늘의 3문제와 기존 무한 모드 이어가기는 같은 줄의 동작이며 새로운 수집/통계 이벤트를 만들지 않는다.

분야를 고르면 문제 목록과 용어 사전이 해당 범위를 공유한다. 범위를 지정한 무한 모드 시작은 services/learning.ts의 openLearningPractice(questionId?, fieldId?)로 캡슐화한다. 다음 문제 선정은 계속 Rust가 수행한다. 상단 홈은 RunDev 홈으로 돌아가며, 분야 선택 컨텍스트 버튼은 hub를 다시 표시한다.

오늘의 학습은 활성 상태의 로컬 자정 타이머와 창 포커스·가시성 복귀에서 Rust 상태를 다시 읽는다. 저장 중 갱신 요청은 저장이 끝난 뒤 처리한다. 일일 선정과 날짜 검증은 Rust가 소유한다(ADR 0056).

## 캐릭터 먼저 탐색하는 컬렉션

캐릭터 런타임은 `assets/runners/normalized`를 읽는다. master는 원본 보존용이고 ui 및 네이티브 트레이 Idle은 보정본에서 파생한다. 한 동작의 모든 프레임에 같은 배율·기준 이동을 적용하며 React에서 캐릭터별 추가 배율을 곱하지 않는다. 수영장 파티 버튜버는 원본의 넓은 카메라와 서핑보드를 고려한 동작별 배율을 CPU 파이프라인에서 적용한다. 로컬 작업실·CPU 파이프라인은 개발 시에만 실행한다(ADR 0061).

ADR 0062에 따라 retouched의 수정 포즈를 우선 사용하고 캐릭터별 공통 배율로 정규화한다. domain/runnerAnimation.ts는 content/runner-motion.json에서 포즈 순서·시간·방향을 읽는다. 같은 파일이 Python 출력과 브라우저 미리보기에도 포함된다. 들림의 일시 창 확대만 기존 네이티브 서비스 beginCharacterDrag(heldScale)에 전달하고 놓을 때 원래 설정 크기로 복원한다. 픽셀 캐릭터의 이진 알파·공통 팔레트와 뚱냥이의 부드러운 질감을 구분한다.

runner-motion.json의 effects에서 타자·채찍 강도를 정의한다. UI 애셋 생성 단계가 characterEffects.css와 작업실 effects.css를 같은 값으로 생성한다. CharacterWindow와 작업실은 이 CSS를 함께 사용하며 작업실의 일시 정지·한 프레임 기능은 CSSAnimation.currentTime을 제어한다. 시뮬레이터의 이동·타자·채찍·먹기는 브라우저 로컬 상태이며 OS 명령·활동 판정·XP 기록을 호출하지 않는다.

ADR 0059의 2026-12-09 후속 결정에 따라 RunnerCollectionDialog는 상단의 검색 가능한 정사각형 캐릭터 그리드를 유지하고 하단만 바꾸는 단일 화면이다. 하단 스킨은 가상 위치 키를 가진 중앙·좌우 카드로 순환하며 방향키와 클릭을 지원한다. 캐릭터나 보유 스킨 선택 즉시 services/rundev.ts의 equipRunnerSkin을 호출하고 성공 후 대시보드와 collection을 다시 읽는다. 잠긴 스킨은 중앙에서 해금 조건만 보여주며 장착하지 않는다. 저장 실패 시 기존 실제 장착의 빛나는 테두리를 유지한다. 브라우저 미리보기는 캐릭터별 loadout도 별도 localStorage에 보관한다. 스킨 보유 필터·개수 요약·별도 장착 버튼은 두지 않는다.

하단 표시·마우스 따라다니기 토글은 services/characterWindow.ts를 사용한다. App은 반환 상태와 character-window-state-changed 이벤트에서 visible/followPointer를 함께 갱신한다. 저장 중 중복 조작을 막고 실패 시 컬렉션에 오류를 표시한다. 브라우저 미리보기는 같은 상태를 미리보기 전용 localStorage와 로컬 이벤트로 동기화한다(ADR 0060).

runner-motion.json의 캐릭터별 walkFiles/feedFiles/feeding이 확장된 포즈 목록과 재생을 정의한다. CharacterWindow는 선택한 이미지들을 미리 디코딩하고 작업실은 원본·수정 세트 전체 준비 후 Blob URL로 재생한다. 앱의 네이티브 파일 삭제·활동 처리는 바뀌지 않는다.

캐릭터 스킨 시안은 작업실 manifest의 previewOnly/previewRecords로 구분하고 artifacts/trial-poses에만 출력한다. 앱의 normalized 애셋이나 RunnerSkinId·해금 목록으로 자동 유입되지 않는다.

바삭새우는 기본 새우와 Idle·먹기·이동 크기 및 Idle 세로 기준점을 맞춘다. 들림은 runner-motion.json의 외형별 heldScale을 포함한 최종 크기로 비교한다. 보정은 동작별 공통 카메라 배율로 수행하며 눈물과 부유 재생 설정은 유지한다.

산타 승인 후 santa는 일반 런타임 스킨으로 normalized/UI/트레이와 동일한 스킨 선택 경로를 사용한다. 새 의상 디자인 시트는 concepts와 별도 runner-skin-concepts.json에서 작업실에만 게시하며 앱 번들에서 불러오지 않는다. 물고기 선택의 미리보기 호환 복원은 서비스 경계에서 뚱냥이로 처리한다.
## 캐릭터의 로컬 화면 공간 분석

`QuietSpaceSettings`는 `services/characterWindow`를 통해 활성화와 OS 권한 상태만 읽고 바꾼다. 기본값은 꺼짐이다. 화면 픽셀·점유 격자·검출 좌표는 React로 전송하지 않는다. Rust `quiet_space`가 정지 지연·30초 제한·동시 작업 한 건·취소·오래된 결과 검증을 소유한다. `adapters/screen_capture`는 단발 OS 캡처, `screen_space`는 CPU 대비 격자와 캐릭터·말풍선 공간 탐색만 수행한다. 이동은 기존 네이티브 이동 루프에서 적용하며 별도의 창이나 서버를 추가하지 않는다(ADR 0066).
