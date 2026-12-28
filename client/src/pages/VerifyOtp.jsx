import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import api from "../api/axios";
import { errMsg } from "../utils/constants";
import { Button } from "../components/ui/Button";
import { FormField, Input } from "../components/ui/Input";
import { Alert } from "../components/ui/Alert";

export default function VerifyOtp() {
  const { state } = useLocation();
  const [email, setEmail] = useState(state?.email || "");
  const [otp, setOtp] = useState("");
  const [msg, setMsg] = useState(() =>
    state?.devOtp ? { type: "info", text: `Development OTP: ${state.devOtp}` } : { type: "", text: "" }
  );
  const [busy, setBusy] = useState(false);

  const verify = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const { data } = await api.post("/auth/v2/verify-otp", {
        email: email.trim().toLowerCase(),
        otp: otp.trim(),
      });
      setMsg({
        type: "success",
        text: data.message || "Email verified! Wait for HOD/Admin approval if pending.",
      });
    } catch (err) {
      setMsg({ type: "danger", text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!email) {
      setMsg({ type: "danger", text: "Enter your email address first, then click Resend OTP." });
      return;
    }
    setMsg({ type: "", text: "" });
    try {
      const { data } = await api.post("/auth/v2/resend-otp", { email: email.trim().toLowerCase() });
      const extra = data.devOtp ? ` (Dev OTP: ${data.devOtp})` : "";
      setMsg({ type: "info", text: `${data.message}${extra}` });
    } catch (err) {
      setMsg({ type: "danger", text: errMsg(err) });
    }
  };

  return (
    <AuthShell variant="compact" headline="Verify your email address">
      <div className="auth-box">
        <h2 className="m-0 text-xl font-bold text-fg">Verify email OTP</h2>
        <p className="m-0 mt-1 text-sm text-fg-muted">
          Enter the 6-digit verification code sent to your registered email.
        </p>

        <form onSubmit={verify} className="mt-5 flex flex-col gap-4">
          <FormField label="Email address" required>
            {({ id }) => (
              <Input
                id={id}
                type="email"
                required
                placeholder="you@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            )}
          </FormField>

          <FormField label="6-digit OTP" required>
            {({ id }) => (
              <Input
                id={id}
                required
                maxLength={6}
                inputMode="numeric"
                placeholder="000000"
                className="tracking-[0.28em] font-semibold tabular-nums text-center"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
              />
            )}
          </FormField>

          {msg.text && (
            <Alert tone={msg.type === "danger" ? "danger" : msg.type === "success" ? "success" : "info"}>
              {msg.text}
            </Alert>
          )}

          <Button type="submit" size="lg" fullWidth loading={busy}>
            {busy ? "Verifying..." : "Verify OTP"}
          </Button>
          <Button variant="outline" size="md" fullWidth onClick={resend}>
            Resend OTP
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
