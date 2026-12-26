const Subject = require("../models/Subject");
const Attendance = require("../models/Attendance");

const pct = (attended, held) => (held === 0 ? 0 : Math.round((attended / held) * 10000) / 100);

/**
 * Subject-wise attendance for ONE student (current branch + semester subjects).
 * range = { from: "YYYY-MM-DD", to: "YYYY-MM-DD" } (optional, e.g. for a month)
 */
async function getStudentSummary(student, range = {}) {
  const subjects = await Subject.find({ branch: student.branch, semester: student.semester })
    .populate("teacher", "name")
    .sort({ code: 1 });

  const match = { student: student._id };
  if (range.from || range.to) {
    match.date = {};
    if (range.from) match.date.$gte = range.from;
    if (range.to) match.date.$lte = range.to;
  }

  const agg = await Attendance.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$subject",
        held: { $sum: 1 },
        attended: { $sum: { $cond: [{ $eq: ["$status", "present"] }, 1, 0] } },
      },
    },
  ]);
  const map = new Map(agg.map((a) => [String(a._id), a]));

  const rows = subjects.map((s) => {
    const a = map.get(String(s._id)) || { held: 0, attended: 0 };
    return {
      subjectId: s._id,
      name: s.name,
      code: s.code,
      teacher: s.teacher ? s.teacher.name : "-",
      held: a.held,
      attended: a.attended,
      percentage: pct(a.attended, a.held),
    };
  });

  const held = rows.reduce((x, r) => x + r.held, 0);
  const attended = rows.reduce((x, r) => x + r.attended, 0);
  return { rows, overall: { held, attended, percentage: pct(attended, held) } };
}

module.exports = { getStudentSummary, pct };
