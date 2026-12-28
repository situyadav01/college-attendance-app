import React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "../../lib/utils";

export interface TabItem {
  value: string;
  label: string;
  badge?: number;
  icon?: React.ReactNode;
  content: React.ReactNode;
}

export function Tabs({
  items,
  value,
  defaultValue,
  onValueChange,
  variant = "underline",
  className,
}: {
  items: TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  variant?: "underline" | "pill";
  className?: string;
}) {
  return (
    <TabsPrimitive.Root
      value={value}
      defaultValue={defaultValue || items[0]?.value}
      onValueChange={onValueChange}
      className={cn("w-full", className)}
    >
      <TabsPrimitive.List
        className={cn(
          "flex gap-1 overflow-x-auto",
          variant === "underline"
            ? "border-b border-border pb-px"
            : "p-1 rounded-lg bg-surface-muted w-fit max-w-full"
        )}
      >
        {items.map((item) => (
          <TabsPrimitive.Trigger
            key={item.value}
            value={item.value}
            className={cn(
              "inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary bg-transparent border-0 shadow-none",
              variant === "underline"
                ? "px-3.5 py-2.5 rounded-t-md border-b-2 border-transparent text-fg-muted hover:text-fg data-[state=active]:border-primary data-[state=active]:text-primary"
                : "px-3 py-1.5 rounded-md text-fg-muted hover:text-fg data-[state=active]:bg-surface data-[state=active]:text-fg data-[state=active]:shadow-xs"
            )}
          >
            {item.icon && <span aria-hidden="true">{item.icon}</span>}
            <span>{item.label}</span>
            {typeof item.badge === "number" && item.badge > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold bg-primary-soft text-primary tabular-nums">
                {item.badge}
              </span>
            )}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {items.map((item) => (
        <TabsPrimitive.Content
          key={item.value}
          value={item.value}
          className="pt-4 focus:outline-none erp-animate-in"
        >
          {item.content}
        </TabsPrimitive.Content>
      ))}
    </TabsPrimitive.Root>
  );
}
