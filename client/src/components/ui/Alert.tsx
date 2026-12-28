import React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "../../lib/utils";

const alertVariants = cva(
  "flex items-start gap-3 rounded-lg border px-4 py-3 text-sm leading-snug",
  {
    variants: {
      tone: {
        info: "bg-info-soft border-info-border text-info-fg",
        success: "bg-success-soft border-success-border text-success-fg",
        warning: "bg-warning-soft border-warning-border text-warning-fg",
        danger: "bg-danger-soft border-danger-border text-danger-fg",
      },
    },
    defaultVariants: { tone: "info" },
  }
);

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {
  title?: string;
  action?: React.ReactNode;
  onDismiss?: () => void;
}

export function Alert({
  tone = "info",
  title,
  action,
  onDismiss,
  className,
  children,
  ...props
}: AlertProps) {
  const Icon =
    tone === "success"
      ? CheckCircle2
      : tone === "warning"
      ? AlertTriangle
      : tone === "danger"
      ? AlertCircle
      : Info;

  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(alertVariants({ tone }), className)}
      {...props}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        {title && <p className="m-0 font-semibold">{title}</p>}
        <div className={cn(title && "mt-0.5 opacity-95")}>{children}</div>
        {action && <div className="mt-2">{action}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss alert"
          className="shrink-0 bg-transparent border-0 text-current opacity-70 hover:opacity-100 hover:bg-black/5 rounded-sm p-1 h-7 w-7"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
