import { useMemo, useState } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { cn } from "../../lib/utils";

export interface ComboboxOption {
  value: string;
  label: string;
  hint?: string;
}

export function Combobox({
  id,
  options,
  value,
  onChange,
  placeholder = "Select option…",
  searchPlaceholder = "Search…",
  emptyText = "No matching options",
  disabled,
  className,
}: {
  id?: string;
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.hint && o.hint.toLowerCase().includes(q))
    );
  }, [options, query]);

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "w-full h-10 justify-between rounded-md border border-border-strong bg-surface px-3 text-sm font-normal shadow-xs hover:bg-surface-hover",
            selected ? "text-fg" : "text-fg-muted",
            className
          )}
        >
          <span className="truncate">{selected ? selected.label : placeholder}</span>
          <ChevronsUpDown className="h-4 w-4 text-fg-muted shrink-0" aria-hidden="true" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={6}
          className="z-[100] w-[var(--radix-popover-trigger-width)] min-w-[220px] rounded-lg border border-border bg-surface-elevated p-1.5 shadow-md"
        >
          <div className="flex items-center gap-2 border-b border-border px-2 pb-1.5 mb-1">
            <Search className="h-3.5 w-3.5 text-fg-muted shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full h-7 bg-transparent border-0 p-0 text-sm text-fg placeholder:text-fg-muted focus:outline-none focus:ring-0"
            />
          </div>
          <div role="listbox" className="max-h-56 overflow-y-auto flex flex-col gap-0.5">
            {filtered.length === 0 ? (
              <p className="m-0 py-4 text-center text-xs text-fg-muted">{emptyText}</p>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      setQuery("");
                    }}
                    className={cn(
                      "w-full justify-between rounded-md border-0 px-2.5 py-2 text-left text-sm font-normal shadow-none",
                      isSelected
                        ? "bg-primary-soft text-primary font-medium"
                        : "bg-transparent text-fg-secondary hover:bg-surface-muted hover:text-fg"
                    )}
                  >
                    <span className="min-w-0 truncate">
                      {opt.label}
                      {opt.hint && (
                        <span className="ml-1.5 text-xs text-fg-muted">{opt.hint}</span>
                      )}
                    </span>
                    {isSelected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })
            )}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
