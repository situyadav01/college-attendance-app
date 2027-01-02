import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CheckCircle2, KeyRound, Lock, Mail } from "lucide-react";
import AuthShell from "../components/AuthShell";
import { useCollege } from "../context/CollegeContext";
import api from "../api/axios";
import { BRANCHES, branchLabel, errMsg } from "../utils/constants";
import {
  clearDraft,
  evaluatePassword,
  extractFieldErrors,
  focusFirstInvalid,
  loadDraft,
  saveDraft,
} from "../utils/authForm";
import { Button } from "../components/ui/Button";
import { FormField, Input, Select } from "../components/ui/Input";
import { Alert } from "../components/ui/Alert";
import { PasswordStrength } from "../components/ui/PasswordStrength";

const DRAFT_KEY = "auth_claim_draft_v2";

export default function ClaimAccount() {
  const { college } = useCollege() || {};
  const nav = useNavigate();

  const [mode, setMode] = useState("otp"); // "otp" | "code"
  const [draft, setDraft] = useState(() =>
    loadDraft(DRAFT_KEY, {
      collegeCode: "",
      branchCode: "",
      rollNo: "",
      email: "",
    })
  );
  // Secrets NEVER stored in sessionStorage
  const [activationCode, setActivationCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [branchOptions, setBranchOptions] = useState(() =>
    BRANCHES.map((code) => ({ code, label: branchLabel(code) }))
  );
  const [branchStatus, setBranchStatus] = useState({ state: "idle", name: "", message: "" });
  const [fieldErrors, setFieldErrors] = useState({});
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);

  const refs = {
    collegeCode: useRef(null),
    branchCode: useRef(null),
    rollNo: useRef(null),
    email: useRef(null),
    activationCode: useRef(null),
    newPassword: useRef(null),
    confirm: useRef(null),
  };

  useEffect(() => {
    if (college?.code && draft.collegeCode !== college.code) {
      setDraft((prev) => ({ ...prev, collegeCode: college.code }));
    }
  }, [college?.code, draft.collegeCode]);

  useEffect(() => {
    saveDraft(DRAFT_KEY, draft);
  }, [draft]);

  const effectiveCollege = (draft.collegeCode || college?.code || "").trim().toUpperCase();

  useEffect(() => {
    api
      .get("/auth/v2/catalog/branches", {
        params: effectiveCollege ? { collegeCode: effectiveCollege } : {},
      })
      .then((r) => {
        const map = new Map();
        for (const code of BRANCHES) {
          map.set(code, { code, label: branchLabel(code) });
        }
        for (const d of r.data?.data || []) {
          const code = String(d.code || "").trim().toUpperCase();
          if (!code) continue;
          map.set(code, { code, label: branchLabel(code, d.name) });
        }
        setBranchOptions(Array.from(map.values()));
      })
      .catch(() => {});
  }, [effectiveCollege]);

  // Verify branch code live against admin's branch list
  useEffect(() => {
    if (mode !== "otp") return;
    const code = draft.branchCode.trim().toUpperCase();
    if (!code) {
      setBranchStatus({ state: "idle", name: "", message: "" });
      return;
    }
    const timer = setTimeout(() => {
      api
        .get("/auth/v2/catalog/branch-check", {
          params: { code, ...(effectiveCollege ? { collegeCode: effectiveCollege } : {}) },
        })
        .then((r) => {
          if (r.data?.valid) {
            setBranchStatus({ state: "valid", name: r.data.name, message: "" });
            setFieldErrors((p) => ({ ...p, branchCode: undefined }));
          } else {
            setBranchStatus({ state: "invalid", name: "", message: r.data?.message || "Branch code not found." });
          }
        })
        .catch(() => setBranchStatus({ state: "idle", name: "", message: "" }));
    }, 250);
    return () => clearTimeout(timer);
  }, [mode, draft.branchCode, effectiveCollege]);

  const sendOtpClaim = async (e) => {
    e.preventDefault();
    if (busy) return;
    setMsg({ type: "", text: "" });
    const errs = {};
    if (!draft.branchCode.trim()) errs.branchCode = "Select your branch.";
    else if (branchStatus.state === "invalid") errs.branchCode = branchStatus.message;
    if (!draft.rollNo.trim()) errs.rollNo = "Roll number is required.";
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      focusFirstInvalid(["collegeCode", "branchCode", "rollNo"], errs, refs);
      return;
    }

    setBusy(true);
    try {
      const payload = {
        collegeCode: effectiveCollege || undefined,
        branchCode: draft.branchCode.trim().toUpperCase(),
        rollNo: draft.rollNo.trim().toUpperCase(),
      };
      const { data } = await api.post("/auth/v2/claim", payload);
      if (data.requiresApproval) {
        clearDraft(DRAFT_KEY);
        setMsg({ type: "info", text: data.message });
        return;
      }
      nav("/verify-otp", {
        state: {
          mode: "claim",
          rollNo: payload.rollNo,
          collegeCode: payload.collegeCode,
          maskedEmail: data.maskedEmail || "",
          devOtp: data.devOtp,
          message: data.message,
        },
      });
    } catch (err) {
      const srv = extractFieldErrors(err);
      if (Object.keys(srv).length > 0) {
        setFieldErrors(srv);
        focusFirstInvalid(["collegeCode", "branchCode", "rollNo"], srv, refs);
      }
      setMsg({ type: "danger", text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  const activateWithCode = async (e) => {
    e.preventDefault();
    if (busy) return;
    setMsg({ type: "", text: "" });
    const errs = {};
    if (!draft.email.trim() || !/^\S+@\S+\.\S+$/.test(draft.email.trim())) errs.email = "Enter a valid email address.";
    if (!activationCode.trim()) errs.activationCode = "Enter your activation code.";
    const pwCheck = evaluatePassword(newPassword, { email: draft.email });
    if (!newPassword) errs.newPassword = "Create a strong password.";
    else if (pwCheck.error) errs.newPassword = pwCheck.error;
    if (newPassword !== confirm) errs.confirm = "Passwords do not match.";
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      focusFirstInvalid(["email", "activationCode", "newPassword", "confirm"], errs, refs);
      return;
    }

    setBusy(true);
    try {
      const { data } = await api.post("/auth/v2/activate", {
        email: draft.email.trim().toLowerCase(),
        activationCode: activationCode.trim(),
        newPassword,
      });
      clearDraft(DRAFT_KEY);
      setMsg({ type: "success", text: data.message || "Account activated! You can now sign in." });
      setActivationCode("");
      setNewPassword("");
      setConfirm("");
    } catch (err) {
      const srv = extractFieldErrors(err);
      if (Object.keys(srv).length > 0) setFieldErrors(srv);
      setMsg({ type: "danger", text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell variant="compact" headline="Activate your student account">
      <div className="auth-box">
        <h2 className="m-0 text-xl font-bold text-fg">Claim account</h2>
        <p className="m-0 mt-1 text-sm text-fg-muted">
          Students can claim with <b>Roll No + Email OTP</b>. Students, teachers, and HODs issued a one-time code can use the <b>Activation code</b> tab.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-surface-muted p-1">
          <button
            type="button"
            onClick={() => { setMode("otp"); setMsg({ type: "", text: "" }); setFieldErrors({}); }}
            className={
              mode === "otp"
                ? "min-h-[40px] rounded-md bg-surface text-fg font-semibold text-xs border border-border shadow-xs px-2 transition-colors"
                : "min-h-[40px] rounded-md bg-transparent text-fg-muted font-medium text-xs border-0 shadow-none px-2 hover:text-fg transition-colors"
            }
          >
            Roll No + Email OTP
          </button>
          <button
            type="button"
            onClick={() => { setMode("code"); setMsg({ type: "", text: "" }); setFieldErrors({}); }}
            className={
              mode === "code"
                ? "min-h-[40px] rounded-md bg-surface text-fg font-semibold text-xs border border-border shadow-xs px-2 transition-colors"
                : "min-h-[40px] rounded-md bg-transparent text-fg-muted font-medium text-xs border-0 shadow-none px-2 hover:text-fg transition-colors"
            }
          >
            Activation code
          </button>
        </div>

        {mode === "otp" ? (
          <form onSubmit={sendOtpClaim} noValidate className="mt-4 flex flex-col gap-3.5">
            <FormField label="College code" error={fieldErrors.collegeCode}>
              {({ id, describedBy, invalid }) => (
                <Input
                  ref={refs.collegeCode}
                  id={id}
                  name="collegeCode"
                  readOnly
                  aria-readonly="true"
                  autoComplete="off"
                  placeholder="Auto-filled"
                  className="bg-surface-muted text-fg-secondary cursor-not-allowed tabular-nums font-semibold"
                  invalid={invalid}
                  aria-describedby={describedBy}
                  value={college?.code || draft.collegeCode}
                />
              )}
            </FormField>

            <FormField label="Branch" required error={fieldErrors.branchCode}>
              {({ id, describedBy, invalid }) => (
                <div>
                  <Select
                    ref={refs.branchCode}
                    id={id}
                    name="branchCode"
                    invalid={invalid || branchStatus.state === "invalid"}
                    aria-describedby={describedBy}
                    value={draft.branchCode}
                    onChange={(e) => {
                      setDraft((p) => ({ ...p, branchCode: e.target.value.toUpperCase() }));
                      if (fieldErrors.branchCode) setFieldErrors((p) => ({ ...p, branchCode: undefined }));
                    }}
                  >
                    <option value="">Select branch</option>
                    {branchOptions.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.label}
                      </option>
                    ))}
                  </Select>
                  {branchStatus.state === "valid" && (
                    <p className="m-0 mt-1 text-xs font-medium text-att-good flex items-center gap-1" data-testid="claim-branch-confirmed">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {branchStatus.name}
                    </p>
                  )}
                  {branchStatus.state === "invalid" && !fieldErrors.branchCode && (
                    <p role="alert" className="m-0 mt-1 text-xs font-medium text-danger">
                      {branchStatus.message}
                    </p>
                  )}
                </div>
              )}
            </FormField>

            <FormField label="Roll number" required error={fieldErrors.rollNo} hint="Must match your college admission record">
              {({ id, describedBy, invalid }) => (
                <Input
                  ref={refs.rollNo}
                  id={id}
                  name="rollNo"
                  autoComplete="off"
                  autoCapitalize="characters"
                  placeholder="e.g. 25CSE001"
                  invalid={invalid}
                  aria-describedby={describedBy}
                  value={draft.rollNo}
                  onChange={(e) => {
                    setDraft((p) => ({ ...p, rollNo: e.target.value.toUpperCase() }));
                    if (fieldErrors.rollNo) setFieldErrors((p) => ({ ...p, rollNo: undefined }));
                  }}
                />
              )}
            </FormField>

            {msg.text && (
              <Alert tone={msg.type === "success" ? "success" : msg.type === "info" ? "info" : "danger"}>
                {msg.text}
              </Alert>
            )}
            <Button type="submit" size="lg" fullWidth loading={busy} disabled={busy}>
              {busy ? "Sending OTP..." : "Send OTP to registered email"}
            </Button>
          </form>
        ) : (
          <form onSubmit={activateWithCode} noValidate className="mt-4 flex flex-col gap-3.5">
            <FormField label="Email address" hint="Email registered by your college" required error={fieldErrors.email}>
              {({ id, describedBy, invalid }) => (
                <Input
                  ref={refs.email}
                  id={id}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  aria-describedby={describedBy}
                  invalid={invalid}
                  placeholder="you@gmail.com"
                  leftIcon={<Mail className="h-4 w-4" />}
                  value={draft.email}
                  onChange={(e) => setDraft((p) => ({ ...p, email: e.target.value }))}
                />
              )}
            </FormField>
            <FormField label="Activation code" required hint="Format: XXXX-XXXX (single use)" error={fieldErrors.activationCode}>
              {({ id, describedBy, invalid }) => (
                <Input
                  ref={refs.activationCode}
                  id={id}
                  autoCapitalize="characters"
                  aria-describedby={describedBy}
                  invalid={invalid}
                  placeholder="XXXX-XXXX"
                  leftIcon={<KeyRound className="h-4 w-4" />}
                  value={activationCode}
                  onChange={(e) => setActivationCode(e.target.value.toUpperCase())}
                />
              )}
            </FormField>
            <FormField label="Create password" required error={fieldErrors.newPassword}>
              {({ id, describedBy, invalid }) => (
                <div>
                  <Input
                    ref={refs.newPassword}
                    id={id}
                    type="password"
                    autoComplete="new-password"
                    aria-describedby={describedBy}
                    invalid={invalid}
                    placeholder="Choose your password"
                    leftIcon={<Lock className="h-4 w-4" />}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <PasswordStrength password={newPassword} email={draft.email} />
                </div>
              )}
            </FormField>
            <FormField label="Confirm password" required error={fieldErrors.confirm}>
              {({ id, describedBy, invalid }) => (
                <Input
                  ref={refs.confirm}
                  id={id}
                  type="password"
                  autoComplete="new-password"
                  aria-describedby={describedBy}
                  invalid={invalid}
                  placeholder="Repeat your password"
                  leftIcon={<Lock className="h-4 w-4" />}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              )}
            </FormField>
            {msg.text && <Alert tone={msg.type === "success" ? "success" : "danger"}>{msg.text}</Alert>}
            <Button type="submit" size="lg" fullWidth loading={busy} disabled={busy}>
              {busy ? "Activating..." : "Activate account"}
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
