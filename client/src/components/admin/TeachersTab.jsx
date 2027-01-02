import { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, Upload, UserMinus, UserSquare2 } from "lucide-react";
import api from "../../api/axios";
import { errMsg } from "../../utils/constants";
import ImportTeachers from "../hod/ImportTeachers";
import { SwapsAndSubstitutesPanel, TeacherReassignPanel } from "../staff/StaffLifecyclePanels";
import { Button } from "../ui/Button";
import { FormField, Input } from "../ui/Input";
import { Alert } from "../ui/Alert";
import { EmptyState, StatusBadge } from "../ui/primitives";

const empty = { name: "", email: "", password: "" };

export default function TeachersTab({ deptCode = "", readOnly = false }) {
  const [list, setList] = useState([]);
  const [form, setForm] = useState(empty);
  const [subView, setSubView] = useState("faculty"); // faculty | reassign | swaps
  const [mode, setMode] = useState(null); // null | "add" | "import"
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api
      .get("/campus/admin/users", { params: { role: "teacher", ...(deptCode ? { branch: deptCode } : {}) } })
      .then((r) => setList(r.data))
      .catch((err) => {
        setTone("danger");
        setMsg(errMsg(err));
      });
  }, [deptCode]);

  useEffect(() => {
    load();
  }, [load]);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.post("/campus/admin/users", {
        ...form,
        department: deptCode || undefined,
        role: "teacher",
      });
      setForm(empty);
      setTone("success");
      setMsg(
        data.activationCode
          ? `${form.name} added! One-time activation code (shown once): ${data.activationCode}`
          : `${form.name} added to ${deptCode || "department"}.`
      );
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const resetPw = async (t) => {
    if (!confirm(`Generate a random temporary password for ${t.name}?`)) return;
    try {
      const { data } = await api.post(`/campus/admin/users/${t._id}/reset-password`, {});
      setTone("info");
      setMsg(data.message);
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    }
  };

  const remove = async (t) => {
    if (!confirm(`Deactivate ${t.name}? Their subjects will become unassigned, and past attendance stays safe.`)) return;
    try {
      await api.delete(`/campus/admin/users/${t._id}`);
      setTone("success");
      setMsg(`${t.name} deactivated.`);
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          {[
            ["faculty", "Faculty Directory"],
            ["reassign", "Reassign / Offboard"],
            ["swaps", "Swaps & Substitutes"],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubView(id)}
              className={`min-h-[40px] rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${subView === id ? "bg-sidebar text-white border-sidebar" : "bg-surface text-fg-secondary border-border hover:bg-surface-hover"}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {subView === "reassign" ? (
        <TeacherReassignPanel deptCode={deptCode} onDone={load} />
      ) : subView === "swaps" ? (
        <SwapsAndSubstitutesPanel />
      ) : (
        <>
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant={mode === "add" ? "primary" : "outline"} onClick={() => setMode(mode === "add" ? null : "add")}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add teacher
          </Button>
          <Button variant={mode === "import" ? "primary" : "outline"} onClick={() => setMode(mode === "import" ? null : "import")}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload Excel (many teachers)
          </Button>
        </div>
      )}

      {!readOnly && mode === "add" && (
        <form onSubmit={add} className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
          <div>
            <h3 className="m-0 text-base font-semibold text-fg">Add new {deptCode ? `${deptCode} ` : ""}teacher</h3>
            <p className="m-0 mt-1 text-sm text-fg-muted">
              Leave password blank to issue a secure one-time activation code.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Full Name" htmlFor="tch-name" required>
              <Input id="tch-name" placeholder="e.g. Prof. Amit Sharma" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </FormField>
            <FormField label="Email Address" htmlFor="tch-email" required>
              <Input id="tch-email" type="email" placeholder="you@gmail.com" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </FormField>
            <FormField label="Password (optional)" htmlFor="tch-pw" hint="Blank = activation code">
              <Input id="tch-pw" type="password" minLength={8} placeholder="Optional (min 8)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setMode(null)}>Cancel</Button>
            <Button type="submit" loading={busy}>Add teacher</Button>
          </div>
        </form>
      )}

      {!readOnly && mode === "import" && <ImportTeachers onDone={load} />}
      {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
        <h3 className="m-0 text-base font-semibold text-fg">
          {deptCode ? `${deptCode} Faculty` : "Teachers"}
          <span className="ml-2 text-xs font-medium text-fg-muted tabular-nums">({list.length})</span>
        </h3>

        {list.length === 0 ? (
          <EmptyState
            icon={<UserSquare2 className="h-5 w-5" />}
            title="No teachers added yet"
            description="Add a teacher one by one or upload an Excel sheet with all department faculty."
          />
        ) : (
          <>
          {/* Phone list rows */}
          <div className="flex flex-col gap-2.5 md:hidden">
            {list.map((t) => (
              <div key={t._id} className="rounded-lg border border-border bg-surface-subtle p-3.5 flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-fg truncate">{t.name}</div>
                    <div className="text-xs text-fg-muted truncate">{t.email}</div>
                    <div className="mt-1 text-xs text-fg-secondary">{t.department || deptCode || "-"}</div>
                  </div>
                  <StatusBadge
                    label={t.status || (t.active ? "active" : "suspended")}
                    tone={t.status === "invited" || t.status === "pending" ? "warning" : t.active ? "success" : "danger"}
                  />
                </div>
                {!readOnly && (
                  <div className="flex gap-2 pt-2 border-t border-border">
                    <Button type="button" variant="outline" size="sm" className="min-h-[40px] flex-1" onClick={() => resetPw(t)}>
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      Temp password
                    </Button>
                    <Button type="button" variant="outline" size="sm" className="min-h-[40px]" onClick={() => remove(t)} aria-label={`Deactivate ${t.name}`}>
                      <UserMinus className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
          {/* Laptop sticky-header table */}
          <div className="hidden md:block scroll rounded-lg border border-border">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Department</th>
                  <th>Status</th>
                  {!readOnly && <th className="text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {list.map((t) => (
                  <tr key={t._id}>
                    <td className="font-medium text-fg">{t.name}</td>
                    <td className="text-fg-secondary">{t.email}</td>
                    <td>{t.department || deptCode || "-"}</td>
                    <td>
                      <StatusBadge
                        label={t.status || (t.active ? "active" : "suspended")}
                        tone={t.status === "invited" || t.status === "pending" ? "warning" : t.active ? "success" : "danger"}
                      />
                    </td>
                    {!readOnly && (
                      <td>
                        <div className="flex justify-end gap-1.5">
                          <Button type="button" variant="outline" size="sm" onClick={() => resetPw(t)}>
                            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                            Temp password
                          </Button>
                          <Button type="button" variant="ghost" size="sm" onClick={() => remove(t)} aria-label={`Deactivate ${t.name}`}>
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
        </>
      )}
    </div>
  );
}
