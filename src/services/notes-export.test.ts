import { afterEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { exportNote } from "./notes";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Markdown Save As", () => {
  it("exports the exact UTF-8 markdown with a portable suggested filename", async () => {
    const stream = { write: vi.fn().mockResolvedValue(undefined), close: vi.fn().mockResolvedValue(undefined), abort: vi.fn() };
    const picker = vi.fn().mockResolvedValue({ createWritable: async () => stream });
    vi.stubGlobal("showSaveFilePicker", picker);
    const markdown = "# 한글\n\n- [x] 완료\n\n**굵게**";
    await expect(exportNote("회의:메모", markdown)).resolves.toBe(true);
    expect(picker).toHaveBeenCalledWith(expect.objectContaining({ suggestedName: "회의_메모.md" }));
    expect(stream.write).toHaveBeenCalledWith(markdown);
    expect(stream.close).toHaveBeenCalledOnce();
    expect(stream.abort).not.toHaveBeenCalled();
  });
  it("treats cancel as a normal outcome and preserves app auto-save data", async () => {
    const before = localStorage.getItem("rundev.notepad.preview.v1");
    vi.stubGlobal("showSaveFilePicker", vi.fn().mockRejectedValue(new DOMException("cancel", "AbortError")));
    await expect(exportNote("메모", "keep" )).resolves.toBe(false);
    expect(localStorage.getItem("rundev.notepad.preview.v1")).toBe(before);
  });
  it("aborts a failed write without falsely reporting success", async () => {
    const stream = { write: vi.fn().mockRejectedValue(new Error("disk full")), close: vi.fn(), abort: vi.fn().mockResolvedValue(undefined) };
    vi.stubGlobal("showSaveFilePicker", vi.fn().mockResolvedValue({ createWritable: async () => stream }));
    await expect(exportNote("메모.md", "content")).rejects.toThrow("파일을 저장하지 못했어요");
    expect(stream.abort).toHaveBeenCalledOnce();
    expect(stream.close).not.toHaveBeenCalled();
  });
  it("delegates native selection and writing to Rust without a client-supplied path", async () => {
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    vi.mocked(invoke).mockResolvedValueOnce(true);
    await expect(exportNote("메모", "# 현재 탭")).resolves.toBe(true);
    expect(invoke).toHaveBeenCalledWith("export_note", { title: "메모", markdown: "# 현재 탭" });
  });
});
