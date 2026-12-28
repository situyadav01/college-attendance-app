import React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { X } from "lucide-react";
import { cn } from "../../lib/utils";

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  size = "md",
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  size?: "sm" | "md" | "lg";
  children: React.ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="erp-dialog-overlay fixed inset-0 z-[90] bg-slate-950/55 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            "erp-dialog-content fixed left-1/2 top-1/2 z-[95] w-[calc(100vw-32px)] max-h-[88vh] overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface-elevated p-6 shadow-lg focus:outline-none",
            size === "sm" && "max-w-sm",
            size === "md" && "max-w-lg",
            size === "lg" && "max-w-2xl"
          )}
        >
          <div className="flex items-start justify-between gap-3 mb-3">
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
              aria-label="Close modal"
              className="bg-transparent border-0 text-fg-muted hover:bg-surface-muted hover:text-fg rounded-md p-1 h-8 w-8 shrink-0"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  side = "right",
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  side?: "right" | "bottom";
  children: React.ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="erp-dialog-overlay fixed inset-0 z-[90] bg-slate-950/55 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            "erp-dialog-content fixed z-[95] bg-surface-elevated border-border shadow-lg flex flex-col focus:outline-none overflow-y-auto",
            side === "right"
              ? "inset-y-0 right-0 w-[min(420px,100vw)] border-l p-6"
              : "inset-x-0 bottom-0 max-h-[82vh] rounded-t-2xl border-t p-5 pb-[calc(20px+env(safe-area-inset-bottom))]"
          )}
        >
          <div className="flex items-start justify-between gap-3 mb-4">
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
              aria-label="Close drawer"
              className="bg-transparent border-0 text-fg-muted hover:bg-surface-muted hover:text-fg rounded-md p-1 h-9 w-9 shrink-0"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function Tooltip({
  content,
  side = "right",
  children,
}: {
  content: React.ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  children: React.ReactNode;
}) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={8}
          className="z-[120] rounded-md bg-fg px-2.5 py-1.5 text-xs font-medium text-bg shadow-md select-none"
        >
          {content}
          <TooltipPrimitive.Arrow className="fill-fg" />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
