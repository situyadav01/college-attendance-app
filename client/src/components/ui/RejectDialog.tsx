import React, { useState } from "react";
import { rejectUserSchema } from "@attendance/shared";

interface RejectDialogProps {
  open: boolean;
  title: string;
  description: string;
  busy?: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

export function RejectDialog({
  open,
  title,
  description,
  busy = false,
  onConfirm,
  onCancel,
}: RejectDialogProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = rejectUserSchema.safeParse({ reason });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Rejection reason is required");
      return;
    }
    setError("");
    const value = parsed.data.reason;
    setReason("");
    onConfirm(value);
  };

  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reject-dialog-title"
      onClick={onCancel}
    >
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3 id="reject-dialog-title">{title}</h3>
          <button type="button" className="btn-outline" onClick={onCancel}>
            Cancel
          </button>
        </div>
        <p className="muted">{description}</p>
        <form className="stack" onSubmit={submit}>
          <label htmlFor="reject-reason-input">
            <b>Rejection reason (required)</b>
          </label>
          <textarea
            id="reject-reason-input"
            rows={3}
            placeholder="Explain why this request is rejected..."
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) setError("");
            }}
            style={{
              padding: "8px 10px",
              borderRadius: 6,
              border: "1px solid var(--border)",
              background: "var(--surface)",
              color: "var(--text)",
              fontFamily: "inherit",
            }}
            autoFocus
            required
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button type="button" className="btn-outline" onClick={onCancel}>
              Cancel
            </button>
            <button type="submit" className="btn-danger" disabled={busy}>
              {busy ? "Rejecting..." : "Confirm Reject"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
