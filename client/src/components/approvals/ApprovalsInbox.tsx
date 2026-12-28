import { useCallback, useEffect, useState } from "react";
import api from "../../api/axios";
import { errMsg } from "../../utils/constants";
import { EmptyState, Skeleton, StatusBadge } from "../ui/primitives";
import { RejectDialog } from "../ui/RejectDialog";
import { useToast } from "../ui/Toast";

type TabKey = "users" | "corrections" | "extra" | "leaves";

interface PendingUser {
  _id: string;
  name: string;
  email: string;
  role: string;
  rollNo?: string;
  batch?: string;
  semester?: number;
  department?: string;
  departmentId?: { code?: string; name?: string };
  createdAt?: string;
}

interface CorrectionItem {
  _id: string;
  requestedBy?: { name?: string; email?: string; rollNo?: string; role?: string };
  studentId?: { name?: string; email?: string; rollNo?: string };
  offeringId?: { code?: string; name?: string };
  sessionId?: { date?: string; period?: number; topic?: string };
  proposedStatus?: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewNote?: string;
  createdAt?: string;
}

interface ExtraClassItem {
  _id: string;
  offeringId?: { code?: string; name?: string };
  teacherId?: { name?: string; email?: string };
  date: string;
  period: number;
  topic?: string;
  counts?: { present?: number; absent?: number; leave?: number; total?: number };
  extraClassStatus: "pending" | "approved" | "rejected";
  extraClassReviewNote?: string;
  createdAt?: string;
}

interface LeaveItem {
  _id: string;
  studentId?: { name?: string; email?: string; rollNo?: string };
  fromDate: string;
  toDate: string;
  type: "medical" | "personal" | "official";
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewNote?: string;
  createdAt?: string;
}

interface RejectTarget {
  type: TabKey;
  id: string;
  label: string;
}

