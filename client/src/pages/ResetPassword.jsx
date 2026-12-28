import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import api from "../api/axios";
import { errMsg } from "../utils/constants";
import { Button } from "../components/ui/Button";
import { FormField, Input } from "../components/ui/Input";
import { Alert } from "../components/ui/Alert";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const [token, setToken] = useState(params.get("token") || "");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (newPassword !== confirm) {
      setMsg({ type: "danger", text: "New passwords do not match. Please re-enter them." });
      return;
    }
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const { data } = await api.post("/auth/v2/reset-password", {
        token: token.trim(),
        newPassword,
      });
      setMsg({ type: "success", text: data.message });
    } catch (err) {
      setMsg({ type: "danger", text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell variant="compact" headline="Choose a new password">
      <div className="auth-box">
        <h2 className="m-0 text-xl font-bold text-fg">Reset password</h2>
        <p className="m-0 mt-1 text-sm text-fg-muted">
          Paste your reset token and choose a new password.
        </p>

        <form onSubmit={submit} className="mt-5 flex flex-col gap-3.5">
          <FormField label="Reset token" required>
            {({ id }) => (
              <Input
                id={id}
                required
                placeholder="Paste reset token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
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
                aria-describedby={describedBy}
                placeholder="New password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            )}
          </FormField>

          <FormField label="Confirm new password" required>
            {({ id }) => (
              <Input
                id={id}
                type="password"
                required
                placeholder="Repeat new password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            )}
          </FormField>

          {msg.text && (
            <Alert tone={msg.type === "danger" ? "danger" : "success"}>{msg.text}</Alert>
          )}

          <Button type="submit" size="lg" fullWidth loading={busy}>
            {busy ? "Updating..." : "Reset password"}
          </Button>
        </form>

        <p className="m-0 mt-5 pt-4 border-t border-border text-xs text-fg-muted">
          <Link to="/login" className="font-semibold text-primary hover:underline">
            Back to login
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
