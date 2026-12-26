import { useState } from "react";
import api from "../../api/axios";
import { BRANCHES, SEMESTERS, errMsg } from "../../utils/constants";
import { downloadFile } from "../../utils/download";

// 3 easy steps: template -> choose file (preview) -> confirm import
export default function ImportStudents({ onDone }) {
  const [defaults, setDefaults] = useState({ branch: "", batch: "", semester: "" });
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [fileKey, setFileKey] = useState(0);

  const send = async (dryRun) => {
    if (!file) return setMsg("Choose an Excel / CSV file first");
    setBusy(true);
    setMsg("");
    const fd = new FormData();
    fd.append("file", file);
    fd.append("dryRun", String(dryRun));
    Object.entries(defaults).forEach(([k, v]) => v && fd.append(k, v));
    try {
      const { data } = await api.post("/admin/students/bulk", fd);
      if (dryRun) setPreview(data);
      else {
        setMsg(`Done! ${data.created} students added.` + (data.invalid ? ` ${data.invalid} rows skipped.` : ""));
        setPreview(null);
        setFile(null);
        setFileKey((k) => k + 1);
        onDone();
      }
    } catch (e) {
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const setD = (k) => (e) => setDefaults({ ...defaults, [k]: e.target.value });

  return (
    <div className="panel">
      <h3>Add many students from Excel</h3>

      <p><b>Step 1.</b> Download the sample sheet and fill it (only name, email and roll no are needed if you set branch / batch / semester below).</p>
      <button className="btn-outline" onClick={() => downloadFile("/admin/students/template", {}, "students-template.xlsx")}>
        Download Excel template
      </button>

      <p><b>Step 2 (optional).</b> Apply to every row that has no value for it in the sheet:</p>
      <div className="row">
        <select value={defaults.branch} onChange={setD("branch")}>
          <option value="">Branch (from sheet)</option>
          {BRANCHES.map((b) => <option key={b}>{b}</option>)}
        </select>
        <input placeholder="Batch e.g. 2k25-29" value={defaults.batch} onChange={setD("batch")} />
        <select value={defaults.semester} onChange={setD("semester")}>
          <option value="">Semester (from sheet)</option>
          {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
        </select>
      </div>

      <p><b>Step 3.</b> Choose your file and check the preview before saving.</p>
      <div className="row">
        <input key={fileKey} type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { setFile(e.target.files[0]); setPreview(null); }} />
        <button disabled={busy || !file} onClick={() => send(true)}>Preview</button>
      </div>

      {msg && <p className="msg">{msg}</p>}

      {preview && (
        <div>
          <p>
            <b className="ok">{preview.valid} ready to import</b>
            {preview.invalid > 0 && <> | <b className="low">{preview.invalid} have problems (they will be skipped)</b></>}
            {" "}of {preview.total} rows
          </p>
          <div className="scroll" style={{ maxHeight: 320 }}>
            <table>
              <thead><tr><th>Row</th><th>Name</th><th>Roll</th><th>Email</th><th>Branch</th><th>Batch</th><th>Sem</th><th>Status</th></tr></thead>
              <tbody>
                {preview.rows.map((r) => (
                  <tr key={r.row} className={r.ok ? "" : "bad-row"}>
                    <td>{r.row}</td><td>{r.name}</td><td>{r.rollNo}</td><td>{r.email}</td><td>{r.branch}</td><td>{r.batch}</td><td>{r.semester}</td>
                    <td>{r.ok ? <span className="ok">OK</span> : <span className="low">{r.reason}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button disabled={busy || preview.valid === 0} onClick={() => send(false)}>
            {busy ? "Importing... please wait" : `Import ${preview.valid} students`}
          </button>
          <p className="muted">Default password of each student = roll no (they can change it after login).</p>
        </div>
      )}
    </div>
  );
}
