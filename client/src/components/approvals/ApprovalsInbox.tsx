import { useCallback, useEffect, useState } from "react";
import {
  CalendarPlus,
  Check,
  ClipboardCheck,
  FileText,
  Mail,
  RefreshCw,
  UserPlus,
  X,
} from "lucide-react";
import api from "../../api/axios";
import { errMsg } from "../../utils/constants";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { EmptyState, Skeleton, StatusBadge } from "../ui/primitives";
import { RejectDialog } from "../ui/RejectDialog";
import { useToast } from "../ui/Toast";
import { cn } from "../../lib/utils";

type TabKey = "users" | "corrections" | "extra" | "leaves";

interface PendingUser {
  _id: string;
  name: string;
  email: string;
  role: string;
  rollNo?: string;
  batch?: string;
  semester?: number;
  branch?: string;
  department?: string;
  emailVerified?: boolean;
  claimPendingReview?: boolean;
  pendingClaimEmail?: string;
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

function DetailCell({ label, value, mono = false }: { label: string; value?: string | number | null; mono?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2 min-w-0">
      <div className="text-xs font-medium text-fg-muted">{label}</div>
      <div className={cn("mt-0.5 text-sm font-semibold text-fg truncate", mono && "tabular-nums")}>
        {value !== undefined && value !== null && String(value).trim() !== "" ? value : "—"}
      </div>
    </div>
  );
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
  const totalPending = users.length + pendingCorrCount + pendingExtraCount + pendingLeaveCount;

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

  const tabItems: Array<{ key: TabKey; label: string; count: number; Icon: typeof UserPlus }> = [
    { key: "users", label: "Pending Users", count: users.length, Icon: UserPlus },
    { key: "corrections", label: "Attendance Corrections", count: pendingCorrCount, Icon: ClipboardCheck },
    { key: "extra", label: "Extra-Class Requests", count: pendingExtraCount, Icon: CalendarPlus },
    { key: "leaves", label: "Leave Requests", count: pendingLeaveCount, Icon: FileText },
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* Header strip */}
      <div className="rounded-xl border border-border bg-surface p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="m-0 text-base font-bold text-fg">Approvals Inbox</h3>
          <p className="m-0 mt-0.5 text-sm text-fg-muted">
            {totalPending === 0
              ? "You are all caught up — no pending actions right now."
              : `${totalPending} pending request${totalPending === 1 ? "" : "s"} waiting for your review.`}
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={loadAll} disabled={loading}>
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {/* Category tabs */}
      <div
        role="tablist"
        aria-label="Approvals categories"
        className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2"
      >
        {tabItems.map(({ key, label, count, Icon }) => {
          const active = subTab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(key)}
              className={cn(
                "inline-flex items-center justify-between sm:justify-start gap-2 rounded-lg sm:rounded-full border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer min-h-[44px] sm:min-h-[38px] min-w-0",
                active
                  ? "bg-sidebar text-white border-sidebar"
                  : "bg-surface text-fg-secondary border-border-strong hover:bg-surface-hover hover:text-fg"
              )}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums leading-none shrink-0",
                  active
                    ? "bg-white/20 text-white"
                    : count > 0
                    ? "bg-warning-soft text-warning-fg"
                    : "bg-surface-muted text-fg-muted"
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {loading && (
        <div className="flex flex-col gap-3">
          <Skeleton height={132} />
          <Skeleton height={132} />
        </div>
      )}

      {/* Pending Users */}
      {!loading && subTab === "users" && (
        <div className="flex flex-col gap-3">
          {!users.length && (
            <EmptyState
              icon={<UserPlus className="h-5 w-5" />}
              title="No pending user registrations"
              description="All student and teacher requests in your department have been reviewed."
            />
          )}
          {users.map((u) => {
            const deptLabel = u.departmentId?.code || u.department || u.branch || "—";
            return (
              <div
                key={u._id}
                className="panel !m-0 rounded-xl border border-border bg-surface p-5 shadow-xs hover:border-border-strong transition-colors flex flex-col gap-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={u.name} size="lg" />
                    <div className="min-w-0">
                      <h4 className="m-0 text-base font-bold text-fg truncate">{u.name}</h4>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-fg-muted truncate">
                        <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{u.email || u.pendingClaimEmail || "No email saved"}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <StatusBadge label={u.role} tone="default" />
                    {u.claimPendingReview ? (
                      <StatusBadge label="Claim review" tone="warning" />
                    ) : u.emailVerified ? (
                      <StatusBadge label="Email verified" tone="success" />
                    ) : (
                      <StatusBadge label="OTP pending" tone="warning" />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <DetailCell label="Department" value={deptLabel} />
                  {u.role === "student" ? (
                    <>
                      <DetailCell label="Roll No" value={u.rollNo} mono />
                      <DetailCell label="Batch" value={u.batch} mono />
                      <DetailCell label="Semester" value={u.semester ? `Sem ${u.semester}` : "—"} mono />
                    </>
                  ) : (
                    <>
                      <DetailCell label="Type" value="Faculty" />
                      <DetailCell label="Status" value="Pending approval" />
                      <DetailCell
                        label="Requested"
                        value={u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "—"}
                        mono
                      />
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
                  <span className="text-xs text-fg-muted tabular-nums">
                    Requested: {u.createdAt ? new Date(u.createdAt).toLocaleString() : "—"}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      className="min-h-[42px] bg-success border-success text-white hover:bg-success/90"
                      loading={busyId === u._id}
                      disabled={busyId === u._id}
                      onClick={() => approveUser(u)}
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Approve
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-[42px] border-danger-border text-danger hover:bg-danger-soft"
                      disabled={busyId === u._id}
                      onClick={() => setRejectTarget({ type: "users", id: u._id, label: u.name })}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Reject
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Attendance Corrections */}
      {!loading && subTab === "corrections" && (
        <div className="flex flex-col gap-3">
          {!corrections.length && (
            <EmptyState
              icon={<ClipboardCheck className="h-5 w-5" />}
              title="No attendance correction requests"
              description="When students or teachers request attendance edits, they will appear here."
            />
          )}
          {corrections.map((c) => (
            <div
              key={c._id}
              className="panel !m-0 rounded-xl border border-border bg-surface p-5 shadow-xs hover:border-border-strong transition-colors flex flex-col gap-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={c.requestedBy?.name || "Student"} size="md" />
                  <div className="min-w-0">
                    <h4 className="m-0 text-sm font-bold text-fg truncate">
                      {c.requestedBy?.name || "Student"}
                    </h4>
                    <p className="m-0 text-xs text-fg-muted truncate">
                      {c.requestedBy?.rollNo ? `${c.requestedBy.rollNo} · ` : ""}
                      {c.requestedBy?.email || c.studentId?.email || "—"}
                    </p>
                  </div>
                </div>
                <StatusBadge label={c.status} tone={badgeTone(c.status)} />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <DetailCell label="Subject" value={c.offeringId?.code || "—"} />
                <DetailCell label="Date" value={c.sessionId?.date || "—"} mono />
                <DetailCell label="Period" value={c.sessionId?.period !== undefined ? `P${c.sessionId.period}` : "—"} mono />
                <DetailCell label="Proposed" value={c.proposedStatus ? c.proposedStatus.toUpperCase() : "—"} />
              </div>

              <div className="rounded-lg border border-border bg-surface-subtle border-l-4 border-l-primary px-3.5 py-2.5 text-sm text-fg-secondary">
                <span className="text-xs font-semibold text-fg-muted block mb-0.5">
                  Reason
                </span>
                {c.reason}
              </div>

              {c.reviewNote && (
                <div className="rounded-lg border border-info-border bg-info-soft px-3.5 py-2 text-xs text-info-fg">
                  <b>Reviewer note:</b> {c.reviewNote}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
                <span className="text-xs text-fg-muted tabular-nums">
                  Submitted: {c.createdAt ? new Date(c.createdAt).toLocaleString() : "—"}
                </span>
                {c.status === "pending" && (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      className="min-h-[42px] bg-success border-success text-white hover:bg-success/90"
                      loading={busyId === c._id}
                      disabled={busyId === c._id}
                      onClick={() => approveCorrection(c)}
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Approve
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-[42px] border-danger-border text-danger hover:bg-danger-soft"
                      disabled={busyId === c._id}
                      onClick={() =>
                        setRejectTarget({
                          type: "corrections",
                          id: c._id,
                          label: `${c.offeringId?.code || "class"} correction`,
                        })
                      }
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Reject
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Extra-Class Requests */}
      {!loading && subTab === "extra" && (
        <div className="flex flex-col gap-3">
          {!extraClasses.length && (
            <EmptyState
              icon={<CalendarPlus className="h-5 w-5" />}
              title="No extra-class requests"
              description="Extra classes submitted by teachers awaiting approval appear here."
            />
          )}
          {extraClasses.map((e) => (
            <div
              key={e._id}
              className="panel !m-0 rounded-xl border border-border bg-surface p-5 shadow-xs hover:border-border-strong transition-colors flex flex-col gap-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={e.teacherId?.name || "Teacher"} size="md" />
                  <div className="min-w-0">
                    <h4 className="m-0 text-sm font-bold text-fg truncate">
                      {e.teacherId?.name || "Teacher"}
                    </h4>
                    <p className="m-0 text-xs text-fg-muted truncate">{e.teacherId?.email || "—"}</p>
                  </div>
                </div>
                <StatusBadge label={e.extraClassStatus} tone={badgeTone(e.extraClassStatus)} />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <DetailCell label="Subject" value={e.offeringId?.code || "—"} />
                <DetailCell label="Date" value={e.date} mono />
                <DetailCell label="Period" value={`P${e.period}`} mono />
                <DetailCell
                  label="Present"
                  value={e.counts ? `${e.counts.present ?? 0}/${e.counts.total ?? 0}` : "—"}
                  mono
                />
              </div>

              <div className="rounded-lg border border-border bg-surface-subtle border-l-4 border-l-primary px-3.5 py-2.5 text-sm text-fg-secondary">
                <span className="text-xs font-semibold text-fg-muted block mb-0.5">
                  Topic / Reason
                </span>
                {e.topic || "Extra class"}
              </div>

              {e.extraClassReviewNote && (
                <div className="rounded-lg border border-info-border bg-info-soft px-3.5 py-2 text-xs text-info-fg">
                  <b>Reviewer note:</b> {e.extraClassReviewNote}
                </div>
              )}

              {e.extraClassStatus === "pending" && (
                <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-border">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    className="min-h-[42px] bg-success border-success text-white hover:bg-success/90"
                    loading={busyId === e._id}
                    disabled={busyId === e._id}
                    onClick={() => approveExtra(e)}
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Approve
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-[42px] border-danger-border text-danger hover:bg-danger-soft"
                    disabled={busyId === e._id}
                    onClick={() =>
                      setRejectTarget({
                        type: "extra",
                        id: e._id,
                        label: `${e.offeringId?.code || "extra class"} on ${e.date}`,
                      })
                    }
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    Reject
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Leave Requests */}
      {!loading && subTab === "leaves" && (
        <div className="flex flex-col gap-3">
          {!leaves.length && (
            <EmptyState
              icon={<FileText className="h-5 w-5" />}
              title="No leave requests"
              description="Student medical, personal, and official leave requests will appear here."
            />
          )}
          {leaves.map((l) => (
            <div
              key={l._id}
              className="panel !m-0 rounded-xl border border-border bg-surface p-5 shadow-xs hover:border-border-strong transition-colors flex flex-col gap-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={l.studentId?.name || "Student"} size="md" />
                  <div className="min-w-0">
                    <h4 className="m-0 text-sm font-bold text-fg truncate">
                      {l.studentId?.name || "Student"}
                    </h4>
                    <p className="m-0 text-xs text-fg-muted truncate">
                      {l.studentId?.rollNo ? `${l.studentId.rollNo} · ` : ""}
                      {l.studentId?.email || "—"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusBadge label={l.type} tone="default" />
                  <StatusBadge label={l.status} tone={badgeTone(l.status)} />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <DetailCell label="From" value={l.fromDate} mono />
                <DetailCell label="To" value={l.toDate} mono />
                <DetailCell label="Category" value={l.type} />
              </div>

              <div className="rounded-lg border border-border bg-surface-subtle border-l-4 border-l-primary px-3.5 py-2.5 text-sm text-fg-secondary">
                <span className="text-xs font-semibold text-fg-muted block mb-0.5">
                  Reason
                </span>
                {l.reason}
              </div>

              {l.reviewNote && (
                <div className="rounded-lg border border-info-border bg-info-soft px-3.5 py-2 text-xs text-info-fg">
                  <b>Reviewer note:</b> {l.reviewNote}
                </div>
              )}

              {l.status === "pending" && (
                <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-border">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    className="min-h-[42px] bg-success border-success text-white hover:bg-success/90"
                    loading={busyId === l._id}
                    disabled={busyId === l._id}
                    onClick={() => approveLeave(l)}
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Approve
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-[42px] border-danger-border text-danger hover:bg-danger-soft"
                    disabled={busyId === l._id}
                    onClick={() =>
                      setRejectTarget({
                        type: "leaves",
                        id: l._id,
                        label: `${l.studentId?.name || "student"} leave request`,
                      })
                    }
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    Reject
                  </Button>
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
