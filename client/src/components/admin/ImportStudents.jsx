import { useCallback, useEffect, useState } from "react";
import { Download, FileSpreadsheet, History, Printer, RotateCcw, Upload } from "lucide-react";
import api from "../../api/axios";
import { SEMESTERS, errMsg } from "../../utils/constants";
import { downloadFile } from "../../utils/download";
import { Button } from "../ui/Button";
import { FormField, Input, Select } from "../ui/Input";
import { Alert } from "../ui/Alert";
import { FileDropzone } from "../ui/FileDropzone";
import { StatusBadge } from "../ui/primitives";

// 3 easy steps: template -> choose file (preview) -> confirm import
export default function ImportStudents({ deptCode, onDone }) {
  const [defaults, setDefaults] = useState({ batch: "", semester: "" });
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");
  const [fileKey, setFileKey] = useState(0);
  const [issuedCodes, setIssuedCodes] = useState([]);
  const [batches, setBatches] = useState([]);

  const loadHistory = useCallback(() => {
    api
      .get("/imports")
      .then((r) => setBatches((r.data?.data || []).filter((b) => b.type === "students").slice(0, 10)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const rollbackBatch = async (id) => {
    if (!confirm("Roll back this import batch? All users created in this batch will be soft-deleted.")) return;
    try {
      const { data } = await api.post(`/imports/${id}/rollback`);
      setTone("success");
      setMsg(data.data?.message || "Import batch rolled back.");
      loadHistory();
      onDone();
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    }
  };

  const send = async (dryRun) => {
    if (!file) {
      setTone("warning");
      setMsg("Choose an Excel (.xlsx / .xls) or CSV file first.");
      return;
    }
    setBusy(true);
    setMsg("");
    const fd = new FormData();
    fd.append("file", file);
    fd.append("dryRun", String(dryRun));
    if (deptCode) fd.append("branch", deptCode);
    Object.entries(defaults).forEach(([k, v]) => v && fd.append(k, v));
    try {
      const { data } = await api.post("/campus/admin/students/bulk", fd);
      if (dryRun) {
        setPreview(data);
      } else {
        setTone("success");
        if (data.activationCodes?.length) {
          setMsg(
            `Imported ${data.created} students. ${data.activationCodes.length} one-time activation codes issued — save or print them below.`
          );
          setIssuedCodes(data.activationCodes);
        } else {
          setMsg(`Done! ${data.created} students added${data.invalid ? ` (${data.invalid} skipped)` : ""}.`);
        }
        setPreview(null);
        setFile(null);
        setFileKey((k) => k + 1);
        onDone();
      }
    } catch (e) {
      setTone("danger");
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-primary" aria-hidden="true" />
            Bulk import {deptCode ? `${deptCode} ` : ""}students from Excel
          </h3>
          <p className="m-0 mt-1 text-sm text-fg-muted">
            Students get one-time activation codes (never predictable roll-number passwords).
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => downloadFile("/campus/admin/students/template", {}, "students-template.xlsx")}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Download Excel template
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-lg border border-border bg-surface-subtle p-4">
        <FormField label="Default Batch (optional)" htmlFor="imp-stu-batch" hint="Applied if a row leaves batch blank">
          <Input
            id="imp-stu-batch"
            placeholder="e.g. 2k25-29"
            value={defaults.batch}
            onChange={(e) => setDefaults({ ...defaults, batch: e.target.value })}
          />
        </FormField>
        <FormField label="Default Semester (optional)" htmlFor="imp-stu-sem" hint="Applied if a row leaves semester blank">
          <Select
            id="imp-stu-sem"
            value={defaults.semester}
            onChange={(e) => setDefaults({ ...defaults, semester: e.target.value })}
          >
            <option value="">Use value from sheet</option>
            {SEMESTERS.map((s) => (
              <option key={s} value={s}>Semester {s}</option>
            ))}
          </Select>
        </FormField>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end gap-3">
        <div className="flex-1 min-w-0">
          <FileDropzone
            key={fileKey}
            accept=".xlsx,.xls,.csv"
            maxSizeMb={5}
            label="Drop student Excel/CSV file here, or click to browse"
            file={file}
            onFileChange={(f) => {
              setFile(f);
              setPreview(null);
              setMsg("");
            }}
          />
        </div>
        <Button type="button" onClick={() => send(true)} loading={busy && !preview} disabled={busy || !file} className="min-h-[44px]">
          <Upload className="h-4 w-4" aria-hidden="true" />
          Preview file
        </Button>
      </div>

      {msg && <Alert tone={tone}>{msg}</Alert>}

      {preview && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="flex items-center gap-2 flex-wrap">
              <StatusBadge label={`${preview.valid} ready`} tone="success" />
              {preview.invalid > 0 && <StatusBadge label={`${preview.invalid} skipped`} tone="danger" />}
              <span className="text-fg-muted">of {preview.total} rows</span>
            </div>
            <Button type="button" onClick={() => send(false)} loading={busy} disabled={busy || preview.valid === 0}>
              Import {preview.valid} students
            </Button>
          </div>
          <div className="scroll rounded-lg border border-border" style={{ maxHeight: 340 }}>
            <table>
              <thead>
                <tr>
                  <th>Row</th><th>Name</th><th>Roll</th><th>Email</th><th>Branch</th><th>Batch</th><th>Sem</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((r) => (
                  <tr key={r.row} className={r.ok ? "" : "bad-row"}>
                    <td className="tabular-nums">{r.row}</td>
                    <td className="font-medium text-fg">{r.name}</td>
                    <td className="tabular-nums">{r.rollNo}</td>
                    <td>{r.email}</td>
                    <td>{r.branch}</td>
                    <td>{r.batch}</td>
                    <td className="tabular-nums">{r.semester}</td>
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
              One-time Activation Codes (save or print now — shown once)
            </h4>
            <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print sheet
            </Button>
          </div>
          <div className="scroll rounded-lg border border-border bg-surface" style={{ maxHeight: 280 }}>
            <table>
              <thead>
                <tr><th>Roll</th><th>Name</th><th>Email</th><th>Activation Code</th></tr>
              </thead>
              <tbody>
                {issuedCodes.map((c) => (
                  <tr key={c.email}>
                    <td className="tabular-nums">{c.rollNo}</td>
                    <td className="font-medium text-fg">{c.name}</td>
                    <td>{c.email}</td>
                    <td><code className="rounded bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">{c.code}</code></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {batches.length > 0 && (
        <div className="rounded-lg border border-border bg-surface-subtle p-4 flex flex-col gap-3">
          <h4 className="m-0 text-sm font-semibold text-fg flex items-center gap-2">
            <History className="h-4 w-4 text-primary" aria-hidden="true" />
            Recent v2 Import Batches (Progress, Error CSV &amp; Rollback)
          </h4>
          <div className="scroll rounded-lg border border-border bg-surface">
            <table>
              <thead>
                <tr><th>File</th><th>Status</th><th>Counts</th><th>Progress</th><th className="text-right">Actions</th></tr>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b._id}>
                    <td className="font-medium text-fg">{b.fileName}</td>
                    <td><StatusBadge label={b.status} tone={b.status === "completed" ? "success" : b.status === "rolled_back" ? "warning" : "neutral"} /></td>
                    <td className="tabular-nums text-xs">{b.counts?.created ?? 0} created / {b.counts?.failed ?? 0} failed</td>
                    <td className="tabular-nums text-xs">{b.progress?.total ? `${b.progress.processed}/${b.progress.total}` : "-"}</td>
                    <td>
                      <div className="flex justify-end gap-1.5">
                        {(b.counts?.failed ?? 0) > 0 && (
                          <Button type="button" variant="outline" size="sm" onClick={() => downloadFile(`/imports/${b._id}/errors.csv`, {}, `import-errors-${b._id}.csv`).catch((e) => setMsg(errMsg(e)))}>
                            Error CSV
                          </Button>
                        )}
                        {b.status === "completed" && (
                          <Button type="button" variant="danger" size="sm" onClick={() => rollbackBatch(b._id)}>
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Rollback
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
