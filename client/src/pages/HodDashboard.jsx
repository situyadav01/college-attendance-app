import { useEffect, useState } from "react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { errMsg } from "../utils/constants";

export default function HodDashboard() {
  const [pending, setPending] = useState(0);
  const [users, setUsers] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.get("/users/pending/count"), api.get("/users", { params: { limit: 50 } })])
      .then(([p, u]) => {
        setPending(p.data.data?.count ?? 0);
        setUsers(u.data.data || []);
      })
      .catch((e) => setError(errMsg(e)));
  }, []);

  return (
    <Layout title="HOD Panel">
      {error && <p className="error">{error}</p>}
      <div className="cards">
        <div className="card"><h1>{pending}</h1><p>Pending Approvals</p></div>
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
                <td>{u.status || (u.active ? "active" : "suspended")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!users.length && <p className="muted pad">No users in your department yet.</p>}
      </div>
    </Layout>
  );
}
