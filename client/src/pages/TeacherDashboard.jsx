import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Save,
  WifiOff,
  XCircle,
} from "lucide-react";
import Layout from "../components/Layout";
import TimetableGrid from "../components/TimetableGrid";
import api from "../api/axios";
import { PERIODS, errMsg, today } from "../utils/constants";
import { enqueueOfflineAttendance, flushOfflineQueue, readOfflineQueue } from "../utils/offlineQueue";
import { CorrectionRequestsPanel } from "../components/teacher/CorrectionRequestsPanel";
import { Button } from "../components/ui/Button";
import { FormField, Input, Select } from "../components/ui/Input";
import { Alert } from "../components/ui/Alert";
import { AttendanceBadge } from "../components/ui/Attendance";
import { EmptyState, Skeleton, StatCard, StatusBadge } from "../components/ui/primitives";
import { cn } from "../lib/utils";

const TABS = ["Today", "Mark Attendance", "Correction Requests", "Semester Report", "My Timetable"];

export default function TeacherDashboard() {
  const [tab, setTab] = useState(TABS[0]);
  const [subjects, setSubjects] = useState([]);
  const [prefill, setPrefill] = useState(null);
  const [corrBadge, setCorrBadge] = useState(0);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [pendingSync, setPendingSync] = useState(() => readOfflineQueue().length);
  const [syncMsg, setSyncMsg] = useState("");

  const syncOfflineQueue = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const result = await flushOfflineQueue((payload) => api.post("/campus/teacher/attendance", payload));
    setPendingSync(result.remaining.length);
    if (result.synced > 0 || result.conflicts > 0) {
      setSyncMsg(
        `Synced ${result.synced} offline class${result.synced === 1 ? "" : "es"}${
          result.conflicts ? ` (${result.conflicts} conflict(s) need review)` : ""
        }.`
      );
    }
  }, []);

  useEffect(() => {
    const onOnline = () => {
      setIsOffline(false);
      syncOfflineQueue();
    };
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [syncOfflineQueue]);

  useEffect(() => {
    api.get("/campus/teacher/subjects").then((r) => setSubjects(r.data)).catch(() => setSubjects([]));
    api
      .get("/attendance/approvals/counts")
      .then((r) => setCorrBadge(r.data.data?.pendingCorrections || 0))
      .catch(() => {});
  }, []);

  const goMark = (p) => {
    setPrefill(p);
    setTab("Mark Attendance");
  };

  return (
    <Layout
      title="Teacher Panel"
      description="View today's schedule, mark attendance in 3 taps, review corrections, and track semester reports."
      tabs={TABS}
      tab={tab}
      setTab={setTab}
      tabBadges={{ "Correction Requests": corrBadge }}
    >
      {isOffline && (
        <Alert tone="warning" className="mb-4">
          <span className="inline-flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            You are offline. Saved attendance is queued locally and will sync automatically when you reconnect.
          </span>
        </Alert>
      )}
      {pendingSync > 0 && (
        <Alert tone="warning" className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <span>
              <b>Pending sync ({pendingSync}):</b> Attendance queued while offline.
            </span>
            <Button type="button" variant="outline" size="sm" onClick={syncOfflineQueue} disabled={isOffline}>
              Sync now
            </Button>
          </div>
        </Alert>
      )}
      {syncMsg && (
        <Alert tone="success" className="mb-4" onDismiss={() => setSyncMsg("")}>
          {syncMsg}
        </Alert>
      )}
      {tab === "Today" && <Today onMark={goMark} onTab={setTab} subjects={subjects} />}
      {tab === "Mark Attendance" && (
        <MarkAttendance
          subjects={subjects}
          prefill={prefill}
          isOffline={isOffline}
          onQueued={() => setPendingSync(readOfflineQueue().length)}
        />
      )}
      {tab === "Correction Requests" && <CorrectionRequestsPanel onCountChange={setCorrBadge} />}
      {tab === "Semester Report" && <Report subjects={subjects} />}
      {tab === "My Timetable" && <MyTimetable subjects={subjects} />}
    </Layout>
  );
}

