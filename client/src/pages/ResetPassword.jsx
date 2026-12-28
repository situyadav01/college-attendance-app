import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import api from "../api/axios";
import { errMsg } from "../utils/constants";
import { clearDraft, evaluatePassword, focusFirstInvalid, loadDraft } from "../utils/authForm";
import { Button } from "../components/ui/Button";
import { FormField, Input } from "../components/ui/Input";
import { Alert } from "../components/ui/Alert";
import { PasswordStrength } from "../components/ui/PasswordStrength";

const RESEND_SECONDS = 60;

export default function ResetPassword() {
  const { state } = useLocation();
  const [params] = useSearchParams();
  const legacyToken = params.get("token") || "";

  const [email, setEmail] = useState(
    () => state?.email || loadDraft("auth_forgot_draft_v2", { email: "" }).email || ""
  );
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [cooldown, setCooldown] = useState(state?.email ? RESEND_SECONDS : 0);
  const [fieldErrors, setFieldErrors] = useState({});
  const [msg, setMsg] = useState(() =>
    state?.devOtp
      ? { type: "info", text: `Development Reset OTP: ${state.devOtp} (valid 10 minutes)` }
      : state?.message
      ? { type: "info", text: state.message }
      : { type: "", text: "" }
  );
  const [busy, setBusy] = useState(false);

  const refs = {
    email: useRef(null),
    otp: useRef(null),
    newPassword: useRef(null),
    confirm: useRef(null),
  };

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setMsg({ type: "", text: "" });
    const errs = {};
    if (!legacyToken) {
      if (!email.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) errs.email = "Enter your registered email address.";
      if (!/^\d{6}$/.test(otp.trim())) errs.otp = "Enter the 6-digit numeric OTP.";
    }
    const pw = evaluatePassword(newPassword, { email });
    if (!newPassword) errs.newPassword = "Enter a new password.";
    else if (pw.error) errs.newPassword = pw.error;
    if (newPassword !== confirm) errs.confirm = "New passwords do not match.";
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      focusFirstInvalid(["email", "otp", "newPassword", "confirm"], errs, refs);
      return;
    }

    setBusy(true);
    try {
      const payload = legacyToken
        ? { token: legacyToken, newPassword }
        : { email: email.trim().toLowerCase(), otp: otp.trim(), newPassword };
      const { data } = await api.post("/auth/v2/reset-password", payload);
      clearDraft("auth_forgot_draft_v2");
      setMsg({ type: "success", text: data.message });
      setOtp("");
      setNewPassword("");
      setConfirm("");
    } catch (err) {
      setMsg({ type: "danger", text: errMsg(err) });
      refs.otp.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (cooldown > 0 || !email.trim()) return;
    setMsg({ type: "", text: "" });
    try {
      const { data } = await api.post("/auth/v2/resend-otp", {
        email: email.trim().toLowerCase(),
        purpose: "password_reset_otp",
      });
      const extra = data.devOtp ? ` (Dev OTP: ${data.devOtp})` : "";
      setMsg({ type: "info", text: `${data.message}${extra}` });
      setCooldown(RESEND_SECONDS);
    } catch (err) {
      setMsg({ type: "danger", text: errMsg(err) });
    }
  };

  return (
    <AuthShell variant="compact" headline="Choose a new password">
      <div className="auth-box">
        <h2 className="m-0 text-xl font-bold text-fg">Reset password</h2>
        <p className="m-0 mt-1 text-sm text-fg-muted">
          Enter the 6-digit email OTP and choose a strong new password.
        </p>

        <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-3.5">
          {!legacyToken && (
            <>
              <FormField label="Email address" required error={fieldErrors.email}>
                {({ id, describedBy, invalid }) => (
                  <Input
                    ref={refs.email}
                    id={id}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    invalid={invalid}
                    aria-describedby={describedBy}
                    placeholder="you@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                )}
              </FormField>

              <FormField label="6-digit OTP" required error={fieldErrors.otp}>
                {({ id, describedBy, invalid }) => (
                  <Input
                    ref={refs.otp}
                    id={id}
                    maxLength={6}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    invalid={invalid}
                    aria-describedby={describedBy}
                    placeholder="000000"
                    className="tracking-[0.28em] font-semibold tabular-nums text-center"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  />
                )}
              </FormField>
            </>
          )}

          <FormField label="New password" required error={fieldErrors.newPassword}>
            {({ id, describedBy, invalid }) => (
              <div>
                <Input
                  ref={refs.newPassword}
                  id={id}
                  type="password"
                  autoComplete="new-password"
                  invalid={invalid}
                  aria-describedby={describedBy}
                  placeholder="New password (min 8)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <PasswordStrength password={newPassword} email={email} />
              </div>
            )}
          </FormField>

          <FormField label="Confirm new password" required error={fieldErrors.confirm}>
            {({ id, describedBy, invalid }) => (
              <Input
                ref={refs.confirm}
                id={id}
                type="password"
                autoComplete="new-password"
                invalid={invalid}
                aria-describedby={describedBy}
                placeholder="Repeat new password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            )}
          </FormField>

          {msg.text && (
            <Alert tone={msg.type === "danger" ? "danger" : msg.type === "success" ? "success" : "info"}>
              {msg.text}
            </Alert>
          )}

          <Button type="submit" size="lg" fullWidth loading={busy} disabled={busy}>
            {busy ? "Updating..." : "Reset password"}
          </Button>
          {!legacyToken && (
            <Button type="button" variant="outline" size="md" fullWidth disabled={cooldown > 0} onClick={resend}>
              {cooldown > 0 ? `Resend OTP in ${cooldown}s` : "Resend OTP"}
            </Button>
          )}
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
