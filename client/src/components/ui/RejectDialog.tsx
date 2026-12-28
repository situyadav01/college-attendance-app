import React, { useEffect, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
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
        <DialogPrimitive.Content className="erp-dialog-content fixed left-1/2 top-1/2 z-[95] w-[calc(100vw-32px)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface-elevated p-6 shadow-lg focus:outline-none">
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogPrimitive.Title className="m-0 text-base font-semibold text-fg">
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="m-0 mt-1 text-sm text-fg-muted">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              aria-label="Close dialog"
              className="bg-transparent border-0 text-fg-muted hover:bg-surface-muted hover:text-fg rounded-md p-1 h-8 w-8"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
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
              <p role="alert" className="m-0 text-xs font-medium text-danger">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={onCancel} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" loading={busy}>
                Confirm Reject
              </Button>
            </div>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
