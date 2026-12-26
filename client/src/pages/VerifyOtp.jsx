import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import api from "../api/axios";
import { errMsg } from "../utils/constants";

export default function VerifyOtp() {
  const { state } = useLocation();
  const [email, setEmail] = useState(state?.email || "");
  const [otp, setOtp] = useState("");
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);

  const verify = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const { data } = await api.post("/auth/v2/verify-otp", { email: email.trim().toLowerCase(), otp: otp.trim() });
      setMsg({ type: "msg", text: data.message || "Email verified! Wait for HOD/Admin approval if pending." });
    } catch (err) {
      setMsg({ type: "error", text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!email) return setMsg({ type: "error", text: "Enter your email first" });
    setMsg({ type: "", text: "" });
    try {
      const { data } = await api.post("/auth/v2/resend-otp", { email: email.trim().toLowerCase() });
      const extra = data.devOtp ? ` (Dev OTP: ${data.devOtp})` : "";
      setMsg({ type: "msg", text: `${data.message}${extra}` });
    } catch (err) {
      setMsg({ type: "error", text: errMsg(err) });
    }
  };

  return (
    <AuthShell>
      <div className="auth-box">
      <h2>Verify Email OTP</h2>
      <p className="muted">Enter the 6-digit code sent to your registered email.</p>
      <form onSubmit={verify}>
        <input type="email" placeholder="Email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <input placeholder="6-digit OTP" required maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} />
        {msg.text && <p className={msg.type}>{msg.text}</p>}
        <button type="submit" disabled={busy}>{busy ? "Verifying..." : "Verify OTP"}</button>
        <button type="button" className="btn-outline" onClick={resend}>Resend OTP</button>
      </form>
      <p className="muted" style={{ marginBottom: 0 }}><Link to="/login">Back to login</Link></p>
      </div>
    </AuthShell>
  );
}
