const Subject = require("../models/Subject");
const Timetable = require("../models/Timetable");
const Attendance = require("../models/Attendance");
const User = require("../models/User");
const { pct } = require("../utils/attendanceCalc");

// returns subject only if it belongs to the logged-in teacher
async function ownSubject(req, id) {
  const s = await Subject.findById(id);
  if (!s || String(s.teacher) !== String(req.user._id)) return null;
  return s;
}

const classStudents = (s) =>
  User.find({ role: "student", active: true, branch: s.branch, semester: s.semester })
    .select("name rollNo")
    .sort({ rollNo: 1 });

exports.mySubjects = async (req, res, next) => {
  try {
    res.json(await Subject.find({ teacher: req.user._id }).sort({ semester: 1, code: 1 }));
  } catch (e) {
    next(e);
  }
};

exports.myTimetable = async (req, res, next) => {
  try {
    res.json(await Timetable.find({ teacher: req.user._id }).populate("subject", "name code"));
  } catch (e) {
    next(e);
  }
};

exports.subjectStudents = async (req, res, next) => {
  try {
    const s = await ownSubject(req, req.params.id);
    if (!s) return res.status(403).json({ message: "This subject is not assigned to you" });
    res.json(await classStudents(s));
  } catch (e) {
    next(e);
  }
};

// existing attendance for a subject+date+period (to edit already-marked class)
exports.getAttendance = async (req, res, next) => {
  try {
    const { subjectId, date, period } = req.query;
    const s = await ownSubject(req, subjectId);
    if (!s) return res.status(403).json({ message: "This subject is not assigned to you" });
    res.json(await Attendance.find({ subject: s._id, date, period: Number(period) }).select("student status"));
  } catch (e) {
    next(e);
  }
};

// body: { subjectId, date: "YYYY-MM-DD", period: 1, records: [{ studentId, status }] }
exports.markAttendance = async (req, res, next) => {
  try {
    const { subjectId, date, period, records } = req.body;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return res.status(400).json({ message: "Invalid date" });
    if (!period || !Array.isArray(records) || !records.length) return res.status(400).json({ message: "period and records are required" });

    const s = await ownSubject(req, subjectId);
    if (!s) return res.status(403).json({ message: "This subject is not assigned to you" });

    const valid = new Set((await classStudents(s)).map((x) => String(x._id)));
    const ops = records
      .filter((r) => valid.has(String(r.studentId)) && ["present", "absent"].includes(r.status))
      .map((r) => ({
        updateOne: {
          filter: { subject: s._id, student: r.studentId, date, period: Number(period) },
          update: { $set: { status: r.status, markedBy: req.user._id } },
          upsert: true,
        },
      }));
    if (!ops.length) return res.status(400).json({ message: "No valid student records" });

    await Attendance.bulkWrite(ops);
    res.json({ message: `Attendance saved for ${ops.length} students` });
  } catch (e) {
    next(e);
  }
};

// semester-wise report of one subject: each student's held / attended / %
exports.subjectReport = async (req, res, next) => {
  try {
    const s = await ownSubject(req, req.params.id);
    if (!s) return res.status(403).json({ message: "This subject is not assigned to you" });

    const [students, agg, classes] = await Promise.all([
      classStudents(s),
      Attendance.aggregate([
        { $match: { subject: s._id } },
        { $group: { _id: "$student", held: { $sum: 1 }, attended: { $sum: { $cond: [{ $eq: ["$status", "present"] }, 1, 0] } } } },
      ]),
      Attendance.aggregate([{ $match: { subject: s._id } }, { $group: { _id: { d: "$date", p: "$period" } } }]),
    ]);
    const map = new Map(agg.map((a) => [String(a._id), a]));
    res.json({
      subject: { _id: s._id, name: s.name, code: s.code, branch: s.branch, semester: s.semester },
      classesTaken: classes.length,
      students: students.map((st) => {
        const a = map.get(String(st._id)) || { held: 0, attended: 0 };
        return { _id: st._id, name: st.name, rollNo: st.rollNo, held: a.held, attended: a.attended, percentage: pct(a.attended, a.held) };
      }),
    });
  } catch (e) {
    next(e);
  }
};

// today's classes for the logged-in teacher (client sends its local date)
exports.todayClasses = async (req, res, next) => {
  try {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || "") ? req.query.date : null;
    if (!date) return res.status(400).json({ message: "date (YYYY-MM-DD) is required" });
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(date + "T00:00:00Z").getUTCDay()];
    const entries = await Timetable.find({ teacher: req.user._id, day }).populate("subject", "name code").sort({ period: 1 });
    const classes = await Promise.all(
      entries.map(async (e) => {
        const n = await Attendance.countDocuments({ subject: e.subject._id, date, period: e.period });
        return { ...e.toObject(), marked: n > 0 };
      })
    );
    res.json({ date, day, classes });
  } catch (e) {
    next(e);
  }
};
