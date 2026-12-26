import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import api from "../api/axios";
import { errMsg } from "../utils/constants";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const [token, setToken] = useState(params.get("token") || "");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (newPassword !== confirm) return setMsg({ type: "error", text: "Passwords do not match" });
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const { data } = await api.post("/auth/v2/reset-password", { token: token.trim(), newPassword });
      setMsg({ type: "msg", text: data.message });
    } catch (err) {
      setMsg({ type: "error", text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <div className="auth-box">
      <h2>Reset Password</h2>
      <form onSubmit={submit}>
        <input placeholder="Reset token" required value={token} onChange={(e) => setToken(e.target.value)} />
        <input type="password" placeholder="New password (min 6)" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
        <input type="password" placeholder="Confirm new password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {msg.text && <p className={msg.type}>{msg.text}</p>}
        <button type="submit" disabled={busy}>{busy ? "Updating..." : "Reset password"}</button>
      </form>
      <p className="muted" style={{ marginBottom: 0 }}><Link to="/login">Back to login</Link></p>
      </div>
    </AuthShell>
  );
}
