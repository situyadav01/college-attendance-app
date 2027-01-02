import { useCallback, useEffect, useState } from "react";
import { MailWarning, RefreshCw, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import api from "../../api/axios";
import { errMsg } from "../../utils/constants";
import { Button } from "../ui/Button";
import { Alert } from "../ui/Alert";
import { EmptyState, StatusBadge } from "../ui/primitives";

const SUB_TABS = [
  { id: "audit", label: "Audit History", icon: ShieldCheck },
  { id: "recycle", label: "Recycle Bin", icon: Trash2 },
  { id: "emails", label: "Failed Emails", icon: MailWarning },
];

export default function AuditLogsTab() {
  const [view, setView] = useState("audit");
  const [logs, setLogs] = useState([]);
  const [deletedUsers, setDeletedUsers] = useState([]);
  const [retentionDays, setRetentionDays] = useState(30);
  const [failedEmails, setFailedEmails] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("danger");

  const load = useCallback(() => {
    setLoading(true);
    setMsg("");
    if (view === "audit") {
      api
        .get("/audit", { params: { limit: 50 } })
        .then((r) => setLogs(r.data.data || []))
        .catch((e) => {
          setTone("danger");
          setMsg(errMsg(e));
        })
        .finally(() => setLoading(false));
    } else if (view === "recycle") {
      api
        .get("/users/recycle-bin")
        .then((r) => {
          setDeletedUsers(r.data.data || []);
          setRetentionDays(r.data.meta?.retentionDays ?? 30);
        })
        .catch((e) => {
          setTone("danger");
          setMsg(errMsg(e));
        })
        .finally(() => setLoading(false));
    } else {
      api
        .get("/notifications/failed-emails")
        .then((r) => setFailedEmails(r.data.data || []))
        .catch((e) => {
          setTone("danger");
          setMsg(errMsg(e));
        })
        .finally(() => setLoading(false));
    }
  }, [view]);

  useEffect(() => {
    load();
  }, [load]);

  const restoreUser = async (u) => {
    if (!confirm(`Restore ${u.name} (${u.email}) from the recycle bin?`)) return;
    try {
      const { data } = await api.post(`/users/${u._id}/restore`);
      setTone("success");
      setMsg(data.data?.message || `${u.name} restored.`);
      load();
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    }
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {SUB_TABS.map((t) => {
            const Icon = t.icon;
            const active = view === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setView(t.id)}
                className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-sidebar text-white border-sidebar"
                    : "bg-surface text-fg-secondary border-border hover:bg-surface-hover"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </div>
        <Button type="button" variant="outline" size="sm" onClick={load} loading={loading}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

      {view === "audit" &&
        (!loading && logs.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="h-5 w-5" />}
            title="No audit events yet"
            description="Security and attendance events will appear here automatically."
          />
        ) : (
          <>
          {/* Phone list rows */}
          <div className="flex flex-col gap-2.5 md:hidden">
            {logs.map((log) => (
              <div key={log._id} className="rounded-lg border border-border bg-surface-subtle p-3.5 flex flex-col gap-1.5">
                <div className="flex items-start justify-between gap-2">
                  <code className="rounded bg-surface-muted px-2 py-0.5 text-xs text-fg break-all">{log.action}</code>
                  <StatusBadge label={log.actorRole || "system"} tone="default" />
                </div>
                <div className="text-xs text-fg-secondary">
                  {log.entityType || "—"} {log.ip ? `· ${log.ip}` : ""}
                </div>
                <div className="text-[11px] text-fg-muted tabular-nums">
                  {log.createdAt ? new Date(log.createdAt).toLocaleString("en-IN") : "-"}
                </div>
              </div>
            ))}
          </div>
          {/* Laptop sticky-header table */}
          <div className="hidden md:block scroll rounded-lg border border-border">
            <table>
              <thead>
                <tr><th>Time</th><th>Action</th><th>Actor Role</th><th>Entity</th><th>IP</th></tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log._id}>
                    <td className="text-xs text-fg-muted whitespace-nowrap tabular-nums">
                      {log.createdAt ? new Date(log.createdAt).toLocaleString("en-IN") : "-"}
                    </td>
                    <td><code className="rounded bg-surface-muted px-2 py-0.5 text-xs text-fg">{log.action}</code></td>
                    <td><StatusBadge label={log.actorRole || "system"} tone="default" /></td>
                    <td className="text-fg-secondary">{log.entityType || "-"}</td>
                    <td className="text-xs text-fg-muted tabular-nums">{log.ip || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        ))}

      {view === "recycle" && (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-xs text-fg-muted">
            Soft-deleted users stay recoverable for <b>{retentionDays} days</b> (configurable in College Settings). Attendance history is never deleted.
          </p>
          {!loading && deletedUsers.length === 0 ? (
            <EmptyState
              icon={<Trash2 className="h-5 w-5" />}
              title="Recycle bin is empty"
              description="Deactivated or soft-deleted accounts will appear here so admins can restore them."
            />
          ) : (
            <div className="scroll rounded-lg border border-border">
              <table>
                <thead>
                  <tr><th>Name</th><th>Email</th><th>Role</th><th>Deleted</th><th>Days Left</th><th className="text-right">Action</th></tr>
                </thead>
                <tbody>
                  {deletedUsers.map((u) => (
                    <tr key={u._id}>
                      <td className="font-medium text-fg">{u.name}</td>
                      <td className="text-fg-secondary">{u.email}</td>
                      <td><StatusBadge label={u.role} tone="neutral" /></td>
                      <td className="text-xs text-fg-muted tabular-nums">
                        {u.deletedAt ? new Date(u.deletedAt).toLocaleDateString("en-IN") : "-"}
                      </td>
                      <td className="tabular-nums">
                        <StatusBadge label={`${u.daysRemaining}d`} tone={u.canRestore ? "warning" : "danger"} />
                      </td>
                      <td className="text-right">
                        <Button type="button" variant="outline" size="sm" disabled={!u.canRestore} onClick={() => restoreUser(u)}>
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Restore
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {view === "emails" &&
        (!loading && failedEmails.length === 0 ? (
          <EmptyState
            icon={<MailWarning className="h-5 w-5" />}
            title="No failed email deliveries"
            description="When SMTP is configured, any bounced or failed emails after retry will show up here."
          />
        ) : (
          <div className="scroll rounded-lg border border-border">
            <table>
              <thead>
                <tr><th>Time</th><th>Subject</th><th>Type</th><th>Error</th></tr>
              </thead>
              <tbody>
                {failedEmails.map((m) => (
                  <tr key={m._id}>
                    <td className="text-xs text-fg-muted whitespace-nowrap tabular-nums">
                      {m.createdAt ? new Date(m.createdAt).toLocaleString("en-IN") : "-"}
                    </td>
                    <td className="font-medium text-fg">{m.title}</td>
                    <td><StatusBadge label={m.type || "email"} tone="warning" /></td>
                    <td className="text-xs text-danger">{m.error || m.body}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </div>
  );
}
