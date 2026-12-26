import React from "react";

interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "default" | "success" | "warning" | "danger";
}

export function StatCard({ label, value, hint, tone = "default" }: StatCardProps) {
  const toneColor =
    tone === "danger"
      ? "var(--danger)"
      : tone === "success"
      ? "var(--success)"
      : tone === "warning"
      ? "var(--warning)"
      : "var(--primary)";

  return (
    <div
      className="card"
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius-md)",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      <h1 style={{ color: toneColor, margin: 0 }}>{value}</h1>
      <p style={{ color: "var(--text-muted)", margin: "4px 0 0" }}>{label}</p>
      {hint && <small style={{ color: "var(--text-muted)" }}>{hint}</small>}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      style={{
        padding: "28px 16px",
        textAlign: "center",
        background: "var(--surface)",
        border: "1px dashed var(--border)",
        borderRadius: "var(--radius-md)",
        color: "var(--text-muted)",
      }}
    >
      <h3 style={{ color: "var(--text)", marginTop: 0 }}>{title}</h3>
      {description && <p style={{ margin: "6px 0 12px" }}>{description}</p>}
      {action}
    </div>
  );
}

export function Skeleton({ height = 20, width = "100%" }: { height?: number; width?: string | number }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      style={{
        height,
        width,
        borderRadius: "var(--radius-sm)",
        background: "var(--surface-muted)",
        opacity: 0.75,
      }}
    />
  );
}

export function ThemeToggle() {
  const [dark, setDark] = React.useState(
    () => typeof document !== "undefined" && document.documentElement.dataset.theme === "dark"
  );

  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    localStorage.setItem("attendance_theme", next ? "dark" : "light");
  };

  return (
    <button type="button" className="btn-outline" onClick={toggle} aria-label="Toggle color theme">
      <span aria-hidden="true">{dark ? "☀" : "☾"}</span>
      <span>{dark ? "Light" : "Dark"}</span>
    </button>
  );
}

export function StatusBadge({
  label,
  tone = "default",
}: {
  label: string;
  tone?: "default" | "success" | "warning" | "danger";
}) {
  const bg =
    tone === "success"
      ? "var(--success-soft)"
      : tone === "warning"
      ? "var(--warning-soft)"
      : tone === "danger"
      ? "var(--danger-soft)"
      : "var(--primary-soft)";
  const color =
    tone === "success"
      ? "var(--success)"
      : tone === "warning"
      ? "var(--warning)"
      : tone === "danger"
      ? "var(--danger)"
      : "var(--primary)";

  return (
    <span
      style={{
        display: "inline-block",
        padding: "2px 10px",
        borderRadius: 999,
        fontSize: "0.78rem",
        fontWeight: 600,
        background: bg,
        color,
      }}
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
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="confirm-title" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 id="confirm-title">{title}</h3>
        <p className="muted">{message}</p>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn-outline" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn-danger" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
