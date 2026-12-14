# 네이티브 백엔드

## 트레이 전환

ADR 0069의 `tray::layout`이 메인 창 크기와 위치 전환을 한 경로에서 처리한다. 확장 시 높이를 먼저, 축소 시 가로 폭을 먼저 변경하며 새 generation이 오래된 전환을 중단한다. blocking worker가 화면 표시 주기(Windows DwmFlush) 또는 작업 시간을 뺀 프레임 간격으로 진행하며, 단계 시작만 웹뷰에 전달한다. `tray_widgets::Panels`는 독립적인 좌우 열림·요약 고정 상태를 `app_settings`에 저장한다. 위젯 표시 설정과 별개이며 활동·XP 원장을 변경하지 않는다.

## 로컬 메모장

ADR 0063과 migration 0018의 `local_notepad`는 사용자가 직접 작성한 Markdown, 저장 revision, sticky/always_on_top 설정을 보관한다. `notes`는 Tauri와 무관한 DB 서비스이며 낡은 revision 쓰기와 2MB 초과 문서를 거부한다. 창 설정 갱신은 문서 revision·본문을 덮어쓰지 않는다. 본문은 로그·활동·XP에 사용하지 않는다.

`notes_window`는 창의 지연 생성·표시·숨김과 현재 모니터 작업 영역의 가장자리 스냅을 담당한다. 스티키와 항상 위는 독립적이며 드래그/크기 조절은 항상 허용한다. Moved/Resized 이벤트의 generation으로 이전 예약을 취소하고 `window_pointer`의 일시적 버튼 상태로 놓기를 확인한 뒤 논리 24px 이내의 축만 스냅한다. 상하좌우와 모서리, 음수 좌표 모니터 및 DPI를 처리하며 위치가 바뀔 때만 이동해 이벤트 재귀를 막는다. OS 닫기 요청은 기본 종료를 막고 notes 웹뷰에 저장 후 숨김을 요청한다. 메인 트레이의 blur/크기 수명 정책은 유지한다.

## 부팅 순서

1. tracing subscriber를 초기화한다.
2. single-instance, autostart, notification, process, updater 플러그인을 등록한다.
3. 앱 데이터 디렉터리를 생성한다.
4. SQLite pool을 열고 migration을 실행한다.
5. pool을 Tauri managed state로 등록하고 캐릭터 창의 표시 여부와 위치를 복원한다.
6. 집중시간, 키보드 횟수, Claude Code 로컬 OpenTelemetry 수집기를 시작한다.
7. Codex 사용량 동기화 worker를 시작한다.
8. 동의된 Cursor 사용량 동기화 worker를 시작한다.
8. HostMetricsService(시스템 상태 strip)를 시작한다.
9. 트레이 메뉴와 애니메이션을 시작한다.
10. command handler를 노출한다.

macOS에서는 부팅 시 `ActivationPolicy::Accessory`를 설정하고, 번들
`Info.plist`에 `LSUIElement`를 넣어 Dock과 Cmd+Tab에 표시되지 않게 한다.
Windows의 `skipTaskbar`는 작업 표시줄만 제어하며 macOS Dock에는 영향을 주지
않는다.

Updater는 GitHub Releases의 `latest.json`을 endpoint로 사용한다. 공개키는
`tauri.conf.json`에 포함하고, 릴리스 서명은 GitHub Actions secret의 비밀키로
수행한다. 자세한 결정은 ADR 0013을 본다.

## 모듈

### `window_lifecycle`

팝오버의 너비는 `tray`가 선택한 논리 너비(320/372/492)를 보관한다. 콘텐츠 높이
갱신은 OS가 아직 적용하지 않은 이전 `outer_size().width`를 재사용하지 않고 이
너비에 현재 DPI 배율을 적용해 크기 전체를 설정한다. 프론트엔드는 재열기 때
고정·펼침 상태를 다시 동기화해 캐시된 창에도 같은 너비를 적용한다.

- 설정의 세 창을 자동 생성하지 않고 필요할 때 `from_config`로 생성한다.
- 메인 창을 숨기면 30초 유예 후 파괴하고 다시 열면 예약을 취소한다.
- 캐릭터를 끄면 위치를 저장하고 급여·캐릭터 창을 파괴한다.
- 마지막 웹뷰 파괴로 앱이 종료되지 않도록 수집·트레이 수명을 분리한다.
- 급여 창은 캐릭터 표시·설정 존재 조건에서만 생성하고 창이 없으면 위치·급여 조회를 생략한다.

