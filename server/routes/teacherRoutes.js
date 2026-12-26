const router = require("express").Router();
const { protect, authorize } = require("../middleware/auth");
const c = require("../controllers/teacherController");

router.use(protect, authorize("teacher"));

router.get("/subjects", c.mySubjects);
router.get("/timetable", c.myTimetable);
router.get("/today", c.todayClasses);
router.get("/subjects/:id/students", c.subjectStudents);
router.get("/subjects/:id/report", c.subjectReport);
router.get("/attendance", c.getAttendance);
router.post("/attendance", c.markAttendance);

module.exports = router;
