# RunDev Agent Guide

이 문서는 RunDev 저장소에서 사람과 AI 코딩 에이전트가 따라야 할 기본 규칙이다.

## 제품 원칙

- RunDev는 Windows와 macOS를 지원하는 로컬 우선 트레이 앱이다.
- 사용자 활동 원문, 키 입력, 프롬프트, 소스 코드는 수집하지 않는다.
- React는 화면 표시만 담당하며 SQLite에 직접 접근하지 않는다.
- 활동 판정, XP 계산, 영속성, 트레이 상태는 Rust가 소유한다.
- 서버 기능은 명시적인 제품 결정 전까지 추가하지 않는다.

## 기술 경계

- 프론트엔드: `src/`
- 네이티브 애플리케이션: `src-tauri/src/`
- DB 마이그레이션: `src-tauri/migrations/`
- 트레이 애셋: `src-tauri/icons/tray/`
- 아키텍처 문서: `docs/architecture/`
- 결정 기록: `docs/decisions/`

프론트엔드에서 네이티브 기능이 필요하면 `src/services/`에 Tauri command 호출을
캡슐화한다. 컴포넌트에서 `invoke`를 직접 호출하지 않는다.

Rust 모듈은 다음 방향을 유지한다.

```text
Tauri command / tray
        ↓
application service
        ↓
domain logic
        ↓
database / OS adapter
```

도메인 로직이 Tauri window나 React 타입에 의존하면 안 된다.

## 개인정보 규칙

기본 수집 허용 범위:

- 활성 앱의 분류와 실행 시간
- 마지막 입력 이후 경과 시간
- 화면 잠금 여부
- 사용자가 명시적으로 연결한 AI 도구의 집계 사용량

기본 수집 금지 범위:

- 키 입력 내용
- 클립보드 내용
- 창 본문과 화면 캡처
- 프롬프트 및 응답 원문
- 소스 코드 내용

새로운 수집 항목은 구현 전에 ADR을 작성해야 한다.

ADR 0066의 `글씨 피해 머물기`는 사용자가 켠 경우에만 화면 한 장을 Rust 메모리에서
일시 분석하는 예외다. 화면과 파생 격자를 파일·DB·로그·진단·React·네트워크에
전달하지 않는다. 이동 시 취소하고 사용 후 버퍼를 지운다. 기본값은 꺼짐이다.

## DB 변경

- 기존 migration을 수정하지 않고 새 번호의 migration을 추가한다.
- React에서 SQLite를 직접 열지 않는다.
- XP 변경은 합계만 수정하지 않고 `xp_events` 원장에 기록한다.
- 외부 이벤트는 가능한 경우 `source_event_id`로 중복 처리를 막는다.

## UI 및 트레이

- 기본 창은 일반 데스크톱 창이 아닌 고정 크기 트레이 팝오버다.
- 타이틀바, 작업 표시줄 항목, 최대화/최소화 버튼을 추가하지 않는다.
- 좌클릭은 팝오버 토글, 우클릭은 네이티브 메뉴다.
- 트레이 애셋은 투명 32×32 PNG이며 실제 피사체는 안전 여백 안에 둔다.
- 플랫폼별 표현 차이가 생기면 Windows와 macOS 애셋/코드를 분리한다.

## 변경 후 검증

최소 검증:

```powershell
npm.cmd run version:check
npm.cmd run build
npm.cmd test
cargo check --manifest-path src-tauri/Cargo.toml
git diff --check
```

트레이 캔버스·패널 전환을 변경했다면 `docs/architecture/development.md`의 실제 Windows 창 검사(`node scripts/check-tray-canvas.cjs`, `--rapid`)도 수행한다. 미리보기만으로 네이티브 위치·잘림·성능 검증을 대체하지 않는다.

DB 또는 Rust 도메인 로직을 변경했다면:

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

의존성을 변경했다면:

```powershell
npm.cmd run audit:check
```