### `database`

- SQLite WAL, `synchronous=NORMAL`, 10초 busy timeout과 단일 pooled connection 구성
- 앱 내부 쓰기는 단일 연결에서 직렬화하고 외부 읽기는 WAL snapshot으로 분리
- SQLite 연결 옵션과 migration 실행
- `AppState`를 통한 pool 공유
- DB 경로: OS별 Tauri app data directory의 `rundev.db`

### `commands`

- React에 노출되는 직렬화 경계
- 현재 command:
  - `get_daily_summary`
  - `get_character_state`
- 내부 오류를 현재는 문자열로 변환한다. 오류 종류가 늘어나면 안정적인 command
  error enum을 도입한다.

### `diagnostics`

- 앱 데이터 디렉터리의 `diagnostics/rundev-diagnostics.jsonl`에 명시적으로 허용한
  진단 이벤트만 기록
- 1 MiB 단위 회전과 현재 파일 포함 최근 3개 유지
- 30초 runtime heartbeat와 activity, keyboard, host metrics, battery, tray의 마지막 정상
  시각을 `runtime-state.json`에 기록하고 정상 종료 시 clean 상태로 전환
- 다음 시작에서 이전 running state를 `previous-runtime-state.json`으로 보존하고 개발 중
  자동 재시작과 장시간 뒤 비정상 종료를 구분
- Windows 치명 예외는 스택 포인터만 남기는 필터 덤프를 최근 2개까지 로컬 보관하고,
  macOS는 운영체제 DiagnosticReports의 `.ips`를 사용
- 키 값, 입력 순서, 창 제목, 파일 경로, 프롬프트, 응답, 계정·인증정보 기록 금지
- 자동 전송 없이 `open_diagnostics_folder` command로 사용자가 직접 폴더를 열어 공유

### `keyboard`

- Windows Raw Input 메시지 창과 macOS listen-only event tap 관리
- Windows는 정렬된 `RAWINPUT` 버퍼만 사용하고 저수준 키보드 훅을 중복 등록하지 않음
- 자동 반복과 단독 보조키 제외
- 키 값이나 입력 순서를 보존하지 않고 횟수 신호만 일별로 저장
- 2,000회 단위 XP 원장 기록과 `daily_activity_metrics` 갱신
- 250ms 단위 `keyboard-activity-updated` 이벤트와 5초 단위 SQLite 합계 저장
- 키 종류나 내용을 포함하지 않는 일회성 `keyboard-typing-pulse`를 승인된 key-down마다
  캐릭터 창에 전달하며 pulse 자체는 저장하지 않음
- macOS Input Monitoring 권한 상태 및 설정 화면 연결
- 앱 교체 후 권한 복구 시 TCC 등록과 `keyboard.macos.permission_prompted` 안내
  상태를 함께 초기화하고 재시작 뒤 권한을 다시 요청
- macOS event tap 비활성화 이벤트를 감지해 tap을 다시 활성화
- macOS 권한 preflight 결과와 별개로 listen-only event tap 생성을 직접 시도하고,
  tap 생성 성공을 실제 입력 감지 가능 상태의 기준으로 사용

### `activity`

- Windows 실행 파일명과 macOS bundle identifier를 내장 개발 앱 카탈로그로 분류
- 1초 단위 활성 앱·idle 상태 확인과 5분 idle 중단
- 비개발 앱 전환, 화면 잠금, 날짜 변경 시 현재 세션 종료
- 실행된 tick만 누적하여 절전 중 경과 시간을 제외
- 매초 `focus-activity-updated` 이벤트로 전면 앱 표시 이름, 사용자 활성 여부,
  개발 도구 여부를 React에 전달하고 10초 단위로 SQLite 세션 갱신
- `get_focus_activity_today` command로 마지막 개발 도구와 오늘의 앱별 합계 조회
- `get_activity_history` command로 최근 20주의 날짜별 개발시간과 잔디 강도 조회
- 30분 단위 10 XP를 `focus_milestone` 원장 이벤트로 멱등 지급
- 앱 식별자 외 창 제목, 파일 경로, URL은 수집하지 않음

### `tray`

- 단일 트레이 인스턴스 생성
- 좌클릭 팝오버 위치 계산
- 우클릭 네이티브 메뉴
- 네이티브 메뉴에서 캐릭터 창 표시 여부 전환
- 트레이 우클릭 메뉴에서 포인터 따라다니기 상태 표시 및 전환
- 트레이 가운데 클릭으로 따라다니는 캐릭터 즉시 숨김
- 트레이 아이콘 애니메이션

