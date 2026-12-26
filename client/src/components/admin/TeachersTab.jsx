import { useEffect, useState } from "react";
import api from "../../api/axios";
import { errMsg } from "../../utils/constants";

const empty = { name: "", email: "", department: "", password: "" };

export default function TeachersTab() {
  const [list, setList] = useState([]);
  const [form, setForm] = useState(empty);
  const [msg, setMsg] = useState("");

  const load = () =>
    api
      .get("/admin/users", { params: { role: "teacher" } })
      .then((r) => setList(r.data))
      .catch((err) => setMsg(errMsg(err)));
  useEffect(() => { load(); }, []);

  const add = async (e) => {
    e.preventDefault();
    setMsg("");
    try {
      await api.post("/admin/users", { ...form, role: "teacher" });
      setForm(empty);
      load();
    } catch (err) { setMsg(errMsg(err)); }
  };

  const remove = async (id) => {
    if (!confirm("Delete this teacher? Their subjects will become unassigned.")) return;
    try {
      await api.delete(`/admin/users/${id}`);
      load();
    } catch (err) { setMsg(errMsg(err)); }
  };

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div>
      <h3>Add teacher</h3>
      <form className="row" onSubmit={add}>
        <input placeholder="Name" required value={form.name} onChange={set("name")} />
        <input type="email" placeholder="Email" required value={form.email} onChange={set("email")} />
        <input placeholder="Department" value={form.department} onChange={set("department")} />
        <input placeholder="Password" required minLength={6} value={form.password} onChange={set("password")} />
        <button>Add</button>
      </form>
      {msg && <p className="error">{msg}</p>}

      <h3>Teachers ({list.length})</h3>
      <div className="scroll">
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Department</th><th></th></tr></thead>
          <tbody>
            {list.map((t) => (
              <tr key={t._id}>
                <td>{t.name}</td><td>{t.email}</td><td>{t.department}</td>
                <td><button className="btn-danger" onClick={() => remove(t._id)}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
