import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RunnerCollectionDialog } from "./RunnerCollectionDialog";
import * as service from "../services/rundev";
import type { RunnerSkinCollection } from "../types/activity";

const fixture: RunnerSkinCollection = {
  selected: { runnerId: "coding-cat", skinId: "default" }, totalDevelopmentSeconds: 10_800,
  characters: [
    { runnerId: "coding-cat", name: "코딩 고양이", skins: [{ skinId: "default", name: "기본 스킨", description: "기본 고양이", owned: true, equipped: true, requiredActiveSeconds: 0 }, { skinId: "space-cat", name: "우주냥", description: "우주 고양이", owned: true, equipped: false, requiredActiveSeconds: 0 }] },
    { runnerId: "coding-vtuber", name: "핑크 버튜버", skins: [
      { skinId: "default", name: "기본 스킨", description: "기본 버튜버", owned: true, equipped: true, requiredActiveSeconds: 0 },
      { skinId: "pool-party", name: "수영장 파티", description: "여름 외형", owned: false, equipped: false, requiredActiveSeconds: 18_000 },
      { skinId: "santa", name: "산타", description: "겨울 외형", owned: true, equipped: false, requiredActiveSeconds: 0 }
    ] }
  ]
};
function props() { return { selection: fixture.selected, characterWindowVisible: false, characterFollowsPointer: false, onClose: vi.fn(), onSelectionChanged: vi.fn().mockResolvedValue(undefined), onToggleCharacterWindow: vi.fn().mockResolvedValue(undefined), onToggleCharacterFollowing: vi.fn().mockResolvedValue(undefined) }; }
afterEach(() => vi.restoreAllMocks());

function mockCollection() {
  const data = structuredClone(fixture);
  vi.spyOn(service, "getRunnerSkinCollection").mockImplementation(async () => structuredClone(data));
  const equip = vi.spyOn(service, "equipRunnerSkin").mockImplementation(async (runnerId, skinId) => {
    data.selected = { runnerId, skinId };
    data.characters.forEach(item => { if (item.runnerId === runnerId) item.skins.forEach(skin => { skin.equipped = skin.skinId === skinId; }); });
    return data.selected;
  });
  return { data, equip };
}

it("keeps the character grid visible and previews locked skins without applying them", async () => {
  const { equip } = mockCollection();
  render(<RunnerCollectionDialog {...props()} />);
  const roster = await screen.findByRole("group", { name: "캐릭터 선택" });
  fireEvent.click(screen.getByRole("button", { name: "핑크 버튜버" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "다음 스킨: 수영장 파티" })).toBeEnabled());
  expect(screen.getByRole("group", { name: "캐릭터 선택" })).toBe(roster);
  expect(screen.getByRole("button", { name: "코딩 고양이" })).toBeInTheDocument();
  const locked = screen.getByRole("button", { name: "다음 스킨: 수영장 파티" });
  expect(locked).toBeEnabled();
  fireEvent.click(locked);
  expect(screen.getByRole("button", { name: "스킨 선택: 수영장 파티" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("progressbar", { name: "수영장 파티 해금 진행도" })).toHaveAttribute("aria-valuenow", "10800");
  const preview = screen.getByRole("region", { name: "외형 미리보기" });
  expect(within(preview).getByText("누적 집중 5시간")).toBeInTheDocument();
  expect(within(preview).getByText("3시간 / 5시간 · 2시간 남음")).toBeInTheDocument();
  expect(equip).toHaveBeenCalledExactlyOnceWith("coding-vtuber", "default");
  expect(screen.getByRole("button", { name: "핑크 버튜버" })).toHaveClass("equipped");
  expect(screen.queryByRole("button", { name: "장착하기" })).not.toBeInTheDocument();
  expect(screen.queryByText("장착 중")).not.toBeInTheDocument();
  expect(screen.queryByText(/캐릭터 \d+명|스킨 \d+개|스킨 \d+\/\d+/)).not.toBeInTheDocument();
});

it("applies an owned skin on one click and remembers it when choosing the character again", async () => {
  const { equip } = mockCollection();
  const callbacks = props();
  render(<RunnerCollectionDialog {...callbacks} />);
  fireEvent.click(await screen.findByRole("button", { name: "다음 스킨: 우주냥" }));
  await waitFor(() => expect(callbacks.onSelectionChanged).toHaveBeenCalledOnce());
  await waitFor(() => expect(screen.getByRole("button", { name: "코딩 고양이" })).toBeEnabled());
  expect(equip).toHaveBeenCalledExactlyOnceWith("coding-cat", "space-cat");
  expect(screen.getByRole("button", { name: "스킨 선택: 우주냥" })).toHaveClass("equipped");
  fireEvent.click(await screen.findByRole("button", { name: "핑크 버튜버" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "코딩 고양이" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "코딩 고양이" }));
  await waitFor(() => expect(equip).toHaveBeenLastCalledWith("coding-cat", "space-cat"));
});

it("loops through skins in both directions and supports keyboard rotation", async () => {
  const { equip } = mockCollection();
  render(<RunnerCollectionDialog {...props()} />);
  fireEvent.click(await screen.findByRole("button", { name: "핑크 버튜버" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "다음 스킨: 수영장 파티" })).toBeEnabled());
  fireEvent.keyDown(screen.getByRole("button", { name: "스킨 선택: 기본 스킨" }), { key: "ArrowRight" });
  fireEvent.keyDown(screen.getByRole("button", { name: "스킨 선택: 수영장 파티" }), { key: "ArrowRight" });
  await waitFor(() => expect(screen.getByRole("button", { name: "스킨 선택: 산타" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "다음 스킨: 기본 스킨" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "스킨 선택: 기본 스킨" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "이전 스킨: 산타" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "스킨 선택: 산타" })).toHaveClass("equipped"));
  expect(equip).not.toHaveBeenCalledWith("coding-vtuber", "pool-party");
  expect(within(screen.getByRole("group", { name: "캐릭터 선택" })).getAllByRole("button")).toHaveLength(2);
  expect(screen.queryByRole("group", { name: "스킨 보유 상태" })).not.toBeInTheDocument();
});

it("keeps the equipped character when saving fails and offers a retry", async () => {
  vi.spyOn(service, "getRunnerSkinCollection").mockResolvedValue(structuredClone(fixture));
  vi.spyOn(service, "equipRunnerSkin").mockRejectedValue(new Error("저장 실패"));
  const callbacks = props();
  render(<RunnerCollectionDialog {...callbacks} />);
  fireEvent.click(await screen.findByRole("button", { name: "핑크 버튜버" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("저장 실패");
  expect(screen.getByRole("button", { name: "핑크 버튜버" })).toBeEnabled();
  expect(callbacks.onSelectionChanged).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "코딩 고양이" })).toHaveClass("equipped");
  expect(screen.getByRole("button", { name: "핑크 버튜버" })).not.toHaveClass("equipped");
  fireEvent.click(screen.getByRole("button", { name: "핑크 버튜버" }));
  await waitFor(() => expect(service.equipRunnerSkin).toHaveBeenCalledTimes(2));
});
