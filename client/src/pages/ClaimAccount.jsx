import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import api from "../api/axios";
import { errMsg } from "../utils/constants";

export default function ClaimAccount() {
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const normalized = email.trim().toLowerCase();
      const { data } = await api.post("/auth/v2/claim", { email: normalized });
      nav("/verify-otp", { state: { email: normalized, devOtp: data.devOtp } });
    } catch (err) {
      setMsg({ type: "error", text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <div className="auth-box">
      <h2>Claim Your Account</h2>
      <p className="muted">If your college pre-registered you (e.g. via Excel import), verify your email to activate your login.</p>
      <form onSubmit={submit}>
        <input type="email" placeholder="College email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        {msg.text && <p className={msg.type}>{msg.text}</p>}
        <button type="submit" disabled={busy}>{busy ? "Sending OTP..." : "Send verification OTP"}</button>
      </form>
      <p className="muted" style={{ marginBottom: 0 }}><Link to="/login">Back to login</Link></p>
      </div>
    </AuthShell>
  );
}
