import { useEffect } from "react";
import { Command } from "cmdk";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { KeyRound, LogOut, Moon, Search, Sun, Palette } from "lucide-react";
import { useNavigate } from "react-router-dom";

export interface PaletteItem {
  label: string;
  badge?: number;
  icon?: React.ReactNode;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  navItems,
  onChangePassword,
  onLogout,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  navItems: PaletteItem[];
  onChangePassword: () => void;
  onLogout: () => void;
}) {
  const nav = useNavigate();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  const toggleTheme = () => {
    const isDark = document.documentElement.dataset.theme === "dark";
    const next = isDark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("attendance_theme", next);
    } catch {
      // ignore storage errors
    }
    onOpenChange(false);
  };

  const isDark = typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="erp-dialog-overlay fixed inset-0 z-[100] bg-slate-950/55 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          aria-label="Global command search"
          className="erp-dialog-content fixed left-1/2 top-[16%] z-[105] w-[calc(100vw-24px)] max-w-lg -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface-elevated shadow-lg focus:outline-none"
        >
          <DialogPrimitive.Title className="sr-only">Command palette</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Search sections and quick actions
          </DialogPrimitive.Description>
          <Command label="Command palette">
            <div className="flex items-center gap-2 border-b border-border px-3">
              <Search className="h-4 w-4 text-fg-muted shrink-0" aria-hidden="true" />
              <Command.Input placeholder="Jump to a section or action…" autoFocus />
              <kbd className="hidden sm:inline-block rounded border border-border bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-fg-muted">
                ESC
              </kbd>
            </div>
            <Command.List className="max-h-[320px] overflow-y-auto p-2">
              <Command.Empty>No matching section or action found.</Command.Empty>
              {navItems.length > 0 && (
                <Command.Group heading="Sections">
                  {navItems.map((item) => (
                    <Command.Item
                      key={item.label}
                      value={item.label}
                      onSelect={() => {
                        item.onSelect();
                        onOpenChange(false);
                      }}
                    >
                      <span className="text-fg-muted">{item.icon}</span>
                      <span className="flex-1">{item.label}</span>
                      {item.badge && item.badge > 0 ? (
                        <span className="rounded-full bg-danger px-2 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                          {item.badge}
                        </span>
                      ) : null}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              <Command.Group heading="Quick Actions">
                <Command.Item value="toggle theme dark light mode" onSelect={toggleTheme}>
                  {isDark ? <Sun className="h-4 w-4 text-fg-muted" /> : <Moon className="h-4 w-4 text-fg-muted" />}
                  <span>Switch to {isDark ? "light" : "dark"} mode</span>
                </Command.Item>
                <Command.Item
                  value="design system style guide"
                  onSelect={() => {
                    nav("/style-guide");
                    onOpenChange(false);
                  }}
                >
                  <Palette className="h-4 w-4 text-fg-muted" />
                  <span>Open Design System (/style-guide)</span>
                </Command.Item>
                <Command.Item
                  value="change password account security"
                  onSelect={() => {
                    onChangePassword();
                    onOpenChange(false);
                  }}
                >
                  <KeyRound className="h-4 w-4 text-fg-muted" />
                  <span>Change password</span>
                </Command.Item>
                <Command.Item
                  value="logout sign out"
                  onSelect={() => {
                    onLogout();
                    onOpenChange(false);
                  }}
                >
                  <LogOut className="h-4 w-4 text-danger" />
                  <span className="text-danger">Logout</span>
                </Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
