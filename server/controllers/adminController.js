const { buildXlsxFromAoA, buildXlsxFromObjects, readSpreadsheetBuffer } = require("../src/core/utils/excel");
const User = require("../models/User");
const Subject = require("../models/Subject");
const Timetable = require("../models/Timetable");
const Attendance = require("../models/Attendance");
const { getStudentSummary } = require("../utils/attendanceCalc");
const { sendMonthlyReports, monthRange } = require("../jobs/monthlyReport");

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pick = (obj, keys) => keys.reduce((o, k) => (obj[k] !== undefined && obj[k] !== "" ? { ...o, [k]: obj[k] } : o), {});

const collegeScope = (req) => (req?.user?.collegeId ? { collegeId: req.user.collegeId } : {});

const userFilter = (query, req) => {
  const { role, branch, batch, semester, q } = query;
  const f = { ...collegeScope(req), deletedAt: null };
  if (role) f.role = role;
  if (branch) f.branch = branch;
  if (batch) f.batch = batch;
  if (semester) f.semester = Number(semester);
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    f.$or = [{ name: rx }, { rollNo: rx }, { email: rx }];
  }
  return f;
};

const sendXlsx = async (res, sheetRows, sheetName, filename, isAoa = false) => {
  const buf = isAoa
    ? await buildXlsxFromAoA(sheetRows, sheetName)
    : await buildXlsxFromObjects(sheetRows, sheetName);
  res.setHeader("Content-Disposition", `attachment; filename="${String(filename).replace(/"/g, "")}"`);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.send(buf);
};

/* ---------- stats (dashboard) ---------- */
exports.stats = async (req, res, next) => {
  try {
    const scope = collegeScope(req);
    const [students, teachers, subjects, classes] = await Promise.all([
      User.countDocuments({ role: "student", active: true, ...scope }),
      User.countDocuments({ role: "teacher", active: true, ...scope }),
      Subject.countDocuments(),
      User.aggregate([
        { $match: { role: "student", active: true, ...scope } },
        { $group: { _id: { branch: "$branch", semester: "$semester" }, count: { $sum: 1 } } },
        { $sort: { "_id.branch": 1, "_id.semester": 1 } },
      ]),
    ]);
    res.json({
      students,
      teachers,
      subjects,
      classes: classes.map((c) => ({ branch: c._id.branch, semester: c._id.semester, count: c.count })),
    });
  } catch (e) {
    next(e);
  }
};

/* ---------- users (students / teachers) ---------- */
exports.listUsers = async (req, res, next) => {
  try {
    const users = await User.find(userFilter(req.query, req)).select("-password").sort({ semester: 1, rollNo: 1, name: 1 });
    res.json(users);
  } catch (e) {
    next(e);
  }
};

exports.createUser = async (req, res, next) => {
  try {
    const { role } = req.body;
    if (!["student", "teacher"].includes(role)) return res.status(400).json({ message: "Role must be student or teacher" });

    const data = pick(req.body, ["name", "email", "password", "role", "rollNo", "branch", "batch", "semester", "department"]);
    if (req.user?.collegeId) data.collegeId = req.user.collegeId;
    if (role === "student") {
      if (!data.rollNo || !data.branch || !data.batch || !data.semester)
        return res.status(400).json({ message: "Roll no, branch, batch and semester are required" });
      if (!data.password) data.password = String(data.rollNo); // default password = roll no
      data.semester = Number(data.semester);
    }
    if (role === "teacher" && !data.password) return res.status(400).json({ message: "Password is required for teacher" });

    const user = await User.create(data);
    const out = user.toObject();
    delete out.password;
    res.status(201).json(out);
  } catch (e) {
    next(e);
  }
};

/* ---------- Excel template / import / export ---------- */
exports.studentTemplate = async (req, res, next) => {
  try {
    await sendXlsx(
      res,
      [
        ["name", "email", "rollNo", "branch", "batch", "semester", "password"],
        ["Rahul Kumar", "rahul@example.com", "25ECE001", "ECE", "2k25-29", 1, ""],
        ["Priya Singh", "priya@example.com", "25ECE002", "ECE", "2k25-29", 1, ""],
      ],
      "Students",
      "students-template.xlsx",
      true
    );
  } catch (e) {
    next(e);
  }
};

