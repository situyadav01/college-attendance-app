import { useEffect, useState } from "react";
import api from "../../api/axios";
import { BRANCHES, SEMESTERS, errMsg } from "../../utils/constants";

export default function SubjectsTab() {
  const [list, setList] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [filter, setFilter] = useState({ branch: "", semester: "" });
  const [form, setForm] = useState({ name: "", code: "", branch: BRANCHES[0], semester: 1, teacher: "" });
  const [msg, setMsg] = useState("");

  const load = () =>
    api
      .get("/admin/subjects", { params: filter })
      .then((r) => setList(r.data))
      .catch((err) => setMsg(errMsg(err)));
  useEffect(() => { load(); }, [filter]);
  useEffect(() => {
    api
      .get("/admin/users", { params: { role: "teacher" } })
      .then((r) => setTeachers(r.data))
      .catch((err) => setMsg(errMsg(err)));
  }, []);

  const add = async (e) => {
    e.preventDefault();
    setMsg("");
    try {
      await api.post("/admin/subjects", { ...form, teacher: form.teacher || undefined });
      setForm({ ...form, name: "", code: "" });
      load();
    } catch (err) { setMsg(errMsg(err)); }
  };

  const assign = async (id, teacher) => {
    try {
      await api.put(`/admin/subjects/${id}`, { teacher });
      load();
    } catch (err) { setMsg(errMsg(err)); }
  };

  const remove = async (id) => {
    if (!confirm("Delete subject, its timetable slots and attendance?")) return;
    try {
      await api.delete(`/admin/subjects/${id}`);
      load();
    } catch (err) { setMsg(errMsg(err)); }
  };

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div>
      <h3>Add subject</h3>
      <form className="row" onSubmit={add}>
        <input placeholder="Subject name" required value={form.name} onChange={set("name")} />
        <input placeholder="Code (e.g. ECE101)" required value={form.code} onChange={set("code")} />
        <select value={form.branch} onChange={set("branch")}>{BRANCHES.map((b) => <option key={b}>{b}</option>)}</select>
        <select value={form.semester} onChange={set("semester")}>{SEMESTERS.map((s) => <option key={s} value={s}>Sem {s}</option>)}</select>
        <select value={form.teacher} onChange={set("teacher")}>
          <option value="">No teacher yet</option>
          {teachers.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
        </select>
        <button>Add</button>
      </form>
      {msg && <p className="error">{msg}</p>}

      <h3>Subjects ({list.length})</h3>
      <div className="row">
        <select value={filter.branch} onChange={(e) => setFilter({ ...filter, branch: e.target.value })}>
          <option value="">All branches</option>{BRANCHES.map((b) => <option key={b}>{b}</option>)}
        </select>
        <select value={filter.semester} onChange={(e) => setFilter({ ...filter, semester: e.target.value })}>
          <option value="">All semesters</option>{SEMESTERS.map((s) => <option key={s} value={s}>Sem {s}</option>)}
        </select>
      </div>
      <div className="scroll">
        <table>
          <thead><tr><th>Code</th><th>Name</th><th>Branch</th><th>Sem</th><th>Teacher</th><th></th></tr></thead>
          <tbody>
            {list.map((s) => (
              <tr key={s._id}>
                <td>{s.code}</td><td>{s.name}</td><td>{s.branch}</td><td>{s.semester}</td>
                <td>
                  <select value={s.teacher?._id || ""} onChange={(e) => assign(s._id, e.target.value)}>
                    <option value="">Unassigned</option>
                    {teachers.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                  </select>
                </td>
                <td><button className="btn-danger" onClick={() => remove(s._id)}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
