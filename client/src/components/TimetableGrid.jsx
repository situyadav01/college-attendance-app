import { useState } from "react";
import { Clock } from "lucide-react";
import { DAYS, PERIODS, todayName } from "../utils/constants";
import { cn } from "../lib/utils";

/**
 * Responsive timetable:
 * - Phone (<768px): day-by-day list with crisp day selector pills (zero sideways scroll)
 * - Tablet & Laptop (768px+): full weekly grid with sticky headers
 */
export default function TimetableGrid({ entries = [], showClass = false, onCellClick }) {
  const defaultDay = DAYS.includes(todayName()) ? todayName() : DAYS[0];
  const [selectedDay, setSelectedDay] = useState(defaultDay);

  const map = {};
  entries.forEach((e) => (map[`${e.day}-${e.period}`] = e));

  const dayEntries = entries
    .filter((e) => e.day === selectedDay)
    .sort((a, b) => Number(a.period) - Number(b.period));

  return (
    <div className="flex flex-col gap-3">
      {/* Phone: day-by-day list */}
      <div className="md:hidden flex flex-col gap-3">
        <div
          role="tablist"
          aria-label="Choose day"
          className="flex gap-1.5 overflow-x-auto pb-1 -mx-0.5 px-0.5"
        >
          {DAYS.map((d) => {
            const active = d === selectedDay;
            const count = entries.filter((e) => e.day === d).length;
            return (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedDay(d)}
                className={cn(
                  "min-h-[44px] shrink-0 rounded-lg border px-3.5 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 shadow-none",
                  active
                    ? "bg-sidebar text-white border-sidebar"
                    : "bg-surface text-fg-secondary border-border hover:bg-surface-hover"
                )}
              >
                <span>{d}</span>
                {count > 0 && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                      active ? "bg-white/20 text-white" : "bg-surface-muted text-fg-muted"
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {dayEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-strong bg-surface-subtle px-4 py-8 text-center text-sm text-fg-muted">
            No classes scheduled on {selectedDay}.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {dayEntries.map((e) => {
              const clickable = Boolean(onCellClick);
              return (
                <div
                  key={e._id || `${e.day}-${e.period}`}
                  role={clickable ? "button" : undefined}
                  tabIndex={clickable ? 0 : undefined}
                  onClick={() => clickable && onCellClick(e)}
                  onKeyDown={(ev) => {
                    if (clickable && (ev.key === "Enter" || ev.key === " ")) {
                      ev.preventDefault();
                      onCellClick(e);
                    }
                  }}
                  className={cn(
                    "min-h-[56px] rounded-xl border border-border bg-surface p-3.5 flex items-start gap-3 transition-colors",
                    clickable && "cursor-pointer hover:border-primary/40 hover:bg-primary-soft/30"
                  )}
                >
                  <div className="rounded-lg bg-primary-soft text-primary px-2.5 py-1.5 text-xs font-bold tabular-nums shrink-0 text-center min-w-[44px]">
                    P{e.period}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-primary tabular-nums">{e.subject?.code}</span>
                      {e.startTime && (
                        <span className="inline-flex items-center gap-1 text-xs text-fg-muted tabular-nums">
                          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {e.startTime}–{e.endTime}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-fg leading-snug">
                      {e.subject?.name}
                    </div>
                    <div className="mt-0.5 text-xs text-fg-muted">
                      {showClass
                        ? `${e.branch} · Sem ${e.semester}`
                        : e.teacher?.name || "Teacher not assigned"}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Tablet & Laptop: full weekly grid */}
      <div className="hidden md:block scroll rounded-xl border border-border bg-surface">
        <table className="min-w-[680px]">
          <thead>
            <tr>
              <th className="w-[72px] text-center">Period</th>
              {DAYS.map((d) => (
                <th key={d} className="text-center">{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERIODS.map((p) => (
              <tr key={p}>
                <td className="text-center font-semibold text-fg-secondary tabular-nums bg-surface-subtle">
                  P{p}
                </td>
                {DAYS.map((d) => {
                  const e = map[`${d}-${p}`];
                  const clickable = Boolean(e && onCellClick);
                  return (
                    <td
                      key={d}
                      onClick={() => clickable && onCellClick(e)}
                      role={clickable ? "button" : undefined}
                      tabIndex={clickable ? 0 : undefined}
                      onKeyDown={(ev) => {
                        if (clickable && (ev.key === "Enter" || ev.key === " ")) {
                          ev.preventDefault();
                          onCellClick(e);
                        }
                      }}
                      className={cn(
                        "align-top p-2 transition-colors min-w-[110px]",
                        e ? "bg-primary-soft/45" : "bg-surface",
                        clickable && "cursor-pointer hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                      )}
                    >
                      {e ? (
                        <div className="flex flex-col gap-0.5 rounded-md border border-primary/20 bg-surface px-2.5 py-2 shadow-2xs">
                          <div className="text-xs font-bold text-primary tabular-nums">{e.subject?.code}</div>
                          <div className="text-xs font-medium text-fg leading-snug line-clamp-2">{e.subject?.name}</div>
                          {showClass && (
                            <div className="text-[11px] text-fg-muted">{e.branch} · Sem {e.semester}</div>
                          )}
                          {e.startTime && (
                            <div className="text-[11px] text-fg-muted tabular-nums">{e.startTime}–{e.endTime}</div>
                          )}
                          {!showClass && e.teacher?.name && (
                            <div className="text-[11px] text-fg-muted truncate">{e.teacher.name}</div>
                          )}
                        </div>
                      ) : (
                        <div className="h-12 grid place-items-center text-xs text-fg-muted/50">—</div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
