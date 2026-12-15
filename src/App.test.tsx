import { act, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { App } from "./App";
import { useDashboardStore } from "./store/dashboard";
import * as rundevService from "./services/rundev";
import * as panelService from "./services/trayPanels";
configure({ asyncUtilTimeout: 3000 });

// These integration scenarios navigate several lazy-loaded screens. Give the
// complete scenario enough time when Rust compilation shares the CI/local CPU.
describe("App", { timeout: 15_000 }, () => {
  it("puts the accented pencil shortcut in the header without a footer row", async () => {
    localStorage.clear();
    const view = render(<App />);
    const shortcut = await screen.findByRole("button", { name: "위젯 서랍" });
    expect(shortcut.closest(".header-actions")).not.toBeNull();
    expect(shortcut).toHaveClass("widget-drawer-entry");
    expect(shortcut.querySelector(".lucide-pencil")).not.toBeNull();
    expect(view.container.querySelector(".tray-widget-footer")).toBeNull();
    fireEvent.click(shortcut);
    await waitFor(() => expect(shortcut).toHaveAttribute("aria-pressed", "true"));
    view.unmount();
  });
  it("keeps the collection open while toggling character visibility and pointer following", async () => {
    localStorage.clear();
    const view = render(<App />);
    try {
      fireEvent.click(await screen.findByRole("button", { name: "앱 메뉴" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "개발자 컬렉션" }));
      const dialog = await screen.findByRole("dialog", { name: "개발자 컬렉션" }, { timeout: 3000 });
      const show = within(dialog).getByRole("switch", { name: "화면에 캐릭터 띄우기" });
      const follow = within(dialog).getByRole("switch", { name: "마우스 따라다니기" });
      expect(within(dialog).getByRole("button",{name:"글씨 피해 머물기 설정"})).toBeInTheDocument();
      expect(within(dialog).getAllByRole("switch")).toEqual([show, follow]);
      fireEvent.click(show);
      await waitFor(() => expect(show).toHaveAttribute("aria-checked", "true"));
      expect(screen.getByRole("dialog", { name: "개발자 컬렉션" })).toBe(dialog);
      fireEvent.click(follow);
      await waitFor(() => expect(follow).toHaveAttribute("aria-checked", "true"));
      expect(show).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("dialog", { name: "개발자 컬렉션" })).toBe(dialog);
      fireEvent.click(show);
      await waitFor(() => expect(show).toHaveAttribute("aria-checked", "false"));
      expect(follow).toHaveAttribute("aria-checked", "true");
      fireEvent.click(follow);
      await waitFor(() => expect(follow).toHaveAttribute("aria-checked", "false"));
      fireEvent.click(follow);
      await waitFor(() => expect(show).toHaveAttribute("aria-checked", "true"));
      expect(screen.getByRole("dialog", { name: "개발자 컬렉션" })).toBe(dialog);
    } finally { view.unmount(); }
  });
  it("keeps the full activity status and opens the character speech", async () => {
    localStorage.clear();
    const view = render(<App />);
    try {
      await screen.findByRole("button", { name: "개발자 캐릭터 채찍질하기" });
      act(() => useDashboardStore.setState({ currentActivity: { activeSeconds: 60, active: true, focused: true, appName: "Visual Studio Code Insiders" } }));
      const status = screen.getByLabelText("현재 활동 상태");
      expect(status).toHaveTextContent("Visual Studio Code Insiders에서");
      expect(status.textContent!.length).toBeGreaterThan("Visual Studio Code Insiders에서".length);
      expect(screen.queryByRole("region", { name: "캐릭터 한마디" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "개발자 캐릭터 채찍질하기" }));
      expect(screen.getByRole("region", { name: "캐릭터 한마디" })).toBeInTheDocument();
      expect(screen.getByLabelText("현재 활동 상태")).toHaveTextContent(status.textContent!);
      expect(screen.queryByRole("button", { name: "학습 열기" })).not.toBeInTheDocument();
      const visibleSpeech = () => view.container.querySelector(".runner-speech-message-text")!.textContent;
      expect(screen.getByRole("button", { name: "대사 끝까지 보기" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "개발자 캐릭터 채찍질하기" }));
      expect(screen.getByRole("button", { name: "다른 한마디 듣기" })).toBeInTheDocument();
      const before = visibleSpeech();
      fireEvent.click(screen.getByRole("button", { name: "개발자 캐릭터 채찍질하기" }));
      expect(screen.getByRole("button", { name: "대사 끝까지 보기" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "대사 끝까지 보기" }));
      expect(visibleSpeech()).not.toBe(before);
      fireEvent.click(screen.getByRole("button", { name: "말풍선 닫기" }));
      expect(screen.queryByRole("region", { name: "캐릭터 한마디" })).not.toBeInTheDocument();
    } finally { view.unmount(); }
  });
  it("uses the full canvas for a trait modal and restores the small tray on close", async () => {
    await import("./components/TraitDialog");
    localStorage.clear();
    const resize = vi.spyOn(panelService, "transitionTrayLayout");
    const view = render(<App />);
    try {
      const button = await screen.findByRole("button", { name: /특성 열기/ });
      await waitFor(() => expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("height", "128"));
      resize.mockClear();
      fireEvent.click(button);
      expect(await screen.findByRole("dialog", { name: "개발자 특성" })).toBeInTheDocument();
      await waitFor(() => expect(resize).toHaveBeenLastCalledWith(expect.objectContaining({ height:480 }), false, expect.any(Object)));
      expect(document.querySelector(".popover-shell")).toHaveClass("has-tray-overlay");
      fireEvent.click(screen.getByRole("button", { name: "특성 닫기" }));
      expect(screen.queryByRole("dialog", { name: "개발자 특성" })).not.toBeInTheDocument();
      await waitFor(() => expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("height", "128"));
      expect(document.querySelector(".popover-shell")).not.toHaveClass("has-tray-overlay");
    } finally {
      view.unmount();
      resize.mockRestore();
    }
  });
  it("opens the color theme dialog from the app menu", async () => {
    await import("./components/ThemeDialog");
    localStorage.clear();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "앱 메뉴" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "색상 테마" }));
    expect(await screen.findByRole("dialog", { name: "색상 테마" })).toBeInTheDocument();
    expect(await screen.findAllByRole("radio")).toHaveLength(12);
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog", { name: "색상 테마" })).not.toBeInTheDocument();
  });
  it("reconciles the pinned summary width every time the tray regains focus", async () => {
    localStorage.clear();
    localStorage.setItem("rundev.systemSummaryPinned", "true");
    let notify: ((active: boolean) => void) | undefined;
    const subscribe = vi.spyOn(rundevService, "subscribeMainWindowActivity").mockImplementation((callback) => {
      notify = callback;
      return () => {};
    });
    const resize = vi.spyOn(panelService, "transitionTrayLayout");
    const view = render(<App />);
    try {
      await waitFor(() => expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("height", "320"));
      for (let reopen = 0; reopen < 3; reopen += 1) {
        act(() => notify?.(false));
        resize.mockClear();
        act(() => notify?.(true));
        await waitFor(() => expect(resize).toHaveBeenLastCalledWith(expect.objectContaining({ left: 0, right: 52 }), false, expect.any(Object)));
        await waitFor(() => expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("width", "812"));
        await waitFor(() => expect(document.querySelector(".system-strip")).toHaveClass("compact"));
      }
    } finally {
      view.unmount();
      resize.mockRestore();
      subscribe.mockRestore();
    }
  });

  it("unpins the collapsed system summary in one click and saves the collapsed width", async () => {
    localStorage.clear();
    localStorage.setItem("rundev.systemSummaryPinned", "true");
    localStorage.setItem("rundev.systemPanelExpanded", "false");
    const resize = vi.spyOn(panelService, "transitionTrayLayout");
    const view = render(<App />);
    expect(await screen.findByRole("button", { name: "장치 상세 펼치기" })).toBeInTheDocument();
    const unpin = screen.getByRole("button", { name: "장치 요약 고정 해제" });
    expect(unpin).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(unpin);
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "장치 상태" })).not.toBeInTheDocument());
    expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("width", "812");
    expect(resize).toHaveBeenLastCalledWith(expect.objectContaining({ left: 0, right: 0 }), expect.any(Boolean), expect.any(Object));
    await waitFor(() => expect(JSON.parse(localStorage.getItem("rundev.tray-panels.preview.v1")!)).toMatchObject({ summaryPinned: false }));
    view.unmount();
    render(<App />);
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "장치 상태" })).not.toBeInTheDocument());
    resize.mockRestore();
  });

  it("opens only one AI provider detail at a time and closes it on a second click", async () => {
    localStorage.clear();
    render(<App />);
    await screen.findByText("Claude Code");
    const providers = Array.from(document.querySelectorAll<HTMLDetailsElement>(".provider-details"));
    expect(providers).toHaveLength(3);
    expect(providers.every((provider) => !provider.open)).toBe(true);

    // Claude → Codex reproduces the reported overlap; include repeated switches.
    for (const index of [1, 0, 2, 0, 1]) {
      fireEvent.click(providers[index].querySelector("summary")!);
      expect(providers.filter((provider) => provider.open)).toEqual([providers[index]]);
      for (const [providerIndex, provider] of providers.entries()) {
        const detail = provider.querySelector(".provider-inline-detail");
        if (providerIndex === index) expect(detail).toBeVisible();
        else expect(detail).not.toBeVisible();
      }
    }

    fireEvent.click(providers[1].querySelector("summary")!);
    expect(providers.every((provider) => !provider.open)).toBe(true);

    fireEvent.click(providers[0].querySelector("summary")!);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(providers.every((provider) => !provider.open)).toBe(true);
    expect(providers[0].querySelector("summary")).toHaveFocus();
    fireEvent.click(providers[2].querySelector("summary")!);
    fireEvent.pointerDown(document.body);
    expect(providers.every((provider) => !provider.open)).toBe(true);
  });

  it("keeps pinned system icons visible after collapse and restores their window width", async () => {
    localStorage.clear();
    const resize = vi.spyOn(panelService, "transitionTrayLayout");
    const view = render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "시스템 메트릭" }));
    fireEvent.click(await screen.findByRole("button", { name: "장치 요약 고정하기" }));
    fireEvent.click(screen.getByRole("button", { name: "장치 상세 접기" }));
    await waitFor(() => expect(document.querySelector(".system-strip")).toHaveClass("compact"));
    expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("width", "812");
    expect(resize).toHaveBeenLastCalledWith(expect.objectContaining({ left: 0, right: 52 }), expect.any(Boolean), expect.any(Object));
    expect(await screen.findByRole("button", { name: "장치 상세 펼치기" })).toBeInTheDocument();
    view.unmount();
    render(<App />);
    await waitFor(() => expect(document.querySelector(".system-strip")).toHaveClass("compact"));
    await waitFor(() => expect(resize).toHaveBeenLastCalledWith(expect.objectContaining({ left: 0, right: 52 }), false, expect.any(Object)));
    fireEvent.click(screen.getByRole("button", { name: "장치 상세 펼치기" }));
    fireEvent.click(screen.getByRole("button", { name: "장치 요약 고정 해제" }));
    fireEvent.click(screen.getByRole("button", { name: "장치 상세 접기" }));
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "장치 상태" })).not.toBeInTheDocument());
    expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("width", "812");
    expect(resize).toHaveBeenLastCalledWith(expect.objectContaining({ left: 0, right: 0 }), expect.any(Boolean), expect.any(Object));
    resize.mockRestore();
  });
  it("renders the starter dashboard", async () => {
    localStorage.clear();
    render(<App />);
    expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("width", "812");
    expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("height", "520");
    expect(await screen.findByRole("img", { name: "RunDev" })).toBeInTheDocument();
    const levelButton = await screen.findByRole("button", { name: /레벨 1 · 새싹 개발자 · 특성 열기/ });
    expect(levelButton).toHaveAccessibleName(/사용 가능 포인트 3/);
    expect(levelButton.querySelector(".growth-trait-points")).toHaveTextContent("3P");
    expect(levelButton.querySelector(".growth-trait-points")).toHaveAttribute("title", "사용 가능한 특성 포인트 3개");
    expect(await screen.findByRole("button", { name: "개발 시간 인정 앱 보기" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "키 입력" })).toBeInTheDocument();
    expect(await screen.findByText("Claude Code")).toBeInTheDocument();
    expect(screen.getAllByRole("region", { name: /^(Codex|Claude Code|Cursor)$/ })).toHaveLength(3);
    expect(await screen.findByText("Cursor")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar", { name: "이번 주 AI 토큰 사용 XP" })).not.toBeInTheDocument();
    const salary = screen.getByRole("region", { name: "실시간 월급" });
    expect(salary.closest("[data-tray-widget]")?.parentElement).toBe(screen.getByRole("region", { name: "레벨 성장" }).closest("[data-tray-widget]")?.parentElement);
    expect(screen.getAllByRole("region", { name: "실시간 월급" })).toHaveLength(1);
    for (const metric of document.querySelectorAll(".activity-metric")) {
      expect(metric.querySelector(".activity-metric-heading > span")).toBeInTheDocument();
      expect(metric.querySelector(".activity-metric-heading > strong")).toBeInTheDocument();
    }
    await waitFor(() => expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("height", "128"));
    fireEvent.click(screen.getByRole("button", { name: "시스템 메트릭" }));
    expect(document.querySelector(".popover-shell")).toHaveClass("panel-right");
    expect(await screen.findByRole("button", { name: "장치 상세 접기" })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    await waitFor(() => expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("width", "812"));
    expect(screen.getByText("논리 코어")).toBeInTheDocument();
    expect(screen.getByText("실행 후 최고")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "장치 상세 접기" }));
    const claudeSummary = screen.getByText("Claude Code").closest("summary");
    expect(claudeSummary).not.toBeNull();
    const claudeDetails = claudeSummary!.parentElement!;
    expect(within(claudeDetails).getByText("최근 활동 세션")).not.toBeVisible();
    fireEvent.click(claudeSummary!);
    expect(within(claudeDetails).getByText("최근 활동 세션")).toBeVisible();
    expect(within(claudeDetails).getByText("이번 주 토큰 사용량")).toBeVisible();
    fireEvent.click(claudeSummary!);
    expect(within(claudeDetails).getByText("최근 활동 세션")).not.toBeVisible();
    expect(screen.getByRole("region", { name: "키 입력" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "앱 메뉴" }));
    const appMenu = screen.getByRole("menu");
    expect(within(appMenu).getByRole("menuitem", { name: "개발자 컬렉션" })).toBeInTheDocument();
    expect(within(appMenu).getByRole("menuitem", { name: "쿠폰 입력" })).toBeInTheDocument();
    expect(within(appMenu).getByRole("menuitem", { name: "진단 로그 폴더" })).toBeInTheDocument();
    fireEvent.click(within(appMenu).getByRole("menuitem", { name: "앱 정보 · 업데이트" }));
    expect(screen.getByRole("heading", { name: "RunDev 정보" })).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "RunDev 정보" }).parentElement).toHaveClass("dialog-backdrop");
    expect(screen.getByRole("button", { name: "진단 로그 폴더" })).toBeInTheDocument();
    const infoDialog = screen.getByRole("dialog", { name: "RunDev 정보" });
    fireEvent.click(within(infoDialog).getByRole("button", { name: "닫기" }));
    fireEvent.click(screen.getByRole("button", { name: "앱 메뉴" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "개발자 컬렉션" }));
    expect(await screen.findByText("코딩 새우")).toBeInTheDocument();
    expect(screen.queryByText("주황 고양이")).not.toBeInTheDocument();
    expect(screen.getByText("핑크 버튜버")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "핑크 버튜버" }));
    const nextSkin = await screen.findByRole("button", { name: "다음 스킨: 수영장 파티" });
    await waitFor(() => expect(nextSkin).toBeEnabled());
    fireEvent.click(nextSkin);
    expect(screen.getByRole("button", { name: "스킨 선택: 수영장 파티" })).toBeInTheDocument();
    expect(screen.getByText("누적 집중 5시간")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "활동 통계" }));
    expect(await screen.findByRole("complementary", { name: "활동 통계" })).toBeInTheDocument();
    expect(document.querySelector(".popover-shell")).toHaveClass("panel-left");
    const todayTab = screen.getByRole("tab", { name: "오늘" });
    expect(todayTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByText("XP 구성")).toHaveLength(1);
    expect(screen.getByRole("img", { name: /^오늘 XP 구성/ })).toBeInTheDocument();
    fireEvent.keyDown(todayTab, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "이번 주" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("img", { name: /^이번 주 XP 구성/ })).toBeInTheDocument();
    expect(screen.getByRole("tabpanel")).toHaveTextContent("월화수목금토일");
    fireEvent.click(screen.getByRole("tab", { name: "20주" }));
    expect(await screen.findByRole("img", { name: /최근 20주 중/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "통계 접기" }));
    fireEvent.click(screen.getByRole("button", { name: /새싹 개발자 · 특성 열기/ }));
    expect(await screen.findByRole("dialog", { name: "개발자 특성" })).toBeInTheDocument();
  });

  it("offers permission recovery directly from the keyboard card", async () => {
    localStorage.clear();
    render(<App />);
    expect(await screen.findByRole("img", { name: "RunDev" })).toBeInTheDocument();

    act(() => {
      useDashboardStore.setState({
        keyboard: {
          localDate: "2026-07-30",
          pressCount: 0,
          rewardedMilestones: 0,
          xpEarned: 0,
          nextRewardAt: 2_000,
          pressesPerReward: 2_000,
          status: "permission-required",
          permissionRequired: true
        }
      });
    });

    expect(
      screen.getByText("새 설치 후에는 입력 권한을 다시 연결해야 할 수 있습니다.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "권한 다시 연결" })
    ).toBeInTheDocument();
  });

});
