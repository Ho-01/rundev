import { useCallback, useEffect, useRef, useState } from "react";
import { EditorContent, InputRule, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import Placeholder from "@tiptap/extension-placeholder";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Image from "@tiptap/extension-image";
import { Bold, Check, Code2, FileDown, Heading2, HelpCircle, Italic, List, ListTodo, LoaderCircle, NotebookPen, PanelRightClose, Pin, Plus, Quote, RotateCcw, X } from "lucide-react";
import { dragNotes, exportNote, getNote, hideNotes, NoteWriter, setNoteMode, subscribeNoteClose, type Note, type NoteDocument } from "../services/notes";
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
  const [document, setDocument] = useState<NoteDocument>({ tabs: initial.tabs, activeTabId: initial.activeTabId });
  const currentTab = document.tabs.find(tab => tab.id === document.activeTabId)!;
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTab, setDeleteTab] = useState<string | null>(null);
  const [mode, setMode] = useState({ sticky: initial.sticky, alwaysOnTop: initial.alwaysOnTop });
  const [modeBusy, setModeBusy] = useState(false);
  const [status, setStatus] = useState<"saved" | "pending" | "saving">("saved");
  const [error, setError] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [closing, setClosing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportBusy = useRef(false);
  const [exportFeedback, setExportFeedback] = useState<{ error: boolean; message: string } | null>(null);
  useEffect(() => {
    if (!exportFeedback || exportFeedback.error) return;
    const timeout = setTimeout(() => setExportFeedback(null), 5000);
    return () => clearTimeout(timeout);
  }, [exportFeedback]);
  const writer = useRef<NoteWriter>(null);
  if (!writer.current) writer.current = new NoteWriter(initial.revision, { tabs: initial.tabs, activeTabId: initial.activeTabId });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composing = useRef(false);
  const editorRef = useRef<Editor | null>(null);
  useEffect(() => {
    window.document.getElementById(`note-tab-${document.activeTabId}`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [document.activeTabId]);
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
  const updateDocument = useCallback((change: (previous: NoteDocument) => NoteDocument) => {
    const next = change(writer.current!.document);
    writer.current!.document = next;
    setDocument(next);
    schedule();
  }, [schedule]);
  function selectTab(id: string) {
    if (composing.current || closing) return;
    setDeleteTab(null);
    updateDocument(previous => ({ ...previous, activeTabId: id }));
  }
  function addTab() {
    if (composing.current || closing || document.tabs.length >= 20) return;
    const id = crypto.randomUUID();
    let number = 1;
    while (document.tabs.some(tab => tab.title === `메모 ${number}`)) number++;
    updateDocument(previous => ({ tabs: [...previous.tabs, { id, title: `메모 ${number}`, markdown: "" }], activeTabId: id }));
    setDeleteTab(null);
  }
  function removeTab(id: string) {
    if (composing.current || closing || document.tabs.length === 1) return;
    updateDocument(previous => {
      const index = previous.tabs.findIndex(tab => tab.id === id);
      const tabs = previous.tabs.filter(tab => tab.id !== id);
      return { tabs, activeTabId: previous.activeTabId === id ? tabs[Math.min(index, tabs.length - 1)].id : previous.activeTabId };
    });
    setDeleteTab(null);
  }
  function finishRename() {
    if (renaming && renameValue.trim()) updateDocument(previous => ({ ...previous, tabs: previous.tabs.map(tab => tab.id === renaming ? { ...tab, title: renameValue.trim() } : tab) }));
    setRenaming(null);
  }
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false }, underline: false }),
      Markdown,
      Placeholder.configure({ placeholder: "여기에 생각을 적어 보세요…" }),
      TaskList, MarkdownTaskItem.configure({ nested: true }),
      OfflineImage,
    ],
    content: currentTab.markdown,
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
    onUpdate: ({ editor: updated }) => {
      const markdown = updated.getMarkdown();
      const id = currentTab.id;
      updateDocument(previous => ({ ...previous, tabs: previous.tabs.map(tab => tab.id === id ? { ...tab, markdown } : tab) }));
    },
  }, [currentTab.id]);
  editorRef.current = editor;
  const active = useEditorState({ editor, selector: ({ editor: e }) => ({ bold: e?.isActive("bold"), italic: e?.isActive("italic"), heading: e?.isActive("heading"), list: e?.isActive("bulletList"), task: e?.isActive("taskList"), quote: e?.isActive("blockquote"), code: e?.isActive("codeBlock") }) });
  const close = useCallback(async () => {
    if (closing || exportBusy.current || !editor) return;
    setClosing(true);
    try { await flush(); await hideNotes(); }
    catch { setError(previous => previous ?? "메모장을 닫지 못했어요. 다시 시도해 주세요."); }
    finally { setClosing(false); }
  }, [closing, editor, flush]);
  const closeRef = useRef(close);
  closeRef.current = close;
  async function saveAs() {
    if (exportBusy.current || closing || composing.current || !editor) return;
    exportBusy.current = true;
    setExporting(true);
    setExportFeedback(null);
    try {
      const latest = writer.current!.document;
      const tab = latest.tabs.find(item => item.id === latest.activeTabId)!;
      const markdown = editor.getMarkdown();
      if (await exportNote(tab.title, markdown)) setExportFeedback({ error: false, message: "Markdown 파일로 저장했어요." });
    } catch (reason) {
      setExportFeedback({ error: true, message: typeof reason === "string" ? reason : reason instanceof Error ? reason.message : "파일을 저장하지 못했어요. 다시 시도해 주세요." });
    } finally { exportBusy.current = false; setExporting(false); }
  }
  const saveAsRef = useRef(saveAs);
  saveAsRef.current = saveAs;
  useEffect(() => {
    let disposed = false;
    let unlisten = () => {};
    void subscribeNoteClose(() => { void closeRef.current(); }).then(off => { if (disposed) off(); else unlisten = off; });
    return () => { disposed = true; unlisten(); };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (event.shiftKey) void saveAsRef.current();
        else void flush().catch(() => {});
      }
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
        <button aria-label="다른 이름으로 저장" title="다른 이름으로 저장 (Ctrl/Cmd + Shift + S)" aria-keyshortcuts="Control+Shift+S Meta+Shift+S" disabled={exporting || closing} onClick={() => void saveAs()}>{exporting ? <LoaderCircle className="notes-spinner" size={15} /> : <FileDown size={15} />}</button>
        <button aria-label="항상 위에 표시" title="항상 위에 표시" aria-pressed={mode.alwaysOnTop} disabled={modeBusy} onClick={() => void changeMode(mode.sticky, !mode.alwaysOnTop)}><Pin size={15} /></button>
        <button aria-label="사이드 스티키" title={mode.sticky ? "가장자리 스냅 끄기" : "가장자리 스냅 켜기"} aria-pressed={mode.sticky} disabled={modeBusy} onClick={() => void changeMode(!mode.sticky, mode.alwaysOnTop)}><PanelRightClose size={16} /></button>
        <i />
        <button aria-label="메모장 닫기" title="저장하고 닫기" disabled={closing || exporting} onClick={() => void close()}><X size={17} /></button>
      </div>
    </header>
    <div className="notes-tab-bar">
      <div className="notes-tabs" role="tablist" aria-label="메모 탭">
        {document.tabs.map(tab => <div className={`notes-tab ${tab.id === currentTab.id ? "is-active" : ""}`} key={tab.id}>
          {renaming === tab.id ? <input className="notes-tab-name" aria-label="메모 탭 이름" value={renameValue} maxLength={80} autoFocus
            onFocus={event => event.target.select()} onChange={event => setRenameValue(event.target.value)} onBlur={finishRename}
            onKeyDown={event => { if (event.nativeEvent.isComposing) return; if (event.key === "Enter") finishRename(); if (event.key === "Escape") setRenaming(null); }} /> : <button
            id={`note-tab-${tab.id}`} role="tab" aria-selected={tab.id === currentTab.id} aria-controls="note-panel" tabIndex={tab.id === currentTab.id ? 0 : -1}
            title={`${tab.title} · 더블클릭하여 이름 변경`} disabled={closing} onClick={() => selectTab(tab.id)}
            onDoubleClick={() => { if (!composing.current) { setRenameValue(tab.title); setRenaming(tab.id); } }}
            onKeyDown={event => {
              if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
              event.preventDefault();
              const index = document.tabs.findIndex(item => item.id === tab.id);
              const next = event.key === "Home" ? 0 : event.key === "End" ? document.tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + document.tabs.length) % document.tabs.length;
              selectTab(document.tabs[next].id);
              window.document.getElementById(`note-tab-${document.tabs[next].id}`)?.focus();
            }}><span>{tab.title}</span></button>}
          {document.tabs.length > 1 && <button className="notes-tab-close" aria-label={`${tab.title} 탭 닫기`} title="탭 닫기" disabled={closing}
            onClick={() => { if (composing.current) return; if (tab.markdown.trim()) setDeleteTab(tab.id); else removeTab(tab.id); }}><X size={12} /></button>}
        </div>)}
      </div>
      <button className="notes-tab-add" aria-label="새 메모 탭" title={document.tabs.length >= 20 ? "메모 탭은 20개까지 사용할 수 있어요" : "새 메모 탭"} disabled={closing || document.tabs.length >= 20} onClick={addTab}><Plus size={15} /></button>
    </div>
    {deleteTab && <div className="notes-delete-confirm" role="alert"><span>이 탭의 메모를 삭제할까요?</span><button onClick={() => setDeleteTab(null)}>취소</button><button onClick={() => removeTab(deleteTab)}>삭제</button></div>}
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
    <div className="notes-scroll" id="note-panel" role="tabpanel" aria-labelledby={`note-tab-${currentTab.id}`} onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; schedule(); }}>
      <EditorContent editor={editor} />
    </div>
    {exportFeedback && <div className={`notes-file-feedback ${exportFeedback.error ? "notes-error" : ""}`} role={exportFeedback.error ? "alert" : "status"}><span>{exportFeedback.message}</span>{exportFeedback.error && <button aria-label="파일 저장 다시 시도" disabled={exporting} onClick={() => void saveAs()}><RotateCcw size={13} />재시도</button>}</div>}
    {error && <div className="notes-error" role="alert"><span>{error}</span><button aria-label="메모 저장 다시 시도" onClick={() => void flush().catch(() => {})}><RotateCcw size={13} />재시도</button></div>}
    <footer className="notes-footer"><span role="status">{status === "saving" ? <LoaderCircle className="notes-spinner" size={11} /> : status === "saved" ? <Check size={11} /> : <span className="notes-unsaved" />}{status === "saved" ? "저장됨" : status === "saving" ? "저장 중" : "저장 대기"}</span><span>{[mode.sticky && "가장자리 스냅 켜짐", mode.alwaysOnTop && "항상 위에 표시 중"].filter(Boolean).join(" · ") || "자유 배치"}</span></footer>
  </main>;
}
