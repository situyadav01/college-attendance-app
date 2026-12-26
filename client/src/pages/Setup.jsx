import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { setupSchema } from "@attendance/shared";
import AuthShell from "../components/AuthShell";
import api from "../api/axios";
import { useCollege } from "../context/CollegeContext";
import { errMsg } from "../utils/constants";

export default function Setup() {
  const nav = useNavigate();
  const { refreshCollege } = useCollege();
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
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const parsed = setupSchema.safeParse(f);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Please check all required fields");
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
    <AuthShell>
      <div className="auth-box" style={{ maxWidth: 480 }}>
        <h2>First-Time College Setup</h2>
        <p className="muted">
          Configure your college and create the first College Admin account. This screen disables
          permanently after completion.
        </p>
        <form onSubmit={submit}>
          <input
            type="password"
            placeholder="Setup token (from server .env SETUP_TOKEN)"
            required
            value={f.setupToken}
            onChange={set("setupToken")}
          />
          <input
            placeholder="College full name"
            required
            value={f.collegeName}
            onChange={set("collegeName")}
          />
          <div className="row" style={{ margin: 0 }}>
            <input
              style={{ flex: 1 }}
              placeholder="Short code (e.g. GEC)"
              required
              value={f.collegeCode}
              onChange={set("collegeCode")}
            />
            <input
              style={{ flex: 1 }}
              placeholder="City"
              required
              value={f.collegeCity}
              onChange={set("collegeCity")}
            />
          </div>
          <input
            placeholder="Logo URL (optional)"
            value={f.logoUrl}
            onChange={set("logoUrl")}
          />
          <hr style={{ border: 0, borderTop: "1px solid var(--border)", margin: "4px 0" }} />
          <input
            placeholder="First College Admin name"
            required
            value={f.adminName}
            onChange={set("adminName")}
          />
          <input
            type="email"
            placeholder="First College Admin email"
            required
            value={f.adminEmail}
            onChange={set("adminEmail")}
          />
          <input
            type="password"
            placeholder="Admin password (min 6)"
            required
            minLength={6}
            value={f.adminPassword}
            onChange={set("adminPassword")}
          />
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" disabled={busy}>
            {busy ? "Setting up..." : "Complete Setup"}
          </button>
        </form>
      </div>
    </AuthShell>
  );
}
