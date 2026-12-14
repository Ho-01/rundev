import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { CircleDollarSign, Clock3, Gem, GripVertical, Keyboard, LoaderCircle, PanelsTopLeft, RotateCcw, X } from "lucide-react";
import type { TrayWidgetId, TrayWidgetLayout } from "../services/trayWidgets";
import openAiIcon from "../assets/providers/openai.svg";
import claudeIcon from "../assets/providers/claude.svg";
import cursorIcon from "../assets/providers/cursor.svg";
import "./widgetDrawer.css";

export const trayWidgetNames: Record<TrayWidgetId, string> = { growth: "티어 · 레벨", activity: "활동 시간", keyboard: "키 입력", codex: "Codex", claude: "Claude Code", cursor: "Cursor", salary: "실시간 급여" };
const descriptions: Record<TrayWidgetId, string> = { growth: "레벨 · 경험치 · 특성", activity: "오늘의 집중 시간", keyboard: "오늘의 키 입력 횟수", codex: "사용량 · 계정 한도", claude: "사용량 · 계정 한도", cursor: "사용량 · 계정 한도", salary: "오늘 · 이번 달 예상 수입" };

function WidgetIcon({ id }: { id: TrayWidgetId }) {
  const assets: Partial<Record<TrayWidgetId, string>> = { codex: openAiIcon, claude: claudeIcon, cursor: cursorIcon };
  const asset = assets[id];
  if (asset) return <img src={asset} className={id === "codex" ? "openai-icon" : ""} alt="" aria-hidden="true" />;
  const Icon = id === "growth" ? Gem : id === "activity" ? Clock3 : id === "keyboard" ? Keyboard : CircleDollarSign;
  return <Icon size={15} aria-hidden="true" />;
}

type Props = { layout: TrayWidgetLayout; saving: boolean; error: string | null; onChange: (layout: TrayWidgetLayout) => void; onRetry: () => Promise<void>; onClose: () => void };
type Drag = { id: TrayWidgetId; pointer: number; startX: number; startY: number; capture: HTMLElement; offsetX: number; offsetY: number; target: TrayWidgetId | null; after: boolean; moved: boolean };

