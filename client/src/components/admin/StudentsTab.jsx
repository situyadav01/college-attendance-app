import { useEffect, useState } from "react";
import api from "../../api/axios";
import Modal from "../Modal";
import ImportStudents from "./ImportStudents";
import { BRANCHES, SEMESTERS, errMsg } from "../../utils/constants";
import { downloadFile } from "../../utils/download";

const empty = { name: "", email: "", rollNo: "", branch: BRANCHES[0], batch: "", semester: 1, password: "" };

export default function StudentsTab() {
  const [list, setList] = useState([]);
  const [classes, setClasses] = useState([]);
  const [filter, setFilter] = useState({ branch: "", semester: "", q: "" });
  const [mode, setMode] = useState(null); // null | "add" | "import"
  const [form, setForm] = useState(empty);
  const [sel, setSel] = useState([]);
  const [edit, setEdit] = useState(null);
  const [moveTo, setMoveTo] = useState(2);
  const [msg, setMsg] = useState("");

  const load = () => {
    api.get("/admin/users", { params: { role: "student", ...filter } })
      .then((r) => { setList(r.data); setSel([]); })
      .catch((e) => setMsg(errMsg(e)));
    api.get("/admin/stats").then((r) => setClasses(r.data.classes || []));
  };
  useEffect(() => { load(); }, [filter]);

  const count = (sem) =>
    classes.filter((c) => (!filter.branch || c.branch === filter.branch) && (sem === "" || c.semester === sem)).reduce((a, c) => a + c.count, 0);

  const add = async (e) => {
    e.preventDefault();
    setMsg("");
    try {
      await api.post("/admin/users", { ...form, role: "student" });
      setForm({ ...empty, branch: form.branch, batch: form.batch, semester: form.semester });
      setMsg(`${form.name} added. Form is ready for the next student.`);
      load();
    } catch (err) { setMsg(errMsg(err)); }
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/admin/users/${edit._id}`, {
        name: edit.name, email: edit.email, rollNo: edit.rollNo, branch: edit.branch,
        batch: edit.batch, semester: Number(edit.semester), active: edit.active,
      });
      setEdit(null);
      setMsg("Student updated");
      load();
    } catch (err) { setMsg(errMsg(err)); }
  };

  const resetPw = async () => {
    if (!confirm("Reset this student's password to their roll no?")) return;
    try { setMsg((await api.post(`/admin/users/${edit._id}/reset-password`, {})).data.message); }
    catch (err) { setMsg(errMsg(err)); }
  };

  const removeOne = async (s) => {
    if (!confirm(`Delete ${s.name} and all their attendance?`)) return;
    await api.delete(`/admin/users/${s._id}`);
    load();
  };

  const moveSelected = async () => {
    try {
      setMsg((await api.post("/admin/students/bulk-update", { ids: sel, semester: moveTo })).data.message);
      load();
    } catch (err) { setMsg(errMsg(err)); }
  };

  const deleteSelected = async () => {
    if (!confirm(`Delete ${sel.length} selected students and their attendance? This cannot be undone.`)) return;
    try {
      setMsg((await api.post("/admin/students/bulk-delete", { ids: sel })).data.message);
      load();
    } catch (err) { setMsg(errMsg(err)); }
  };

  const toggle = (id) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const allSelected = list.length > 0 && sel.length === list.length;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setE = (k) => (e) => setEdit({ ...edit, [k]: e.target.value });

  return (
    <div>
      <div className="row">
        <button onClick={() => setMode(mode === "add" ? null : "add")}>+ Add one student</button>
        <button onClick={() => setMode(mode === "import" ? null : "import")}>Upload Excel (many students)</button>
        <button className="btn-outline" onClick={() => downloadFile("/admin/students/export", filter, "students.xlsx")}>
          Download list (Excel)
        </button>
      </div>

      {mode === "add" && (
        <form className="panel row" onSubmit={add}>
          <input placeholder="Name" required value={form.name} onChange={set("name")} />
          <input type="email" placeholder="Email" required value={form.email} onChange={set("email")} />
          <input placeholder="Roll no" required value={form.rollNo} onChange={set("rollNo")} />
          <select value={form.branch} onChange={set("branch")}>{BRANCHES.map((b) => <option key={b}>{b}</option>)}</select>
          <input placeholder="Batch (2k25-29)" required value={form.batch} onChange={set("batch")} />
          <select value={form.semester} onChange={set("semester")}>{SEMESTERS.map((s) => <option key={s} value={s}>Sem {s}</option>)}</select>
          <input placeholder="Password (blank = roll no)" value={form.password} onChange={set("password")} />
          <button>Save student</button>
        </form>
      )}
      {mode === "import" && <ImportStudents onDone={load} />}
      {msg && <p className="msg">{msg}</p>}

      <h3>Students by semester</h3>
      <div className="row">
        <select value={filter.branch} onChange={(e) => setFilter({ ...filter, branch: e.target.value })}>
          <option value="">All branches</option>{BRANCHES.map((b) => <option key={b}>{b}</option>)}
        </select>
        <input placeholder="Search name / roll / email" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
      </div>
      <div className="chips">
        <button className={filter.semester === "" ? "chip active" : "chip"} onClick={() => setFilter({ ...filter, semester: "" })}>
          All ({count("")})
        </button>
        {SEMESTERS.map((s) => (
          <button key={s} className={filter.semester === s ? "chip active" : "chip"} onClick={() => setFilter({ ...filter, semester: s })}>
            Sem {s} ({count(s)})
          </button>
        ))}
      </div>

      {sel.length > 0 && (
        <div className="bulkbar">
          <b>{sel.length} selected</b>
          <select value={moveTo} onChange={(e) => setMoveTo(Number(e.target.value))}>
            {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
          </select>
          <button onClick={moveSelected}>Move to semester</button>
          <button className="btn-danger" onClick={deleteSelected}>Delete selected</button>
          <button className="btn-outline" onClick={() => setSel([])}>Clear</button>
        </div>
      )}

      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th><input type="checkbox" checked={allSelected} onChange={() => setSel(allSelected ? [] : list.map((s) => s._id))} /></th>
              <th>Roll</th><th>Name</th><th>Email</th><th>Branch</th><th>Batch</th><th>Sem</th><th></th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s._id}>
                <td><input type="checkbox" checked={sel.includes(s._id)} onChange={() => toggle(s._id)} /></td>
                <td>{s.rollNo}</td><td>{s.name}{!s.active && <small className="low"> (inactive)</small>}</td>
                <td>{s.email}</td><td>{s.branch}</td><td>{s.batch}</td><td>{s.semester}</td>
                <td className="actions">
                  <button className="btn-outline" onClick={() => setEdit({ ...s })}>Edit</button>
                  <button className="btn-danger" onClick={() => removeOne(s)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <p className="muted pad">No students found. Use the buttons above to add some.</p>}
      </div>

      {edit && (
        <Modal title={`Edit ${edit.name}`} onClose={() => setEdit(null)}>
          <form className="stack" onSubmit={saveEdit}>
            <input placeholder="Name" required value={edit.name} onChange={setE("name")} />
            <input type="email" placeholder="Email" required value={edit.email} onChange={setE("email")} />
            <input placeholder="Roll no" required value={edit.rollNo} onChange={setE("rollNo")} />
            <select value={edit.branch} onChange={setE("branch")}>{BRANCHES.map((b) => <option key={b}>{b}</option>)}</select>
            <input placeholder="Batch" required value={edit.batch} onChange={setE("batch")} />
            <select value={edit.semester} onChange={setE("semester")}>{SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}</select>
            <label><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Active (can login)</label>
            <button>Save changes</button>
            <button type="button" className="btn-outline" onClick={resetPw}>Reset password to roll no</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
