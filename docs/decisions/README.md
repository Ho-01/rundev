# Architecture Decision Records

ADR은 이미 내려진 중요한 기술 결정을 기록한다. 결정이 바뀌어도 기존 문서를
삭제하거나 내용을 반대로 고치지 않고, 새로운 ADR에서 이전 결정을 대체한다.

## 상태

- `Proposed`: 검토 중
- `Accepted`: 현재 적용 중
- `Superseded`: 새로운 ADR로 대체됨
- `Deprecated`: 더 이상 권장하지 않음

## 목록

| 번호 | 결정 | 상태 |
| --- | --- | --- |
| [0001](0001-desktop-stack.md) | Tauri 2 기반 데스크톱 스택 | Accepted |
| [0002](0002-local-first-data-ownership.md) | Rust가 로컬 데이터를 소유 | Accepted |
| [0003](0003-tray-popover-lifecycle.md) | 트레이 팝오버 수명주기 | Accepted |
| [0004](0004-event-ledger-xp.md) | 이벤트 원장 기반 XP | Accepted |
| [0005](0005-privacy-minimal-collection.md) | 개인정보 최소 수집 | Accepted |
| [0006](0006-png-frame-tray-animation.md) | PNG 프레임 트레이 애니메이션 | Accepted |
| [0007](0007-ai-usage-observation-model.md) | AI 사용량 이벤트와 스냅샷 분리 | Accepted |
| [0008](0008-claude-opentelemetry-usage.md) | Claude Code 로컬 OpenTelemetry 사용량 수집 | Accepted |
| [0009](0009-ai-session-activity.md) | 익명 키 기반 AI 세션 활동 집계 | Accepted |
| [0010](0010-keyboard-count-collection.md) | 키 입력 횟수의 로컬 집계 | Accepted |
| [0011](0011-focus-time-classification.md) | 활성 개발 앱과 입력 유휴 시간으로 집중시간 집계 | Accepted |
| [0012](0012-developer-level-tiers.md) | 개발자 레벨을 열 개 등급의 성장 배지로 표현 | Accepted |
| [0013](0013-github-releases-updater.md) | GitHub Releases 정적 JSON으로 앱 업데이트 | Accepted |
| [0014](0014-local-host-metrics-display.md) | 로컬 호스트 지표의 표시 전용 수집 | Accepted |
| [0015](0015-runner-whip-local-count.md) | 개발자 캐릭터 채찍질 횟수의 로컬 집계 | Accepted |
| [0016](0016-cursor-dashboard-usage.md) | Cursor 비공식 Dashboard 사용량 연동 | Accepted |
| [0017](0017-expandable-host-metrics-detail.md) | 장치 상태 요약과 상세 패널 분리 | Accepted |
| [0018](0018-local-diagnostic-logs.md) | 제한된 로컬 진단 로그 | Accepted |
| [0019](0019-signed-local-xp-coupons.md) | 서명된 로컬 XP 쿠폰 | Accepted |
| [0020](0020-weekly-ai-usage-xp.md) | 프로바이더 통합 주간 AI 사용 XP | Superseded |
| [0021](0021-traits-and-activity-statistics.md) | 로컬 활동 통계와 특성 성장 | Accepted |
| [0022](0022-character-pointer-following.md) | 화면 캐릭터의 전역 포인터 따라다니기 | Accepted |
| [0023](0023-character-monitor-roaming.md) | 플로팅 캐릭터의 모니터 자유 이동 | Accepted |
| [0035](0035-character-file-drop-to-trash.md) | 플로팅 캐릭터 파일 드롭 휴지통 처리 | Accepted |
| [0036](0036-character-skin-collection.md) | 로컬 집중 마일스톤 기반 캐릭터 스킨 컬렉션 | Accepted |
| [0037](0037-trait-economy-and-ai-xp-rebalance.md) | 특성 포인트 경제와 AI XP 재조정 | Accepted |
| [0038](0038-adaptive-tray-popover-size.md) | 세로형 적응식 트레이 팝오버 크기 | Accepted |
| [0039](0039-sqlite-wal-and-windows-raw-input-safety.md) | 장시간 실행의 DB, 네이티브 입력, 절전 복귀 안전성 | Accepted |
| [0040](0040-trait-reward-rebalance.md) | 특성 보상 체감 상향과 표시값 단일화 | Accepted |
| [0041](0041-native-sampler-and-crash-diagnostics.md) | 네이티브 샘플러와 크래시 진단 안전성 | Accepted |
| [0042](0042-local-live-salary.md) | 로컬 예상 급여 카운터 | Accepted |
| [0043](0043-ai-account-quota.md) | AI 계정 한도 사용률 표시 | Accepted |
| [0044](0044-retire-token-xp.md) | AI 토큰 XP 적립 종료 | Accepted |
| [0045](0045-content-fit-popover.md) | 내용에 맞춘 창 높이와 AI 상세 오버레이 | Accepted |

| [0069](0069-tray-panel-transitions.md) | 트레이 패널의 독립 상태와 단일 크기 전환 | Superseded |

| [0070](0070-stable-tray-canvas.md) | 고정된 투명 트레이 캔버스와 내부 전환 | Accepted |
| [0071](0071-character-throw.md) | 캐릭터 던지기와 감쇠 반사 | Accepted |
| [0072](0072-character-drag-anchor.md) | 커서 기준점을 유지하는 캐릭터 드래그 | Accepted |
| [0073](0073-character-goal.md) | 집기·던지기 중 모니터별 임시 축구 골대 | Accepted |
| [0074](0074-elastic-character-drag.md) | 빠른 드래그의 탄성과 간격 기반 발사력 | Accepted |

## 새 ADR 작성 형식

```markdown
# NNNN. 결정 제목

- 상태: Proposed
- 날짜: YYYY-MM-DD

## 맥락

## 결정

## 결과

### 장점

### 단점

## 대안
```
