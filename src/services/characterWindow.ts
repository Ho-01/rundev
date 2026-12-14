import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebview, type DragDropEvent } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { RunnerSelection } from "../types/activity";

export type CharacterWindowState = {
  visible: boolean;
  followPointer: boolean;
  roaming: boolean;
  moving: boolean;
  direction: number;
  size: number;
};

export type CharacterMotionState = { moving: boolean; direction: number };
export type CharacterThrowState = { flying: boolean; spinRate: number; impacts: number };
export async function getCharacterThrowState(): Promise<CharacterThrowState> {
  if (isTauri()) return invoke("get_character_throw_state");
  return { flying:false, spinRate:0, impacts:0 };
}
export async function subscribeCharacterThrow(callback: (state: CharacterThrowState) => void): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<CharacterThrowState>("character-window-throw-changed", ({payload}) => callback(payload));
}
export type QuietSpaceSettings = { enabled:boolean; permitted:boolean; supported:boolean };
const QUIET_PREVIEW_KEY = "rundev.preview.quiet-space";
export async function getQuietSpaceSettings():Promise<QuietSpaceSettings> {
  if(isTauri())return invoke<QuietSpaceSettings>("get_quiet_space_settings");
  return {enabled:localStorage.getItem(QUIET_PREVIEW_KEY)==="true",permitted:true,supported:true};
}
export async function setQuietSpaceEnabled(enabled:boolean):Promise<QuietSpaceSettings> {
  if(isTauri())return invoke<QuietSpaceSettings>("set_quiet_space_enabled",{enabled});
  localStorage.setItem(QUIET_PREVIEW_KEY,String(enabled));
  return {enabled,permitted:true,supported:true};
}
export type PointerFollowPreferences = { radius:number; speed:"relaxed" | "normal" | "quick" };
export const DEFAULT_POINTER_FOLLOW: PointerFollowPreferences = { radius:160, speed:"normal" };
const FOLLOW_PREVIEW_KEY = "rundev.preview.pointer-follow";

export async function getPointerFollowPreferences():Promise<PointerFollowPreferences> {
  if (isTauri()) return invoke<PointerFollowPreferences>("get_follow_preferences");
  try {
    const saved=JSON.parse(localStorage.getItem(FOLLOW_PREVIEW_KEY) ?? "null");
    if (saved && Number.isFinite(saved.radius) && saved.radius>=80 && saved.radius<=320 && ["relaxed","normal","quick"].includes(saved.speed)) return {radius:saved.radius,speed:saved.speed};
  } catch { /* Invalid preview preferences use the native defaults. */ }
  return {...DEFAULT_POINTER_FOLLOW};
}
export async function setPointerFollowPreferences(preferences:PointerFollowPreferences):Promise<PointerFollowPreferences> {
  if (!Number.isFinite(preferences.radius) || preferences.radius<80 || preferences.radius>320 || !["relaxed","normal","quick"].includes(preferences.speed)) throw new Error("배회 범위와 따라오는 속도를 확인해 주세요.");
  if (isTauri()) return invoke<PointerFollowPreferences>("set_follow_preferences", {preferences});
  localStorage.setItem(FOLLOW_PREVIEW_KEY,JSON.stringify(preferences));
  return preferences;
}

const CHARACTER_WHIP_COOLDOWN_MS = 140;
let lastCharacterWhipAt = Number.NEGATIVE_INFINITY;

function isTauri() {
  return "__TAURI_INTERNALS__" in window;
}

const PREVIEW_STATE_KEY = "rundev.preview.character-window";
function previewState(): CharacterWindowState {
  let saved: Partial<CharacterWindowState> = {};
  try { saved = JSON.parse(localStorage.getItem(PREVIEW_STATE_KEY) ?? "{}"); } catch { /* Ignore invalid preview settings. */ }
  return { visible: saved?.visible === true, followPointer: saved?.followPointer === true, roaming: saved?.roaming === true, moving: false, direction: 1, size: 48 };
}
function savePreviewState(next: CharacterWindowState) {
  localStorage.setItem(PREVIEW_STATE_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent("rundev-character-preview-state", { detail: next }));
  return next;
}

