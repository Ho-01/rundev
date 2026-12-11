import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { CircleHelp } from "lucide-react";
import { SalaryDayTimeline } from "./SalaryDayTimeline";
import type { LevelTierId } from "../domain/level";
import { getSalarySettings, salaryAvailable, saveSalarySettings,
  type SalarySettings, type SalarySnapshot } from "../services/salary";

const initial: SalarySettings = { monthlyWon: 3_000_000, payday: 25, startMinute: 540,
  endMinute: 1080, lunchStartMinute: 720, lunchEndMinute: 780, dailyMinutes: 480,
  weekdays: [0, 1, 2, 3, 4] };
const won = (value: number) => new Intl.NumberFormat("ko-KR", {
  style: "currency", currency: "KRW", maximumFractionDigits: 0
}).format(Math.floor(value));
const time = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const minutes = (value: string) => { const [h, m] = value.split(":").map(Number); return h * 60 + m; };
const workStatusLabels: Record<SalarySnapshot["workStatus"], string> = {
  working: "근무 중", lunch: "점심시간", beforeWork: "출근 전", finished: "퇴근", dayOff: "휴무"
};
const remainingTime = (seconds: number) => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
  .map((value) => String(value).padStart(2, "0")).join(":");

import { useSalarySnapshot } from "../hooks/useSalarySnapshot";

const fieldHelp = {
  monthlyWon: "세전·세후 중 보고 싶은 월 급여를 입력하세요. 세금은 별도로 계산하지 않습니다.",
  payday: "직전 급여일부터 다음 급여일까지를 한 주기로 계산합니다. 급여일 0시에 누적액을 초기화하며, 해당 월에 없는 날짜는 말일로 처리합니다.",
  startMinute: "출근과 퇴근은 같은 날의 시각으로 입력하세요. 자정을 넘기는 야간근무는 반영하지 않습니다.",
  endMinute: "출근보다 늦은 퇴근 시각을 입력하세요. 퇴근 이후에는 그날의 예상 급여가 더 쌓이지 않습니다.",
  lunchStartMinute: "점심시간은 근무시간에서 제외합니다. 점심이 없으면 점심 시작과 종료를 같은 시각으로 입력하세요.",
  lunchEndMinute: "점심 시작부터 종료까지를 휴게시간으로 봅니다. 점심이 없으면 시작과 종료를 같은 시각으로 입력하세요.",
  dailyMinutes: "출근부터 퇴근까지에서 점심을 뺀 시간과 같게 입력하세요. 월 급여를 급여 주기 전체의 근무시간으로 나눠 예상액을 계산합니다. 시간·요일 등 설정 변경은 현재 주기 전체에 적용됩니다.",
  weekdays: "선택한 요일을 근무일로 계산합니다. 공휴일이나 휴가를 자동으로 제외하지 않습니다.",
};
type HelpField = keyof typeof fieldHelp;