### `character_window`

- 테두리 없는 투명 `character` 창의 표시·숨김과 마지막 위치 복원
- 표시 여부, 수동 위치와 포인터 따라다니기 설정을 `app_settings`에 저장
- 우클릭 네이티브 메뉴와 전역 포인터 우하단을 따르는 창 이동 루프 소유
- 모니터 자유 이동은 Rust가 현재 모니터의 work area 안에서 목표 좌표, 방향, 대기 시간을 계산하고 창을 이동한다. 포인터 따라다니기와는 상호 배타적이다.
- 자유 이동 중 이동 여부와 방향만 event로 React에 전달하며, 수동 드래그와 파일 드롭 중에는 이동 루프를 일시정지한다.
- 전역 포인터 좌표는 활성화 중 창 배치에만 사용하고 저장·로그·React 전달 금지
- 파일 드롭 중에는 Rust가 이동 잠금과 48→88 logical px 임시 창 크기의 보간을 소유한다.
  `file_drop` adapter는 드롭된 regular file만 Windows Recycle Bin 또는 macOS Trash로
  이동하며 경로를 저장하거나 진단 로그에 기록하지 않는다.
- 수동 플로팅 상태의 더블클릭 채찍질은 기존 `record_whip` 원장을 재사용하며,
  별도의 XP 이벤트나 캐릭터 전용 원장을 만들지 않는다.

### `host_metrics`

- CPU·메모리·온도·디스크·배터리·네트워크 활동을 표시용으로만 샘플링한다
- 앱 수명 동안 단일 루프이며 SQLite에 쓰지 않는다
- `system-stats-updated` 이벤트와 `get_system_stats` 스냅샷 command를 제공한다
- 자세한 범위는 ADR 0014를 본다

상세 패널에는 논리 CPU 수, 메모리·주 저장 장치의 전체/사용/가용 용량과 실행 후
최고 온도를 함께 제공한다. 수집 경계는 ADR 0014와 ADR 0017을 따른다.

### `whip`

- 팝오버 헤더 캐릭터 클릭의 로컬 일별 횟수만 원자 UPSERT로 저장한다
- `record_whip` / `get_whip_stats` command를 제공하며 XP·채팅·이벤트 버스와 연결하지 않는다
- 자세한 범위는 ADR 0015를 본다

## DB 스키마

```mermaid
erDiagram
    ACTIVITY_SESSIONS {
        text id PK
        text started_at
        text ended_at
        integer active_seconds
        text activity_type
        text source
    }
    AI_USAGE_EVENTS {
        text id PK
        text provider
        text occurred_at
        integer input_tokens
        integer output_tokens
        integer cached_tokens
        text source
        text confidence
    }
    XP_EVENTS {
        text id PK
        text occurred_at
        text event_type
        integer amount
        text source_event_id UK
    }
    CHARACTER_STATE {
        integer id PK
        integer level
        integer total_xp
        text current_form
    }
    APP_SETTINGS {
        text key PK
        text value
    }
    KEYBOARD_DAILY_STATS {
        text local_date PK
        integer press_count
        integer rewarded_milestones
        text updated_at
    }
    DAILY_ACTIVITY_METRICS {
        text local_date PK
        text metric_type PK
        text source PK
        integer value
        text updated_at
    }
```

시간은 현재 ISO-8601 문자열로 저장한다. 활동 수집 구현 시 UTC 저장과 로컬 날짜
집계 경계를 테스트로 고정해야 한다.

## 플랫폼 경계

Windows 집중시간:

- `GetForegroundWindow`
- `GetWindowThreadProcessId`
- `GetLastInputInfo`
- `GetTickCount`
- `LockApp.exe`와 `LogonUI.exe` 잠금 화면 판별

macOS 집중시간:

- `NSWorkspace`
- `CGEventSource`
- `loginwindow` 잠금 화면 판별
- 활성 앱 분류와 idle 조회에는 Accessibility 권한이 필요하지 않음

현재 두 플랫폼 모두 1초 polling 결과를 공통 도메인 타입으로 정규화한다. Tokio의
`MissedTickBehavior::Skip`을 사용하므로 절전 중 누락된 tick을 깨어난 뒤 몰아서
집계하지 않는다.

## AI 사용량 수집

