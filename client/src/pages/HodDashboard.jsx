import { useCallback, useEffect, useState } from "react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { errMsg } from "../utils/constants";
import { ApprovalsInbox } from "../components/approvals/ApprovalsInbox";
import { StatusBadge } from "../components/ui/primitives";

const TABS = ["Approvals", "Department"];

export default function HodDashboard() {
  const [tab, setTab] = useState("Approvals");
  const [approvalsBadge, setApprovalsBadge] = useState(0);
  const [users, setUsers] = useState([]);
  const [error, setError] = useState("");

  const loadCounts = useCallback(async () => {
    try {
      const { data } = await api.get("/attendance/approvals/counts");
      const c = data.data || {};
      setApprovalsBadge((c.pendingUsers || 0) + (c.pendingCorrections || 0) + (c.pendingExtraClasses || 0));
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    loadCounts();
    api
      .get("/users", { params: { limit: 50 } })
      .then((u) => setUsers(u.data.data || []))
      .catch((e) => setError(errMsg(e)));
  }, [loadCounts]);

  return (
    <Layout
      title="HOD Panel"
      tabs={TABS}
      tab={tab}
      setTab={setTab}
      tabBadges={{ Approvals: approvalsBadge }}
    >
      {error && <p className="error">{error}</p>}

      {tab === "Approvals" && (
        <ApprovalsInbox onCountsChange={setApprovalsBadge} />
      )}

      {tab === "Department" && (
        <div>
          <div className="cards">
            <div className="card"><h1>{approvalsBadge}</h1><p>Pending Approvals</p></div>
            <div className="card"><h1>{users.length}</h1><p>Department Users</p></div>
          </div>
          <h3>Department Directory</h3>
          <div className="scroll">
            <table>
              <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u._id}>
                    <td>{u.name}</td>
                    <td>{u.email}</td>
                    <td>{u.role}</td>
                    <td>
                      <StatusBadge
                        label={u.status || (u.active ? "active" : "suspended")}
                        tone={u.status === "pending" ? "warning" : u.active ? "success" : "danger"}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!users.length && <p className="muted pad">No users in your department yet.</p>}
          </div>
        </div>
      )}
    </Layout>
  );
}
