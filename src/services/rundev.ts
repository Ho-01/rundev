import type { SystemStats } from "../types/system";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { relaunch } from "@tauri-apps/plugin-process";
import type {
  ActivityHistoryDay,
  AiUsageToday,
  CharacterState,
  ClaudeConnectionPreview,
  ClaudeUsageToday,
  CodexAccountPreview,
  CursorAccountPreview,
  CursorUsage,
  DailySummary,
  FocusActivityToday,
  FocusActivityUpdate,
  KeyboardActivityToday,
  ActivityStats,
  TraitId,
  TraitProgress,
  RunnerId,
  RunnerSkinCollection,
  RunnerSkinId,
  RunnerSelection,
  WhipStats,
  XpBoostStatus,
  XpCouponPreview
} from "../types/activity";

const WHIP_COOLDOWN_MS = 100;

export function isMainWindowActive() {
  if (!isTauri()) return true;
  return document.visibilityState === "visible" && document.hasFocus();
}

export function subscribeMainWindowActivity(onChange: (active: boolean) => void) {
  const notify = () => onChange(isMainWindowActive());
  window.addEventListener("focus", notify);
  window.addEventListener("blur", notify);
  document.addEventListener("visibilitychange", notify);
  notify();
  return () => {
    window.removeEventListener("focus", notify);
    window.removeEventListener("blur", notify);
    document.removeEventListener("visibilitychange", notify);
  };
}

let previewWhipCount = 0;

function previewWhipStats(): WhipStats {
  return {
    localDate: new Date().toLocaleDateString("en-CA"),
    whipCount: previewWhipCount
  };
}

const previewSummary: DailySummary = {
  date: new Date().toISOString().slice(0, 10),
  activeSeconds: 0,
  xpEarned: 0,
  aiEvents: 0
};

const previewFocus: FocusActivityToday = {
  lastAppName: null,
  apps: []
};

function previewActivityHistory(): ActivityHistoryDay[] {
  const today = new Date();
  return Array.from({ length: 140 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (139 - index));
    return {
      date: date.toLocaleDateString("en-CA"),
      activeSeconds: 0,
      intensity: 0 as const
    };
  });
}

const previewCharacter: CharacterState = {
  level: 1,
  totalXp: 0,
  currentForm: "sprout",
  xpIntoLevel: 0,
  xpForNextLevel: 100
};

const previewAiUsage: AiUsageToday = {
  provider: "codex",
  totalTokens: null,
  weekTokens: null,
  source: null,
  lastSyncedAt: null,
  status: "disconnected",
  error: null,
  accountLabel: null,
  environment: null,
  latestAvailableDate: null,
  latestAvailableTokens: null
};

const previewClaudeUsage: ClaudeUsageToday = {
  provider: "claude",
  totalTokens: 0,
  weekTokens: 0,
  inputTokens: 0,
  outputTokens: 0,
  cachedTokens: 0,
  cacheWriteTokens: 0,
  sessionCount: 0,
  lastReceivedAt: null,
  status: "disconnected",
  error: null
};

const previewCursorUsage: CursorUsage = {
  provider: "cursor",
  status: "disconnected",
  accountLabel: null,
  usedMicrousd: null,
  limitMicrousd: null,
  remainingMicrousd: null,
  usedRequests: null,
  limitRequests: null,
  remainingRequests: null,
  todayRequests: null,
  autoPercent: null,
  apiPercent: null,
  todayMicrousd: null,
  totalTokens: null,
  weekTokens: null,
  cycleEndsAt: null,
  lastSyncedAt: null,
  errorCode: null
};

const previewKeyboard: KeyboardActivityToday = {
  localDate: new Date().toISOString().slice(0, 10),
  pressCount: 0,
  rewardedMilestones: 0,
  xpEarned: 0,
  nextRewardAt: 2_000,
  pressesPerReward: 2_000,
  status: "active",
  permissionRequired: false
};

