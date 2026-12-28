import { useCallback, useEffect, useState } from "react";
import { Download, KeyRound, Pencil, Plus, Search, Upload, UserMinus, Users } from "lucide-react";
import api from "../../api/axios";
import Modal from "../Modal";
import ImportStudents from "./ImportStudents";
import { StudentLifecycleModal } from "../lifecycle/LifecyclePanels";
import { BATCHES, SEMESTERS, errMsg } from "../../utils/constants";
import { downloadFile } from "../../utils/download";
import { Button } from "../ui/Button";
import { FormField, Input, Select } from "../ui/Input";
import { Alert } from "../ui/Alert";
import { Avatar } from "../ui/Avatar";
import { EmptyState, StatusBadge } from "../ui/primitives";

const emptyFor = (branch) => ({
  name: "",
  email: "",
  rollNo: "",
  branch: branch || "",
  batch: "",
  semester: 1,
  password: "",
});

export default function StudentsTab({ deptCode = "", readOnly = false }) {
  const [list, setList] = useState([]);
  const [classes, setClasses] = useState([]);
  const [filter, setFilter] = useState({ branch: deptCode || "", semester: "", q: "" });
  const [mode, setMode] = useState(null); // null | "add" | "import"
  const [form, setForm] = useState(() => emptyFor(deptCode));
  const [sel, setSel] = useState([]);
  const [edit, setEdit] = useState(null);
  const [lifecycleStudent, setLifecycleStudent] = useState(null);
  const [moveTo, setMoveTo] = useState(2);
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");
  const [busy, setBusy] = useState(false);

  const effectiveBranch = deptCode || filter.branch;

  const load = useCallback(() => {
    const params = { role: "student" };
    const branch = deptCode || filter.branch;
    if (branch) params.branch = branch;
    if (filter.semester) params.semester = filter.semester;
    if (filter.q) params.q = filter.q;
    api
      .get("/campus/admin/users", { params })
      .then((r) => {
        setList(r.data);
        setSel([]);
      })
      .catch((e) => {
        setTone("danger");
        setMsg(errMsg(e));
      });
    api.get("/campus/admin/stats").then((r) => setClasses(r.data.classes || [])).catch(() => {});
  }, [deptCode, filter]);

  useEffect(() => {
    load();
  }, [load]);

  const count = (sem) =>
    classes
      .filter((c) => (!effectiveBranch || c.branch === effectiveBranch) && (sem === "" || c.semester === sem))
      .reduce((a, c) => a + c.count, 0);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const payload = { ...form, branch: deptCode || form.branch, role: "student" };
      const { data } = await api.post("/campus/admin/users", payload);
      setForm({ ...emptyFor(deptCode || form.branch), batch: form.batch, semester: form.semester });
      setTone("success");
      setMsg(
        data.activationCode
          ? `${form.name} added! One-time activation code (shown once): ${data.activationCode}`
          : `${form.name} added successfully.`
      );
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.put(`/campus/admin/users/${edit._id}`, {
        name: edit.name,
        email: edit.email,
        rollNo: edit.rollNo,
        branch: deptCode || edit.branch,
        batch: edit.batch,
        semester: Number(edit.semester),
        active: edit.active,
      });
      setEdit(null);
      setTone("success");
      setMsg("Student updated.");
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const resetPw = async () => {
    if (!confirm("Generate a new random temporary password for this student? (Forces change at next login)")) return;
    try {
      const { data } = await api.post(`/campus/admin/users/${edit._id}/reset-password`, {});
      setTone("info");
      setMsg(data.message);
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    }
  };

  const removeOne = async (s) => {
    if (!confirm(`Deactivate ${s.name}? Attendance history will be preserved.`)) return;
    try {
      await api.delete(`/campus/admin/users/${s._id}`);
      setTone("success");
      setMsg(`${s.name} deactivated (attendance history preserved).`);
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    }
  };

  const moveSelected = async () => {
    try {
      const { data } = await api.post("/campus/admin/students/bulk-update", { ids: sel, semester: moveTo });
      setTone("success");
      setMsg(data.message);
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    }
  };

  const deleteSelected = async () => {
    if (!confirm(`Deactivate ${sel.length} selected students? Attendance history will be preserved.`)) return;
    try {
      const { data } = await api.post("/campus/admin/students/bulk-delete", { ids: sel });
      setTone("success");
      setMsg(data.message);
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    }
  };

  const toggle = (id) => setSel((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const allSelected = list.length > 0 && sel.length === list.length;

  return (
    <div className="flex flex-col gap-5">
      {/* Toolbar card */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && (
            <>
              <Button variant={mode === "add" ? "primary" : "outline"} onClick={() => setMode(mode === "add" ? null : "add")}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add student
              </Button>
              <Button variant={mode === "import" ? "primary" : "outline"} onClick={() => setMode(mode === "import" ? null : "import")}>
                <Upload className="h-4 w-4" aria-hidden="true" />
                Upload Excel
              </Button>
            </>
          )}
          
    </div>
        <Button
          variant="outline"
          onClick={() => downloadFile("/campus/admin/students/export", { ...filter, ...(deptCode ? { branch: deptCode } : {}) }, "students.xlsx")}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Export Excel
        </Button>
        
    </div>

      {!readOnly && mode === "add" && (
        <form onSubmit={add} className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
          <div>
            <h3 className="m-0 text-base font-semibold text-fg">Add new {deptCode ? `${deptCode} ` : ""}student</h3>
            <p className="m-0 mt-1 text-sm text-fg-muted">
              Leave password blank to generate a secure one-time activation code.
            </p>
            
    </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <FormField label="Full Name" htmlFor="stu-name" required>
              <Input id="stu-name" placeholder="e.g. Rahul Kumar" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </FormField>
            <FormField label="Email Address" htmlFor="stu-email" required>
              <Input id="stu-email" type="email" placeholder="you@gmail.com" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </FormField>
            <FormField label="Roll Number" htmlFor="stu-roll" required>
              <Input id="stu-roll" placeholder={deptCode ? `e.g. 25${deptCode}001` : "e.g. 25CSE001"} required value={form.rollNo} onChange={(e) => setForm({ ...form, rollNo: e.target.value.toUpperCase() })} />
            </FormField>
            <FormField label="Batch" htmlFor="stu-batch" required>
              <Select id="stu-batch" required value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value })}>
                <option value="">Select batch</option>
                {BATCHES.map((b) => <option key={b} value={b}>{b}</option>)}
              </Select>
            </FormField>
            <FormField label="Semester" htmlFor="stu-sem" required>
              <Select id="stu-sem" value={form.semester} onChange={(e) => setForm({ ...form, semester: Number(e.target.value) })}>
                {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
              </Select>
            </FormField>
            <FormField label="Password (optional)" htmlFor="stu-pw" hint="Blank = activation code">
              <Input id="stu-pw" type="password" placeholder="Optional (min 6)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </FormField>
            
    </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setMode(null)}>Cancel</Button>
            <Button type="submit" loading={busy}>Save student</Button>
            
    </div>
        </form>
      )}

      {!readOnly && mode === "import" && <ImportStudents deptCode={deptCode} onDone={load} />}
      {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

      {/* Semester filter pills & search card */}
      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="m-0 text-base font-semibold text-fg">
              {deptCode ? `${deptCode} Students` : "Students directory"}
              <span className="ml-2 text-xs font-medium text-fg-muted tabular-nums">({list.length})</span>
            </h3>
            
    </div>
          <div className="w-full sm:w-72">
            <Input
              aria-label="Search students"
              placeholder="Search name, roll no, or email..."
              leftIcon={<Search className="h-4 w-4" />}
              value={filter.q}
              onChange={(e) => setFilter({ ...filter, q: e.target.value })}
            />
            
    </div>
          
    </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFilter({ ...filter, semester: "" })}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              filter.semester === ""
                ? "bg-primary text-primary-fg border-primary"
                : "bg-surface text-fg-secondary border-border hover:bg-surface-hover"
            }`}
          >
            All ({count("")})
          </button>
          {SEMESTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter({ ...filter, semester: s })}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors tabular-nums ${
                filter.semester === s
                  ? "bg-primary text-primary-fg border-primary"
                  : "bg-surface text-fg-secondary border-border hover:bg-surface-hover"
              }`}
            >
              Sem {s} ({count(s)})
            </button>
          ))}
          
    </div>

        {!readOnly && sel.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-primary-soft px-4 py-2.5 text-sm">
            <span className="font-semibold text-primary tabular-nums">{sel.length} selected</span>
            <Select value={moveTo} onChange={(e) => setMoveTo(Number(e.target.value))} className="w-32">
              {SEMESTERS.map((s) => <option key={s} value={s}>Sem {s}</option>)}
            </Select>
            <Button type="button" size="sm" onClick={moveSelected}>Move semester</Button>
            <Button type="button" variant="danger" size="sm" onClick={deleteSelected}>
              <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
              Deactivate
            </Button>
            
    </div>
        )}

        {list.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No students found"
            description={filter.q || filter.semester ? "Try clearing your search or semester filter." : "Add a student or upload an Excel sheet to get started."}
          />
        ) : (
          <>
            {/* Mobile clean cards (zero cramped horizontal columns) */}
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {list.map((s) => (
                <div
                  key={s._id}
                  className="rounded-xl border border-border bg-surface-subtle/50 p-4 flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      {!readOnly && (
                        <input
                          type="checkbox"
                          aria-label={`Select ${s.name}`}
                          checked={sel.includes(s._id)}
                          onChange={() => toggle(s._id)}
                        />
                      )}
                      <Avatar name={s.name} size="md" />
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-fg truncate">{s.name}</div>
                        <div className="text-xs text-fg-muted truncate">{s.email || "—"}</div>
                      </div>
                    </div>
                    <StatusBadge
                      label={s.status || (s.active ? "active" : "suspended")}
                      tone={s.status === "invited" || s.status === "pending" ? "warning" : s.active ? "success" : "danger"}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-md border border-border bg-surface px-2.5 py-1.5 min-w-0">
                      <div className="text-[10px] uppercase tracking-wider text-fg-muted">Roll No</div>
                      <div className="font-semibold text-fg tabular-nums truncate">{s.rollNo || "—"}</div>
                    </div>
                    <div className="rounded-md border border-border bg-surface px-2.5 py-1.5 min-w-0">
                      <div className="text-[10px] uppercase tracking-wider text-fg-muted">Batch</div>
                      <div className="font-semibold text-fg tabular-nums truncate">{s.batch || "—"}</div>
                    </div>
                    <div className="rounded-md border border-border bg-surface px-2.5 py-1.5 min-w-0">
                      <div className="text-[10px] uppercase tracking-wider text-fg-muted">Sem</div>
                      <div className="font-semibold text-fg tabular-nums">Sem {s.semester || "—"}</div>
                    </div>
                  </div>
                  {!readOnly && (
                    <div className="flex flex-wrap justify-end gap-1.5 pt-2 border-t border-border">
                      <Button type="button" variant="outline" size="sm" onClick={() => setLifecycleStudent(s)}>
                        Lifecycle
                      </Button>
                      <Button type="button" variant="outline" size="sm" onClick={() => setEdit({ ...s })}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => removeOne(s)} aria-label={`Deactivate ${s.name}`}>
                        <UserMinus className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop table: Student column stacks Avatar + Name + Email cleanly */}
            <div className="hidden md:block scroll !m-0 rounded-lg border border-border">
              <table>
                <thead>
                  <tr>
                    {!readOnly && (
                      <th style={{ width: 40 }}>
                        <input
                          type="checkbox"
                          aria-label="Select all students"
                          checked={allSelected}
                          onChange={(e) => setSel(e.target.checked ? list.map((x) => x._id) : [])}
                        />
                      </th>
                    )}
                    <th>Student</th>
                    <th>Roll No</th>
                    <th>Batch</th>
                    <th>Semester</th>
                    <th>Status</th>
                    {!readOnly && <th className="text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {list.map((s) => (
                    <tr key={s._id}>
                      {!readOnly && (
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Select ${s.name}`}
                            checked={sel.includes(s._id)}
                            onChange={() => toggle(s._id)}
                          />
                        </td>
                      )}
                      <td>
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <Avatar name={s.name} size="md" />
                          <div className="min-w-0">
                            <div className="font-semibold text-fg leading-snug">{s.name}</div>
                            <div className="text-xs text-fg-muted truncate max-w-[240px]">{s.email || "—"}</div>
                          </div>
                        </div>
                      </td>
                      <td className="font-semibold tabular-nums whitespace-nowrap text-fg">{s.rollNo || "—"}</td>
                      <td className="tabular-nums whitespace-nowrap text-fg-secondary">{s.batch || "—"}</td>
                      <td className="tabular-nums whitespace-nowrap">Sem {s.semester || "—"}</td>
                      <td className="whitespace-nowrap">
                        <StatusBadge
                          label={s.status || (s.active ? "active" : "suspended")}
                          tone={s.status === "invited" || s.status === "pending" ? "warning" : s.active ? "success" : "danger"}
                        />
                      </td>
                      {!readOnly && (
                        <td className="whitespace-nowrap">
                          <div className="flex justify-end gap-1.5">
                            <Button type="button" variant="outline" size="sm" onClick={() => setLifecycleStudent(s)}>
                              Lifecycle
                            </Button>
                            <Button type="button" variant="outline" size="sm" onClick={() => setEdit({ ...s })}>
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </Button>
                            <Button type="button" variant="ghost" size="sm" onClick={() => removeOne(s)} aria-label={`Deactivate ${s.name}`}>
                              <UserMinus className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        
    </div>

      {!readOnly && edit && (
        <Modal title={`Edit student — ${edit.name}`} onClose={() => setEdit(null)}>
          <form onSubmit={saveEdit} className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Full Name" htmlFor="ed-stu-name" required>
                <Input id="ed-stu-name" required value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
              </FormField>
              <FormField label="Email" htmlFor="ed-stu-email" required>
                <Input id="ed-stu-email" type="email" required value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
              </FormField>
              <FormField label="Roll No" htmlFor="ed-stu-roll" required>
                <Input id="ed-stu-roll" required value={edit.rollNo || ""} onChange={(e) => setEdit({ ...edit, rollNo: e.target.value.toUpperCase() })} />
              </FormField>
              <FormField label="Batch" htmlFor="ed-stu-batch" required>
                <Select id="ed-stu-batch" required value={edit.batch || ""} onChange={(e) => setEdit({ ...edit, batch: e.target.value })}>
                  <option value="">Select batch</option>
                  {edit.batch && !BATCHES.includes(edit.batch) && (
                    <option value={edit.batch}>{edit.batch}</option>
                  )}
                  {BATCHES.map((b) => <option key={b} value={b}>{b}</option>)}
                </Select>
              </FormField>
              <FormField label="Semester" htmlFor="ed-stu-sem" required>
                <Select id="ed-stu-sem" value={edit.semester || 1} onChange={(e) => setEdit({ ...edit, semester: Number(e.target.value) })}>
                  {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
                </Select>
              </FormField>
              <FormField label="Account Status" htmlFor="ed-stu-active">
                <Select id="ed-stu-active" value={edit.active ? "true" : "false"} onChange={(e) => setEdit({ ...edit, active: e.target.value === "true" })}>
                  <option value="true">Active</option>
                  <option value="false">Suspended</option>
                </Select>
              </FormField>
              
    </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <Button type="button" variant="outline" size="sm" onClick={resetPw}>
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Reset temp password
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
                <Button type="submit" loading={busy}>Save changes</Button>
                
    </div>
              
    </div>
          </form>
        </Modal>
      )}
      
      {!readOnly && lifecycleStudent && (
        <StudentLifecycleModal
          student={lifecycleStudent}
          onClose={() => setLifecycleStudent(null)}
          onDone={load}
        />
      )}
    </div>
  );
}
