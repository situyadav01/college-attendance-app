import { useState } from "react";
import { Link } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import api from "../api/axios";
import { errMsg } from "../utils/constants";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [devToken, setDevToken] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const { data } = await api.post("/auth/v2/forgot-password", { email: email.trim().toLowerCase() });
      setMsg({ type: "msg", text: data.message });
      if (data.devResetToken) setDevToken(data.devResetToken);
    } catch (err) {
      setMsg({ type: "error", text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <div className="auth-box">
      <h2>Forgot Password</h2>
      <p className="muted">Enter your registered email to receive a password reset link.</p>
      <form onSubmit={submit}>
        <input type="email" placeholder="Email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        {msg.text && <p className={msg.type}>{msg.text}</p>}
        {devToken && (
          <p className="muted">
            Dev reset token: <code>{devToken}</code>{" "}
            <Link to={`/reset-password?token=${encodeURIComponent(devToken)}`}>Continue to reset</Link>
          </p>
        )}
        <button type="submit" disabled={busy}>{busy ? "Requesting..." : "Request reset link"}</button>
      </form>
      <p className="muted" style={{ marginBottom: 0 }}><Link to="/login">Back to login</Link></p>
      </div>
    </AuthShell>
  );
}