export function SalaryCard({ active = true, snapshot: sharedSnapshot, tier = "sprout" }: { active?: boolean; snapshot?: SalarySnapshot | null; tier?: LevelTierId }) {
  const [settings, setSettings] = useState<SalarySettings | null>(null);
  const ownSnapshot = useSalarySnapshot(active && !!settings && sharedSnapshot === undefined);
  const snapshot = settings ? (sharedSnapshot === undefined ? ownSnapshot : sharedSnapshot) : null;
  const [draft, setDraft] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [ready, setReady] = useState(false);
  const [settingsAttempt, setSettingsAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [help, setHelp] = useState<HelpField | null>(null);
  const formId = useId();
  const dialog = useRef<HTMLElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    let pending = false;
    let loaded = false;
    let retryTimer: number | undefined;
    async function load() {
      if (!active || pending || loaded) return;
      window.clearTimeout(retryTimer);
      pending = true;
      try {
        const value = await getSalarySettings();
        if (active) {
          loaded = true;
          setSettings(value); setDraft(value ?? initial); setReady(true); setError("");
        }
      } catch {
        if (active) {
          setError("급여 설정을 불러오지 못했습니다. 자동으로 다시 시도하고 있어요.");
          retryTimer = window.setTimeout(() => void load(), 2_000);
        }
      } finally { pending = false; }
    }
    const retryOnFocus = () => void load();
    void load();
    window.addEventListener("focus", retryOnFocus);
    return () => { active = false; window.clearTimeout(retryTimer); window.removeEventListener("focus", retryOnFocus); };
  }, [settingsAttempt]);

  useEffect(() => {
    if (editing) dialog.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [editing]);

  useEffect(() => {
    if (!editing || !help) return;
    dialog.current?.querySelector<HTMLElement>(".salary-help-popover")?.scrollIntoView?.({ block: "nearest" });
    const dismiss = (event: PointerEvent) => {
      if (!(event.target as Element).closest?.(".salary-field-help")) setHelp(null);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [editing, help]);

  function heading(label: string, key: HelpField) {
    const id = `${formId}-${key}`;
    return <div className="salary-field-heading">{key === "weekdays" ? <span>{label}</span> : <label htmlFor={id}>{label}</label>}
      <span className="salary-field-help">
        <button type="button" className="salary-help-trigger" aria-label={`${label} 도움말`} aria-expanded={help === key} aria-controls={help === key ? `${id}-help` : undefined} onClick={() => setHelp(help === key ? null : key)}><CircleHelp size={12} aria-hidden="true" /></button>
        {help === key && <span id={`${id}-help`} className="salary-help-popover" role="note" aria-label={`${label} 안내`}>{fieldHelp[key]}</span>}
      </span>
    </div>;
  }

  function close() { if (!busy) { setEditing(false); settingsButton.current?.focus(); } }
  async function persist(value: SalarySettings | null) {
    setBusy(true); setFormError("");
    try {
      await saveSalarySettings(value);
      setSettings(value); setEditing(false); settingsButton.current?.focus();
    } catch (reason) { setFormError(String(reason)); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent) { event.preventDefault(); void persist(draft); }
  const cycleAmount = snapshot ? won(snapshot.cycleWon) : "";
  const todayAmount = snapshot ? won(snapshot.todayWon) : "";

  return <section className={`salary-card tier-${tier}`} aria-label="실시간 월급">
    <button ref={settingsButton} type="button" className="salary-card-action" aria-label="급여 설정" title="급여 설정"
      disabled={!ready} onClick={() => { setDraft(settings ?? initial); setFormError(""); setHelp(null); setEditing(true); }}>
      <span className="salary-header"><span>실시간 월급</span><span className="salary-header-tools">
        {snapshot && <span className={`salary-state ${snapshot.workStatus}`}><i className="salary-status-lamp" aria-hidden="true" />{workStatusLabels[snapshot.workStatus]}</span>}
        <span className="salary-settings-arrow" aria-hidden="true">›</span>
      </span></span>
      {snapshot ? <>
        <span className="salary-total-row" title={`${snapshot.cycleStart} ~ ${snapshot.nextPayday} · 근무 ${snapshot.workdays}일`}>
          <span className="salary-cycle"><span className="salary-caption">이번 달</span><strong className="salary-amount" title={`이번 급여 주기 누적 ${cycleAmount}`} style={{ "--salary-digits": cycleAmount.length } as CSSProperties}>{cycleAmount}</strong></span>
          {snapshot.working && snapshot.workStatus === "working" && snapshot.secondsUntilEnd != null && <span className="salary-countdown"><span>퇴근까지</span> <b>{remainingTime(snapshot.secondsUntilEnd)}</b></span>}
        </span>
        <span className="salary-details"><span className="salary-today"><span className="salary-caption">오늘</span><strong title={todayAmount} style={{ "--salary-digits": todayAmount.length } as CSSProperties}>{todayAmount}</strong></span>
          <span className="salary-rate"><span className="salary-caption">초당</span><b>+{snapshot.wonPerSecond.toFixed(2)}원</b></span>
        </span>
      </> : <span className="salary-empty">{!ready ? "급여 설정을 불러오는 중…" : settings ? "예상 급여를 계산하고 있어요…" : "급여와 근무시간을 설정해 주세요."}</span>}
    </button>
    {error && !editing && <p role="alert" className="error-message">{error}</p>}
    {!ready && error && <button className="salary-retry" type="button" onClick={() => {
      setError(""); setSettingsAttempt((attempt) => attempt + 1);
    }}>다시 시도</button>}
    {editing && <div className="dialog-backdrop" role="presentation">
      <section ref={dialog} className="account-dialog salary-dialog" role="dialog" aria-modal="true" aria-labelledby="salary-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") { event.stopPropagation(); if (help) setHelp(null); else close(); }
          if (event.key === "Tab") {
            const controls = dialog.current?.querySelectorAll<HTMLElement>("input:not(:disabled), button:not(:disabled)");
            if (!controls?.length) return;
            const first = controls[0], last = controls[controls.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
          }
        }}>
        <h2 id="salary-title">급여 설정</h2>
        {!salaryAvailable() && <p role="status">설정 저장과 실시간 계산은 데스크톱 앱에서 사용할 수 있습니다.</p>}
        <SalaryDayTimeline settings={draft} />
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="salary-fields">
            <div className="salary-field">{heading("월 급여 (원)", "monthlyWon")}<input id={`${formId}-monthlyWon`} type="number" min="1" max="1000000000000" step="1" required value={draft.monthlyWon}
              onChange={(e) => setDraft({ ...draft, monthlyWon: Number(e.target.value) })} /></div>
            <div className="salary-field">{heading("매월 급여일", "payday")}<input id={`${formId}-payday`} type="number" min="1" max="31" required value={draft.payday}
              onChange={(e) => setDraft({ ...draft, payday: Number(e.target.value) })} /></div>
            {([
              ["출근", "startMinute"], ["퇴근", "endMinute"],
              ["점심 시작", "lunchStartMinute"], ["점심 종료", "lunchEndMinute"]
            ] as const).map(([label, key]) => <div className="salary-field" key={key}>{heading(label, key)}<input id={`${formId}-${key}`} type="time" required value={time(draft[key])}
              onChange={(e) => { if (e.target.value) setDraft({ ...draft, [key]: minutes(e.target.value) }); }} /></div>)}
            <div className="salary-field">{heading("하루 총근무시간 (분)", "dailyMinutes")}<input id={`${formId}-dailyMinutes`} type="number" min="1" max="1439" required value={draft.dailyMinutes}
              onChange={(e) => setDraft({ ...draft, dailyMinutes: Number(e.target.value) })} /></div>
            <span className="salary-hours">{(draft.dailyMinutes / 60).toFixed(1)}시간 · 점심 제외</span>
            <div className="salary-weekdays-section">{heading("근무 요일", "weekdays")}<div className="salary-weekdays" role="group" aria-label="근무 요일">{["월", "화", "수", "목", "금", "토", "일"].map((day, i) =>
              <label key={day}><input type="checkbox" checked={draft.weekdays.includes(i)} onChange={(e) => setDraft({ ...draft,
                weekdays: e.target.checked ? [...draft.weekdays, i] : draft.weekdays.filter((d) => d !== i) })} />{day}</label>)}</div></div>
          </fieldset>
          {formError && <p role="alert" className="error-message">{formError}</p>}
          <div className="dialog-actions">
            {settings && <button type="button" disabled={busy} onClick={() => void persist(null)}>설정 삭제</button>}
            <button type="button" disabled={busy} onClick={close}>닫기</button>
            <button type="submit" disabled={busy || !salaryAvailable()}>{busy ? "저장 중…" : "저장"}</button>
          </div>
        </form>
      </section>
    </div>}
  </section>;
}
