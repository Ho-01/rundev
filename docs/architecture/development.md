# 개발 및 검증

## 요구 사항

- Node.js 22 이상
- npm 10 이상
- Rust stable
- Windows: WebView2
- macOS 빌드: Xcode command line tools

## 설치와 실행

```powershell
npm.cmd install
npm.cmd run tauri dev
```

앱은 창이 아닌 트레이에서 시작한다. 기존 개발 프로세스가 남아 포트 충돌이 나면
실행한 터미널에서 `Ctrl+C`로 종료한다.

UI만 확인:

```powershell
npm.cmd run dev
```

브라우저 모드에서는 SQLite 대신 preview 데이터가 표시된다.

## 검증

```powershell
npm.cmd run version:check
npm.cmd run build
npm.cmd test
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml --lib
npm.cmd audit
git diff --check
```

`v*` 릴리스 태그를 만들기 전에는 태그와 앱 버전도 검증한다.

```powershell
npm.cmd run version:check-tag -- v0.2.0
```

## 트레이 프레임 생성

ImageGen에서 만든 마젠타 chroma-key 4열 스프라이트를 입력으로 사용한다.

```powershell
npm.cmd run tray:frames -- <sprite.png> src-tauri/icons/tray/coding
```

개발자 캐릭터는 `src/assets/runners/master/`의 256×256 프레임을 화면 표시의 원본으로
사용한다. UI용 128×128 프레임은 다음 명령으로 생성하며 `npm.cmd run build`
실행 전에도 자동으로 갱신된다.

```powershell
npm.cmd run runners:ui
```

개발자 캐릭터 애니메이션은 노트북의 위치·크기·각도를 모든 프레임에서 유지한다. 얼굴과
몸통은 1–2픽셀 범위에서 자연스럽게 움직이고, 손이나 지느러미가 좌우 교대로
키보드를 누르는 완전한 프레임으로 제작한다. 프레임 일부를 사각형으로 잘라 붙이지
않으며 기본 루프는 `누름 → 중립 → 반대쪽 누름 → 중립` 순서를 사용한다.
README GIF에는 disposal method 2(배경 복원)를 적용해 투명 프레임 사이에 이전
실루엣이 잔상으로 남지 않게 한다.

React는 `src/assets/runners/ui/`만 사용하고 네이티브 트레이는
`src-tauri/icons/tray/`의 32×32 전용 애셋만 사용한다. 화면에서 트레이 프레임을
확대해 사용하지 않는다.

README에 들어가는 상태별 화면과 개발자 캐릭터 GIF는 실제 사용자 데이터 대신 URL의 고정
미리보기 시나리오를 사용한다.

```powershell
npm.cmd run build
npm.cmd run docs:assets
```

생성 결과는 `docs/assets/readme/`에 저장한다. UI나 트레이 개발자 캐릭터 변경이 `main`에
푸시되면 `readme-assets.yml`이 같은 명령을 실행하고, 결과가 달라졌을 때만
`github-actions[bot]` 커밋을 만든다.

출력:

```text
src-tauri/icons/tray/coding/
├─ 01.png
├─ 02.png
├─ 03.png
└─ 04.png
```

각 프레임은 투명한 32×32 PNG다. 생성 후 실제 Windows 배율 100%, 125%, 150%와
macOS Retina에서 확인한다.

## macOS resource budget

Use a release build and Activity Monitor's 60-second average when checking CPU. macOS
reports 100% as one fully occupied logical CPU core, so short animation spikes are less
important than sustained idle usage.

| Scenario | Target average CPU | Expected behavior |
| --- | ---: | --- |
| Both windows hidden | below 1% | no React animation or dashboard refresh; 10-second host sampling |
| Floating character idle | below 2% | character advances at 170 ms only while visible |
| Typing animation | below 5% | event-driven animation, no permanent 60 fps loop |
| Pointer following | below 5% | pointer position sampled at about 30 fps |
| Main popover open | below 5% | dashboard refresh and 3-second summary sampling |
| System details open | below 8% | 1-second detailed host sampling |

Record CPU, Energy Impact, memory, and thread count after one minute in every scenario.
If an idle target regresses, first inspect recurring `requestAnimationFrame`, React timers,
OS polling intervals, and image decoding. Do not reduce activity/keyboard privacy guarantees
to improve these numbers.

The desktop app icon is generated from the checked-in reference image. The macOS bundle
uses a separately authored ICNS so its native size slots are preserved. Regenerate all
platform variants after changing either source:

```powershell
npm.cmd run icons:app
```

- source image: `src-tauri/app-icon-reference.jpg`
- macOS source icon: `src-tauri/app-icon-macos.icns`
- generated composition: `src-tauri/app-icon-source.png`
- bundle outputs: `src-tauri/icons/`

## migration

- 파일명은 `NNNN_description.sql` 형식을 사용한다.
- 배포되었거나 커밋된 migration은 수정하지 않는다.
- 스키마 변경에는 쿼리와 migration 검증 테스트를 함께 추가한다.

