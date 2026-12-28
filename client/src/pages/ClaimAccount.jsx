import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KeyRound, Lock, Mail } from "lucide-react";
import AuthShell from "../components/AuthShell";
import api from "../api/axios";
import { errMsg } from "../utils/constants";
import { Button } from "../components/ui/Button";
import { FormField, Input } from "../components/ui/Input";
import { Alert } from "../components/ui/Alert";

export default function ClaimAccount() {
  const nav = useNavigate();
  const [mode, setMode] = useState("code"); // "code" (activation code) | "otp" (email OTP)
  const [email, setEmail] = useState("");
  const [activationCode, setActivationCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);

  const activateWithCode = async (e) => {
    e.preventDefault();
    if (newPassword !== confirm) {
      setMsg({ type: "danger", text: "Passwords do not match." });
      return;
    }
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const { data } = await api.post("/auth/v2/activate", {
        email: email.trim().toLowerCase(),
        activationCode: activationCode.trim(),
        newPassword,
      });
      setMsg({ type: "success", text: data.message || "Account activated! You can now sign in." });
      setActivationCode("");
      setNewPassword("");
      setConfirm("");
    } catch (err) {
      setMsg({ type: "danger", text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  const sendOtp = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const normalized = email.trim().toLowerCase();
      const { data } = await api.post("/auth/v2/claim", { email: normalized });
      nav("/verify-otp", { state: { email: normalized, devOtp: data.devOtp } });
    } catch (err) {
      setMsg({ type: "danger", text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell variant="compact" headline="Activate your college account">
      <div className="auth-box">
        <h2 className="m-0 text-xl font-bold text-fg">Claim your account</h2>
        <p className="m-0 mt-1 text-sm text-fg-muted">
          Use the one-time activation code provided by your college (or verify via email OTP).
        </p>

        <div className="mt-4 flex gap-2">
          <Button
            variant={mode === "code" ? "primary" : "outline"}
            size="sm"
            onClick={() => { setMode("code"); setMsg({ type: "", text: "" }); }}
          >
            Activation code
          </Button>
          <Button
            variant={mode === "otp" ? "primary" : "outline"}
            size="sm"
            onClick={() => { setMode("otp"); setMsg({ type: "", text: "" }); }}
          >
            Email OTP
          </Button>
        </div>

        {mode === "code" ? (
          <form onSubmit={activateWithCode} className="mt-4 flex flex-col gap-3.5">
            <FormField label="Email address" hint="Gmail or email registered by your college" required>
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  type="email"
                  required
                  aria-describedby={describedBy}
                  placeholder="you@gmail.com"
                  leftIcon={<Mail className="h-4 w-4" />}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              )}
            </FormField>
            <FormField label="Activation code" required hint="Format: XXXX-XXXX (single use)">
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  required
                  aria-describedby={describedBy}
                  placeholder="XXXX-XXXX"
                  leftIcon={<KeyRound className="h-4 w-4" />}
                  value={activationCode}
                  onChange={(e) => setActivationCode(e.target.value.toUpperCase())}
                />
              )}
            </FormField>
            <FormField label="Create password" required hint="Minimum 6 characters">
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  type="password"
                  required
                  minLength={6}
                  aria-describedby={describedBy}
                  placeholder="Choose your password"
                  leftIcon={<Lock className="h-4 w-4" />}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              )}
            </FormField>
            <FormField label="Confirm password" required>
              {({ id }) => (
                <Input
                  id={id}
                  type="password"
                  required
                  minLength={6}
                  placeholder="Repeat your password"
                  leftIcon={<Lock className="h-4 w-4" />}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              )}
            </FormField>
            {msg.text && <Alert tone={msg.type === "success" ? "success" : "danger"}>{msg.text}</Alert>}
            <Button type="submit" size="lg" fullWidth loading={busy}>
              {busy ? "Activating..." : "Activate account"}
            </Button>
          </form>
        ) : (
          <form onSubmit={sendOtp} className="mt-4 flex flex-col gap-4">
            <FormField label="Email address" hint="Use the Gmail or email address your college registered for you." required>
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  type="email"
                  required
                  aria-describedby={describedBy}
                  placeholder="you@gmail.com"
                  leftIcon={<Mail className="h-4 w-4" />}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              )}
            </FormField>
            {msg.text && <Alert tone="danger">{msg.text}</Alert>}
            <Button type="submit" size="lg" fullWidth loading={busy}>
              {busy ? "Sending OTP..." : "Send verification OTP"}
            </Button>
          </form>
        )}

        <p className="m-0 mt-5 pt-4 border-t border-border text-xs text-fg-muted">
          <Link to="/login" className="font-semibold text-primary hover:underline">
            Back to login
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
