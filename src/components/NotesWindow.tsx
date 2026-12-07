import { useCallback, useEffect, useRef, useState } from "react";
import { EditorContent, InputRule, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import Placeholder from "@tiptap/extension-placeholder";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Image from "@tiptap/extension-image";
import { Bold, Check, Code2, Heading2, HelpCircle, Italic, List, ListTodo, LoaderCircle, NotebookPen, PanelRightClose, Pin, Quote, RotateCcw, X } from "lucide-react";
import { dragNotes, getNote, hideNotes, NoteWriter, setNoteMode, subscribeNoteClose, type Note } from "../services/notes";
import "./notes.css";

// Keep image markdown round-trippable without fetching any remote resource.
const OfflineImage = Image.extend({
  renderHTML({ node }) { return ["span", { class: "notes-image-label", "data-note-image": "true" }, node.attrs.alt ? `[이미지: ${node.attrs.alt}]` : "[이미지]"]; },
});

// The initial '- ' already creates a bullet list. Convert that list when the
// user finishes its GFM checkbox marker instead of nesting a task inside it.
const MarkdownTaskItem = TaskItem.extend({
  addInputRules() {
    return [new InputRule({
      find: /^\s*\[([ xX]?)\]\s$/,
      handler: ({ range, match, chain }) => {
        if (!this.editor.isActive("bulletList")) return null;
        chain().deleteRange(range).toggleTaskList().updateAttributes("taskItem", { checked: match[1].toLowerCase() === "x" }).run();
      },
    }), ...(this.parent?.() ?? [])];
  },
});

export function NotesWindow() {
  const [note, setNote] = useState<Note | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(() => { setError(false); void getNote().then(setNote).catch(() => setError(true)); }, []);
  useEffect(load, [load]);
  if (note) return <NoteEditor initial={note} />;
  return <main className="notes-window notes-loading">
    <button className="notes-load-close" aria-label="메모장 닫기" onClick={() => void hideNotes()}><X size={16} /></button>
    {error ? <><p role="alert">메모를 불러오지 못했어요.</p><button onClick={load}>다시 시도</button></> : <><LoaderCircle size={18} className="notes-spinner" /><p>메모를 불러오는 중…</p></>}
  </main>;
}

function NoteEditor({ initial }: { initial: Note }) {
  const [mode, setMode] = useState({ sticky: initial.sticky, alwaysOnTop: initial.alwaysOnTop });
  const [modeBusy, setModeBusy] = useState(false);
  const [status, setStatus] = useState<"saved" | "pending" | "saving">("saved");
  const [error, setError] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [closing, setClosing] = useState(false);
  const writer = useRef<NoteWriter>(null);
  if (!writer.current) writer.current = new NoteWriter(initial.revision, initial.markdown);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composing = useRef(false);
  const editorRef = useRef<Editor | null>(null);
  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    setStatus("saving");
    try { await writer.current!.flush(); setStatus("saved"); setError(null); }
    catch (reason) { setStatus("pending"); setError(String(reason instanceof Error ? reason.message : reason)); throw reason; }
  }, []);
  const schedule = useCallback(() => {
    setStatus("pending");
    if (timer.current) clearTimeout(timer.current);
    if (!composing.current) timer.current = setTimeout(() => { void flush().catch(() => {}); }, 350);
  }, [flush]);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false }, underline: false }),
      Markdown,
      Placeholder.configure({ placeholder: "여기에 생각을 적어 보세요…" }),
      TaskList, MarkdownTaskItem.configure({ nested: true }),
      OfflineImage,
    ],
    content: initial.markdown,
    contentType: "markdown",
    editorProps: {
      attributes: { class: "notes-prose", "aria-label": "메모 내용", role: "textbox", "aria-multiline": "true", spellcheck: "false" },
      handlePaste: (_, event) => {
        const current = editorRef.current;
        const text = event.clipboardData?.getData("text/plain");
        if (!current || !text || current.isActive("codeBlock")) return false;
        event.preventDefault();
        try { return current.commands.insertContent(text, { contentType: "markdown" }); }
        catch { return current.commands.insertContent({ type: "text", text }); }
      },
    },
    onUpdate: ({ editor: updated }) => { writer.current!.markdown = updated.getMarkdown(); schedule(); },
  });
  editorRef.current = editor;
  const active = useEditorState({ editor, selector: ({ editor: e }) => ({ bold: e?.isActive("bold"), italic: e?.isActive("italic"), heading: e?.isActive("heading"), list: e?.isActive("bulletList"), task: e?.isActive("taskList"), quote: e?.isActive("blockquote"), code: e?.isActive("codeBlock") }) });
  const close = useCallback(async () => {
    if (closing || !editor) return;
    setClosing(true);
    writer.current!.markdown = editor.getMarkdown();
    try { await flush(); await hideNotes(); }
    catch { setError(previous => previous ?? "메모장을 닫지 못했어요. 다시 시도해 주세요."); }
    finally { setClosing(false); }
  }, [closing, editor, flush]);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    let disposed = false;
    let unlisten = () => {};
    void subscribeNoteClose(() => { void closeRef.current(); }).then(off => { if (disposed) off(); else unlisten = off; });
    return () => { disposed = true; unlisten(); };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); void flush().catch(() => {}); }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); if (timer.current) clearTimeout(timer.current); };
  }, [flush]);
  async function changeMode(sticky: boolean, alwaysOnTop: boolean) {
    setModeBusy(true);
    try { await setNoteMode(sticky, alwaysOnTop); setMode({ sticky, alwaysOnTop }); setError(null); }
    catch { setError("고정 모드를 바꾸지 못했어요. 다시 시도해 주세요."); }
    finally { setModeBusy(false); }
  }
  return <main className={`notes-window ${mode.sticky ? "is-sticky" : ""}`}>
    <header className="notes-header" onMouseDown={event => {
      if (event.button === 0 && !(event.target as HTMLElement).closest("button")) void dragNotes().catch(() => {});
    }}>
      <div className="notes-title"><NotebookPen size={15} /><span>메모</span></div>
      <div className="notes-window-actions">
        <button aria-label="항상 위에 표시" title="항상 위에 표시" aria-pressed={mode.alwaysOnTop} disabled={modeBusy} onClick={() => void changeMode(mode.sticky, !mode.alwaysOnTop)}><Pin size={15} /></button>
        <button aria-label="사이드 스티키" title={mode.sticky ? "가장자리 스냅 끄기" : "가장자리 스냅 켜기"} aria-pressed={mode.sticky} disabled={modeBusy} onClick={() => void changeMode(!mode.sticky, mode.alwaysOnTop)}><PanelRightClose size={16} /></button>
        <i />
        <button aria-label="메모장 닫기" title="저장하고 닫기" disabled={closing} onClick={() => void close()}><X size={17} /></button>
      </div>
    </header>
    <div className="notes-toolbar" aria-label="메모 서식">
      {[
        { label: "제목", icon: Heading2, active: active?.heading, run: () => editor?.chain().focus().toggleHeading({ level: 2 }).run() },
        { label: "굵게", icon: Bold, active: active?.bold, run: () => editor?.chain().focus().toggleBold().run() },
        { label: "기울임", icon: Italic, active: active?.italic, run: () => editor?.chain().focus().toggleItalic().run() },
        { label: "목록", icon: List, active: active?.list, run: () => editor?.chain().focus().toggleBulletList().run() },
        { label: "체크리스트", icon: ListTodo, active: active?.task, run: () => editor?.chain().focus().toggleTaskList().run() },
        { label: "인용문", icon: Quote, active: active?.quote, run: () => editor?.chain().focus().toggleBlockquote().run() },
        { label: "코드 블록", icon: Code2, active: active?.code, run: () => editor?.chain().focus().toggleCodeBlock().run() },
      ].map(item => <button key={item.label} aria-label={item.label} title={item.label} aria-pressed={!!item.active} onMouseDown={e => e.preventDefault()} onClick={item.run}><item.icon size={15} /></button>)}
      <button className="notes-help-button" aria-label="마크다운 입력 안내" title="마크다운 입력 안내" aria-expanded={help} onClick={() => setHelp(!help)}><HelpCircle size={14} /></button>
    </div>
    {help && <aside className="notes-help"><span><code>#</code> 제목</span><span><code>**텍스트**</code> 굵게</span><span><code>-</code> 목록</span><span><code>- [ ]</code> 체크리스트</span><span><code>&gt;</code> 인용</span><span><code>```</code> 코드</span></aside>}
    <div className="notes-scroll" onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; schedule(); }}>
      <EditorContent editor={editor} />
    </div>
    {error && <div className="notes-error" role="alert"><span>{error}</span><button aria-label="메모 저장 다시 시도" onClick={() => void flush().catch(() => {})}><RotateCcw size={13} />재시도</button></div>}
    <footer className="notes-footer"><span role="status">{status === "saving" ? <LoaderCircle className="notes-spinner" size={11} /> : status === "saved" ? <Check size={11} /> : <span className="notes-unsaved" />}{status === "saved" ? "저장됨" : status === "saving" ? "저장 중" : "저장 대기"}</span><span>{[mode.sticky && "가장자리 스냅 켜짐", mode.alwaysOnTop && "항상 위에 표시 중"].filter(Boolean).join(" · ") || "자유 배치"}</span></footer>
  </main>;
}
