import { useState } from "react";
import { useNavigate } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import { roleHome, useAuth } from "../context/AuthContext";
import { errMsg } from "../utils/constants";

export default function ForceChangePassword() {
  const { user, changePassword, logout } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (f.newPassword !== f.confirm) return setError("New passwords do not match");
    setBusy(true);
    setError("");
    try {
      const res = await changePassword(f.currentPassword, f.newPassword);
      nav(roleHome(res.user?.role || user?.role), { replace: true });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <div className="auth-box">
      <h2>Set a new password</h2>
      <p className="muted">
        {user?.mustChangePassword
          ? "For security, you must change your temporary password before continuing."
          : "Update your account password."}
      </p>
      <form onSubmit={submit}>
        <input type="password" placeholder="Current password" required value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} />
        <input type="password" placeholder="New password (min 6)" required minLength={6} value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} />
        <input type="password" placeholder="Confirm new password" required value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? "Updating..." : "Save new password"}</button>
        <button type="button" className="btn-outline" onClick={logout}>Logout</button>
      </form>
      </div>
    </AuthShell>
  );
}
