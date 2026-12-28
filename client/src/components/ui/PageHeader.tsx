import React from "react";
import { cn } from "../../lib/utils";

export function PageHeader({
  title,
  description,
  meta,
  action,
  className,
}: {
  title: string;
  description?: string;
  meta?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 mb-5 border-b border-border",
        className
      )}
    >
      <div className="min-w-0">
        {meta && <div className="text-xs font-medium text-fg-muted mb-1">{meta}</div>}
        <h1 className="m-0 text-xl sm:text-2xl font-bold tracking-tight text-fg leading-tight">
          {title}
        </h1>
        {description && (
          <p className="m-0 mt-1 text-sm text-fg-muted max-w-2xl">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
    </div>
  );
}
