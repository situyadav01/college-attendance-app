import { useState } from "react";
import { ArrowUpCircle } from "lucide-react";
import api from "../../api/axios";
import { BRANCHES, errMsg } from "../../utils/constants";
import { CollegeSettingsPanel } from "./CollegeSettingsPanel";
import { RolloverAndYearPanel } from "../lifecycle/LifecyclePanels";
import { Button } from "../ui/Button";
import { FormField, Input, Select } from "../ui/Input";
import { Alert } from "../ui/Alert";

export default function SettingsTab() {
  const [subView, setSubView] = useState("settings");
  const [promo, setPromo] = useState({ branch: BRANCHES[0], batch: "" });
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");
  const [busy, setBusy] = useState(false);

  const promote = async (e) => {
    e.preventDefault();
    if (!confirm(`Move all ${promo.branch} students of batch ${promo.batch} to the next semester?`)) return;
    setBusy(true);
    setMsg("");
    try {
      const { data } = await api.post("/campus/admin/promote", promo);
      setTone("success");
      setMsg(data.message);
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2">
        {[
          ["settings", "College Settings"],
          ["lifecycle", "Rollover & Academic Year"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubView(id)}
            className={`min-h-[40px] rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${subView === id ? "bg-sidebar text-white border-sidebar" : "bg-surface text-fg-secondary border-border hover:bg-surface-hover"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {subView === "lifecycle" ? (
        <RolloverAndYearPanel />
      ) : (
        <>
          <CollegeSettingsPanel showStaffCreate={false} />
          {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}
          <form onSubmit={promote} className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
            <div>
              <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
                <ArrowUpCircle className="h-4 w-4 text-primary" aria-hidden="true" />
                Quick Promote Batch (legacy records)
              </h3>
              <p className="m-0 mt-1 text-sm text-fg-muted">
                Use &quot;Rollover &amp; Academic Year&quot; above for preview, detained exceptions, offering copy, and undo.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
              <FormField label="Branch" htmlFor="promo-branch">
                <Select id="promo-branch" value={promo.branch} onChange={(e) => setPromo({ ...promo, branch: e.target.value })}>
                  {BRANCHES.map((b) => <option key={b}>{b}</option>)}
                </Select>
              </FormField>
              <FormField label="Batch" htmlFor="promo-batch" required>
                <Input id="promo-batch" placeholder="e.g. 2k25-29" required value={promo.batch} onChange={(e) => setPromo({ ...promo, batch: e.target.value })} />
              </FormField>
              <Button type="submit" loading={busy}>Promote batch</Button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