function Today({ onMark, onTab, subjects }) {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState("");
  const date = useMemo(() => today(), []);

  useEffect(() => {
    api
      .get("/campus/teacher/today", { params: { date } })
      .then((r) => setData(r.data))
      .catch((e) => setMsg(errMsg(e)));
  }, [date]);

  const classes = data?.classes || [];
  const markedCount = classes.filter((c) => c.marked).length;
  const pendingCount = classes.length - markedCount;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label="Classes Today" value={data ? classes.length : "-"} icon={<Clock className="h-4 w-4" />} hint={data?.day || date} />
        <StatCard label="Marked" value={data ? markedCount : "-"} icon={<CheckCircle2 className="h-4 w-4" />} hint="Completed sessions" />
        <StatCard label="Pending" value={data ? pendingCount : "-"} icon={<ClipboardCheck className="h-4 w-4" />} hint="Need marking" />
        <StatCard label="My Subjects" value={subjects.length} icon={<CalendarClock className="h-4 w-4" />} hint="Assigned this term" />
      </div>

      {msg && <Alert tone="danger">{msg}</Alert>}

      <div className="rounded-xl border border-border bg-surface p-4 sm:p-5 shadow-xs flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 text-base font-semibold text-fg">
            Today&apos;s classes {data && <span className="text-sm font-normal text-fg-muted">({data.day}, {date})</span>}
          </h3>
          <Button type="button" variant="outline" size="sm" onClick={() => onTab("Mark Attendance")}>
            Open manual marking
          </Button>
        </div>

        {!data && !msg && (
          <div className="flex flex-col gap-2">
            <Skeleton height={68} />
            <Skeleton height={68} />
          </div>
        )}

        {data && classes.length === 0 && (
          <EmptyState
            icon={<CalendarClock className="h-5 w-5" />}
            title="No classes scheduled today"
            description="You can still select any assigned subject under Mark Attendance."
            action={
              <Button type="button" size="sm" onClick={() => onTab("Mark Attendance")}>
                Mark attendance
              </Button>
            }
          />
        )}

        {data && classes.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {classes.map((c) => (
              <div
                key={c._id}
                className="rounded-lg border border-border bg-surface-subtle p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex flex-col gap-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="rounded bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary tabular-nums">
                      Period {c.period}
                    </span>
                    <StatusBadge label={c.marked ? "Marked" : "Pending"} tone={c.marked ? "success" : "warning"} />
                  </div>
                  <div className="font-semibold text-sm text-fg truncate">
                    {c.subject.name} <span className="text-fg-muted font-normal">({c.subject.code})</span>
                  </div>
                  <div className="text-xs text-fg-muted">
                    {c.branch} · Sem {c.semester}
                    {c.startTime ? ` · ${c.startTime}–${c.endTime}` : ""}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={c.marked ? "outline" : "primary"}
                  className="min-h-[44px] shrink-0"
                  onClick={() => onMark({ subjectId: c.subject._id, period: c.period, date })}
                >
                  {c.marked ? "Edit" : "Mark now"}
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onTab("Mark Attendance")}
          className="rounded-xl border border-border bg-surface p-4 text-left shadow-xs hover:border-primary/50 hover:shadow-sm transition-all flex items-start gap-3"
        >
          <span className="h-9 w-9 rounded-lg bg-primary-soft text-primary inline-grid place-items-center shrink-0">
            <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <b className="text-sm text-fg">Mark attendance</b>
            <p className="m-0 mt-0.5 text-xs text-fg-muted">Any subject, date or period</p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => onTab("Semester Report")}
          className="rounded-xl border border-border bg-surface p-4 text-left shadow-xs hover:border-primary/50 hover:shadow-sm transition-all flex items-start gap-3"
        >
          <span className="h-9 w-9 rounded-lg bg-primary-soft text-primary inline-grid place-items-center shrink-0">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <b className="text-sm text-fg">Semester report</b>
            <p className="m-0 mt-0.5 text-xs text-fg-muted">Attendance % of every student</p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => onTab("My Timetable")}
          className="rounded-xl border border-border bg-surface p-4 text-left shadow-xs hover:border-primary/50 hover:shadow-sm transition-all flex items-start gap-3"
        >
          <span className="h-9 w-9 rounded-lg bg-primary-soft text-primary inline-grid place-items-center shrink-0">
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <b className="text-sm text-fg">My timetable</b>
            <p className="m-0 mt-0.5 text-xs text-fg-muted">{subjects.length} subject(s) assigned</p>
          </div>
        </button>
      </div>
    </div>
  );
}

function MyTimetable({ subjects }) {
  const [entries, setEntries] = useState([]);
  useEffect(() => {
    api.get("/campus/teacher/timetable").then((r) => setEntries(r.data)).catch(() => {});
  }, []);
  return (
    <div className="rounded-xl border border-border bg-surface p-4 sm:p-5 shadow-xs flex flex-col gap-3">
      <p className="m-0 text-sm text-fg-muted">
        Your subjects:{" "}
        <span className="text-fg font-medium">
          {subjects.length ? subjects.map((s) => `${s.code} (${s.branch} Sem ${s.semester})`).join(", ") : "none assigned yet"}
        </span>
      </p>
      <TimetableGrid entries={entries} showClass />
    </div>
  );
}

function draftKey(subjectId, date, period) {
  return `att_draft:${subjectId}:${date}:${period}`;
}

