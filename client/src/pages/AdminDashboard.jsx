import { useEffect, useState } from "react";
import { ArrowRight, BarChart3, BookOpen, CheckCircle2, Circle, GraduationCap, ShieldCheck, Users, UserSquare2 } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";
import ReportsTab from "../components/admin/ReportsTab";
import HodsTab from "../components/admin/HodsTab";
import AuditLogsTab from "../components/admin/AuditLogsTab";
import SettingsTab from "../components/admin/SettingsTab";
import { UnassignedSubjectsBanner } from "../components/staff/StaffLifecyclePanels";
import { StatCard, Skeleton } from "../components/ui/primitives";
import { Alert } from "../components/ui/Alert";

const TABS = ["Overview", "Reports", "HODs & Staff", "Audit Logs", "Settings"];

export default function AdminDashboard() {
  const [tab, setTab] = useState("Overview");

  return (
    <Layout
      title="Admin Dashboard"
      description="College-wide attendance reports, Department Heads, audit logs, and institution settings."
      tabs={TABS}
      tab={tab}
      setTab={setTab}
    >
      {tab === "Overview" && <AdminOverview go={setTab} />}
      {tab === "Reports" && <ReportsTab />}
      {tab === "HODs & Staff" && <HodsTab />}
      {tab === "Audit Logs" && <AuditLogsTab />}
      {tab === "Settings" && <SettingsTab />}
    </Layout>
  );
}

const ACTIONS = [
  {
    title: "Attendance Reports",
    desc: "View branch & semester reports, defaulters, and download Excel.",
    tab: "Reports",
    icon: BarChart3,
  },
  {
    title: "Manage HODs",
    desc: "Assign, reset password, or replace Department Heads.",
    tab: "HODs & Staff",
    icon: Users,
  },
  {
    title: "Audit Logs",
    desc: "Review immutable history of logins, imports, and approvals.",
    tab: "Audit Logs",
    icon: ShieldCheck,
  },
  {
    title: "College Settings",
    desc: "Update logo, attendance threshold, edit window, and promotions.",
    tab: "Settings",
    icon: BookOpen,
  },
];

function AdminOverview({ go }) {
  const [s, setS] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get("/campus/admin/stats")
      .then((r) => setS(r.data))
      .catch((e) => setError(e?.response?.data?.message || "Failed to load college overview"));
  }, []);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!s) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Skeleton height={108} />
        <Skeleton height={108} />
        <Skeleton height={108} />
        <Skeleton height={108} />
      </div>
    );
  }

  const setupSteps = [
    { label: "Assign Department Heads (HODs)", done: (s.hods ?? 0) > 0, tab: "HODs & Staff" },
    { label: "Verify subjects offered by departments", done: s.subjects > 0, tab: "Reports" },
    { label: "Confirm faculty accounts created", done: s.teachers > 0, tab: "HODs & Staff" },
    { label: "Confirm student directory populated", done: s.students > 0, tab: "Reports" },
  ];
  const setupDoneCount = setupSteps.filter((st) => st.done).length;

  return (
    <div className="flex flex-col gap-6">
      <UnassignedSubjectsBanner />

      {setupDoneCount < setupSteps.length && (
        <div className="rounded-xl border border-primary/30 bg-primary-soft/50 p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="m-0 text-sm font-semibold text-fg">Guided Setup Checklist</h3>
              <p className="m-0 text-xs text-fg-muted">Finish these steps to get your college live quickly.</p>
            </div>
            <span className="rounded-full bg-surface border border-border px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums">
              {setupDoneCount}/{setupSteps.length} complete
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {setupSteps.map((st) => (
              <button
                key={st.label}
                type="button"
                onClick={() => go(st.tab)}
                className="flex items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2 text-left text-xs font-medium text-fg hover:border-primary/50"
              >
                {st.done ? (
                  <CheckCircle2 className="h-4 w-4 text-att-good shrink-0" aria-hidden="true" />
                ) : (
                  <Circle className="h-4 w-4 text-fg-muted shrink-0" aria-hidden="true" />
                )}
                <span className={st.done ? "line-through text-fg-muted" : ""}>{st.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Students" value={s.students} icon={<GraduationCap className="h-4 w-4" />} hint="Active across all branches" />
        <StatCard label="Total Faculty" value={s.teachers} icon={<UserSquare2 className="h-4 w-4" />} hint="Managed by respective HODs" />
        <StatCard label="Subjects Offered" value={s.subjects} icon={<BookOpen className="h-4 w-4" />} hint="Across all semesters" />
        <StatCard label="Department Heads" value={s.hods ?? 0} icon={<Users className="h-4 w-4" />} hint="Active HOD accounts" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {ACTIONS.map((a) => {
          const Icon = a.icon;
          return (
            <button
              key={a.title}
              type="button"
              onClick={() => go(a.tab)}
              className="group min-h-[72px] rounded-xl border border-border bg-surface p-4 text-left transition-colors duration-fast hover:border-primary/50 hover:bg-surface-subtle flex items-center gap-3.5"
            >
              <span className="h-10 w-10 rounded-lg bg-sidebar text-white inline-grid place-items-center shrink-0">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-sm font-semibold text-fg">{a.title}</b>
                  <ArrowRight className="h-4 w-4 text-fg-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary shrink-0" aria-hidden="true" />
                </div>
                <p className="m-0 mt-0.5 text-xs text-fg-muted">{a.desc}</p>
              </div>
            </button>
          );
        })}
      </div>

      {s.classes?.length > 0 && (
        <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-3">
          <h3 className="m-0 text-base font-semibold text-fg">Active Classes Overview</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {s.classes.map((c) => (
              <div key={`${c.branch}-${c.semester}`} className="rounded-lg border border-border bg-surface-subtle p-3">
                <div className="text-xs font-semibold text-primary">{c.branch} · Sem {c.semester}</div>
                <div className="mt-1 text-lg font-bold text-fg tabular-nums">{c.count}</div>
                <div className="text-[11px] text-fg-muted">students</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
