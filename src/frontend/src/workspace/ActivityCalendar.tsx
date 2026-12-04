import { Fragment, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { activityNames, dateLabel, External, type TimelineEvent } from "./shared";
import "./activity-calendar.css";

const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
const fullDate = new Intl.DateTimeFormat("ko-KR", { dateStyle: "full" });
const volumes = ["0건", "1건", "2–3건", "4–7건", "8건 이상"];
function volume(count: number) {
  if (count < 2) return count;
  if (count < 4) return 2;
  return count < 8 ? 3 : 4;
}

function groupEvents(events: TimelineEvent[]) {
  const byDay = new Map<number, TimelineEvent[]>();
  const undated: TimelineEvent[] = [];
  for (const event of events) {
    const date = event.at ? new Date(event.at) : null;
    if (!date || Number.isNaN(date.getTime())) {
      undated.push(event);
      continue;
    }
    // Match the local date shown by dateLabel in the activity details.
    const day = date.setHours(0, 0, 0, 0);
    const entries = byDay.get(day);
    if (entries) entries.push(event);
    else byDay.set(day, [event]);
  }
  const days = [...byDay.keys()].sort((a, b) => b - a);
  return { byDay, days, undated };
}

function ActivityList({ events }: { events: TimelineEvent[] }) {
  return <ol className="ws-timeline">{events.map((event) => <li key={event.id}>
    <span className="badge">{activityNames[event.type]}</span>
    <div><strong>{event.url ? <External url={event.url}>{event.title}</External> : event.title}</strong>
      <small>{event.author || "작성자 미상"} · {dateLabel(event.at && !Number.isNaN(Date.parse(event.at)) ? event.at : null)}</small>
      {event.type === "ai" && event.related && <small>연결 활동 · {activityNames[event.related.type]} {event.related.id}</small>}
    </div>
  </li>)}</ol>;
}

export default function ActivityCalendar({ events }: { events: TimelineEvent[] }) {
  const { byDay, days, undated } = useMemo(() => groupEvents(events), [events]);
  const today = new Date();
  const currentYear = today.getFullYear();
  const [pickedDay, setPickedDay] = useState<number>();
  const selectedDay = pickedDay ?? days[0] ?? today.setHours(0, 0, 0, 0);
  const year = new Date(selectedDay).getFullYear();
  const years = [...new Set([currentYear, year, ...days.map((day) => new Date(day).getFullYear())])].sort((a, b) => b - a);
  const yearDays = useMemo(() => {
    const dates: Date[] = [];
    for (let nextDay = 1; ; nextDay++) {
      const date = new Date(year, 0, nextDay);
      if (date.getFullYear() !== year) break;
      dates.push(date);
    }
    return dates;
  }, [year]);

  const detailsId = useId();
  const scroll = useRef<HTMLDivElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = yearDays.findIndex((date) => date.getTime() === selectedDay);
  const selectedEvents = byDay.get(selectedDay) ?? [];
  const annualCount = yearDays.reduce((sum, date) => sum + (byDay.get(date.getTime())?.length ?? 0), 0);

  useLayoutEffect(() => {
    const frame = scroll.current;
    const cell = buttons.current[selectedIndex];
    if (!frame || !cell) return;
    const left = cell.offsetLeft - 3;
    const right = cell.offsetLeft + cell.offsetWidth + 3;
    if (left < frame.scrollLeft) frame.scrollLeft = left;
    else if (right > frame.scrollLeft + frame.clientWidth) frame.scrollLeft = right - frame.clientWidth;
  }, [selectedIndex, year]);

  function moveDay(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const offsets: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(yearDays.length - 1, index + offsets[event.key]));
    setPickedDay(yearDays[next].getTime());
    buttons.current[next]?.focus({ preventScroll: true });
  }

  function changeYear(nextYear: number) {
    const latest = days.find((day) => new Date(day).getFullYear() === nextYear);
    setPickedDay(latest ?? new Date().setHours(0, 0, 0, 0));
  }

  return <div className="activity-calendar">
    <div className="activity-year"><strong>{year}년 활동 {annualCount.toLocaleString("ko-KR")}건</strong>
      <label>연도<select value={year} onChange={(e) => changeYear(Number(e.target.value))}>
        {years.map((value) => <option key={value} value={value}>{value}년</option>)}
      </select></label>
    </div>
    <div className="activity-chart" role="group" aria-label={year + "년 날짜별 활동량. 방향키로 날짜 이동"}>
      <div className="activity-weekdays" aria-hidden="true">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
      <div className="activity-scroll" ref={scroll}>
        <div className="activity-weeks">
          {yearDays.map((date, index) => {
            const day = date.getTime();
            const column = Math.floor((yearDays[0].getDay() + index) / 7) + 1;
            const count = byDay.get(day)?.length ?? 0;
            const label = fullDate.format(day) + " 활동 " + count + "건";
            return <Fragment key={day}>
              {date.getDate() === 1 && <span className="activity-month" style={{ gridColumn: column, gridRow: 1 }} aria-hidden="true">{date.getMonth() + 1}월</span>}
              <button type="button" className="activity-cell" data-volume={volume(count)}
              style={{ gridColumn: column, gridRow: date.getDay() + 2 }} aria-label={label} title={label}
              aria-pressed={day === selectedDay} aria-controls={detailsId} tabIndex={day === selectedDay ? 0 : -1}
              ref={(element) => { buttons.current[index] = element; }} onClick={() => setPickedDay(day)} onKeyDown={(e) => moveDay(e, index)} />
            </Fragment>;
          })}
        </div>
      </div>
    </div>
    <div className="activity-legend" aria-label="활동량 범례">{volumes.map((label, level) => <span key={label}><i data-volume={level} aria-hidden="true" />{label}</span>)}</div>
    <div id={detailsId} className="activity-details">
      <h3 aria-live="polite">{fullDate.format(selectedDay)} · {selectedEvents.length}건</h3>
      {selectedEvents.length ? <ActivityList events={selectedEvents} /> : <p className="ws-muted">이날 표시할 활동이 없습니다.</p>}
    </div>
    {undated.length > 0 && <details className="ws-item"><summary>날짜 미상 활동 {undated.length}건</summary><ActivityList events={undated} /></details>}
  </div>;
}
