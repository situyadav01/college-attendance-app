import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, KeyRound } from "lucide-react";
import { setupSchema } from "@attendance/shared";
import AuthShell from "../components/AuthShell";
import api from "../api/axios";
import { useCollege } from "../context/CollegeContext";
import { COLLEGE_PRESETS, errMsg } from "../utils/constants";
import { Button } from "../components/ui/Button";
import { FormField, Input, Select } from "../components/ui/Input";
import { Alert } from "../components/ui/Alert";
import { Stepper } from "../components/ui/Stepper";
import { PasswordStrength } from "../components/ui/PasswordStrength";

const SETUP_STEPS = [
  { label: "College", description: "Identity & token" },
  { label: "First Admin", description: "Administrator login" },
];

export default function Setup() {
  const nav = useNavigate();
  const { refreshCollege } = useCollege();
  const [step, setStep] = useState(0);
  const [f, setF] = useState({
    setupToken: "",
    collegeName: "",
    collegeCode: "",
    collegeCity: "",
    logoUrl: "",
    adminName: "",
    adminEmail: "",
    adminPassword: "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => {
    setF({ ...f, [k]: e.target.value });
    if (error) setError("");
  };

  const nextStep = () => {
    if (!f.setupToken.trim()) {
      setError("Enter the setup token from your server .env file (SETUP_TOKEN).");
      return;
    }
    if (!f.collegeName.trim() || !f.collegeCode.trim() || !f.collegeCity.trim()) {
      setError("Please fill in college name, short code, and city to continue.");
      return;
    }
    setError("");
    setStep(1);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (step === 0) {
      nextStep();
      return;
    }
    const parsed = setupSchema.safeParse(f);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Please check all required fields.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.post("/setup", parsed.data);
      await refreshCollege();
      nav("/login", { replace: true });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell variant="compact" headline="Set up your college portal">
      <div className="auth-box max-w-[490px]">
        <h2 className="m-0 text-xl font-bold text-fg">First-time college setup</h2>
        <p className="m-0 mt-1 text-sm text-fg-muted">
          Configure your college and create the first College Admin account. This screen locks
          permanently once completed.
        </p>

        <div className="mt-5 mb-5">
          <Stepper steps={SETUP_STEPS} currentStep={step} onStepClick={(i) => setStep(i)} />
        </div>

        <form onSubmit={submit} noValidate className="flex flex-col gap-3.5">
          {step === 0 && (
            <>
              <FormField
                label="Setup token"
                required
                hint="Copied from SETUP_TOKEN in server/.env"
              >
                {({ id, describedBy, invalid }) => (
                  <Input
                    id={id}
                    type="password"
                    required
                    aria-describedby={describedBy}
                    invalid={invalid}
                    leftIcon={<KeyRound className="h-4 w-4" />}
                    placeholder="Enter server setup token"
                    value={f.setupToken}
                    onChange={set("setupToken")}
                  />
                )}
              </FormField>
              <FormField
                label="Choose from official college list (optional)"
                hint="Auto-fills college name, code, and city — or enter manually below."
              >
                {({ id, describedBy }) => (
                  <Select
                    id={id}
                    aria-describedby={describedBy}
                    value={COLLEGE_PRESETS.some((p) => p.code === f.collegeCode) ? f.collegeCode : ""}
                    onChange={(e) => {
                      const picked = COLLEGE_PRESETS.find((p) => p.code === e.target.value);
                      if (picked) {
                        setF((prev) => ({
                          ...prev,
                          collegeName: picked.name,
                          collegeCode: picked.code,
                          collegeCity: picked.city,
                        }));
                        if (error) setError("");
                      }
                    }}
                  >
                    <option value="">Select college (or type below)</option>
                    {COLLEGE_PRESETS.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code} — {p.name}
                      </option>
                    ))}
                  </Select>
                )}
              </FormField>
              <FormField label="College full name" required>
                {({ id }) => (
                  <Input
                    id={id}
                    required
                    placeholder="e.g. Government Engineering College"
                    value={f.collegeName}
                    onChange={set("collegeName")}
                  />
                )}
              </FormField>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField label="Short code" required>
                  {({ id }) => (
                    <Input
                      id={id}
                      required
                      placeholder="e.g. GEC"
                      value={f.collegeCode}
                      onChange={set("collegeCode")}
                    />
                  )}
                </FormField>
                <FormField label="City" required>
                  {({ id }) => (
                    <Input
                      id={id}
                      required
                      placeholder="Enter city"
                      value={f.collegeCity}
                      onChange={set("collegeCity")}
                    />
                  )}
                </FormField>
              </div>
              <FormField label="Logo URL" hint="Optional. Paste a direct image link or leave blank.">
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    placeholder="https://example.edu/logo.png"
                    value={f.logoUrl}
                    onChange={set("logoUrl")}
                  />
                )}
              </FormField>
            </>
          )}

          {step === 1 && (
            <>
              <FormField label="College Admin full name" required>
                {({ id }) => (
                  <Input
                    id={id}
                    required
                    placeholder="Full name"
                    value={f.adminName}
                    onChange={set("adminName")}
                  />
                )}
              </FormField>
              <FormField label="Admin email address" required>
                {({ id }) => (
                  <Input
                    id={id}
                    type="email"
                    required
                    placeholder="admin@gmail.com"
                    value={f.adminEmail}
                    onChange={set("adminEmail")}
                  />
                )}
              </FormField>
              <FormField label="Admin password" required>
                {({ id, describedBy }) => (
                  <div>
                    <Input
                      id={id}
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      aria-describedby={describedBy}
                      placeholder="Create a strong password (min 8)"
                      value={f.adminPassword}
                      onChange={set("adminPassword")}
                    />
                    <PasswordStrength password={f.adminPassword} name={f.adminName} email={f.adminEmail} />
                  </div>
                )}
              </FormField>
            </>
          )}

          {error && <Alert tone="danger">{error}</Alert>}

          <div className="flex items-center justify-between gap-2 pt-2">
            {step === 1 ? (
              <Button type="button" variant="outline" onClick={() => setStep(0)} disabled={busy}>
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
            ) : (
              <span />
            )}

            {step === 0 ? (
              <Button key="btn-next" type="button" size="lg" onClick={nextStep}>
                Next: First Admin
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button key="btn-submit" type="submit" size="lg" loading={busy}>
                {busy ? "Setting up..." : "Complete Setup"}
              </Button>
            )}
          </div>
        </form>
      </div>
    </AuthShell>
  );
}
