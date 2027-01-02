import { useCallback, useEffect, useState } from "react";
import { CalendarClock, CheckCircle2, Clock, Download, Mail, ShieldAlert, AlertTriangle } from "lucide-react";
import Layout from "../components/Layout";
import TimetableGrid from "../components/TimetableGrid";
import { StudentHistoryTab, StudentRequestsTab } from "../components/student/StudentRequestsView";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";
import { downloadFile } from "../utils/download";
import { MIN_ATTENDANCE, errMsg, todayName } from "../utils/constants";
import { Alert } from "../components/ui/Alert";
import { AttendanceBadge, ProgressBar } from "../components/ui/Attendance";
import { Avatar } from "../components/ui/Avatar";
import { Button } from "../components/ui/Button";
import { EmptyState, StatusBadge } from "../components/ui/primitives";

const TABS = ["Attendance", "History", "My Requests", "Timetable"];

// simple advice to stay above 75% (integer maths)
function advice(r) {
  const h = r.held, a = r.attended;
  if (!h) return "No classes yet";
  if (r.percentage >= MIN_ATTENDANCE) {
    const canMiss = Math.floor((4 * a - 3 * h) / 3);
    return canMiss > 0 ? `You can miss ${canMiss} more class${canMiss > 1 ? "es" : ""}` : "Do not miss the next class";
  }
  return `Attend next ${3 * h - 4 * a} classes in a row to reach ${MIN_ATTENDANCE}%`;
}