export function WidgetDrawer({ layout, saving, error, onChange, onRetry, onClose }: Props) {
  const root = useRef<HTMLElement>(null);
  const drag = useRef<Drag | null>(null);
  const [ghost, setGhost] = useState<{ id: TrayWidgetId; x: number; y: number; width: number } | null>(null);
  const [indicator, setIndicator] = useState<{ id: TrayWidgetId; after: boolean } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeButton.current?.focus(); }, []);
  function move(id: TrayWidgetId, target: TrayWidgetId, after: boolean) {
    if (id === target) return;
    const widgets = layout.widgets.filter(widget => widget.id !== id);
    const item = layout.widgets.find(widget => widget.id === id)!;
    const index = widgets.findIndex(widget => widget.id === target);
    if (index < 0) return;
    widgets.splice(index + (after ? 1 : 0), 0, item);
    onChange({ widgets }); setAnnouncement(`${trayWidgetNames[id]} 순서를 바꿨어요.`);
  }
  function pointerDown(event: ReactPointerEvent<HTMLElement>, id: TrayWidgetId) {
    if (event.button !== 0 || drag.current || (event.target as Element).closest('[role="switch"]')) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    drag.current = { id, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, capture: event.currentTarget, offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top, target: null, after: false, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function pointerMove(event: ReactPointerEvent<HTMLElement>) {
    const current = drag.current, panel = root.current;
    if (!current || !panel || event.pointerId !== current.pointer) return;
    if (!current.moved && Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 5) return;
    current.moved = true; event.preventDefault();
    const bounds = panel.getBoundingClientRect();
    setGhost({ id: current.id, x: event.clientX - bounds.left - current.offsetX, y: event.clientY - bounds.top - current.offsetY, width: current.capture.offsetWidth });
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-widget-row]");
    current.target = null; setIndicator(null);
    if (!row || !panel.contains(row)) return;
    const id = row.dataset.widgetRow as TrayWidgetId;
    current.target = id; current.after = event.clientY > row.getBoundingClientRect().top + row.offsetHeight / 2;
    if (id !== current.id) setIndicator({ id, after: current.after });
    const list = row.closest<HTMLElement>(".widget-drawer-list")!; const rect = list.getBoundingClientRect();
    if (event.clientY < rect.top + 26) list.scrollTop -= 14;
    if (event.clientY > rect.bottom - 26) list.scrollTop += 14;
  }
  function finish(event: ReactPointerEvent<HTMLElement>, cancel = false) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    drag.current = null; setGhost(null); setIndicator(null);
    if (current.capture.hasPointerCapture(event.pointerId)) current.capture.releasePointerCapture(event.pointerId);
    if (!cancel && current.moved && current.target) move(current.id, current.target, current.after);
  }
  return <aside ref={root} className="widget-drawer" role="dialog" aria-label="위젯 서랍" onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
    <header className="widget-drawer-header"><h2><PanelsTopLeft size={15} />위젯 서랍</h2><button ref={closeButton} type="button" aria-label="위젯 서랍 닫기" onClick={onClose}><X size={16} /></button></header>
    <ul className="widget-drawer-list" aria-label="위젯 순서와 표시 설정">
      {layout.widgets.map(widget => <li key={widget.id} data-widget-row={widget.id} className={`widget-drawer-row${!widget.enabled ? " is-off" : ""}${ghost?.id === widget.id ? " is-dragging" : ""}${indicator?.id === widget.id ? indicator.after ? " drop-after" : " drop-before" : ""}`}
        onPointerDown={event => pointerDown(event, widget.id)} onPointerMove={pointerMove} onPointerUp={event => finish(event)} onPointerCancel={event => finish(event, true)} onLostPointerCapture={event => finish(event, true)}>
        <button type="button" className="widget-drawer-grip" aria-label={`${trayWidgetNames[widget.id]} 순서 변경`} data-tooltip="드래그로 이동 · 방향키로도 이동" aria-keyshortcuts="ArrowUp ArrowDown"
          onKeyDown={event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault(); const index = layout.widgets.findIndex(item => item.id === widget.id), next = index + (event.key === "ArrowUp" ? -1 : 1);
            if (next >= 0 && next < layout.widgets.length) move(widget.id, layout.widgets[next].id, event.key === "ArrowDown");
          }}><GripVertical size={14} /></button>
        <span className="widget-drawer-icon"><WidgetIcon id={widget.id} /></span>
        <div className="widget-drawer-copy"><strong>{trayWidgetNames[widget.id]}</strong><small>{descriptions[widget.id]}</small></div>
        <button type="button" className="widget-drawer-switch" role="switch" aria-label={`${trayWidgetNames[widget.id]} 표시`} aria-checked={widget.enabled} onClick={() => {
          onChange({ widgets: layout.widgets.map(item => item.id === widget.id ? { ...item, enabled: !item.enabled } : item) });
          setAnnouncement(`${trayWidgetNames[widget.id]} 위젯을 ${widget.enabled ? "숨겼어요." : "표시했어요."}`);
        }}><span aria-hidden="true" /></button>
      </li>)}
    </ul>
    {ghost && <div className="widget-drawer-ghost" aria-hidden="true" style={{ width: ghost.width, transform: `translate(${ghost.x}px, ${ghost.y}px)` }}><GripVertical size={14} /><WidgetIcon id={ghost.id} /><strong>{trayWidgetNames[ghost.id]}</strong></div>}
    <div className="widget-drawer-status" role="status" aria-live="polite">{saving ? <><LoaderCircle className="widget-saving" size={11} />저장 중…</> : announcement || "항목을 끌어 표시 순서를 바꾸세요."}</div>
    {error && <div className="widget-drawer-error" role="alert"><span>{error}</span><button type="button" onClick={() => void onRetry()}><RotateCcw size={12} />재시도</button></div>}
    <footer className="widget-drawer-footer">트레이 표시 설정 · 기록과 연결은 유지돼요.</footer>
  </aside>;
}
