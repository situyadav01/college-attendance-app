import { Router } from "express";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission } from "../../core/middleware/rbac";
import { getContext } from "../../core/context";
import { CollegeModel } from "../colleges/college.model";
import { AttendanceSessionModel, AttendanceSummaryModel } from "../attendance/models";
import { SubjectOfferingModel } from "../academics/models";

const User = require("../../../models/User");

const router = Router();
router.use(authenticateV2);

// College/Dept analytics overview
router.get("/overview", authorizePermission("reports", "read"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const college = ctx?.collegeId ? await CollegeModel.findById(ctx.collegeId).lean() : null;
    const minPct =
      (college as { settings?: { minAttendancePct?: number } } | null)?.settings?.minAttendancePct ?? 75;

    const [students, teachers, offerings, sessionsCount, lowCount, avgAgg] = await Promise.all([
      User.countDocuments({ collegeId: ctx?.collegeId, role: "student", active: true, deletedAt: null }),
      User.countDocuments({ collegeId: ctx?.collegeId, role: "teacher", active: true, deletedAt: null }),
      SubjectOfferingModel.countDocuments({ deletedAt: null }),
      AttendanceSessionModel.countDocuments({ deletedAt: null }),
      AttendanceSummaryModel.countDocuments({ held: { $gt: 0 }, percentage: { $lt: minPct } }),
      AttendanceSummaryModel.aggregate([
        { $match: { held: { $gt: 0 } } },
        { $group: { _id: null, avgPercentage: { $avg: "$percentage" } } },
      ]),
    ]);

    res.json({
      data: {
        students,
        teachers,
        offerings,
        sessionsCount,
        lowAttendanceEntries: lowCount,
        avgAttendancePct: avgAgg[0] ? Math.round(avgAgg[0].avgPercentage * 100) / 100 : 0,
        minAttendancePct: minPct,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Low-attendance student list
router.get("/low-attendance", authorizePermission("reports", "read"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const college = ctx?.collegeId ? await CollegeModel.findById(ctx.collegeId).lean() : null;
    const minPct =
      (college as { settings?: { minAttendancePct?: number } } | null)?.settings?.minAttendancePct ?? 75;

    const data = await AttendanceSummaryModel.find({ held: { $gt: 0 }, percentage: { $lt: minPct } })
      .populate("studentId", "name rollNo email")
      .populate("offeringId", "code name semesterNumber")
      .sort({ percentage: 1 })
      .limit(200)
      .lean();
    res.json({ data, meta: { threshold: minPct, total: data.length } });
  } catch (err) {
    next(err);
  }
});

// Teacher marking compliance (classes marked per teacher)
router.get("/compliance", authorizePermission("reports", "read"), async (_req, res, next) => {
  try {
    const data = await AttendanceSessionModel.aggregate([
      { $match: { deletedAt: null } },
      {
        $group: {
          _id: "$teacherId",
          sessionsMarked: { $sum: 1 },
          lastMarkedDate: { $max: "$date" },
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "_id",
          foreignField: "_id",
          as: "teacher",
        },
      },
      { $unwind: { path: "$teacher", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          teacherId: "$_id",
          name: "$teacher.name",
          email: "$teacher.email",
          sessionsMarked: 1,
          lastMarkedDate: 1,
        },
      },
      { $sort: { sessionsMarked: -1 } },
    ]);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

export default router;