exports.exportStudents = async (req, res, next) => {
  try {
    const users = await User.find(userFilter({ ...req.query, role: "student" }, req)).select("-password").sort({ semester: 1, rollNo: 1 });
    await sendXlsx(
      res,
      users.map((u) => ({ name: u.name, email: u.email, rollNo: u.rollNo, branch: u.branch, batch: u.batch, semester: u.semester })),
      "Students",
      "students.xlsx"
    );
  } catch (e) {
    next(e);
  }
};

const normKeys = (row) => {
  const o = {};
  Object.keys(row).forEach((k) => (o[k.toString().trim().toLowerCase().replace(/[\s_.]+/g, "")] = row[k]));
  return o;
};

/**
 * Excel/CSV import. Columns: name, email, rollNo, (branch, batch, semester), (password)
 * branch / batch / semester can be sent as form fields to apply to ALL rows missing them.
 * dryRun=true  -> only validate and return a preview (nothing saved)
 */
exports.bulkStudents = async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ message: "Upload an .xlsx or .csv file" });
    const dryRun = req.body.dryRun === "true";
    const defaults = { branch: req.body.branch, batch: req.body.batch, semester: req.body.semester };

    const rawRows = await readSpreadsheetBuffer(req.file.buffer, req.file.originalname);
    if (!rawRows.length) return res.status(400).json({ message: "The file has no rows" });
    if (rawRows.length > 2000) return res.status(400).json({ message: "Max 2000 rows per upload" });

    const list = rawRows.map((raw, i) => {
      const r = normKeys(raw);
      return {
        row: i + 2,
        name: String(r.name || "").trim(),
        email: String(r.email || "").trim().toLowerCase(),
        rollNo: String(r.rollno || r.roll || r.rollnumber || "").trim(),
        branch: String(r.branch || defaults.branch || "").trim(),
        batch: String(r.batch || defaults.batch || "").trim(),
        semester: Number(r.semester || defaults.semester),
        password: r.password ? String(r.password) : "",
      };
    });

    const emails = list.map((x) => x.email).filter(Boolean);
    const rolls = list.map((x) => x.rollNo).filter(Boolean);
    const existing = await User.find({ $or: [{ email: { $in: emails } }, { rollNo: { $in: rolls } }] }).select("email rollNo");
    const exEmail = new Set(existing.map((u) => u.email));
    const exRoll = new Set(existing.map((u) => u.rollNo).filter(Boolean));
    const seenE = new Set();
    const seenR = new Set();

    for (const x of list) {
      let reason = "";
      if (!x.name || !x.email || !x.rollNo) reason = "Name, email and roll no are required";
      else if (!x.branch || !x.batch) reason = "Branch / batch missing";
      else if (!Number.isInteger(x.semester) || x.semester < 1 || x.semester > 8) reason = "Semester must be 1 to 8";
      else if (!/^\S+@\S+\.\S+$/.test(x.email)) reason = "Invalid email";
      else if (exEmail.has(x.email)) reason = "Email already registered";
      else if (exRoll.has(x.rollNo)) reason = "Roll no already exists";
      else if (seenE.has(x.email)) reason = "Duplicate email in file";
      else if (seenR.has(x.rollNo)) reason = "Duplicate roll no in file";
      x.ok = !reason;
      x.reason = reason;
      seenE.add(x.email);
      seenR.add(x.rollNo);
    }

    let created = 0;
    if (!dryRun) {
      for (const x of list.filter((y) => y.ok)) {
        try {
          await User.create({
            ...collegeScope(req),
            name: x.name, email: x.email, rollNo: x.rollNo, branch: x.branch, batch: x.batch,
            semester: x.semester, password: x.password || x.rollNo, role: "student",
          });
          created++;
        } catch (err) {
          x.ok = false;
          x.reason = err.code === 11000 ? "Duplicate email or roll no" : err.message;
        }
      }
    }

    res.json({
      dryRun,
      total: list.length,
      valid: list.filter((x) => x.ok).length,
      invalid: list.filter((x) => !x.ok).length,
      created,
      rows: list.map(({ row, name, email, rollNo, branch, batch, semester, ok, reason }) => ({ row, name, email, rollNo, branch, batch, semester, ok, reason })),
    });
  } catch (e) {
    next(e);
  }
};

