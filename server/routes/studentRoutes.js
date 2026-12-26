const router = require("express").Router();
const { protect, authorize } = require("../middleware/auth");
const c = require("../controllers/studentController");

router.use(protect, authorize("student"));

router.get("/timetable", c.myTimetable);
router.get("/attendance", c.myAttendance);

module.exports = router;
