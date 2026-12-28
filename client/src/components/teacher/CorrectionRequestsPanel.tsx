import { useCallback, useEffect, useState } from "react";
import { Check, ClipboardCheck, X } from "lucide-react";
import api from "../../api/axios";
import { errMsg } from "../../utils/constants";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { EmptyState, Skeleton, StatusBadge } from "../ui/primitives";
import { RejectDialog } from "../ui/RejectDialog";
import { useToast } from "../ui/Toast";

interface CorrectionItem {
  _id: string;
  requestedBy?: { name?: string; email?: string; rollNo?: string };
  offeringId?: { code?: string; name?: string };
  sessionId?: { date?: string; period?: number };
  proposedStatus?: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewNote?: string;
  createdAt?: string;
}

export function CorrectionRequestsPanel({ onCountChange }: { onCountChange?: (n: number) => void }) {
  const { showToast } = useToast();
  const [items, setItems] = useState<CorrectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/attendance/corrections");
      const list: CorrectionItem[] = data.data || [];
      setItems(list);
      onCountChange?.(list.filter((x) => x.status === "pending").length);
    } catch (err) {
      showToast(errMsg(err as never), "error");
    } finally {
      setLoading(false);
    }
  }, [onCountChange, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const approve = async (id: string) => {
    setBusyId(id);
    try {
      await api.post(`/attendance/corrections/${id}/review`, { decision: "approved" });
      showToast("Correction approved and attendance % updated", "success");
      await load();
    } catch (err) {
      showToast(errMsg(err as never), "error");
    } finally {
      setBusyId(null);
    }
  };

  const confirmReject = async (reason: string) => {
    if (!rejectId) return;
    setBusyId(rejectId);
    try {
      await api.post(`/attendance/corrections/${rejectId}/review`, {
        decision: "rejected",
        reviewNote: reason,
      });
      showToast("Correction request rejected", "info");
      setRejectId(null);
      await load();
    } catch (err) {
      showToast(errMsg(err as never), "error");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton height={124} />
        <Skeleton height={124} />
      </div>
    );
  }

  if (!items.length) {
    return (
      <EmptyState
        icon={<ClipboardCheck className="h-5 w-5" />}
        title="No correction requests for your classes"
        description="Student attendance correction requests for your assigned subjects will appear here."
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {items.map((c) => (
        <div
          key={c._id}
          className="panel !m-0 rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4"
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
                  {c.requestedBy?.email || "—"}
                </p>
              </div>
            </div>
            <StatusBadge
              label={c.status}
              tone={c.status === "approved" ? "success" : c.status === "rejected" ? "danger" : "warning"}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2">
              <div className="text-[11px] font-medium uppercase tracking-wider text-fg-muted">Subject</div>
              <div className="mt-0.5 text-sm font-semibold text-fg">{c.offeringId?.code || "—"}</div>
            </div>
            <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2">
              <div className="text-[11px] font-medium uppercase tracking-wider text-fg-muted">Date</div>
              <div className="mt-0.5 text-sm font-semibold text-fg tabular-nums">{c.sessionId?.date || "—"}</div>
            </div>
            <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2">
              <div className="text-[11px] font-medium uppercase tracking-wider text-fg-muted">Period</div>
              <div className="mt-0.5 text-sm font-semibold text-fg tabular-nums">
                {c.sessionId?.period !== undefined ? `P${c.sessionId.period}` : "—"}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2">
              <div className="text-[11px] font-medium uppercase tracking-wider text-fg-muted">Proposed</div>
              <div className="mt-0.5 text-sm font-semibold text-fg uppercase">{c.proposedStatus || "—"}</div>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface-subtle border-l-4 border-l-primary px-3.5 py-2.5 text-sm text-fg-secondary">
            <span className="text-xs font-semibold uppercase tracking-wider text-fg-muted block mb-0.5">
              Reason
            </span>
            {c.reason}
          </div>

          {c.reviewNote && (
            <div className="rounded-lg border border-info-border bg-info-soft px-3.5 py-2 text-xs text-info-fg">
              <b>Note:</b> {c.reviewNote}
            </div>
          )}

          {c.status === "pending" && (
            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={busyId === c._id}
                disabled={busyId === c._id}
                onClick={() => approve(c._id)}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Approve
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                disabled={busyId === c._id}
                onClick={() => setRejectId(c._id)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Reject
              </Button>
            </div>
          )}
        </div>
      ))}

      <RejectDialog
        open={Boolean(rejectId)}
        title="Reject correction request"
        description="The student will see this reason in their notifications and request list."
        busy={busyId !== null}
        onConfirm={confirmReject}
        onCancel={() => setRejectId(null)}
      />
    </div>
  );
}
