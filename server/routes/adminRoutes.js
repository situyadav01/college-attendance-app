const router = require("express").Router();
const multer = require("multer");
const { protect, authorize } = require("../middleware/auth");
const c = require("../controllers/adminController");

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

router.use(protect, authorize("admin"));

router.get("/stats", c.stats);

router.get("/users", c.listUsers);
router.post("/users", c.createUser);
router.put("/users/:id", c.updateUser);
router.post("/users/:id/reset-password", c.resetPassword);
router.delete("/users/:id", c.deleteUser);

// students: excel template / import / export / bulk actions
router.get("/students/template", c.studentTemplate);
router.get("/students/export", c.exportStudents);
router.post("/students/bulk", upload.single("file"), c.bulkStudents);
router.post("/students/bulk-update", c.bulkUpdateStudents);
router.post("/students/bulk-delete", c.bulkDeleteStudents);

router.get("/subjects", c.listSubjects);
router.post("/subjects", c.createSubject);
router.put("/subjects/:id", c.updateSubject);
router.delete("/subjects/:id", c.deleteSubject);

router.get("/timetable", c.getTimetable);
router.post("/timetable", c.saveTimetableSlot);
router.delete("/timetable/:id", c.deleteTimetableSlot);

router.post("/promote", c.promote);
router.get("/report", c.classReport);
router.get("/report/export", c.exportClassReport);
router.post("/send-report", c.sendReportNow);

module.exports = router;
