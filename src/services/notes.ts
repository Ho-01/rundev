import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

export type NoteTab = { id: string; title: string; markdown: string };
export type NoteDocument = { tabs: NoteTab[]; activeTabId: string };
export type Note = NoteDocument & { revision: number; sticky: boolean; alwaysOnTop: boolean };
const native = () => "__TAURI_INTERNALS__" in window;
const key = "rundev.notepad.preview.v1";
export async function getNote(): Promise<Note> {
  if (native()) return invoke("get_note");
  const stored = JSON.parse(localStorage.getItem(key) ?? "null");
  if (stored?.tabs) return stored;
  return { tabs: [{ id: "first", title: "메모 1", markdown: stored?.markdown ?? "" }], activeTabId: "first", revision: stored?.revision ?? 0, sticky: stored?.sticky ?? false, alwaysOnTop: stored?.alwaysOnTop ?? false };
}
export async function saveNote(document: NoteDocument, revision: number): Promise<number> {
  if (native()) return invoke("save_note", { document, revision });
  const note = await getNote();
  if (note.revision !== revision) throw new Error("저장된 메모가 변경됐어요. 현재 내용을 복사한 뒤 다시 열어 주세요.");
  if (document.tabs.length < 1 || document.tabs.length > 20) throw new Error("메모 탭은 20개까지 사용할 수 있어요.");
  if (document.tabs.reduce((bytes, tab) => bytes + new TextEncoder().encode(tab.markdown).length, 0) > 2_000_000) throw new Error("전체 메모는 2MB까지 저장할 수 있어요.");
  localStorage.setItem(key, JSON.stringify({ ...note, ...document, revision: revision + 1 }));
  return revision + 1;
}
export async function setNoteMode(sticky: boolean, alwaysOnTop: boolean): Promise<void> {
  if (native()) return invoke("set_note_mode", { sticky, alwaysOnTop });
  const note = await getNote();
  localStorage.setItem(key, JSON.stringify({ ...note, sticky, alwaysOnTop }));
}

/** Save a snapshot of one tab; never changes the app's auto-save destination. */
export async function exportNote(title: string, markdown: string): Promise<boolean> {
  if (native()) return invoke("export_note", { title, markdown });
  // Browser-only preview. The desktop app always uses its native Save As dialog.
  const name = `${title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/g, "") || "메모"}`;
  const suggestedName = /\.md$/i.test(name) ? name : `${name}.md`;
  const picker = (window as unknown as { showSaveFilePicker?: (options: unknown) => Promise<{ createWritable(): Promise<{ write(content: string): Promise<void>; close(): Promise<void>; abort(): Promise<void> }> }> }).showSaveFilePicker;
  if (picker) {
    try {
      const handle = await picker.call(window, { suggestedName, types: [{ description: "Markdown", accept: { "text/markdown": [".md"] } }] });
      const stream = await handle.createWritable();
      try { await stream.write(markdown); await stream.close(); }
      catch (reason) { await stream.abort().catch(() => {}); throw reason; }
      return true;
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return false;
      throw new Error("파일을 저장하지 못했어요. 다시 시도해 주세요.");
    }
  }
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
  const link = window.document.createElement("a");
  link.href = url; link.download = suggestedName;
  window.document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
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
  document: NoteDocument;
  private saved: string;
  private pending: Promise<void> | null = null;
  constructor(private revision: number, initial: NoteDocument, private save = saveNote) {
    this.document = initial;
    this.saved = JSON.stringify(initial);
  }
  get dirty(): boolean { return JSON.stringify(this.document) !== this.saved; }
  flush(): Promise<void> {
    if (this.pending) return this.pending;
    const drain = async () => {
      while (this.dirty) {
        const content = this.document;
        const snapshot = JSON.stringify(content);
        this.revision = await this.save(content, this.revision);
        this.saved = snapshot;
      }
    };
    this.pending = drain().finally(() => { this.pending = null; });
    return this.pending;
  }
}
