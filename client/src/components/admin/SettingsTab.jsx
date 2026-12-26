import { useState } from "react";
import api from "../../api/axios";
import { BRANCHES, errMsg } from "../../utils/constants";

export default function SettingsTab() {
  const [promo, setPromo] = useState({ branch: BRANCHES[0], batch: "" });
  const [month, setMonth] = useState("");
  const [msg, setMsg] = useState("");

  const promote = async (e) => {
    e.preventDefault();
    if (!confirm(`Move all ${promo.branch} students of batch ${promo.batch} to the next semester?`)) return;
    try {
      setMsg((await api.post("/admin/promote", promo)).data.message);
    } catch (err) { setMsg(errMsg(err)); }
  };

  const sendReport = async () => {
    if (!confirm("Send attendance report emails to ALL students now?")) return;
    try {
      setMsg((await api.post("/admin/send-report", { month: month || undefined })).data.message);
    } catch (err) { setMsg(errMsg(err)); }
  };

  return (
    <div>
      <h3>Promote batch to next semester</h3>
      <form className="row" onSubmit={promote}>
        <select value={promo.branch} onChange={(e) => setPromo({ ...promo, branch: e.target.value })}>{BRANCHES.map((b) => <option key={b}>{b}</option>)}</select>
        <input placeholder="Batch (2k25-29)" required value={promo.batch} onChange={(e) => setPromo({ ...promo, batch: e.target.value })} />
        <button>Promote</button>
      </form>

      <h3>Send monthly attendance report (email)</h3>
      <p className="muted">Runs automatically on the 1st of every month (8 AM). Use this to send manually. Leave month empty for last month.</p>
      <div className="row">
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <button onClick={sendReport}>Send now</button>
      </div>
      {msg && <p className="msg">{msg}</p>}
    </div>
  );
}
