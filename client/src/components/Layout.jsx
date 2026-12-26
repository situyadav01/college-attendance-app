import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useCollege } from "../context/CollegeContext";
import ChangePassword from "./ChangePassword";
import NotificationBell from "./NotificationBell";
import { ThemeToggle } from "./ui/primitives";

const NAV_ICONS = {
  Home: "⌂",
  Approvals: "✓",
  Students: "◉",
  Teachers: "◈",
  Subjects: "▤",
  Timetable: "◷",
  "My Timetable": "◷",
  Reports: "▥",
  "Semester Report": "▥",
  Settings: "⚙",
  Today: "◴",
  "Mark Attendance": "✎",
  "Correction Requests": "⇄",
  Attendance: "◔",
  History: "◷",
  "My Requests": "✉",
  Department: "▦",
};

function initialsOf(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "U";
}

function roleLabel(role = "") {
  return role.replace(/_/g, " ");
}

export default function Layout({ title, tabs, tab, setTab, tabBadges = {}, children }) {
  const { user, logout } = useAuth();
  const { college } = useCollege() || {};
  const [showPw, setShowPw] = useState(false);

  const brandCode = college?.code || "ERP";
  const brandName = college?.name || "Campus ERP";
  const brandLogo = college?.logoUrl || "";

  const todayPretty = new Date().toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="sidebar-brand">
          {brandLogo ? (
            <img
              src={brandLogo}
              alt={`${brandName} logo`}
              style={{ width: 38, height: 38, borderRadius: 10, objectFit: "cover", flexShrink: 0 }}
            />
          ) : (
            <div className="brand-mark">{brandCode.slice(0, 4)}</div>
          )}
          <div className="sidebar-brand-text" style={{ minWidth: 0 }}>
            <b style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{brandName}</b>
            <small>{college?.city || "Attendance Portal"}</small>
          </div>
        </div>

        <div className="role-pill">
          <span className="role-pill-dot" />
          {roleLabel(user.role)}
        </div>

        {tabs && tabs.length > 0 && (
          <nav className="sidebar-nav" role="tablist" aria-label="Dashboard sections">
            {tabs.map((t) => {
              const count = tabBadges[t] || 0;
              return (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={t === tab}
                  className={t === tab ? "sidebar-item active" : "sidebar-item"}
                  onClick={() => setTab(t)}
                >
                  <span className="sidebar-item-left">
                    <span aria-hidden="true" style={{ width: 18, textAlign: "center", opacity: 0.8 }}>
                      {NAV_ICONS[t] || "•"}
                    </span>
                    <span>{t}</span>
                  </span>
                  {count > 0 && (
                    <span
                      className="nav-badge"
                      data-testid={`tab-badge-${t.toLowerCase().replace(/\s+/g, "-")}`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="avatar">{initialsOf(user.name)}</div>
            <div className="sidebar-user-meta">
              <b>{user.name}</b>
              <small>{user.email}</small>
            </div>
          </div>
          <div className="sidebar-footer-actions">
            <button type="button" className="btn-outline" onClick={() => setShowPw(true)}>
              Password
            </button>
            <button type="button" className="btn-outline" onClick={logout}>
              Logout
            </button>
          </div>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-title">
            <b>{title}</b>
            <small>{todayPretty} · Welcome back, {user.name}</small>
          </div>
          <div className="row" style={{ margin: 0 }}>
            <NotificationBell />
            <ThemeToggle />
            <div className="mobile-auth-actions">
              <button type="button" className="btn-outline" onClick={() => setShowPw(true)}>
                Password
              </button>
              <button type="button" className="btn-outline" onClick={logout}>
                Logout
              </button>
            </div>
          </div>
        </header>

        {tabs && tabs.length > 0 && (
          <nav className="tabs" role="tablist" aria-label="Mobile sections">
            {tabs.map((t) => {
              const count = tabBadges[t] || 0;
              return (
                <button
                  key={t}
                  type="button"
                  className={t === tab ? "tab active" : "tab"}
                  onClick={() => setTab(t)}
                >
                  {t}
                  {count > 0 && (
                    <span
                      style={{
                        marginLeft: 6,
                        background: t === tab ? "#fff" : "var(--danger)",
                        color: t === tab ? "var(--primary)" : "#fff",
                        borderRadius: 999,
                        padding: "1px 6px",
                        fontSize: "0.72rem",
                        fontWeight: 700,
                      }}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        <main className="container">{children}</main>
      </div>

      {showPw && <ChangePassword onClose={() => setShowPw(false)} />}
    </div>
  );
}
