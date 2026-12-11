import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SalaryCard } from "./SalaryCard";
import { getSalarySettings, getSalarySnapshot, saveSalarySettings } from "../services/salary";

vi.mock("../services/salary", () => ({
  salaryAvailable: () => true,
  getSalarySettings: vi.fn(), getSalarySnapshot: vi.fn(), saveSalarySettings: vi.fn(),
  subscribeSalaryChanges: () => Promise.resolve(() => {})
}));
const settings = { monthlyWon: 3000000, payday: 25, startMinute: 540, endMinute: 1080,
  lunchStartMinute: 720, lunchEndMinute: 780, dailyMinutes: 480, weekdays: [0,1,2,3,4] };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSalarySettings).mockResolvedValue(null);
  vi.mocked(saveSalarySettings).mockResolvedValue(undefined);
  vi.mocked(getSalarySnapshot).mockResolvedValue({ cycleStart: "2026-10-25", nextPayday: "2026-11-25",
    cycleWon: 123456.78, todayWon: 1234, wonPerSecond: 4.73, working: true, workStatus: "working" as const, secondsUntilEnd: 3600, workdays: 22 });
});
afterEach(cleanup);

describe("SalaryCard", () => {
  it("previews edited work and lunch times immediately, including a day without lunch", async () => {
    render(<SalaryCard />);
    fireEvent.click(await screen.findByRole("button", { name: "급여 설정" }));
    expect(screen.getByRole("img", { name: /출근 09:00.*점심 12:00부터 13:00까지.*퇴근 18:00.*근무 8시간/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("퇴근"), { target: { value: "17:00" } });
    expect(screen.getByRole("img", { name: /퇴근 17:00, 근무 7시간/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("점심 종료"), { target: { value: "12:00" } });
    expect(screen.getByRole("img", { name: /점심 없음, 퇴근 17:00, 근무 8시간/ })).toBeInTheDocument();
    expect(saveSalarySettings).not.toHaveBeenCalled();
  });

  it("does not draw a misleading timeline while clock times are out of order", async () => {
    render(<SalaryCard />);
    fireEvent.click(await screen.findByRole("button", { name: "급여 설정" }));
    fireEvent.change(screen.getByLabelText("출근"), { target: { value: "19:00" } });
    expect(screen.queryByRole("img", { name: /출근/ })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("시간의 순서를 확인");
    fireEvent.change(screen.getByLabelText("출근"), { target: { value: "09:00" } });
    expect(screen.getByRole("img", { name: /근무 8시간/ })).toBeInTheDocument();
  });

  it("distributes explanations into field help and closes help before the dialog on Escape", async () => {
    render(<SalaryCard />);
    fireEvent.click(await screen.findByRole("button", { name: "급여 설정" }));
    expect(screen.queryByText(/로컬 DB는 암호화/)).not.toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "월 급여 (원) 도움말" }));
    expect(screen.getByRole("note", { name: "월 급여 (원) 안내" })).toHaveTextContent("세전·세후");
    fireEvent.keyDown(screen.getByRole("button", { name: "월 급여 (원) 도움말" }), { key: "Escape" });
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "매월 급여일 도움말" }));
    expect(screen.getByRole("note")).toHaveTextContent("말일");
    fireEvent.click(screen.getByRole("button", { name: "근무 요일 도움말" }));
    expect(screen.getAllByRole("note")).toHaveLength(1);
    expect(screen.getByRole("note")).toHaveTextContent("공휴일이나 휴가");
    fireEvent.pointerDown(screen.getByLabelText("월 급여 (원)"));
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("opens settings by clicking the amount and returns focus to the whole card", async () => {
    vi.mocked(getSalarySettings).mockResolvedValue(settings);
    render(<SalaryCard />);
    fireEvent.click(await screen.findByText("₩123,456"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText("예상")).not.toBeInTheDocument();
    expect(screen.getByText("이번 달")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "급여 설정" })).toHaveFocus();
  });
  it("reuses the dashboard snapshot without a second salary polling loop", async () => {
    vi.mocked(getSalarySettings).mockResolvedValue(settings);
    render(<SalaryCard snapshot={null} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "급여 설정" })).toBeEnabled());
    expect(getSalarySnapshot).not.toHaveBeenCalled();
  });
  it.each([
    ["working", "근무 중", 7384, "퇴근까지 02:03:04"],
    ["lunch", "점심시간", 6 * 3600, null],
    ["finished", "퇴근", null, null],
    ["beforeWork", "출근 전", 9 * 3600, null],
    ["dayOff", "휴무", null, null]
  ] as const)("displays native %s state and the correct end-of-shift countdown", async (workStatus, label, secondsUntilEnd, countdown) => {
    vi.mocked(getSalarySettings).mockResolvedValue(settings);
    vi.mocked(getSalarySnapshot).mockResolvedValue({ cycleStart: "2026-10-25", nextPayday: "2026-11-25",
      cycleWon: 123456, todayWon: 1234, wonPerSecond: 4.73, working: workStatus === "working",
      workStatus, secondsUntilEnd, workdays: 22 });
    render(<SalaryCard />);
    expect(await screen.findByText(label)).toHaveClass(workStatus);
    if (countdown) expect(screen.getByText("퇴근까지").parentElement).toHaveTextContent(countdown);
    else expect(screen.queryByText(/^퇴근까지/)).not.toBeInTheDocument();
  });

  it("automatically recovers a failed initial read without losing saved settings", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(getSalarySettings).mockRejectedValueOnce("pool timed out").mockResolvedValue(settings);
      render(<SalaryCard />);
      await act(async () => {});
      expect(screen.getByRole("alert")).toHaveTextContent("자동으로 다시 시도");
      expect(screen.getByRole("button", { name: "급여 설정" })).toBeDisabled();
      expect(screen.queryByText("급여와 근무시간을 설정해 주세요.")).not.toBeInTheDocument();
      await act(async () => { vi.advanceTimersByTime(2_000); });
      expect(getSalarySettings).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "급여 설정" })).toBeEnabled();
      expect(screen.getByText("₩123,456")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "급여 설정" }));
      expect(screen.getByLabelText("월 급여 (원)")).toHaveValue(settings.monthlyWon);
      cleanup();
      await act(async () => { vi.advanceTimersByTime(5_000); });
      expect(getSalarySettings).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
  });

  it("can retry a failed initial read immediately", async () => {
    vi.mocked(getSalarySettings).mockRejectedValueOnce("temporary IPC failure").mockResolvedValue(settings);
    render(<SalaryCard />);
    fireEvent.click(await screen.findByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("₩123,456")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(saveSalarySettings).not.toHaveBeenCalled();
  });

  it("saves explicit settings then displays the Rust snapshot", async () => {
    render(<SalaryCard />);
    await waitFor(() => expect(screen.getByRole("button", { name: "급여 설정" })).toBeEnabled());
    expect(getSalarySnapshot).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "급여 설정" }));
    fireEvent.change(screen.getByLabelText("월 급여 (원)"), { target: { value: "4000000" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(saveSalarySettings).toHaveBeenCalledWith({ ...settings, monthlyWon: 4000000 }));
    expect(await screen.findByText("₩123,456")).toBeInTheDocument();
    expect(screen.getByText(/근무 중/)).toBeInTheDocument();
  });

  it("keeps the form and inputs when native validation fails", async () => {
    vi.mocked(getSalarySettings).mockResolvedValue(settings);
    vi.mocked(saveSalarySettings).mockRejectedValue("하루 총근무시간을 확인하세요.");
    render(<SalaryCard />);
    await waitFor(() => expect(screen.getByRole("button", { name: "급여 설정" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "급여 설정" }));
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("하루 총근무시간");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("월 급여 (원)")).toHaveValue(3000000);
    const previousCalls = vi.mocked(getSalarySnapshot).mock.calls.length;
    fireEvent.focus(window);
    await waitFor(() => expect(vi.mocked(getSalarySnapshot).mock.calls.length).toBeGreaterThan(previousCalls));
    expect(screen.getByRole("alert")).toHaveTextContent("하루 총근무시간");
  });

  it("deletes stored settings and removes the amount", async () => {
    vi.mocked(getSalarySettings).mockResolvedValue(settings);
    render(<SalaryCard />);
    expect(await screen.findByText("₩123,456")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "급여 설정" }));
    fireEvent.click(screen.getByRole("button", { name: "설정 삭제" }));
    await waitFor(() => expect(saveSalarySettings).toHaveBeenCalledWith(null));
    await waitFor(() => expect(screen.queryByText("₩123,456")).not.toBeInTheDocument());
  });
});
