import { useEffect, useState } from "react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { errMsg } from "../utils/constants";
import { ApprovalsInbox } from "../components/approvals/ApprovalsInbox";
import StudentsTab from "../components/admin/StudentsTab";
import TeachersTab from "../components/admin/TeachersTab";
import SubjectsTab from "../components/admin/SubjectsTab";
import TimetableTab from "../components/admin/TimetableTab";
import ReportsTab from "../components/admin/ReportsTab";
import { UnassignedSubjectsBanner } from "../components/staff/StaffLifecyclePanels";
import { Alert } from "../components/ui/Alert";
import { Skeleton } from "../components/ui/primitives";

const TABS = ["Approvals", "Students", "Teachers", "Subjects", "Timetable", "Reports"];

export default function HodDashboard() {
  const [tab, setTab] = useState("Approvals");
  const [approvalsBadge, setApprovalsBadge] = useState(0);
  const [dept, setDept] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get("/campus/admin/departments")
      .then((r) => {
        const list = r.data || [];
        if (list.length) setDept(list[0]);
        else setError("Your HOD account is not linked to a department yet. Please contact the Admin.");
      })
      .catch((e) => setError(errMsg(e)));
  }, []);

  const deptCode = dept?.code || "";

  return (
    <Layout
      title={deptCode ? `${deptCode} Department — HOD Panel` : "HOD Panel"}
      description={
        dept?.name
          ? `Manage ${dept.name} approvals, students, faculty, subjects, timetable, and reports.`
          : "Manage your department's approvals, students, faculty, subjects, timetable, and reports."
      }
      tabs={TABS}
      tab={tab}
      setTab={setTab}
      tabBadges={{ Approvals: approvalsBadge }}
    >
      {error && <Alert tone="danger" className="mb-4">{error}</Alert>}
      <div className="mb-4"><UnassignedSubjectsBanner /></div>

      {!dept && !error ? (
        <div className="flex flex-col gap-3">
          <Skeleton height={88} />
          <Skeleton height={220} />
        </div>
      ) : (
        <>
          {tab === "Approvals" && <ApprovalsInbox onCountsChange={setApprovalsBadge} />}
          {tab === "Students" && deptCode && <StudentsTab deptCode={deptCode} />}
          {tab === "Teachers" && deptCode && <TeachersTab deptCode={deptCode} />}
          {tab === "Subjects" && deptCode && <SubjectsTab deptCode={deptCode} />}
          {tab === "Timetable" && deptCode && <TimetableTab deptCode={deptCode} />}
          {tab === "Reports" && deptCode && <ReportsTab deptCode={deptCode} />}
        </>
      )}
    </Layout>
  );
}
