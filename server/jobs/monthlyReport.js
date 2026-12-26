const cron = require("node-cron");
const User = require("../models/User");
const sendMail = require("../utils/sendMail");
const { getStudentSummary } = require("../utils/attendanceCalc");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fmt = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// range for a "YYYY-MM" month string
function monthRange(ym) {
  const [y, m] = ym.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const last = new Date(y, m, 0);
  return { from: fmt(first), to: fmt(last), label: first.toLocaleString("en-IN", { month: "long", year: "numeric" }) };
}

// Compute previous month in Asia/Kolkata regardless of server host timezone
function prevMonthRange(timezone = "Asia/Kolkata") {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === "year").value);
  const m = Number(parts.find((p) => p.type === "month").value);
  const prev = new Date(y, m - 2, 1);
  return monthRange(`${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`);
}

const table = (rows) => `
<table style="border-collapse:collapse;width:100%;font-size:14px">
  <tr style="background:#f1f5f9">
    <th style="border:1px solid #ddd;padding:6px;text-align:left">Subject</th>
    <th style="border:1px solid #ddd;padding:6px">Held</th>
    <th style="border:1px solid #ddd;padding:6px">Attended</th>
    <th style="border:1px solid #ddd;padding:6px">%</th>
  </tr>
  ${rows
    .map(
      (r) => `<tr>
    <td style="border:1px solid #ddd;padding:6px">${r.name} (${r.code})</td>
    <td style="border:1px solid #ddd;padding:6px;text-align:center">${r.held}</td>
    <td style="border:1px solid #ddd;padding:6px;text-align:center">${r.attended}</td>
    <td style="border:1px solid #ddd;padding:6px;text-align:center;color:${r.held && r.percentage < 75 ? "#dc2626" : "#16a34a"};font-weight:bold">${r.percentage}%${r.held && r.percentage < 75 ? " (low)" : ""}</td>
  </tr>`
    )
    .join("")}
</table>`;

function buildHtml(student, monthly, semester, range, collegeName = "College Attendance", minPct = 75) {
  return `
<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto">
  <h2>${collegeName} — Attendance Report (${range.label})</h2>
  <p>Hi <b>${student.name}</b> (Roll No: ${student.rollNo}, ${student.branch} - Semester ${student.semester}),</p>
  <h3>This month</h3>
  ${table(monthly.rows)}
  <p><b>Overall this month: ${monthly.overall.percentage}%</b></p>
  <h3>Whole semester so far</h3>
  ${table(semester.rows)}
  <p><b>Overall semester: ${semester.overall.percentage}%</b></p>
  <p style="color:#64748b;font-size:12px">Minimum ${minPct}% attendance is required in every subject.</p>
</div>`;
}

async function sendMonthlyReports(range = prevMonthRange()) {
  let collegeName = "College Attendance";
  let minPct = 75;
  try {
    const mongoose = require("mongoose");
    const col = await mongoose.connection.db.collection("colleges").findOne({ deletedAt: null });
    if (col) {
      collegeName = col.settings?.emailSenderName || col.name || collegeName;
      minPct = col.settings?.minAttendancePct || minPct;
    }
  } catch {
    // fallback to generic defaults if college doc unavailable
  }

  const students = await User.find({ role: "student", active: true });
  let sent = 0;
  let failed = 0;
  for (const s of students) {
    try {
      const monthly = await getStudentSummary(s, { from: range.from, to: range.to });
      const semester = await getStudentSummary(s);
      await sendMail({
        to: s.email,
        subject: `${collegeName} — Attendance report (${range.label})`,
        html: buildHtml(s, monthly, semester, range, collegeName, minPct),
      });
      sent++;
      await sleep(300); // small delay so we don't hit SMTP limits
    } catch (e) {
      failed++;
      console.error(`Report failed for ${s.email}:`, e.message);
    }
  }
  console.log(`Monthly report (${range.label}): sent=${sent} failed=${failed} total=${students.length}`);
  return { sent, failed, total: students.length, month: range.label };
}

// runs 8:00 AM on the 1st of every month (India time)
function startMonthlyJob() {
  cron.schedule("0 8 1 * *", () => sendMonthlyReports().catch(console.error), { timezone: "Asia/Kolkata" });
  console.log("Monthly report job scheduled (1st of every month, 8:00 AM IST)");
}

module.exports = startMonthlyJob;
module.exports.sendMonthlyReports = sendMonthlyReports;
module.exports.monthRange = monthRange;
