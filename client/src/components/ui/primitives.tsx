import React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AlertCircle, Moon, RotateCcw, Sun, X } from "lucide-react";
import { cn } from "../../lib/utils";
import { Button } from "./Button";

interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ReactNode;
  tone?: "default" | "success" | "warning" | "danger";
}

export function StatCard({ label, value, hint, icon, tone = "default" }: StatCardProps) {
  const toneClass =
    tone === "danger"
      ? "text-danger"
      : tone === "success"
      ? "text-success"
      : tone === "warning"
      ? "text-warning"
      : "text-fg";

  const iconBg =
    tone === "danger"
      ? "bg-danger-soft text-danger"
      : tone === "success"
      ? "bg-success-soft text-success"
      : tone === "warning"
      ? "bg-warning-soft text-warning"
      : "bg-primary-soft text-primary";

  return (
    <div className="rounded-lg border border-border bg-surface p-5 shadow-xs transition-colors duration-fast hover:border-border-strong">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="m-0 text-xs font-medium text-fg-muted">{label}</p>
          <p className={cn("m-0 mt-1.5 text-2xl font-bold tracking-tight tabular-nums", toneClass)}>
            {value}
          </p>
        </div>
        {icon && (
          <span
            aria-hidden="true"
            className={cn("h-9 w-9 rounded-md inline-grid place-items-center shrink-0", iconBg)}
          >
            {icon}
          </span>
        )}
      </div>
      {hint && <p className="m-0 mt-2 text-xs text-fg-muted">{hint}</p>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border border-dashed border-border-strong bg-surface px-6 py-10 text-center flex flex-col items-center justify-center",
        className
      )}
    >
      {icon && (
        <span
          aria-hidden="true"
          className="mb-3 h-11 w-11 rounded-full bg-surface-muted text-fg-muted inline-grid place-items-center"
        >
          {icon}
        </span>
      )}
      <h3 className="m-0 text-base font-semibold text-fg">{title}</h3>
      {description && (
        <p className="m-0 mt-1.5 max-w-md text-sm text-fg-muted">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "Could not load this section",
  message,
  onRetry,
  retryLabel = "Try again",
  className,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "rounded-xl border border-danger-border bg-danger-soft/70 px-5 py-6 text-center flex flex-col items-center justify-center",
        className
      )}
    >
      <span
        aria-hidden="true"
        className="mb-3 h-10 w-10 rounded-full bg-surface text-danger border border-danger-border inline-grid place-items-center"
      >
        <AlertCircle className="h-5 w-5" />
      </span>
      <h3 className="m-0 text-sm font-semibold text-danger-fg">{title}</h3>
      <p className="m-0 mt-1 max-w-md text-xs sm:text-sm text-fg-secondary">{message}</p>
      {onRetry && (
        <div className="mt-4">
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {retryLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

export function Skeleton({
  height = 20,
  width = "100%",
  className,
}: {
  height?: number;
  width?: string | number;
  className?: string;
}) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className={cn("erp-skeleton rounded-md", className)}
      style={{ height, width }}
    />
  );
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [dark, setDark] = React.useState(
    () => typeof document !== "undefined" && document.documentElement.dataset.theme === "dark"
  );

  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    try {
      localStorage.setItem("attendance_theme", next ? "dark" : "light");
    } catch {
      // ignore storage errors
    }
  };

  return (
    <Button
      variant="outline"
      size={compact ? "icon" : "sm"}
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      className="h-9"
    >
      {dark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
      {!compact && <span>{dark ? "Light" : "Dark"}</span>}
    </Button>
  );
}

export function StatusBadge({
  label,
  tone = "default",
  className,
}: {
  label: string;
  tone?: "default" | "success" | "warning" | "danger" | "neutral";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        tone === "success" && "bg-success-soft border-success-border text-success-fg",
        tone === "warning" && "bg-warning-soft border-warning-border text-warning-fg",
        tone === "danger" && "bg-danger-soft border-danger-border text-danger-fg",
        tone === "neutral" && "bg-surface-muted border-border text-fg-secondary",
        tone === "default" && "bg-info-soft border-info-border text-info-fg",
        className
      )}
    >
      {label}
    </span>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="erp-dialog-overlay fixed inset-0 z-[90] bg-slate-950/55 backdrop-blur-[2px]" />
        <DialogPrimitive.Content className="erp-dialog-content fixed left-1/2 top-1/2 z-[95] w-[calc(100vw-32px)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface-elevated p-6 shadow-lg focus:outline-none">
          <div className="flex items-start justify-between gap-3">
            <DialogPrimitive.Title className="m-0 text-base font-semibold text-fg">
              {title}
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              aria-label="Close dialog"
              className="bg-transparent border-0 text-fg-muted hover:bg-surface-muted hover:text-fg rounded-md p-1 h-8 w-8"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          <DialogPrimitive.Description className="m-0 mt-2 text-sm text-fg-muted leading-relaxed">
            {message}
          </DialogPrimitive.Description>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={onCancel} disabled={loading}>
              {cancelLabel}
            </Button>
            <Button variant={tone === "danger" ? "danger" : "primary"} onClick={onConfirm} loading={loading}>
              {confirmLabel}
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
