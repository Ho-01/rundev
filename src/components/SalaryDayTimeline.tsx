import type { SalarySettings } from "../services/salary";

const clock = (value: number) => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
const duration = (value: number) => [Math.floor(value / 60) ? `${Math.floor(value / 60)}시간` : "", value % 60 ? `${value % 60}분` : ""].filter(Boolean).join(" ") || "0분";

/** A preview of entered clock times; the native service owns salary calculation. */
export function SalaryDayTimeline({ settings }: { settings: SalarySettings }) {
  const { startMinute: start, endMinute: end, lunchStartMinute: lunchStart, lunchEndMinute: lunchEnd } = settings;
  const valid = [start, end, lunchStart, lunchEnd].every(value => Number.isInteger(value) && value >= 0 && value < 1440)
    && start < end && start <= lunchStart && lunchStart <= lunchEnd && lunchEnd <= end;
  const lunch = lunchEnd - lunchStart;
  const work = end - start - lunch;
  const blocks = valid ? [
    { kind: "rest", label: "출근 전", start: 0, end: start },
    { kind: "work", label: "근무", start, end: lunchStart },
    { kind: "lunch", label: "점심", start: lunchStart, end: lunchEnd },
    { kind: "work", label: "근무", start: lunchEnd, end },
    { kind: "rest", label: "퇴근 후", start: end, end: 1440 },
  ].filter(block => block.end > block.start) : [];
  const description = `출근 ${clock(start)}, ${lunch ? `점심 ${clock(lunchStart)}부터 ${clock(lunchEnd)}까지` : "점심 없음"}, 퇴근 ${clock(end)}, 근무 ${duration(work)}`;
  return <figure className="salary-day-timeline" aria-label="하루 일과 미리보기">
    <figcaption><span>하루 일과</span>{valid && <strong>근무 {duration(work)}</strong>}</figcaption>
    {valid ? <>
      <div className="salary-day-track" role="img" aria-label={description}>
        {blocks.map((block, index) => <span key={index} className={`salary-day-block ${block.kind}`} style={{ width: `${(block.end - block.start) / 1440 * 100}%` }} title={`${block.label} ${clock(block.start)}–${clock(block.end)}`} aria-hidden="true" />)}
      </div>
      <div className="salary-day-axis" aria-hidden="true">{["00", "06", "12", "18", "24"].map(hour => <span key={hour}>{hour}</span>)}</div>
      <div className="salary-day-times">
        <span><small>출근</small><b>{clock(start)}</b></span>
        <span><small>점심</small><b>{lunch ? `${clock(lunchStart)}–${clock(lunchEnd)}` : "없음"}</b></span>
        <span><small>퇴근</small><b>{clock(end)}</b></span>
      </div>
      <div className="salary-day-legend" aria-hidden="true"><span><i className="work" />근무</span><span><i className="lunch" />점심 {duration(lunch)}</span><span><i className="rest" />근무 외</span></div>
    </> : <p className="salary-day-invalid" role="status">출근·점심·퇴근 시간의 순서를 확인해 주세요.</p>}
  </figure>;
}
