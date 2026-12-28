import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { errMsg } from "../utils/constants";
import { Modal } from "./ui/Overlay";
import { FormField, Input } from "./ui/Input";
import { Button } from "./ui/Button";
import { Alert } from "./ui/Alert";

export default function ChangePassword({ onClose }) {
  const { changePassword } = useAuth();
  const [f, setF] = useState({ oldPassword: "", newPassword: "", confirm: "" });
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (f.newPassword !== f.confirm) {
      setMsg({ type: "danger", text: "New passwords do not match." });
      return;
    }
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const r = await changePassword(f.oldPassword, f.newPassword);
      setMsg({ type: "success", text: r.message || "Password updated successfully." });
      setF({ oldPassword: "", newPassword: "", confirm: "" });
    } catch (err) {
      setMsg({ type: "danger", text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title="Change password"
      description="Choose a strong password of at least 6 characters."
      size="sm"
    >
      <form className="flex flex-col gap-3.5" onSubmit={submit}>
        <FormField label="Current password" required>
          {({ id, invalid }) => (
            <Input
              id={id}
              type="password"
              required
              autoComplete="current-password"
              invalid={invalid}
              value={f.oldPassword}
              onChange={(e) => setF({ ...f, oldPassword: e.target.value })}
            />
          )}
        </FormField>
        <FormField label="New password" required hint="Minimum 6 characters">
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              aria-describedby={describedBy}
              invalid={invalid}
              value={f.newPassword}
              onChange={(e) => setF({ ...f, newPassword: e.target.value })}
            />
          )}
        </FormField>
        <FormField label="Confirm new password" required>
          {({ id, invalid }) => (
            <Input
              id={id}
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              invalid={invalid}
              value={f.confirm}
              onChange={(e) => setF({ ...f, confirm: e.target.value })}
            />
          )}
        </FormField>

        {msg.text && <Alert tone={msg.type === "success" ? "success" : "danger"}>{msg.text}</Alert>}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button type="submit" loading={busy}>
            Update password
          </Button>
        </div>
      </form>
    </Modal>
  );
}
