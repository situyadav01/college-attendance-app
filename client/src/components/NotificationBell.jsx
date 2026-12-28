import { useCallback, useEffect, useState } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Bell, CheckCheck } from "lucide-react";
import api from "../api/axios";
import { StatusBadge } from "./ui/primitives";
import { Button } from "./ui/Button";

export default function NotificationBell({ compact = false }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/notifications");
      setItems(data.data || []);
      setUnread(data.meta?.unreadCount || 0);
    } catch {
      // Silently ignore polling errors when logging out
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        load();
      }
    }, 120000);
    return () => clearInterval(timer);
  }, [load]);

  const markRead = async (id) => {
    try {
      await api.patch(`/notifications/${id}/read`);
      load();
    } catch {
      // no-op
    }
  };

  const markAllRead = async () => {
    try {
      await api.post("/notifications/read-all");
      load();
    } catch {
      // no-op
    }
  };

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) load();
      }}
    >
      <PopoverPrimitive.Trigger asChild>
        <Button
          variant="outline"
          size={compact ? "icon" : "sm"}
          aria-label={`Notifications (${unread} unread)`}
          className="relative h-9"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          {!compact && <span className="hidden sm:inline">Notifications</span>}
          {unread > 0 && (
            <span
              data-testid="notification-badge"
              className={
                compact
                  ? "absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums"
                  : "min-w-[20px] h-5 px-1.5 rounded-full bg-danger text-white text-[11px] font-semibold inline-flex items-center justify-center tabular-nums"
              }
            >
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="end"
          sideOffset={8}
          aria-label="In-app notifications"
          className="z-[100] w-[min(360px,calc(100vw-24px))] max-h-[420px] flex flex-col overflow-hidden rounded-xl border border-border bg-surface-elevated shadow-lg"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <b className="text-sm font-semibold text-fg">Notifications</b>
              {unread > 0 && (
                <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
                  {unread} new
                </span>
              )}
            </div>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 bg-transparent border-0 shadow-none p-1 text-xs font-medium text-primary hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="overflow-y-auto p-2.5 flex flex-col gap-2">
            {!items.length && (
              <p className="m-0 py-6 text-center text-sm text-fg-muted">
                You are all caught up. No notifications yet.
              </p>
            )}
            {items.map((n) => (
              <div
                key={n._id}
                className={`rounded-lg border p-3 transition-colors ${
                  n.readAt
                    ? "border-border bg-surface"
                    : "border-primary/25 bg-primary-soft/60"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <b className="text-xs font-semibold text-fg leading-snug">{n.title}</b>
                  {!n.readAt && <StatusBadge label="New" tone="default" />}
                </div>
                <p className="m-0 mt-1 text-xs text-fg-secondary leading-relaxed">{n.body}</p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <small className="text-[11px] text-fg-muted tabular-nums">
                    {n.createdAt ? new Date(n.createdAt).toLocaleString("en-IN") : ""}
                  </small>
                  {!n.readAt && (
                    <button
                      type="button"
                      onClick={() => markRead(n._id)}
                      className="bg-transparent border-0 shadow-none p-0 text-[11px] font-semibold text-primary hover:underline"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
