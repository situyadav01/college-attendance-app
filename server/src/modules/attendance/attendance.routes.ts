import { Router } from "express";
import {
  calcAttendanceAdvice,
  calcAttendancePct,
  createCorrectionRequestSchema,
  createLeaveRequestSchema,
  markAttendanceSessionSchema,
  objectIdSchema,
  paginationQuerySchema,
  reviewRequestSchema,
} from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission, requireRoles } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { badRequest, forbidden, notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { recordAudit } from "../audit/audit.service";
import { CollegeModel } from "../colleges/college.model";
import {
  AttendanceCorrectionRequestModel,
  AttendanceSessionModel,
  AttendanceSummaryModel,
  LeaveRequestModel,
} from "./models";
import {
  markAttendanceSession,
  recomputeOfferingSummaries,
  reconcileCollegeSummaries,
} from "./attendance.service";

const router = Router();
router.use(authenticateV2);

const idParam = z.object({ id: objectIdSchema }).strict();

/* ---------- Sessions ---------- */
router.get("/sessions", authorizePermission("attendance_sessions", "read"), validate({ query: paginationQuerySchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const { page, limit } = req.query as unknown as { page: number; limit: number };
    const filter: Record<string, unknown> = { deletedAt: null };
    if (req.query.offeringId) filter.offeringId = req.query.offeringId;
    if (req.query.date) filter.date = req.query.date;
    if (ctx?.role === "teacher") filter.teacherId = ctx.userId;

    const [data, total] = await Promise.all([
      AttendanceSessionModel.find(filter)
        .populate("offeringId", "code name")
        .sort({ date: -1, period: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AttendanceSessionModel.countDocuments(filter),
    ]);
    res.json({ data, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (err) {
    next(err);
  }
});

router.post("/sessions", authorizePermission("attendance_sessions", "create"), validate({ body: markAttendanceSessionSchema }), async (req, res, next) => {
  try {
    const session = await markAttendanceSession(req.body);
    res.status(201).json({ data: session });
  } catch (err) {
    next(err);
  }
});

router.post("/sessions/:id/approve-extra", authorizePermission("attendance_sessions", "approve"), validate({ params: idParam, body: reviewRequestSchema }), async (req, res, next) => {
  try {
    const session = await AttendanceSessionModel.findOne({ _id: req.params.id, deletedAt: null, isExtraClass: true });
    if (!session) return next(notFound("Extra class session not found"));
    session.extraClassStatus = req.body.decision;
    await session.save();

    if (req.body.decision === "approved") {
      const college = await CollegeModel.findById(session.collegeId).lean();
      const leaveCounts = Boolean((college as { settings?: { leaveCountsAsPresent?: boolean } } | null)?.settings?.leaveCountsAsPresent);
      await recomputeOfferingSummaries(String(session.offeringId), String(session.academicSessionId), leaveCounts);
    }
    await recordAudit({ action: `attendance.extra.${req.body.decision}`, entityType: "AttendanceSession", entityId: String(session._id) });
    res.json({ data: session });
  } catch (err) {
    next(err);
  }
});

// Soft-delete only (never hard-delete attendance!)
router.delete("/sessions/:id", authorizePermission("attendance_sessions", "delete"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const session = await AttendanceSessionModel.findOneAndUpdate(
      { _id: req.params.id, deletedAt: null },
      { $set: { deletedAt: new Date(), status: "deleted" } },
      { new: true }
    );
    if (!session) return next(notFound("Attendance session not found"));

    const college = await CollegeModel.findById(session.collegeId).lean();
    const leaveCounts = Boolean((college as { settings?: { leaveCountsAsPresent?: boolean } } | null)?.settings?.leaveCountsAsPresent);
    await recomputeOfferingSummaries(String(session.offeringId), String(session.academicSessionId), leaveCounts);
    await recordAudit({ action: "attendance.session.soft_delete", entityType: "AttendanceSession", entityId: String(session._id) });
    res.json({ data: { message: "Attendance session soft-deleted", _id: session._id } });
  } catch (err) {
    next(err);
  }
});

/* ---------- Materialized Summaries (fast dashboard reads <200ms) ---------- */
router.get("/summary/me", requireRoles("student"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const [college, summaries] = await Promise.all([
      CollegeModel.findById(ctx?.collegeId).lean(),
      AttendanceSummaryModel.find({ studentId: ctx?.userId })
        .populate("offeringId", "code name type semesterNumber")
        .sort({ percentage: 1 })
        .lean(),
    ]);
    const minPct = (college as { settings?: { minAttendancePct?: number } } | null)?.settings?.minAttendancePct ?? 75;
    let totalHeld = 0;
    let totalAttended = 0;
    const rows = summaries.map((s: Record<string, unknown>) => {
      const row = s as { held: number; countedAttended: number; percentage: number };
      totalHeld += row.held;
      totalAttended += row.countedAttended;
      return { ...s, advice: calcAttendanceAdvice(row.countedAttended, row.held, minPct) };
    });
    res.json({
      data: {
        rows,
        overall: {
          held: totalHeld,
          attended: totalAttended,
          percentage: calcAttendancePct(totalAttended, totalHeld),
          advice: calcAttendanceAdvice(totalAttended, totalHeld, minPct),
        },
        minAttendancePct: minPct,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get("/summary/offering/:offeringId", authorizePermission("attendance_summary", "read"), validate({ params: z.object({ offeringId: objectIdSchema }).strict() }), async (req, res, next) => {
  try {
    const data = await AttendanceSummaryModel.find({ offeringId: req.params.offeringId })
      .populate("studentId", "name rollNo email")
      .sort({ percentage: 1 })
      .lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

/* ---------- Correction Requests ---------- */
router.get("/corrections", authorizePermission("correction_requests", "read"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const filter: Record<string, unknown> = {};
    if (ctx?.role === "student") filter.requestedBy = ctx.userId;
    if (ctx?.role === "teacher") filter.targetApprover = "teacher";
    if (ctx?.role === "hod") filter.targetApprover = "hod";
    const data = await AttendanceCorrectionRequestModel.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.post("/corrections", authorizePermission("correction_requests", "create"), validate({ body: createCorrectionRequestSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const session = await AttendanceSessionModel.findOne({ _id: req.body.sessionId, deletedAt: null }).lean();
    if (!session) return next(notFound("Attendance session not found"));

    const targetApprover = ctx?.role === "student" ? "teacher" : "hod";
    const doc = await AttendanceCorrectionRequestModel.create({
      sessionId: session._id,
      offeringId: (session as { offeringId: unknown }).offeringId,
      studentId: ctx?.role === "student" ? ctx.userId : req.body.studentId || null,
      requestedBy: ctx?.userId,
      requestedByRole: ctx?.role,
      reason: req.body.reason,
      proposedStatus: req.body.proposedStatus || null,
      proposedRecords: req.body.proposedRecords || [],
      targetApprover,
    });
    await recordAudit({ action: "correction_request.create", entityType: "AttendanceCorrectionRequest", entityId: String(doc._id) });
    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

router.post("/corrections/:id/review", authorizePermission("correction_requests", "approve"), validate({ params: idParam, body: reviewRequestSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const cr = await AttendanceCorrectionRequestModel.findById(req.params.id);
    if (!cr) return next(notFound("Correction request not found"));
    if (cr.status !== "pending") return next(badRequest("Request already reviewed"));
    if (cr.targetApprover === "hod" && ctx?.role === "teacher") {
      return next(forbidden("Only HOD or College Admin can approve this correction request"));
    }

    cr.status = req.body.decision;
    cr.reviewedBy = ctx?.userId as never;
    cr.reviewNote = req.body.reviewNote || "";
    cr.reviewedAt = new Date();
    await cr.save();

    if (req.body.decision === "approved") {
      const session = await AttendanceSessionModel.findById(cr.sessionId);
      if (session) {
        if (cr.studentId && cr.proposedStatus) {
          const rec = session.records.find((r: { studentId: unknown }) => String(r.studentId) === String(cr.studentId));
          if (rec) rec.status = cr.proposedStatus;
        } else if (cr.proposedRecords?.length) {
          for (const pr of cr.proposedRecords) {
            const rec = session.records.find((r: { studentId: unknown }) => String(r.studentId) === String(pr.studentId));
            if (rec) rec.status = pr.status;
          }
        }
        session.version = (session.version || 1) + 1;
        await session.save();
        const college = await CollegeModel.findById(session.collegeId).lean();
        const leaveCounts = Boolean((college as { settings?: { leaveCountsAsPresent?: boolean } } | null)?.settings?.leaveCountsAsPresent);
        await recomputeOfferingSummaries(String(session.offeringId), String(session.academicSessionId), leaveCounts);
      }
    }

    await recordAudit({
      action: `correction_request.${req.body.decision}`,
      entityType: "AttendanceCorrectionRequest",
      entityId: String(cr._id),
      newValue: { decision: req.body.decision, reviewNote: cr.reviewNote },
    });
    res.json({ data: cr });
  } catch (err) {
    next(err);
  }
});

/* ---------- Leave Requests ---------- */
router.get("/leaves", authorizePermission("leave_requests", "read"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const filter: Record<string, unknown> = {};
    if (ctx?.role === "student") filter.studentId = ctx.userId;
    if (ctx?.role === "hod" && ctx.departmentId) filter.departmentId = ctx.departmentId;
    const data = await LeaveRequestModel.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.post("/leaves", authorizePermission("leave_requests", "create"), validate({ body: createLeaveRequestSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const doc = await LeaveRequestModel.create({
      ...req.body,
      studentId: ctx?.userId,
      departmentId: ctx?.departmentId || null,
    });
    await recordAudit({ action: "leave_request.create", entityType: "LeaveRequest", entityId: String(doc._id) });
    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

router.post("/leaves/:id/review", authorizePermission("leave_requests", "approve"), validate({ params: idParam, body: reviewRequestSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const lr = await LeaveRequestModel.findById(req.params.id);
    if (!lr) return next(notFound("Leave request not found"));
    if (lr.status !== "pending") return next(badRequest("Leave request already reviewed"));
    lr.status = req.body.decision;
    lr.reviewedBy = ctx?.userId as never;
    lr.reviewNote = req.body.reviewNote || "";
    lr.reviewedAt = new Date();
    await lr.save();
    await recordAudit({ action: `leave_request.${req.body.decision}`, entityType: "LeaveRequest", entityId: String(lr._id) });
    res.json({ data: lr });
  } catch (err) {
    next(err);
  }
});

/* ---------- Reconciliation trigger ---------- */
router.post("/reconcile", requireRoles("college_admin"), async (req, res, next) => {
  try {
    const autoFix = req.body?.autoFix !== false;
    const report = await reconcileCollegeSummaries(autoFix);
    res.json({ data: report });
  } catch (err) {
    next(err);
  }
});

export default router;
