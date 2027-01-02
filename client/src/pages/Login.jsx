import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, KeyRound, Lock, Mail, UserPlus } from "lucide-react";
import AuthShell from "../components/AuthShell";
import { roleHome, useAuth } from "../context/AuthContext";
import { useCollege } from "../context/CollegeContext";
import { errMsg } from "../utils/constants";
import { Button } from "../components/ui/Button";
import { FormField, Input } from "../components/ui/Input";
import { Alert } from "../components/ui/Alert";

export default function Login() {
  const { login } = useAuth();
  const { college } = useCollege() || {};
  const nav = useNavigate();
  const [form, setForm] = useState({ email: "", password: "", totpCode: "" });
  const [needsTotp, setNeedsTotp] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const emailRef = useRef(null);
  const pwRef = useRef(null);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    const errs = {};
    if (!form.email.trim()) errs.email = "Enter your email or roll number.";
    if (!form.password) errs.password = "Enter your password.";
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      if (errs.email) emailRef.current?.focus();
      else pwRef.current?.focus();
      return;
    }

    setBusy(true);
    try {
      const user = await login(form.email.trim(), form.password, needsTotp ? form.totpCode : undefined);
      if (user?.mustChangePassword) {
        nav("/change-password", { replace: true });
      } else {
        nav(roleHome(user?.role), { replace: true });
      }
    } catch (err) {
      if (err?.response?.data?.code === "TOTP_REQUIRED") {
        setNeedsTotp(true);
        setError("Enter the 6-digit code from your authenticator app.");
      } else {
        setError(errMsg(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      variant="login"
      headline="Every lecture recorded. Every semester clear."
      subtitle="One trusted workspace for students, faculty, and department heads — replacing paper registers with live attendance, instant alerts, and audit-ready reports."
    >
      <div className="auth-box">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="inline-block rounded-full bg-primary-soft border border-primary-border/60 text-primary px-2.5 py-0.5 text-xs font-semibold">
            Welcome back
          </span>
        </div>
        <h2 className="m-0 text-2xl font-bold text-fg tracking-tight">Sign in</h2>
        <p className="m-0 mt-1 text-sm text-fg-muted leading-relaxed">
          {college?.name ? `Continue to ${college.name}` : "Continue to your college attendance portal"}
        </p>

        <form onSubmit={submit} noValidate className="mt-6 flex flex-col gap-4">
          <FormField label="Email or ID (Roll No)" htmlFor="login-email" required error={fieldErrors.email}>
            <Input
              ref={emailRef}
              id="login-email"
              type="text"
              name="email"
              inputMode="email"
              placeholder="you@gmail.com or 25CSE001"
              autoComplete="username"
              invalid={Boolean(fieldErrors.email)}
              leftIcon={<Mail className="h-4 w-4" />}
              value={form.email}
              onChange={(e) => {
                setForm({ ...form, email: e.target.value });
                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
              }}
            />
          </FormField>

          <FormField label="Password" htmlFor="login-password" required error={fieldErrors.password}>
            <Input
              ref={pwRef}
              id="login-password"
              type="password"
              name="password"
              placeholder="Enter your password"
              autoComplete="current-password"
              invalid={Boolean(fieldErrors.password)}
              leftIcon={<Lock className="h-4 w-4" />}
              value={form.password}
              onChange={(e) => {
                setForm({ ...form, password: e.target.value });
                if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
              }}
            />
          </FormField>

          {needsTotp && (
            <FormField label="Authenticator 2FA Code" htmlFor="login-totp" required>
              <Input
                id="login-totp"
                name="totpCode"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="123456"
                value={form.totpCode}
                onChange={(e) => setForm({ ...form, totpCode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
              />
            </FormField>
          )}

          <div className="flex justify-end -mt-2">
            <Link to="/forgot-password" className="inline-flex items-center min-h-[36px] text-xs font-semibold text-primary hover:underline">
              Forgot password?
            </Link>
          </div>

          {error && <Alert tone="danger">{error}</Alert>}

          <Button type="submit" size="lg" fullWidth loading={busy} disabled={busy} className="min-h-[46px]">
            {busy ? "Signing in..." : "Login"}
          </Button>
        </form>

        <div className="mt-6 pt-5 border-t border-border flex flex-col gap-2.5">
          <div className="text-xs font-semibold text-fg-muted">
            New to the portal?
          </div>
          <Link to="/claim-account" className="auth-action-tile no-underline">
            <span className="h-9 w-9 rounded-lg bg-primary-soft text-primary grid place-items-center shrink-0">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-fg leading-snug">Claim account</span>
              <span className="block text-xs text-fg-muted">Pre-registered students activating once</span>
            </span>
            <ChevronRight className="h-4 w-4 text-fg-muted shrink-0 auth-action-arrow" aria-hidden="true" />
          </Link>

          <Link to="/signup" className="auth-action-tile no-underline">
            <span className="h-9 w-9 rounded-lg bg-surface-muted text-fg-secondary grid place-items-center shrink-0">
              <UserPlus className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-fg leading-snug">Request account</span>
              <span className="block text-xs text-fg-muted">New students &amp; faculty awaiting HOD approval</span>
            </span>
            <ChevronRight className="h-4 w-4 text-fg-muted shrink-0 auth-action-arrow" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}
