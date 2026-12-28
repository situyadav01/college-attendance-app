import { Link, useLocation } from "react-router-dom";
import { Clock, MailCheck } from "lucide-react";
import AuthShell from "../components/AuthShell";
import { Button } from "../components/ui/Button";
import { Alert } from "../components/ui/Alert";

export default function PendingApproval() {
  const { state } = useLocation();
  const email = state?.email || "";
  const devOtp = state?.devOtp;

  return (
    <AuthShell variant="compact" headline="Almost ready to sign in">
      <div className="auth-box">
        <div className="h-11 w-11 rounded-full bg-warning-soft text-warning inline-grid place-items-center mb-3">
          <Clock className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="m-0 text-xl font-bold text-fg">Registration submitted</h2>
        <p className="m-0 mt-1 text-sm text-fg-muted">
          Almost there — verify your email and wait for approval.
        </p>

        <div className="mt-5 flex flex-col gap-3">
          <Alert tone="warning" title="Pending approval">
            Your account request is waiting for your HOD or College Admin to approve it. You will be
            able to sign in once verified and approved.
          </Alert>

          {email && (
            <div className="rounded-md border border-border bg-surface-muted px-3 py-2 text-xs text-fg-secondary">
              Registered email: <b className="text-fg">{email}</b>
            </div>
          )}

          {devOtp && (
            <Alert tone="info" title="Dev mode OTP">
              Code: <b className="tabular-nums">{devOtp}</b>
            </Alert>
          )}

          <Link to="/verify-otp" state={{ email }} className="no-underline mt-1">
            <Button size="lg" fullWidth>
              <MailCheck className="h-4 w-4" />
              Verify email OTP
            </Button>
          </Link>

          <Link to="/login" className="no-underline">
            <Button variant="outline" size="md" fullWidth>
              Back to login
            </Button>
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}
