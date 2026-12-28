import { useCallback, useEffect, useState } from "react";
import { Download, FileSpreadsheet, Printer, Upload } from "lucide-react";
import api from "../../api/axios";
import { errMsg } from "../../utils/constants";
import { downloadFile } from "../../utils/download";
import { Button } from "../ui/Button";
import { FormField } from "../ui/Input";
import { Alert } from "../ui/Alert";
import { StatusBadge } from "../ui/primitives";

export default function ImportTeachers({ onDone }) {
  const [file, setFile] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [preview, setPreview] = useState(null);
  const [lastBatchId, setLastBatchId] = useState("");
  const [issuedCodes, setIssuedCodes] = useState([]);
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");

  const loadHistory = useCallback(async () => {
    try {
      const { data } = await api.get("/imports");
      setHistory(data.data || []);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleDownloadTemplate = async () => {
    setMsg("");
    try {
      await downloadFile("/imports/templates/teachers", { format: "xlsx" }, "teachers-template.xlsx");
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    }
  };

  const handlePreview = async () => {
    if (!file) {
      setTone("warning");
      setMsg("Choose an Excel (.xlsx / .xls) or CSV file first.");
      return;
    }
    setBusy(true);
    setMsg("");
    setIssuedCodes([]);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("type", "teachers");
    try {
      const { data } = await api.post("/imports/preview", fd);
      const res = data.data || {};
      if (res.duplicate) {
        setPreview(null);
        setTone("warning");
        setMsg(res.message || "This exact file was already imported.");
        return;
      }
      setPreview(res);
      setTone("info");
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!preview?.batchId) return;
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.post(`/imports/${preview.batchId}/commit`);
      const counts = data.data?.counts || {};
      const codes = data.activationCodes || [];
      setLastBatchId(preview.batchId);
      setIssuedCodes(codes);
      setPreview(null);
      setFile(null);
      setFileKey((k) => k + 1);
      setTone("success");
      setMsg(
        `Done! ${counts.created || 0} teachers added${
          counts.skipped ? `, ${counts.skipped} skipped` : ""
        }. Share or print the one-time activation codes below.`
      );
      loadHistory();
      if (onDone) onDone();
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const downloadErrors = async (batchId) => {
    try {
      await downloadFile(`/imports/${batchId}/errors.csv`, {}, `teacher-import-errors-${batchId}.csv`);
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    }
  };

  const downloadActivationSheet = async (batchId) => {
    try {
      await downloadFile(
        `/imports/${batchId}/activation-sheet.xlsx`,
        {},
        `teacher-activation-codes-${batchId}.xlsx`
      );
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-primary" aria-hidden="true" />
              Import department teachers from Excel
            </h3>
            <p className="m-0 mt-1 text-sm text-fg-muted">
              No passwords in Excel — each imported teacher gets a one-time activation code to set their own password.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleDownloadTemplate}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Download Excel template
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1 min-w-0">
            <FormField
              label="Teacher Excel / CSV File"
              htmlFor="imp-tch-file"
              hint="Columns: name, email, department (optional — defaults to your department)"
            >
              <input
                id="imp-tch-file"
                key={fileKey}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="block w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg file:mr-3 file:rounded-md file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary hover:file:opacity-90"
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setPreview(null);
                  setMsg("");
                }}
              />
            </FormField>
          </div>
          <Button type="button" onClick={handlePreview} loading={busy && !preview} disabled={busy || !file}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            Preview file
          </Button>
        </div>

        {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

        {preview && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2 flex-wrap">
                <StatusBadge label={`${preview.counts?.valid || 0} ready`} tone="success" />
                {(preview.counts?.skipped || 0) > 0 && (
                  <StatusBadge label={`${preview.counts.skipped} skipped`} tone="danger" />
                )}
                <span className="text-fg-muted">of {preview.counts?.total || 0} rows</span>
              </div>
              <div className="flex gap-2">
                {(preview.counts?.skipped || 0) > 0 && (
                  <Button type="button" variant="outline" size="sm" onClick={() => downloadErrors(preview.batchId)}>
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Error CSV
                  </Button>
                )}
                <Button
                  type="button"
                  onClick={handleCommit}
                  loading={busy}
                  disabled={busy || !(preview.counts?.valid > 0)}
                >
                  Import {preview.counts?.valid || 0} teachers
                </Button>
              </div>
            </div>

            <div className="scroll rounded-lg border border-border" style={{ maxHeight: 320 }}>
              <table>
                <thead>
                  <tr>
                    <th>Row</th><th>Name</th><th>Email</th><th>Department</th><th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(preview.previewRows || []).map((r) => (
                    <tr key={`${r.row}-${r.email}`} className={r.ok ? "" : "bad-row"}>
                      <td className="tabular-nums">{r.row}</td>
                      <td className="font-medium text-fg">{r.name}</td>
                      <td>{r.email}</td>
                      <td>{r.department}</td>
                      <td>
                        {r.ok ? (
                          <StatusBadge label="OK" tone="success" />
                        ) : (
                          <StatusBadge label={r.reason} tone="danger" />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {issuedCodes.length > 0 && (
          <div className="rounded-lg border border-border bg-surface-subtle p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="m-0 text-sm font-semibold text-fg">
                One-time Activation Codes (save or print now)
              </h4>
              <div className="flex flex-wrap gap-2">
                {lastBatchId && (
                  <Button type="button" variant="outline" size="sm" onClick={() => downloadActivationSheet(lastBatchId)}>
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Re-issue Excel sheet
                  </Button>
                )}
                <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  Print sheet
                </Button>
              </div>
            </div>
            <div className="scroll rounded-lg border border-border bg-surface" style={{ maxHeight: 260 }}>
              <table>
                <thead>
                  <tr><th>Name</th><th>Email</th><th>Department</th><th>Activation Code</th></tr>
                </thead>
                <tbody>
                  {issuedCodes.map((c) => (
                    <tr key={c.email}>
                      <td className="font-medium text-fg">{c.name}</td>
                      <td>{c.email}</td>
                      <td>{c.department}</td>
                      <td><code className="rounded bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">{c.code}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {history.length > 0 && (
        <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-3">
          <h3 className="m-0 text-base font-semibold text-fg">Department teacher import history</h3>
          <div className="scroll rounded-lg border border-border">
            <table>
              <thead>
                <tr><th>File</th><th>Status</th><th>Total</th><th>Created</th><th>Skipped</th><th className="text-right">Actions</th></tr>
              </thead>
              <tbody>
                {history.map((b) => (
                  <tr key={b._id}>
                    <td className="font-medium text-fg">{b.fileName}</td>
                    <td>
                      <StatusBadge
                        label={b.status}
                        tone={b.status === "completed" ? "success" : b.status === "preview" ? "warning" : "neutral"}
                      />
                    </td>
                    <td className="tabular-nums">{b.counts?.total ?? 0}</td>
                    <td className="tabular-nums">{b.counts?.created ?? 0}</td>
                    <td className="tabular-nums">{b.counts?.skipped ?? 0}</td>
                    <td>
                      <div className="flex justify-end flex-wrap gap-2">
                        {(b.counts?.failed || b.counts?.skipped || 0) > 0 && (
                          <Button type="button" variant="outline" size="sm" onClick={() => downloadErrors(b._id)}>
                            Errors CSV
                          </Button>
                        )}
                        {b.status === "completed" && (
                          <Button type="button" variant="outline" size="sm" onClick={() => downloadActivationSheet(b._id)}>
                            Activation sheet
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
