import { DAYS, PERIODS } from "../utils/constants";
import { cn } from "../lib/utils";

/**
 * Visual weekly timetable grid backed by design-system tokens.
 * entries: [{ _id, day, period, startTime, endTime, branch, semester, subject:{name,code}, teacher:{name} }]
 */
export default function TimetableGrid({ entries = [], showClass = false, onCellClick }) {
  const map = {};
  entries.forEach((e) => (map[`${e.day}-${e.period}`] = e));

  return (
    <div className="scroll rounded-xl border border-border bg-surface">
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
                        <div className="text-xs font-bold text-primary">{e.subject?.code}</div>
                        <div className="text-[11px] font-medium text-fg leading-snug line-clamp-2">{e.subject?.name}</div>
                        {showClass && (
                          <div className="text-[10px] text-fg-muted">{e.branch} · Sem {e.semester}</div>
                        )}
                        {e.startTime && (
                          <div className="text-[10px] text-fg-muted tabular-nums">{e.startTime}–{e.endTime}</div>
                        )}
                        {!showClass && e.teacher?.name && (
                          <div className="text-[10px] text-fg-muted truncate">{e.teacher.name}</div>
                        )}
                      </div>
                    ) : (
                      <div className="h-12 grid place-items-center text-[11px] text-fg-muted/50">—</div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