export default function StudentDashboard() {
  const { user } = useAuth();
  const [tab, setTab] = useState(TABS[0]);
  const [month, setMonth] = useState("");
  const [semChoices, setSemChoices] = useState([]);
  const [selectedSem, setSelectedSem] = useState("");
  const [isFrozen, setIsFrozen] = useState(false);
  const [att, setAtt] = useState(null);
  const [entries, setEntries] = useState([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api
      .get("/attendance/semesters/me")
      .then((r) => setSemChoices(r.data?.data || []))
      .catch(() => {});
  }, []);

  const loadAttendance = useCallback(async () => {
    try {
      // Prefer v2 materialized summary / frozen snapshot when viewing semester view
      if (!month) {
        const params = {};
        if (selectedSem) {
          const [academicSessionId, semesterNumber] = selectedSem.split(":");
          params.academicSessionId = academicSessionId;
          params.semesterNumber = semesterNumber;
        }
        const v2 = await api.get("/attendance/summary/me", { params });
        const v2Data = v2.data?.data;
        if (v2Data && Array.isArray(v2Data.rows) && v2Data.rows.length > 0) {
          setIsFrozen(Boolean(v2Data.isFrozen));
          setAtt({
            rows: v2Data.rows.map((r) => ({
              subjectId: r.offeringId?._id || r._id,
              name: r.offeringId?.name || "Subject",
              code: r.offeringId?.code || "-",
              teacher: r.teacherName || "-",
              held: r.held,
              attended: r.countedAttended,
              percentage: r.percentage,
              adviceText: r.advice?.message,
            })),
            overall: {
              held: v2Data.overall.held,
              attended: v2Data.overall.attended,
              percentage: v2Data.overall.percentage,
            },
          });
          return;
        }
      }
      setIsFrozen(false);
      const r = await api.get("/campus/student/attendance", { params: month ? { month } : {} });
      setAtt(r.data);
    } catch (e) {
      setMsg(errMsg(e));
    }
  }, [month, selectedSem]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  useEffect(() => {
    api.get("/campus/student/timetable").then((r) => setEntries(r.data)).catch((e) => setMsg(errMsg(e)));
  }, []);

  const todays = entries.filter((e) => e.day === todayName()).sort((a, b) => a.period - b.period);
  const low = att ? att.rows.filter((r) => r.held && r.percentage < MIN_ATTENDANCE) : [];

  return (
    <Layout
      title={user.isReadOnly ? "Alumni Portal (Read-Only)" : "Student Panel"}
      description="Track subject-wise attendance, inspect past semesters, download PDF statements, and check your timetable."
      tabs={TABS}
      tab={tab}
      setTab={setTab}
    >
      {/* Student identity card — cleanly separated fields, no squished text */}
      <div className="mb-5 rounded-xl border border-border bg-surface p-4 sm:p-5 shadow-xs flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <Avatar name={user.name || "Student"} size="lg" />
            <div className="min-w-0">
              <h2 className="m-0 text-lg font-bold text-fg leading-tight truncate">{user.name}</h2>
              <div className="mt-1 flex items-center gap-1.5 text-xs text-fg-muted truncate">
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{user.email || "—"}</span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <StatusBadge
              label={user.isReadOnly ? "Alumni (Read-Only)" : "Active Student"}
              tone={user.isReadOnly ? "warning" : "success"}
            />
            {isFrozen && <StatusBadge label="Frozen snapshot" tone="neutral" />}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2.5 min-w-0">
            <div className="text-xs font-medium text-fg-muted">Roll No</div>
            <div className="mt-0.5 text-sm font-semibold text-fg tabular-nums truncate">{user.rollNo || "—"}</div>
          </div>
          <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2.5 min-w-0">
            <div className="text-xs font-medium text-fg-muted">Branch</div>
            <div className="mt-0.5 text-sm font-semibold text-fg truncate">{user.branch || "—"}</div>
          </div>
          <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2.5 min-w-0">
            <div className="text-xs font-medium text-fg-muted">Batch</div>
            <div className="mt-0.5 text-sm font-semibold text-fg tabular-nums truncate">{user.batch || "—"}</div>
          </div>
          <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2.5 min-w-0">
            <div className="text-xs font-medium text-fg-muted">Semester</div>
            <div className="mt-0.5 text-sm font-semibold text-fg tabular-nums truncate">
              {user.semester ? `Semester ${user.semester}` : "—"}
            </div>
          </div>
        </div>
      </div>

      {msg && <Alert tone="danger" className="mb-4" onDismiss={() => setMsg("")}>{msg}</Alert>}

      {tab === "Attendance" && att && (
        <div className="flex flex-col gap-5">
          {low.length > 0 && (
            <Alert tone="danger">
              <span className="inline-flex items-center gap-2 flex-wrap">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                Low attendance in: <b>{low.map((r) => r.code).join(", ")}</b>. Minimum {MIN_ATTENDANCE}% required in every subject.
              </span>
            </Alert>
          )}

          {/* Keep .cards .card h1 classes intact for approvals-flow.spec.ts */}
          {(() => {
            const pct = att.overall.held ? att.overall.percentage : 0;
            const hasData = att.overall.held > 0;
            const isSafe = hasData && pct >= MIN_ATTENDANCE && low.length === 0;
            const isRisk = hasData && pct < MIN_ATTENDANCE;
            const verdictTitle = !hasData
              ? "No classes recorded yet"
              : isRisk
              ? "Your attendance is below the safe limit"
              : low.length > 0
              ? `Overall is safe, but ${low.length} subject${low.length > 1 ? "s are" : " is"} low`
              : "Yes, your attendance is safe";
            return (
              <div className="cards grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div
                  className={`card lg:col-span-2 rounded-xl border bg-surface p-5 shadow-xs flex flex-col gap-3.5 ${
                    isRisk
                      ? "border-att-risk-border"
                      : isSafe
                      ? "border-att-good-border"
                      : hasData
                      ? "border-att-caution-border"
                      : "border-border"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold">
                        {isRisk ? (
                          <span className="inline-flex items-center gap-1.5 text-att-risk">
                            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                            Below {MIN_ATTENDANCE}% minimum
                          </span>
                        ) : isSafe ? (
                          <span className="inline-flex items-center gap-1.5 text-att-good">
                            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            Safe standing
                          </span>
                        ) : hasData ? (
                          <span className="inline-flex items-center gap-1.5 text-att-caution">
                            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                            Watch low subject{low.length > 1 ? "s" : ""}
                          </span>
                        ) : (
                          <span className="text-fg-muted">Attendance summary</span>
                        )}
                      </div>
                      <h2 className="m-0 mt-1 text-base sm:text-lg font-bold text-fg leading-snug">
                        {verdictTitle}
                      </h2>
                      <p className="m-0 mt-0.5 text-xs text-fg-muted tabular-nums">
                        {att.overall.attended} attended out of {att.overall.held} held classes · Minimum limit {MIN_ATTENDANCE}%
                      </p>
                    </div>
                    <h1 className="m-0 text-3xl sm:text-4xl font-extrabold text-fg tabular-nums leading-none shrink-0">
                      {hasData ? `${att.overall.percentage}%` : "-"}
                    </h1>
                  </div>
                  <ProgressBar value={pct} target={MIN_ATTENDANCE} height={12} label="Overall attendance" />
                </div>

                <div className="card rounded-xl border border-border bg-surface p-5 shadow-xs flex items-center gap-4">
                  <span className="h-12 w-12 rounded-xl bg-primary-soft text-primary inline-grid place-items-center shrink-0">
                    <Clock className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <div>
                    <h1 className="m-0 text-3xl font-bold text-fg tabular-nums leading-tight">{todays.length}</h1>
                    <p className="m-0 mt-1 text-sm text-fg-muted">Classes today ({todayName()})</p>
                  </div>
                </div>
              </div>
            );
          })()}

          {todays.length > 0 && (
            <div className="rounded-xl border border-border bg-surface p-4 shadow-xs flex flex-wrap items-center gap-2 text-sm">
              <b className="text-fg mr-1">Today:</b>
              {todays.map((e) => (
                <span key={e._id} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-fg">
                  <span className="text-primary font-semibold tabular-nums">P{e.period}</span>
                  <span>{e.subject.code}</span>
                  {e.startTime && <span className="text-fg-muted tabular-nums">{e.startTime}</span>}
                </span>
              ))}
            </div>
          )}

          {/* Filters & PDF statement */}
          <div className="rounded-xl border border-border bg-surface p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {semChoices.length > 0 && !month && (
                <div className="flex items-center gap-2">
                  <label htmlFor="stu-sem-select" className="text-xs font-semibold text-fg-secondary">Semester</label>
                  <select
                    id="stu-sem-select"
                    className="min-h-[44px] rounded-md border border-border-strong bg-surface px-3 text-sm text-fg"
                    value={selectedSem}
                    onChange={(e) => setSelectedSem(e.target.value)}
                  >
                    <option value="">Current semester</option>
                    {semChoices.map((sc) => (
                      <option key={`${sc.academicSessionId}:${sc.semesterNumber}`} value={`${sc.academicSessionId}:${sc.semesterNumber}`}>
                        Sem {sc.semesterNumber} · {sc.sessionLabel}{sc.isFrozen ? " (Frozen)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex items-center gap-2">
                <label htmlFor="stu-mo-select" className="text-xs font-semibold text-fg-secondary">Month</label>
                <input
                  id="stu-mo-select"
                  type="month"
                  className="min-h-[44px] rounded-md border border-border-strong bg-surface px-3 text-sm text-fg"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                />
              </div>
              {month ? (
                <Button type="button" variant="outline" size="sm" onClick={() => setMonth("")}>
                  Whole semester
                </Button>
              ) : (
                <span className="text-xs text-fg-muted">{isFrozen ? "Frozen snapshot (past semester)" : "Whole semester"}</span>
              )}
            </div>

            {!month && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const params = { format: "pdf" };
                  if (selectedSem) {
                    const [academicSessionId, semesterNumber] = selectedSem.split(":");
                    params.academicSessionId = academicSessionId;
                    params.semesterNumber = semesterNumber;
                  }
                  downloadFile("/reports/student-statement/me", params, "attendance-statement.pdf").catch((e) => setMsg(errMsg(e)));
                }}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download Statement (PDF)
              </Button>
            )}
          </div>

          {/* Subject-wise Breakdown: cards on mobile, table on desktop */}
          {att.rows.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="h-5 w-5" />}
              title="No subjects added for your semester yet"
              description="Once your department assigns subjects and marks classes, your progress rings will appear here."
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 md:hidden">
                {att.rows.map((r) => (
                  <div key={r.subjectId} className="rounded-xl border border-border bg-surface p-4 shadow-xs flex flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-fg leading-snug">{r.name}</div>
                        <div className="text-xs text-fg-muted tabular-nums">
                          {r.code} · {r.teacher} · {r.attended}/{r.held} held
                        </div>
                      </div>
                      {r.held ? <AttendanceBadge percentage={r.percentage} showLabel={false} /> : <span className="text-xs text-fg-muted">-</span>}
                    </div>
                    <ProgressBar value={r.held ? r.percentage : 0} target={MIN_ATTENDANCE} height={8} label={r.name} />
                    {!month && (
                      <div className="text-xs text-fg-secondary">{r.adviceText || advice(r)}</div>
                    )}
                  </div>
                ))}
              </div>

              <div className="hidden md:block rounded-xl border border-border bg-surface shadow-xs overflow-hidden">
                <div className="scroll">
                  <table>
                    <thead>
                      <tr><th>Subject</th><th>Teacher</th><th>Classes</th><th>Progress</th><th>Status</th><th>What to do</th></tr>
                    </thead>
                    <tbody>
                      {att.rows.map((r) => (
                        <tr key={r.subjectId}>
                          <td>
                            <div className="font-medium text-fg">{r.name}</div>
                            <div className="text-xs text-fg-muted tabular-nums">{r.code}</div>
                          </td>
                          <td className="text-fg-secondary">{r.teacher}</td>
                          <td className="tabular-nums text-fg-secondary whitespace-nowrap">
                            <b className="text-fg">{r.attended}</b> / {r.held}
                          </td>
                          <td className="min-w-[140px]">
                            <ProgressBar value={r.held ? r.percentage : 0} target={MIN_ATTENDANCE} height={8} label={r.name} />
                          </td>
                          <td>{r.held ? <AttendanceBadge percentage={r.percentage} /> : <span className="text-fg-muted">-</span>}</td>
                          <td className="text-xs text-fg-secondary">{month ? "-" : r.adviceText || advice(r)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {tab === "History" && <StudentHistoryTab onChanged={() => { loadAttendance(); setTab("My Requests"); }} />}
      {tab === "My Requests" && <StudentRequestsTab />}

      {tab === "Timetable" && (
        <div className="rounded-xl border border-border bg-surface p-4 sm:p-5 shadow-xs flex flex-col gap-3">
          <h3 className="m-0 text-base font-semibold text-fg">Semester {user.semester} timetable</h3>
          <TimetableGrid entries={entries} />
        </div>
      )}
    </Layout>
  );
}