export async function getCharacterWindowState(): Promise<CharacterWindowState> {
  if (!isTauri()) return previewState();
  return invoke<CharacterWindowState>("get_state");
}

export async function setCharacterWindowVisible(visible: boolean): Promise<CharacterWindowState> {
  if (!isTauri()) return savePreviewState({ ...previewState(), visible });
  return invoke<CharacterWindowState>("set_visible", { visible });
}

export async function setCharacterPointerFollowing(follow: boolean): Promise<CharacterWindowState> {
  if (!isTauri()) {
    const current = previewState();
    return savePreviewState({ ...current, followPointer: follow, visible: follow || current.visible, roaming: follow ? false : current.roaming });
  }
  return invoke<CharacterWindowState>("set_pointer_following", { follow });
}

export async function toggleCharacterRoaming() {
  if (!isTauri()) return;
  await invoke("toggle_roaming");
}

export async function requestCharacterWhip() {
  const now = Date.now();
  if (now - lastCharacterWhipAt < CHARACTER_WHIP_COOLDOWN_MS) return false;
  lastCharacterWhipAt = now;
  if (!isTauri()) return true;
  await invoke("record_whip");
  return true;
}

export async function dragCharacterWindow() {
  if (!isTauri()) return;
  await getCurrentWindow().startDragging();
  await invoke("save_position");
}

export async function beginCharacterDrag(scale: number) {
  if (!isTauri()) return;
  await invoke("begin_character_drag", { scale });
}

export async function endCharacterDrag() {
  if (!isTauri()) return;
  await invoke("end_character_drag");
}

export async function resizeCharacterWindow(size: number): Promise<number> {
  if (!isTauri()) return size;
  return invoke<number>("resize_character_window", { size });
}

export async function finishCharacterResize(size: number): Promise<number> {
  if (!isTauri()) return size;
  return invoke<number>("finish_character_resize", { size });
}

export async function beginCharacterFileDrop() {
  if (!isTauri()) return;
  await invoke("begin_character_file_drop");
}

export async function endCharacterFileDrop() {
  if (!isTauri()) return;
  await invoke("end_character_file_drop");
}

export async function trashDroppedFiles(paths: string[]) {
  if (!isTauri()) return paths.length;
  return invoke<number>("trash_dropped_files", { paths });
}

export async function showCharacterContextMenu() {
  if (!isTauri()) return;
  await invoke("show_context_menu");
}

export async function getCharacterRunner(): Promise<RunnerSelection> {
  if (!isTauri()) return { runnerId: "coding-cat", skinId: "default" };
  return invoke<RunnerSelection>("get_runner_selection");
}

export async function subscribeCharacterWindowState(
  callback: (state: CharacterWindowState) => void
): Promise<UnlistenFn> {
  if (!isTauri()) {
    const onState = (event: Event) => callback((event as CustomEvent<CharacterWindowState>).detail);
    window.addEventListener("rundev-character-preview-state", onState);
    return () => window.removeEventListener("rundev-character-preview-state", onState);
  }
  return listen<CharacterWindowState>("character-window-state-changed", ({ payload }) => callback(payload));
}

export async function subscribeCharacterMotion(
  callback: (state: CharacterMotionState) => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<CharacterMotionState>("character-window-motion-changed", ({ payload }) => callback(payload));
}

export async function subscribeCharacterDragEnd(callback: () => void): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen("character-window-drag-ended", callback);
}

export async function subscribeRunnerSelection(
  callback: (runner: RunnerSelection) => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<RunnerSelection>("runner-selection-changed", ({ payload }) => callback(payload));
}

export async function subscribeTypingPulse(callback: () => void): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen("keyboard-typing-pulse", callback);
}

export async function subscribeCharacterFileDrop(
  callback: (event: DragDropEvent) => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return getCurrentWebview().onDragDropEvent(({ payload }) => callback(payload));
}
