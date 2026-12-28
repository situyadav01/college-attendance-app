import { useState } from "react";
import { Link } from "react-router-dom";
import { Mail } from "lucide-react";
import AuthShell from "../components/AuthShell";
import api from "../api/axios";
import { errMsg } from "../utils/constants";
import { Button } from "../components/ui/Button";
import { FormField, Input } from "../components/ui/Input";
import { Alert } from "../components/ui/Alert";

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
      const { data } = await api.post("/auth/v2/forgot-password", {
        email: email.trim().toLowerCase(),
      });
      setMsg({ type: "info", text: data.message });
      if (data.devResetToken) setDevToken(data.devResetToken);
    } catch (err) {
      setMsg({ type: "danger", text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell variant="compact" headline="Reset access securely">
      <div className="auth-box">
        <h2 className="m-0 text-xl font-bold text-fg">Forgot password</h2>
        <p className="m-0 mt-1 text-sm text-fg-muted">
          Enter your registered email address to receive a password reset link.
        </p>

        <form onSubmit={submit} className="mt-5 flex flex-col gap-4">
          <FormField label="Email address" required>
            {({ id }) => (
              <Input
                id={id}
                type="email"
                required
                placeholder="you@gmail.com"
                leftIcon={<Mail className="h-4 w-4" />}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            )}
          </FormField>

          {msg.text && (
            <Alert tone={msg.type === "danger" ? "danger" : "info"}>{msg.text}</Alert>
          )}

          {devToken && (
            <Alert tone="warning" title="Dev reset token">
              <code className="break-all">{devToken}</code>{" "}
              <Link
                to={`/reset-password?token=${encodeURIComponent(devToken)}`}
                className="font-semibold underline ml-1"
              >
                Continue to reset
              </Link>
            </Alert>
          )}

          <Button type="submit" size="lg" fullWidth loading={busy}>
            {busy ? "Requesting..." : "Request reset link"}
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
