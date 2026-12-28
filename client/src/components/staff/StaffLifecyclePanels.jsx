import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ArrowLeftRight, CheckCircle2, ClipboardList, History, RefreshCw, UserCheck } from "lucide-react";
import api from "../../api/axios";
import { errMsg, today } from "../../utils/constants";
import { Button } from "../ui/Button";
import { FormField, Input, Select } from "../ui/Input";
import { Alert } from "../ui/Alert";
import { EmptyState, StatusBadge } from "../ui/primitives";

export function UnassignedSubjectsBanner() {
  const [info, setInfo] = useState(null);

  useEffect(() => {
    api
      .get("/staff/warnings/unassigned-subjects")
      .then((r) => setInfo(r.data.data || null))
      .catch(() => {});
  }, []);

  if (!info || !info.total) return null;

  const codes = [
    ...(info.offerings || []).map((o) => o.code),
    ...(info.legacySubjects || []).map((s) => s.code),
  ].slice(0, 6);

  return (
    <Alert tone="warning" title={`${info.total} subject(s) have no teacher assigned`}>
      <span className="inline-flex items-center gap-1.5 flex-wrap">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Attendance cannot be marked for: <b>{codes.join(", ")}</b>
          {info.total > 6 ? ` (+${info.total - 6} more)` : ""}. Assign a teacher in Subjects.
        </span>
      </span>
    </Alert>
  );
}

export function TeacherReassignPanel({ deptCode = "", onDone }) {
  const [teachers, setTeachers] = useState([]);
  const [leavingId, setLeavingId] = useState("");
  const [replacementId, setReplacementId] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(today());
  const [deactivate, setDeactivate] = useState(false);
  const [preview, setPreview] = useState(null);
  const [checklist, setChecklist] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");

  const loadTeachers = useCallback(() => {
    api
      .get("/campus/admin/users", { params: { role: "teacher", ...(deptCode ? { branch: deptCode } : {}) } })
      .then((r) => setTeachers(r.data || []))
      .catch(() => {});
  }, [deptCode]);

  useEffect(() => {
    loadTeachers();
  }, [loadTeachers]);

  useEffect(() => {
    if (!leavingId) {
      setChecklist(null);
      setPreview(null);
      return;
    }
    api
      .get(`/staff/offboarding/${leavingId}`)
      .then((r) => setChecklist(r.data.data || null))
      .catch(() => setChecklist(null));
  }, [leavingId]);

  const handlePreview = async () => {
    if (!leavingId) return;
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.post("/staff/teachers/reassign/preview", {
        leavingTeacherId: leavingId,
        replacementTeacherId: replacementId || null,
        effectiveDate,
        deactivateLeavingTeacher: deactivate,
      });
      setPreview(data.data);
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!confirm("Confirm reassignment? Past attendance sessions will keep the original teacher's name and ID.")) return;
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.post("/staff/teachers/reassign/confirm", {
        leavingTeacherId: leavingId,
        replacementTeacherId: replacementId || null,
        effectiveDate,
        deactivateLeavingTeacher: deactivate,
      });
      setTone("success");
      setMsg(data.data?.message || "Reassignment complete.");
      setPreview(null);
      setLeavingId("");
      setReplacementId("");
      setDeactivate(false);
      loadTeachers();
      if (onDone) onDone();
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-5">
      <div>
        <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
          <UserCheck className="h-4 w-4 text-primary" aria-hidden="true" />
          Teacher Replacement &amp; Offboarding Checklist
        </h3>
        <p className="m-0 mt-1 text-sm text-fg-muted">
          Move a leaving teacher&apos;s subjects and future timetable slots from an effective date. Past attendance keeps the original teacher snapshot.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <FormField label="Leaving Teacher" htmlFor="re-leaving" required>
          <Select id="re-leaving" value={leavingId} onChange={(e) => { setLeavingId(e.target.value); setPreview(null); }}>
            <option value="">Select teacher</option>
            {teachers.map((t) => <option key={t._id} value={t._id}>{t.name} ({t.email})</option>)}
          </Select>
        </FormField>
        <FormField label="Replacement Teacher" htmlFor="re-replace" hint="Leave blank to unassign">
          <Select id="re-replace" value={replacementId} onChange={(e) => { setReplacementId(e.target.value); setPreview(null); }}>
            <option value="">Unassign (flag &quot;No teacher&quot;)</option>
            {teachers.filter((t) => t._id !== leavingId).map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
          </Select>
        </FormField>
        <FormField label="Effective Date" htmlFor="re-date" required>
          <Input id="re-date" type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} />
        </FormField>
      </div>

      <label className="inline-flex items-center gap-2 text-sm text-fg-secondary cursor-pointer w-fit">
        <input type="checkbox" checked={deactivate} onChange={(e) => setDeactivate(e.target.checked)} />
        Soft-deactivate leaving teacher account (history stays safe, revokes logins)
      </label>

      {checklist && (
        <div className="rounded-lg border border-border bg-surface-subtle p-4 flex flex-col gap-2 text-sm">
          <div className="font-semibold text-fg flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-primary" aria-hidden="true" />
            Offboarding Checklist — {checklist.user?.name}
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge label={`Offerings: ${checklist.assignedOfferings?.length || 0}`} tone="info" />
            <StatusBadge label={`Subjects: ${checklist.legacySubjects?.length || 0}`} tone="info" />
            <StatusBadge label={`Future slots: ${checklist.futureTimetableSlots || 0}`} tone="warning" />
            <StatusBadge label={`Pending corrections: ${checklist.pendingCorrections || 0}`} tone="warning" />
            <StatusBadge label={checklist.readyToDeactivate ? "Ready to deactivate" : "Needs handover"} tone={checklist.readyToDeactivate ? "success" : "danger"} />
          </div>
        </div>
      )}

      {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

      <div className="flex flex-wrap gap-2 justify-end">
        <Button type="button" variant="outline" disabled={!leavingId || busy} onClick={handlePreview} loading={busy && !preview}>
          Preview impact
        </Button>
        {preview && (
          <Button type="button" onClick={handleConfirm} loading={busy}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Confirm reassignment
          </Button>
        )}
      </div>

      {preview && (
        <div className="rounded-lg border border-primary/30 bg-primary-soft p-4 text-sm flex flex-col gap-1">
          <b>Preview summary (effective {preview.effectiveDate}):</b>
          <span>Offerings to move: <b>{preview.affectedOfferings?.length || 0}</b></span>
          <span>Legacy subjects to move: <b>{preview.affectedLegacySubjects?.length || 0}</b></span>
          <span>Timetable slots affected: <b>{preview.futureTimetableSlots || 0}</b></span>
          <span>Pending correction requests affected: <b>{preview.pendingCorrectionRequests || 0}</b></span>
          <span className="text-xs text-fg-muted">Past attendance sessions remain untouched with original teacher ID &amp; name.</span>
        </div>
      )}
    </div>
  );
}

