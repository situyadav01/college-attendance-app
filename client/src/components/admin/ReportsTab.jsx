import { useState } from "react";
import api from "../../api/axios";
import { BRANCHES, SEMESTERS, MIN_ATTENDANCE, errMsg } from "../../utils/constants";
import { downloadFile } from "../../utils/download";

export default function ReportsTab() {
  const [cls, setCls] = useState({ branch: BRANCHES[0], semester: 1 });
  const [data, setData] = useState(null);
  const [onlyLow, setOnlyLow] = useState(false);
  const [msg, setMsg] = useState("");

  const load = async () => {
    setMsg("");
    try {
      setData((await api.get("/admin/report", { params: cls })).data);
    } catch (e) { setMsg(errMsg(e)); }
  };

  const students = data ? data.students.filter((s) => !onlyLow || (s.held && s.overall < MIN_ATTENDANCE)) : [];

  return (
    <div>
      <div className="row">
        <select value={cls.branch} onChange={(e) => setCls({ ...cls, branch: e.target.value })}>{BRANCHES.map((b) => <option key={b}>{b}</option>)}</select>
        <select value={cls.semester} onChange={(e) => setCls({ ...cls, semester: Number(e.target.value) })}>{SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}</select>
        <button onClick={load}>Show report</button>
        {data && <button className="btn-outline" onClick={() => downloadFile("/admin/report/export", cls, `attendance-${cls.branch}-sem${cls.semester}.xlsx`)}>Download Excel</button>}
        {data && <label><input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} /> Only students below {MIN_ATTENDANCE}%</label>}
      </div>
      {msg && <p className="error">{msg}</p>}
      {data && (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Roll</th><th>Name</th>
                {data.subjects.map((s) => <th key={s._id}>{s.code}</th>)}
                <th>Overall</th>
              </tr>
            </thead>
            <tbody>
              {students.map((st) => (
                <tr key={st._id}>
                  <td>{st.rollNo}</td><td>{st.name}</td>
                  {st.rows.map((r) => (
                    <td key={r.subjectId} className={r.held && r.percentage < MIN_ATTENDANCE ? "low" : "ok"}>{r.held ? `${r.percentage}%` : "-"}</td>
                  ))}
                  <td className={st.held && st.overall < MIN_ATTENDANCE ? "low" : "ok"}><b>{st.held ? `${st.overall}%` : "-"}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!students.length && <p className="muted pad">No students to show.</p>}
        </div>
      )}
    </div>
  );
}
