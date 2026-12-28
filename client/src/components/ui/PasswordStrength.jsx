import { evaluatePassword } from "../../utils/authForm";
import { cn } from "../../lib/utils";

export function PasswordStrength({ password, name, rollNo, email }) {
  if (!password) {
    return (
      <p className="m-0 mt-1 text-[11px] text-fg-muted">
        At least 8 characters. Avoid common passwords, your name, or roll number.
      </p>
    );
  }
  const { score, label, error } = evaluatePassword(password, { name, rollNo, email });
  const barColors = ["bg-danger", "bg-danger", "bg-warning", "bg-att-good", "bg-att-good"];

  return (
    <div className="mt-1.5 flex flex-col gap-1" aria-live="polite">
      <div className="flex items-center gap-1.5">
        <div className="grid grid-cols-4 gap-1 flex-1">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className={cn(
                "h-1.5 rounded-full transition-colors",
                idx <= score ? barColors[score] : "bg-surface-muted"
              )}
            />
          ))}
        </div>
        <span className={cn("text-[11px] font-semibold", error || score <= 1 ? "text-danger" : score === 2 ? "text-warning" : "text-att-good")}>
          {label}
        </span>
      </div>
      {error && (
        <p className="m-0 text-[11px] text-danger font-medium">{error}</p>
      )}
    </div>
  );
}