export function SwapsAndSubstitutesPanel() {
  const [swaps, setSwaps] = useState([]);
  const [subs, setSubs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([api.get("/staff/swaps"), api.get("/timetable/substitutes")])
      .then(([sw, sb]) => {
        setSwaps(sw.data.data || []);
        setSubs(sb.data.data || []);
      })
      .catch((e) => {
        setTone("danger");
        setMsg(errMsg(e));
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const reviewSwap = async (id, decision) => {
    let reviewNote = "";
    if (decision === "rejected") {
      reviewNote = window.prompt("Enter reason for rejecting this swap request (min 3 characters):") || "";
      if (reviewNote.trim().length < 3) return;
    }
    try {
      await api.post(`/staff/swaps/${id}/review`, { decision, reviewNote: reviewNote || undefined });
      setTone("success");
      setMsg(`Swap request ${decision}.`);
      load();
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4 text-primary" aria-hidden="true" />
            One-Day Period Swap Requests
          </h3>
          <Button type="button" variant="outline" size="sm" onClick={load} loading={loading}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
        </div>

        {!loading && swaps.length === 0 ? (
          <EmptyState icon={<ArrowLeftRight className="h-5 w-5" />} title="No period swap requests" description="Teachers' one-day period swap requests will appear here for approval." />
        ) : (
          <div className="scroll rounded-lg border border-border">
            <table>
              <thead>
                <tr><th>Date</th><th>Requester</th><th>Partner</th><th>Reason</th><th>Status</th><th className="text-right">Action</th></tr>
              </thead>
              <tbody>
                {swaps.map((s) => (
                  <tr key={s._id}>
                    <td className="tabular-nums">{s.date}</td>
                    <td className="font-medium text-fg">{s.requesterTeacherId?.name || "-"}</td>
                    <td>{s.partnerTeacherId?.name || "-"}</td>
                    <td className="text-fg-secondary">{s.reason}</td>
                    <td><StatusBadge label={s.status} tone={s.status === "approved" ? "success" : s.status === "rejected" ? "danger" : "warning"} /></td>
                    <td className="text-right">
                      {s.status === "pending" ? (
                        <div className="flex justify-end gap-1.5">
                          <Button type="button" size="sm" onClick={() => reviewSwap(s._id, "approved")}>Approve</Button>
                          <Button type="button" variant="danger" size="sm" onClick={() => reviewSwap(s._id, "rejected")}>Reject</Button>
                        </div>
                      ) : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-3">
        <h3 className="m-0 text-base font-semibold text-fg">Substitute Teacher Assignments</h3>
        {!loading && subs.length === 0 ? (
          <p className="m-0 text-sm text-fg-muted">No substitute assignments recorded yet.</p>
        ) : (
          <div className="scroll rounded-lg border border-border">
            <table>
              <thead>
                <tr><th>Date</th><th>Original Teacher</th><th>Substitute</th><th>Reason</th><th>Status</th></tr>
              </thead>
              <tbody>
                {subs.map((sb) => (
                  <tr key={sb._id}>
                    <td className="tabular-nums">{sb.date}</td>
                    <td>{sb.originalTeacherId?.name || "-"}</td>
                    <td className="font-medium text-fg">{sb.substituteTeacherId?.name || "-"}</td>
                    <td className="text-fg-secondary">{sb.reason}</td>
                    <td><StatusBadge label={sb.status} tone={sb.status === "approved" ? "success" : sb.status === "rejected" ? "danger" : "warning"} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function HodHandoverPanel({ onDone }) {
  const [depts, setDepts] = useState([]);
  const [users, setUsers] = useState([]);
  const [history, setHistory] = useState([]);
  const [form, setForm] = useState({
    departmentId: "",
    newHodUserId: "",
    type: "primary",
    startDate: today(),
    endDate: "",
    notes: "",
    oldHodAction: "demote_to_teacher",
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");

  const load = useCallback(() => {
    Promise.all([
      api.get("/campus/admin/departments"),
      api.get("/campus/admin/users"),
      api.get("/staff/hod-assignments"),
    ])
      .then(([d, u, h]) => {
        setDepts(d.data || []);
        setUsers((u.data || []).filter((x) => x.role === "teacher" || x.role === "hod"));
        setHistory(h.data.data || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    if (!confirm("Execute HOD handover? For primary handover, the previous HOD loses HOD rights immediately and pending approvals move to the new HOD.")) return;
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.post("/staff/hods/handover", {
        ...form,
        endDate: form.endDate || null,
      });
      const moved = (data.data?.transferredPendingApprovals?.pendingUsers || 0) + (data.data?.transferredPendingApprovals?.pendingCorrections || 0);
      setTone("success");
      setMsg(`Handover complete! ${moved} pending approval(s) routed to the new HOD${data.data?.oldHodRevoked ? " and previous HOD sessions were revoked." : "."}`);
      setForm({ ...form, newHodUserId: "", notes: "" });
      load();
      if (onDone) onDone();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={submit} className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
        <div>
          <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
            <History className="h-4 w-4 text-primary" aria-hidden="true" />
            HOD Handover / Acting HOD Assignment
          </h3>
          <p className="m-0 mt-1 text-sm text-fg-muted">
            Full history is kept. Primary handover revokes the outgoing HOD&apos;s access immediately and routes pending approvals to the incoming HOD.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <FormField label="Department" htmlFor="ho-dept" required>
            <Select id="ho-dept" required value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
              <option value="">Select department</option>
              {depts.map((d) => <option key={d._id} value={d._id}>{d.code} — {d.name}</option>)}
            </Select>
          </FormField>
          <FormField label="Incoming HOD / Acting HOD" htmlFor="ho-user" required>
            <Select id="ho-user" required value={form.newHodUserId} onChange={(e) => setForm({ ...form, newHodUserId: e.target.value })}>
              <option value="">Select faculty member</option>
              {users.map((u) => <option key={u._id} value={u._id}>{u.name} ({u.role})</option>)}
            </Select>
          </FormField>
          <FormField label="Assignment Type" htmlFor="ho-type">
            <Select id="ho-type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="primary">Primary HOD (handover)</option>
              <option value="acting">Acting HOD (temporary)</option>
            </Select>
          </FormField>
          <FormField label="Start Date" htmlFor="ho-start" required>
            <Input id="ho-start" type="date" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          </FormField>
          <FormField label="End Date (optional)" htmlFor="ho-end">
            <Input id="ho-end" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          </FormField>
          <FormField label="Outgoing HOD Action" htmlFor="ho-old">
            <Select id="ho-old" value={form.oldHodAction} onChange={(e) => setForm({ ...form, oldHodAction: e.target.value })}>
              <option value="demote_to_teacher">Move back to Teacher</option>
              <option value="suspend">Suspend account</option>
            </Select>
          </FormField>
        </div>

        <FormField label="Notes (optional)" htmlFor="ho-notes">
          <Input id="ho-notes" placeholder="e.g. Semester handover / medical leave cover" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </FormField>

        {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

        <div className="flex justify-end">
          <Button type="submit" loading={busy}>Confirm assignment</Button>
        </div>
      </form>

      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-3">
        <h3 className="m-0 text-base font-semibold text-fg">HOD Assignment History</h3>
        {history.length === 0 ? (
          <p className="m-0 text-sm text-fg-muted">No handover history recorded yet.</p>
        ) : (
          <div className="scroll rounded-lg border border-border">
            <table>
              <thead>
                <tr><th>Department</th><th>HOD Name</th><th>Type</th><th>Start</th><th>End</th><th>Status</th></tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h._id}>
                    <td className="font-semibold text-fg">{h.departmentId?.code || "-"}</td>
                    <td>{h.userId?.name || "-"}</td>
                    <td><StatusBadge label={h.type} tone={h.type === "acting" ? "warning" : "info"} /></td>
                    <td className="tabular-nums">{h.startDate}</td>
                    <td className="tabular-nums">{h.endDate || "Current"}</td>
                    <td><StatusBadge label={h.active ? "active" : "ended"} tone={h.active ? "success" : "neutral"} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