`audit:check`는 배포 의존성의 모든 취약점을 차단한다. 전체 의존성 검사에서는
사용자가 승인한 개발 전용 공지 `GHSA-fc5q-39xc-vjpf` 한 건만 2026-12-18 UTC 전까지
허용한다. 새 공지·배포 의존성·기한 만료는 실패하며 상세 근거는
`docs/releases/versioning.md`를 따른다. 원본 결과는 `npm.cmd audit`로 확인한다.

## 커밋 메시지

```text
feat(english-scope): 한글 설명
fix(english-scope): 한글 설명
docs(english-scope): 한글 설명
refactor(english-scope): 한글 설명
test(english-scope): 한글 설명
chore(english-scope): 한글 설명
```

- scope는 소문자 영어 kebab-case를 사용한다.
- 제목은 명령형으로 간결하게 쓴다.
- 서로 독립적인 기능은 가능한 한 별도 커밋으로 나눈다.

## 문서 동기화

다음 변경은 코드와 같은 PR/커밋에서 문서를 갱신한다.

- 기술 또는 데이터 소유권 결정: ADR
- 모듈 경계나 데이터 흐름 변경: architecture
- 실행 및 검증 명령 변경: README와 이 문서

앱 버전은 개별 파일을 직접 수정하지 않고 다음 명령으로 변경한다.

```powershell
npm.cmd run version:set -- X.Y.Z
```

버전 정책, CHANGELOG 형식 또는 릴리스 절차 변경은
`docs/releases/versioning.md`와 `CHANGELOG.md`를 함께 확인한다.

## 캐릭터 작업실

Forge 도구는 CPU 전용 개발 도구다. 기존 Codex 내장 이미지 도구 외에 유료 API·키 기반 생성·GPU·기본 auto 라우팅을 실행하지 않는다. 환경의 API 키는 사용 동의가 아니다. `npm.cmd run sprites:audit`, `npm.cmd run sprites:preview`와 `scripts/build-sprite-workbench.py`의 오프라인 허용 목록만 사용한다. 설치·재현 방법과 한계는 `docs/product/sprite-workbench.md` 및 ADR 0061을 따른다. 일반 빌드에서 Python/Forge를 자동 설치하거나 실행하지 않는다.

포즈 수정 원화는 내장 image_gen을 사용한다. `scripts/prepare-runner-retouches.py`는 검토한 원화의 셀 추출·패널 등록, `scripts/verify-runner-sprites.py`는 출력 검증만 CPU에서 수행한다. 원본 master는 보존하고 retouched 및 retouch-sources의 프롬프트·해시를 함께 갱신한다. runner-motion.json을 앱·미리보기·내보내기의 공통 재생 기준으로 사용한다(ADR 0062).

`npm.cmd run runners:ui`(일반 빌드 prebuild 포함)는 normalized에서 128px UI와 투명 32px 트레이 프레임을 함께 파생한다. 승인된 스킨만 런타임 목록에 추가하고, 의상 시안은 concepts 및 runner-skin-concepts.json으로 작업실에만 게시한다.

기존 작업실 manifest가 있으면 Forge venv Python으로 `scripts/build-sprite-workbench.py --variant coding-shrimp/crispy-shrimp`처럼 해당 스킨만 재생성할 수 있다. 이후 `scripts/verify-runner-sprites.py`로 전체 결과를 검사하고 `npm.cmd run runners:ui`로 파생 애셋을 갱신한다.

트레이 오버레이·캐릭터 던지기의 Windows 수동 통합 회귀 검사는 개발 문서의 CDP 환경에서 `node scripts/check-desktop-interactions.cjs`로 실행한다. 배포 빌드의 디버깅 포트나 창 권한을 추가하지 않는다.

골대 창을 변경했다면 같은 개발용 CDP 환경에서 `node scripts/check-character-goal.cjs`로 네이티브 배치·클릭 통과/포커스·골인 이벤트·만료를 확인한다. 생성 시 메인 UI 스레드에서 WebviewWindowBuilder를 동기 실행하지 않는다.
