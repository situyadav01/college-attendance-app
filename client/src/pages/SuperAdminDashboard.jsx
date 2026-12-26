import { useEffect, useState } from "react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { errMsg } from "../utils/constants";

export default function SuperAdminDashboard() {
  const [stats, setStats] = useState(null);
  const [colleges, setColleges] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.get("/colleges/stats/platform"), api.get("/colleges")])
      .then(([s, c]) => {
        setStats(s.data.data);
        setColleges(c.data.data || []);
      })
      .catch((e) => setError(errMsg(e)));
  }, []);

  return (
    <Layout title="Super Admin Panel">
      {error && <p className="error">{error}</p>}
      {stats && (
        <div className="cards">
          <div className="card"><h1>{stats.colleges}</h1><p>Colleges</p></div>
          <div className="card"><h1>{stats.activeColleges}</h1><p>Active Colleges</p></div>
          <div className="card"><h1>{stats.activeStudents}</h1><p>Active Students</p></div>
          <div className="card"><h1>{stats.activeTeachers}</h1><p>Active Teachers</p></div>
        </div>
      )}
      <h3>Affiliated Colleges</h3>
      <div className="scroll">
        <table>
          <thead><tr><th>Code</th><th>Name</th><th>City</th><th>Status</th></tr></thead>
          <tbody>
            {colleges.map((c) => (
              <tr key={c._id}>
                <td><b>{c.code}</b></td>
                <td>{c.name}</td>
                <td>{c.city}</td>
                <td>{c.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!colleges.length && <p className="muted pad">No colleges found.</p>}
      </div>
    </Layout>
  );
}
