import { useEffect, useState } from "react";
import Layout from "../components/Layout";
import TimetableGrid from "../components/TimetableGrid";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";
import { MIN_ATTENDANCE, errMsg, todayName } from "../utils/constants";

const TABS = ["Attendance", "Timetable"];

// simple advice to stay above 75% (integer maths)
function advice(r) {
  const h = r.held, a = r.attended;
  if (!h) return "No classes yet";
  if (r.percentage >= MIN_ATTENDANCE) {
    const canMiss = Math.floor((4 * a - 3 * h) / 3);
    return canMiss > 0 ? `You can miss ${canMiss} more class${canMiss > 1 ? "es" : ""}` : "Do not miss the next class";
  }
  return `Attend next ${3 * h - 4 * a} classes in a row to reach 75%`;
}

export default function StudentDashboard() {
  const { user } = useAuth();
  const [tab, setTab] = useState(TABS[0]);
  const [month, setMonth] = useState(""); // "" = whole semester
  const [att, setAtt] = useState(null);
  const [entries, setEntries] = useState([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api.get("/student/attendance", { params: month ? { month } : {} }).then((r) => setAtt(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [month]);
  useEffect(() => {
    api.get("/student/timetable").then((r) => setEntries(r.data)).catch((e) => setMsg(errMsg(e)));
  }, []);

  const todays = entries.filter((e) => e.day === todayName()).sort((a, b) => a.period - b.period);
  const low = att ? att.rows.filter((r) => r.held && r.percentage < MIN_ATTENDANCE) : [];

  return (
    <Layout title="Student Panel" tabs={TABS} tab={tab} setTab={setTab}>
      <div className="profile">
        <b>{user.name}</b> | Roll: {user.rollNo} | {user.branch} | Batch {user.batch} | <b>Semester {user.semester}</b>
      </div>
      {msg && <p className="error">{msg}</p>}

      {tab === "Attendance" && att && (
        <div>
          {low.length > 0 && (
            <div className="alert">
              Low attendance in: <b>{low.map((r) => r.code).join(", ")}</b>. You need at least {MIN_ATTENDANCE}% in every subject.
            </div>
          )}

          <div className="cards">
            <div className={`card ${att.overall.held && att.overall.percentage < MIN_ATTENDANCE ? "low-card" : ""}`}>
              <h1>{att.overall.held ? `${att.overall.percentage}%` : "-"}</h1>
              <p>Overall ({att.overall.attended}/{att.overall.held} classes)</p>
            </div>
            <div className="card">
              <h1>{todays.length}</h1>
              <p>Classes today ({todayName()})</p>
            </div>
          </div>

          {todays.length > 0 && (
            <div className="panel">
              <b>Today:</b> {todays.map((e) => `P${e.period} ${e.subject.code}${e.startTime ? ` (${e.startTime})` : ""}`).join("  |  ")}
            </div>
          )}

          <div className="row">
            <label>View: </label>
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
            {month ? <button className="btn-outline" onClick={() => setMonth("")}>Whole semester</button> : <span className="muted">Whole semester</span>}
          </div>

          <div className="scroll">
            <table>
              <thead><tr><th>Subject</th><th>Teacher</th><th>Held</th><th>Attended</th><th>Attendance</th><th>What to do</th></tr></thead>
              <tbody>
                {att.rows.map((r) => (
                  <tr key={r.subjectId}>
                    <td>{r.name} <small className="muted">({r.code})</small></td>
                    <td>{r.teacher}</td><td>{r.held}</td><td>{r.attended}</td>
                    <td>
                      <div className="bar"><div className={r.held && r.percentage < MIN_ATTENDANCE ? "fill low-fill" : "fill"} style={{ width: `${r.percentage}%` }} /></div>
                      <b className={r.held && r.percentage < MIN_ATTENDANCE ? "low" : "ok"}>{r.held ? `${r.percentage}%` : "-"}</b>
                    </td>
                    <td><small>{month ? "" : advice(r)}</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!att.rows.length && <p className="muted pad">No subjects added for your semester yet.</p>}
          </div>
        </div>
      )}

      {tab === "Timetable" && (
        <div>
          <h3>Semester {user.semester} timetable</h3>
          <TimetableGrid entries={entries} />
        </div>
      )}
    </Layout>
  );
}
