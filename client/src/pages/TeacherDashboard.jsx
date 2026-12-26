import { useEffect, useState } from "react";
import Layout from "../components/Layout";
import TimetableGrid from "../components/TimetableGrid";
import api from "../api/axios";
import { PERIODS, MIN_ATTENDANCE, errMsg, today } from "../utils/constants";
import { CorrectionRequestsPanel } from "../components/teacher/CorrectionRequestsPanel";

const TABS = ["Today", "Mark Attendance", "Correction Requests", "Semester Report", "My Timetable"];

export default function TeacherDashboard() {
  const [tab, setTab] = useState(TABS[0]);
  const [subjects, setSubjects] = useState([]);
  const [prefill, setPrefill] = useState(null);
  const [corrBadge, setCorrBadge] = useState(0);

  useEffect(() => {
    api.get("/teacher/subjects").then((r) => setSubjects(r.data)).catch(() => setSubjects([]));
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
      tabs={TABS}
      tab={tab}
      setTab={setTab}
      tabBadges={{ "Correction Requests": corrBadge }}
    >
      {tab === "Today" && <Today onMark={goMark} onTab={setTab} subjects={subjects} />}
      {tab === "Mark Attendance" && <MarkAttendance subjects={subjects} prefill={prefill} />}
      {tab === "Correction Requests" && <CorrectionRequestsPanel onCountChange={setCorrBadge} />}
      {tab === "Semester Report" && <Report subjects={subjects} />}
      {tab === "My Timetable" && <MyTimetable subjects={subjects} />}
    </Layout>
  );
}

function Today({ onMark, onTab, subjects }) {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState("");
  const date = today();

  useEffect(() => {
    api.get("/teacher/today", { params: { date } }).then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e)));
  }, []);

  return (
    <div>
      <h3>Today's classes {data && <small className="muted">({data.day}, {date})</small>}</h3>
      {msg && <p className="error">{msg}</p>}
      {data && data.classes.length === 0 && <p className="muted">No classes in your timetable today.</p>}
      {data && data.classes.length > 0 && (
        <div className="scroll">
          <table>
            <thead><tr><th>Period</th><th>Time</th><th>Subject</th><th>Class</th><th>Attendance</th><th></th></tr></thead>
            <tbody>
              {data.classes.map((c) => (
                <tr key={c._id}>
                  <td>{c.period}</td>
                  <td>{c.startTime ? `${c.startTime}-${c.endTime}` : "-"}</td>
                  <td>{c.subject.name} <small className="muted">({c.subject.code})</small></td>
                  <td>{c.branch} - Sem {c.semester}</td>
                  <td>{c.marked ? <b className="ok">Marked</b> : <b className="low">Pending</b>}</td>
                  <td><button onClick={() => onMark({ subjectId: c.subject._id, period: c.period, date })}>{c.marked ? "Edit" : "Mark now"}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3>Quick actions</h3>
      <div className="quick">
        <button className="quick-btn" onClick={() => onTab("Mark Attendance")}><b>Mark attendance</b><span>Any subject, date or period</span></button>
        <button className="quick-btn" onClick={() => onTab("Semester Report")}><b>Semester report</b><span>Attendance % of every student</span></button>
        <button className="quick-btn" onClick={() => onTab("My Timetable")}><b>My timetable</b><span>{subjects.length} subject(s) assigned</span></button>
      </div>
    </div>
  );
}

function MyTimetable({ subjects }) {
  const [entries, setEntries] = useState([]);
  useEffect(() => { api.get("/teacher/timetable").then((r) => setEntries(r.data)); }, []);
  return (
    <div>
      <p className="muted">Your subjects: {subjects.length ? subjects.map((s) => `${s.code} (${s.branch} Sem ${s.semester})`).join(", ") : "none assigned yet"}</p>
      <TimetableGrid entries={entries} showClass />
    </div>
  );
}

function MarkAttendance({ subjects, prefill }) {
  const [subjectId, setSubjectId] = useState(prefill?.subjectId || "");
  const [date, setDate] = useState(prefill?.date || today());
  const [period, setPeriod] = useState(prefill?.period || 1);
  const [students, setStudents] = useState([]);
  const [status, setStatus] = useState({});
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!subjectId) return setStudents([]);
    (async () => {
      try {
        const [st, ex] = await Promise.all([
          api.get(`/teacher/subjects/${subjectId}/students`),
          api.get("/teacher/attendance", { params: { subjectId, date, period } }),
        ]);
        const map = {};
        st.data.forEach((s) => (map[s._id] = "present"));
        ex.data.forEach((a) => (map[a.student] = a.status));
        setStudents(st.data);
        setStatus(map);
        setMsg(ex.data.length ? "Attendance already marked for this period. You can edit and save again." : "");
      } catch (e) { setMsg(errMsg(e)); }
    })();
  }, [subjectId, date, period]);

  const markAll = (v) => setStatus(Object.fromEntries(students.map((s) => [s._id, v])));
  const toggle = (id) => setStatus({ ...status, [id]: status[id] === "present" ? "absent" : "present" });

  const save = async () => {
    try {
      const records = students.map((s) => ({ studentId: s._id, status: status[s._id] }));
      setMsg((await api.post("/teacher/attendance", { subjectId, date, period, records })).data.message);
    } catch (e) { setMsg(errMsg(e)); }
  };

  const presentCount = Object.values(status).filter((v) => v === "present").length;

  return (
    <div>
      <div className="row">
        <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
          <option value="">Select subject</option>
          {subjects.map((s) => <option key={s._id} value={s._id}>{s.code} - {s.name} ({s.branch} Sem {s.semester})</option>)}
        </select>
        <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
        <select value={period} onChange={(e) => setPeriod(Number(e.target.value))}>{PERIODS.map((p) => <option key={p} value={p}>Period {p}</option>)}</select>
      </div>

      {!subjectId && <p className="muted">Select a subject to see the class list. Tip: use the "Today" tab to jump here with everything pre-filled.</p>}

      {subjectId && (
        <>
          <div className="row">
            <button className="btn-outline" onClick={() => markAll("present")}>All present</button>
            <button className="btn-outline" onClick={() => markAll("absent")}>All absent</button>
            <span className="muted">Present: {presentCount} / {students.length}</span>
            {students.length > 0 && <button onClick={save}>Save attendance</button>}
          </div>
          <div className="scroll">
            <table>
              <thead><tr><th>Roll</th><th>Name</th><th>Status (tap to change)</th></tr></thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s._id}>
                    <td>{s.rollNo}</td><td>{s.name}</td>
                    <td>
                      <button className={status[s._id] === "present" ? "pill present" : "pill absent"} onClick={() => toggle(s._id)}>
                        {status[s._id] === "present" ? "Present" : "Absent"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!students.length && <p className="muted pad">No students in this class yet.</p>}
          </div>
          {students.length > 0 && <button onClick={save}>Save attendance</button>}
        </>
      )}
      {msg && <p className="msg">{msg}</p>}
    </div>
  );
}

function Report({ subjects }) {
  const [subjectId, setSubjectId] = useState("");
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!subjectId) return setData(null);
    api.get(`/teacher/subjects/${subjectId}/report`).then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [subjectId]);

  return (
    <div>
      <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
        <option value="">Select subject</option>
        {subjects.map((s) => <option key={s._id} value={s._id}>{s.code} - {s.name} ({s.branch} Sem {s.semester})</option>)}
      </select>
      {msg && <p className="error">{msg}</p>}
      {data && (
        <>
          <p className="muted">Classes taken so far: <b>{data.classesTaken}</b></p>
          <div className="scroll">
            <table>
              <thead><tr><th>Roll</th><th>Name</th><th>Held</th><th>Attended</th><th>%</th></tr></thead>
              <tbody>
                {data.students.map((s) => (
                  <tr key={s._id}>
                    <td>{s.rollNo}</td><td>{s.name}</td><td>{s.held}</td><td>{s.attended}</td>
                    <td className={s.held && s.percentage < MIN_ATTENDANCE ? "low" : "ok"}><b>{s.held ? `${s.percentage}%` : "-"}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