export function ApprovalsInbox({ onCountsChange }: { onCountsChange?: (total: number) => void }) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<TabKey>("users");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [users, setUsers] = useState<PendingUser[]>([]);
  const [corrections, setCorrections] = useState<CorrectionItem[]>([]);
  const [extraClasses, setExtraClasses] = useState<ExtraClassItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);
  const [rejectTarget, setRejectTarget] = useState<RejectTarget | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, cRes, eRes, lRes, cntRes] = await Promise.all([
        api.get("/users", { params: { status: "pending", limit: 100 } }),
        api.get("/attendance/corrections"),
        api.get("/attendance/sessions", { params: { isExtraClass: "true", limit: 100 } }),
        api.get("/attendance/leaves"),
        api.get("/attendance/approvals/counts"),
      ]);
      setUsers(uRes.data.data || []);
      setCorrections(cRes.data.data || []);
      setExtraClasses(eRes.data.data || []);
      setLeaves(lRes.data.data || []);
      const total =
        (cntRes.data.data?.pendingUsers || 0) +
        (cntRes.data.data?.pendingCorrections || 0) +
        (cntRes.data.data?.pendingExtraClasses || 0) +
        (cntRes.data.data?.pendingLeaves || 0);
      onCountsChange?.(total);
    } catch (err) {
      showToast(errMsg(err as never), "error");
    } finally {
      setLoading(false);
    }
  }, [onCountsChange, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const pendingCorrCount = corrections.filter((c) => c.status === "pending").length;
  const pendingExtraCount = extraClasses.filter((e) => e.extraClassStatus === "pending").length;
  const pendingLeaveCount = leaves.filter((l) => l.status === "pending").length;

  const approveUser = async (u: PendingUser) => {
    setBusyId(u._id);
    try {
      await api.post(`/users/${u._id}/approve`);
      showToast(`Approved ${u.name}`, "success");
      await loadAll();
    } catch (err) {
      showToast(errMsg(err as never), "error");
    } finally {
      setBusyId(null);
    }
  };

  const approveCorrection = async (c: CorrectionItem) => {
    setBusyId(c._id);
    try {
      await api.post(`/attendance/corrections/${c._id}/review`, { decision: "approved" });
      showToast("Correction approved and attendance % updated", "success");
      await loadAll();
    } catch (err) {
      showToast(errMsg(err as never), "error");
    } finally {
      setBusyId(null);
    }
  };

  const approveExtra = async (e: ExtraClassItem) => {
    setBusyId(e._id);
    try {
      await api.post(`/attendance/sessions/${e._id}/approve-extra`, { decision: "approved" });
      showToast("Extra class approved and summaries updated", "success");
      await loadAll();
    } catch (err) {
      showToast(errMsg(err as never), "error");
    } finally {
      setBusyId(null);
    }
  };

  const approveLeave = async (l: LeaveItem) => {
    setBusyId(l._id);
    try {
      await api.post(`/attendance/leaves/${l._id}/review`, { decision: "approved" });
      showToast(`Leave approved for ${l.studentId?.name || "student"}`, "success");
      await loadAll();
    } catch (err) {
      showToast(errMsg(err as never), "error");
    } finally {
      setBusyId(null);
    }
  };

  const confirmReject = async (reason: string) => {
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    try {
      if (rejectTarget.type === "users") {
        await api.post(`/users/${rejectTarget.id}/reject`, { reason });
      } else if (rejectTarget.type === "corrections") {
        await api.post(`/attendance/corrections/${rejectTarget.id}/review`, {
          decision: "rejected",
          reviewNote: reason,
        });
      } else if (rejectTarget.type === "leaves") {
        await api.post(`/attendance/leaves/${rejectTarget.id}/review`, {
          decision: "rejected",
          reviewNote: reason,
        });
      } else {
        await api.post(`/attendance/sessions/${rejectTarget.id}/approve-extra`, {
          decision: "rejected",
          reviewNote: reason,
        });
      }
      showToast("Request rejected", "info");
      setRejectTarget(null);
      await loadAll();
    } catch (err) {
      showToast(errMsg(err as never), "error");
    } finally {
      setBusyId(null);
    }
  };

  const badgeTone = (status: string) =>
    status === "approved" ? "success" : status === "rejected" ? "danger" : "warning";

  return (
    <div>
      <div className="chips" role="tablist" aria-label="Approvals categories">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "users"}
          className={subTab === "users" ? "chip active" : "chip"}
          onClick={() => setSubTab("users")}
        >
          Pending Users ({users.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "corrections"}
          className={subTab === "corrections" ? "chip active" : "chip"}
          onClick={() => setSubTab("corrections")}
        >
          Attendance Corrections ({pendingCorrCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "extra"}
          className={subTab === "extra" ? "chip active" : "chip"}
          onClick={() => setSubTab("extra")}
        >
          Extra-Class Requests ({pendingExtraCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "leaves"}
          className={subTab === "leaves" ? "chip active" : "chip"}
          onClick={() => setSubTab("leaves")}
        >
          Leave Requests ({pendingLeaveCount})
        </button>
      </div>

      {loading && (
        <div className="stack" style={{ marginTop: 12 }}>
          <Skeleton height={88} />
          <Skeleton height={88} />
        </div>
      )}

      {!loading && subTab === "users" && (
        <div className="stack">
          {!users.length && (
            <EmptyState
              title="No pending user registrations"
              description="All student and teacher requests in your scope have been reviewed."
            />
          )}
          {users.map((u) => (
            <div key={u._id} className="panel">
              <div className="row" style={{ justifyContent: "space-between", marginTop: 0 }}>
                <div>
                  <b>{u.name}</b> <small className="muted">({u.email})</small>
                </div>
                <StatusBadge label={u.role} tone="warning" />
              </div>
              <p className="muted" style={{ margin: "4px 0" }}>
                Dept: <b>{u.departmentId?.code || u.department || "-"}</b>
                {u.rollNo ? ` | Roll: ${u.rollNo}` : ""}
                {u.batch ? ` | Batch: ${u.batch}` : ""}
                {u.semester ? ` | Sem ${u.semester}` : ""}
              </p>
              <p className="muted" style={{ margin: "4px 0" }}>
                Requested: {u.createdAt ? new Date(u.createdAt).toLocaleString() : "-"}
              </p>
              <div className="row">
                <button disabled={busyId === u._id} onClick={() => approveUser(u)}>
                  Approve
                </button>
                <button
                  type="button"
                  className="btn-danger"
                  disabled={busyId === u._id}
                  onClick={() => setRejectTarget({ type: "users", id: u._id, label: u.name })}
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && subTab === "corrections" && (
        <div className="stack">
          {!corrections.length && (
            <EmptyState
              title="No attendance correction requests"
              description="When students or teachers request attendance edits, they will appear here."
            />
          )}
          {corrections.map((c) => (
            <div key={c._id} className="panel">
              <div className="row" style={{ justifyContent: "space-between", marginTop: 0 }}>
                <div>
                  <b>{c.requestedBy?.name || "Student"}</b>{" "}
                  <small className="muted">({c.requestedBy?.email || c.studentId?.email || "-"})</small>
                </div>
                <StatusBadge label={c.status} tone={badgeTone(c.status)} />
              </div>
              <p style={{ margin: "4px 0" }}>
                <b>{c.offeringId?.code || "Subject"}</b> — {c.offeringId?.name || ""} |{" "}
                {c.sessionId?.date || "-"} Period {c.sessionId?.period ?? "-"}
                {c.proposedStatus ? ` → mark as "${c.proposedStatus}"` : ""}
              </p>
              <p className="muted" style={{ margin: "4px 0" }}>
                <b>Reason:</b> {c.reason}
              </p>
              <p className="muted" style={{ margin: "4px 0" }}>
                Submitted: {c.createdAt ? new Date(c.createdAt).toLocaleString() : "-"}
              </p>
              {c.reviewNote && (
                <p className="msg" style={{ margin: "6px 0" }}>
                  Reviewer note: {c.reviewNote}
                </p>
              )}
              {c.status === "pending" && (
                <div className="row">
                  <button disabled={busyId === c._id} onClick={() => approveCorrection(c)}>
                    Approve
                  </button>
                  <button
                    type="button"
                    className="btn-danger"
                    disabled={busyId === c._id}
                    onClick={() =>
                      setRejectTarget({
                        type: "corrections",
                        id: c._id,
                        label: `${c.offeringId?.code || "class"} correction`,
                      })
                    }
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!loading && subTab === "extra" && (
        <div className="stack">
          {!extraClasses.length && (
            <EmptyState
              title="No extra-class requests"
              description="Extra classes submitted by teachers awaiting approval appear here."
            />
          )}
          {extraClasses.map((e) => (
            <div key={e._id} className="panel">
              <div className="row" style={{ justifyContent: "space-between", marginTop: 0 }}>
                <div>
                  <b>{e.teacherId?.name || "Teacher"}</b>{" "}
                  <small className="muted">({e.teacherId?.email || "-"})</small>
                </div>
                <StatusBadge label={e.extraClassStatus} tone={badgeTone(e.extraClassStatus)} />
              </div>
              <p style={{ margin: "4px 0" }}>
                <b>{e.offeringId?.code || "Subject"}</b> — {e.offeringId?.name || ""} | {e.date} Period {e.period}
              </p>
              <p className="muted" style={{ margin: "4px 0" }}>
                Topic/Reason: <b>{e.topic || "Extra class"}</b>
                {e.counts ? ` | Present: ${e.counts.present ?? 0}/${e.counts.total ?? 0}` : ""}
              </p>
              {e.extraClassReviewNote && (
                <p className="msg" style={{ margin: "6px 0" }}>
                  Reviewer note: {e.extraClassReviewNote}
                </p>
              )}
              {e.extraClassStatus === "pending" && (
                <div className="row">
                  <button disabled={busyId === e._id} onClick={() => approveExtra(e)}>
                    Approve
                  </button>
                  <button
                    type="button"
                    className="btn-danger"
                    disabled={busyId === e._id}
                    onClick={() =>
                      setRejectTarget({
                        type: "extra",
                        id: e._id,
                        label: `${e.offeringId?.code || "extra class"} on ${e.date}`,
                      })
                    }
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!loading && subTab === "leaves" && (
        <div className="stack">
          {!leaves.length && (
            <EmptyState
              title="No leave requests"
              description="Student medical, personal, and official leave requests will appear here."
            />
          )}
          {leaves.map((l) => (
            <div key={l._id} className="panel">
              <div className="row" style={{ justifyContent: "space-between", marginTop: 0 }}>
                <div>
                  <b>{l.studentId?.name || "Student"}</b>{" "}
                  <small className="muted">({l.studentId?.rollNo || l.studentId?.email || "-"})</small>
                </div>
                <StatusBadge label={l.status} tone={badgeTone(l.status)} />
              </div>
              <p style={{ margin: "4px 0" }}>
                <StatusBadge label={l.type} tone="default" />{" "}
                <b>{l.fromDate}</b> to <b>{l.toDate}</b>
              </p>
              <p className="muted" style={{ margin: "4px 0" }}>
                <b>Reason:</b> {l.reason}
              </p>
              {l.reviewNote && (
                <p className="msg" style={{ margin: "6px 0" }}>
                  Reviewer note: {l.reviewNote}
                </p>
              )}
              {l.status === "pending" && (
                <div className="row">
                  <button disabled={busyId === l._id} onClick={() => approveLeave(l)}>
                    Approve
                  </button>
                  <button
                    type="button"
                    className="btn-danger"
                    disabled={busyId === l._id}
                    onClick={() =>
                      setRejectTarget({
                        type: "leaves",
                        id: l._id,
                        label: `${l.studentId?.name || "student"} leave request`,
                      })
                    }
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <RejectDialog
        open={Boolean(rejectTarget)}
        title={`Reject ${rejectTarget?.label || "request"}`}
        description="Provide a clear reason so the requester sees why it was rejected in their notifications and request history."
        busy={busyId !== null}
        onConfirm={confirmReject}
        onCancel={() => setRejectTarget(null)}
      />
    </div>
  );
}
