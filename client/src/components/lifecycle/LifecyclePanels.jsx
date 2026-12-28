import { useCallback, useEffect, useState } from "react";
import { ArrowUpCircle, CalendarPlus, History, Lock, RotateCcw } from "lucide-react";
import api from "../../api/axios";
import { errMsg, today } from "../../utils/constants";
import Modal from "../Modal";
import { Button } from "../ui/Button";
import { FormField, Input, Select } from "../ui/Input";
import { Alert } from "../ui/Alert";
import { StatusBadge } from "../ui/primitives";

export function RolloverAndYearPanel() {
  const [batches, setBatches] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [history, setHistory] = useState([]);
  const [roll, setRoll] = useState({ batchId: "", targetSemester: "", graduate: false, copyOfferings: true });
  const [preview, setPreview] = useState(null);
  const [year, setYear] = useState({ sourceSessionId: "", targetLabel: "2027-28", targetTerm: "odd", startDate: today(), endDate: today() });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");

  const load = useCallback(() => {
    Promise.all([
      api.get("/academics/batches", { params: { limit: 100 } }),
      api.get("/academics/sessions", { params: { limit: 100 } }),
      api.get("/lifecycle/rollover/history"),
    ])
      .then(([b, s, h]) => {
        setBatches(b.data.data || []);
        setSessions(s.data.data || []);
        setHistory(h.data.data || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const previewRollover = async () => {
    if (!roll.batchId) return;
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.post("/lifecycle/rollover/preview", {
        batchId: roll.batchId,
        targetSemester: roll.targetSemester ? Number(roll.targetSemester) : undefined,
        graduate: roll.graduate,
        copyOfferings: roll.copyOfferings,
      });
      setPreview(data.data);
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const commitRollover = async () => {
    if (!confirm("Commit this batch rollover? A snapshot is stored so you can undo within the configured undo window.")) return;
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.post("/lifecycle/rollover/commit", {
        batchId: roll.batchId,
        targetSemester: roll.targetSemester ? Number(roll.targetSemester) : undefined,
        graduate: roll.graduate,
        copyOfferings: roll.copyOfferings,
      });
      setTone("success");
      setMsg(`Rollover complete: ${data.data.promotedCount} advanced, ${data.data.detainedCount} detained, ${data.data.createdOfferings} offerings copied.`);
      setPreview(null);
      load();
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const undoRollover = async (id) => {
    if (!confirm("Undo this rollover and restore previous student semesters/statuses?")) return;
    try {
      const { data } = await api.post(`/lifecycle/rollover/${id}/undo`);
      setTone("success");
      setMsg(data.data?.message || "Rollover undone.");
      load();
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    }
  };

  const copyYear = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.post("/lifecycle/academic-year/copy", year);
      setTone("success");
      setMsg(`Copied ${data.data.offeringsCopied} offerings and ${data.data.slotsCopied} timetable slots into ${year.targetLabel} (${year.targetTerm}).`);
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const closeSession = async (id) => {
    if (!confirm("Close this academic session? Edits will be locked.")) return;
    try {
      await api.post(`/academics/sessions/${id}/close`);
      setTone("success");
      setMsg("Academic session closed and locked.");
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

      {/* Promotion & Graduation Wizard */}
      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
        <div>
          <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
            <ArrowUpCircle className="h-4 w-4 text-primary" aria-hidden="true" />
            Batch Promotion &amp; Graduation Wizard
          </h3>
          <p className="m-0 mt-1 text-sm text-fg-muted">
            Preview counts, optionally clone offerings for next semester, and undo within the configured undo window.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <FormField label="Batch" htmlFor="wiz-batch" required>
            <Select id="wiz-batch" value={roll.batchId} onChange={(e) => { setRoll({ ...roll, batchId: e.target.value }); setPreview(null); }}>
              <option value="">Select v2 batch</option>
              {batches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.label} (Sem {b.currentSemester} · {b.status})
                </option>
              ))}
            </Select>
          </FormField>
          {!roll.graduate && (
            <FormField label="Target Semester (optional)" htmlFor="wiz-sem" hint="Blank = current + 1">
              <Input id="wiz-sem" type="number" min={1} max={12} value={roll.targetSemester} onChange={(e) => setRoll({ ...roll, targetSemester: e.target.value })} />
            </FormField>
          )}
          <div className="flex flex-col gap-2 justify-end pb-1 text-sm text-fg-secondary">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={roll.graduate} onChange={(e) => setRoll({ ...roll, graduate: e.target.checked })} />
              Graduate to Alumni (read-only)
            </label>
            {!roll.graduate && (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={roll.copyOfferings} onChange={(e) => setRoll({ ...roll, copyOfferings: e.target.checked })} />
                Copy subjects &amp; teachers to next sem
              </label>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 justify-end">
          <Button type="button" variant="outline" disabled={!roll.batchId || busy} onClick={previewRollover}>
            Preview rollover
          </Button>
          {preview && (
            <Button type="button" loading={busy} onClick={commitRollover}>
              Confirm rollover
            </Button>
          )}
        </div>

        {preview && (
          <div className="rounded-lg border border-primary/30 bg-primary-soft p-4 text-sm flex flex-col gap-1">
            <b>Preview for {preview.batch?.label} (Sem {preview.batch?.currentSemester}):</b>
            <span>Students to advance: <b>{preview.graduate ? preview.toGraduate : preview.toPromote}</b></span>
            <span>Detained: <b>{preview.toDetain}</b> | Offerings to copy: <b>{preview.previousOfferingsToCopy}</b></span>
          </div>
        )}
      </div>

      {/* New Academic Year Copy */}
      <form onSubmit={copyYear} className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
        <div>
          <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
            <CalendarPlus className="h-4 w-4 text-primary" aria-hidden="true" />
            New Academic Year / Session Copy
          </h3>
          <p className="m-0 mt-1 text-sm text-fg-muted">
            Clone subjects, teachers, and timetable into a fresh session (no attendance records copied).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <FormField label="Source Session" htmlFor="yr-src" required>
            <Select id="yr-src" required value={year.sourceSessionId} onChange={(e) => setYear({ ...year, sourceSessionId: e.target.value })}>
              <option value="">Select session</option>
              {sessions.map((s) => <option key={s._id} value={s._id}>{s.label} ({s.term})</option>)}
            </Select>
          </FormField>
          <FormField label="Target Year Label" htmlFor="yr-lbl" required>
            <Input id="yr-lbl" placeholder="2027-28" required value={year.targetLabel} onChange={(e) => setYear({ ...year, targetLabel: e.target.value })} />
          </FormField>
          <FormField label="Term" htmlFor="yr-term">
            <Select id="yr-term" value={year.targetTerm} onChange={(e) => setYear({ ...year, targetTerm: e.target.value })}>
              <option value="odd">Odd</option>
              <option value="even">Even</option>
            </Select>
          </FormField>
          <FormField label="Start Date" htmlFor="yr-s" required>
            <Input id="yr-s" type="date" required value={year.startDate} onChange={(e) => setYear({ ...year, startDate: e.target.value })} />
          </FormField>
          <FormField label="End Date" htmlFor="yr-e" required>
            <Input id="yr-e" type="date" required value={year.endDate} onChange={(e) => setYear({ ...year, endDate: e.target.value })} />
          </FormField>
        </div>
        <div className="flex justify-end">
          <Button type="submit" loading={busy}>Copy session setup</Button>
        </div>
      </form>

      {/* Academic Sessions Quick Lock */}
      {sessions.length > 0 && (
        <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-3">
          <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
            <Lock className="h-4 w-4 text-primary" aria-hidden="true" />
            Academic Sessions
          </h3>
          <div className="scroll rounded-lg border border-border">
            <table>
              <thead><tr><th>Label</th><th>Term</th><th>Dates</th><th>Status</th><th className="text-right">Action</th></tr></thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s._id}>
                    <td className="font-semibold text-fg">{s.label}</td>
                    <td>{s.term}</td>
                    <td className="tabular-nums text-xs">{s.startDate} → {s.endDate}</td>
                    <td><StatusBadge label={s.status} tone={s.status === "active" ? "success" : s.status === "closed" ? "neutral" : "warning"} /></td>
                    <td className="text-right">
                      {s.status !== "closed" && (
                        <Button type="button" variant="outline" size="sm" onClick={() => closeSession(s._id)}>
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          Close session
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Rollover History + Undo */}
      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-3">
        <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
          <History className="h-4 w-4 text-primary" aria-hidden="true" />
          Rollover History &amp; Undo
        </h3>
        {history.length === 0 ? (
          <p className="m-0 text-sm text-fg-muted">No rollover batches recorded yet.</p>
        ) : (
          <div className="scroll rounded-lg border border-border">
            <table>
              <thead><tr><th>Type</th><th>Sem</th><th>Promoted</th><th>Detained</th><th>Status</th><th className="text-right">Undo</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h._id}>
                    <td><StatusBadge label={h.type} tone="info" /></td>
                    <td className="tabular-nums">{h.fromSemester ?? "-"} → {h.toSemester ?? "Alumni"}</td>
                    <td className="tabular-nums">{h.promotedCount}</td>
                    <td className="tabular-nums">{h.detainedCount}</td>
                    <td><StatusBadge label={h.status} tone={h.status === "completed" ? "success" : h.status === "undone" ? "warning" : "neutral"} /></td>
                    <td className="text-right">
                      {h.canUndo ? (
                        <Button type="button" variant="outline" size="sm" onClick={() => undoRollover(h._id)}>
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Undo
                        </Button>
                      ) : "-"}
                    </td>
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

export function StudentLifecycleModal({ student, onClose, onDone }) {
  const [form, setForm] = useState({ eventType: "lateral_entry", effectiveDate: today(), reason: "", newBranch: "", newSemester: "", newBatch: "" });
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");

  const loadHistory = useCallback(() => {
    api
      .get(`/lifecycle/students/${student._id}/history`)
      .then((r) => setHistory(r.data.data || []))
      .catch(() => {});
  }, [student._id]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      await api.post(`/lifecycle/students/${student._id}/lifecycle-event`, {
        eventType: form.eventType,
        effectiveDate: form.effectiveDate,
        reason: form.reason,
        ...(form.newBranch ? { newBranch: form.newBranch } : {}),
        ...(form.newSemester ? { newSemester: Number(form.newSemester) } : {}),
        ...(form.newBatch ? { newBatch: form.newBatch } : {}),
      });
      setTone("success");
      setMsg("Lifecycle event recorded with full audit history.");
      setForm({ ...form, reason: "" });
      loadHistory();
      if (onDone) onDone();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Lifecycle — ${student.name}`} onClose={onClose}>
      <div className="flex flex-col gap-4 max-h-[75vh] overflow-y-auto pr-1">
        {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

        <form onSubmit={submit} className="flex flex-col gap-3 rounded-lg border border-border bg-surface-subtle p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Event Type" htmlFor="lc-type" required>
              <Select id="lc-type" value={form.eventType} onChange={(e) => setForm({ ...form, eventType: e.target.value })}>
                <option value="lateral_entry">Late Admission / Lateral Entry</option>
                <option value="detained">Detained / Repeat Semester</option>
                <option value="dropout">Dropout (archive w/ end date)</option>
                <option value="tc">Transfer Certificate (TC)</option>
                <option value="branch_transfer">Branch Transfer</option>
                <option value="semester_correction">Correct Semester / Batch</option>
              </Select>
            </FormField>
            <FormField label="Effective Date" htmlFor="lc-date" required>
              <Input id="lc-date" type="date" required value={form.effectiveDate} onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })} />
            </FormField>
            {form.eventType === "branch_transfer" && (
              <FormField label="New Branch Code" htmlFor="lc-branch" required>
                <Input id="lc-branch" placeholder="e.g. ECE" required value={form.newBranch} onChange={(e) => setForm({ ...form, newBranch: e.target.value.toUpperCase() })} />
              </FormField>
            )}
            {form.eventType === "semester_correction" && (
              <>
                <FormField label="Correct Semester" htmlFor="lc-sem">
                  <Input id="lc-sem" type="number" min={1} max={12} value={form.newSemester} onChange={(e) => setForm({ ...form, newSemester: e.target.value })} />
                </FormField>
                <FormField label="Correct Batch" htmlFor="lc-batch">
                  <Input id="lc-batch" placeholder="2k25-29" value={form.newBatch} onChange={(e) => setForm({ ...form, newBatch: e.target.value })} />
                </FormField>
              </>
            )}
          </div>
          <FormField label="Reason (audited)" htmlFor="lc-reason" required>
            <Input id="lc-reason" minLength={3} placeholder="Explain the change clearly" required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </FormField>
          <div className="flex justify-end">
            <Button type="submit" loading={busy}>Record event</Button>
          </div>
        </form>

        <div className="flex flex-col gap-2">
          <h4 className="m-0 text-sm font-semibold text-fg">Student Lifecycle Timeline ({history.length})</h4>
          {history.length === 0 ? (
            <p className="m-0 text-xs text-fg-muted">No lifecycle events recorded yet.</p>
          ) : (
            history.map((h) => (
              <div key={h._id} className="rounded-lg border border-border bg-surface p-3 text-xs flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge label={h.eventType.replace(/_/g, " ")} tone="info" />
                  <span className="text-fg-muted tabular-nums">{h.effectiveDate}</span>
                </div>
                <span className="text-fg-secondary">{h.reason}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}
