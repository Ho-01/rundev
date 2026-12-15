import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { CharacterWindow } from "./CharacterWindow";
import * as service from "../services/characterWindow";

let nativeRelease: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("PointerEvent", MouseEvent);
  Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable:true, value:() => Promise.resolve() });
  vi.spyOn(service, "getCharacterWindowState").mockResolvedValue({ visible:true, followPointer:false, roaming:false, moving:false, direction:1, size:48 });
  vi.spyOn(service, "beginCharacterDrag").mockResolvedValue();
  vi.spyOn(service, "beginCharacterGoal").mockResolvedValue();
  vi.spyOn(service, "endCharacterDrag").mockResolvedValue();
  vi.spyOn(service, "subscribeCharacterDragEnd").mockImplementation(async callback => { nativeRelease = callback; return () => {}; });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete (HTMLImageElement.prototype as unknown as {decode?: unknown}).decode; });

async function mountCharacter() {
  const view = render(<CharacterWindow />);
  await act(async () => { await Promise.resolve(); });
  const pet = view.container.querySelector<HTMLElement>(".character-window")!;
  pet.setPointerCapture = vi.fn();
  pet.hasPointerCapture = () => false;
  return { pet, view };
}

it("keeps the original press anchor even if the pointer moves far before native setup", async () => {
  const { pet } = await mountCharacter();
  fireEvent.pointerDown(pet, { button:0, clientX:window.innerWidth * .37, clientY:window.innerHeight * .22 });
  expect(service.beginCharacterGoal).toHaveBeenCalledOnce();
  expect(service.beginCharacterDrag).not.toHaveBeenCalled();
  fireEvent.pointerMove(pet, { clientX:window.innerWidth * .85, clientY:window.innerHeight * .9 });
  await act(async () => { await Promise.resolve(); });
  expect(service.beginCharacterDrag).toHaveBeenCalledExactlyOnceWith(expect.any(Number), { x:.37, y:.22 });
  expect(pet).toHaveClass("character-dragging");
});

it("keeps the held pose through pointer cancellation until native button release", async () => {
  const { pet } = await mountCharacter();
  fireEvent.pointerDown(pet, { button:0, clientX:30, clientY:18 });
  await act(async () => { await vi.advanceTimersByTimeAsync(150); });
  fireEvent.pointerCancel(pet);
  expect(pet).toHaveClass("character-dragging");
  expect(service.endCharacterDrag).not.toHaveBeenCalled();
  await act(async () => nativeRelease());
  expect(pet).not.toHaveClass("character-dragging");
});
