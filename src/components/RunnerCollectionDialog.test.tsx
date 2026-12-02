import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RunnerCollectionDialog } from "./RunnerCollectionDialog";
import * as service from "../services/rundev";
import type { RunnerSkinCollection } from "../types/activity";

const fixture: RunnerSkinCollection = {
  selected: { runnerId: "coding-cat", skinId: "default" }, totalDevelopmentSeconds: 10_800,
  characters: [
    { runnerId: "coding-cat", name: "코딩 고양이", skins: [{ skinId: "default", name: "기본 스킨", description: "기본 고양이", owned: true, equipped: true, requiredActiveSeconds: 0 }] },
    { runnerId: "coding-vtuber", name: "핑크 버튜버", skins: [
      { skinId: "default", name: "기본 스킨", description: "기본 버튜버", owned: true, equipped: true, requiredActiveSeconds: 0 },
      { skinId: "pool-party", name: "수영장 파티", description: "여름 외형", owned: false, equipped: false, requiredActiveSeconds: 18_000 }
    ] }
  ]
};
function props() { return { selection: fixture.selected, characterWindowVisible: false, characterFollowsPointer: false, onClose: vi.fn(), onSelectionChanged: vi.fn().mockResolvedValue(undefined), onToggleCharacterWindow: vi.fn().mockResolvedValue(undefined), onToggleCharacterFollowing: vi.fn().mockResolvedValue(undefined) }; }
afterEach(() => vi.restoreAllMocks());

it("browses characters and locked skins without equipping, with visible unlock requirements", async () => {
  vi.spyOn(service, "getRunnerSkinCollection").mockResolvedValue(structuredClone(fixture));
  const equip = vi.spyOn(service, "equipRunnerSkin");
  render(<RunnerCollectionDialog {...props()} />);
  fireEvent.change(await screen.findByRole("searchbox", { name: "캐릭터 검색" }), { target: { value: "버튜버" } });
  expect(screen.queryByRole("button", { name: "코딩 고양이" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "핑크 버튜버" }));
  const locked = screen.getByRole("button", { name: "스킨 미리보기: 수영장 파티" });
  expect(locked).toBeEnabled();
  fireEvent.click(locked);
  expect(locked).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("progressbar", { name: "수영장 파티 해금 진행도" })).toHaveAttribute("aria-valuenow", "10800");
  const preview = screen.getByRole("region", { name: "외형 미리보기" });
  expect(within(preview).getByText("누적 집중 5시간")).toBeInTheDocument();
  expect(within(preview).getByText("3시간 / 5시간 · 2시간 남음")).toBeInTheDocument();
  expect(within(preview).getByRole("button", { name: "잠김" })).toBeDisabled();
  expect(equip).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "캐릭터 목록" }));
  expect(screen.getByRole("button", { name: "코딩 고양이" })).toHaveAccessibleDescription(/장착 중/);
});

it("filters skins and equips the preview only after the explicit action", async () => {
  const data = structuredClone(fixture);
  vi.spyOn(service, "getRunnerSkinCollection").mockImplementation(async () => structuredClone(data));
  const equip = vi.spyOn(service, "equipRunnerSkin").mockImplementation(async (runnerId, skinId) => {
    data.selected = { runnerId, skinId }; return data.selected;
  });
  const callbacks = props();
  render(<RunnerCollectionDialog {...callbacks} />);
  fireEvent.click(await screen.findByRole("button", { name: "핑크 버튜버" }));
  fireEvent.click(screen.getByRole("button", { name: "잠김" }));
  expect(screen.queryByRole("button", { name: "스킨 미리보기: 기본 스킨" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "보유" }));
  fireEvent.click(screen.getByRole("button", { name: "스킨 미리보기: 기본 스킨" }));
  expect(equip).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "장착하기" }));
  await waitFor(() => expect(equip).toHaveBeenCalledExactlyOnceWith("coding-vtuber", "default"));
  await waitFor(() => expect(callbacks.onSelectionChanged).toHaveBeenCalledOnce());
  await waitFor(() => expect(screen.getByRole("button", { name: "장착 중" })).toBeDisabled());
});

it("keeps the equipped character when saving fails and offers a retry", async () => {
  vi.spyOn(service, "getRunnerSkinCollection").mockResolvedValue(structuredClone(fixture));
  vi.spyOn(service, "equipRunnerSkin").mockRejectedValue(new Error("저장 실패"));
  const callbacks = props();
  render(<RunnerCollectionDialog {...callbacks} />);
  fireEvent.click(await screen.findByRole("button", { name: "핑크 버튜버" }));
  fireEvent.click(screen.getByRole("button", { name: "장착하기" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("저장 실패");
  expect(screen.getByRole("button", { name: "장착하기" })).toBeEnabled();
  expect(callbacks.onSelectionChanged).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "캐릭터 목록" }));
  expect(screen.getByRole("button", { name: "코딩 고양이" })).toHaveAccessibleDescription(/장착 중/);
});
