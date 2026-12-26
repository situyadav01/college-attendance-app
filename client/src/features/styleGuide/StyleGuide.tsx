import { StatCard, EmptyState, StatusBadge, ThemeToggle, Skeleton } from "../../components/ui/primitives";

export default function StyleGuide() {
  return (
    <div className="container">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h1>College Attendance Design System</h1>
          <p className="muted">Tokens, states, and mobile-first primitives (light & dark mode)</p>
        </div>
        <ThemeToggle />
      </div>

      <h3>Stat Cards</h3>
      <div className="cards">
        <StatCard label="Overall Attendance" value="84.2%" tone="success" hint="Above 75% threshold" />
        <StatCard label="Below Threshold" value={12} tone="danger" hint="Requires follow-up" />
        <StatCard label="Pending Approvals" value={5} tone="warning" hint="Leaves & corrections" />
        <StatCard label="Classes Today" value={6} tone="default" />
      </div>

      <h3>Status Badges</h3>
      <div className="row">
        <StatusBadge label="Present" tone="success" />
        <StatusBadge label="Pending" tone="warning" />
        <StatusBadge label="Low (<75%)" tone="danger" />
        <StatusBadge label="Extra Class" tone="default" />
      </div>

      <h3>Empty State & Skeleton</h3>
      <EmptyState
        title="No classes scheduled today"
        description="Your timetable has no entries for Sunday. Use Mark Attendance for an approved extra class."
      />
      <div className="stack" style={{ marginTop: 12 }}>
        <Skeleton height={18} width="45%" />
        <Skeleton height={40} />
      </div>
    </div>
  );
}
