const cron = require("node-cron");
const User = require("../models/User");
const sendMail = require("../utils/sendMail");
const { getStudentSummary } = require("../utils/attendanceCalc");

const HTML_ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (v) => (v === null || v === undefined ? "" : String(v).replace(/[&<>"']/g, (c) => HTML_ESC[c]));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// range for a "YYYY-MM" month string (UTC-safe, avoids host timezone shifts)
function monthRange(ym) {
  const [y, m] = ym.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  const label = new Date(Date.UTC(y, m - 1, 15)).toLocaleString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
  return {
    from: `${y}-${mm}-01`,
    to: `${y}-${mm}-${String(lastDay).padStart(2, "0")}`,
    label,
  };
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
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  return monthRange(`${py}-${String(pm).padStart(2, "0")}`);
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
    <td style="border:1px solid #ddd;padding:6px">${escapeHtml(r.name)} (${escapeHtml(r.code)})</td>
    <td style="border:1px solid #ddd;padding:6px;text-align:center">${escapeHtml(r.held)}</td>
    <td style="border:1px solid #ddd;padding:6px;text-align:center">${escapeHtml(r.attended)}</td>
    <td style="border:1px solid #ddd;padding:6px;text-align:center;color:${r.held && r.percentage < 75 ? "#dc2626" : "#16a34a"};font-weight:bold">${escapeHtml(r.percentage)}%${r.held && r.percentage < 75 ? " (low)" : ""}</td>
  </tr>`
    )
    .join("")}
</table>`;

function buildHtml(student, monthly, semester, range, collegeName = "College Attendance", minPct = 75, semesterLabel = null) {
  const semText = semesterLabel !== null && semesterLabel !== undefined ? semesterLabel : student.semester;
  return `
<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto">
  <h2>${escapeHtml(collegeName)} — Attendance Report (${escapeHtml(range.label)})</h2>
  <p>Hi <b>${escapeHtml(student.name)}</b> (Roll No: ${escapeHtml(student.rollNo)}, ${escapeHtml(student.branch)} - Semester ${escapeHtml(semText)}),</p>
  <h3>This month</h3>
  ${table(monthly.rows)}
  <p><b>Overall this month: ${escapeHtml(monthly.overall.percentage)}%</b></p>
  <h3>Whole semester${semesterLabel !== null && semesterLabel !== undefined ? " (frozen snapshot)" : " so far"}</h3>
  ${table(semester.rows)}
  <p><b>Overall semester: ${escapeHtml(semester.overall.percentage)}%</b></p>
  <p style="color:#64748b;font-size:12px">Minimum ${escapeHtml(minPct)}% attendance is required in every subject.</p>
</div>`;
}

// D7 / CORE-12: Prefer frozen AttendanceSnapshot for closed/past semesters after student promotion
async function resolveSnapshotSummary(studentId, options = {}) {
  try {
    const mongoose = require("mongoose");
    const db = mongoose.connection?.db;
    if (!db) return null;
    const snapQuery = { studentId };
    if (options.academicSessionId) snapQuery.academicSessionId = options.academicSessionId;
    if (options.semesterNumber) snapQuery.semesterNumber = Number(options.semesterNumber);
    // If neither is specified, do not override live current semester unless explicitly requested
    if (!options.academicSessionId && !options.semesterNumber) return null;
    const snaps = await db.collection("attendancesnapshots").find(snapQuery).toArray();
    if (!snaps || snaps.length === 0) return null;
    let totalHeld = 0;
    let totalAtt = 0;
    const rows = snaps.map((s) => {
      totalHeld += Number(s.held || 0);
      totalAtt += Number(s.countedAttended || 0);
      return {
        name: s.offeringName || s.offeringCode || "Subject",
        code: s.offeringCode || "-",
        held: Number(s.held || 0),
        attended: Number(s.countedAttended || 0),
        percentage: Number(s.percentage || 0),
      };
    });
    return {
      semesterNumber: snaps[0].semesterNumber,
      rows,
      overall: {
        held: totalHeld,
        attended: totalAtt,
        percentage: totalHeld ? Math.round((totalAtt / totalHeld) * 1000) / 10 : 0,
      },
    };
  } catch {
    return null;
  }
}

async function sendMonthlyReports(range = prevMonthRange(), options = {}) {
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

  const filter = { role: "student", active: true, deletedAt: null };
  if (options && options.branch) {
    const safeBranch = String(options.branch).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.branch = new RegExp(`^${safeBranch}$`, "i");
  }
  const students = await User.find(filter);
  let sent = 0;
  let failed = 0;
  for (const s of students) {
    try {
      const monthly = await getStudentSummary(s, { from: range.from, to: range.to });
      const snapSummary = await resolveSnapshotSummary(s._id, options);
      const semester = snapSummary || (await getStudentSummary(s));
      const semLabel = snapSummary ? snapSummary.semesterNumber : null;
      await sendMail({
        to: s.email,
        subject: `${collegeName} — Attendance report (${range.label})`,
        html: buildHtml(s, monthly, semester, range, collegeName, minPct, semLabel),
      });
      sent++;
      await sleep(300); // small delay so we don't hit SMTP limits
    } catch (e) {
      failed++;
      console.error(`Report failed for user ${String(s._id)}:`, e.message);
    }
  }
  console.log(`Monthly report (${range.label}${options?.branch ? `, ${options.branch}` : ""}): sent=${sent} failed=${failed} total=${students.length}`);
  return { sent, failed, total: students.length, month: range.label, branch: options?.branch || null };
}

// runs 8:00 AM on the 1st of every month (India time)
function startMonthlyJob() {
  cron.schedule("0 8 1 * *", () => sendMonthlyReports().catch(console.error), { timezone: "Asia/Kolkata" });
  console.log("Monthly report job scheduled (1st of every month, 8:00 AM IST)");
}

module.exports = startMonthlyJob;
module.exports.sendMonthlyReports = sendMonthlyReports;
module.exports.monthRange = monthRange;
module.exports.prevMonthRange = prevMonthRange;
module.exports.resolveSnapshotSummary = resolveSnapshotSummary;
module.exports.buildHtml = buildHtml;
module.exports.escapeHtml = escapeHtml;
