import { useEffect, useState } from "react";
import { Building2, Save, UserPlus } from "lucide-react";
import { createStaffUserSchema, updateCollegeSchema } from "@attendance/shared";
import api from "../../api/axios";
import { useCollege } from "../../context/CollegeContext";
import { errMsg } from "../../utils/constants";
import { useToast } from "../ui/Toast";
import { Button } from "../ui/Button";
import { FormField, Input, Select } from "../ui/Input";

export function CollegeSettingsPanel({ showStaffCreate = true }) {
  const { refreshCollege } = useCollege();
  const { showToast } = useToast();
  const [form, setForm] = useState({
    name: "",
    code: "",
    city: "",
    logoUrl: "",
    minAttendancePct: 75,
    editWindowDays: 3,
    periodsPerDay: 8,
    idleTimeoutMinutes: 60,
    recycleBinRetentionDays: 30,
    totpRequiredForAdmins: false,
    alumniAccessDays: 180,
    rolloverUndoWindowHours: 72,
    alertThresholds: "80, 75",
    pauseAttendanceOnExams: true,
  });
  const [staff, setStaff] = useState({
    name: "",
    email: "",
    password: "",
    role: "hod",
    departmentCode: "CSE",
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get("/colleges/me")
      .then((r) => {
        const c = r.data.data;
        if (!c) return;
        setForm({
          name: c.name || "",
          code: c.code || "",
          city: c.city || "",
          logoUrl: c.logoUrl || "",
          minAttendancePct: c.settings?.minAttendancePct ?? 75,
          editWindowDays: c.settings?.editWindowDays ?? 3,
          periodsPerDay: c.settings?.periodsPerDay ?? 8,
          idleTimeoutMinutes: c.settings?.idleTimeoutMinutes ?? 60,
          recycleBinRetentionDays: c.settings?.recycleBinRetentionDays ?? 30,
          totpRequiredForAdmins: Boolean(c.settings?.totpRequiredForAdmins),
          alumniAccessDays: c.settings?.alumniAccessDays ?? 180,
          rolloverUndoWindowHours: c.settings?.rolloverUndoWindowHours ?? 72,
          alertThresholds: Array.isArray(c.settings?.alertThresholds) ? c.settings.alertThresholds.join(", ") : "80, 75",
          pauseAttendanceOnExams: c.settings?.pauseAttendanceOnExams !== false,
        });
      })
      .catch((e) => showToast(errMsg(e), "error"));
  }, [showToast]);

  const saveSettings = async (e) => {
    e.preventDefault();
    const payload = {
      name: form.name,
      code: form.code,
      city: form.city,
      logoUrl: form.logoUrl,
      settings: {
        minAttendancePct: Number(form.minAttendancePct),
        editWindowDays: Number(form.editWindowDays),
        periodsPerDay: Number(form.periodsPerDay),
        idleTimeoutMinutes: Number(form.idleTimeoutMinutes),
        recycleBinRetentionDays: Number(form.recycleBinRetentionDays),
        totpRequiredForAdmins: Boolean(form.totpRequiredForAdmins),
        alumniAccessDays: Number(form.alumniAccessDays),
        rolloverUndoWindowHours: Number(form.rolloverUndoWindowHours),
        alertThresholds: String(form.alertThresholds || "80, 75")
          .split(",")
          .map((x) => Number(x.trim()))
          .filter((n) => Number.isFinite(n) && n >= 1 && n <= 100),
        pauseAttendanceOnExams: Boolean(form.pauseAttendanceOnExams),
      },
    };
    const parsed = updateCollegeSchema.safeParse(payload);
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || "Invalid college settings", "error");
      return;
    }
    setBusy(true);
    try {
      await api.patch("/colleges/me/settings", parsed.data);
      await refreshCollege();
      showToast("College settings saved", "success");
    } catch (err) {
      showToast(errMsg(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const createStaff = async (e) => {
    e.preventDefault();
    const payload = {
      ...staff,
      departmentCode: staff.role === "college_admin" ? undefined : staff.departmentCode,
    };
    const parsed = createStaffUserSchema.safeParse(payload);
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || "Invalid user details", "error");
      return;
    }
    setBusy(true);
    try {
      await api.post("/users", parsed.data);
      showToast(`${staff.role.replace("_", " ")} account created`, "success");
      setStaff({ name: "", email: "", password: "", role: staff.role, departmentCode: staff.departmentCode });
    } catch (err) {
      showToast(errMsg(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={saveSettings} className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-5">
        <div>
          <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
            College Profile &amp; Attendance Rules
          </h3>
          <p className="m-0 mt-1 text-sm text-fg-muted">
            Branding, attendance threshold, edit window, and daily schedule defaults.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <FormField label="College Full Name" htmlFor="col-name" required className="md:col-span-2">
            <Input
              id="col-name"
              placeholder="College full name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </FormField>
          <FormField label="Short Code" htmlFor="col-code" required>
            <Input
              id="col-code"
              placeholder="e.g. ABCIT"
              required
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            />
          </FormField>
          <FormField label="City" htmlFor="col-city" required>
            <Input
              id="col-city"
              placeholder="City"
              required
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </FormField>
        </div>

        <FormField label="Logo URL" htmlFor="col-logo" hint="Optional — http(s)://... or /college-logo.jpg">
          <Input
            id="col-logo"
            placeholder="/college-logo.jpg"
            value={form.logoUrl}
            onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
          />
        </FormField>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg border border-border bg-surface-subtle p-4">
          <FormField label="Minimum Attendance %" htmlFor="min-att" hint="Default: 75%">
            <Input
              id="min-att"
              type="number"
              min={1}
              max={100}
              value={form.minAttendancePct}
              onChange={(e) => setForm({ ...form, minAttendancePct: e.target.value })}
            />
          </FormField>
          <FormField label="Edit Window (days)" htmlFor="edit-win" hint="After this, HOD approval required">
            <Input
              id="edit-win"
              type="number"
              min={0}
              max={30}
              value={form.editWindowDays}
              onChange={(e) => setForm({ ...form, editWindowDays: e.target.value })}
            />
          </FormField>
          <FormField label="Periods per Day" htmlFor="periods-day" hint="Default: 8 periods">
            <Input
              id="periods-day"
              type="number"
              min={1}
              max={12}
              value={form.periodsPerDay}
              onChange={(e) => setForm({ ...form, periodsPerDay: e.target.value })}
            />
          </FormField>
          <FormField label="Idle Session Timeout (min)" htmlFor="idle-min" hint="0 disables timeout (default 60)">
            <Input
              id="idle-min"
              type="number"
              min={0}
              max={1440}
              value={form.idleTimeoutMinutes}
              onChange={(e) => setForm({ ...form, idleTimeoutMinutes: e.target.value })}
            />
          </FormField>
          <FormField label="Recycle Bin Retention (days)" htmlFor="rb-days" hint="Default: 30 days">
            <Input
              id="rb-days"
              type="number"
              min={1}
              max={365}
              value={form.recycleBinRetentionDays}
              onChange={(e) => setForm({ ...form, recycleBinRetentionDays: e.target.value })}
            />
          </FormField>
          <FormField label="Alumni Read-Only Days" htmlFor="al-days" hint="After graduation (default 180)">
            <Input
              id="al-days"
              type="number"
              min={0}
              max={3650}
              value={form.alumniAccessDays}
              onChange={(e) => setForm({ ...form, alumniAccessDays: e.target.value })}
            />
          </FormField>
          <FormField label="Rollover Undo Window (hrs)" htmlFor="ru-hrs" hint="Default: 72 hours">
            <Input
              id="ru-hrs"
              type="number"
              min={1}
              max={720}
              value={form.rolloverUndoWindowHours}
              onChange={(e) => setForm({ ...form, rolloverUndoWindowHours: e.target.value })}
            />
          </FormField>
          <FormField label="Alert Thresholds (%)" htmlFor="alert-thr" hint="Comma-separated, e.g. 80, 75">
            <Input
              id="alert-thr"
              placeholder="80, 75"
              value={form.alertThresholds}
              onChange={(e) => setForm({ ...form, alertThresholds: e.target.value })}
            />
          </FormField>
          <label className="inline-flex items-center gap-2 text-sm text-fg-secondary cursor-pointer self-end pb-2">
            <input
              type="checkbox"
              checked={Boolean(form.pauseAttendanceOnExams)}
              onChange={(e) => setForm({ ...form, pauseAttendanceOnExams: e.target.checked })}
            />
            Pause attendance on exam days
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-fg-secondary cursor-pointer self-end pb-2">
            <input
              type="checkbox"
              checked={Boolean(form.totpRequiredForAdmins)}
              onChange={(e) => setForm({ ...form, totpRequiredForAdmins: e.target.checked })}
            />
            Recommend 2FA for Admin &amp; HOD
          </label>
        </div>

        <div className="flex justify-end">
          <Button type="submit" loading={busy}>
            <Save className="h-4 w-4" aria-hidden="true" />
            Save college settings
          </Button>
        </div>
      </form>

      {showStaffCreate && (
        <form onSubmit={createStaff} className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
          <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-primary" aria-hidden="true" />
            Create Admin / HOD / Teacher
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <FormField label="Role" htmlFor="stf-role">
              <Select id="stf-role" value={staff.role} onChange={(e) => setStaff({ ...staff, role: e.target.value })}>
                <option value="college_admin">College Admin</option>
                <option value="hod">HOD</option>
                <option value="teacher">Teacher</option>
              </Select>
            </FormField>
            <FormField label="Full Name" htmlFor="stf-name" required>
              <Input id="stf-name" placeholder="Full name" required value={staff.name} onChange={(e) => setStaff({ ...staff, name: e.target.value })} />
            </FormField>
            <FormField label="Email" htmlFor="stf-email" required>
              <Input id="stf-email" type="email" placeholder="you@gmail.com" required value={staff.email} onChange={(e) => setStaff({ ...staff, email: e.target.value })} />
            </FormField>
            <FormField label="Password" htmlFor="stf-pw" required>
              <Input id="stf-pw" type="password" placeholder="Min 6 chars" required minLength={6} value={staff.password} onChange={(e) => setStaff({ ...staff, password: e.target.value })} />
            </FormField>
            {staff.role !== "college_admin" && (
              <FormField label="Dept Code" htmlFor="stf-dept">
                <Input id="stf-dept" placeholder="CSE" value={staff.departmentCode} onChange={(e) => setStaff({ ...staff, departmentCode: e.target.value.toUpperCase() })} />
              </FormField>
            )}
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={busy}>Create user</Button>
          </div>
        </form>
      )}
    </div>
  );
}
