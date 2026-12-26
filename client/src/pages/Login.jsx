import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import { roleHome, useAuth } from "../context/AuthContext";
import { useCollege } from "../context/CollegeContext";
import { errMsg } from "../utils/constants";

export default function Login() {
  const { login } = useAuth();
  const { college } = useCollege() || {};
  const nav = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const user = await login(form.email, form.password);
      if (user?.mustChangePassword) {
        nav("/change-password", { replace: true });
      } else {
        nav(roleHome(user?.role), { replace: true });
      }
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <div className="auth-box">
        <h2>Sign in</h2>
        <p className="muted">
          {college?.name ? `Access ${college.name}` : "Access your college attendance portal"}
        </p>
      <form onSubmit={submit}>
        <input
          type="email"
          name="email"
          placeholder="Email"
          autoComplete="email"
          required
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <input
          type="password"
          name="password"
          placeholder="Password"
          autoComplete="current-password"
          required
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? "Signing in..." : "Login"}</button>
      </form>
      <div className="stack" style={{ gap: 6, fontSize: "0.88rem" }}>
        <span><Link to="/forgot-password">Forgot password?</Link></span>
        <span>Pre-registered by college? <Link to="/claim-account">Claim account</Link></span>
        <span>New student or teacher? <Link to="/signup">Request account</Link></span>
      </div>
      </div>
    </AuthShell>
  );
}
