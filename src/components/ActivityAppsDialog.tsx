import { useEffect, useRef, useState } from "react";
import { AppWindow, ListChecks, LoaderCircle, Monitor, Minus, Plus, RefreshCw, RotateCcw, X } from "lucide-react";
import { discoverActivityApps, getActivityApps, resetActivityApps, setActivityApp, type ActivityApp, type AppSource } from "../services/activityApps";
import "./activityApps.css";

export function ActivityAppsDialog({ onClose }: { onClose: () => void }) {
  const [rules, setRules] = useState<ActivityApp[]>([]);
  const [source, setSource] = useState<"rules" | AppSource | "manual">("rules");
  const [found, setFound] = useState<ActivityApp[]>([]);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [resetting, setResetting] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const dialog = useRef<HTMLElement>(null);
  const lock = useRef(false);
  const generation = useRef(0);
  useEffect(() => {
    let active = true;
    void getActivityApps().then(rows => { if (active) { setRules(rows); setReady(true); setError(""); } }).catch(() => { if (active) setError("설정을 읽지 못했습니다."); });
    return () => { active = false; };
  }, [attempt]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => { generation.current++; if (previous?.isConnected) previous.focus(); };
  }, []);
  async function chooseSource(next: typeof source) {
    setSource(next); setQuery(""); setError(""); setResetting(false);
    const current = ++generation.current;
    if (next !== "running" && next !== "installed") { setLoading(false); return; }
    setFound([]); setLoading(true);
    try { const rows = await discoverActivityApps(next); if (generation.current === current) setFound(rows); }
    catch { if (generation.current === current) setError("앱 목록을 가져오지 못했습니다. 다시 시도하거나 직접 추가해 주세요."); }
    finally { if (generation.current === current) setLoading(false); }
  }
  async function mutate(action: () => Promise<ActivityApp[]>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try { setRules(await action()); setResetting(false); return true; }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); return false; }
    finally { lock.current = false; setBusy(false); }
  }
  const visible = (source === "rules" ? rules : found).filter(app => `${app.name} ${app.identifier}`.toLowerCase().includes(query.toLowerCase()));
  return <div className="dialog-backdrop" role="presentation">
    <section ref={dialog} tabIndex={-1} className="account-dialog activity-app-dialog" role="dialog" aria-modal="true" aria-labelledby="activity-app-title" onKeyDown={event => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); if (!busy) onClose(); }
      if (event.key === "Tab") {
        const controls = dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled)');
        if (!controls?.length) return;
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }}>
      <div className="activity-app-title"><h2 id="activity-app-title">활동 인정 앱</h2><button type="button" aria-label="활동 앱 설정 닫기" disabled={busy} onClick={onClose}><X size={15} /></button></div>
      <p>이 앱을 사용하면 개발 시간이 쌓여요.<br />화면 잠금 또는 5분간 입력이 없으면 멈춰요.</p>
      <nav aria-label="앱 목록 선택">{([["rules", "인정 목록", ListChecks], ["running", "실행 중", Monitor], ["installed", "설치됨", AppWindow], ["manual", "직접 추가", Plus]] as const).map(([id, label, Icon]) => <button type="button" key={id} disabled={!ready || busy} aria-pressed={source === id} onClick={() => void chooseSource(id)}><Icon size={14} aria-hidden="true" /><span>{label}</span></button>)}</nav>
      <div className="activity-app-body">
      {source === "manual" ? <form onSubmit={event => {
        event.preventDefault(); void mutate(() => setActivityApp({ identifier, name, enabled: true, builtin: false }, true)).then(ok => { if (ok) { setIdentifier(""); setName(""); void chooseSource("rules"); } });
      }}>
        <label>앱 이름<input value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder="예: 내 개발 도구" disabled={busy} /></label>
        <label>앱 식별자<input value={identifier} maxLength={255} onChange={e => setIdentifier(e.target.value)} placeholder="Windows: tool.exe / macOS: com.example.app" required disabled={busy} /></label>
        <button type="submit" disabled={busy || !identifier.trim()}><Plus size={12} aria-hidden="true" />앱 추가</button>
      </form> : <>
        <input aria-label="앱 검색" placeholder="앱 이름 또는 식별자 검색" value={query} onChange={e => setQuery(e.target.value)} />
        <div className="activity-app-list" aria-busy={loading || busy}>
          {loading ? <div className="activity-app-loading" role="status"><LoaderCircle size={15} aria-hidden="true" /><span>앱을 찾는 중…</span></div> : visible.map(app => {
            const rule = rules.find(r => r.identifier === app.identifier);
            const enabled = rule?.enabled ?? false;
            return <div className="activity-app-item" key={app.identifier}><span><strong>{app.name}</strong><small>{app.identifier} {app.builtin ? "· 기본" : ""}</small></span><button type="button" disabled={!ready || busy} aria-label={`${app.name} ${enabled ? "제외" : "추가"}`} onClick={() => void mutate(() => setActivityApp(rule ?? app, !enabled))}>{enabled ? <Minus size={12} aria-hidden="true" /> : <Plus size={12} aria-hidden="true" />}{enabled ? "제외" : "추가"}</button></div>;
          })}
          {!loading && !visible.length && <p>{source === "rules" ? "검색 결과가 없습니다." : "찾은 앱이 없습니다. 직접 추가할 수 있어요."}</p>}
        </div>
        {source !== "rules" && <button type="button" disabled={loading || busy} onClick={() => void chooseSource(source)}><RefreshCw size={12} aria-hidden="true" />목록 새로고침</button>}
      </>}
      <p className="activity-app-note">설치 목록에는 일부 앱이 표시되지 않을 수 있어요. 브라우저를 추가하면 모든 사이트 사용 시간이 인정돼요. 변경은 이후 활동부터 반영돼요.</p>
      {error && <p role="alert">{error}</p>}
      {!ready && error && <button type="button" onClick={() => setAttempt(v => v + 1)}>다시 시도</button>}
      <div className="activity-app-reset">{resetting ? <><span>추가·제외 설정을 초기화할까요?</span><button type="button" disabled={busy} onClick={() => void mutate(resetActivityApps)}><RotateCcw size={12} aria-hidden="true" />초기화</button><button type="button" disabled={busy} onClick={() => setResetting(false)}><X size={12} aria-hidden="true" />취소</button></> : <button type="button" disabled={!ready || busy} onClick={() => setResetting(true)}><RotateCcw size={12} aria-hidden="true" />기본 목록으로 복원</button>}</div>
      </div>
    </section>
  </div>;
}