## 플랫폼 검증 체크리스트

Windows:

- 트레이 아이콘 하나만 표시
- 좌클릭 위치와 우클릭 메뉴
- 작업 표시줄 위/아래/좌/우
- 다중 모니터와 배율
- 창 포커스 상실 시 숨김

macOS:

- template icon 색상
- 메뉴바 아래 팝오버 위치
- Retina 프레임 선명도
- 잠금/절전 복귀
- Accessibility 권한 없이 가능한 기본 기능

## 자동 검증

### Windows 트레이 전환의 실제 창 검사

트레이 캔버스·패널 전환 변경은 브라우저 미리보기만으로 끝내지 않는다. 개발 빌드를 WebView2 CDP에 연결해 실제 창 위치/크기, 메인 좌표, 투명 배경, 전환 프레임 간격을 검사한다. 빌드·테스트를 병행하면 프레임 계측을 왜곡하므로 모두 끝난 뒤 실행한다.

```powershell
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9222 --remote-debugging-address=127.0.0.1'
npm.cmd run tauri -- dev --no-watch
# 트레이를 열고, 별도 터미널에서 실행
node scripts/check-tray-canvas.cjs
node scripts/check-tray-canvas.cjs --rapid
```

이 검사는 개발 빌드에서만 허용되는 `set_tray_test_mode`로 검사 중 창의 자동 숨김을 잠시 막는다. 배포 빌드에서는 해당 명령을 거부한다. Core 창 표시·포커스 권한을 추가하지 않는다. 현재 위젯과 패널 표시 설정을 `tmp/tray-canvas-preferences-backup.json`에 백업하고 finally에서 복원한다. 앱이 중단되면 백업을 보존하고 설정을 복원한 뒤 재검사한다. 검사 종료 후 앱을 종료하고 환경 변수를 제거한 일반 로컬 앱으로 다시 기동한다. CDP 포트는 배포 설정에 포함하지 않는다.

```powershell
Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
```

- `CI`: PR과 `main` 푸시에서 Windows 빌드, 프론트/Rust 테스트, 버전 일치와 npm
  audit을 검사한다.
- `macOS test build`: 릴리스 태그에서 Apple Silicon과 Intel용 DMG를 각각 만든다.
- `Release RunDev`: `v*` 태그에서 태그와 앱 버전을 확인하고 Windows NSIS와 macOS
  두 macOS DMG를 GitHub Release 자산으로 업로드한다.

작은 트레이의 모달·메뉴와 던지기는 같은 개발용 CDP 환경에서 `node scripts/check-desktop-interactions.cjs`로 검사한다. 서랍을 포함한 5개 패널 조합에서 모달·메뉴의 가로·세로 경계와 높이 복원을 확인하고 캐릭터 비행·감속·벽 반사·파일 드롭 취소를 검증한다. 테스트용 비행은 위치를 원상 복원하며 비행 전 설정을 보존한다.

골대 창은 같은 개발용 CDP 환경에서 `node scripts/check-character-goal.cjs`로 검사한다. 물리 마우스를 조작하지 않고 디버그 전용 미리보기 명령으로 실제 배치·골인 판정·반동·만료를 검증한다. 골대의 모니터 내부 배치와 포커스 불가 상태를 확인하고 캐릭터 표시·따라다니기·배회 설정을 finally에서 복원한다. 배포 빌드에서는 미리보기 명령을 거부한다. 그물의 방향별 화면 효과는 개발 서버의 `/#goal-preview`에서 확인할 수 있다.

README 트레이 캡처는 숨겨진 사이드패널까지 포함한 캔버스를 브라우저 뷰포트 안에 배치한 뒤 `.popover-main` 영역만 잘라 저장한다. 글꼴과 전환이 준비된 후 캡처하고 단색 이미지는 저장 전에 실패시켜 흰 화면이 문서에 반영되지 않게 한다.


### 로컬 의존성 탐색 범위

앱의 Vite 의존성 최적화 시작점은 루트 `index.html`로 고정한다. `tmp/`의 이전 앱
사본과 독립 시안, 작업실·제품 사이트의 HTML을 앱 시작점으로 자동 탐색하지 않는다.
파일 감시에서도 `tmp/`, `artifacts/`, `.codex-attachments/`, `website/` 및 네이티브
디렉터리를 제외해 보관 사본과 WebView 검사 프로필의 대량 파일 탐색을 막는다.
이 파일들은 각 미리보기 서버에서 따로 열 수 있으며 앱 빌드 입력에 추가되지 않는다.

던지기 회귀 검사는 표시용 충전 이벤트를 실제 캐릭터 WebView에 보내 재생 속도가
올라가고 비행 전환에도 같은 합성 애니메이션이 유지되는지 확인한다. 원시 커서로
계산하는 회전 축적·인계·감쇠는 Rust 도메인 테스트에서 별도로 검증한다.
