import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Lock, Mail } from "lucide-react";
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
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const user = await login(form.email, form.password, needsTotp ? form.totpCode : undefined);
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
      headline="Smart attendance for every class"
      subtitle="Track lectures, manage approvals, and keep every semester's attendance transparent."
    >
      <div className="auth-box">
        <h2 className="m-0 text-xl font-bold text-fg">Sign in</h2>
        <p className="m-0 mt-1 text-sm text-fg-muted">
          {college?.name ? `Access ${college.name}` : "Access your college attendance portal"}
        </p>

        <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
          <FormField label="Email address" htmlFor="login-email" required>
            <Input
              id="login-email"
              type="email"
              name="email"
              placeholder="you@gmail.com"
              autoComplete="email"
              required
              leftIcon={<Mail className="h-4 w-4" />}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </FormField>

          <FormField label="Password" htmlFor="login-password" required>
            <Input
              id="login-password"
              type="password"
              name="password"
              placeholder="Enter your password"
              autoComplete="current-password"
              required
              leftIcon={<Lock className="h-4 w-4" />}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </FormField>

          {needsTotp && (
            <FormField label="Authenticator 2FA Code" htmlFor="login-totp" required>
              <Input
                id="login-totp"
                name="totpCode"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                required
                value={form.totpCode}
                onChange={(e) => setForm({ ...form, totpCode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
              />
            </FormField>
          )}

          <div className="flex justify-end -mt-2">
            <Link to="/forgot-password" className="text-xs font-medium text-primary hover:underline">
              Forgot password?
            </Link>
          </div>

          {error && <Alert tone="danger">{error}</Alert>}

          <Button type="submit" size="lg" fullWidth loading={busy}>
            {busy ? "Signing in..." : "Login"}
          </Button>
        </form>

        <div className="mt-6 pt-5 border-t border-border flex flex-col gap-2 text-xs text-fg-muted">
          <div>
            Pre-registered by college?{" "}
            <Link to="/claim-account" className="font-semibold text-primary hover:underline">
              Claim account
            </Link>
          </div>
          <div>
            New student or teacher?{" "}
            <Link to="/signup" className="font-semibold text-primary hover:underline">
              Request account
            </Link>
          </div>
        </div>
      </div>
    </AuthShell>
  );
}
