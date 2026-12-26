import { useEffect, useState } from "react";
import { createStaffUserSchema, updateCollegeSchema } from "@attendance/shared";
import api from "../../api/axios";
import { useCollege } from "../../context/CollegeContext";
import { errMsg } from "../../utils/constants";
import { useToast } from "../ui/Toast";

export function CollegeSettingsPanel() {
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
    <div className="stack" style={{ gap: 18 }}>
      <form className="panel stack" onSubmit={saveSettings}>
        <h3 style={{ marginTop: 0 }}>College Profile &amp; Attendance Rules</h3>
        <div className="row">
          <input
            style={{ flex: 2, minWidth: 220 }}
            placeholder="College full name"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <input
            style={{ flex: 1, minWidth: 110 }}
            placeholder="Short code"
            required
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
          />
          <input
            style={{ flex: 1, minWidth: 130 }}
            placeholder="City"
            required
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
          />
        </div>
        <input
          placeholder="Logo URL (optional, http(s)://... or /logo.png)"
          value={form.logoUrl}
          onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
        />
        <div className="row">
          <div>
            <label htmlFor="min-att">Min attendance %</label><br />
            <input
              id="min-att"
              type="number"
              min={1}
              max={100}
              value={form.minAttendancePct}
              onChange={(e) => setForm({ ...form, minAttendancePct: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="edit-win">Edit window (days)</label><br />
            <input
              id="edit-win"
              type="number"
              min={0}
              max={30}
              value={form.editWindowDays}
              onChange={(e) => setForm({ ...form, editWindowDays: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="periods-day">Periods per day</label><br />
            <input
              id="periods-day"
              type="number"
              min={1}
              max={12}
              value={form.periodsPerDay}
              onChange={(e) => setForm({ ...form, periodsPerDay: e.target.value })}
            />
          </div>
        </div>
        <div>
          <button type="submit" disabled={busy}>Save college settings</button>
        </div>
      </form>

      <form className="panel stack" onSubmit={createStaff}>
        <h3 style={{ marginTop: 0 }}>Create Admin / HOD / Teacher</h3>
        <div className="row">
          <select value={staff.role} onChange={(e) => setStaff({ ...staff, role: e.target.value })}>
            <option value="college_admin">College Admin</option>
            <option value="hod">HOD</option>
            <option value="teacher">Teacher</option>
          </select>
          <input
            placeholder="Full name"
            required
            value={staff.name}
            onChange={(e) => setStaff({ ...staff, name: e.target.value })}
          />
          <input
            type="email"
            placeholder="Email"
            required
            value={staff.email}
            onChange={(e) => setStaff({ ...staff, email: e.target.value })}
          />
          <input
            type="password"
            placeholder="Password (min 6)"
            required
            minLength={6}
            value={staff.password}
            onChange={(e) => setStaff({ ...staff, password: e.target.value })}
          />
          {staff.role !== "college_admin" && (
            <input
              placeholder="Dept code (e.g. CSE)"
              value={staff.departmentCode}
              onChange={(e) => setStaff({ ...staff, departmentCode: e.target.value.toUpperCase() })}
            />
          )}
          <button type="submit" disabled={busy}>Create user</button>
        </div>
      </form>
    </div>
  );
}