const PREVIEW_RUNNER_KEY = "rundev.preview.runner";
const PREVIEW_LOADOUT_KEY = "rundev.preview.runner-loadouts";
function previewLoadouts(): Partial<Record<RunnerId, RunnerSkinId>> {
  try {
    const value = JSON.parse(localStorage.getItem(PREVIEW_LOADOUT_KEY) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
function previewRunner(): RunnerSelection {
  const rawRequest = new URLSearchParams(window.location.search).get("runner");
  const requested = rawRequest === "coding-fish" ? "coding-chubby-cat" : rawRequest;
  const supported: RunnerId[] = ["coding-cat", "coding-shrimp", "coding-chubby-cat", "coding-vtuber", "coding-hacker"];
  if (!requested) {
    try {
      const saved = JSON.parse(localStorage.getItem(PREVIEW_RUNNER_KEY) ?? "null") as { runnerId?: string; skinId?: string } | null;
      const runnerId = saved?.runnerId === "coding-fish" ? "coding-chubby-cat" : saved?.runnerId;
      if (runnerId && supported.includes(runnerId as RunnerId) && (saved?.skinId === "default" || (runnerId === "coding-cat" && saved?.skinId === "space-cat") || (runnerId === "coding-shrimp" && saved?.skinId === "crispy-shrimp") || (runnerId === "coding-vtuber" && ["pool-party", "santa"].includes(saved?.skinId ?? "")) || (runnerId === "coding-hacker" && saved?.skinId === "pool-party") || (runnerId === "coding-chubby-cat" && ["teddy-hoodie", "cheese-cutlet"].includes(saved?.skinId ?? "")))) {
        return { runnerId: runnerId as RunnerId, skinId: saved!.skinId as RunnerSkinId };
      }
    } catch { /* Ignore invalid browser-preview settings. */ }
  }
  return { runnerId: supported.includes(requested as RunnerId) ? requested as RunnerId : "coding-cat", skinId: "default" };
}

function getPreviewDashboard() {
  const scenario = new URLSearchParams(window.location.search).get("preview");
  if (scenario === "active") {
    return {
      summary: { ...previewSummary, activeSeconds: 5_460, xpEarned: 84, aiEvents: 27 },
      focus: {
        lastAppName: "VS Code",
        apps: [
          { appName: "VS Code", activeSeconds: 3_720 },
          { appName: "Windows Terminal", activeSeconds: 1_260 },
          { appName: "Cursor", activeSeconds: 480 }
        ]
      },
      activityHistory: previewActivityHistory().map((day, index) =>
        index > 126 && index % 3 !== 0
          ? {
              ...day,
              activeSeconds: ((index % 4) + 1) * 1_800,
              intensity: ((index % 4) + 1) as 1 | 2 | 3 | 4
            }
          : day
      ),
      character: {
        ...previewCharacter,
        level: 15,
        totalXp: 372,
        currentForm: "focused",
        xpIntoLevel: 72
      },
      aiUsage: {
        ...previewAiUsage,
        totalTokens: 128_420,
        weekTokens: 512_400,
        source: "codex-account",
        lastSyncedAt: "2026-07-28T16:49:00+09:00",
        status: "connected" as const,
        accountLabel: "Codex 계정"
      },
      claudeUsage: {
        ...previewClaudeUsage,
        totalTokens: 86_310,
        weekTokens: 1_240_000,
        inputTokens: 31_200,
        outputTokens: 18_110,
        cachedTokens: 37_000,
        sessionCount: 3,
        lastReceivedAt: "2026-07-28T16:51:00+09:00",
        status: "connected" as const
      },
      cursorUsage: {
        ...previewCursorUsage,
        status: "connected" as const,
        accountLabel: "p***@example.com",
        usedMicrousd: 31_200_000,
        limitMicrousd: 70_000_000,
        remainingMicrousd: 38_800_000,
        autoPercent: 36.7,
        apiPercent: 12.4,
        todayMicrousd: 2_850_000,
        totalTokens: 241_820,
        weekTokens: 720_000,
        cycleEndsAt: "2026-08-04T00:00:00Z",
        lastSyncedAt: "2026-07-29T16:51:00+09:00"
      },
      keyboard: {
        ...previewKeyboard,
        pressCount: 8_421,
        rewardedMilestones: 4,
        xpEarned: 40,
        nextRewardAt: 10_000
      },
      runner: previewRunner()
    };
  }
  if (scenario === "connected") {
    return {
      summary: previewSummary,
      focus: previewFocus,
      activityHistory: previewActivityHistory(),
      character: previewCharacter,
      aiUsage: {
        ...previewAiUsage,
        status: "syncing" as const,
        accountLabel: "Codex 계정"
      },
      claudeUsage: {
        ...previewClaudeUsage,
        status: "waiting" as const
      },
      cursorUsage: previewCursorUsage,
      keyboard: previewKeyboard,
      runner: previewRunner()
    };
  }
  return {
    summary: previewSummary,
    focus: previewFocus,
    activityHistory: previewActivityHistory(),
    character: previewCharacter,
    aiUsage: previewAiUsage,
    claudeUsage: previewClaudeUsage,
    cursorUsage: previewCursorUsage,
    keyboard: previewKeyboard,
    runner: previewRunner()
  };
}

export async function setRunnerSelection(runnerId: RunnerId): Promise<RunnerSelection> {
  if (!isTauri()) {
    const selection: RunnerSelection = { runnerId, skinId: "default" };
    localStorage.setItem(PREVIEW_RUNNER_KEY, JSON.stringify(selection));
    return selection;
  }
  return invoke<RunnerSelection>("set_runner_selection", { runnerId });
}

export async function getRunnerSkinCollection(): Promise<RunnerSkinCollection> {
  if (!isTauri()) {
    const selection = previewRunner();
    const collection: RunnerSkinCollection = {
      selected: selection,
      totalDevelopmentSeconds: 0,
      characters: [
        { runnerId: "coding-cat", name: "코딩 고양이", skins: [{ skinId: "default", name: "기본 스킨", description: "RunDev의 기본 코딩 고양이입니다.", requiredActiveSeconds: 0, owned: true, equipped: selection.runnerId === "coding-cat" && selection.skinId === "default" }, { skinId: "space-cat", name: "우주냥", description: "투명 헬멧과 우주복을 입고 무중력으로 떠다니는 고양이입니다.", requiredActiveSeconds: 0, owned: true, equipped: selection.runnerId === "coding-cat" && selection.skinId === "space-cat" }] },
        { runnerId: "coding-shrimp", name: "코딩 새우", skins: [{ skinId: "default", name: "기본 스킨", description: "RunDev의 기본 코딩 새우입니다.", requiredActiveSeconds: 0, owned: true, equipped: selection.runnerId === "coding-shrimp" && selection.skinId === "default" }, { skinId: "crispy-shrimp", name: "바삭새우", description: "황금빛 튀김옷과 눈물이 그렁그렁한 눈으로 헤엄치는 새우입니다.", requiredActiveSeconds: 0, owned: true, equipped: selection.runnerId === "coding-shrimp" && selection.skinId === "crispy-shrimp" }] },
        {
          runnerId: "coding-chubby-cat",
          name: "뚱냥이",
          skins: [
            {
              skinId: "default",
              name: "기본 스킨",
              description: "삐뚤한 낙서선으로 그린 통통하고 하찮은 고양이입니다.",
              requiredActiveSeconds: 0,
              owned: true,
              equipped: selection.runnerId === "coding-chubby-cat" && selection.skinId === "default"
            },
            { skinId: "teddy-hoodie", name: "곰돌이 후드", description: "포근한 갈색 곰 후드로 둥근 몸을 감싼 뚱냥이입니다.", requiredActiveSeconds: 0, owned: true, equipped: selection.runnerId === "coding-chubby-cat" && selection.skinId === "teddy-hoodie" },
            { skinId: "cheese-cutlet", name: "뚱뚱치즈까스", description: "치즈빛 털과 주황 줄무늬, 더 넓고 말랑한 배를 가진 뚱냥이입니다.", requiredActiveSeconds: 0, owned: true, equipped: selection.runnerId === "coding-chubby-cat" && selection.skinId === "cheese-cutlet" }
          ]
        },
        {
          runnerId: "coding-vtuber",
          name: "핑크 버튜버",
          skins: [
            { skinId: "default", name: "기본 스킨", description: "헤드셋을 쓰고 코딩하는 핑크 버튜버입니다.", requiredActiveSeconds: 0, owned: true, equipped: selection.runnerId === "coding-vtuber" && selection.skinId === "default" },
            { skinId: "pool-party", name: "수영장 파티", description: "분홍색 포니테일과 파란 도트 수영복으로 여름 코딩을 즐깁니다.", requiredActiveSeconds: 18_000, owned: false, equipped: false },
            { skinId: "santa", name: "산타", description: "산타 모자와 포근한 빨간 재킷으로 겨울 코딩을 즐깁니다.", requiredActiveSeconds: 0, owned: true, equipped: selection.runnerId === "coding-vtuber" && selection.skinId === "santa" }
          ]
        },
        { runnerId: "coding-hacker", name: "블루 해커", skins: [{ skinId: "default", name: "기본 스킨", description: "파란 단발머리와 청록색 후드 디테일이 돋보이는 해커입니다.", requiredActiveSeconds: 0, owned: true, equipped: selection.runnerId === "coding-hacker" && selection.skinId === "default" }, { skinId: "pool-party", name: "수영장 파티", description: "번 헤어와 조개핀, 따뜻한 색상의 짧은 반바지로 여름 코딩을 즐깁니다.", requiredActiveSeconds: 0, owned: true, equipped: selection.runnerId === "coding-hacker" && selection.skinId === "pool-party" }] },

      ]
    };
    const loadouts = previewLoadouts();
    return { ...collection, characters: collection.characters.map(item => {
      const saved = item.runnerId === selection.runnerId ? selection.skinId : loadouts[item.runnerId];
      const remembered = item.skins.find(skin => skin.skinId === saved && skin.owned)?.skinId ?? "default";
      return { ...item, skins: item.skins.map(skin => ({ ...skin, equipped: skin.skinId === remembered })) };
    }) };
  }
  return invoke<RunnerSkinCollection>("get_runner_skin_collection");
}

export async function equipRunnerSkin(
  runnerId: RunnerId,
  skinId: RunnerSkinId
): Promise<RunnerSelection> {
  if (!isTauri()) {
    const collection = await getRunnerSkinCollection();
    const skin = collection.characters.find(item => item.runnerId === runnerId)?.skins.find(item => item.skinId === skinId);
    if (!skin?.owned) throw new Error("이 스킨은 누적 집중 시간을 달성한 뒤 사용할 수 있습니다.");
    const selection = { runnerId, skinId };
    localStorage.setItem(PREVIEW_RUNNER_KEY, JSON.stringify(selection));
    localStorage.setItem(PREVIEW_LOADOUT_KEY, JSON.stringify({ ...previewLoadouts(), [runnerId]: skinId }));
    return selection;
  }
  return invoke<RunnerSelection>("equip_runner_skin", { runnerId, skinId });
}

export async function openKeyboardPermissionSettings() {
  if (!isTauri()) return;
  await invoke("open_keyboard_permission_settings");
}

export async function resetKeyboardPermissionAndRelaunch() {
  if (!isTauri()) return;
  await invoke("reset_keyboard_permission");
  await relaunch();
}

export async function openDiagnosticsFolder() {
  if (!isTauri()) return;
  await invoke("open_diagnostics_folder");
}

export async function subscribeKeyboardActivity(
  onActivity: (activity: KeyboardActivityToday) => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<KeyboardActivityToday>("keyboard-activity-updated", (event) => {
    onActivity(event.payload);
  });
}

export async function subscribeFocusActivity(
  onActivity: (activity: FocusActivityUpdate) => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<FocusActivityUpdate>("focus-activity-updated", (event) => {
    onActivity(event.payload);
  });
}

export async function previewCodexAccount() {
  if (!isTauri()) {
    return {
      accountLabel: "preview@example.com",
      authType: "ChatGPT",
      planType: "plus",
      environment: "기본 Codex 환경"
    } satisfies CodexAccountPreview;
  }
  return invoke<CodexAccountPreview>("preview_codex_account");
}

export async function connectCodexAccount() {
  if (!isTauri()) return;
  await invoke("connect_codex_account");
}

export async function disconnectCodexAccount() {
  if (!isTauri()) return;
  await invoke("set_codex_usage_enabled", { enabled: false });
}

export async function grantCursorUsageConsent() {
  if (!isTauri()) return;
  await invoke("grant_cursor_usage_consent");
}

export async function previewCursorAccount() {
  if (!isTauri()) {
    return {
      accountLabel: "p***@example.com",
      planType: "pro"
    } satisfies CursorAccountPreview;
  }
  return invoke<CursorAccountPreview>("preview_cursor_account");
}

export async function connectCursorAccount() {
  if (!isTauri()) return;
  await invoke("connect_cursor_account");
}

export async function disconnectCursorAccount(revokeConsent = false) {
  if (!isTauri()) return;
  await invoke("disconnect_cursor_account", { revokeConsent });
}

export async function refreshCursorUsage() {
  if (!isTauri()) return;
  await invoke("refresh_cursor_usage");
}

export async function subscribeUsageRefreshed(
  onRefresh: () => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen("usage-refreshed", onRefresh);
}

export async function previewClaudeConnection() {
  if (!isTauri()) {
    return {
      settingsPath: "~/.claude/settings.json",
      hasConflicts: false
    } satisfies ClaudeConnectionPreview;
  }
  return invoke<ClaudeConnectionPreview>("preview_claude_connection");
}

export async function connectClaude() {
  if (!isTauri()) return;
  await invoke("connect_claude");
}

export async function disconnectClaude() {
  if (!isTauri()) return;
  await invoke("disconnect_claude");
}

export async function getSystemStats() {
  if (!isTauri()) {
    return {
      cpuPercent: 12,
      logicalCpuCount: 12,
      memoryPercent: 48,
      memoryTotalBytes: 34_359_738_368,
      memoryUsedBytes: 16_492_674_416,
      memoryAvailableBytes: 17_867_063_952,
      batteryPercent: 76,
      batteryState: "discharging" as const,
      temperatureCelsius: 54,
      temperatureMaxCelsius: 67,
      diskPercent: 61,
      diskTotalBytes: 1_000_204_886_016,
      diskUsedBytes: 610_124_980_470,
      diskAvailableBytes: 390_079_905_546,
      networkDownBps: 120_000,
      networkUpBps: 18_000,
      sequence: 1
    };
  }
  return invoke<SystemStats>("get_system_stats");
}

export async function setHostMetricsMode(mode: "background" | "summary" | "detail") {
  if (!isTauri()) return;
  await invoke("set_host_metrics_mode", { mode });
}

export async function setMainWindowContentHeight(height: number) {
  if (!isTauri()) return;
  await invoke("set_main_window_content_height", { height });
}

export async function setSystemPanelExpanded(
  expanded: boolean,
  expansionSide: "left" | "right" = "right",
  previousExpansionSide?: "left" | "right",
  summaryPinned = false,
  wideLeftPanel = false
) {
  if (!isTauri()) return;
  await invoke("set_system_panel_expanded", {
    expanded,
    expansionSide,
    previousExpansionSide,
    summaryPinned,
    wideLeftPanel
  });
}

export async function subscribeSystemStats(
  onStats: (stats: SystemStats) => void
): Promise<UnlistenFn> {
  if (!isTauri()) {
    onStats(await getSystemStats());
    return () => {};
  }

  const unlisten = await listen<SystemStats>(
    "system-stats-updated",
    (event) => {
      onStats(event.payload);
    }
  );
  try {
    onStats(await getSystemStats());
  } catch {
    // Snapshot can fail during early startup; events will fill in.
  }
  return unlisten;
}

export async function getWhipStats() {
  if (!isTauri()) {
    return previewWhipStats();
  }
  return invoke<WhipStats>("get_whip_stats");
}

export async function recordWhip() {
  if (!isTauri()) {
    previewWhipCount += 1;
    return previewWhipStats();
  }
  return invoke<WhipStats>("record_whip");
}

export async function getTraitProgress(): Promise<TraitProgress> {
  if (!isTauri()) {
    return {
      availablePoints: 3,
      earnedPoints: 4,
      spentPoints: 1,
      nextFocusRewardXp: 10,
      nextKeyboardRewardXp: 10,
      traits: [
        { id: "focus-ready", level: 1, maxLevel: 20, effectValue: 5, nextEffectValue: 10, effectUnit: "percent", exampleRewardValue: 10.5, nextExampleRewardValue: 11, upgradeCost: 1 },
        { id: "hot-keyboard", level: 0, maxLevel: 20, effectValue: 0, nextEffectValue: 5, effectUnit: "percent", exampleRewardValue: 10, nextExampleRewardValue: 10.5, upgradeCost: 1 },
        { id: "reload", level: 0, maxLevel: 20, effectValue: 0, nextEffectValue: 2, effectUnit: "xp-per-active-day", exampleRewardValue: 0, nextExampleRewardValue: 2, upgradeCost: 1 },
      ]
    };
  }
  return invoke<TraitProgress>("get_trait_progress");
}

export async function upgradeTrait(traitId: TraitId): Promise<TraitProgress> {
  if (!isTauri()) return getTraitProgress();
  return invoke<TraitProgress>("upgrade_trait", { traitId });
}

export async function getActivityStats(period: ActivityStats["period"]): Promise<ActivityStats> {
  if (!isTauri()) {
    const now = new Date();
    const days = period === "history" ? 140 : period === "week" ? 7 : 1;
    const hourly = Array.from({ length: days * 24 }, (_, index) => {
      const day = Math.floor(index / 24);
      const date = new Date(now);
      date.setDate(now.getDate() - (days - 1 - day));
      const hour = index % 24;
      const activeSeconds = hour >= 9 && hour <= 23 ? ((hour * 17 + day * 29) % 55) * 60 : 0;
      return { date: date.toLocaleDateString("en-CA"), hour, activeSeconds, xpEarned: Math.floor(activeSeconds / 1200) * 10 };
    });
    const xpEarned = hourly.reduce((sum, slot) => sum + slot.xpEarned, 0);
    const sourceRatios = period === "week"
      ? ([
          ["focus", .46], ["keyboard", .2], ["ai", .23], ["boost", .1], ["trait", .01]
        ] as const)
      : ([
          ["focus", .31], ["keyboard", .31], ["ai", .23], ["boost", .14], ["trait", .01]
        ] as const);
    let allocatedXp = 0;
    const xpSources = sourceRatios.map(([id, ratio], index) => {
      const amount = index === sourceRatios.length - 1
        ? xpEarned - allocatedXp
        : Math.floor(xpEarned * ratio);
      allocatedXp += amount;
      return { id, amount };
    });
    return {
      period,
      activeSeconds: hourly.reduce((sum, slot) => sum + slot.activeSeconds, 0),
      xpEarned,
      keyboardPresses: period === "week" ? 48_230 : 8_421,
      xpSources,
      hourly,
      apps: period === "week"
        ? [
            { appName: "VS Code", activeSeconds: 18_420 },
            { appName: "Windows Terminal", activeSeconds: 9_780 },
            { appName: "Cursor", activeSeconds: 5_640 }
          ]
        : [
            { appName: "VS Code", activeSeconds: 4_320 },
            { appName: "Windows Terminal", activeSeconds: 2_160 }
          ]
    };
  }
  return invoke<ActivityStats>("get_activity_stats", { period });
}

export async function previewXpCoupon(code: string) {
  if (!isTauri()) {
    return {
      couponId: "preview-coupon",
      multiplier: 2,
      durationMinutes: 120,
      redeemBefore: new Date(Date.now() + 86_400_000).toISOString()
    } satisfies XpCouponPreview;
  }
  return invoke<XpCouponPreview>("preview_xp_coupon", { code });
}

export async function redeemXpCoupon(code: string) {
  if (!isTauri()) {
    return {
      active: true,
      multiplier: 2,
      startsAt: new Date().toISOString(),
      endsAt: new Date(Date.now() + 7_200_000).toISOString()
    } satisfies XpBoostStatus;
  }
  return invoke<XpBoostStatus>("redeem_xp_coupon", { code });
}

export async function getXpBoostStatus() {
  if (!isTauri()) {
    return { active: false, multiplier: null, startsAt: null, endsAt: null } satisfies XpBoostStatus;
  }
  return invoke<XpBoostStatus>("get_xp_boost_status");
}

export { WHIP_COOLDOWN_MS };

function isTauri() {
  return "__TAURI_INTERNALS__" in window;
}

export async function getDashboard() {
  if (!isTauri()) {
    return getPreviewDashboard();
  }

  const [focus, activityHistory, aiUsage, claudeUsage, cursorUsage, keyboard, runner] =
    await Promise.all([
    invoke<FocusActivityToday>("get_focus_activity_today"),
    invoke<ActivityHistoryDay[]>("get_activity_history"),
    invoke<AiUsageToday>("get_ai_usage_today"),
    invoke<ClaudeUsageToday>("get_claude_usage_today"),
    invoke<CursorUsage>("get_cursor_usage"),
    invoke<KeyboardActivityToday>("get_keyboard_activity_today"),
    invoke<RunnerSelection>("get_runner_selection")
  ]);

  const [summary, character] = await Promise.all([
    invoke<DailySummary>("get_daily_summary"),
    invoke<CharacterState>("get_character_state")
  ]);

  return {
    summary,
    focus,
    activityHistory,
    character,
    aiUsage,
    claudeUsage,
    cursorUsage,
    keyboard,
    runner
  };
}
