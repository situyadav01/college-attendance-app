import { Link, useLocation } from "react-router-dom";
import AuthShell from "../components/AuthShell";

export default function PendingApproval() {
  const { state } = useLocation();
  const email = state?.email || "";
  const devOtp = state?.devOtp;

  return (
    <AuthShell>
      <div className="auth-box">
      <h2>Registration submitted</h2>
      <p className="msg">
        Your account request is <b>pending approval</b> by your HOD or College Admin.
        You will be able to log in once verified and approved.
      </p>
      {email && <p className="muted">Registered email: <b>{email}</b></p>}
      {devOtp && (
        <p className="muted">
          Dev mode OTP: <b>{devOtp}</b>
        </p>
      )}
      <div className="stack" style={{ marginTop: 12 }}>
        <Link to="/verify-otp" state={{ email }}>
          <button type="button" style={{ width: "100%" }}>Verify email OTP</button>
        </Link>
        <Link to="/login">Back to login</Link>
      </div>
      </div>
    </AuthShell>
  );
}
