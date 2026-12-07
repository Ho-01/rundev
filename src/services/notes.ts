import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

export type Note = { markdown: string; revision: number; sticky: boolean; alwaysOnTop: boolean };
const native = () => "__TAURI_INTERNALS__" in window;
const key = "rundev.notepad.preview.v1";
export async function getNote(): Promise<Note> {
  if (native()) return invoke("get_note");
  return JSON.parse(localStorage.getItem(key) ?? "null") ?? { markdown: "", revision: 0, sticky: false, alwaysOnTop: false };
}
export async function saveNote(markdown: string, revision: number): Promise<number> {
  if (native()) return invoke("save_note", { markdown, revision });
  const note = await getNote();
  if (note.revision !== revision) throw new Error("저장된 메모가 변경됐어요. 현재 내용을 복사한 뒤 다시 열어 주세요.");
  if (new TextEncoder().encode(markdown).length > 2_000_000) throw new Error("메모는 2MB까지 저장할 수 있어요.");
  localStorage.setItem(key, JSON.stringify({ ...note, markdown, revision: revision + 1 }));
  return revision + 1;
}
export async function setNoteMode(sticky: boolean, alwaysOnTop: boolean): Promise<void> {
  if (native()) return invoke("set_note_mode", { sticky, alwaysOnTop });
  const note = await getNote();
  localStorage.setItem(key, JSON.stringify({ ...note, sticky, alwaysOnTop }));
}
export async function openNotes(): Promise<void> {
  if (native()) return invoke("open_notes");
  window.open(`${location.origin}/#notes`, "rundev-notes", "width=420,height=560");
}
export async function hideNotes(): Promise<void> {
  if (native()) return invoke("hide_notes");
  if (window.opener) window.close(); else location.assign("/");
}
export async function dragNotes(): Promise<void> {
  if (native()) await getCurrentWindow().startDragging();
}
export async function subscribeNoteClose(close: () => void): Promise<() => void> {
  if (native()) return listen("rundev-notes-close", close);
  return () => {};
}

/** A single writer drains edits that arrive during a save before allowing close. */
export class NoteWriter {
  markdown: string;
  savedMarkdown: string;
  private pending: Promise<void> | null = null;
  constructor(private revision: number, initial: string, private save = saveNote) {
    this.markdown = initial;
    this.savedMarkdown = initial;
  }
  flush(): Promise<void> {
    if (this.pending) return this.pending;
    const drain = async () => {
      while (this.markdown !== this.savedMarkdown) {
        const content = this.markdown;
        this.revision = await this.save(content, this.revision);
        this.savedMarkdown = content;
      }
    };
    this.pending = drain().finally(() => { this.pending = null; });
    return this.pending;
  }
}
