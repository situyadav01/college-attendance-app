import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Plus } from "lucide-react";
import api from "../../api/axios";
import TimetableGrid from "../TimetableGrid";
import { SEMESTERS, DAYS, PERIODS, errMsg } from "../../utils/constants";
import { Button } from "../ui/Button";
import { FormField, Input, Select } from "../ui/Input";
import { Alert } from "../ui/Alert";

export default function TimetableTab({ deptCode = "", readOnly = false }) {
  const [cls, setCls] = useState({ branch: deptCode || "CSE", semester: 1 });
  const [entries, setEntries] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [form, setForm] = useState({ day: "Mon", period: 1, subject: "", startTime: "10:00", endTime: "10:50" });
  const [msg, setMsg] = useState("");
  const [tone, setTone] = useState("info");
  const [busy, setBusy] = useState(false);

  const branch = deptCode || cls.branch;

  const load = useCallback(() => {
    const params = { branch, semester: cls.semester };
    api
      .get("/campus/admin/timetable", { params })
      .then((r) => setEntries(r.data.map((e) => ({ ...e, branch, semester: cls.semester }))))
      .catch((err) => {
        setTone("danger");
        setMsg(errMsg(err));
      });
    api
      .get("/campus/admin/subjects", { params })
      .then((r) => setSubjects(r.data || []))
      .catch((err) => {
        setTone("danger");
        setMsg(errMsg(err));
      });
  }, [branch, cls.semester]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (e) => {
    e.preventDefault();
    setMsg("");
    if (!form.subject) {
      setTone("warning");
      setMsg("Please choose a subject first.");
      return;
    }
    setBusy(true);
    try {
      await api.post("/campus/admin/timetable", {
        branch,
        semester: cls.semester,
        ...form,
        period: Number(form.period),
      });
      setTone("success");
      setMsg("Timetable slot saved.");
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const removeSlot = async (entry) => {
    if (readOnly) return;
    if (!confirm(`Remove ${entry.subject?.code} from ${entry.day} period ${entry.period}?`)) return;
    try {
      await api.delete(`/campus/admin/timetable/${entry._id}`);
      setTone("success");
      setMsg("Slot removed.");
      load();
    } catch (err) {
      setTone("danger");
      setMsg(errMsg(err));
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="m-0 text-base font-semibold text-fg flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" />
              {branch} Timetable
            </h3>
            <p className="m-0 mt-1 text-sm text-fg-muted">
              {readOnly ? "View-only schedule." : "Assign subjects to day and period slots. Click any filled slot to remove it."}
            </p>
          </div>
          <div className="w-44">
            <Select
              aria-label="Select semester"
              value={cls.semester}
              onChange={(e) => {
                setCls({ ...cls, semester: Number(e.target.value) });
                setForm((f) => ({ ...f, subject: "" }));
              }}
            >
              {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
            </Select>
          </div>
        </div>

        {!readOnly && (
          <form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5 rounded-lg border border-border bg-surface-subtle p-4 items-end">
            <FormField label="Day" htmlFor="tt-day" className="lg:col-span-3 min-w-0">
              <Select id="tt-day" value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })}>
                {DAYS.map((d) => <option key={d}>{d}</option>)}
              </Select>
            </FormField>
            <FormField label="Period" htmlFor="tt-period" className="lg:col-span-3 min-w-0">
              <Select id="tt-period" value={form.period} onChange={(e) => setForm({ ...form, period: Number(e.target.value) })}>
                {PERIODS.map((p) => <option key={p} value={p}>Period {p}</option>)}
              </Select>
            </FormField>
            <FormField
              label="Subject"
              htmlFor="tt-sub"
              className="sm:col-span-2 lg:col-span-6 min-w-0"
              hint={
                subjects.length === 0
                  ? `No subjects found for ${branch} Semester ${cls.semester}. Add them in the Subjects tab first, or change the semester above.`
                  : undefined
              }
            >
              <Select id="tt-sub" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}>
                <option value="">
                  {subjects.length === 0 ? `No subjects for ${branch} Sem ${cls.semester}` : "Select subject"}
                </option>
                {subjects.map((s) => <option key={s._id} value={s._id}>{s.code} — {s.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Start time" htmlFor="tt-start" className="lg:col-span-4 min-w-0">
              <Input id="tt-start" type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
            </FormField>
            <FormField label="End time" htmlFor="tt-end" className="lg:col-span-4 min-w-0">
              <Input id="tt-end" type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
            </FormField>
            <div className="sm:col-span-2 lg:col-span-4 flex items-end justify-end">
              <Button type="submit" loading={busy} fullWidth>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Save slot
              </Button>
            </div>
          </form>
        )}

        {msg && <Alert tone={tone} onDismiss={() => setMsg("")}>{msg}</Alert>}

        <TimetableGrid entries={entries} onCellClick={readOnly ? undefined : removeSlot} />
      </div>
    </div>
  );
}
