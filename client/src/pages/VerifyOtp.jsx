import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Clock, MailCheck } from "lucide-react";
import AuthShell from "../components/AuthShell";
import api from "../api/axios";
import { errMsg } from "../utils/constants";
import { clearDraft, evaluatePassword, focusFirstInvalid, loadDraft, saveDraft } from "../utils/authForm";
import { Button } from "../components/ui/Button";
import { FormField, Input } from "../components/ui/Input";
import { Alert } from "../components/ui/Alert";
import { PasswordStrength } from "../components/ui/PasswordStrength";

const RESEND_SECONDS = 60;
const META_KEY = "auth_verify_meta_v2";

export default function VerifyOtp() {
  const { state } = useLocation();
  const nav = useNavigate();

  // Persist non-secret context (never OTP or password) so page refresh never breaks Claim/Verify OTP
  const [meta] = useState(() => {
    const saved = loadDraft(META_KEY, {});
    if (state && (state.email || state.rollNo || state.mode)) {
      const next = {
        mode: state.mode || "signup",
        email: state.email || "",
        rollNo: state.rollNo || "",
        collegeCode: state.collegeCode || "",
        maskedEmail: state.maskedEmail || "",
        fromSignup: Boolean(state.fromSignup),
      };
      saveDraft(META_KEY, next);
      return next;
    }
    return {
      mode: saved.mode || "signup",
      email: saved.email || loadDraft("auth_signup_draft_v2", { email: "" }).email || "",
      rollNo: saved.rollNo || "",
      collegeCode: saved.collegeCode || "",
      maskedEmail: saved.maskedEmail || "",
      fromSignup: Boolean(saved.fromSignup),
    };
  });

  const isClaimMode = meta.mode === "claim";
  const [email, setEmail] = useState(() => meta.email || "");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [cooldown, setCooldown] = useState(meta.email || meta.rollNo ? RESEND_SECONDS : 0);
  const [fieldErrors, setFieldErrors] = useState({});
  const [verifiedInfo, setVerifiedInfo] = useState(null);
  const [msg, setMsg] = useState(() =>
    state?.devOtp
      ? { type: "info", text: `Development OTP: ${state.devOtp} (valid 10 minutes)` }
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

  const verify = async (e) => {
    e.preventDefault();
    if (busy) return;
    setMsg({ type: "", text: "" });
    const errs = {};
    if (isClaimMode && !meta.rollNo) {
      setMsg({ type: "danger", text: "Claim session expired. Go back to Claim account and enter your roll number again." });
      return;
    }
    if (!isClaimMode && (!email.trim() || !/^\S+@\S+\.\S+$/.test(email.trim()))) {
      errs.email = "Enter your email address.";
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      errs.otp = "Enter the 6-digit numeric OTP.";
    }
    if (isClaimMode) {
      const pw = evaluatePassword(newPassword, { rollNo: meta.rollNo, email });
      if (!newPassword) errs.newPassword = "Create a strong password.";
      else if (pw.error) errs.newPassword = pw.error;
      if (newPassword !== confirm) errs.confirm = "Passwords do not match.";
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      focusFirstInvalid(["email", "otp", "newPassword", "confirm"], errs, refs);
      return;
    }

    setBusy(true);
    try {
      if (isClaimMode) {
        const { data } = await api.post("/auth/v2/claim/verify", {
          rollNo: meta.rollNo,
          collegeCode: meta.collegeCode || undefined,
          otp: otp.trim(),
          newPassword,
        });
        clearDraft("auth_claim_draft_v2");
        clearDraft(META_KEY);
        setOtp("");
        setNewPassword("");
        setConfirm("");
        setVerifiedInfo({
          title: "Student account activated",
          message: data.message || "Student account claimed and activated! You can now sign in.",
          isClaim: true,
        });
      } else {
        const { data } = await api.post("/auth/v2/verify-otp", {
          email: email.trim().toLowerCase(),
          otp: otp.trim(),
        });
        clearDraft("auth_signup_draft_v2");
        clearDraft(META_KEY);
        setOtp("");
        setVerifiedInfo({
          title: "Email verified — sent to HOD",
          branchCode: data.branchCode || null,
          message:
            data.message ||
            "Email verified! Your request has been sent to your HOD for approval. You can sign in once approved.",
          isClaim: false,
        });
      }
    } catch (err) {
      setMsg({ type: "danger", text: errMsg(err) });
      refs.otp.current?.focus?.();
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (cooldown > 0) return;
    if (!isClaimMode && !email.trim()) {
      setFieldErrors({ email: "Enter your email address first." });
      refs.email.current?.focus?.();
      return;
    }
    setMsg({ type: "", text: "" });
    try {
      const payload = isClaimMode
        ? { rollNo: meta.rollNo, collegeCode: meta.collegeCode || undefined, purpose: "otp_verify" }
        : { email: email.trim().toLowerCase(), purpose: "otp_verify" };
      const { data } = await api.post("/auth/v2/resend-otp", payload);
      const extra = data.devOtp ? ` (Dev OTP: ${data.devOtp})` : "";
      setMsg({ type: "info", text: `${data.message}${extra}` });
      setCooldown(RESEND_SECONDS);
    } catch (err) {
      setMsg({ type: "danger", text: errMsg(err) });
    }
  };

  if (verifiedInfo) {
    return (
      <AuthShell variant="compact" headline={verifiedInfo.isClaim ? "You are ready to sign in" : "Request sent for approval"}>
        <div className="auth-box">
          <div className="h-12 w-12 rounded-full bg-success-soft text-success inline-grid place-items-center mb-4">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="m-0 text-xl font-bold text-fg">{verifiedInfo.title}</h2>
          <p className="m-0 mt-2 text-sm text-fg-secondary leading-relaxed">
            {verifiedInfo.message}
          </p>

          {!verifiedInfo.isClaim && (
            <div className="mt-4 rounded-lg border border-warning-border bg-warning-soft px-4 py-3 flex items-start gap-2.5 text-xs text-warning-fg">
              <Clock className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <b>Next step:</b> Your {verifiedInfo.branchCode ? `${verifiedInfo.branchCode} ` : ""}HOD will review and approve your request. Once approved, sign in using your email or roll number and password.
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-col gap-2.5">
            <Link to="/login" className="no-underline">
              <Button size="lg" fullWidth>
                Go to Sign in
              </Button>
            </Link>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell variant="compact" headline="Verify your email address">
      <div className="auth-box">
        <div className="flex items-center gap-3 mb-2">
          <span className="h-10 w-10 rounded-lg bg-primary-soft text-primary inline-grid place-items-center shrink-0">
            <MailCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="m-0 text-xl font-bold text-fg leading-tight">
              {isClaimMode ? "Verify claim OTP" : "Verify email OTP"}
            </h2>
            <p className="m-0 text-xs text-fg-muted">6-digit code · valid 10 minutes</p>
          </div>
        </div>

        <p className="m-0 mt-2 text-sm text-fg-muted">
          Enter the code sent to{" "}
          <b className="text-fg">
            {isClaimMode ? meta.maskedEmail || "your registered college email" : email || "your email"}
          </b>
          .
          {isClaimMode && meta.rollNo && (
            <span className="ml-1 inline-block rounded-full bg-surface-muted border border-border px-2 py-0.5 text-xs font-medium text-fg-secondary tabular-nums">
              {meta.rollNo}
            </span>
          )}
        </p>

        <form onSubmit={verify} noValidate className="mt-5 flex flex-col gap-3.5">
          {!isClaimMode && (
            <FormField label="Email address" required error={fieldErrors.email}>
              {({ id, describedBy, invalid }) => (
                <Input
                  ref={refs.email}
                  id={id}
                  type="email"
                  name="email"
                  inputMode="email"
                  autoComplete="email"
                  invalid={invalid}
                  aria-describedby={describedBy}
                  placeholder="you@gmail.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                  }}
                />
              )}
            </FormField>
          )}

          <FormField label="6-digit OTP" required error={fieldErrors.otp}>
            {({ id, describedBy, invalid }) => (
              <Input
                ref={refs.otp}
                id={id}
                name="otp"
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
                invalid={invalid}
                aria-describedby={describedBy}
                placeholder="000000"
                className="tracking-[0.28em] font-semibold tabular-nums text-center text-base"
                value={otp}
                onChange={(e) => {
                  setOtp(e.target.value.replace(/\D/g, "").slice(0, 6));
                  if (fieldErrors.otp) setFieldErrors((p) => ({ ...p, otp: undefined }));
                }}
              />
            )}
          </FormField>

          {isClaimMode && (
            <>
              <FormField label="Create password" required error={fieldErrors.newPassword}>
                {({ id, describedBy, invalid }) => (
                  <div>
                    <Input
                      ref={refs.newPassword}
                      id={id}
                      type="password"
                      name="newPassword"
                      autoComplete="new-password"
                      invalid={invalid}
                      aria-describedby={describedBy}
                      placeholder="Choose a strong password (min 8)"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (fieldErrors.newPassword) setFieldErrors((p) => ({ ...p, newPassword: undefined }));
                      }}
                    />
                    <PasswordStrength password={newPassword} rollNo={meta.rollNo} email={email} />
                  </div>
                )}
              </FormField>
              <FormField label="Confirm password" required error={fieldErrors.confirm}>
                {({ id, describedBy, invalid }) => (
                  <Input
                    ref={refs.confirm}
                    id={id}
                    type="password"
                    name="confirm"
                    autoComplete="new-password"
                    invalid={invalid}
                    aria-describedby={describedBy}
                    placeholder="Repeat your password"
                    value={confirm}
                    onChange={(e) => {
                      setConfirm(e.target.value);
                      if (fieldErrors.confirm) setFieldErrors((p) => ({ ...p, confirm: undefined }));
                    }}
                  />
                )}
              </FormField>
            </>
          )}

          {msg.text && (
            <Alert tone={msg.type === "danger" ? "danger" : msg.type === "success" ? "success" : "info"}>
              {msg.text}
            </Alert>
          )}

          <Button type="submit" size="lg" fullWidth loading={busy} disabled={busy}>
            {busy ? "Verifying..." : isClaimMode ? "Claim & activate account" : "Verify OTP"}
          </Button>
          <Button type="button" variant="outline" size="md" fullWidth disabled={cooldown > 0} onClick={resend}>
            {cooldown > 0 ? `Resend OTP in ${cooldown}s` : "Resend OTP"}
          </Button>
        </form>

        <div className="m-0 mt-5 pt-4 border-t border-border flex items-center justify-between text-xs text-fg-muted">
          <button
            type="button"
            className="inline-flex items-center gap-1 bg-transparent border-0 p-0 text-primary font-semibold hover:underline cursor-pointer"
            onClick={() => nav(isClaimMode ? "/claim-account" : meta.fromSignup ? "/signup" : "/login")}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back
          </button>
          <Link to="/login" className="font-semibold text-primary hover:underline">
            Sign in
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}
