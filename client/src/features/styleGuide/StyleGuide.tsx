import React, { Suspense, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Download,
  HelpCircle,
  Users,
} from "lucide-react";
import {
  Alert,
  AttendanceBadge,
  Avatar,
  Button,
  Combobox,
  ConfirmDialog,
  DataTable,
  DatePicker,
  Drawer,
  EmptyState,
  FileDropzone,
  FormField,
  Input,
  Modal,
  PageHeader,
  ProgressRing,
  Select,
  Skeleton,
  StatCard,
  StatusBadge,
  Stepper,
  Tabs,
  ThemeToggle,
  Tooltip,
  useToast,
} from "../../components/ui";
import type { ColumnDef } from "../../components/ui/DataTable";
import { BRAND_PRESETS, applyBrandColor } from "../../lib/brandTheme";
import { AUTH_IMAGES } from "../../lib/authImages";

const LazyChartsDemo = React.lazy(async () => {
  const mod = await import("../../components/ui/Charts");
  return {
    default: function ChartsDemo() {
      const barData = [
        { dept: "CSE", pct: 88 },
        { dept: "ECE", pct: 81 },
        { dept: "ME", pct: 72 },
        { dept: "CE", pct: 85 },
      ];
      const lineData = [
        { week: "W1", pct: 80 },
        { week: "W2", pct: 83 },
        { week: "W3", pct: 79 },
        { week: "W4", pct: 86 },
        { week: "W5", pct: 88 },
      ];
      const pieData = [
        { name: "Good (≥85%)", value: 42, colorVar: "var(--att-good)" },
        { name: "Caution (75–84%)", value: 21, colorVar: "var(--att-caution)" },
        { name: "Risk (<75%)", value: 9, colorVar: "var(--att-risk)" },
      ];

      return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <mod.ChartCard title="Department Average" description="Average attendance % by branch">
            <mod.ThemedBarChart data={barData} xKey="dept" yKey="pct" name="Attendance %" />
          </mod.ChartCard>
          <mod.ChartCard title="Weekly Trend" description="Overall campus attendance trajectory">
            <mod.ThemedLineChart data={lineData} xKey="week" yKey="pct" name="Attendance %" />
          </mod.ChartCard>
          <mod.ChartCard title="Tier Distribution" description="Students by 3-tier scale">
            <mod.ThemedPieChart data={pieData} />
          </mod.ChartCard>
        </div>
      );
    },
  };
});

interface SampleRow {
  id: string;
  rollNo: string;
  name: string;
  dept: string;
  pct: number;
  status: string;
}

const SAMPLE_ROWS: SampleRow[] = [
  { id: "1", rollNo: "25CSE001", name: "Aarav Kumar", dept: "CSE", pct: 91.2, status: "active" },
  { id: "2", rollNo: "25CSE002", name: "Ananya Sharma", dept: "CSE", pct: 82.4, status: "active" },
  { id: "3", rollNo: "25ECE014", name: "Rohan Verma", dept: "ECE", pct: 68.0, status: "pending" },
  { id: "4", rollNo: "25ME009", name: "Priya Singh", dept: "ME", pct: 86.5, status: "active" },
  { id: "5", rollNo: "25CE022", name: "Kunal Raj", dept: "CE", pct: 74.2, status: "active" },
];

