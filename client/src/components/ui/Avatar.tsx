import { cn } from "../../lib/utils";

function initialsOf(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || "")
      .join("") || "U"
  );
}

const SIZE_MAP = {
  sm: "h-7 w-7 text-[11px]",
  md: "h-9 w-9 text-xs",
  lg: "h-11 w-11 text-sm",
} as const;

export function Avatar({
  name,
  src,
  size = "md",
  className,
}: {
  name: string;
  src?: string;
  size?: keyof typeof SIZE_MAP;
  className?: string;
}) {
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={cn("rounded-full object-cover shrink-0 border border-border", SIZE_MAP[size], className)}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        "rounded-full inline-grid place-items-center font-semibold shrink-0 bg-primary-soft text-primary border border-primary/20",
        SIZE_MAP[size],
        className
      )}
    >
      {initialsOf(name)}
    </span>
  );
}