function MarkAttendance({ subjects, prefill, isOffline, onQueued }) {
  const [subjectId, setSubjectId] = useState(prefill?.subjectId || "");
  const [date, setDate] = useState(prefill?.date || today());
  const [period, setPeriod] = useState(prefill?.period || 1);
  const [students, setStudents] = useState([]);
  const [status, setStatus] = useState({});
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");
  const [busy, setBusy] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState(false);

  const persistDraft = useCallback(
    (nextMap) => {
      if (!subjectId) return;
      try {
        sessionStorage.setItem(draftKey(subjectId, date, period), JSON.stringify(nextMap));
      } catch {
        // ignore storage quota errors
      }
    },
    [subjectId, date, period]
  );

  useEffect(() => {
    if (!subjectId) {
      setStudents([]);
      setRestoredDraft(false);
      return;
    }
    (async () => {
      try {
        const [st, ex] = await Promise.all([
          api.get(`/campus/teacher/subjects/${subjectId}/students`),
          api.get("/campus/teacher/attendance", { params: { subjectId, date, period } }),
        ]);
        const map = {};
        st.data.forEach((s) => (map[s._id] = "present"));
        ex.data.forEach((a) => (map[a.student] = a.status));

        // F10: Restore unsaved draft from sessionStorage if present
        let restored = false;
        try {
          const saved = sessionStorage.getItem(draftKey(subjectId, date, period));
          if (saved) {
            const parsed = JSON.parse(saved);
            if (parsed && typeof parsed === "object") {
              Object.assign(map, parsed);
              restored = true;
            }
          }
        } catch {
          // ignore
        }

        setStudents(st.data);
        setStatus(map);
        setRestoredDraft(restored);
        if (restored) {
          setTone("warning");
          setMsg("Restored your unsaved local draft. Review and press Save attendance.");
        } else if (ex.data.length) {
          setTone("info");
          setMsg("Attendance already marked for this period. You can edit and save again.");
        } else {
          setMsg("");
        }
      } catch (e) {
        setTone("danger");
        setMsg(errMsg(e));
      }
    })();
  }, [subjectId, date, period]);

  const markAll = (v) => {
    const next = Object.fromEntries(students.map((s) => [s._id, v]));
    setStatus(next);
    persistDraft(next);
  };

  const toggle = (id) => {
    const next = { ...status, [id]: status[id] === "present" ? "absent" : "present" };
    setStatus(next);
    persistDraft(next);
  };

  const save = async () => {
    const records = students.map((s) => ({ studentId: s._id, status: status[s._id] }));
    if (isOffline) {
      enqueueOfflineAttendance({ subjectId, date, period, records });
      onQueued?.();
      setTone("warning");
      setMsg("Saved to offline queue (pending sync). It will upload automatically when back online.");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post("/campus/teacher/attendance", { subjectId, date, period, records });
      try {
        sessionStorage.removeItem(draftKey(subjectId, date, period));
      } catch {
        // ignore
      }
      setRestoredDraft(false);
      setTone("success");
      setMsg(data.message);
    } catch (e) {
      // Queue safely on network drop (no HTTP response received)
      if (!e?.response) {
        enqueueOfflineAttendance({ subjectId, date, period, records });
        onQueued?.();
        setTone("warning");
        setMsg("Network unreachable — attendance queued offline (pending sync).");
      } else {
        setTone("danger");
        setMsg(errMsg(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const presentCount = Object.values(status).filter((v) => v === "present").length;
  const absentCount = students.length - presentCount;

  return (
    <div className="flex flex-col gap-4 pb-20">
      <div className="rounded-xl border border-border bg-surface p-4 sm:p-5 shadow-xs grid grid-cols-1 sm:grid-cols-3 gap-4">
        <FormField label="Subject" htmlFor="mk-subj" required>
          <Select id="mk-subj" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">Select subject</option>
            {subjects.map((s) => (
              <option key={s._id} value={s._id}>
                {s.code} - {s.name} ({s.branch} Sem {s.semester})
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Date" htmlFor="mk-date" required>
          <Input id="mk-date" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
        </FormField>
        <FormField label="Period" htmlFor="mk-per" required>
          <Select id="mk-per" value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
            {PERIODS.map((p) => (
              <option key={p} value={p}>
                Period {p}
              </option>
            ))}
          </Select>
        </FormField>
      </div>

      {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

      {!subjectId && (
        <EmptyState
          icon={<ClipboardCheck className="h-5 w-5" />}
          title="Select a subject to start marking"
          description='Tip: open the "Today" tab to jump straight into a scheduled class with everything pre-filled.'
        />
      )}

      {subjectId && (
        <div className="rounded-xl border border-border bg-surface p-4 sm:p-5 shadow-xs flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => markAll("present")}>
                All present
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => markAll("absent")}>
                All absent
              </Button>
              {restoredDraft && <StatusBadge label="Draft restored" tone="warning" />}
            </div>
            <span className="text-xs text-fg-muted">
              All students default to Present · Tap any card to toggle
            </span>
          </div>

          {students.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-5 w-5" />}
              title="No students in this class yet"
              description="Ask your HOD to enroll students for this branch and semester."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {students.map((s) => {
                const isPresent = status[s._id] === "present";
                return (
                  <button
                    key={s._id}
                    type="button"
                    onClick={() => toggle(s._id)}
                    aria-pressed={isPresent}
                    className={cn(
                      "min-h-[60px] w-full rounded-xl border px-3.5 py-3 text-left transition-colors flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      isPresent
                        ? "border-att-good-border bg-att-good-soft text-fg hover:bg-att-good-soft/80"
                        : "border-att-risk-border bg-att-risk-soft text-fg hover:bg-att-risk-soft/80"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-fg-secondary tabular-nums">{s.rollNo || "-"}</div>
                      <div className="text-sm font-semibold text-fg truncate leading-snug">{s.name}</div>
                    </div>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shrink-0",
                        isPresent ? "bg-att-good text-white" : "bg-att-risk text-white"
                      )}
                    >
                      {isPresent ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Present
                        </>
                      ) : (
                        <>
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Absent
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subjectId && students.length > 0 && (
        <div className="sticky bottom-[calc(var(--bottom-nav-h)+10px+env(safe-area-inset-bottom))] sm:bottom-4 z-10 rounded-xl border border-border-strong bg-surface px-4 py-3 shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center justify-between sm:justify-start gap-3 text-sm tabular-nums">
            <span className="inline-flex items-center gap-1 font-semibold text-att-good">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Present: {presentCount}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-att-risk">
              <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              Absent: {absentCount}
            </span>
            <span className="text-fg-muted">Total: {students.length}</span>
          </div>
          <Button type="button" onClick={save} loading={busy} className="min-h-[44px] w-full sm:w-auto">
            <Save className="h-4 w-4" aria-hidden="true" />
            Save attendance
          </Button>
        </div>
      )}
    </div>
  );
}

function Report({ subjects }) {
  const [subjectId, setSubjectId] = useState("");
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!subjectId) return setData(null);
    api
      .get(`/campus/teacher/subjects/${subjectId}/report`)
      .then((r) => setData(r.data))
      .catch((e) => setMsg(errMsg(e)));
  }, [subjectId]);

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-border bg-surface p-4 sm:p-5 shadow-xs">
        <div className="max-w-md">
          <FormField label="Select Subject" htmlFor="tr-rep-subj">
            <Select id="tr-rep-subj" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <option value="">Choose a subject</option>
              {subjects.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.code} - {s.name} ({s.branch} Sem {s.semester})
                </option>
              ))}
            </Select>
          </FormField>
        </div>
      </div>

      {msg && <Alert tone="danger">{msg}</Alert>}

      {!data ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="Select a subject to view attendance %"
          description="See held classes, attended totals, and risk indicators for every enrolled student."
        />
      ) : (
        <div className="rounded-xl border border-border bg-surface p-4 sm:p-5 shadow-xs flex flex-col gap-3">
          <p className="m-0 text-sm text-fg-muted">
            Classes taken so far: <b className="text-fg tabular-nums">{data.classesTaken}</b>
          </p>
          {/* Phone list rows */}
          <div className="flex flex-col gap-2 md:hidden">
            {data.students.map((s) => (
              <div key={s._id} className="rounded-lg border border-border bg-surface-subtle p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-fg-secondary tabular-nums">{s.rollNo}</div>
                  <div className="text-sm font-semibold text-fg truncate">{s.name}</div>
                  <div className="text-xs text-fg-muted tabular-nums">{s.attended}/{s.held} classes</div>
                </div>
                <div className="shrink-0">
                  {s.held ? <AttendanceBadge percentage={s.percentage} showLabel={false} /> : <span className="text-xs text-fg-muted">-</span>}
                </div>
              </div>
            ))}
          </div>
          {/* Laptop table with sticky header */}
          <div className="hidden md:block scroll rounded-lg border border-border">
            <table>
              <thead>
                <tr><th>Roll</th><th>Name</th><th>Held</th><th>Attended</th><th>Attendance</th></tr>
              </thead>
              <tbody>
                {data.students.map((s) => (
                  <tr key={s._id}>
                    <td className="tabular-nums font-medium text-fg">{s.rollNo}</td>
                    <td className="font-medium text-fg">{s.name}</td>
                    <td className="tabular-nums">{s.held}</td>
                    <td className="tabular-nums">{s.attended}</td>
                    <td className="tabular-nums">
                      {s.held ? <AttendanceBadge percentage={s.percentage} /> : <span className="text-fg-muted">-</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
