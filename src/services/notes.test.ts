import { describe, expect, it } from "vitest";
import { NoteWriter } from "./notes";

describe("notepad save ordering", () => {
  it("drains edits typed during an in-flight save before close completes", async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const writes: [string, number][] = [];
    const writer = new NoteWriter(7, "old", async (text, revision) => {
      writes.push([text, revision]);
      if (writes.length === 1) await gate;
      return revision + 1;
    });
    writer.markdown = "first";
    const saving = writer.flush();
    writer.markdown = "한글 **최종** 메모";
    const closing = writer.flush();
    release();
    await Promise.all([saving, closing]);
    expect(writes).toEqual([["first", 7], ["한글 **최종** 메모", 8]]);
    expect(writer.savedMarkdown).toBe(writer.markdown);
  });
  it("keeps the document dirty after failure and retries with the original revision", async () => {
    let fail = true;
    const revisions: number[] = [];
    const writer = new NoteWriter(3, "", async (_, revision) => {
      revisions.push(revision);
      if (fail) throw new Error("disk full");
      return revision + 1;
    });
    writer.markdown = "keep me";
    await expect(writer.flush()).rejects.toThrow("disk full");
    expect(writer.savedMarkdown).toBe("");
    fail = false;
    await writer.flush();
    expect(revisions).toEqual([3, 3]);
    expect(writer.savedMarkdown).toBe("keep me");
  });
});
