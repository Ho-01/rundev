import { describe, expect, it } from "vitest";
import { getNote, NoteWriter, type NoteDocument } from "./notes";

const document = (markdown: string): NoteDocument => ({ tabs: [{ id: "first", title: "메모 1", markdown }], activeTabId: "first" });

describe("notepad save ordering", () => {
  it("drains edits typed during an in-flight save before close completes", async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const writes: [string, number][] = [];
    const writer = new NoteWriter(7, document("old"), async (text, revision) => {
      writes.push([text.tabs[0].markdown, revision]);
      if (writes.length === 1) await gate;
      return revision + 1;
    });
    writer.document = document("first");
    const saving = writer.flush();
    writer.document = document("한글 **최종** 메모");
    const closing = writer.flush();
    release();
    await Promise.all([saving, closing]);
    expect(writes).toEqual([["first", 7], ["한글 **최종** 메모", 8]]);
    expect(writer.dirty).toBe(false);
  });
  it("keeps the document dirty after failure and retries with the original revision", async () => {
    let fail = true;
    const revisions: number[] = [];
    const writer = new NoteWriter(3, document(""), async (_, revision) => {
      revisions.push(revision);
      if (fail) throw new Error("disk full");
      return revision + 1;
    });
    writer.document = document("keep me");
    await expect(writer.flush()).rejects.toThrow("disk full");
    expect(writer.dirty).toBe(true);
    fail = false;
    await writer.flush();
    expect(revisions).toEqual([3, 3]);
    expect(writer.dirty).toBe(false);
  });
  it("preserves all tabs and the selected tab when switching during a save", async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const writes: NoteDocument[] = [];
    const writer = new NoteWriter(0, document("first"), async (value, revision) => {
      writes.push(value);
      if (writes.length === 1) await gate;
      return revision + 1;
    });
    writer.document = { tabs: [...document("first").tabs, { id: "second", title: "두 번째", markdown: "내용" }], activeTabId: "second" };
    const saving = writer.flush();
    writer.document = { ...writer.document, activeTabId: "first" };
    release();
    await saving;
    expect(writes.map(value => value.activeTabId)).toEqual(["second", "first"]);
    expect(writes[1].tabs[1].markdown).toBe("내용");
  });
  it("opens an old browser-preview note as its first tab", async () => {
    localStorage.setItem("rundev.notepad.preview.v1", JSON.stringify({ markdown: "기존 내용", revision: 4, sticky: true, alwaysOnTop: false }));
    const note = await getNote();
    expect(note.tabs[0].markdown).toBe("기존 내용");
    expect(note.revision).toBe(4);
    expect(note.sticky).toBe(true);
    localStorage.removeItem("rundev.notepad.preview.v1");
  });
});
