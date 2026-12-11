import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { App } from "./App";
import { useDashboardStore } from "./store/dashboard";
import * as rundevService from "./services/rundev";
import * as learningService from "./services/learning";

async function openLearningHub() {
  fireEvent.click(await screen.findByRole("button", { name: "학습 열기" }));
  // The learning chunk is lazy-loaded; allow a cold transform under parallel CI load.
  await screen.findByRole("heading", { name: "어떤 분야를 볼까요?" }, { timeout: 3000 });
}

// These integration scenarios navigate several lazy-loaded screens. Give the
// complete scenario enough time when Rust compilation shares the CI/local CPU.
describe("App", { timeout: 15_000 }, () => {
  it("keeps the collection open while toggling character visibility and pointer following", async () => {
    localStorage.clear();
    const view = render(<App />);
    try {
      fireEvent.click(await screen.findByRole("button", { name: "앱 메뉴" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "개발자 컬렉션" }));
      const dialog = await screen.findByRole("dialog", { name: "개발자 컬렉션" });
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
  it("opens a catalog problem without an infinite label and follows the next field", async () => {
    localStorage.clear();
    const view = render(<App />);
    try {
      await openLearningHub();
      fireEvent.click(screen.getByRole("button", { name: "운영체제" }));
      fireEvent.click(document.querySelector<HTMLButtonElement>(".learning-catalog-list > button")!);
      const choices = await screen.findByRole("group", { name: "OX 답 선택" });
      expect(document.querySelector(".daily-eyebrow")).not.toHaveTextContent("무한 모드");
      fireEvent.click(within(choices).getByRole("button", { name: /O/ }));
      fireEvent.click(await screen.findByRole("button", { name: "다음 문제" }));
      expect(await screen.findByRole("heading", { name: "인덱스를 추가하면 조회뿐 아니라 데이터 추가·수정도 항상 빨라진다." })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "분야 선택" })).toHaveTextContent("데이터베이스");
      fireEvent.click(screen.getByRole("button", { name: "문제 도감" }));
      expect(document.querySelectorAll(".learning-catalog-list > button")).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: "홈" }));
      await openLearningHub();
      expect(screen.getByRole("button", { name: "문제풀이 이어하기" })).toBeInTheDocument();
    } finally { view.unmount(); }
  });
  it("keeps the character beside learning, switches panels and resumes the selected answer", async () => {
    localStorage.clear();
    let notify: ((active: boolean) => void) | undefined;
    const subscribe = vi.spyOn(rundevService, "subscribeMainWindowActivity").mockImplementation(callback => { notify = callback; return () => {}; });
    const resize = vi.spyOn(rundevService, "setSystemPanelExpanded");
    const view = render(<App />);
    try {
      await openLearningHub();
      expect(resize).toHaveBeenLastCalledWith(true, "left", undefined, false, true);
      fireEvent.click(screen.getByRole("button", { name: "오늘의 3문제 시작하기" }));
      fireEvent.click(within(await screen.findByRole("group", { name: "OX 답 선택" })).getByRole("button", { name: /O/ }));
      await screen.findByRole("button", { name: "다음 문제" });
      expect(screen.getByRole("button", { name: "개발자 캐릭터 채찍질하기" })).toBeVisible();
      expect(screen.getByRole("complementary", { name: "학습 패널" })).toBeInTheDocument();
      act(() => notify?.(false));
      act(() => notify?.(true));
      expect(resize).toHaveBeenLastCalledWith(true, "left", "left", false, true);
      fireEvent.click(screen.getByRole("button", { name: "활동 통계" }));
      await screen.findByRole("complementary", { name: "활동 통계" });
      expect(screen.queryByRole("complementary", { name: "학습 패널" })).not.toBeInTheDocument();
      await openLearningHub();
      fireEvent.click(screen.getByRole("button", { name: "오늘의 3문제 이어하기" }));
      expect(await screen.findByRole("button", { name: "다음 문제" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "시스템 메트릭" }));
      await screen.findByRole("button", { name: "장치 상세 접기" });
      expect(screen.queryByRole("complementary", { name: "학습 패널" })).not.toBeInTheDocument();
      expect(resize).toHaveBeenLastCalledWith(true, "right", "left");
    } finally { view.unmount(); resize.mockRestore(); subscribe.mockRestore(); }
  });

  it.each([
    { side: "left", label: "활동 통계", pinned: false },
    { side: "right", label: "시스템 메트릭", pinned: false },
    { side: "right", label: "시스템 메트릭", pinned: true }
  ] as const)("opens learning beside home and restores the $side panel (pinned: $pinned)", async ({ side, label, pinned }) => {
    localStorage.clear();
    localStorage.setItem("rundev.systemSummaryPinned", String(pinned));
    const resize = vi.spyOn(rundevService, "setSystemPanelExpanded");
    const view = render(<App />);
    try {
      fireEvent.click(await screen.findByRole("button", { name: label }));
      await waitFor(() => expect(resize).toHaveBeenLastCalledWith(true, side, undefined));
      resize.mockClear();
      await openLearningHub();
      expect(resize).toHaveBeenLastCalledWith(true, "left", side, false, true);
      expect(screen.getByRole("complementary", { name: "학습 패널" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "개발자 캐릭터 채찍질하기" })).toBeVisible();
      expect(screen.getByRole("button", { name: "학습 열기" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.queryByRole("complementary", { name: "활동 통계" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "오늘의 3문제 시작하기" }));
      await screen.findByRole("group", { name: "OX 답 선택" });
      expect(resize).toHaveBeenLastCalledWith(true, "left", side, false, true);
      fireEvent.click(screen.getByRole("button", { name: "홈" }));
      expect(document.querySelector(".popover-shell")).toHaveClass(`panel-${side}`);
      expect(resize).toHaveBeenLastCalledWith(true, side, "left", pinned);
    } finally { view.unmount(); resize.mockRestore(); }
  });

  it("starts with field tiles and shares the chosen field and current answer between the top tabs", async () => {
    await import("./components/DailyLearning");
    localStorage.clear();
    let view = render(<App />);
    try {
      fireEvent.click(await screen.findByRole("button", { name: "학습 열기" }));
      expect(await screen.findByRole("heading", { name: "어떤 분야를 볼까요?" })).toBeInTheDocument();
      const fields = screen.getByRole("navigation", { name: "학습 분야" });
      expect(within(fields).getAllByRole("button")).toHaveLength(16);
      expect(within(fields).getByRole("button", { name: "네트워크" })).toHaveAttribute("aria-description", "문제 14개, 용어 18개");
      fireEvent.click(within(fields).getByRole("button", { name: "운영체제" }));
      expect(document.querySelectorAll(".learning-catalog-list > button")).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: "용어" }));
      expect(document.querySelectorAll(".learning-term-list > details")).toHaveLength(3);
      fireEvent.click(screen.getByRole("button", { name: "문제" }));
      fireEvent.click(screen.getByRole("button", { name: "무한 모드" }));
      fireEvent.click(within(await screen.findByRole("group", { name: "OX 답 선택" })).getByRole("button", { name: /O/ }));
      await screen.findByText("내 정답률 100% · 정답 1 / 오답 0");
      fireEvent.click(screen.getByRole("button", { name: "용어" }));
      expect(document.querySelectorAll(".learning-term-list > details")).toHaveLength(3);
      fireEvent.click(screen.getByRole("button", { name: "문제" }));
      expect(screen.getByRole("button", { name: "다음 문제" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "다음 문제" }));
      await waitFor(() => expect(screen.getByRole("button", { name: /O.*맞아요/ })).toBeEnabled());
      expect((await learningService.getDailyLearning()).practice?.fieldId).toBe("os");
      fireEvent.click(screen.getByRole("button", { name: "홈" }));
      view.unmount(); view = render(<App />);
      await openLearningHub();
      fireEvent.click(await screen.findByRole("button", { name: "무한 모드 이어하기" }));
      expect(await screen.findByRole("heading", { name: "같은 프로세스의 여러 스레드는 메모리 공간을 공유할 수 있다." })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "분야 선택" })).toHaveTextContent("운영체제");
    } finally { view.unmount(); }
  });
  it("shares glossary definitions and personal accuracy between question, catalog and resumed infinite mode", async () => {
    await import("./components/DailyLearning");
    localStorage.clear();
    const popup = vi.spyOn(window, "open").mockImplementation(() => null);
    let view = render(<App />);
    try {
      fireEvent.click(await screen.findByRole("button", { name: "학습 열기" }));
      fireEvent.click(await screen.findByRole("button", { name: "문제 도감" }));
      fireEvent.click(screen.getByRole("button", { name: "문제 풀기: 작은 전송을 모으는 Nagle" }));
      const choices = await screen.findByRole("group", { name: "OX 답 선택" });
      fireEvent.click(within(choices).getByRole("button", { name: /X/ }));
      await screen.findByText("내 정답률 0% · 정답 0 / 오답 1");
      fireEvent.click(screen.getByText("Nagle 알고리즘", { exact: true }));
      fireEvent.click(screen.getByRole("link", { name: "Nagle 알고리즘 공식 설명" }));
      expect(popup).toHaveBeenCalledWith("https://www.rfc-editor.org/rfc/rfc896.html", "_blank", "noopener,noreferrer");
      fireEvent.click(screen.getByRole("button", { name: "문제 도감" }));
      const entry = screen.getByRole("button", { name: "문제 풀기: 작은 전송을 모으는 Nagle" });
      expect(within(entry).getByText(/정답률 0%/)).toBeInTheDocument();
      fireEvent.click(entry);
      fireEvent.click(within(await screen.findByRole("group", { name: "OX 답 선택" })).getByRole("button", { name: /O/ }));
      await screen.findByText("내 정답률 50% · 정답 1 / 오답 1");
      fireEvent.click(screen.getByRole("button", { name: "용어" }));
      fireEvent.change(screen.getByRole("searchbox", { name: "용어 검색" }), { target: { value: "Nagle" } });
      fireEvent.click(screen.getByText("Nagle 알고리즘", { exact: true }));
      expect(screen.getByRole("link", { name: "Nagle 알고리즘 공식 설명" })).toHaveAttribute("href", "https://www.rfc-editor.org/rfc/rfc896.html");
      fireEvent.click(screen.getByRole("button", { name: "홈" }));
      view.unmount(); view = render(<App />);
      await openLearningHub();
      fireEvent.click(await screen.findByRole("button", { name: "문제풀이 이어하기" }));
      expect(await screen.findByText("내 정답률 50% · 정답 1 / 오답 1")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "다음 문제" })).toBeInTheDocument();
    } finally { view.unmount(); popup.mockRestore(); }
  });
  it("filters the catalog by field, opens a non-TCP explanation and resumes it after remount", async () => {
    await import("./components/DailyLearning");
    localStorage.clear();
    const popup = vi.spyOn(window, "open").mockImplementation(() => null);
    let view = render(<App />);
    try {
      fireEvent.click(await screen.findByRole("button", { name: "학습 열기" }));
      fireEvent.click(await screen.findByRole("button", { name: "문제 도감" }));
      fireEvent.click(screen.getByRole("button", { name: "분야 선택" }));
      fireEvent.click(screen.getByRole("button", { name: "데이터베이스" }));
      expect(document.querySelectorAll(".learning-catalog-list > button")).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: "문제 풀기: 조회 속도와 쓰기 비용" }));
      const prompt = "인덱스를 추가하면 조회뿐 아니라 데이터 추가·수정도 항상 빨라진다.";
      expect(await screen.findByRole("heading", { name: prompt })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "모르겠어요 · 설명 보기" }));
      await screen.findByRole("button", { name: "다음 문제" });
      fireEvent.click(screen.getByRole("link", { name: "근거 보기 ↗" }));
      expect(popup).toHaveBeenCalledWith("https://www.postgresql.org/docs/current/indexes.html", "_blank", "noopener,noreferrer");
      fireEvent.click(screen.getByRole("button", { name: "홈" }));
      view.unmount(); view = render(<App />);
      await openLearningHub();
      fireEvent.click(await screen.findByRole("button", { name: "문제풀이 이어하기" }));
      expect(await screen.findByRole("heading", { name: prompt })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "다음 문제" })).toBeInTheDocument();
      expect((await learningService.getDailyLearning()).cursor).toBe(0);
    } finally { view.unmount(); popup.mockRestore(); }
  });
  it("starts daily learning directly from home, returns home, and restores the same explanation after remount", async () => {
    await import("./components/DailyLearning");
    localStorage.clear();
    const popup = vi.spyOn(window, "open");
    let view = render(<App />);
    try {
      fireEvent.click(screen.getByRole("button", { name: "학습 열기" }));
      fireEvent.click(await screen.findByRole("button", { name: "오늘의 3문제 시작하기" }));
      const choices = await screen.findByRole("group", { name: "OX 답 선택" });
      expect(screen.queryByText("어떤 주제를 풀어볼까요?")).not.toBeInTheDocument();
      fireEvent.click(within(choices).getByRole("button", { name: /X/ }));
      await screen.findByRole("button", { name: "다음 문제" });
      const prompt = screen.getByRole("heading", { level: 1 }).textContent;
      fireEvent.click(screen.getByRole("button", { name: "홈" }));
      expect(screen.getByRole("button", { name: "학습 열기" }).querySelector(".learning-progress-badge")).toHaveTextContent("1/3");
      await openLearningHub();
      fireEvent.click(screen.getByRole("button", { name: "오늘의 3문제 이어하기" }));
      expect(await screen.findByRole("button", { name: "다음 문제" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(prompt!);
      expect(screen.getByRole("button", { name: /X.*아니에요/ })).toHaveAttribute("aria-pressed", "true");
      view.unmount(); view = render(<App />);
      await openLearningHub();
      fireEvent.click(await screen.findByRole("button", { name: "오늘의 3문제 이어하기" }));
      expect(await screen.findByRole("button", { name: "다음 문제" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(prompt!);
      expect(popup).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "다음 문제" }));
      await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe(prompt));
      expect(screen.getByRole("group", { name: "OX 답 선택" }).querySelectorAll("button")).toHaveLength(2);
      fireEvent.click(screen.getByRole("button", { name: "홈" }));
      fireEvent.click(screen.getByRole("button", { name: "앱 메뉴" }));
      expect(screen.queryByRole("menuitem", { name: "오늘의 3문제" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "학습 열기" })).toBeInTheDocument();
    } finally { view.unmount(); popup.mockRestore(); }
  });
  it("retains the completion screen when the daily bundle is finished and the tray is reopened or recreated", async () => {
    await import("./components/DailyLearning");
    localStorage.clear();
    const initial = await learningService.getDailyLearning();
    localStorage.setItem("rundev.learning.preview.daily.v1", JSON.stringify({ ...initial, cursor: 2, answer: -1 }));
    let notify: ((active: boolean) => void) | undefined;
    const subscribe = vi.spyOn(rundevService, "subscribeMainWindowActivity").mockImplementation(callback => { notify = callback; return () => {}; });
    let view = render(<App />);
    try {
      await openLearningHub();
      fireEvent.click(await screen.findByRole("button", { name: "오늘의 3문제 이어하기" }));
      fireEvent.click(await screen.findByRole("button", { name: "오늘 학습 마치기" }));
      expect(await screen.findByRole("heading", { name: "오늘의 학습 완료" })).toBeInTheDocument();
      for (let reopen = 0; reopen < 3; reopen++) {
        act(() => notify?.(false));
        await act(async () => { notify?.(true); });
        expect(screen.getByRole("heading", { name: "오늘의 학습 완료" })).toBeInTheDocument();
        expect(screen.queryByRole("group", { name: "OX 답 선택" })).not.toBeInTheDocument();
      }
      view.unmount(); view = render(<App />);
      await openLearningHub();
      fireEvent.click(await screen.findByRole("button", { name: "오늘 학습 완료 보기" }));
      expect(await screen.findByRole("heading", { name: "오늘의 학습 완료" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "홈으로 돌아가기" }));
      const completedEntry = screen.getByRole("button", { name: "학습 열기" });
      expect(completedEntry.querySelector(".learning-completed-mark")).toBeInTheDocument();
      expect(completedEntry.querySelector(".learning-progress-badge")).not.toBeInTheDocument();
      expect(completedEntry.querySelector(".learning-state-dot")).not.toBeInTheDocument();
    } finally { view.unmount(); subscribe.mockRestore(); }
  });
  it("opens the same embedded learning screen from native entry requests", async () => {
    await import("./components/DailyLearning");
    localStorage.clear();
    const view = render(<App />);
    try {
      await act(async () => { await learningService.openLearning(); });
      expect(await screen.findByRole("region", { name: "데일리 간편 학습" })).toBeInTheDocument();
      fireEvent.keyDown(window, { key: "Escape" });
      expect(await screen.findByRole("button", { name: "학습 열기" })).toBeInTheDocument();
    } finally { view.unmount(); }
  });
  it("keeps the full activity status and opens speech without entering learning", async () => {
    localStorage.clear();
    const view = render(<App />);
    try {
      await screen.findByRole("button", { name: "학습 열기" });
      act(() => useDashboardStore.setState({ currentActivity: { activeSeconds: 60, active: true, focused: true, appName: "Visual Studio Code Insiders" } }));
      const status = screen.getByLabelText("현재 활동 상태");
      expect(status).toHaveTextContent("Visual Studio Code Insiders에서");
      expect(status.textContent!.length).toBeGreaterThan("Visual Studio Code Insiders에서".length);
      expect(screen.queryByRole("region", { name: "캐릭터 한마디" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "개발자 캐릭터 채찍질하기" }));
      expect(screen.getByRole("region", { name: "캐릭터 한마디" })).toBeInTheDocument();
      expect(screen.getByLabelText("현재 활동 상태")).toHaveTextContent(status.textContent!);
      expect(screen.queryByRole("region", { name: "데일리 간편 학습" })).not.toBeInTheDocument();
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
  it("opens and closes the trait modal without moving or resizing the native popover", async () => {
    // This regression checks native layout calls, independent of cold chunk loading.
    await import("./components/TraitDialog");
    localStorage.clear();
    const resize = vi.spyOn(rundevService, "setSystemPanelExpanded");
    const view = render(<App />);
    try {
      const button = await screen.findByRole("button", { name: /특성 열기/ });
      resize.mockClear();
      fireEvent.click(button);
      expect(await screen.findByRole("dialog", { name: "개발자 특성" })).toBeInTheDocument();
      expect(resize).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "특성 닫기" }));
      expect(screen.queryByRole("dialog", { name: "개발자 특성" })).not.toBeInTheDocument();
      expect(resize).not.toHaveBeenCalled();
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
    expect(await screen.findAllByRole("radio")).toHaveLength(13);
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
    const resize = vi.spyOn(rundevService, "setSystemPanelExpanded");
    const view = render(<App />);
    try {
      for (let reopen = 0; reopen < 3; reopen += 1) {
        act(() => notify?.(false));
        resize.mockClear();
        act(() => notify?.(true));
        expect(resize).toHaveBeenLastCalledWith(false, "right", undefined, true);
        expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("width", "372");
        expect(document.querySelector(".system-strip")).toHaveClass("compact");
      }
    } finally {
      view.unmount();
      resize.mockRestore();
      subscribe.mockRestore();
    }
  });

  it("unpins the collapsed system summary in one click and saves the collapsed width", () => {
    localStorage.clear();
    localStorage.setItem("rundev.systemSummaryPinned", "true");
    localStorage.setItem("rundev.systemPanelExpanded", "false");
    const resize = vi.spyOn(rundevService, "setSystemPanelExpanded");
    const view = render(<App />);
    expect(screen.getByRole("button", { name: "장치 상세 펼치기" })).toBeInTheDocument();
    const unpin = screen.getByRole("button", { name: "장치 요약 고정 해제" });
    expect(unpin).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(unpin);
    expect(screen.queryByRole("complementary", { name: "장치 상태" })).not.toBeInTheDocument();
    expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("width", "320");
    expect(resize).toHaveBeenLastCalledWith(false, "right", undefined, false);
    expect(localStorage.getItem("rundev.systemSummaryPinned")).toBe("false");
    view.unmount();
    render(<App />);
    expect(screen.queryByRole("complementary", { name: "장치 상태" })).not.toBeInTheDocument();
    resize.mockRestore();
  });

  it("opens only one AI provider detail at a time and closes it on a second click", () => {
    localStorage.clear();
    render(<App />);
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
    const resize = vi.spyOn(rundevService, "setSystemPanelExpanded");
    const view = render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "시스템 메트릭" }));
    fireEvent.click(screen.getByRole("button", { name: "장치 요약 고정하기" }));
    fireEvent.click(screen.getByRole("button", { name: "장치 상세 접기" }));
    await waitFor(() => expect(document.querySelector(".system-strip")).toHaveClass("compact"));
    expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("width", "372");
    expect(resize).toHaveBeenLastCalledWith(false, "right", "right", true);
    expect(screen.getByRole("button", { name: "장치 상세 펼치기" })).toBeInTheDocument();
    view.unmount();
    render(<App />);
    expect(document.querySelector(".system-strip")).toHaveClass("compact");
    expect(resize).toHaveBeenLastCalledWith(false, "right", undefined, true);
    fireEvent.click(screen.getByRole("button", { name: "장치 상세 펼치기" }));
    fireEvent.click(screen.getByRole("button", { name: "장치 요약 고정 해제" }));
    fireEvent.click(screen.getByRole("button", { name: "장치 상세 접기" }));
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "장치 상태" })).not.toBeInTheDocument());
    expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("width", "320");
    expect(resize).toHaveBeenLastCalledWith(false, "right", "right", false);
    resize.mockRestore();
  });
  it("renders the starter dashboard", async () => {
    localStorage.clear();
    render(<App />);
    expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("width", "320");
    expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("height", "520");
    expect(await screen.findByRole("img", { name: "RunDev" })).toBeInTheDocument();
    const levelButton = await screen.findByRole("button", { name: /레벨 1 · 새싹 개발자 · 특성 열기/ });
    expect(levelButton).toHaveAccessibleName(/사용 가능 포인트 3/);
    expect(levelButton.querySelector(".growth-trait-points")).toHaveTextContent("3P");
    expect(levelButton.querySelector(".growth-trait-points")).toHaveAttribute("title", "사용 가능한 특성 포인트 3개");
    expect(await screen.findByText("개발 활동")).toBeInTheDocument();
    expect(await screen.findByText("개발 도구 노려본 시간")).toBeInTheDocument();
    expect(await screen.findByText("마지막으로 본 도구")).toBeInTheDocument();
    expect(await screen.findByText("20분마다")).toBeInTheDocument();
    expect(await screen.findByText("2,000회마다")).toBeInTheDocument();
    expect(await screen.findAllByText(/^오늘 \d+회 달성$/)).toHaveLength(2);
    expect(await screen.findByText("Claude Code")).toBeInTheDocument();
    expect(await screen.findByText("AI 사용량")).toBeInTheDocument();
    expect(await screen.findByText("Cursor")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar", { name: "이번 주 AI 토큰 사용 XP" })).not.toBeInTheDocument();
    const salary = screen.getByRole("region", { name: "실시간 월급" });
    expect(salary.parentElement).toBe(screen.getByRole("region", { name: "레벨 성장" }).parentElement);
    expect(screen.getAllByRole("region", { name: "실시간 월급" })).toHaveLength(1);
    for (const metric of document.querySelectorAll(".activity-metric")) {
      expect(metric.querySelector(".activity-metric-heading > span")).toBeInTheDocument();
      expect(metric.querySelector(".activity-metric-heading > strong")).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("button", { name: "시스템 메트릭" }));
    expect(document.querySelector(".popover-shell")).toHaveClass("panel-right");
    expect(screen.getByRole("button", { name: "장치 상세 접기" })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    expect(document.querySelector(".whip-crack-canvas")).toHaveAttribute("width", "492");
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
    expect(await screen.findByText("오늘 두드린 키보드")).toBeInTheDocument();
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
