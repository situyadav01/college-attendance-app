import { useMemo, useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  BarChart3,
  BookOpen,
  Building2,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  ClipboardCheck,
  Clock,
  FileText,
  GitPullRequest,
  GraduationCap,
  Home,
  KeyRound,
  LogOut,
  Mail,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Search,
  Settings,
  ShieldCheck,
  Upload,
  Users,
  UserSquare2,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useCollege } from "../context/CollegeContext";
import ChangePassword from "./ChangePassword";
import AccountSecurityModal from "./AccountSecurityModal";
import NotificationBell from "./NotificationBell";
import { CommandPalette } from "./CommandPalette";
import { Avatar } from "./ui/Avatar";
import { Drawer, Tooltip } from "./ui/Overlay";
import { ThemeToggle } from "./ui/primitives";
import { PageHeader } from "./ui/PageHeader";
import { cn } from "../lib/utils";

const NAV_ICON_MAP = {
  Home,
  Approvals: CheckSquare,
  Students: Users,
  Teachers: UserSquare2,
  Subjects: BookOpen,
  Timetable: CalendarClock,
  "My Timetable": CalendarClock,
  Reports: BarChart3,
  "Semester Report": FileText,
  Settings,
  Today: Clock,
  "Mark Attendance": ClipboardCheck,
  "Correction Requests": GitPullRequest,
  Attendance: PieChart,
  History: Clock,
  "My Requests": Mail,
  Department: Building2,
  "Import Teachers": Upload,
  Overview: Home,
  "HODs & Staff": Users,
  "Audit Logs": ShieldCheck,
};

function renderIcon(label, className = "h-[18px] w-[18px] shrink-0") {
  const Icon = NAV_ICON_MAP[label] || Home;
  return <Icon className={className} aria-hidden="true" />;
}

function roleLabel(role = "") {
  if (role === "college_admin") return "College Admin";
  if (role === "hod") return "HOD";
  if (role === "teacher") return "Teacher";
  if (role === "student") return "Student";
  return role.replace(/_/g, " ");
}

function shortTabLabel(label = "") {
  const map = {
    "Mark Attendance": "Mark",
    "Correction Requests": "Requests",
    "Semester Report": "Report",
    "My Timetable": "Timetable",
    "My Requests": "Requests",
    Approvals: "Approvals",
    "Import Teachers": "Import",
    "HODs & Staff": "HODs",
    "Audit Logs": "Audit",
  };
  return map[label] || label;
}

