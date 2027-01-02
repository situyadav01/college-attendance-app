import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CheckCircle2, GraduationCap, UserSquare2 } from "lucide-react";
import AuthShell from "../components/AuthShell";
import { useAuth } from "../context/AuthContext";
import { useCollege } from "../context/CollegeContext";
import api from "../api/axios";
import { BATCHES, BRANCHES, SEMESTERS, branchLabel, errMsg } from "../utils/constants";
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
import { Stepper } from "../components/ui/Stepper";
import { PasswordStrength } from "../components/ui/PasswordStrength";
import { cn } from "../lib/utils";

const DRAFT_KEY = "auth_signup_draft_v2";
const SIGNUP_STEPS = [
  { label: "Details", description: "Your info" },
  { label: "Verify", description: "Email OTP" },
  { label: "Approval", description: "HOD / Admin" },
];

export default function Signup() {
  const { register } = useAuth();
  const { college } = useCollege() || {};
  const nav = useNavigate();

  const [f, setF] = useState(() => {
    const draft = loadDraft(DRAFT_KEY, {
      role: "student",
      collegeCode: "",
      name: "",
      email: "",
      departmentCode: "",
      rollNo: "",
      batch: "",
      semester: 1,
      subjectIds: [],
    });
    // Strip any stale browser-autofilled email from batch
    return {
      ...draft,
      batch: BATCHES.includes(draft.batch) ? draft.batch : "",
    };
  });
  // Password is NEVER stored in sessionStorage
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Branch options loaded from college DB + defaults (ECE, CSE, ME, CE, CYB, EE)
  const [branchOptions, setBranchOptions] = useState(() =>
    BRANCHES.map((code) => ({ code, label: branchLabel(code) }))
  );
  // Live branch check state (student only)
  const [branchStatus, setBranchStatus] = useState({ state: "idle", name: "", message: "" });
  // Admin subject catalog (teacher only)
  const [subjects, setSubjects] = useState([]);
  const [subjectsLoading, setSubjectsLoading] = useState(false);

  const refs = {
    collegeCode: useRef(null),
    name: useRef(null),
    email: useRef(null),
    password: useRef(null),
    departmentCode: useRef(null),
    rollNo: useRef(null),
    batch: useRef(null),
    semester: useRef(null),
    subjectIds: useRef(null),
  };

  // Always keep collegeCode locked to the active College Settings record (single-college install)
  useEffect(() => {
    if (college?.code && f.collegeCode !== college.code) {
      setF((prev) => ({ ...prev, collegeCode: college.code }));
    }
  }, [college?.code, f.collegeCode]);

  // Save safe non-secret draft in sessionStorage on every change
  useEffect(() => {
    saveDraft(DRAFT_KEY, f);
  }, [f]);

  const effectiveCollegeCode = (f.collegeCode || college?.code || "").trim().toUpperCase();

  // Load branches from college DB and merge with standard branch list
  useEffect(() => {
    api
      .get("/auth/v2/catalog/branches", {
        params: effectiveCollegeCode ? { collegeCode: effectiveCollegeCode } : {},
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
  }, [effectiveCollegeCode]);

  // Load admin subjects list when teacher mode is active
  useEffect(() => {
    if (f.role !== "teacher") return;
    setSubjectsLoading(true);
    api
      .get("/auth/v2/catalog/subjects", { params: effectiveCollegeCode ? { collegeCode: effectiveCollegeCode } : {} })
      .then((r) => setSubjects(r.data?.data || []))
      .catch(() => setSubjects([]))
      .finally(() => setSubjectsLoading(false));
  }, [f.role, effectiveCollegeCode]);

  // Verify branch code live against admin's branch list (student mode only)
  useEffect(() => {
    if (f.role !== "student") return;
    const code = f.departmentCode.trim().toUpperCase();
    if (!code) {
      setBranchStatus({ state: "idle", name: "", message: "" });
      return;
    }
    const timer = setTimeout(() => {
      api
        .get("/auth/v2/catalog/branch-check", {
          params: { code, ...(effectiveCollegeCode ? { collegeCode: effectiveCollegeCode } : {}) },
        })
        .then((r) => {
          if (r.data?.valid) {
            setBranchStatus({ state: "valid", name: r.data.name, message: "" });
            setFieldErrors((prev) => {
              const next = { ...prev };
              delete next.departmentCode;
              return next;
            });
          } else {
            setBranchStatus({
              state: "invalid",
              name: "",
              message: r.data?.message || `Branch code "${code}" not found.`,
            });
          }
        })
        .catch(() => setBranchStatus({ state: "idle", name: "", message: "" }));
    }, 250);
    return () => clearTimeout(timer);
  }, [f.role, f.departmentCode, effectiveCollegeCode]);

  const setField = (k) => (e) => {
    const val = e.target.value;
    setF((prev) => ({ ...prev, [k]: val }));
    if (fieldErrors[k]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[k];
        return next;
      });
    }
  };

  const toggleSubject = (id) => {
    setF((prev) => {
      const cur = Array.isArray(prev.subjectIds) ? prev.subjectIds : [];
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      return { ...prev, subjectIds: next };
    });
    if (fieldErrors.subjectIds) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.subjectIds;
        return next;
      });
    }
  };

  const validateClient = () => {
    const errs = {};
    const cCode = (f.collegeCode || college?.code || "").trim();
    if (cCode.length < 2) errs.collegeCode = "College code is required.";
    if (!f.name.trim() || f.name.trim().length < 2) errs.name = "Enter your full name (at least 2 letters).";
    if (!f.email.trim() || !/^\S+@\S+\.\S+$/.test(f.email.trim())) errs.email = "Enter a valid email address.";

    const pwCheck = evaluatePassword(password, {
      name: f.name,
      rollNo: f.role === "student" ? f.rollNo : undefined,
      email: f.email,
    });
    if (!password) errs.password = "Create a password (minimum 8 characters).";
    else if (pwCheck.error) errs.password = pwCheck.error;

    if (f.role === "student") {
      if (!f.departmentCode.trim()) errs.departmentCode = "Select your branch.";
      else if (branchStatus.state === "invalid") errs.departmentCode = branchStatus.message;
      if (!f.rollNo.trim()) errs.rollNo = "Roll number is required.";
      if (!f.batch.trim()) errs.batch = "Select your batch.";
      if (!Number(f.semester)) errs.semester = "Select your semester.";
    } else {
      if (!Array.isArray(f.subjectIds) || f.subjectIds.length === 0) {
        errs.subjectIds = "Select at least one subject you teach.";
      }
    }
    return errs;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    const errs = validateClient();
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      focusFirstInvalid(
        ["collegeCode", "name", "email", "departmentCode", "rollNo", "batch", "semester", "subjectIds", "password"],
        errs,
        refs
      );
      return;
    }

    setBusy(true);
    try {
      const payload =
        f.role === "teacher"
          ? {
              role: "teacher",
              collegeCode: effectiveCollegeCode,
              name: f.name.trim(),
              email: f.email.trim().toLowerCase(),
              password,
              subjectIds: f.subjectIds,
            }
          : {
              role: "student",
              collegeCode: effectiveCollegeCode,
              name: f.name.trim(),
              email: f.email.trim().toLowerCase(),
              password,
              departmentCode: f.departmentCode.trim().toUpperCase(),
              rollNo: f.rollNo.trim().toUpperCase(),
              batch: f.batch.trim(),
              semester: Number(f.semester),
            };

      const res = await register(payload);
      // Clear draft ONLY after server succeeds
      clearDraft(DRAFT_KEY);
      nav("/verify-otp", {
        replace: false,
        state: {
          email: payload.email,
          devOtp: res.devOtp,
          purpose: "otp_verify",
          fromSignup: true,
          message: res.message,
        },
      });
    } catch (err) {
      const srvFields = extractFieldErrors(err);
      if (Object.keys(srvFields).length > 0) {
        setFieldErrors(srvFields);
        focusFirstInvalid(
          ["collegeCode", "name", "email", "departmentCode", "rollNo", "batch", "semester", "subjectIds", "password"],
          srvFields,
          refs
        );
      }
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      variant="signup"
      headline="Begin your connected campus journey"
      subtitle="Verified onboarding for your department — stay connected to every class, approval, and semester milestone."
    >
      <div className="auth-box max-w-[540px]">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="inline-block rounded-full bg-primary-soft border border-primary-border/60 text-primary px-2.5 py-0.5 text-xs font-semibold">
            New registration
          </span>
        </div>
        <h2 className="m-0 text-2xl font-bold text-fg tracking-tight">Request account</h2>
        <p className="m-0 mt-1 text-sm text-fg-muted leading-relaxed">
          Complete your details once, verify with a 6-digit email OTP, and get activated by your department HOD.
        </p>

        <div className="mt-4 mb-5">
          <Stepper steps={SIGNUP_STEPS} currentStep={0} />
        </div>

        <form onSubmit={submit} noValidate className="flex flex-col gap-3.5">
          <fieldset className="m-0 p-0 border-0">
            <legend className="text-sm font-medium text-fg-secondary mb-2">
              I am registering as <span className="text-danger">*</span>
            </legend>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { value: "student", label: "Student", desc: "View attendance & requests", Icon: GraduationCap },
                { value: "teacher", label: "Teacher", desc: "Mark classes & reports", Icon: UserSquare2 },
              ].map(({ value, label, desc, Icon }) => {
                const active = f.role === value;
                return (
                  <label
                    key={value}
                    className={cn(
                      "cursor-pointer rounded-lg border p-3 flex flex-col gap-1.5 min-h-[44px] transition-colors duration-fast",
                      active
                        ? "border-primary bg-primary-soft ring-2 ring-primary/15"
                        : "border-border-strong bg-surface hover:bg-surface-hover"
                    )}
                  >
                    <input
                      type="radio"
                      name="role"
                      value={value}
                      checked={active}
                      onChange={() => {
                        setF((prev) => ({ ...prev, role: value }));
                        setFieldErrors({});
                        setError("");
                      }}
                      className="sr-only"
                    />
                    <span className="flex items-center gap-2">
                      <span
                        className={cn(
                          "h-8 w-8 rounded-md grid place-items-center shrink-0",
                          active ? "bg-primary text-primary-fg" : "bg-surface-muted text-fg-secondary"
                        )}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className={cn("text-sm font-semibold", active ? "text-primary" : "text-fg")}>
                        {label}
                      </span>
                    </span>
                    <span className="text-xs text-fg-muted leading-snug">{desc}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <FormField label="Full name" required error={fieldErrors.name}>
            {({ id, describedBy, invalid }) => (
              <Input
                ref={refs.name}
                id={id}
                name="name"
                autoComplete="name"
                placeholder="Your full name"
                invalid={invalid}
                aria-describedby={describedBy}
                value={f.name}
                onChange={setField("name")}
              />
            )}
          </FormField>

          <FormField label="Email address" required error={fieldErrors.email}>
            {({ id, describedBy, invalid }) => (
              <Input
                ref={refs.email}
                id={id}
                type="email"
                name="email"
                inputMode="email"
                autoComplete="email"
                placeholder="you@gmail.com"
                invalid={invalid}
                aria-describedby={describedBy}
                value={f.email}
                onChange={setField("email")}
              />
            )}
          </FormField>

          {f.role === "student" ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField label="College code" required error={fieldErrors.collegeCode}>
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
                      value={college?.code || f.collegeCode}
                    />
                  )}
                </FormField>

                <FormField label="Branch" required error={fieldErrors.departmentCode}>
                  {({ id, describedBy, invalid }) => (
                    <div>
                      <Select
                        ref={refs.departmentCode}
                        id={id}
                        name="departmentCode"
                        invalid={invalid || branchStatus.state === "invalid"}
                        aria-describedby={describedBy}
                        value={f.departmentCode}
                        onChange={(e) => {
                          setF((prev) => ({ ...prev, departmentCode: e.target.value.toUpperCase() }));
                          if (fieldErrors.departmentCode) setFieldErrors((p) => ({ ...p, departmentCode: undefined }));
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
                        <p className="m-0 mt-1 text-xs font-medium text-att-good flex items-center gap-1" data-testid="branch-confirmed">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {branchStatus.name}
                        </p>
                      )}
                      {branchStatus.state === "invalid" && !fieldErrors.departmentCode && (
                        <p role="alert" className="m-0 mt-1 text-xs font-medium text-danger">
                          {branchStatus.message}
                        </p>
                      )}
                    </div>
                  )}
                </FormField>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <FormField label="Roll no" required error={fieldErrors.rollNo}>
                  {({ id, describedBy, invalid }) => (
                    <Input
                      ref={refs.rollNo}
                      id={id}
                      name="rollNo"
                      autoComplete="off"
                      autoCapitalize="characters"
                      placeholder="25CSE001"
                      invalid={invalid}
                      aria-describedby={describedBy}
                      value={f.rollNo}
                      onChange={(e) => {
                        setF((prev) => ({ ...prev, rollNo: e.target.value.toUpperCase() }));
                        if (fieldErrors.rollNo) setFieldErrors((p) => ({ ...p, rollNo: undefined }));
                      }}
                    />
                  )}
                </FormField>

                <FormField label="Batch" required error={fieldErrors.batch}>
                  {({ id, describedBy, invalid }) => (
                    <Select
                      ref={refs.batch}
                      id={id}
                      name="batch"
                      autoComplete="off"
                      invalid={invalid}
                      aria-describedby={describedBy}
                      value={f.batch}
                      onChange={setField("batch")}
                    >
                      <option value="">Batch</option>
                      {BATCHES.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </Select>
                  )}
                </FormField>

                <FormField label="Semester" required error={fieldErrors.semester}>
                  {({ id, describedBy, invalid }) => (
                    <Select
                      ref={refs.semester}
                      id={id}
                      name="semester"
                      invalid={invalid}
                      aria-describedby={describedBy}
                      value={f.semester}
                      onChange={setField("semester")}
                    >
                      {SEMESTERS.map((s) => (
                        <option key={s} value={s}>Sem {s}</option>
                      ))}
                    </Select>
                  )}
                </FormField>
              </div>
            </>
          ) : (
            <FormField label="Subjects you teach" required error={fieldErrors.subjectIds}>
              {() => (
                <div
                  ref={refs.subjectIds}
                  tabIndex={-1}
                  className={cn(
                    "max-h-44 overflow-y-auto rounded-lg border bg-surface p-2.5 flex flex-col gap-1.5",
                    fieldErrors.subjectIds ? "border-danger" : "border-border-strong"
                  )}
                >
                  {subjectsLoading ? (
                    <p className="m-0 text-xs text-fg-muted">Loading subjects...</p>
                  ) : subjects.length === 0 ? (
                    <p className="m-0 text-xs text-fg-muted">
                      No subjects added by Admin/HOD yet. Ask your HOD to add subjects first.
                    </p>
                  ) : (
                    subjects.map((s) => {
                      const checked = Array.isArray(f.subjectIds) && f.subjectIds.includes(s.id);
                      return (
                        <label
                          key={s.id}
                          className={cn(
                            "flex items-center gap-2.5 rounded-md px-3 py-2 min-h-[44px] text-xs cursor-pointer border transition-colors",
                            checked ? "bg-primary-soft border-primary/40 text-fg" : "border-transparent hover:bg-surface-hover text-fg-secondary"
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSubject(s.id)}
                          />
                          <span className="font-semibold text-fg">{s.code}</span>
                          <span className="truncate flex-1">{s.name}</span>
                          {(s.branch || s.semester) && (
                            <span className="text-[10px] text-fg-muted shrink-0">
                              {s.branch ? `${s.branch} ` : ""}{s.semester ? `Sem ${s.semester}` : ""}
                            </span>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              )}
            </FormField>
          )}

          <FormField label="Password" required error={fieldErrors.password}>
            {({ id, describedBy, invalid }) => (
              <div>
                <Input
                  ref={refs.password}
                  id={id}
                  type="password"
                  name="password"
                  autoComplete="new-password"
                  placeholder="Create a strong password (min 8)"
                  invalid={invalid}
                  aria-describedby={describedBy}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                  }}
                />
                <PasswordStrength
                  password={password}
                  name={f.name}
                  rollNo={f.role === "student" ? f.rollNo : ""}
                  email={f.email}
                />
              </div>
            )}
          </FormField>

          {error && <Alert tone="danger">{error}</Alert>}

          <Button type="submit" size="lg" fullWidth loading={busy} disabled={busy} className="min-h-[46px]">
            {busy ? "Submitting..." : "Submit request"}
          </Button>
        </form>

        <div className="mt-5 pt-4 border-t border-border flex flex-col gap-2 text-xs text-fg-muted">
          <div>
            Already have an account?{" "}
            <Link to="/login" className="inline-flex items-center min-h-[32px] font-semibold text-primary hover:underline">
              Sign in
            </Link>
          </div>
          {f.role === "student" && (
            <div>
              Pre-registered by college?{" "}
              <Link to="/claim-account" className="inline-flex items-center min-h-[32px] font-semibold text-primary hover:underline">
                Claim student account
              </Link>
            </div>
          )}
        </div>
      </div>
    </AuthShell>
  );
}