`adapters::codex`는 별도 `codex app-server` 프로세스와 JSON-RPC로 통신한다.
앱 시작 직후와 5분 간격으로 `account/usage/read`를 호출하고 날짜별 누적값을
`ai_usage_snapshots`에 저장한다. 어댑터의 마지막 성공 시각과 오류는
`ai_adapter_state`에 저장한다.
기본 상태는 미연동이며 사용자가 UI의 연동 버튼을 누르기 전에는 Codex
프로세스를 시작하거나 계정 사용량을 조회하지 않는다.
연동 버튼은 먼저 `account/read`만 호출해 로그인 계정, 인증 방식, 요금제와
기본/사용자 지정 `CODEX_HOME` 여부를 보여준다. 사용자가 확인한 뒤에만 설정을
활성화하고 첫 사용량 동기화를 수행한다.

일별 총 토큰은 해당 날짜의 최신 공식 스냅샷을 사용한다. 향후 요청별
OpenTelemetry 이벤트를 추가하더라도 스냅샷과 이벤트 합계를 서로 더하지 않는다.
어댑터는 Codex 인증정보, 프롬프트, 응답, 원본 JSON을 저장하지 않는다.

## Cursor 사용량 동기화

Cursor 어댑터는 동의와 연동이 모두 활성화된 경우에만 로컬 로그인 DB의 인증 key
하나를 read-only로 읽는다. 네트워크 클라이언트는 redirect를 차단하고
`cursor.com`의 고정 endpoint만 호출한다. 계정·오늘 집계·현재 주기 한도 결과는
계정별 스냅샷으로 저장하며 인증정보와 원본 응답은 저장하지 않는다.

백그라운드 주기는 300초다. 트레이에서 팝오버를 표시할 때는 60초 최소 간격과
single-flight를 적용해 Codex와 Cursor를 병렬 갱신한다.

트레이 애니메이션과 키보드 집계 타이머는 절전 중 놓친 tick을 복귀 후 재생하지 않고
건너뛴다. 트레이 팝오버가 숨겨진 동안 아이콘 갱신은 850ms로 낮추며 30초 이상의
wall-clock 공백 직후 첫 아이콘 교체도 건너뛴다. 호스트 메트릭은 같은 공백을 절전
복귀로 간주해 CPU, 네트워크, 디스크, 온도 소스를 다시 만든다. 배터리는 60초마다
Windows `GetSystemPowerStatus` 또는 격리된 macOS `pmset -g batt` 결과로 갱신한다.
## Claude Code 사용량 수집

`adapters/claude.rs`는 루프백 주소의 OTLP/HTTP JSON 수집기를 실행한다. 사용자가
연동한 경우에만 비밀 헤더가 일치하는 `claude_code.api_request` 로그를 받아
`ai_usage_events`에 저장한다. 프론트엔드는 SQLite나 수집기에 직접 접근하지 않고
Tauri command로 오늘 합계와 연결 상태만 조회한다.

연동과 해제는 Claude 설정의 기존 값을 보존하며, RunDev가 기록한 값이 사용자가
따로 변경되지 않았을 때에만 원래 값으로 되돌린다.

## AI 한도 표시와 보상 종료

AI 계정 한도 사용률과 초기화 시각은 `adapters/usage_limits`가 표시용으로 조회한다.
토큰 기반 XP 서비스 및 동기화 command는 제거했다. 공통 XP 지급 서비스도 새
`ai_usage_milestone` 지급을 거부한다. 기존 원장과 마일스톤 테이블은 이력으로 보존한다.
AI 보상 전용 `context-runner`는 활성 특성 및 사용 포인트 계산에서 제외하므로 기존
투자 포인트를 다시 사용할 수 있다. 레벨 데이터는 보존한다(ADR 0044).

## 활동 통계와 특성

`progression` 서비스는 기존 로컬 원장에서 일간·주간 시간대 통계를 계산하고 캐릭터
레벨마다 획득 가능한 특성 포인트를 산출한다. 5레벨 단위로 강화 비용이 증가하며,
특성 레벨은 `character_traits`, 1 XP보다 작은 보너스 잔여분은
`trait_bonus_accumulators`에 저장한다. 재장전의 날짜별 지급 여부는
`trait_daily_rewards`로 중복을 막는다. 실제 추가 XP는 기존 `xp_events` 원장과
`character_state`를 함께 갱신한다.

반복형 특성의 보너스는 레벨당 500 basis point(5%)이며, 재장전은 활동일의 첫 집중
마일스톤에 레벨당 20,000 basis-point XP(2 XP)를 지급한다. Rust가 현재·다음 효과와
10 XP 마일스톤 환산값을 함께 반환하고 React는 이 값을 그대로 표시한다. 다음 보상
안내에는 특성별 소수 XP 잔여분과 당일 재장전 지급 여부를 반영한 정수 지급량도
포함한다.
## Learning 창

