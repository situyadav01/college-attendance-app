import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import { useAuth } from "../context/AuthContext";
import { SEMESTERS, errMsg } from "../utils/constants";

export default function Signup() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({
    role: "student",
    collegeCode: "",
    name: "",
    email: "",
    password: "",
    departmentCode: "CSE",
    rollNo: "",
    batch: "",
    semester: 1,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = {
        role: f.role,
        collegeCode: f.collegeCode.trim().toUpperCase(),
        name: f.name.trim(),
        email: f.email.trim().toLowerCase(),
        password: f.password,
        ...(f.departmentCode ? { departmentCode: f.departmentCode.trim().toUpperCase() } : {}),
        ...(f.role === "student"
          ? {
              rollNo: f.rollNo.trim().toUpperCase(),
              batch: f.batch.trim(),
              semester: Number(f.semester),
            }
          : {}),
      };
      const res = await register(payload);
      nav("/pending-approval", {
        replace: true,
        state: { email: payload.email, devOtp: res.devOtp },
      });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <div className="auth-box">
      <h2>Request account</h2>
      <p className="muted">Student & teacher accounts require email verification and HOD/Admin approval.</p>
      <form onSubmit={submit}>
        <select value={f.role} onChange={set("role")}>
          <option value="student">Student</option>
          <option value="teacher">Teacher</option>
        </select>
        <input placeholder="College code (e.g. GEC-DEMO)" required value={f.collegeCode} onChange={set("collegeCode")} />
        <input placeholder="Full name" required value={f.name} onChange={set("name")} />
        <input type="email" placeholder="Email" required value={f.email} onChange={set("email")} />
        <input type="password" placeholder="Password (min 6)" required minLength={6} value={f.password} onChange={set("password")} />
        <input placeholder="Department code (e.g. CSE)" value={f.departmentCode} onChange={set("departmentCode")} />

        {f.role === "student" && (
          <>
            <input placeholder="Roll no (e.g. 25CSE001)" required value={f.rollNo} onChange={set("rollNo")} />
            <input placeholder="Batch (e.g. 2k25-29)" required value={f.batch} onChange={set("batch")} />
            <select value={f.semester} onChange={set("semester")}>
              {SEMESTERS.map((s) => (
                <option key={s} value={s}>Semester {s}</option>
              ))}
            </select>
          </>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? "Submitting..." : "Submit request"}</button>
      </form>
      <p className="muted" style={{ marginBottom: 0 }}>Already have an account? <Link to="/login">Login</Link></p>
      </div>
    </AuthShell>
  );
}
