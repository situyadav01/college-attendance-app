import { useCallback, useEffect, useState } from "react";
import { Laptop, LogOut, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { errMsg } from "../utils/constants";
import Modal from "./Modal";
import { Button } from "./ui/Button";
import { FormField, Input } from "./ui/Input";
import { Alert } from "./ui/Alert";
import { StatusBadge } from "./ui/primitives";

export default function AccountSecurityModal({ onClose }) {
  const { user, logout } = useAuth();
  const canUse2fa = user?.role === "college_admin" || user?.role === "hod";

  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");

  // 2FA state
  const [totpEnabled, setTotpEnabled] = useState(Boolean(user?.totpEnabled));
  const [setupData, setSetupData] = useState(null); // { qrDataUrl, manualKey, issuer }
  const [verifyCode, setVerifyCode] = useState("");
  const [disableForm, setDisableForm] = useState({ currentPassword: "", code: "" });
  const [showDisable, setShowDisable] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/auth/v2/sessions");
      setSessions(data.data || []);
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
    api
      .get("/auth/v2/me")
      .then((r) => setTotpEnabled(Boolean(r.data?.user?.totpEnabled)))
      .catch(() => {});
  }, [loadSessions]);

  const revokeSession = async (id, isCurrent) => {
    if (isCurrent) {
      await logout();
      onClose();
      return;
    }
    try {
      await api.delete(`/auth/v2/sessions/${id}`);
      setTone("success");
      setMsg("Device session revoked.");
      loadSessions();
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    }
  };

  const logoutAll = async () => {
    if (!confirm("Sign out from ALL devices (including this one)?")) return;
    setBusy(true);
    try {
      await api.post("/auth/v2/logout-all");
      await logout();
      onClose();
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const start2faSetup = async () => {
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.post("/auth/v2/2fa/setup");
      setSetupData(data.data);
      setVerifyCode("");
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const confirm2fa = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      await api.post("/auth/v2/2fa/verify", { code: verifyCode });
      setTotpEnabled(true);
      setSetupData(null);
      setVerifyCode("");
      setTone("success");
      setMsg("Two-factor authentication is now enabled.");
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const disable2fa = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      await api.post("/auth/v2/2fa/disable", disableForm);
      setTotpEnabled(false);
      setShowDisable(false);
      setDisableForm({ currentPassword: "", code: "" });
      setTone("success");
      setMsg("Two-factor authentication disabled.");
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Security & Active Sessions" onClose={onClose}>
      <div className="flex flex-col gap-5 max-h-[75vh] overflow-y-auto pr-1">
        {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

        {/* Active Sessions */}
        <div className="rounded-xl border border-border bg-surface-subtle p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="m-0 text-sm font-semibold text-fg flex items-center gap-2">
                <Laptop className="h-4 w-4 text-primary" aria-hidden="true" />
                Active Devices ({sessions.length})
              </h4>
              <p className="m-0 mt-0.5 text-xs text-fg-muted">
                Lost a phone or shared a login? Revoke any device immediately.
              </p>
            </div>
            <Button type="button" variant="danger" size="sm" onClick={logoutAll} loading={busy}>
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out all devices
            </Button>
          </div>

          {loading ? (
            <p className="m-0 text-xs text-fg-muted">Loading sessions...</p>
          ) : sessions.length === 0 ? (
            <p className="m-0 text-xs text-fg-muted">No active sessions found.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-fg">{s.deviceLabel}</span>
                      {s.isCurrent && <StatusBadge label="This device" tone="success" />}
                    </div>
                    <div className="mt-0.5 text-fg-muted tabular-nums">
                      {s.ip ? `IP ${s.ip} · ` : ""}
                      Last active {s.lastUsedAt ? new Date(s.lastUsedAt).toLocaleString("en-IN") : "-"}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => revokeSession(s.id, s.isCurrent)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {s.isCurrent ? "Log out" : "Revoke"}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Optional TOTP 2FA (Admin & HOD) */}
        {canUse2fa && (
          <div className="rounded-xl border border-border bg-surface-subtle p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="m-0 text-sm font-semibold text-fg flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                  Two-Factor Authentication (2FA)
                </h4>
                <p className="m-0 mt-0.5 text-xs text-fg-muted">
                  Recommended for Admin and HOD accounts using Google Authenticator or Authy.
                </p>
              </div>
              <StatusBadge label={totpEnabled ? "Enabled" : "Off"} tone={totpEnabled ? "success" : "warning"} />
            </div>

            {!totpEnabled && !setupData && (
              <div>
                <Button type="button" size="sm" onClick={start2faSetup} loading={busy}>
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                  Enable 2FA
                </Button>
              </div>
            )}

            {!totpEnabled && setupData && (
              <form onSubmit={confirm2fa} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3.5">
                <p className="m-0 text-xs text-fg-secondary">
                  Scan this QR code with your authenticator app, then enter the 6-digit code below.
                </p>
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <img
                    src={setupData.qrDataUrl}
                    alt="Two-factor authenticator QR code"
                    className="h-36 w-36 rounded-lg border border-border bg-white p-1"
                  />
                  <div className="flex flex-col gap-1 text-xs min-w-0">
                    <span className="text-fg-muted">Manual setup key:</span>
                    <code className="rounded bg-surface-muted px-2 py-1 text-[11px] font-semibold break-all text-fg">
                      {setupData.manualKey}
                    </code>
                  </div>
                </div>
                <FormField label="6-digit verification code" htmlFor="totp-verify" required>
                  <Input
                    id="totp-verify"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="123456"
                    required
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  />
                </FormField>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setSetupData(null)}>Cancel</Button>
                  <Button type="submit" size="sm" loading={busy}>Verify &amp; enable</Button>
                </div>
              </form>
            )}

            {totpEnabled && !showDisable && (
              <div>
                <Button type="button" variant="outline" size="sm" onClick={() => setShowDisable(true)}>
                  Disable 2FA
                </Button>
              </div>
            )}

            {totpEnabled && showDisable && (
              <form onSubmit={disable2fa} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3.5">
                <FormField label="Current password" htmlFor="totp-dis-pw" required>
                  <Input
                    id="totp-dis-pw"
                    type="password"
                    required
                    value={disableForm.currentPassword}
                    onChange={(e) => setDisableForm({ ...disableForm, currentPassword: e.target.value })}
                  />
                </FormField>
                <FormField label="Current 6-digit 2FA code" htmlFor="totp-dis-code" required>
                  <Input
                    id="totp-dis-code"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={disableForm.code}
                    onChange={(e) => setDisableForm({ ...disableForm, code: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                  />
                </FormField>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShowDisable(false)}>Cancel</Button>
                  <Button type="submit" variant="danger" size="sm" loading={busy}>Confirm disable</Button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
