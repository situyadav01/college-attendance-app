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
import { SubjectOfferingModel } from "../academics/models";
import { NotificationModel } from "../notifications/notification.model";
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

const User = require("../../../models/User");

const router = Router();
router.use(authenticateV2);

const idParam = z.object({ id: objectIdSchema }).strict();

const sessionQuerySchema = paginationQuerySchema
  .extend({
    offeringId: objectIdSchema.optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    isExtraClass: z.enum(["true", "false"]).optional(),
    extraClassStatus: z.enum(["pending", "approved", "rejected"]).optional(),
  })
  .strict();

async function getScopedOfferingIds(ctx: ReturnType<typeof getContext>): Promise<string[] | null> {
  if (ctx?.role === "hod") {
    if (!ctx.departmentId) return [];
    const offs = await SubjectOfferingModel.find({
      departmentId: ctx.departmentId,
      deletedAt: null,
    })
      .select("_id")
      .lean();
    return offs.map((o) => String((o as { _id: unknown })._id));
  }
  if (ctx?.role === "teacher") {
    const offs = await SubjectOfferingModel.find({
      teacherId: ctx.userId,
      deletedAt: null,
    })
      .select("_id")
      .lean();
    return offs.map((o) => String((o as { _id: unknown })._id));
  }
  return null; // college_admin sees all offerings in own college (tenantPlugin scopes collegeId)
}

async function createInAppNotification(opts: {
  collegeId?: string | null;
  recipientId: unknown;
  type: "approval" | "correction" | "leave" | "system";
  title: string;
  body: string;
  meta?: Record<string, unknown>;
}) {
  if (!opts.recipientId) return;
  await NotificationModel.create({
    collegeId: opts.collegeId,
    recipientId: opts.recipientId,
    channel: "in_app",
    type: opts.type,
    title: opts.title,
    body: opts.body,
    meta: opts.meta || {},
    deliveryStatus: "sent",
  });
}

/* ---------- Approval badge counts ---------- */
router.get("/approvals/counts", authorizePermission("attendance_sessions", "read"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const scopedOfferingIds = await getScopedOfferingIds(ctx);

    const offeringFilter = scopedOfferingIds ? { offeringId: { $in: scopedOfferingIds } } : {};

    let pendingUsers = 0;
    let pendingExtraClasses = 0;
    let pendingLeaves = 0;

    if (ctx?.role === "college_admin" || ctx?.role === "hod") {
      const userFilter: Record<string, unknown> = {
        collegeId: ctx?.collegeId,
        status: "pending",
        deletedAt: null,
      };
      const leaveFilter: Record<string, unknown> = { status: "pending" };
      if (ctx.role === "hod" && ctx.departmentId) {
        userFilter.departmentId = ctx.departmentId;
        leaveFilter.departmentId = ctx.departmentId;
      }
      [pendingUsers, pendingExtraClasses, pendingLeaves] = await Promise.all([
        User.countDocuments(userFilter),
        AttendanceSessionModel.countDocuments({
          deletedAt: null,
          isExtraClass: true,
          extraClassStatus: "pending",
          ...offeringFilter,
        }),
        LeaveRequestModel.countDocuments(leaveFilter),
      ]);
    }

    const corrFilter: Record<string, unknown> = { status: "pending", ...offeringFilter };
    if (ctx?.role === "student") {
      corrFilter.requestedBy = ctx.userId;
    }

    const pendingCorrections = await AttendanceCorrectionRequestModel.countDocuments(corrFilter);
    const total = pendingUsers + pendingCorrections + pendingExtraClasses + pendingLeaves;

    res.json({
      data: {
        pendingUsers,
        pendingCorrections,
        pendingExtraClasses,
        pendingLeaves,
        total,
      },
    });
  } catch (err) {
    next(err);
  }
});

