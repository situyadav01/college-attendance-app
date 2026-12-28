import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GraduationCap, UserSquare2 } from "lucide-react";
import AuthShell from "../components/AuthShell";
import { useAuth } from "../context/AuthContext";
import { SEMESTERS, errMsg } from "../utils/constants";
import { Button } from "../components/ui/Button";
import { FormField, Input, Select } from "../components/ui/Input";
import { Alert } from "../components/ui/Alert";
import { Stepper } from "../components/ui/Stepper";
import { cn } from "../lib/utils";

const SIGNUP_STEPS = [
  { label: "Details", description: "Your info" },
  { label: "Verify", description: "Email OTP" },
  { label: "Approval", description: "HOD / Admin" },
];

export default function Signup() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({
    role: "student",
    collegeCode: "",
    name: "",
    email: "",
    password: "",
    departmentCode: "CSE",
    rollNo: "",
    batch: "",
    semester: 1,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = {
        role: f.role,
        collegeCode: f.collegeCode.trim().toUpperCase(),
        name: f.name.trim(),
        email: f.email.trim().toLowerCase(),
        password: f.password,
        ...(f.departmentCode ? { departmentCode: f.departmentCode.trim().toUpperCase() } : {}),
        ...(f.role === "student"
          ? {
              rollNo: f.rollNo.trim().toUpperCase(),
              batch: f.batch.trim(),
              semester: Number(f.semester),
            }
          : {}),
      };
      const res = await register(payload);
      nav("/pending-approval", {
        replace: true,
        state: { email: payload.email, devOtp: res.devOtp },
      });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      variant="signup"
      headline="Join your college on one platform"
      subtitle="Register with your Gmail or college email, verify once, and stay updated every semester."
    >
      <div className="auth-box max-w-[490px]">
        <h2 className="m-0 text-xl font-bold text-fg">Request account</h2>
        <p className="m-0 mt-1 text-sm text-fg-muted">
          Accounts require email verification and HOD or Admin approval before first login.
        </p>

        <div className="mt-4 mb-5">
          <Stepper steps={SIGNUP_STEPS} currentStep={0} />
        </div>

        <form onSubmit={submit} className="flex flex-col gap-3.5">
          {/* Two large selectable role cards */}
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
                      onChange={set("role")}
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
                    <span className="text-[11px] text-fg-muted leading-snug">{desc}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="College code" required>
              {({ id }) => (
                <Input id={id} placeholder="College short code" required value={f.collegeCode} onChange={set("collegeCode")} />
              )}
            </FormField>
            <FormField label="Department code">
              {({ id }) => (
                <Input id={id} placeholder="e.g. CSE" value={f.departmentCode} onChange={set("departmentCode")} />
              )}
            </FormField>
          </div>

          <FormField label="Full name" required>
            {({ id }) => (
              <Input id={id} placeholder="Your full name" required value={f.name} onChange={set("name")} />
            )}
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Email address" required>
              {({ id }) => (
                <Input id={id} type="email" placeholder="you@gmail.com" required autoComplete="email" value={f.email} onChange={set("email")} />
              )}
            </FormField>
            <FormField label="Password" required hint="Min 6 characters">
              {({ id, describedBy }) => (
                <Input id={id} type="password" required minLength={6} aria-describedby={describedBy} autoComplete="new-password" placeholder="Create password" value={f.password} onChange={set("password")} />
              )}
            </FormField>
          </div>

          {f.role === "student" && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormField label="Roll no" required>
                {({ id }) => (
                  <Input id={id} placeholder="25CSE001" required value={f.rollNo} onChange={set("rollNo")} />
                )}
              </FormField>
              <FormField label="Batch" required>
                {({ id }) => (
                  <Input id={id} placeholder="2k25-29" required value={f.batch} onChange={set("batch")} />
                )}
              </FormField>
              <FormField label="Semester" required>
                {({ id }) => (
                  <Select id={id} value={f.semester} onChange={set("semester")}>
                    {SEMESTERS.map((s) => (
                      <option key={s} value={s}>Sem {s}</option>
                    ))}
                  </Select>
                )}
              </FormField>
            </div>
          )}

          {error && <Alert tone="danger">{error}</Alert>}

          <Button type="submit" size="lg" fullWidth loading={busy}>
            {busy ? "Submitting..." : "Submit request"}
          </Button>
        </form>

        <p className="m-0 mt-5 pt-4 border-t border-border text-xs text-fg-muted">
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
