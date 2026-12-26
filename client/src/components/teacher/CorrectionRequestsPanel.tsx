import { useCallback, useEffect, useState } from "react";
import api from "../../api/axios";
import { errMsg } from "../../utils/constants";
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
      <div className="stack">
        <Skeleton height={84} />
        <Skeleton height={84} />
      </div>
    );
  }

  if (!items.length) {
    return (
      <EmptyState
        title="No correction requests for your classes"
        description="Student attendance correction requests for your assigned subjects will appear here."
      />
    );
  }

  return (
    <div className="stack">
      {items.map((c) => (
        <div key={c._id} className="panel">
          <div className="row" style={{ justifyContent: "space-between", marginTop: 0 }}>
            <div>
              <b>{c.requestedBy?.name || "Student"}</b>{" "}
              <small className="muted">({c.requestedBy?.rollNo || c.requestedBy?.email || "-"})</small>
            </div>
            <StatusBadge
              label={c.status}
              tone={c.status === "approved" ? "success" : c.status === "rejected" ? "danger" : "warning"}
            />
          </div>
          <p style={{ margin: "4px 0" }}>
            <b>{c.offeringId?.code}</b> — {c.sessionId?.date} Period {c.sessionId?.period}
            {c.proposedStatus ? ` → mark as "${c.proposedStatus}"` : ""}
          </p>
          <p className="muted" style={{ margin: "4px 0" }}>
            <b>Reason:</b> {c.reason}
          </p>
          {c.reviewNote && <p className="msg">Note: {c.reviewNote}</p>}
          {c.status === "pending" && (
            <div className="row">
              <button disabled={busyId === c._id} onClick={() => approve(c._id)}>
                Approve
              </button>
              <button
                type="button"
                className="btn-danger"
                disabled={busyId === c._id}
                onClick={() => setRejectId(c._id)}
              >
                Reject
              </button>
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
