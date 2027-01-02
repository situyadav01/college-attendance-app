import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import { getAttendanceTier } from "../../lib/attendanceScale";
import { cn } from "../../lib/utils";

function TierIcon({ tier, className }: { tier: "good" | "caution" | "risk"; className?: string }) {
  if (tier === "good") return <CheckCircle2 className={className} aria-hidden="true" />;
  if (tier === "caution") return <AlertTriangle className={className} aria-hidden="true" />;
  return <ShieldAlert className={className} aria-hidden="true" />;
}

/**
 * Displays attendance status using the 3-tier scale (>=85 good, 75-84 caution, <75 risk).
 * Always pairs colour with an icon and text label (never colour alone).
 */
export function AttendanceBadge({
  percentage,
  showLabel = true,
  className,
}: {
  percentage: number | null | undefined;
  showLabel?: boolean;
  className?: string;
}) {
  if (percentage == null || Number.isNaN(percentage)) {
    return (
      <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium bg-surface-muted text-fg-muted border border-border", className)}>
        No data
      </span>
    );
  }

  const rounded = Math.round(percentage * 10) / 10;
  const meta = getAttendanceTier(rounded);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums whitespace-nowrap",
        meta.tier === "good" && "bg-att-good-soft border-att-good-border text-att-good",
        meta.tier === "caution" && "bg-att-caution-soft border-att-caution-border text-att-caution",
        meta.tier === "risk" && "bg-att-risk-soft border-att-risk-border text-att-risk",
        className
      )}
    >
      <TierIcon tier={meta.tier} className="h-3.5 w-3.5 shrink-0" />
      <span>{rounded}%</span>
      {showLabel && <span className="font-medium opacity-90">· {meta.shortLabel}</span>}
    </span>
  );
}

/**
 * Compact SVG progress ring for dashboards and student subject cards.
 */
export function ProgressRing({
  value,
  size = 68,
  strokeWidth = 6,
  label,
}: {
  value: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const meta = getAttendanceTier(clamped);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      role="img"
      aria-label={`${label || "Attendance"}: ${Math.round(clamped)}% (${meta.label})`}
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--surface-muted)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={meta.colorVar}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset var(--duration-slow) var(--ease-out)" }}
        />
      </svg>
      <span className="absolute text-xs font-bold tabular-nums text-fg">
        {Math.round(clamped)}%
      </span>
    </div>
  );
}

/**
 * Horizontal progress bar paired with optional target limit marker (e.g. 75%).
 * Uses semantic attendance scale (green/amber/red) for clear visual scanning.
 */
export function ProgressBar({
  value,
  target,
  label,
  height = 10,
  className,
}: {
  value: number;
  target?: number;
  label?: string;
  height?: number;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const meta = getAttendanceTier(clamped);
  const clampedTarget = target != null ? Math.max(0, Math.min(100, target)) : null;

  return (
    <div
      role="progressbar"
      aria-label={label || "Attendance progress"}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      className={cn("relative w-full overflow-hidden rounded-full bg-surface-muted", className)}
      style={{ height }}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-slow ease-out-soft",
          meta.tier === "good" && "bg-att-good",
          meta.tier === "caution" && "bg-att-caution",
          meta.tier === "risk" && "bg-att-risk"
        )}
        style={{ width: `${clamped}%` }}
      />
      {clampedTarget !== null && (
        <span
          aria-hidden="true"
          title={`Minimum ${clampedTarget}%`}
          className="absolute top-0 bottom-0 w-[2px] bg-fg/45"
          style={{ left: `${clampedTarget}%` }}
        />
      )}
    </div>
  );
}
