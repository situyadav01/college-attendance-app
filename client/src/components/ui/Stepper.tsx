import { Check } from "lucide-react";
import { cn } from "../../lib/utils";

export interface StepItem {
  label: string;
  description?: string;
}

export function Stepper({
  steps,
  currentStep,
  onStepClick,
  className,
}: {
  steps: StepItem[];
  currentStep: number;
  onStepClick?: (index: number) => void;
  className?: string;
}) {
  return (
    <ol className={cn("list-none m-0 p-0 flex items-center gap-2 w-full", className)} aria-label="Progress">
      {steps.map((step, index) => {
        const done = index < currentStep;
        const active = index === currentStep;
        const interactive = Boolean(onStepClick && index <= currentStep);

        return (
          <li key={step.label} className={cn("flex items-center gap-2 min-w-0", index < steps.length - 1 && "flex-1")}>
            <button
              type="button"
              disabled={!interactive}
              onClick={() => interactive && onStepClick?.(index)}
              aria-current={active ? "step" : undefined}
              className={cn(
                "flex items-center gap-2 bg-transparent border-0 shadow-none p-0 text-left min-w-0",
                interactive ? "cursor-pointer" : "cursor-default disabled:opacity-100"
              )}
            >
              <span
                className={cn(
                  "h-7 w-7 rounded-full inline-grid place-items-center text-xs font-semibold shrink-0 border transition-colors",
                  done && "bg-primary border-primary text-primary-fg",
                  active && "bg-primary-soft border-primary text-primary",
                  !done && !active && "bg-surface-muted border-border-strong text-fg-muted"
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : index + 1}
              </span>
              <span className="min-w-0 hidden sm:block">
                <span className={cn("block text-xs font-semibold truncate", active || done ? "text-fg" : "text-fg-muted")}>
                  {step.label}
                </span>
                {step.description && (
                  <span className="block text-[11px] text-fg-muted truncate">{step.description}</span>
                )}
              </span>
            </button>
            {index < steps.length - 1 && (
              <span
                aria-hidden="true"
                className={cn("flex-1 h-px min-w-[16px]", done ? "bg-primary" : "bg-border-strong")}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
