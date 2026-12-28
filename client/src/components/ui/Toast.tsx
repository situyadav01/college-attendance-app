import React, { createContext, useCallback, useContext, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "../../lib/utils";

export type ToastTone = "info" | "success" | "error";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  action?: ToastAction;
  durationMs?: number;
}

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone, options?: ToastOptions) => void;
}

const ToastCtx = createContext<ToastContextValue>({ showToast: () => {} });
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = "info", options?: ToastOptions) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev, { id, message, tone, action: options?.action }]);
      const duration = options?.durationMs ?? (options?.action ? 6500 : 4500);
      setTimeout(() => dismiss(id), duration);
    },
    [dismiss]
  );

  return (
    <ToastCtx.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed bottom-4 right-4 z-[110] flex flex-col gap-2 w-[min(360px,calc(100vw-32px))] pointer-events-none"
      >
        {toasts.map((t) => {
          const Icon =
            t.tone === "error" ? AlertCircle : t.tone === "success" ? CheckCircle2 : Info;
          return (
            <div
              key={t.id}
              role="status"
              className={cn(
                "pointer-events-auto erp-animate-in flex items-start gap-2.5 rounded-lg border p-3 shadow-md bg-surface-elevated text-fg",
                t.tone === "error" && "border-danger-border",
                t.tone === "success" && "border-success-border",
                t.tone === "info" && "border-border-strong"
              )}
            >
              <Icon
                aria-hidden="true"
                className={cn(
                  "h-4 w-4 shrink-0 mt-0.5",
                  t.tone === "error" && "text-danger",
                  t.tone === "success" && "text-success",
                  t.tone === "info" && "text-primary"
                )}
              />
              <div className="flex-1 min-w-0 text-sm font-medium leading-snug">{t.message}</div>
              {t.action && (
                <button
                  type="button"
                  onClick={() => {
                    t.action?.onClick();
                    dismiss(t.id);
                  }}
                  className="shrink-0 bg-transparent border border-border-strong text-primary hover:bg-primary-soft rounded-sm px-2 py-1 text-xs font-semibold h-7"
                >
                  {t.action.label}
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(t.id)}
                className="shrink-0 bg-transparent border-0 text-fg-muted hover:text-fg hover:bg-surface-muted rounded-sm p-1 h-6 w-6"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}
