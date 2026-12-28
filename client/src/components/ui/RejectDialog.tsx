import React, { useEffect, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AlertTriangle, X } from "lucide-react";
import { Button } from "./Button";
import { Textarea } from "./Input";

interface RejectDialogProps {
  open: boolean;
  title: string;
  description?: string;
  busy?: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

const QUICK_REASONS = [
  "Incomplete or unclear details",
  "Wrong branch or roll number",
  "Not enrolled in this department",
  "Duplicate request",
];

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

  useEffect(() => {
    if (open) {
      setReason("");
      setError("");
    }
  }, [open]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setError("Please enter a rejection reason (at least 3 characters).");
      return;
    }
    onConfirm(trimmed);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="erp-dialog-overlay fixed inset-0 z-[90] bg-slate-950/55 backdrop-blur-[2px]" />
        <DialogPrimitive.Content className="erp-dialog-content fixed left-1/2 top-1/2 z-[95] w-[calc(100vw-24px)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-surface-elevated p-6 shadow-xl focus:outline-none">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="h-10 w-10 rounded-xl bg-danger-soft text-danger border border-danger-border inline-grid place-items-center shrink-0"
              >
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div>
                <DialogPrimitive.Title className="m-0 text-base font-bold text-fg leading-snug">
                  {title}
                </DialogPrimitive.Title>
                {description && (
                  <DialogPrimitive.Description className="m-0 mt-1 text-sm text-fg-muted leading-relaxed">
                    {description}
                  </DialogPrimitive.Description>
                )}
              </div>
            </div>
            <DialogPrimitive.Close
              aria-label="Close dialog"
              className="bg-transparent border-0 text-fg-muted hover:bg-surface-muted hover:text-fg rounded-md p-1.5 h-8 w-8 inline-grid place-items-center shrink-0"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>

          <form onSubmit={submit} className="mt-5 flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-fg-muted">
                Quick reasons
              </span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_REASONS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setReason(preset);
                      if (error) setError("");
                    }}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      reason === preset
                        ? "border-danger bg-danger-soft text-danger"
                        : "border-border bg-surface-subtle text-fg-secondary hover:bg-surface-hover"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="reject-reason-input" className="text-sm font-medium text-fg-secondary">
                Reason for rejection <span className="text-danger">*</span>
              </label>
              <Textarea
                id="reject-reason-input"
                rows={3}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (error) setError("");
                }}
                placeholder="Explain clearly why this request is rejected..."
                invalid={Boolean(error)}
              />
            </div>

            {error && (
              <p role="alert" className="m-0 rounded-md border border-danger-border bg-danger-soft px-3 py-2 text-xs font-medium text-danger-fg">
                {error}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-border">
              <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" loading={busy} disabled={busy}>
                Confirm Reject
              </Button>
            </div>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
