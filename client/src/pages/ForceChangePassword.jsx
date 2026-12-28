import { useState } from "react";
import { useNavigate } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import { roleHome, useAuth } from "../context/AuthContext";
import { errMsg } from "../utils/constants";
import { Button } from "../components/ui/Button";
import { FormField, Input } from "../components/ui/Input";
import { Alert } from "../components/ui/Alert";

export default function ForceChangePassword() {
  const { user, changePassword, logout } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (f.newPassword !== f.confirm) {
      setError("New passwords do not match. Please re-enter them.");
      return;
    }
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
    <AuthShell variant="compact" headline="Protect your account">
      <div className="auth-box">
        <h2 className="m-0 text-xl font-bold text-fg">Set a new password</h2>
        <p className="m-0 mt-1 text-sm text-fg-muted">
          {user?.mustChangePassword
            ? "For security, please replace your temporary password before continuing."
            : "Update your account password."}
        </p>

        <form onSubmit={submit} className="mt-5 flex flex-col gap-3.5">
          <FormField label="Current password" required>
            {({ id }) => (
              <Input
                id={id}
                type="password"
                required
                autoComplete="current-password"
                placeholder="Temporary or current password"
                value={f.currentPassword}
                onChange={(e) => setF({ ...f, currentPassword: e.target.value })}
              />
            )}
          </FormField>

          <FormField label="New password" required hint="Minimum 6 characters">
            {({ id, describedBy }) => (
              <Input
                id={id}
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                aria-describedby={describedBy}
                placeholder="Choose a new password"
                value={f.newPassword}
                onChange={(e) => setF({ ...f, newPassword: e.target.value })}
              />
            )}
          </FormField>

          <FormField label="Confirm new password" required>
            {({ id }) => (
              <Input
                id={id}
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                placeholder="Repeat new password"
                value={f.confirm}
                onChange={(e) => setF({ ...f, confirm: e.target.value })}
              />
            )}
          </FormField>

          {error && <Alert tone="danger">{error}</Alert>}

          <Button type="submit" size="lg" fullWidth loading={busy}>
            {busy ? "Updating..." : "Save new password"}
          </Button>
          <Button variant="outline" size="md" fullWidth onClick={logout}>
            Logout
          </Button>
        </form>
      </div>
    </AuthShell>
  );
}