exports.updateUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user || user.role === "admin") return res.status(404).json({ message: "User not found" });
    Object.assign(user, pick(req.body, ["name", "email", "rollNo", "branch", "batch", "semester", "department", "active", "password"]));
    await user.save();
    const out = user.toObject();
    delete out.password;
    res.json(out);
  } catch (e) {
    next(e);
  }
};

exports.resetPassword = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user || user.role === "admin") return res.status(404).json({ message: "User not found" });
    let pass = req.body.password;
    if (!pass) {
      if (user.role !== "student") return res.status(400).json({ message: "Provide a new password" });
      pass = String(user.rollNo); // students: reset to roll no
    }
    user.password = pass;
    await user.save();
    res.json({ message: user.role === "student" && !req.body.password ? "Password reset to roll no" : "Password updated" });
  } catch (e) {
    next(e);
  }
};

exports.deleteUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user || user.role === "admin") return res.status(404).json({ message: "User not found" });
    if (user.role === "student") await Attendance.deleteMany({ student: user._id });
    if (user.role === "teacher") {
      await Subject.updateMany({ teacher: user._id }, { teacher: null });
      await Timetable.updateMany({ teacher: user._id }, { teacher: null });
    }
    await user.deleteOne();
    res.json({ message: "Deleted" });
  } catch (e) {
    next(e);
  }
};

/* ---------- bulk actions on selected students ---------- */
exports.bulkUpdateStudents = async (req, res, next) => {
  try {
    const { ids, semester } = req.body;
    const sem = Number(semester);
    if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ message: "Select students first" });
    if (!Number.isInteger(sem) || sem < 1 || sem > 8) return res.status(400).json({ message: "Semester must be 1 to 8" });
    const r = await User.updateMany({ _id: { $in: ids }, role: "student" }, { semester: sem });
    res.json({ message: `${r.modifiedCount} students moved to semester ${sem}` });
  } catch (e) {
    next(e);
  }
};

exports.bulkDeleteStudents = async (req, res, next) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ message: "Select students first" });
    const found = await User.find({ _id: { $in: ids }, role: "student" }).select("_id");
    const sid = found.map((s) => s._id);
    await Attendance.deleteMany({ student: { $in: sid } });
    await User.deleteMany({ _id: { $in: sid } });
    res.json({ message: `${sid.length} students deleted` });
  } catch (e) {
    next(e);
  }
};

/* ---------- subjects ---------- */
exports.listSubjects = async (req, res, next) => {
  try {
    const { branch, semester } = req.query;
    const f = {};
    if (branch) f.branch = branch;
    if (semester) f.semester = Number(semester);
    res.json(await Subject.find(f).populate("teacher", "name email").sort({ branch: 1, semester: 1, code: 1 }));
  } catch (e) {
    next(e);
  }
};

exports.createSubject = async (req, res, next) => {
  try {
    const data = pick(req.body, ["name", "code", "branch", "semester", "teacher"]);
    data.semester = Number(data.semester);
    res.status(201).json(await Subject.create(data));
  } catch (e) {
    next(e);
  }
};

exports.updateSubject = async (req, res, next) => {
  try {
    const s = await Subject.findById(req.params.id);
    if (!s) return res.status(404).json({ message: "Subject not found" });
    Object.assign(s, pick(req.body, ["name", "code", "branch", "semester", "teacher"]));
    if (req.body.teacher === "") s.teacher = null;
    await s.save();
    await Timetable.updateMany({ subject: s._id }, { teacher: s.teacher });
    res.json(s);
  } catch (e) {
    next(e);
  }
};

exports.deleteSubject = async (req, res, next) => {
  try {
    const s = await Subject.findById(req.params.id);
    if (!s) return res.status(404).json({ message: "Subject not found" });
    await Promise.all([Timetable.deleteMany({ subject: s._id }), Attendance.deleteMany({ subject: s._id })]);
    await s.deleteOne();
    res.json({ message: "Deleted" });
  } catch (e) {
    next(e);
  }
};

