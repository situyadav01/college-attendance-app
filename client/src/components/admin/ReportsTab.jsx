import { useEffect, useState } from "react";
import { BarChart3, Download, FileText, Mail, Printer, Search } from "lucide-react";
import api from "../../api/axios";
import { BRANCHES, SEMESTERS, MIN_ATTENDANCE, errMsg } from "../../utils/constants";
import { downloadFile } from "../../utils/download";
import { Button } from "../ui/Button";
import { FormField, Input, Select } from "../ui/Input";
import { Alert } from "../ui/Alert";
import { AttendanceBadge } from "../ui/Attendance";
import { EmptyState } from "../ui/primitives";

export default function ReportsTab({ deptCode = "" }) {
  const [branches, setBranches] = useState(deptCode ? [deptCode] : BRANCHES);
  const [cls, setCls] = useState({ branch: deptCode || BRANCHES[0], semester: 1 });
  const [data, setData] = useState(null);
  const [onlyLow, setOnlyLow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mailMonth, setMailMonth] = useState("");
  const [mailBusy, setMailBusy] = useState(false);
  const [mailMsg, setMailMsg] = useState("");
  const [mailTone, setMailTone] = useState("info");
  const [msg, setMsg] = useState("");
  const [compliance, setCompliance] = useState(null);
  const [compBusy, setCompBusy] = useState(false);
  const [regOfferingId, setRegOfferingId] = useState("");
  const [regMonth, setRegMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [offerings, setOfferings] = useState([]);

  useEffect(() => {
    api
      .get("/academics/offerings", { params: { limit: 100 } })
      .then((r) => setOfferings(r.data?.data || []))
      .catch(() => {});
  }, []);

  const loadCompliance = async () => {
    setCompBusy(true);
    setMsg("");
    try {
      const r = await api.get("/reports/compliance", { params: regMonth ? { month: regMonth } : {} });
      setCompliance(r.data?.data || []);
    } catch (e) {
      setMsg(errMsg(e));
    } finally {
      setCompBusy(false);
    }
  };

  useEffect(() => {
    if (deptCode) {
      setBranches([deptCode]);
      setCls((prev) => ({ ...prev, branch: deptCode }));
      return;
    }
    api
      .get("/campus/admin/departments")
      .then((r) => {
        const codes = (r.data || []).map((d) => d.code).filter(Boolean);
        if (codes.length) {
          setBranches(codes);
          setCls((prev) => ({ ...prev, branch: codes.includes(prev.branch) ? prev.branch : codes[0] }));
        }
      })
      .catch(() => {});
  }, [deptCode]);

  const load = async () => {
    setBusy(true);
    setMsg("");
    try {
      const params = { branch: deptCode || cls.branch, semester: cls.semester };
      setData((await api.get("/campus/admin/report", { params })).data);
    } catch (e) {
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const branch = deptCode || cls.branch;
  const students = data
    ? data.students.filter((s) => !onlyLow || (s.held && s.overall < MIN_ATTENDANCE))
    : [];

  const sendDepartmentReport = async () => {
    if (!confirm(`Send monthly attendance report emails to all active ${deptCode} students now?`)) return;
    setMailBusy(true);
    setMailMsg("");
    try {
      const { data: res } = await api.post("/campus/admin/send-report", { month: mailMonth || undefined });
      setMailTone("success");
      setMailMsg(res.message);
    } catch (e) {
      setMailTone("danger");
      setMailMsg(errMsg(e));
    } finally {
      setMailBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {deptCode && (
        <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
                <Mail className="h-4 w-4 text-primary" aria-hidden="true" />
                Send Monthly Report Emails ({deptCode} Students)
              </h3>
              <p className="m-0 mt-1 text-sm text-fg-muted">
                Email each active {deptCode} student their monthly and semester attendance summary. Leave month blank for last month.
              </p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="w-full sm:w-56">
              <FormField label="Month (optional)" htmlFor="hod-mail-month">
                <Input id="hod-mail-month" type="month" value={mailMonth} onChange={(e) => setMailMonth(e.target.value)} />
              </FormField>
            </div>
            <Button type="button" onClick={sendDepartmentReport} loading={mailBusy}>
              <Mail className="h-4 w-4" aria-hidden="true" />
              Send {deptCode} report emails
            </Button>
          </div>
          {mailMsg && <Alert tone={mailTone} onDismiss={() => setMailMsg("")}>{mailMsg}</Alert>}
        </div>
      )}
      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          {!deptCode ? (
            <FormField label="Department / Branch" htmlFor="rep-branch">
              <Select id="rep-branch" value={cls.branch} onChange={(e) => setCls({ ...cls, branch: e.target.value })}>
                {branches.map((b) => <option key={b}>{b}</option>)}
              </Select>
            </FormField>
          ) : (
            <FormField label="Department" htmlFor="rep-dept-fixed">
              <div id="rep-dept-fixed" className="h-10 px-3 rounded-md border border-border bg-surface-subtle flex items-center text-sm font-medium text-fg">
                {deptCode}
              </div>
            </FormField>
          )}
          <FormField label="Semester" htmlFor="rep-sem">
            <Select id="rep-sem" value={cls.semester} onChange={(e) => setCls({ ...cls, semester: Number(e.target.value) })}>
              {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
            </Select>
          </FormField>
          <Button type="button" onClick={load} loading={busy}>
            <Search className="h-4 w-4" aria-hidden="true" />
            Show report
          </Button>
          {data && (
            <Button
              type="button"
              variant="outline"
              onClick={() => downloadFile("/campus/admin/report/export", { branch, semester: cls.semester }, `attendance-${branch}-sem${cls.semester}.xlsx`)}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export Excel
            </Button>
          )}
        </div>

        {data && (
          <label className="inline-flex items-center gap-2 text-sm text-fg-secondary cursor-pointer w-fit">
            <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} />
            Show only students below {MIN_ATTENDANCE}% (defaulters)
          </label>
        )}
      </div>

      {msg && <Alert tone="danger">{msg}</Alert>}

      {/* Official Letterhead Reports & Exports (PDF / Excel / Printable) */}
      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
              <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
              Official Reports (PDF / Excel / Print)
            </h3>
            <p className="m-0 mt-1 text-sm text-fg-muted">
              Includes college letterhead from Settings and Teacher / HOD / Principal signature boxes.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            Print view
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end rounded-lg border border-border bg-surface-subtle p-4">
          <FormField label="Subject Offering (for Register)" htmlFor="rep-reg-off">
            <Select id="rep-reg-off" value={regOfferingId} onChange={(e) => setRegOfferingId(e.target.value)}>
              <option value="">Select offering</option>
              {offerings.map((o) => (
                <option key={o._id} value={o._id}>
                  {o.code} - {o.name} (Sem {o.semesterNumber})
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Month (Register & Compliance)" htmlFor="rep-reg-mo">
            <Input id="rep-reg-mo" type="month" value={regMonth} onChange={(e) => setRegMonth(e.target.value)} />
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!regOfferingId || !regMonth}
              onClick={() => downloadFile("/reports/register", { offeringId: regOfferingId, month: regMonth, format: "pdf" }, `register-${regMonth}.pdf`).catch((e) => setMsg(errMsg(e)))}
            >
              Register PDF
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!regOfferingId || !regMonth}
              onClick={() => downloadFile("/reports/register", { offeringId: regOfferingId, month: regMonth, format: "xlsx" }, `register-${regMonth}.xlsx`).catch((e) => setMsg(errMsg(e)))}
            >
              Register XLSX
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => downloadFile("/reports/low-attendance", { semesterNumber: cls.semester, format: "pdf" }, `defaulters-sem${cls.semester}.pdf`).catch((e) => setMsg(errMsg(e)))}
          >
            Defaulter List PDF
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => downloadFile("/reports/low-attendance", { semesterNumber: cls.semester, format: "xlsx" }, `defaulters-sem${cls.semester}.xlsx`).catch((e) => setMsg(errMsg(e)))}
          >
            Defaulter List XLSX
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => downloadFile("/reports/final-semester", { semesterNumber: cls.semester, format: "pdf" }, `final-sem${cls.semester}.pdf`).catch((e) => setMsg(errMsg(e)))}
          >
            Final Semester PDF
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => downloadFile("/reports/final-semester", { semesterNumber: cls.semester, format: "xlsx" }, `final-sem${cls.semester}.xlsx`).catch((e) => setMsg(errMsg(e)))}
          >
            Final Semester XLSX
          </Button>
          <Button type="button" size="sm" loading={compBusy} onClick={loadCompliance}>
            Teacher Compliance
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => downloadFile("/reports/compliance", { month: regMonth || undefined, format: "pdf" }, `compliance-${regMonth || "all"}.pdf`).catch((e) => setMsg(errMsg(e)))}
          >
            Compliance PDF
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => downloadFile("/reports/compliance", { month: regMonth || undefined, format: "xlsx" }, `compliance-${regMonth || "all"}.xlsx`).catch((e) => setMsg(errMsg(e)))}
          >
            Compliance XLSX
          </Button>
        </div>

        {compliance && (
          <>
          {/* Phone list rows */}
          <div className="flex flex-col gap-2.5 md:hidden">
            {compliance.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border-strong px-4 py-6 text-center text-sm text-fg-muted">
                No attendance marking activity yet.
              </div>
            ) : compliance.map((c) => (
              <div key={c.teacherId} className="rounded-lg border border-border bg-surface-subtle p-3.5 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-fg truncate">{c.name || "-"}</div>
                    <div className="text-xs text-fg-muted truncate">{c.email || "-"}</div>
                  </div>
                  <AttendanceBadge percentage={c.compliancePct} showLabel={false} />
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs text-fg-secondary tabular-nums pt-1 border-t border-border">
                  <div><span className="text-fg-muted block">Wkly</span><b>{c.scheduledPerWeek}</b></div>
                  <div><span className="text-fg-muted block">Marked</span><b>{c.sessionsMarked}/{c.expectedSessions}</b></div>
                  <div><span className="text-fg-muted block">Last</span><b>{c.lastMarkedDate || "-"}</b></div>
                </div>
              </div>
            ))}
          </div>
          {/* Laptop sticky-header table */}
          <div className="hidden md:block scroll rounded-lg border border-border">
            <table>
              <thead>
                <tr><th>Teacher</th><th>Email</th><th>Scheduled/Wk</th><th>Expected</th><th>Marked</th><th>Compliance %</th><th>Last Marked</th></tr>
              </thead>
              <tbody>
                {compliance.length === 0 ? (
                  <tr><td colSpan={7} className="text-center text-fg-muted">No attendance marking activity yet.</td></tr>
                ) : compliance.map((c) => (
                  <tr key={c.teacherId}>
                    <td className="font-medium text-fg">{c.name || "-"}</td>
                    <td>{c.email || "-"}</td>
                    <td className="tabular-nums">{c.scheduledPerWeek}</td>
                    <td className="tabular-nums">{c.expectedSessions}</td>
                    <td className="tabular-nums">{c.sessionsMarked}</td>
                    <td className="tabular-nums"><AttendanceBadge percentage={c.compliancePct} /></td>
                    <td className="tabular-nums">{c.lastMarkedDate || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {!data ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="Select a class to generate a report"
          description="Choose a department and semester above, then click Show report to view attendance percentages and export to Excel."
        />
      ) : (
        <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="m-0 text-base font-semibold text-fg">
              {branch} — Semester {cls.semester} Attendance Report
            </h3>
            <span className="text-xs font-medium text-fg-muted tabular-nums">
              {students.length} students
            </span>
          </div>
          {students.length === 0 ? (
            <EmptyState
              icon={<BarChart3 className="h-5 w-5" />}
              title="No matching students"
              description={onlyLow ? `Great news — no students are below ${MIN_ATTENDANCE}%.` : "No active students found for this class."}
            />
          ) : (
            <>
            {/* Phone list rows */}
            <div className="flex flex-col gap-2.5 md:hidden">
              {students.map((st) => (
                <div key={st._id} className="rounded-lg border border-border bg-surface-subtle p-3.5 flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-fg-secondary tabular-nums">{st.rollNo}</div>
                      <div className="text-sm font-semibold text-fg truncate">{st.name}</div>
                    </div>
                    {st.held ? <AttendanceBadge percentage={st.overall} showLabel={false} /> : <span className="text-xs text-fg-muted">-</span>}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-border">
                    {st.rows.map((r, idx) => (
                      <span
                        key={r.subjectId}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-xs tabular-nums"
                      >
                        <span className="font-semibold text-fg-secondary">{data.subjects[idx]?.code || "Sub"}:</span>
                        <span className={r.held && r.percentage < MIN_ATTENDANCE ? "font-bold text-att-risk" : "font-semibold text-fg"}>
                          {r.held ? `${r.percentage}%` : "-"}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {/* Laptop sticky-header table */}
            <div className="hidden md:block scroll rounded-lg border border-border">
              <table>
                <thead>
                  <tr>
                    <th>Roll No</th>
                    <th>Name</th>
                    {data.subjects.map((s) => <th key={s._id}>{s.code}</th>)}
                    <th>Overall</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((st) => (
                    <tr key={st._id}>
                      <td className="font-medium tabular-nums text-fg">{st.rollNo}</td>
                      <td className="font-medium text-fg">{st.name}</td>
                      {st.rows.map((r) => (
                        <td key={r.subjectId} className="tabular-nums">
                          {r.held ? <AttendanceBadge percentage={r.percentage} showLabel={false} /> : <span className="text-fg-muted">-</span>}
                        </td>
                      ))}
                      <td className="tabular-nums">
                        {st.held ? <AttendanceBadge percentage={st.overall} /> : <span className="text-fg-muted">-</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