`learning_window`는 앱 메뉴 command와 캐릭터 네이티브 메뉴의 공통 진입점이다.
`window_lifecycle::ensure`로 `learning` 창을 지연 생성/재사용하고, 표시와 포커스에
성공한 뒤 `hide_main`으로 팝오버를 닫는다. Learning의 닫기 요청은 기존 팝오버의
hide 정책과 구분해 WebView를 해제한다. 학습 내용은 ADR 0048의 임시 검증 범위다.

`learning` service는 ADR 0049에 따라 명시적으로 확인한 문항의 ID/최초 풀이 시각을
`learning_completions`에 저장한다. command가 service를 호출하며, service는 허용된
버전별 문항 ID를 검증한 뒤 OX 묶음도 하나의 transaction으로 기록한다. 중복 제출은
최초 시각과 개수를 바꾸지 않으며, 응답 원문·정오답·XP는 저장하거나 변경하지 않는다.

## 데일리 간편 학습

ADR 0057의 learningPanel 레이아웃에서는 기존 main 창을 왼쪽으로 확장해 총 640 논리 픽셀을 사용한다. 세로 높이는 메인 콘텐츠 측정을 그대로 사용하고 DPI 및 작업 영역에 맞춘다. 높이 갱신은 LAYOUT_WIDTH에 저장한 학습 너비를 유지한다. 별도 학습 창을 생성하지 않는다.

컬렉션의 명시적 장착은 ADR 0059를 따른다. runner_skins::equip_skin이 보유 여부를 검증하고 스킨 loadout과 선택 캐릭터를 한 transaction에서 저장한다. command는 성공한 선택만 기존 runner-selection-changed 이벤트와 트레이에 반영한다.

- daily_learning service가 하루 3문제 선정과 현재 문항/선택의 로컬 영속성을 소유한다.
  get_daily_learning, answer_daily_learning, next_daily_learning은 이 service만 호출한다.
- migration 0016의 단일 진행 슬롯에 묶음 날짜, 버전 있는 문항 ID 목록, cursor와 현재
  O/X/모르겠어요 enum을 저장한다. 선택과 completion 원장 기록은 하나의 transaction이다.
- 묶음 날짜가 로컬 오늘보다 이전이면 미완료여도 새 3문제로 교체하고 직전 묶음 문항은 우선 제외한다. 날짜·문항 ID를 검증하고 중복 답변/다음 요청이
  두 번 이동하거나 완료 사실을 중복 생성하지 않도록 한다. 다음 이동 시 선택을 지운다.
- learning_window의 open_learning은 별도 창을 생성하지 않고 main 트레이를 표시한다.
  AtomicBool의 일회성 요청을 main의 리스너와 초기 마운트에서 소비한다.

- 갱신은 묶음 date를 기준으로 한다. completedDate는 호환용 완료 메타데이터로 유지한다.
  같은 날짜 재열기와 시계 역행에는 현재 묶음을 유지한다. 무한 모드 및 누적 기록은 보존한다. ADR 0056을 따른다.

## 사용자 지정 활동 앱

activity/settings는 app_settings의 activity.app_overrides에 사용자 추가/기본 앱 제외만 저장한다. activity/catalog의 플랫폼 기본 목록과 병합하며 매 활동 샘플에서 반영한다. 앱 변경 시 기존 세션은 일반 앱 전환과 동일하게 닫혀 기존 시간과 XP를 유지한다. 초기화는 이 설정 키만 삭제한다. activity/discovery는 사용자 요청에 한해 OS 목록을 blocking worker에서 읽고 앱 이름/식별자만 반환한다. Windows는 시작 메뉴 실행 파일 바로가기/전면 창 있는 프로세스, macOS는 Applications 번들/NSWorkspace 실행 앱을 사용한다. ADR 0052를 따른다.

## 추가 학습과 문제 도감

ADR 0058에 따라 명시적 문항 선택은 practice.catalog=true로 구분한다. catalog 진행의 다음 문항은 현재 분야 미풀이 → 다음 분야 미풀이 → 문항·분야 순서 복습으로 선정하며, 새 문항의 field_id도 같은 transaction에서 저장한다. 기존 JSON의 누락 필드는 false로 읽어 명시적 분야별 무한 모드의 호환성을 유지한다.

