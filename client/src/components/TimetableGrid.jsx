import { DAYS, PERIODS } from "../utils/constants";

/**
 * entries: [{ _id, day, period, startTime, endTime, branch, semester, subject:{name,code}, teacher:{name} }]
 * showClass: show branch/semester in cell (for teacher)
 * onCellClick(entry): optional (admin uses it to delete)
 */
export default function TimetableGrid({ entries = [], showClass = false, onCellClick }) {
  const map = {};
  entries.forEach((e) => (map[`${e.day}-${e.period}`] = e));

  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>Period</th>
            {DAYS.map((d) => (
              <th key={d}>{d}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {PERIODS.map((p) => (
            <tr key={p}>
              <td><b>{p}</b></td>
              {DAYS.map((d) => {
                const e = map[`${d}-${p}`];
                return (
                  <td key={d} className={e ? "slot filled" : "slot"} onClick={() => e && onCellClick && onCellClick(e)}>
                    {e && (
                      <>
                        <div><b>{e.subject?.code}</b></div>
                        <small>{e.subject?.name}</small>
                        {showClass && <div><small>{e.branch} - Sem {e.semester}</small></div>}
                        {e.startTime && <div><small>{e.startTime}-{e.endTime}</small></div>}
                        {!showClass && e.teacher?.name && <div><small>{e.teacher.name}</small></div>}
                      </>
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
