import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ActivityAppsDialog } from "./ActivityAppsDialog";
import * as service from "../services/activityApps";

beforeEach(() => localStorage.clear());
it("excludes builtins, adds a searched running app and restores only activity settings", async () => {
  const scan = vi.spyOn(service, "discoverActivityApps").mockResolvedValue([{ identifier: "custom.exe", name: "Custom Editor", enabled: false, builtin: false }]);
  localStorage.setItem("unrelated", "preserve");
  const view = render(<ActivityAppsDialog onClose={() => {}} />);
  try {
    fireEvent.click(await screen.findByRole("button", { name: "VS Code 제외" }));
    expect(await screen.findByRole("button", { name: "VS Code 추가" })).toBeInTheDocument();
    expect((await service.getActivityApps()).find(app => app.identifier === "code.exe")?.enabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "실행 중" }));
    fireEvent.change(screen.getByRole("textbox", { name: "앱 검색" }), { target: { value: "custom" } });
    fireEvent.click(await screen.findByRole("button", { name: "Custom Editor 추가" }));
    expect(await screen.findByRole("button", { name: "Custom Editor 제외" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "기본 목록으로 복원" }));
    fireEvent.click(screen.getByRole("button", { name: "초기화" }));
    await waitFor(async () => expect((await service.getActivityApps()).every(app => app.builtin && app.enabled)).toBe(true));
    expect(localStorage.getItem("unrelated")).toBe("preserve");
    expect(scan).toHaveBeenCalledWith("running");
  } finally { view.unmount(); scan.mockRestore(); }
});

it("keeps the dialog and previous rules when saving fails", async () => {
  const save = vi.spyOn(service, "setActivityApp").mockRejectedValue(new Error("저장 실패"));
  const view = render(<ActivityAppsDialog onClose={() => {}} />);
  try {
    fireEvent.click(await screen.findByRole("button", { name: "VS Code 제외" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("저장 실패");
    expect(screen.getByRole("button", { name: "VS Code 제외" })).toBeInTheDocument();
  } finally { view.unmount(); save.mockRestore(); }
});