const COLUMNS: ColumnDef<SampleRow>[] = [
  {
    key: "rollNo",
    header: "Roll No",
    sortable: true,
    sortValue: (r) => r.rollNo,
    render: (r) => <span className="font-mono text-xs tabular-nums">{r.rollNo}</span>,
  },
  {
    key: "name",
    header: "Student",
    sortable: true,
    sortValue: (r) => r.name,
    render: (r) => (
      <div className="flex items-center gap-2">
        <Avatar name={r.name} size="sm" />
        <span className="font-medium text-fg">{r.name}</span>
      </div>
    ),
  },
  {
    key: "dept",
    header: "Dept",
    sortable: true,
    sortValue: (r) => r.dept,
    render: (r) => <StatusBadge label={r.dept} tone="neutral" />,
  },
  {
    key: "pct",
    header: "Attendance",
    sortable: true,
    sortValue: (r) => r.pct,
    render: (r) => <AttendanceBadge percentage={r.pct} />,
  },
  {
    key: "status",
    header: "Account",
    defaultHidden: false,
    render: (r) => (
      <StatusBadge label={r.status} tone={r.status === "active" ? "success" : "warning"} />
    ),
  },
];

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5 sm:p-6 shadow-xs flex flex-col gap-4">
      <div>
        <h2 className="m-0 text-base font-semibold text-fg">{title}</h2>
        {description && <p className="m-0 mt-0.5 text-sm text-fg-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export default function StyleGuide() {
  const { showToast } = useToast();
  const [comboVal, setComboVal] = useState("cse");
  const [dateVal, setDateVal] = useState("2026-12-26");
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [activeBrand, setActiveBrand] = useState("#1d4ed8");

  return (
    <div className="min-h-screen bg-bg text-fg">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
            <ArrowLeft className="h-4 w-4" />
            Back to portal
          </Link>
          <ThemeToggle />
        </div>

        <PageHeader
          title="Design System & Component Library"
          description="Calm, accessible college ERP tokens and reusable primitives shared across all 4 roles (light & dark mode)."
          meta="Task G1 · /style-guide"
          action={
            <Button
              onClick={() =>
                showToast("Attendance saved for CSE Sem 3", "success", {
                  action: {
                    label: "Undo",
                    onClick: () => showToast("Change reverted", "info"),
                  },
                })
              }
            >
              <CheckCircle2 className="h-4 w-4" />
              Preview Undo Toast
            </Button>
          }
        />

        {/* Brand Color Preview (Client-only) */}
        <Section
          title="Runtime Brand Accent Preview"
          description="Client-side preview of CSS variable overrides. Backend College Settings persists name, code, city, and logo URL."
        >
          <div className="flex flex-wrap items-center gap-2">
            {BRAND_PRESETS.map((p) => (
              <button
                key={p.hex}
                type="button"
                onClick={() => {
                  setActiveBrand(p.hex);
                  applyBrandColor(p.hex === "#1d4ed8" ? null : p.hex);
                }}
                className="inline-flex items-center gap-2 h-9 px-3 rounded-md border border-border-strong bg-surface text-fg text-xs font-medium hover:bg-surface-hover"
              >
                <span className="h-3.5 w-3.5 rounded-full border border-black/15" style={{ background: p.hex }} />
                <span>{p.name}</span>
                {activeBrand === p.hex && <CheckCircle2 className="h-3.5 w-3.5 text-primary" />}
              </button>
            ))}
          </div>
        </Section>

        {/* Attendance 3-Tier Scale */}
        <Section
          title="3-Tier Attendance Scale"
          description="Used everywhere across dashboards, tables, and reports. Never relies on colour alone — always includes icon + label."
        >
          <div className="flex flex-wrap items-center gap-4">
            <AttendanceBadge percentage={91.4} />
            <AttendanceBadge percentage={79.5} />
            <AttendanceBadge percentage={68.2} />
            <AttendanceBadge percentage={null} />
          </div>
          <div className="flex flex-wrap items-center gap-6 pt-2">
            <div className="flex items-center gap-3">
              <ProgressRing value={91} label="Good example" />
              <div>
                <div className="text-sm font-semibold">85% and above</div>
                <div className="text-xs text-fg-muted">Good standing</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <ProgressRing value={79} label="Caution example" />
              <div>
                <div className="text-sm font-semibold">75% to 84%</div>
                <div className="text-xs text-fg-muted">Watch closely</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <ProgressRing value={68} label="Risk example" />
              <div>
                <div className="text-sm font-semibold">Below 75%</div>
                <div className="text-xs text-fg-muted">Action required</div>
              </div>
            </div>
          </div>
        </Section>

        {/* KPI StatCards */}
        <Section title="KPI Stat Cards" description="Tabular numerals, clean 1px border, semantic icon chip.">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Overall Attendance" value="86.4%" hint="Above 75% threshold" icon={<CheckCircle2 className="h-4 w-4" />} tone="success" />
            <StatCard label="Students Below 75%" value={12} hint="Needs follow-up" icon={<AlertTriangle className="h-4 w-4" />} tone="danger" />
            <StatCard label="Pending Approvals" value={5} hint="Users & corrections" icon={<CalendarClock className="h-4 w-4" />} tone="warning" />
            <StatCard label="Active Subjects" value={24} hint="Across 4 departments" icon={<BookOpen className="h-4 w-4" />} />
          </div>
        </Section>

        {/* Buttons, Badges, Avatars, Tooltips */}
        <Section title="Buttons, Badges, Avatars & Tooltips">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Delete</Button>
            <Button loading>Saving</Button>
            <Button size="touch" variant="outline">
              <Download className="h-4 w-4" />
              44px Touch Target
            </Button>
            <Tooltip content="Helpful keyboard-accessible tooltip">
              <Button variant="outline" size="icon" aria-label="Show tooltip">
                <HelpCircle className="h-4 w-4" />
              </Button>
            </Tooltip>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <StatusBadge label="Approved" tone="success" />
            <StatusBadge label="Pending" tone="warning" />
            <StatusBadge label="Rejected" tone="danger" />
            <StatusBadge label="Extra class" tone="default" />
            <StatusBadge label="Archived" tone="neutral" />
            <Avatar name="Aarav Kumar" size="sm" />
            <Avatar name="Priya Singh" size="md" />
            <Avatar name="College Admin" size="lg" />
          </div>
        </Section>

        {/* Forms */}
        <Section title="Form Controls & Validation">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <FormField label="Student email" required hint="Gmail or any valid email address">
              {({ id, describedBy }) => (
                <Input id={id} type="email" placeholder="student@gmail.com" aria-describedby={describedBy} />
              )}
            </FormField>
            <FormField label="Password with toggle" required>
              {({ id }) => <Input id={id} type="password" defaultValue="secret123" />}
            </FormField>
            <FormField label="Invalid field" required error="Roll number must be uppercase alphanumeric.">
              {({ id, describedBy, invalid }) => (
                <Input id={id} defaultValue="bad roll!" aria-describedby={describedBy} invalid={invalid} />
              )}
            </FormField>
            <FormField label="Department (Select)">
              {({ id }) => (
                <Select id={id} defaultValue="CSE">
                  <option value="CSE">Computer Science (CSE)</option>
                  <option value="ECE">Electronics (ECE)</option>
                  <option value="ME">Mechanical (ME)</option>
                </Select>
              )}
            </FormField>
            <FormField label="Branch (Searchable Combobox)">
              {({ id }) => (
                <Combobox
                  id={id}
                  value={comboVal}
                  onChange={setComboVal}
                  options={[
                    { value: "cse", label: "Computer Science", hint: "CSE" },
                    { value: "ece", label: "Electronics & Comm.", hint: "ECE" },
                    { value: "me", label: "Mechanical Engg.", hint: "ME" },
                    { value: "ce", label: "Civil Engg.", hint: "CE" },
                  ]}
                />
              )}
            </FormField>
            <FormField label="Date Picker">
              {({ id }) => <DatePicker id={id} value={dateVal} onChange={setDateVal} />}
            </FormField>
          </div>
          <FileDropzone file={file} onFileChange={setFile} />
        </Section>

        {/* Alerts & Stepper */}
        <Section title="Alerts & Stepper">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Alert tone="info" title="Editing window">Classes older than 3 days require HOD approval.</Alert>
            <Alert tone="success" title="Import verified">40 students added with 0 duplicate roll numbers.</Alert>
            <Alert tone="warning" title="Caution zone">3 subjects are between 75% and 84% attendance.</Alert>
            <Alert tone="danger" title="Action needed">Attendance dropped below 75% in CS301.</Alert>
          </div>
          <div className="pt-2">
            <Stepper
              currentStep={step}
              onStepClick={setStep}
              steps={[
                { label: "Upload file", description: "Excel or CSV" },
                { label: "Verify rows", description: "Preview errors" },
                { label: "Complete", description: "Students added" },
              ]}
            />
          </div>
        </Section>

        {/* Tabs, Overlays, EmptyState & Skeleton */}
        <Section title="Tabs, Modals, Drawers, Confirm Dialog & States">
          <Tabs
            variant="underline"
            items={[
              {
                value: "overlays",
                label: "Overlays",
                content: (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => setModalOpen(true)}>Open Modal</Button>
                    <Button variant="outline" onClick={() => setDrawerOpen(true)}>Open Drawer</Button>
                    <Button variant="danger" onClick={() => setConfirmOpen(true)}>Confirm Destructive Action</Button>
                  </div>
                ),
              },
              {
                value: "empty",
                label: "Empty & Loading",
                badge: 2,
                content: (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <EmptyState
                      icon={<Users className="h-5 w-5" />}
                      title="No classes scheduled today"
                      description="Your timetable has no entries for Sunday. Create an extra class if needed."
                      action={<Button size="sm">Add extra class</Button>}
                    />
                    <div className="rounded-lg border border-border p-5 flex flex-col gap-3">
                      <Skeleton height={20} width="45%" />
                      <Skeleton height={14} width="85%" />
                      <Skeleton height={44} />
                      <Skeleton height={44} />
                    </div>
                  </div>
                ),
              },
            ]}
          />
        </Section>

        {/* DataTable */}
        <Section
          title="Responsive DataTable"
          description="Supports sorting, search, column visibility, row selection, pagination, sticky header, and automatic card layout on mobile."
        >
          <DataTable
            rows={SAMPLE_ROWS}
            columns={COLUMNS}
            selectable
            searchPlaceholder="Search by roll no, name, or dept…"
            searchFilter={(r, q) =>
              r.rollNo.toLowerCase().includes(q) ||
              r.name.toLowerCase().includes(q) ||
              r.dept.toLowerCase().includes(q)
            }
            bulkActions={(ids, clear) => (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  showToast(`Action queued for ${ids.length} row(s)`, "info", {
                    action: { label: "Undo", onClick: () => showToast("Action undone", "info") },
                  });
                  clear();
                }}
              >
                Mark selected
              </Button>
            )}
          />
        </Section>

        {/* Lazy-loaded Charts */}
        <Section title="Themed Charts (Recharts — Lazy Loaded)" description="Recharts is split into its own chunk so login and shell remain fast.">
          <Suspense fallback={<Skeleton height={220} />}>
            <LazyChartsDemo />
          </Suspense>
        </Section>

        {/* Auth Campus Image Breakpoint Crops */}
        <Section
          title="Auth Campus Image Crops (360 / 768 / 1280 / 1920 px)"
          description="Verifies that the baked-in top text is cropped off campus-login and the bottom-left sign stays visible on campus-signup."
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: "Login · 360px (mobile)", img: AUTH_IMAGES.login, pos: "74% 55%", scrim: "auth-scrim--login", ratio: "16 / 10" },
              { label: "Login · 768px (tablet)", img: AUTH_IMAGES.login, pos: "74% 55%", scrim: "auth-scrim--login", ratio: "16 / 9" },
              { label: "Login · 1280px (desktop)", img: AUTH_IMAGES.login, pos: "55% 58%", scrim: "auth-scrim--login", ratio: "4 / 5" },
              { label: "Login · 1920px (wide)", img: AUTH_IMAGES.login, pos: "55% 58%", scrim: "auth-scrim--login", ratio: "1 / 1" },
              { label: "Signup · 360px (mobile)", img: AUTH_IMAGES.signup, pos: "20% 92%", scrim: "auth-scrim--signup", ratio: "16 / 10" },
              { label: "Signup · 768px (tablet)", img: AUTH_IMAGES.signup, pos: "22% 95%", scrim: "auth-scrim--signup", ratio: "16 / 9" },
              { label: "Signup · 1280px (desktop)", img: AUTH_IMAGES.signup, pos: "25% 100%", scrim: "auth-scrim--signup", ratio: "4 / 5" },
              { label: "Signup · 1920px (wide)", img: AUTH_IMAGES.signup, pos: "25% 100%", scrim: "auth-scrim--signup", ratio: "1 / 1" },
            ].map((item) => (
              <figure key={item.label} className="m-0 flex flex-col gap-1.5">
                <div
                  className="relative overflow-hidden rounded-lg border border-border bg-slate-900"
                  style={{ aspectRatio: item.ratio }}
                >
                  <img
                    src={item.img.fallbackSrc}
                    alt=""
                    aria-hidden="true"
                    width={item.img.width}
                    height={item.img.height}
                    className="w-full h-full object-cover block"
                    style={{ objectPosition: item.pos }}
                  />
                  <div className={`auth-scrim ${item.scrim}`} aria-hidden="true" />
                </div>
                <figcaption className="text-xs text-fg-muted">
                  {item.label} · <code>{item.pos}</code>
                </figcaption>
              </figure>
            ))}
          </div>
        </Section>
      </div>

      <Modal open={modalOpen} onOpenChange={setModalOpen} title="Example Modal" description="Focus-trapped Radix dialog with Escape close.">
        <p className="m-0 text-sm text-fg-muted">Use modals for short focused tasks like editing a record or changing a password.</p>
        <div className="mt-4 flex justify-end">
          <Button onClick={() => setModalOpen(false)}>Done</Button>
        </div>
      </Modal>

      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen} title="Example Drawer" description="Responsive side sheet on desktop or bottom sheet on mobile.">
        <p className="m-0 text-sm text-fg-muted">Use drawers for secondary navigation, filters, or detailed inspection panels.</p>
      </Drawer>

      <ConfirmDialog
        open={confirmOpen}
        title="Delete this record?"
        message="Use ConfirmDialog only for irreversible destructive actions. Prefer Toast Undo wherever possible."
        confirmLabel="Yes, delete"
        onConfirm={() => {
          setConfirmOpen(false);
          showToast("Deleted (demo only)", "error");
        }}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
