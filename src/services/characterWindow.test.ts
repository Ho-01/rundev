import { getCharacterWindowState, setCharacterPointerFollowing, setCharacterWindowVisible, subscribeCharacterWindowState } from "./characterWindow";

beforeEach(() => localStorage.clear());

it("restores follow settings with invalid-data fallback and rejects invalid ranges",async()=>{
  const {getPointerFollowPreferences,setPointerFollowPreferences}=await import("./characterWindow");
  localStorage.setItem("rundev.preview.pointer-follow",'{"radius":-1,"speed":"quick"}');
  expect(await getPointerFollowPreferences()).toEqual({radius:160,speed:"normal"});
  await expect(setPointerFollowPreferences({radius:Number.NaN,speed:"normal"})).rejects.toThrow();
  expect(await setPointerFollowPreferences({radius:240,speed:"relaxed"})).toEqual({radius:240,speed:"relaxed"});
  expect(await getPointerFollowPreferences()).toEqual({radius:240,speed:"relaxed"});
});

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
