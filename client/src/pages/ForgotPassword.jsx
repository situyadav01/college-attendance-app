import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Mail } from "lucide-react";
import AuthShell from "../components/AuthShell";
import api from "../api/axios";
import { errMsg } from "../utils/constants";
import { loadDraft, saveDraft } from "../utils/authForm";
import { Button } from "../components/ui/Button";
import { FormField, Input } from "../components/ui/Input";
import { Alert } from "../components/ui/Alert";

const DRAFT_KEY = "auth_forgot_draft_v2";

export default function ForgotPassword() {
  const nav = useNavigate();
  const [email, setEmail] = useState(() => loadDraft(DRAFT_KEY, { email: "" }).email || "");
  const [fieldError, setFieldError] = useState("");
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);
  const emailRef = useRef(null);

  useEffect(() => {
    saveDraft(DRAFT_KEY, { email });
  }, [email]);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setMsg({ type: "", text: "" });
    const normalized = email.trim().toLowerCase();
    if (!normalized || !/^\S+@\S+\.\S+$/.test(normalized)) {
      setFieldError("Enter a valid registered email address.");
      emailRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post("/auth/v2/forgot-password", { email: normalized });
      nav("/reset-password", {
        state: {
          email: normalized,
          devOtp: data.devOtp,
          message: data.message,
        },
      });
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
          Enter your registered email address to receive a 6-digit password reset OTP (valid 10 minutes).
        </p>

        <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-4">
          <FormField label="Email address" required error={fieldError}>
            {({ id, describedBy, invalid }) => (
              <Input
                ref={emailRef}
                id={id}
                type="email"
                inputMode="email"
                autoComplete="email"
                invalid={invalid}
                aria-describedby={describedBy}
                placeholder="you@gmail.com"
                leftIcon={<Mail className="h-4 w-4" />}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldError) setFieldError("");
                }}
              />
            )}
          </FormField>

          {msg.text && (
            <Alert tone={msg.type === "danger" ? "danger" : "info"}>{msg.text}</Alert>
          )}

          <Button type="submit" size="lg" fullWidth loading={busy} disabled={busy}>
            {busy ? "Sending OTP..." : "Send reset OTP"}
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