/* ---------- timetable ---------- */
exports.getTimetable = async (req, res, next) => {
  try {
    const { branch, semester } = req.query;
    if (!branch || !semester) return res.status(400).json({ message: "branch and semester are required" });
    res.json(
      await Timetable.find({ branch, semester: Number(semester) })
        .populate("subject", "name code")
        .populate("teacher", "name")
    );
  } catch (e) {
    next(e);
  }
};

exports.saveTimetableSlot = async (req, res, next) => {
  try {
    const { branch, semester, day, period, subject, startTime, endTime } = req.body;
    const sub = await Subject.findById(subject);
    if (!sub) return res.status(404).json({ message: "Subject not found" });
    if (sub.branch !== branch || sub.semester !== Number(semester))
      return res.status(400).json({ message: "Subject does not belong to this branch/semester" });

    const slot = await Timetable.findOneAndUpdate(
      { branch, semester: Number(semester), day, period: Number(period) },
      { branch, semester: Number(semester), day, period: Number(period), subject, teacher: sub.teacher, startTime, endTime },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.status(201).json(slot);
  } catch (e) {
    next(e);
  }
};

exports.deleteTimetableSlot = async (req, res, next) => {
  try {
    await Timetable.findByIdAndDelete(req.params.id);
    res.json({ message: "Deleted" });
  } catch (e) {
    next(e);
  }
};

/* ---------- semester promotion ---------- */
exports.promote = async (req, res, next) => {
  try {
    const { branch, batch } = req.body;
    if (!branch || !batch) return res.status(400).json({ message: "branch and batch are required" });
    const r = await User.updateMany({ role: "student", branch, batch, semester: { $lt: 8 } }, { $inc: { semester: 1 } });
    res.json({ message: `${r.modifiedCount} students moved to next semester` });
  } catch (e) {
    next(e);
  }
};

/* ---------- class-wise attendance report (branch + semester) ---------- */
async function buildClassReport(branch, semester, req) {
  const students = await User.find({ role: "student", active: true, branch, semester: Number(semester), ...collegeScope(req) }).sort({ rollNo: 1 });
  const subjects = await Subject.find({ branch, semester: Number(semester) }).sort({ code: 1 });
  const data = await Promise.all(
    students.map(async (s) => {
      const sum = await getStudentSummary(s);
      return { _id: s._id, name: s.name, rollNo: s.rollNo, overall: sum.overall.percentage, held: sum.overall.held, rows: sum.rows };
    })
  );
  return { subjects: subjects.map((s) => ({ _id: s._id, code: s.code, name: s.name })), students: data };
}

exports.classReport = async (req, res, next) => {
  try {
    const { branch, semester } = req.query;
    if (!branch || !semester) return res.status(400).json({ message: "branch and semester are required" });
    res.json(await buildClassReport(branch, semester, req));
  } catch (e) {
    next(e);
  }
};

exports.exportClassReport = async (req, res, next) => {
  try {
    const { branch, semester } = req.query;
    if (!branch || !semester) return res.status(400).json({ message: "branch and semester are required" });
    const rep = await buildClassReport(branch, semester, req);
    const rows = rep.students.map((st) => {
      const o = { Roll: st.rollNo, Name: st.name };
      st.rows.forEach((r) => (o[r.code] = r.held ? `${r.percentage}%` : "-"));
      o.Overall = st.held ? `${st.overall}%` : "-";
      return o;
    });
    await sendXlsx(res, rows, "Attendance", `attendance-${branch}-sem${semester}.xlsx`);
  } catch (e) {
    next(e);
  }
};

/* ---------- send monthly report now ---------- */
let reportInProgress = false;

exports.sendReportNow = async (req, res, next) => {
  try {
    if (reportInProgress) {
      return res.status(409).json({
        code: "CONFLICT",
        message: "A monthly report job is already running. Please wait until it finishes.",
      });
    }
    const { month } = req.body;
    const range = month ? monthRange(month) : undefined;
    reportInProgress = true;
    sendMonthlyReports(range)
      .catch(console.error)
      .finally(() => {
        reportInProgress = false;
      });
    res.json({ message: "Report sending started. Check server console for progress." });
  } catch (e) {
    reportInProgress = false;
    next(e);
  }
};
