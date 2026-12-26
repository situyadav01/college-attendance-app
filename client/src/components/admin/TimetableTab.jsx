import { useEffect, useState } from "react";
import api from "../../api/axios";
import TimetableGrid from "../TimetableGrid";
import { BRANCHES, SEMESTERS, DAYS, PERIODS, errMsg } from "../../utils/constants";

export default function TimetableTab() {
  const [cls, setCls] = useState({ branch: BRANCHES[0], semester: 1 });
  const [entries, setEntries] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [form, setForm] = useState({ day: "Mon", period: 1, subject: "", startTime: "10:00", endTime: "10:50" });
  const [msg, setMsg] = useState("");

  const load = () => {
    api
      .get("/admin/timetable", { params: cls })
      .then((r) => setEntries(r.data.map((e) => ({ ...e, branch: cls.branch, semester: cls.semester }))))
      .catch((err) => setMsg(errMsg(err)));
    api
      .get("/admin/subjects", { params: cls })
      .then((r) => setSubjects(r.data))
      .catch((err) => setMsg(errMsg(err)));
  };
  useEffect(() => { load(); }, [cls]);

  const save = async (e) => {
    e.preventDefault();
    setMsg("");
    if (!form.subject) return setMsg("Choose a subject");
    try {
      await api.post("/admin/timetable", { ...cls, ...form });
      load();
    } catch (err) { setMsg(errMsg(err)); }
  };

  const removeSlot = async (entry) => {
    if (!confirm(`Remove ${entry.subject?.code} from ${entry.day} period ${entry.period}?`)) return;
    try {
      await api.delete(`/admin/timetable/${entry._id}`);
      load();
    } catch (err) { setMsg(errMsg(err)); }
  };

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div>
      <div className="row">
        <select value={cls.branch} onChange={(e) => setCls({ ...cls, branch: e.target.value })}>{BRANCHES.map((b) => <option key={b}>{b}</option>)}</select>
        <select value={cls.semester} onChange={(e) => setCls({ ...cls, semester: Number(e.target.value) })}>{SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}</select>
      </div>

      <h3>Add / change a slot</h3>
      <form className="row" onSubmit={save}>
        <select value={form.day} onChange={set("day")}>{DAYS.map((d) => <option key={d}>{d}</option>)}</select>
        <select value={form.period} onChange={set("period")}>{PERIODS.map((p) => <option key={p} value={p}>Period {p}</option>)}</select>
        <select value={form.subject} onChange={set("subject")}>
          <option value="">Select subject</option>
          {subjects.map((s) => <option key={s._id} value={s._id}>{s.code} - {s.name}</option>)}
        </select>
        <input type="time" value={form.startTime} onChange={set("startTime")} />
        <input type="time" value={form.endTime} onChange={set("endTime")} />
        <button>Save slot</button>
      </form>
      {msg && <p className="error">{msg}</p>}

      <h3>{cls.branch} - Semester {cls.semester} timetable</h3>
      <p className="muted">Click a filled slot to remove it.</p>
      <TimetableGrid entries={entries} onCellClick={removeSlot} />
    </div>
  );
}