daily_learning은 단일 JSON 슬롯의 선택적 practice 필드에 추가 학습 문항/답 선택을 저장한다. 도감에서 지정한 문항 또는 미풀이 우선 문항을 열며, 모두 푼 뒤에는 순환한다. 답 선택과 completion 기록은 한 transaction이고 daily cursor/completedDate와 XP는 변경하지 않는다. 일일 갱신에도 practice를 유지한다. ADR 0051을 따른다.

## 공통 학습 문제은행

ADR 0053에 따라 learning service가 src/content/learning/bank.json을 include_str!로 패키지에 포함한다. 현재 문항/분야와 근거 URL의 단일 기준이며 기존 TCP completion ID를 보존한다. daily_learning의 미풀이/복습 선정은 가능한 한 분야가 다른 문제를 우선한다. 기왕 시작한 묶음은 그대로 유지하고 새 묶음부터 반영한다. 도감에서 고른 모든 분야의 문항을 기존 practice 슬롯으로 저장한다. open_learning_reference는 등록된 문항 ID에 해당하는 HTTPS 근거만 열고, 기존 RFC 절 번호도 호환한다.

## 문항별 정답률과 공식 용어 링크

ADR 0054 및 migration 0017의 learning_question_stats는 문항 ID별 correct_count/incorrect_count를 소유한다. daily_learning의 첫 O/X 답변에서 learning::record_answer가 패키지 정답과 비교한다. 통계·현재 답·completion 기록은 같은 transaction으로 저장하며 동일 슬롯의 재제출은 횟수를 올리지 않는다. 모르겠어요는 제외하고, 기존 완료 기록은 정오답으로 이관하지 않는다. get_learning_stats는 횟수를 반환하며 점수/XP/외부 전송은 없다. 종전 문서의 정오답 미보관 결정은 이 집계 범위에 한해 변경되며 개별 회차 이력은 보관하지 않는다.

공식 근거 URL은 문항 및 용어의 등록 ID에 한해 조회한다. term ID는 completion이나 정답률의 허용 문항으로 취급하지 않는다. 용어 데이터도 공통 JSON에 포함하고 Rust가 질문-용어 연결을 초기화 때 검증한다.

## 분야별 무한 모드

ADR 0055의 practice.fieldId는 선택적 JSON 필드다. 예전 슬롯은 전체 분야로 읽는다. open_practice는 범위 지정 없이 기존 슬롯을 이어가며, open_practice_in_field는 실제 분야 또는 명시적인 all 범위를 검증한다. 지정 문항이 분야에 속하지 않으면 쓰지 않는다. 해당 분야에서 미풀이 우선으로 고르고 모두 푼 뒤 순환하며, 한 문항만 있는 분야도 다음 회차로 계속 풀 수 있다. 다음 회차는 선택을 지우고 분야를 유지한다. daily cursor와 정답률의 집계/중복 방지 규칙은 그대로다.

## 캐릭터 컬렉션의 명시적 장착

컬렉션의 명시적 장착은 ADR 0059를 따른다. runner_skins::equip_skin이 보유 여부를 검증하고 스킨 loadout과 선택 캐릭터를 한 transaction에서 저장한다. command는 성공한 선택만 기존 runner-selection-changed 이벤트와 트레이에 반영한다.

ADR 0060에 따라 set_pointer_following은 기존 네이티브 메뉴와 공통 application 함수를 사용한다. 추종을 켤 때 필요한 캐릭터 표시와 자유 이동 해제를 Rust에서 수행하고 CharacterWindowState를 반환·전파한다. 캐릭터는 focus=false로 생성하며, 표시·추종 작업은 window_lifecycle의 중첩 가능한 포커스 guard로 열려 있던 메인을 유지한다. 일반 blur는 짧은 지연 후 포커스·창 generation을 재확인하고 숨긴다. 외부 클릭의 hide 정책은 그대로 유지한다. 캐릭터 우클릭 메뉴에는 학습 진입점을 두지 않는다.

해커 지망생의 배회는 runner-motion.json의 walkStridePx·walkMs·walkFiles에서 한 주기의 이동 속도를 계산한다. 네이티브가 물리 창 크기를 적용해 위치를 소유하며, 일정한 걷기 속도와 평면 경로를 사용한다. 긴 무작위 목표점은 8초 분량의 거리로 줄여 시간 상한 때문에 보폭보다 빨라지지 않게 한다. 다른 캐릭터의 기존 배회와 마우스 따라다니기 경로는 유지한다. 새 수집·영속성 항목은 없다(ADR 0062).
