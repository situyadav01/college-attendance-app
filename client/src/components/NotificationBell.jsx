import { useCallback, useEffect, useState } from "react";
import api from "../api/axios";
import { StatusBadge } from "./ui/primitives";

export default function NotificationBell() {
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
    const timer = setInterval(load, 30000);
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
    <div style={{ position: "relative" }}>
      <button
        type="button"
        className="btn-outline"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) load();
        }}
        aria-label={`Notifications (${unread} unread)`}
        aria-expanded={open}
        style={{ position: "relative", padding: "6px 12px" }}
      >
        Notifications
        {unread > 0 && (
          <span
            data-testid="notification-badge"
            style={{
              marginLeft: 6,
              background: "var(--danger)",
              color: "#fff",
              borderRadius: 999,
              padding: "1px 7px",
              fontSize: "0.75rem",
              fontWeight: 700,
            }}
          >
            {unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label="In-app notifications"
          style={{
            position: "absolute",
            right: 0,
            top: "calc(100% + 8px)",
            width: "min(360px, 90vw)",
            maxHeight: 380,
            overflowY: "auto",
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-md)",
            boxShadow: "var(--shadow-md)",
            padding: 12,
            zIndex: 60,
          }}
        >
          <div className="row" style={{ justifyContent: "space-between", marginTop: 0 }}>
            <b>Notifications</b>
            {unread > 0 && (
              <button type="button" className="btn-outline" onClick={markAllRead} style={{ padding: "4px 8px", fontSize: "0.8rem" }}>
                Mark all read
              </button>
            )}
          </div>
          {!items.length && <p className="muted">No notifications yet.</p>}
          <div className="stack" style={{ gap: 8 }}>
            {items.map((n) => (
              <div
                key={n._id}
                style={{
                  padding: "8px 10px",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--border)",
                  background: n.readAt ? "var(--surface)" : "var(--primary-soft)",
                }}
              >
                <div className="row" style={{ justifyContent: "space-between", margin: 0 }}>
                  <b style={{ fontSize: "0.88rem" }}>{n.title}</b>
                  {!n.readAt && <StatusBadge label="New" tone="default" />}
                </div>
                <p style={{ margin: "4px 0", fontSize: "0.84rem" }}>{n.body}</p>
                <div className="row" style={{ justifyContent: "space-between", margin: 0 }}>
                  <small className="muted">
                    {n.createdAt ? new Date(n.createdAt).toLocaleString() : ""}
                  </small>
                  {!n.readAt && (
                    <button
                      type="button"
                      className="btn-outline"
                      onClick={() => markRead(n._id)}
                      style={{ padding: "2px 8px", fontSize: "0.75rem" }}
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
