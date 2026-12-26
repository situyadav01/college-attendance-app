import React, { useCallback, useEffect, useState } from "react";
import { createCorrectionRequestSchema, createLeaveRequestSchema } from "@attendance/shared";
import api from "../../api/axios";
import { errMsg, today } from "../../utils/constants";
import Modal from "../Modal";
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
      <div className="stack">
        <Skeleton height={48} />
        <Skeleton height={48} />
      </div>
    );
  }

  if (!sessions.length) {
    return (
      <EmptyState
        title="No class attendance sessions yet"
        description="Once teachers mark attendance for your classes, each session will appear here."
      />
    );
  }

  return (
    <div>
      <h3>Attendance History</h3>
      <div className="stack">
        {sessions.map((s) => (
          <div key={s._id} className="panel">
            <div className="row" style={{ justifyContent: "space-between", marginTop: 0 }}>
              <div>
                <b>{s.offeringId?.code}</b> — {s.offeringId?.name}
                <div className="muted">
                  {s.date} | Period {s.period}
                  {s.teacherId?.name ? ` | ${s.teacherId.name}` : ""}
                </div>
              </div>
              <div className="row" style={{ margin: 0 }}>
                <StatusBadge
                  label={s.myStatus}
                  tone={s.myStatus === "present" ? "success" : s.myStatus === "leave" ? "warning" : "danger"}
                />
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => {
                    setSelected(s);
                    setProposedStatus(s.myStatus === "present" ? "absent" : "present");
                    setReason("");
                    setFormErr("");
                  }}
                >
                  Request correction
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {selected && (
        <Modal
          title={`Request correction — ${selected.offeringId?.code} (${selected.date} P${selected.period})`}
          onClose={() => setSelected(null)}
        >
          <form className="stack" onSubmit={submitCorrection}>
            <label htmlFor="corr-status">
              <b>Proposed status</b>
            </label>
            <select
              id="corr-status"
              value={proposedStatus}
              onChange={(e) => setProposedStatus(e.target.value as "present" | "absent" | "leave")}
            >
              <option value="present">Present</option>
              <option value="leave">Leave</option>
              <option value="absent">Absent</option>
            </select>
            <label htmlFor="corr-reason">
              <b>Reason (min 5 characters)</b>
            </label>
            <textarea
              id="corr-reason"
              rows={3}
              required
              placeholder="Explain why your attendance should be updated..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              style={{
                padding: "8px 10px",
                borderRadius: 6,
                border: "1px solid var(--border)",
                background: "var(--surface)",
                color: "var(--text)",
              }}
            />
            {formErr && (
              <p className="error" role="alert">
                {formErr}
              </p>
            )}
            <button type="submit" disabled={busy}>
              {busy ? "Submitting..." : "Submit correction request"}
            </button>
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
    <div className="stack" style={{ gap: 16 }}>
      <div className="panel">
        <h3>Apply for Leave</h3>
        <form className="stack" onSubmit={submitLeave}>
          <div className="row">
            <div>
              <label htmlFor="leave-from">From</label><br />
              <input
                id="leave-from"
                type="date"
                required
                value={form.fromDate}
                onChange={(e) => setForm({ ...form, fromDate: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="leave-to">To</label><br />
              <input
                id="leave-to"
                type="date"
                required
                value={form.toDate}
                onChange={(e) => setForm({ ...form, toDate: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="leave-type">Type</label><br />
              <select
                id="leave-type"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                <option value="medical">Medical</option>
                <option value="personal">Personal</option>
                <option value="official">Official</option>
              </select>
            </div>
          </div>
          <label htmlFor="leave-reason">Reason</label>
          <textarea
            id="leave-reason"
            rows={2}
            required
            placeholder="Reason for leave (min 5 characters)..."
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            style={{
              padding: "8px 10px",
              borderRadius: 6,
              border: "1px solid var(--border)",
              background: "var(--surface)",
              color: "var(--text)",
            }}
          />
          {formErr && (
            <p className="error" role="alert">
              {formErr}
            </p>
          )}
          <button type="submit" disabled={busy}>
            {busy ? "Submitting..." : "Submit leave request"}
          </button>
        </form>
      </div>

      <div>
        <h3>My Requests</h3>
        {loading && <Skeleton height={80} />}
        {!loading && !corrections.length && !leaves.length && (
          <EmptyState
            title="No requests submitted yet"
            description="Submit a leave request above or request a correction from Attendance History."
          />
        )}

        <div className="stack">
          {corrections.map((c) => (
            <div key={c._id} className="panel">
              <div className="row" style={{ justifyContent: "space-between", marginTop: 0 }}>
                <b>
                  Correction: {c.offeringId?.code} ({c.sessionId?.date} P{c.sessionId?.period})
                </b>
                <StatusBadge label={c.status} tone={tone(c.status)} />
              </div>
              <p className="muted" style={{ margin: "4px 0" }}>
                Proposed: <b>{c.proposedStatus || "-"}</b> | Reason: {c.reason}
              </p>
              {c.reviewNote && (
                <p className="msg" style={{ margin: "6px 0" }}>
                  Reviewer reason: {c.reviewNote}
                </p>
              )}
            </div>
          ))}

          {leaves.map((l) => (
            <div key={l._id} className="panel">
              <div className="row" style={{ justifyContent: "space-between", marginTop: 0 }}>
                <b>
                  Leave ({l.type}): {l.fromDate} → {l.toDate}
                </b>
                <StatusBadge label={l.status} tone={tone(l.status)} />
              </div>
              <p className="muted" style={{ margin: "4px 0" }}>
                Reason: {l.reason}
              </p>
              {l.reviewNote && (
                <p className="msg" style={{ margin: "6px 0" }}>
                  Reviewer reason: {l.reviewNote}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
