import { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, ShieldPlus, UserMinus, Users } from "lucide-react";
import api from "../../api/axios";
import { BRANCHES, errMsg } from "../../utils/constants";
import { Button } from "../ui/Button";
import { FormField, Input, Select } from "../ui/Input";
import { Alert } from "../ui/Alert";
import { EmptyState, StatusBadge } from "../ui/primitives";
import { HodHandoverPanel } from "../staff/StaffLifecyclePanels";

const empty = { name: "", email: "", departmentCode: BRANCHES[0], password: "" };
const emptyAdmin = { name: "", email: "", password: "" };

export default function HodsTab() {
  const [subView, setSubView] = useState("accounts");
  const [hods, setHods] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [depts, setDepts] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [showAddAdmin, setShowAddAdmin] = useState(false);
  const [form, setForm] = useState(empty);
  const [adminForm, setAdminForm] = useState(emptyAdmin);
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api
      .get("/campus/admin/users", { params: { role: "hod" } })
      .then((r) => setHods(r.data || []))
      .catch((e) => {
        setTone("danger");
        setMsg(errMsg(e));
      });
    api
      .get("/campus/admin/users", { params: { role: "college_admin" } })
      .then((r) => setAdmins(r.data || []))
      .catch(() => {});
    api
      .get("/campus/admin/departments")
      .then((r) => setDepts(r.data || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const deptOptions = depts.length ? depts.map((d) => d.code) : BRANCHES;

  const createHod = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.post("/campus/admin/users", {
        ...form,
        role: "hod",
      });
      setForm({ ...empty, departmentCode: form.departmentCode });
      setShowAdd(false);
      setTone("success");
      setMsg(
        data.activationCode
          ? `HOD account created for ${data.name}! One-time activation code (shown once): ${data.activationCode}`
          : `HOD account created for ${data.name} (${form.departmentCode}).`
      );
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const createAdmin = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.post("/users", {
        name: adminForm.name.trim(),
        email: adminForm.email.trim(),
        password: adminForm.password,
        role: "college_admin",
      });
      setAdminForm(emptyAdmin);
      setShowAddAdmin(false);
      setTone("success");
      setMsg(`College Admin account created for ${data?.data?.name || adminForm.name}. Ask them to enable 2FA in Security Settings.`);
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const resetPw = async (u) => {
    if (!confirm(`Generate a random temporary password for ${u.name}?`)) return;
    try {
      const { data } = await api.post(`/campus/admin/users/${u._id}/reset-password`, {});
      setTone("info");
      setMsg(data.message);
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    }
  };

  const deactivate = async (u) => {
    if (!confirm(`Deactivate ${u.role === "college_admin" ? "College Admin" : "HOD"} account for ${u.name}? History and audit logs remain safe.`)) return;
    try {
      await api.delete(`/campus/admin/users/${u._id}`);
      setTone("success");
      setMsg(`${u.name} deactivated.`);
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubView("accounts")}
          className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${subView === "accounts" ? "bg-primary text-primary-fg border-primary" : "bg-surface text-fg-secondary border-border hover:bg-surface-hover"}`}
        >
          HOD &amp; Admin Accounts
        </button>
        <button
          type="button"
          onClick={() => setSubView("handover")}
          className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${subView === "handover" ? "bg-primary text-primary-fg border-primary" : "bg-surface text-fg-secondary border-border hover:bg-surface-hover"}`}
        >
          Handover &amp; Acting HOD History
        </button>
      </div>

      {subView === "handover" ? (
        <HodHandoverPanel onDone={load} />
      ) : (
        <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="m-0 text-sm text-fg-muted">
            Assign or replace Department Heads and add backup College Admins. Each HOD manages students, teachers, subjects, timetable, and approvals for their own department only.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setShowAddAdmin((v) => !v);
              setShowAdd(false);
            }}
          >
            <ShieldPlus className="h-4 w-4" aria-hidden="true" />
            Add College Admin
          </Button>
          <Button
            onClick={() => {
              setShowAdd((v) => !v);
              setShowAddAdmin(false);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add HOD
          </Button>
        </div>
      </div>

      {showAddAdmin && (
        <form onSubmit={createAdmin} className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
          <div>
            <h3 className="m-0 text-base font-semibold text-fg">Add College Admin</h3>
            <p className="m-0 mt-1 text-sm text-fg-muted">
              Keep at least two admins for resilience. The last active admin can never be deactivated.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Full Name" htmlFor="admin-name" required>
              <Input id="admin-name" placeholder="e.g. Vice Principal" required value={adminForm.name} onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })} />
            </FormField>
            <FormField label="Email Address" htmlFor="admin-email" required>
              <Input id="admin-email" type="email" placeholder="admin2@college.edu" required value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} />
            </FormField>
            <FormField label="Initial Password" htmlFor="admin-pw" required hint="Minimum 8 characters">
              <Input id="admin-pw" type="password" minLength={8} placeholder="Min 8 characters" required value={adminForm.password} onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setShowAddAdmin(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>Create Admin</Button>
          </div>
        </form>
      )}

      {showAdd && (
        <form onSubmit={createHod} className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
          <div>
            <h3 className="m-0 text-base font-semibold text-fg">Create Department Head (HOD)</h3>
            <p className="m-0 mt-1 text-sm text-fg-muted">
              Leave password blank to generate a one-time activation code.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <FormField label="Full Name" htmlFor="hod-name" required>
              <Input id="hod-name" placeholder="e.g. Dr. Rajesh Verma" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </FormField>
            <FormField label="Email Address" htmlFor="hod-email" required>
              <Input id="hod-email" type="email" placeholder="you@gmail.com" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </FormField>
            <FormField label="Department" htmlFor="hod-dept" required>
              <Select id="hod-dept" value={form.departmentCode} onChange={(e) => setForm({ ...form, departmentCode: e.target.value })}>
                {deptOptions.map((code) => <option key={code} value={code}>{code}</option>)}
              </Select>
            </FormField>
            <FormField label="Password (optional)" htmlFor="hod-pw" hint="Blank = activation code">
              <Input id="hod-pw" type="password" minLength={8} placeholder="Optional (min 8)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>Create HOD</Button>
          </div>
        </form>
      )}

      {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
        <h3 className="m-0 text-base font-semibold text-fg">
          Department Heads (HODs)
          <span className="ml-2 text-xs font-medium text-fg-muted tabular-nums">({hods.length})</span>
        </h3>

        {hods.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No HODs assigned yet"
            description="Create an HOD for each department so they can manage students, teachers, subjects, and timetables."
          />
        ) : (
          <>
          {/* Phone list rows */}
          <div className="flex flex-col gap-2.5 md:hidden">
            {hods.map((h) => (
              <div key={h._id} className="rounded-lg border border-border bg-surface-subtle p-3.5 flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-fg truncate">{h.name}</div>
                    <div className="text-xs text-fg-muted truncate">{h.email}</div>
                    <div className="mt-1.5"><StatusBadge label={h.department || h.branch || "-"} tone="default" /></div>
                  </div>
                  <StatusBadge
                    label={h.status || (h.active ? "active" : "suspended")}
                    tone={h.status === "invited" || h.status === "pending" ? "warning" : h.active ? "success" : "danger"}
                  />
                </div>
                <div className="flex gap-2 pt-2 border-t border-border">
                  <Button type="button" variant="outline" size="sm" className="min-h-[40px] flex-1" onClick={() => resetPw(h)}>
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    Temp password
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="min-h-[40px]" onClick={() => deactivate(h)} aria-label={`Deactivate ${h.name}`}>
                    <UserMinus className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                  </Button>
                </div>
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
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {hods.map((h) => (
                  <tr key={h._id}>
                    <td className="font-medium text-fg">{h.name}</td>
                    <td className="text-fg-secondary">{h.email}</td>
                    <td><StatusBadge label={h.department || h.branch || "-"} tone="default" /></td>
                    <td>
                      <StatusBadge
                        label={h.status || (h.active ? "active" : "suspended")}
                        tone={h.status === "invited" || h.status === "pending" ? "warning" : h.active ? "success" : "danger"}
                      />
                    </td>
                    <td>
                      <div className="flex justify-end gap-1.5">
                        <Button type="button" variant="outline" size="sm" onClick={() => resetPw(h)}>
                          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                          Temp password
                        </Button>
                        <Button type="button" variant="ghost" size="sm" onClick={() => deactivate(h)} aria-label={`Deactivate ${h.name}`}>
                          <UserMinus className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {admins.length > 0 && (
        <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
          <h3 className="m-0 text-base font-semibold text-fg">
            College Admins
            <span className="ml-2 text-xs font-medium text-fg-muted tabular-nums">({admins.length})</span>
          </h3>
          <div className="scroll rounded-lg border border-border">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {admins.map((a) => (
                  <tr key={a._id}>
                    <td className="font-medium text-fg">{a.name}</td>
                    <td className="text-fg-secondary">{a.email}</td>
                    <td>
                      <StatusBadge
                        label={a.status || (a.active ? "active" : "suspended")}
                        tone={a.active ? "success" : "danger"}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
