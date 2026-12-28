import React, { useCallback, useEffect, useState } from "react";
import { CalendarDays, ClipboardEdit, Send } from "lucide-react";
import { createCorrectionRequestSchema, createLeaveRequestSchema } from "@attendance/shared";
import api from "../../api/axios";
import { errMsg, today } from "../../utils/constants";
import Modal from "../Modal";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { FormField, Input, Select, Textarea } from "../ui/Input";
import { EmptyState, Skeleton, StatusBadge } from "../ui/primitives";
import { useToast } from "../ui/Toast";

interface SessionItem {
  _id: string;
  offeringId?: { code?: string; name?: string };
  teacherId?: { name?: string };
  date: string;
  period: number;
  myStatus: "present" | "absent" | "leave";
}

interface CorrectionItem {
  _id: string;
  offeringId?: { code?: string; name?: string };
  sessionId?: { date?: string; period?: number };
  proposedStatus?: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewNote?: string;
  createdAt?: string;
}

interface LeaveItem {
  _id: string;
  fromDate: string;
  toDate: string;
  type: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewNote?: string;
  createdAt?: string;
}

export function StudentHistoryTab({ onChanged }: { onChanged?: () => void }) {
  const { showToast } = useToast();
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<SessionItem | null>(null);
  const [proposedStatus, setProposedStatus] = useState<"present" | "absent" | "leave">("present");
  const [reason, setReason] = useState("");
  const [formErr, setFormErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/attendance/sessions", { params: { limit: 50 } });
      setSessions(data.data || []);
    } catch (err) {
      showToast(errMsg(err as never), "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const submitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const parsed = createCorrectionRequestSchema.safeParse({
      sessionId: selected._id,
      proposedStatus,
      reason,
    });
    if (!parsed.success) {
      setFormErr(parsed.error.issues[0]?.message || "Invalid correction request");
      return;
    }
    setBusy(true);
    setFormErr("");
    try {
      await api.post("/attendance/corrections", parsed.data);
      showToast("Correction request submitted", "success");
      setSelected(null);
      setReason("");
      onChanged?.();
    } catch (err) {
      setFormErr(errMsg(err as never));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton height={84} />
        <Skeleton height={84} />
      </div>
    );
  }

  if (!sessions.length) {
    return (
      <EmptyState
        icon={<CalendarDays className="h-5 w-5" />}
        title="No class attendance sessions yet"
        description="Once teachers mark attendance for your classes, each session will appear here."
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="m-0 text-base font-bold text-fg">Attendance History</h3>
        <span className="text-xs font-medium text-fg-muted tabular-nums">
          {sessions.length} session{sessions.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="flex flex-col gap-2.5">
        {sessions.map((s) => (
          <div
            key={s._id}
            className="panel !m-0 rounded-xl border border-border bg-surface p-4 shadow-xs hover:border-border-strong transition-colors flex flex-wrap items-center justify-between gap-3"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-block rounded-md bg-primary-soft text-primary px-2 py-0.5 text-xs font-bold">
                  {s.offeringId?.code || "SUBJ"}
                </span>
                <span className="font-semibold text-sm text-fg truncate">
                  {s.offeringId?.name || "Subject"}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-fg-muted tabular-nums">
                <span>{s.date}</span>
                <span>Period {s.period}</span>
                {s.teacherId?.name && <span>{s.teacherId.name}</span>}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <StatusBadge
                label={s.myStatus}
                tone={s.myStatus === "present" ? "success" : s.myStatus === "leave" ? "warning" : "danger"}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelected(s);
                  setProposedStatus(s.myStatus === "present" ? "absent" : "present");
                  setReason("");
                  setFormErr("");
                }}
              >
                <ClipboardEdit className="h-3.5 w-3.5" aria-hidden="true" />
                Request correction
              </Button>
            </div>
          </div>
        ))}
      </div>

      {selected && (
        <Modal
          title={`Request correction — ${selected.offeringId?.code} (${selected.date} P${selected.period})`}
          onClose={() => setSelected(null)}
        >
          <form className="flex flex-col gap-4" onSubmit={submitCorrection}>
            <FormField label="Proposed status" htmlFor="corr-status" required>
              <Select
                id="corr-status"
                value={proposedStatus}
                onChange={(e) => setProposedStatus(e.target.value as "present" | "absent" | "leave")}
              >
                <option value="present">Present</option>
                <option value="leave">Leave</option>
                <option value="absent">Absent</option>
              </Select>
            </FormField>

            <FormField label="Reason (min 5 characters)" htmlFor="corr-reason" required>
              <Textarea
                id="corr-reason"
                rows={3}
                required
                placeholder="Explain why your attendance should be updated..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </FormField>

            {formErr && <Alert tone="danger">{formErr}</Alert>}

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setSelected(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={busy} disabled={busy}>
                <Send className="h-4 w-4" aria-hidden="true" />
                {busy ? "Submitting..." : "Submit correction request"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export function StudentRequestsTab() {
  const { showToast } = useToast();
  const [corrections, setCorrections] = useState<CorrectionItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    fromDate: today(),
    toDate: today(),
    type: "medical",
    reason: "",
  });
  const [formErr, setFormErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, lRes] = await Promise.all([
        api.get("/attendance/corrections"),
        api.get("/attendance/leaves"),
      ]);
      setCorrections(cRes.data.data || []);
      setLeaves(lRes.data.data || []);
    } catch (err) {
      showToast(errMsg(err as never), "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = createLeaveRequestSchema.safeParse(form);
    if (!parsed.success) {
      setFormErr(parsed.error.issues[0]?.message || "Invalid leave request");
      return;
    }
    setBusy(true);
    setFormErr("");
    try {
      await api.post("/attendance/leaves", parsed.data);
      showToast("Leave request submitted", "success");
      setForm({ fromDate: today(), toDate: today(), type: "medical", reason: "" });
      await load();
    } catch (err) {
      setFormErr(errMsg(err as never));
    } finally {
      setBusy(false);
    }
  };

  const tone = (status: string) =>
    status === "approved" ? "success" : status === "rejected" ? "danger" : "warning";

  return (
    <div className="flex flex-col gap-5">
      {/* Apply for Leave card */}
      <div className="panel !m-0 rounded-xl border border-border bg-surface p-5 shadow-xs">
        <div className="mb-4">
          <h3 className="m-0 text-base font-bold text-fg">Apply for Leave</h3>
          <p className="m-0 mt-0.5 text-sm text-fg-muted">
            Submit medical, personal, or official leave for your department HOD to review.
          </p>
        </div>

        <form className="flex flex-col gap-4" onSubmit={submitLeave}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <FormField label="From date" htmlFor="leave-from" required>
              <Input
                id="leave-from"
                type="date"
                required
                value={form.fromDate}
                onChange={(e) => setForm({ ...form, fromDate: e.target.value })}
              />
            </FormField>
            <FormField label="To date" htmlFor="leave-to" required>
              <Input
                id="leave-to"
                type="date"
                required
                value={form.toDate}
                onChange={(e) => setForm({ ...form, toDate: e.target.value })}
              />
            </FormField>
            <FormField label="Leave type" htmlFor="leave-type" required>
              <Select
                id="leave-type"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                <option value="medical">Medical</option>
                <option value="personal">Personal</option>
                <option value="official">Official</option>
              </Select>
            </FormField>
          </div>

          <FormField label="Reason" htmlFor="leave-reason" required>
            <Textarea
              id="leave-reason"
              rows={2}
              required
              placeholder="Explain the reason for your leave (min 5 characters)..."
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
            />
          </FormField>

          {formErr && <Alert tone="danger">{formErr}</Alert>}

          <div className="flex justify-end">
            <Button type="submit" loading={busy} disabled={busy}>
              <Send className="h-4 w-4" aria-hidden="true" />
              {busy ? "Submitting..." : "Submit leave request"}
            </Button>
          </div>
        </form>
      </div>

      {/* My Requests list */}
      <div className="flex flex-col gap-3">
        <h3 className="m-0 text-base font-bold text-fg">My Requests</h3>
        {loading && <Skeleton height={88} />}
        {!loading && !corrections.length && !leaves.length && (
          <EmptyState
            icon={<ClipboardEdit className="h-5 w-5" />}
            title="No requests submitted yet"
            description="Submit a leave request above or request a correction from Attendance History."
          />
        )}

        <div className="flex flex-col gap-3">
          {corrections.map((c) => (
            <div
              key={c._id}
              className="panel !m-0 rounded-xl border border-border bg-surface p-4 sm:p-5 shadow-xs flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-primary-soft text-primary px-2 py-0.5 text-xs font-bold">
                    Correction
                  </span>
                  <b className="text-sm text-fg">
                    {c.offeringId?.code} · {c.sessionId?.date} (P{c.sessionId?.period})
                  </b>
                </div>
                <StatusBadge label={c.status} tone={tone(c.status)} />
              </div>
              <div className="text-sm text-fg-secondary">
                Proposed status: <b className="text-fg uppercase">{c.proposedStatus || "—"}</b>
              </div>
              <div className="rounded-lg border border-border bg-surface-subtle border-l-4 border-l-primary px-3.5 py-2 text-sm text-fg-secondary">
                {c.reason}
              </div>
              {c.reviewNote && (
                <div className="rounded-lg border border-info-border bg-info-soft px-3.5 py-2 text-xs text-info-fg">
                  <b>Reviewer reason:</b> {c.reviewNote}
                </div>
              )}
            </div>
          ))}

          {leaves.map((l) => (
            <div
              key={l._id}
              className="panel !m-0 rounded-xl border border-border bg-surface p-4 sm:p-5 shadow-xs flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-surface-muted border border-border text-fg px-2 py-0.5 text-xs font-bold capitalize">
                    {l.type} Leave
                  </span>
                  <b className="text-sm text-fg tabular-nums">
                    {l.fromDate} → {l.toDate}
                  </b>
                </div>
                <StatusBadge label={l.status} tone={tone(l.status)} />
              </div>
              <div className="rounded-lg border border-border bg-surface-subtle border-l-4 border-l-primary px-3.5 py-2 text-sm text-fg-secondary">
                {l.reason}
              </div>
              {l.reviewNote && (
                <div className="rounded-lg border border-info-border bg-info-soft px-3.5 py-2 text-xs text-info-fg">
                  <b>Reviewer reason:</b> {l.reviewNote}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
