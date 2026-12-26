const Timetable = require("../models/Timetable");
const { getStudentSummary } = require("../utils/attendanceCalc");
const { monthRange } = require("../jobs/monthlyReport");

exports.myTimetable = async (req, res, next) => {
  try {
    const { branch, semester } = req.user;
    res.json(
      await Timetable.find({ branch, semester }).populate("subject", "name code").populate("teacher", "name")
    );
  } catch (e) {
    next(e);
  }
};

// ?month=YYYY-MM is optional (default = whole semester)
exports.myAttendance = async (req, res, next) => {
  try {
    const range = req.query.month ? monthRange(req.query.month) : {};
    res.json(await getStudentSummary(req.user, range));
  } catch (e) {
    next(e);
  }
};
