import { useEffect, useState } from "react";
import Layout from "../components/Layout";
import api from "../api/axios";
import StudentsTab from "../components/admin/StudentsTab";
import TeachersTab from "../components/admin/TeachersTab";
import SubjectsTab from "../components/admin/SubjectsTab";
import TimetableTab from "../components/admin/TimetableTab";
import ReportsTab from "../components/admin/ReportsTab";
import SettingsTab from "../components/admin/SettingsTab";
import { ApprovalsInbox } from "../components/approvals/ApprovalsInbox";

const TABS = ["Home", "Approvals", "Students", "Teachers", "Subjects", "Timetable", "Reports", "Settings"];

export default function AdminDashboard() {
  const [tab, setTab] = useState("Home");
  const [approvalsBadge, setApprovalsBadge] = useState(0);

  useEffect(() => {
    api
      .get("/attendance/approvals/counts")
      .then((r) => {
        const c = r.data.data || {};
        setApprovalsBadge((c.pendingUsers || 0) + (c.pendingCorrections || 0) + (c.pendingExtraClasses || 0));
      })
      .catch(() => {});
  }, []);

  return (
    <Layout
      title="Admin / HOD Panel"
      tabs={TABS}
      tab={tab}
      setTab={setTab}
      tabBadges={{ Approvals: approvalsBadge }}
    >
      {tab === "Home" && <Home go={setTab} />}
      {tab === "Approvals" && <ApprovalsInbox onCountsChange={setApprovalsBadge} />}
      {tab === "Students" && <StudentsTab />}
      {tab === "Teachers" && <TeachersTab />}
      {tab === "Subjects" && <SubjectsTab />}
      {tab === "Timetable" && <TimetableTab />}
      {tab === "Reports" && <ReportsTab />}
      {tab === "Settings" && <SettingsTab />}
    </Layout>
  );
}

const ACTIONS = [
  ["Add / upload students", "One by one or from Excel", "Students"],
  ["Add teachers", "Create teacher logins", "Teachers"],
  ["Add subjects", "Assign a teacher to each", "Subjects"],
  ["Build timetable", "Branch + semester wise", "Timetable"],
  ["Attendance reports", "Class-wise, download Excel", "Reports"],
  ["Promote / send emails", "Next semester, monthly report", "Settings"],
];

function Home({ go }) {
  const [s, setS] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api
      .get("/admin/stats")
      .then((r) => setS(r.data))
      .catch((e) => setError(e?.response?.data?.message || "Failed to load dashboard stats"));
  }, []);
  if (error) return <p className="error">{error}</p>;
  if (!s) return <p>Loading...</p>;

  const steps = [
    ["Teachers added", s.teachers > 0, "Teachers"],
    ["Subjects added", s.subjects > 0, "Subjects"],
    ["Students added", s.students > 0, "Students"],
  ];

  return (
    <div>
      <div className="cards">
        <div className="card"><h1>{s.students}</h1><p>Students</p></div>
        <div className="card"><h1>{s.teachers}</h1><p>Teachers</p></div>
        <div className="card"><h1>{s.subjects}</h1><p>Subjects</p></div>
      </div>

      <h3>What do you want to do?</h3>
      <div className="quick">
        {ACTIONS.map(([t, d, tab]) => (
          <button key={t} className="quick-btn" onClick={() => go(tab)}>
            <b>{t}</b>
            <span>{d}</span>
          </button>
        ))}
      </div>

      {steps.some((x) => !x[1]) && (
        <>
          <h3>Setup checklist</h3>
          <div className="panel">
            {steps.map(([label, done, tab]) => (
              <p key={label}>
                <span className={done ? "ok" : "low"}>{done ? "Done" : "To do"}</span> - {label}
                {!done && <> <button className="btn-outline" onClick={() => go(tab)}>Go</button></>}
              </p>
            ))}
          </div>
        </>
      )}

      <h3>Classes (branch + semester)</h3>
      {s.classes.length === 0 && <p className="muted">No students yet.</p>}
      <div className="cards">
        {s.classes.map((c) => (
          <div className="card small" key={`${c.branch}-${c.semester}`}>
            <h2>{c.count}</h2>
            <p>{c.branch} - Sem {c.semester}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