export default function Layout({
  title,
  description,
  primaryAction,
  tabs = [],
  tab,
  setTab,
  tabBadges = {},
  children,
}) {
  const { user, logout, switchView } = useAuth();
  const { college } = useCollege() || {};
  const [showPw, setShowPw] = useState(false);
  const [showSec, setShowSec] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("attendance_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("attendance_sidebar_collapsed", String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const brandCode = college?.code || "ERP";
  const brandName = college?.name || "Campus ERP";
  const brandLogo = college?.logoUrl || "";

  const paletteItems = useMemo(
    () =>
      tabs.map((t) => ({
        label: t,
        badge: tabBadges[t] || 0,
        icon: renderIcon(t, "h-4 w-4"),
        onSelect: () => setTab?.(t),
      })),
    [tabs, tabBadges, setTab]
  );

  // Mobile bottom nav: max 5 slots (4 primary + More drawer when tabs > 5)
  const hasMore = tabs.length > 5;
  const mobilePrimaryTabs = hasMore ? tabs.slice(0, 4) : tabs;
  const mobileOverflowTabs = hasMore ? tabs.slice(4) : [];
  const overflowBadgeSum = mobileOverflowTabs.reduce((acc, t) => acc + (tabBadges[t] || 0), 0);
  const isOverflowActive = mobileOverflowTabs.includes(tab);

  const todayPretty = new Date().toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  return (
    <div className="min-h-screen flex bg-bg text-fg">
      {/* Tablet Icon Rail (640–1023px) & Desktop Collapsible Navy Sidebar (1024px+) */}
      <aside
        aria-label="Primary navigation"
        className={cn(
          "hidden sm:flex flex-col sticky top-0 h-screen shrink-0 bg-sidebar text-sidebar-text border-r border-sidebar-border transition-[width] duration-base ease-out-soft z-30",
          "w-[68px]",
          collapsed ? "lg:w-[68px]" : "lg:w-[248px]"
        )}
      >
        {/* Brand */}
        <div
          className={cn(
            "h-[60px] flex items-center border-b border-sidebar-border px-3 justify-center",
            !collapsed && "lg:justify-start lg:gap-2.5 lg:px-4"
          )}
        >
          {brandLogo ? (
            <img
              src={brandLogo}
              alt={`${brandName} logo`}
              className="h-9 w-9 rounded-md object-contain bg-white p-0.5 shrink-0"
            />
          ) : (
            <div className="h-9 w-9 rounded-md bg-primary text-white grid place-items-center shrink-0">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </div>
          )}
          <div className={cn("hidden min-w-0 flex-1", !collapsed && "lg:block")}>
            <div className="text-sm font-semibold text-white truncate leading-tight">{brandName}</div>
            <div className="text-[11px] text-sidebar-muted truncate">{college?.city || "Attendance Portal"}</div>
          </div>
        </div>

        {/* Role Indicator (sentence case, no all-caps) */}
        <div className={cn("hidden px-4 pt-3 pb-1", !collapsed && "lg:block")}>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sidebar-border bg-sidebar-hover px-2.5 py-0.5 text-xs font-medium text-sidebar-text">
            <span className="h-1.5 w-1.5 rounded-full bg-sidebar-active-border" aria-hidden="true" />
            {roleLabel(user.role)}
          </span>
        </div>

        {/* Navigation Links */}
        <nav role="tablist" aria-label="Dashboard sections" className="flex-1 overflow-y-auto px-2.5 py-3 flex flex-col gap-1">
          {tabs.map((t) => {
            const active = t === tab;
            const count = tabBadges[t] || 0;
            const btn = (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={t}
                onClick={() => setTab(t)}
                className={cn(
                  "relative w-full min-h-[44px] flex items-center rounded-md border-0 shadow-none text-sm transition-colors duration-fast justify-center px-0",
                  !collapsed && "lg:justify-between lg:px-3 lg:gap-2.5",
                  active
                    ? "bg-sidebar-active text-white font-semibold"
                    : "bg-transparent text-sidebar-muted font-medium hover:bg-sidebar-hover hover:text-white"
                )}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-sidebar-active-border"
                  />
                )}
                <span className={cn("flex items-center gap-2.5 min-w-0 justify-center", !collapsed && "lg:justify-start")}>
                  {renderIcon(t)}
                  <span className={cn("hidden truncate", !collapsed && "lg:inline")}>{t}</span>
                </span>
                {count > 0 && (
                  <>
                    <span
                      data-testid={`tab-badge-${t.toLowerCase().replace(/\s+/g, "-")}`}
                      className={cn(
                        "hidden items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-danger text-white text-[11px] font-semibold tabular-nums",
                        !collapsed && "lg:inline-flex"
                      )}
                    >
                      {count}
                    </span>
                    <span
                      data-testid={`tab-badge-${t.toLowerCase().replace(/\s+/g, "-")}`}
                      aria-label={`${count} pending`}
                      className={cn(
                        "absolute top-2 right-2 h-2 w-2 rounded-full bg-red-400",
                        !collapsed && "lg:hidden"
                      )}
                    />
                  </>
                )}
              </button>
            );

            return (
              <Tooltip key={t} content={count > 0 ? `${t} (${count})` : t} side="right">
                {btn}
              </Tooltip>
            );
          })}
        </nav>

        {/* Collapse Button (desktop only; tablet is fixed compact rail) */}
        <div className="hidden lg:block border-t border-sidebar-border p-2.5">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "w-full min-h-[40px] flex items-center rounded-md border-0 shadow-none bg-transparent text-sidebar-muted hover:bg-sidebar-hover hover:text-white text-xs font-medium",
              collapsed ? "justify-center px-0" : "justify-between px-3"
            )}
          >
            {!collapsed && <span>Collapse sidebar</span>}
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Solid Sticky Top Bar (no heavy glass blur) */}
        <header className="sticky top-0 z-20 h-[56px] lg:h-[60px] flex items-center justify-between gap-2 px-3 sm:px-6 bg-surface border-b border-border">
          {/* Left: College Identity (mobile) + Page/Panel Title */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="sm:hidden shrink-0">
              {brandLogo ? (
                <img
                  src={brandLogo}
                  alt={`${brandName} logo`}
                  className="h-9 w-9 rounded-md object-contain bg-white p-0.5 border border-border"
                />
              ) : (
                <div className="h-8 w-8 rounded-md bg-sidebar text-white grid place-items-center">
                  <GraduationCap className="h-4 w-4" aria-hidden="true" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex flex-col lg:flex-row lg:items-center lg:gap-2">
              {collapsed && (
                <span className="hidden lg:inline text-sm font-semibold text-fg truncate">
                  {brandName}
                </span>
              )}
              {collapsed && <span className="hidden lg:inline text-border-strong">/</span>}
              <span className="text-sm font-semibold text-fg truncate leading-tight">{title}</span>
              <span className="sm:hidden text-[11px] text-fg-muted truncate leading-tight">
                {brandCode}
              </span>
              <span className="hidden lg:inline text-border-strong">·</span>
              <span className="hidden lg:inline text-xs text-fg-muted whitespace-nowrap tabular-nums">
                {todayPretty}
              </span>
            </div>
          </div>

          {/* Right: Quick Jump (Ctrl+K, Admin/HOD desktop only), Notifications, Theme Toggle, User Menu */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {(user.role === "college_admin" || user.role === "hod") && tabs.length > 5 && (
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                aria-label="Quick jump to section"
                className="hidden sm:inline-flex items-center gap-2 h-9 px-3 rounded-md border border-border-strong bg-surface-muted/60 text-fg-muted hover:bg-surface-hover hover:text-fg text-xs font-normal shadow-none"
              >
                <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Quick jump…</span>
                <kbd className="ml-2 rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium text-fg-muted">
                  Ctrl K
                </kbd>
              </button>
            )}

            <NotificationBell compact />
            <div className="hidden sm:block">
              <ThemeToggle compact />
            </div>

            {/* User Menu Dropdown */}
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  aria-label="Account menu"
                  className="inline-flex items-center gap-2 h-9 pl-1 pr-1.5 sm:pr-2.5 rounded-full sm:rounded-md border border-border-strong bg-surface text-fg hover:bg-surface-hover shadow-xs"
                >
                  <Avatar name={user.name} size="sm" />
                  <span className="hidden md:inline text-xs font-medium max-w-[120px] truncate">
                    {user.name}
                  </span>
                  <ChevronDown className="hidden md:inline h-3.5 w-3.5 text-fg-muted" aria-hidden="true" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={8}
                  className="z-[100] w-60 rounded-xl border border-border bg-surface-elevated p-1.5 shadow-lg"
                >
                  <div className="px-2.5 py-2 border-b border-border mb-1">
                    <div className="text-sm font-semibold text-fg truncate">{user.name}</div>
                    <div className="text-xs text-fg-muted truncate">{user.email}</div>
                    <div className="mt-1 inline-flex rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                      {roleLabel(user.role)}
                    </div>
                  </div>
                  <div className="sm:hidden px-1 py-1">
                    <ThemeToggle />
                  </div>
                  {Array.isArray(user.secondaryRoles) &&
                    (user.secondaryRoles.includes("teacher") || user.primaryRole === "hod") &&
                    (user.role === "hod" || user.role === "teacher") && (
                      <DropdownMenu.Item
                        onSelect={async () => {
                          const target = user.role === "hod" ? "teacher" : "hod";
                          try {
                            await switchView(target);
                            window.location.assign(target === "hod" ? "/hod" : "/teacher");
                          } catch {
                            // no-op
                          }
                        }}
                        className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm text-fg cursor-pointer outline-none focus:bg-surface-hover"
                      >
                        <UserSquare2 className="h-4 w-4 text-fg-muted" />
                        Switch to {user.role === "hod" ? "Teacher" : "HOD"} view
                      </DropdownMenu.Item>
                    )}
                  <DropdownMenu.Item
                    onSelect={() => setShowSec(true)}
                    className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm text-fg cursor-pointer outline-none focus:bg-surface-hover"
                  >
                    <ShieldCheck className="h-4 w-4 text-fg-muted" />
                    Security &amp; Sessions
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    onSelect={() => setShowPw(true)}
                    className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-fg-secondary cursor-pointer focus:bg-surface-muted focus:text-fg focus:outline-none"
                  >
                    <KeyRound className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                    Change password
                  </DropdownMenu.Item>
                  <DropdownMenu.Separator className="my-1 h-px bg-border" />
                  <DropdownMenu.Item
                    onSelect={logout}
                    className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-danger font-medium cursor-pointer focus:bg-danger-soft focus:outline-none"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Logout
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="container erp-animate-in">
          <PageHeader
            title={tab || title}
            description={description}
            meta={`${brandName} · ${roleLabel(user.role)}`}
            action={primaryAction}
          />
          {user.isReadOnly && (
            <div
              role="status"
              data-testid="alumni-readonly-banner"
              className="mb-4 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-fg"
            >
              <strong className="font-semibold">Alumni Read-Only Access:</strong>{" "}
              Your account is in read-only mode
              {user.alumniUntil
                ? ` until ${new Date(user.alumniUntil).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}`
                : ""}
              . You can view your attendance history, but modifications are disabled.
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (phones <640px only; max 5 items, >=44px touch targets, solid opaque surface) */}
      {tabs.length > 0 && (
        <nav
          aria-label="Mobile navigation"
          className="sm:hidden fixed bottom-0 inset-x-0 z-30 h-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] bg-surface border-t border-border shadow-md grid"
          style={{ gridTemplateColumns: `repeat(${hasMore ? 5 : tabs.length}, minmax(0, 1fr))` }}
        >
          {mobilePrimaryTabs.map((t) => {
            const active = t === tab;
            const count = tabBadges[t] || 0;
            return (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t)}
                className={cn(
                  "relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] h-full rounded-none border-0 shadow-none bg-transparent px-1 text-[11px] font-medium",
                  active ? "text-primary font-semibold" : "text-fg-muted"
                )}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-3 right-3 h-[2px] rounded-b-full bg-primary"
                  />
                )}
                <span className="relative">
                  {renderIcon(t, "h-5 w-5")}
                  {count > 0 && (
                    <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-danger text-white text-[9px] font-bold inline-flex items-center justify-center tabular-nums">
                      {count > 99 ? "99" : count}
                    </span>
                  )}
                </span>
                <span className="truncate max-w-full">{shortTabLabel(t)}</span>
              </button>
            );
          })}

          {hasMore && (
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-label="More sections"
              className={cn(
                "relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] h-full rounded-none border-0 shadow-none bg-transparent px-1 text-[11px] font-medium",
                isOverflowActive ? "text-primary font-semibold" : "text-fg-muted"
              )}
            >
              <span className="relative">
                <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                {overflowBadgeSum > 0 && (
                  <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-danger text-white text-[9px] font-bold inline-flex items-center justify-center tabular-nums">
                    {overflowBadgeSum}
                  </span>
                )}
              </span>
              <span>More</span>
            </button>
          )}
        </nav>
      )}

      {/* Mobile Overflow Sections Drawer */}
      <Drawer
        open={moreOpen}
        onOpenChange={setMoreOpen}
        side="bottom"
        title="More sections"
        description={`Additional ${roleLabel(user.role)} views`}
      >
        <div className="flex flex-col gap-1.5">
          {mobileOverflowTabs.map((t) => {
            const active = t === tab;
            const count = tabBadges[t] || 0;
            return (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTab(t);
                  setMoreOpen(false);
                }}
                className={cn(
                  "w-full min-h-[44px] justify-between px-3.5 rounded-lg border text-sm font-medium shadow-none",
                  active
                    ? "bg-primary-soft border-primary/30 text-primary"
                    : "bg-surface border-border text-fg-secondary hover:bg-surface-hover"
                )}
              >
                <span className="flex items-center gap-3">
                  {renderIcon(t)}
                  <span>{t}</span>
                </span>
                {count > 0 && (
                  <span className="rounded-full bg-danger px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </Drawer>

      <CommandPalette
        open={cmdOpen}
        onOpenChange={setCmdOpen}
        navItems={paletteItems}
        onChangePassword={() => setShowPw(true)}
        onLogout={logout}
      />

      {showPw && <ChangePassword onClose={() => setShowPw(false)} />}
      {showSec && <AccountSecurityModal onClose={() => setShowSec(false)} />}
    </div>
  );
}
