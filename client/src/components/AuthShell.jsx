import { ThemeToggle } from "./ui/primitives";
import { useCollege } from "../context/CollegeContext";

export default function AuthShell({ children }) {
  const { college } = useCollege() || {};
  const displayName = college?.name || "College Attendance Portal";
  const shortCode = college?.code || "ERP";
  const city = college?.city || "";
  const logoUrl = college?.logoUrl || "";

  return (
    <div className="auth-page">
      <aside className="auth-hero" aria-hidden="false">
        <div className="auth-hero-brand">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={`${displayName} logo`}
              style={{ width: 40, height: 40, borderRadius: 10, objectFit: "cover", background: "#fff" }}
            />
          ) : (
            <div className="brand-mark" style={{ background: "rgba(255,255,255,0.18)", boxShadow: "none" }}>
              {shortCode.slice(0, 4)}
            </div>
          )}
          <div>
            <div>{displayName}</div>
            {city && (
              <small style={{ color: "rgba(226,232,240,0.78)", fontWeight: 500, fontSize: "0.75rem" }}>
                {city}
              </small>
            )}
          </div>
        </div>

        <div className="auth-hero-body">
          <h1>Smart, verified attendance for your campus.</h1>
          <p>
            One secure portal connecting College Admins, HODs, Teachers, and Students with
            real-time attendance tracking, approvals, and immutable audit trails.
          </p>
          <div className="auth-hero-features">
            <div className="auth-feature">
              <div className="auth-feature-dot">✓</div>
              <span>Department-scoped HOD approvals &amp; oversight</span>
            </div>
            <div className="auth-feature">
              <div className="auth-feature-dot">⚡</div>
              <span>Instant correction, leave &amp; extra-class workflows</span>
            </div>
            <div className="auth-feature">
              <div className="auth-feature-dot">🔒</div>
              <span>HttpOnly refresh sessions &amp; immutable audit logs</span>
            </div>
          </div>
        </div>

        <div className="auth-hero-foot">
          {shortCode} · College Attendance Management System
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-theme-slot">
          <ThemeToggle />
        </div>
        {children}
      </main>
    </div>
  );
}
