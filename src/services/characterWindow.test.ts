import { getCharacterWindowState, setCharacterPointerFollowing, setCharacterWindowVisible, subscribeCharacterWindowState } from "./characterWindow";

beforeEach(() => localStorage.clear());

it("enables following with visibility and keeps the preference when hiding the character", async () => {
  const notify = vi.fn();
  const unsubscribe = await subscribeCharacterWindowState(notify);
  try {
    expect(await getCharacterWindowState()).toMatchObject({ visible: false, followPointer: false });
    const following = await setCharacterPointerFollowing(true);
    expect(following).toMatchObject({ visible: true, followPointer: true, roaming: false });
    expect(notify).toHaveBeenLastCalledWith(following);
    expect(await setCharacterWindowVisible(false)).toMatchObject({ visible: false, followPointer: true });
    expect(await setCharacterWindowVisible(true)).toMatchObject({ visible: true, followPointer: true });
    expect(await setCharacterPointerFollowing(false)).toMatchObject({ visible: true, followPointer: false });
    expect(await getCharacterWindowState()).toMatchObject({ visible: true, followPointer: false });
  } finally { unsubscribe(); }
});
