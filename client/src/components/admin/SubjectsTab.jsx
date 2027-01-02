import { useCallback, useEffect, useState } from "react";
import { BookOpen, Plus, Trash2 } from "lucide-react";
import api from "../../api/axios";
import { SEMESTERS, errMsg } from "../../utils/constants";
import { Button } from "../ui/Button";
import { FormField, Input, Select } from "../ui/Input";
import { Alert } from "../ui/Alert";
import { EmptyState } from "../ui/primitives";

export default function SubjectsTab({ deptCode = "", readOnly = false }) {
  const [list, setList] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [filter, setFilter] = useState({ branch: deptCode || "", semester: "" });
  const [form, setForm] = useState({ name: "", code: "", branch: deptCode || "", semester: 1, teacher: "" });
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    const params = {};
    const branch = deptCode || filter.branch;
    if (branch) params.branch = branch;
    if (filter.semester) params.semester = filter.semester;
    api
      .get("/campus/admin/subjects", { params })
      .then((r) => setList(r.data))
      .catch((err) => {
        setTone("danger");
        setMsg(errMsg(err));
      });
  }, [deptCode, filter]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api
      .get("/campus/admin/users", { params: { role: "teacher", ...(deptCode ? { branch: deptCode } : {}) } })
      .then((r) => setTeachers(r.data))
      .catch(() => {});
  }, [deptCode]);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      await api.post("/campus/admin/subjects", {
        ...form,
        branch: deptCode || form.branch,
        semester: Number(form.semester),
        teacher: form.teacher || undefined,
      });
      setForm({ ...form, name: "", code: "", teacher: "" });
      setTone("success");
      setMsg("Subject added.");
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const assign = async (id, teacher) => {
    setMsg("");
    try {
      await api.put(`/campus/admin/subjects/${id}`, { teacher });
      setTone("success");
      setMsg("Teacher assignment updated.");
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    }
  };

  const remove = async (s) => {
    if (!confirm(`Delete ${s.code} — ${s.name}? Timetable slots for it will also be removed.`)) return;
    try {
      await api.delete(`/campus/admin/subjects/${s._id}`);
      setTone("success");
      setMsg("Subject removed.");
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {!readOnly && (
        <form onSubmit={add} className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
          <div>
            <h3 className="m-0 text-base font-semibold text-fg">Add subject &amp; assign teacher</h3>
            <p className="m-0 mt-1 text-sm text-fg-muted">
              Create subjects for {deptCode || "your department"} and assign a faculty member right away.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <FormField label="Subject Name" htmlFor="sub-name" required>
              <Input id="sub-name" placeholder="e.g. Data Structures" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </FormField>
            <FormField label="Subject Code" htmlFor="sub-code" required>
              <Input id="sub-code" placeholder={deptCode ? `e.g. ${deptCode}301` : "e.g. CSE301"} required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            </FormField>
            <FormField label="Semester" htmlFor="sub-sem" required>
              <Select id="sub-sem" value={form.semester} onChange={(e) => setForm({ ...form, semester: Number(e.target.value) })}>
                {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
              </Select>
            </FormField>
            <FormField label="Assign Teacher" htmlFor="sub-teacher">
              <Select id="sub-teacher" value={form.teacher} onChange={(e) => setForm({ ...form, teacher: e.target.value })}>
                <option value="">Assign later</option>
                {teachers.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
              </Select>
            </FormField>
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={busy}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add subject
            </Button>
          </div>
        </form>
      )}

      {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="m-0 text-base font-semibold text-fg">
            {deptCode ? `${deptCode} Subjects` : "Subjects"}
            <span className="ml-2 text-xs font-medium text-fg-muted tabular-nums">({list.length})</span>
          </h3>
          <div className="w-40">
            <Select
              aria-label="Filter by semester"
              value={filter.semester}
              onChange={(e) => setFilter({ ...filter, semester: e.target.value })}
            >
              <option value="">All semesters</option>
              {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
            </Select>
          </div>
        </div>

        {list.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-5 w-5" />}
            title="No subjects yet"
            description="Add subjects for your department so teachers can be assigned and timetables built."
          />
        ) : (
          <>
          {/* Phone list rows */}
          <div className="flex flex-col gap-2.5 md:hidden">
            {list.map((s) => (
              <div key={s._id} className="rounded-lg border border-border bg-surface-subtle p-3.5 flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-primary tabular-nums">{s.code}</span>
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-fg-secondary tabular-nums">
                        Sem {s.semester}
                      </span>
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-fg leading-snug">{s.name}</div>
                  </div>
                  {!readOnly && (
                    <Button type="button" variant="ghost" size="sm" className="min-h-[40px] min-w-[40px] p-0 shrink-0" onClick={() => remove(s)} aria-label={`Delete ${s.code}`}>
                      <Trash2 className="h-4 w-4 text-danger" aria-hidden="true" />
                    </Button>
                  )}
                </div>
                {readOnly ? (
                  <div className="text-xs text-fg-secondary">{s.teacher?.name || "Unassigned"}</div>
                ) : (
                  <Select
                    aria-label={`Teacher for ${s.code}`}
                    value={s.teacher?._id || ""}
                    onChange={(e) => assign(s._id, e.target.value)}
                    className="min-h-[44px]"
                  >
                    <option value="">Unassigned</option>
                    {teachers.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                  </Select>
                )}
              </div>
            ))}
          </div>
          {/* Laptop sticky-header table */}
          <div className="hidden md:block scroll rounded-lg border border-border">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Subject Name</th>
                  <th>Sem</th>
                  <th>Assigned Teacher</th>
                  {!readOnly && <th className="text-right">Action</th>}
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s._id}>
                    <td className="font-semibold text-fg tabular-nums">{s.code}</td>
                    <td className="font-medium text-fg">{s.name}</td>
                    <td className="tabular-nums">Sem {s.semester}</td>
                    <td>
                      {readOnly ? (
                        <span>{s.teacher?.name || "Unassigned"}</span>
                      ) : (
                        <Select
                          aria-label={`Teacher for ${s.code}`}
                          value={s.teacher?._id || ""}
                          onChange={(e) => assign(s._id, e.target.value)}
                          className="min-w-[180px]"
                        >
                          <option value="">Unassigned</option>
                          {teachers.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                        </Select>
                      )}
                    </td>
                    {!readOnly && (
                      <td className="text-right">
                        <Button type="button" variant="ghost" size="sm" onClick={() => remove(s)} aria-label={`Delete ${s.code}`}>
                          <Trash2 className="h-4 w-4 text-danger" aria-hidden="true" />
                        </Button>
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
    </div>
  );
}