/* ---------- Sessions ---------- */
router.get(
  "/sessions",
  authorizePermission("attendance_sessions", "read"),
  validate({ query: sessionQuerySchema }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const { page, limit, offeringId, date, isExtraClass, extraClassStatus } = req.query as unknown as {
        page: number;
        limit: number;
        offeringId?: string;
        date?: string;
        isExtraClass?: "true" | "false";
        extraClassStatus?: "pending" | "approved" | "rejected";
      };

      const filter: Record<string, unknown> = { deletedAt: null };
      if (offeringId) filter.offeringId = offeringId;
      if (date) filter.date = date;
      if (isExtraClass !== undefined) filter.isExtraClass = isExtraClass === "true";
      if (extraClassStatus) filter.extraClassStatus = extraClassStatus;

      if (ctx?.role === "student") {
        // Privacy-safe: student only sees sessions they appear in, with only their own status
        filter["records.studentId"] = ctx.userId;
      } else {
        const scopedOfferings = await getScopedOfferingIds(ctx);
        if (scopedOfferings !== null) {
          if (offeringId && !scopedOfferings.includes(offeringId)) {
            return res.json({ data: [], meta: { page, limit, total: 0, totalPages: 1 } });
          }
          if (!offeringId) {
            filter.offeringId = { $in: scopedOfferings };
          }
        }
      }

      const [raw, total] = await Promise.all([
        AttendanceSessionModel.find(filter)
          .populate("offeringId", "code name semesterNumber departmentId")
          .populate("teacherId", "name email")
          .populate("extraClassReviewedBy", "name role")
          .sort({ date: -1, period: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        AttendanceSessionModel.countDocuments(filter),
      ]);

      const data =
        ctx?.role === "student"
          ? raw.map((s) => {
              const rec = (
                (s as { records?: Array<{ studentId: unknown; status: string; remark?: string }> }).records || []
              ).find((r) => String(r.studentId) === String(ctx.userId));
              return {
                _id: (s as { _id: unknown })._id,
                offeringId: (s as { offeringId: unknown }).offeringId,
                teacherId: (s as { teacherId: unknown }).teacherId,
                date: (s as { date: string }).date,
                period: (s as { period: number }).period,
                topic: (s as { topic?: string }).topic,
                isExtraClass: (s as { isExtraClass?: boolean }).isExtraClass,
                extraClassStatus: (s as { extraClassStatus?: string }).extraClassStatus,
                myStatus: rec?.status || "absent",
                myRemark: rec?.remark || "",
              };
            })
          : raw;

      res.json({
        data,
        meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/sessions",
  authorizePermission("attendance_sessions", "create"),
  validate({ body: markAttendanceSessionSchema }),
  async (req, res, next) => {
    try {
      const session = await markAttendanceSession(req.body);
      res.status(201).json({ data: session });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/sessions/:id/approve-extra",
  authorizePermission("attendance_sessions", "approve"),
  validate({ params: idParam, body: reviewRequestSchema }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const session = await AttendanceSessionModel.findOne({
        _id: req.params.id,
        deletedAt: null,
        isExtraClass: true,
      });
      if (!session) return next(notFound("Extra class session not found"));
      if (session.extraClassStatus !== "pending") {
        return next(badRequest("Extra class request already reviewed"));
      }

      const offering = await SubjectOfferingModel.findById(session.offeringId).lean();
      if (
        ctx?.role === "hod" &&
        ctx.departmentId &&
        String((offering as { departmentId?: unknown } | null)?.departmentId) !== String(ctx.departmentId)
      ) {
        return next(forbidden("HOD can only review extra classes in their own department"));
      }

      const oldStatus = session.extraClassStatus;
      session.extraClassStatus = req.body.decision;
      session.extraClassReviewNote = req.body.reviewNote || "";
      session.extraClassReviewedBy = ctx?.userId as never;
      session.extraClassReviewedAt = new Date();
      await session.save();

      if (req.body.decision === "approved") {
        const college = await CollegeModel.findById(session.collegeId).lean();
        const leaveCounts = Boolean(
          (college as { settings?: { leaveCountsAsPresent?: boolean } } | null)?.settings?.leaveCountsAsPresent
        );
        await recomputeOfferingSummaries(
          String(session.offeringId),
          String(session.academicSessionId),
          leaveCounts
        );
      }

      const offCode = (offering as { code?: string } | null)?.code || "Subject";
      await createInAppNotification({
        collegeId: ctx?.collegeId,
        recipientId: session.teacherId,
        type: "approval",
        title: `Extra class ${req.body.decision}`,
        body: `${offCode} on ${session.date} (Period ${session.period}) was ${req.body.decision}.${
          req.body.reviewNote ? ` Note: ${req.body.reviewNote}` : ""
        }`,
        meta: { sessionId: String(session._id), decision: req.body.decision, reviewNote: req.body.reviewNote || "" },
      });

      await recordAudit({
        action: `attendance.extra.${req.body.decision}`,
        entityType: "AttendanceSession",
        entityId: String(session._id),
        oldValue: { extraClassStatus: oldStatus },
        newValue: { extraClassStatus: req.body.decision, reviewNote: req.body.reviewNote || "" },
      });
      res.json({ data: session });
    } catch (err) {
      next(err);
    }
  }
);

// Soft-delete only (never hard-delete attendance!)
router.delete(
  "/sessions/:id",
  authorizePermission("attendance_sessions", "delete"),
  validate({ params: idParam }),
  async (req, res, next) => {
    try {
      const session = await AttendanceSessionModel.findOneAndUpdate(
        { _id: req.params.id, deletedAt: null },
        { $set: { deletedAt: new Date(), status: "deleted" } },
        { new: true }
      );
      if (!session) return next(notFound("Attendance session not found"));

      const college = await CollegeModel.findById(session.collegeId).lean();
      const leaveCounts = Boolean(
        (college as { settings?: { leaveCountsAsPresent?: boolean } } | null)?.settings?.leaveCountsAsPresent
      );
      await recomputeOfferingSummaries(
        String(session.offeringId),
        String(session.academicSessionId),
        leaveCounts
      );
      await recordAudit({
        action: "attendance.session.soft_delete",
        entityType: "AttendanceSession",
        entityId: String(session._id),
      });
      res.json({ data: { message: "Attendance session soft-deleted", _id: session._id } });
    } catch (err) {
      next(err);
    }
  }
);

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
    const minPct =
      (college as { settings?: { minAttendancePct?: number } } | null)?.settings?.minAttendancePct ?? 75;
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

router.get(
  "/summary/offering/:offeringId",
  authorizePermission("attendance_summary", "read"),
  validate({ params: z.object({ offeringId: objectIdSchema }).strict() }),
  async (req, res, next) => {
    try {
      const data = await AttendanceSummaryModel.find({ offeringId: req.params.offeringId })
        .populate("studentId", "name rollNo email")
        .sort({ percentage: 1 })
        .lean();
      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

/* ---------- Correction Requests ---------- */
router.get("/corrections", authorizePermission("correction_requests", "read"), async (req, res, next) => {
  try {
    const ctx = getContext();
    const filter: Record<string, unknown> = {};
    if (req.query.status) filter.status = req.query.status;

    if (ctx?.role === "student") {
      filter.requestedBy = ctx.userId;
    } else {
      const scopedOfferingIds = await getScopedOfferingIds(ctx);
      if (scopedOfferingIds !== null) {
        filter.offeringId = { $in: scopedOfferingIds };
      }
      if (ctx?.role === "teacher") {
        // Teachers only review student-raised requests for their own classes
        filter.targetApprover = "teacher";
      }
    }

    const data = await AttendanceCorrectionRequestModel.find(filter)
      .populate("requestedBy", "name email rollNo role")
      .populate("studentId", "name email rollNo")
      .populate("offeringId", "code name semesterNumber departmentId")
      .populate("sessionId", "date period topic")
      .populate("reviewedBy", "name role")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.post(
  "/corrections",
  authorizePermission("correction_requests", "create"),
  validate({ body: createCorrectionRequestSchema }),
  async (req, res, next) => {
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

      await recordAudit({
        action: "correction_request.create",
        entityType: "AttendanceCorrectionRequest",
        entityId: String(doc._id),
        newValue: {
          sessionId: String(session._id),
          proposedStatus: req.body.proposedStatus || null,
          reason: req.body.reason,
        },
      });
      res.status(201).json({ data: doc });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/corrections/:id/review",
  authorizePermission("correction_requests", "approve"),
  validate({ params: idParam, body: reviewRequestSchema }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const cr = await AttendanceCorrectionRequestModel.findById(req.params.id);
      if (!cr) return next(notFound("Correction request not found"));
      if (cr.status !== "pending") return next(badRequest("Request already reviewed"));

      const offering = await SubjectOfferingModel.findById(cr.offeringId).lean();
      if (ctx?.role === "teacher") {
        if (cr.targetApprover === "hod") {
          return next(forbidden("Only HOD or College Admin can approve this correction request"));
        }
        if (String((offering as { teacherId?: unknown } | null)?.teacherId) !== String(ctx.userId)) {
          return next(forbidden("You can only review correction requests for your own classes"));
        }
      }
      if (
        ctx?.role === "hod" &&
        ctx.departmentId &&
        String((offering as { departmentId?: unknown } | null)?.departmentId) !== String(ctx.departmentId)
      ) {
        return next(forbidden("HOD can only review correction requests in their own department"));
      }

      const oldStatus = cr.status;
      cr.status = req.body.decision;
      cr.reviewedBy = ctx?.userId as never;
      cr.reviewNote = req.body.reviewNote || "";
      cr.reviewedAt = new Date();
      await cr.save();

      let sessionDate = "";
      let sessionPeriod = 0;
      if (req.body.decision === "approved") {
        const session = await AttendanceSessionModel.findById(cr.sessionId);
        if (session) {
          sessionDate = session.date;
          sessionPeriod = session.period;
          if (cr.studentId && cr.proposedStatus) {
            const rec = session.records.find(
              (r: { studentId: unknown }) => String(r.studentId) === String(cr.studentId)
            );
            if (rec) {
              rec.status = cr.proposedStatus;
            } else {
              session.records.push({ studentId: cr.studentId, status: cr.proposedStatus, remark: "" });
            }
          } else if (cr.proposedRecords?.length) {
            for (const pr of cr.proposedRecords) {
              const rec = session.records.find(
                (r: { studentId: unknown }) => String(r.studentId) === String(pr.studentId)
              );
              if (rec) rec.status = pr.status;
            }
          }
          const counts = { present: 0, absent: 0, leave: 0, total: session.records.length };
          for (const rec of session.records) {
            if (rec.status === "present") counts.present += 1;
            else if (rec.status === "leave") counts.leave += 1;
            else counts.absent += 1;
          }
          session.counts = counts;
          session.version = (session.version || 1) + 1;
          await session.save();

          const college = await CollegeModel.findById(session.collegeId).lean();
          const leaveCounts = Boolean(
            (college as { settings?: { leaveCountsAsPresent?: boolean } } | null)?.settings?.leaveCountsAsPresent
          );
          await recomputeOfferingSummaries(
            String(session.offeringId),
            String(session.academicSessionId),
            leaveCounts
          );
        }
      }

      const offCode = (offering as { code?: string } | null)?.code || "Subject";
      const notifBody = `Your correction request for ${offCode}${
        sessionDate ? ` (${sessionDate} P${sessionPeriod})` : ""
      } was ${req.body.decision}.${cr.reviewNote ? ` Note: ${cr.reviewNote}` : ""}`;

      await createInAppNotification({
        collegeId: ctx?.collegeId,
        recipientId: cr.requestedBy,
        type: "correction",
        title: `Correction request ${req.body.decision}`,
        body: notifBody,
        meta: { requestId: String(cr._id), decision: req.body.decision, reviewNote: cr.reviewNote },
      });

      await recordAudit({
        action: `correction_request.${req.body.decision}`,
        entityType: "AttendanceCorrectionRequest",
        entityId: String(cr._id),
        oldValue: { status: oldStatus },
        newValue: { decision: req.body.decision, reviewNote: cr.reviewNote },
      });
      res.json({ data: cr });
    } catch (err) {
      next(err);
    }
  }
);

/* ---------- Leave Requests ---------- */
router.get("/leaves", authorizePermission("leave_requests", "read"), async (req, res, next) => {
  try {
    const ctx = getContext();
    const filter: Record<string, unknown> = {};
    if (req.query.status) filter.status = req.query.status;
    if (ctx?.role === "student") filter.studentId = ctx.userId;
    if (ctx?.role === "hod") {
      if (!ctx.departmentId) return res.json({ data: [] });
      filter.departmentId = ctx.departmentId;
    }

    const data = await LeaveRequestModel.find(filter)
      .populate("studentId", "name email rollNo")
      .populate("reviewedBy", "name role")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.post(
  "/leaves",
  authorizePermission("leave_requests", "create"),
  validate({ body: createLeaveRequestSchema }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const doc = await LeaveRequestModel.create({
        ...req.body,
        studentId: ctx?.userId,
        departmentId: ctx?.departmentId || null,
      });
      await recordAudit({
        action: "leave_request.create",
        entityType: "LeaveRequest",
        entityId: String(doc._id),
        newValue: { fromDate: req.body.fromDate, toDate: req.body.toDate, type: req.body.type, reason: req.body.reason },
      });
      res.status(201).json({ data: doc });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/leaves/:id/review",
  authorizePermission("leave_requests", "approve"),
  validate({ params: idParam, body: reviewRequestSchema }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const lr = await LeaveRequestModel.findById(req.params.id);
      if (!lr) return next(notFound("Leave request not found"));
      if (lr.status !== "pending") return next(badRequest("Leave request already reviewed"));
      if (ctx?.role === "hod" && ctx.departmentId && String(lr.departmentId) !== String(ctx.departmentId)) {
        return next(forbidden("HOD can only review leave requests in their own department"));
      }

      const oldStatus = lr.status;
      lr.status = req.body.decision;
      lr.reviewedBy = ctx?.userId as never;
      lr.reviewNote = req.body.reviewNote || "";
      lr.reviewedAt = new Date();
      await lr.save();

      await createInAppNotification({
        collegeId: ctx?.collegeId,
        recipientId: lr.studentId,
        type: "leave",
        title: `Leave request ${req.body.decision}`,
        body: `Your ${lr.type} leave (${lr.fromDate} to ${lr.toDate}) was ${req.body.decision}.${
          lr.reviewNote ? ` Note: ${lr.reviewNote}` : ""
        }`,
        meta: { leaveId: String(lr._id), decision: req.body.decision, reviewNote: lr.reviewNote },
      });

      await recordAudit({
        action: `leave_request.${req.body.decision}`,
        entityType: "LeaveRequest",
        entityId: String(lr._id),
        oldValue: { status: oldStatus },
        newValue: { decision: req.body.decision, reviewNote: lr.reviewNote },
      });
      res.json({ data: lr });
    } catch (err) {
      next(err);
    }
  }
);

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
