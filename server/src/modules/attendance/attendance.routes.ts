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
import { AcademicSessionModel, DepartmentModel, SubjectOfferingModel } from "../academics/models";
import { TimetableSlotModel, CalendarEventModel } from "../timetable/models";
import { AttendanceSnapshotModel } from "../lifecycle/models";
import { NotificationModel } from "../notifications/notification.model";
import { queueEmail } from "../../core/mail";
import { escapeHtml } from "../../core/utils/safeOutput";
import { DAYS } from "@attendance/shared";
import {
  AttendanceCorrectionRequestModel,
  AttendanceSessionModel,
  AttendanceSummaryModel,
  CondonationAdjustmentModel,
  LeaveRequestModel,
} from "./models";
import {
  getTodayIso,
  markAttendanceSession,
  recomputeOfferingSummaries,
  reconcileCollegeSummaries,
} from "./attendance.service";

const User = require("../../../models/User");

const router = Router();
router.use(authenticateV2);

const idParam = z.object({ id: objectIdSchema }).strict();
const requestStatusQuery = z.object({ status: z.enum(["pending", "approved", "rejected"]).optional() }).strict();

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
      if (ctx.role === "hod") {
        if (!ctx.departmentId) return res.json({ data: { pendingUsers: 0, pendingCorrections: 0, pendingExtraClasses: 0, pendingLeaves: 0, total: 0 } });
        const hodDept = await DepartmentModel.findOne({ _id: ctx.departmentId, collegeId: ctx.collegeId, deletedAt: null })
          .select("code")
          .lean();
        const code = (hodDept as { code?: string } | null)?.code;
        if (code) {
          const rx = new RegExp(`^${code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
          userFilter.$or = [{ departmentId: ctx.departmentId }, { departmentId: null, branch: rx }, { departmentId: null, department: rx }];
        } else {
          userFilter.departmentId = ctx.departmentId;
        }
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
              const sRow = s as unknown as {
                _id: unknown;
                offeringId: unknown;
                teacherId: unknown;
                date: string;
                period: number;
                topic?: string;
                isExtraClass?: boolean;
                extraClassStatus?: string;
                records?: Array<{ studentId: unknown; status: string; remark?: string }>;
              };
              const rec = (sRow.records || []).find((r) => String(r.studentId) === String(ctx.userId));
              return {
                _id: sRow._id,
                offeringId: sRow.offeringId,
                teacherId: sRow.teacherId,
                date: sRow.date,
                period: sRow.period,
                topic: sRow.topic,
                isExtraClass: sRow.isExtraClass,
                extraClassStatus: sRow.extraClassStatus,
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
        (!ctx.departmentId ||
          String((offering as unknown as { departmentId?: unknown } | null)?.departmentId) !== String(ctx.departmentId))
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

// B9: Cancel a scheduled class (does not count as held; reason required & audited)
router.post(
  "/sessions/:id/cancel",
  authorizePermission("attendance_sessions", "update"),
  validate({
    params: idParam,
    body: z.object({ reason: z.string().trim().min(3, "Cancellation reason is required").max(300) }).strict(),
  }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const session = await AttendanceSessionModel.findOne({ _id: req.params.id, deletedAt: null });
      if (!session) return next(notFound("Attendance session not found"));
      if (session.status === "locked") {
        return next(forbidden("Cannot cancel a locked attendance session"));
      }
      const offering = await SubjectOfferingModel.findById(session.offeringId).select("teacherId departmentId").lean();
      const off = offering as unknown as { teacherId?: unknown; departmentId?: unknown } | null;
      if (ctx?.role === "teacher" && String(off?.teacherId) !== String(ctx.userId)) {
        return next(forbidden("Teachers can only cancel their own classes"));
      }
      if (ctx?.role === "hod" && (!ctx.departmentId || String(off?.departmentId) !== String(ctx.departmentId))) {
        return next(forbidden("HOD can only cancel classes in their own department"));
      }

      session.status = "cancelled";
      session.cancelReason = req.body.reason;
      session.version = (session.version || 1) + 1;
      await session.save();

      const college = await CollegeModel.findById(session.collegeId).lean();
      const leaveCounts = Boolean(
        (college as { settings?: { leaveCountsAsPresent?: boolean } } | null)?.settings?.leaveCountsAsPresent
      );
      await recomputeOfferingSummaries(String(session.offeringId), String(session.academicSessionId), leaveCounts);
      await recordAudit({
        action: "attendance.session.cancel",
        entityType: "AttendanceSession",
        entityId: String(session._id),
        newValue: { reason: req.body.reason },
      });
      res.json({ data: session });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/sessions/:id/restore",
  authorizePermission("attendance_sessions", "update"),
  validate({ params: idParam }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const session = await AttendanceSessionModel.findOne({ _id: req.params.id, deletedAt: null });
      if (!session) return next(notFound("Attendance session not found"));
      if (session.status !== "cancelled") {
        return next(badRequest("Only cancelled sessions can be restored"));
      }
      const offering = await SubjectOfferingModel.findById(session.offeringId).select("teacherId departmentId").lean();
      const off = offering as unknown as { teacherId?: unknown; departmentId?: unknown } | null;
      if (ctx?.role === "teacher" && String(off?.teacherId) !== String(ctx.userId)) {
        return next(forbidden("Teachers can only restore their own classes"));
      }
      if (ctx?.role === "hod" && (!ctx.departmentId || String(off?.departmentId) !== String(ctx.departmentId))) {
        return next(forbidden("HOD can only restore classes in their own department"));
      }
      session.status = "submitted";
      session.cancelReason = "";
      session.version = (session.version || 1) + 1;
      await session.save();

      const college = await CollegeModel.findById(session.collegeId).lean();
      const leaveCounts = Boolean(
        (college as { settings?: { leaveCountsAsPresent?: boolean } } | null)?.settings?.leaveCountsAsPresent
      );
      await recomputeOfferingSummaries(String(session.offeringId), String(session.academicSessionId), leaveCounts);
      await recordAudit({
        action: "attendance.session.restore",
        entityType: "AttendanceSession",
        entityId: String(session._id),
      });
      res.json({ data: session });
    } catch (err) {
      next(err);
    }
  }
);

/* ---------- Materialized Summaries (fast dashboard reads <200ms) ---------- */
// C11 / CORE-10: Distinct list of student's active + frozen past semesters
router.get("/semesters/me", requireRoles("student"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const [snaps, liveSums, sessions] = await Promise.all([
      AttendanceSnapshotModel.find({ studentId: ctx?.userId })
        .select("academicSessionId semesterNumber")
        .lean(),
      AttendanceSummaryModel.find({ studentId: ctx?.userId })
        .populate("offeringId", "semesterNumber")
        .select("academicSessionId offeringId")
        .lean(),
      AcademicSessionModel.find({ deletedAt: null }).select("_id label term status").lean(),
    ]);

    const sessMap = new Map<string, { label: string; term: string; status: string }>();
    for (const s of sessions) {
      const row = s as unknown as { _id: unknown; label: string; term: string; status: string };
      sessMap.set(String(row._id), { label: row.label, term: row.term, status: row.status });
    }

    const seen = new Map<string, { academicSessionId: string; sessionLabel: string; term: string; semesterNumber: number; isFrozen: boolean }>();
    for (const sn of snaps) {
      const row = sn as unknown as { academicSessionId: unknown; semesterNumber: number };
      const sid = String(row.academicSessionId);
      const key = `${sid}:${row.semesterNumber}`;
      if (!seen.has(key)) {
        const meta = sessMap.get(sid);
        seen.set(key, {
          academicSessionId: sid,
          sessionLabel: meta?.label || "Session",
          term: meta?.term || "",
          semesterNumber: row.semesterNumber,
          isFrozen: true,
        });
      }
    }
    for (const ls of liveSums) {
      const row = ls as unknown as { academicSessionId: unknown; offeringId?: { semesterNumber?: number } };
      const sid = String(row.academicSessionId);
      const semNum = Number(row.offeringId?.semesterNumber || 0);
      const key = `${sid}:${semNum}`;
      if (semNum > 0 && !seen.has(key)) {
        const meta = sessMap.get(sid);
        seen.set(key, {
          academicSessionId: sid,
          sessionLabel: meta?.label || "Current",
          term: meta?.term || "",
          semesterNumber: semNum,
          isFrozen: false,
        });
      }
    }

    const data = Array.from(seen.values()).sort(
      (a, b) => b.semesterNumber - a.semesterNumber || b.sessionLabel.localeCompare(a.sessionLabel)
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

const summaryMeQuery = z
  .object({
    academicSessionId: objectIdSchema.optional(),
    semesterNumber: z.coerce.number().int().min(1).max(12).optional(),
  })
  .strict();

router.get("/summary/me", requireRoles("student"), validate({ query: summaryMeQuery }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const { academicSessionId, semesterNumber } = req.query as unknown as {
      academicSessionId?: string;
      semesterNumber?: number;
    };

    const college = await CollegeModel.findById(ctx?.collegeId).lean();
    const minPct =
      (college as { settings?: { minAttendancePct?: number } } | null)?.settings?.minAttendancePct ?? 75;

    // C11 / D7: Serve frozen snapshot strictly for closed/past semesters (never mixed)
    if (academicSessionId || semesterNumber) {
      const snapFilter: Record<string, unknown> = { studentId: ctx?.userId };
      if (academicSessionId) snapFilter.academicSessionId = academicSessionId;
      if (semesterNumber) snapFilter.semesterNumber = semesterNumber;
      const snaps = await AttendanceSnapshotModel.find(snapFilter).sort({ percentage: 1 }).lean();
      if (snaps.length > 0) {
        let totalHeld = 0;
        let totalAttended = 0;
        const rows = snaps.map((sn: Record<string, unknown>) => {
          const r = sn as {
            _id: unknown;
            offeringId: unknown;
            offeringCode: string;
            offeringName: string;
            semesterNumber: number;
            teacherNameSnapshot?: string;
            held: number;
            present: number;
            absent: number;
            leave: number;
            countedAttended: number;
            percentage: number;
          };
          totalHeld += r.held;
          totalAttended += r.countedAttended;
          return {
            _id: r._id,
            offeringId: {
              _id: r.offeringId,
              code: r.offeringCode,
              name: r.offeringName,
              semesterNumber: r.semesterNumber,
            },
            teacherName: r.teacherNameSnapshot || "-",
            held: r.held,
            present: r.present,
            absent: r.absent,
            leave: r.leave,
            countedAttended: r.countedAttended,
            percentage: r.percentage,
            advice: calcAttendanceAdvice(r.countedAttended, r.held, minPct),
          };
        });
        return res.json({
          data: {
            isFrozen: true,
            semesterNumber: semesterNumber || (snaps[0] as unknown as { semesterNumber: number }).semesterNumber,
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
      }
    }

    const liveFilter: Record<string, unknown> = { studentId: ctx?.userId };
    if (academicSessionId) liveFilter.academicSessionId = academicSessionId;
    const rawSummaries = await AttendanceSummaryModel.find(liveFilter)
      .populate("offeringId", "code name type semesterNumber")
      .sort({ percentage: 1 })
      .lean();
    const summaries = semesterNumber
      ? rawSummaries.filter(
          (s) => (s as unknown as { offeringId?: { semesterNumber?: number } }).offeringId?.semesterNumber === semesterNumber
        )
      : rawSummaries;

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
        isFrozen: false,
        semesterNumber: semesterNumber || null,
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
      const ctx = getContext();
      const offering = await SubjectOfferingModel.findOne({ _id: req.params.offeringId, deletedAt: null }).lean();
      if (!offering) return next(notFound("Subject offering not found"));
      const off = offering as unknown as { teacherId?: unknown; departmentId?: unknown };

      if (ctx?.role === "student") {
        return next(forbidden("Students can only view their own attendance summary"));
      }
      if (ctx?.role === "teacher" && String(off.teacherId) !== String(ctx.userId)) {
        return next(forbidden("Teachers can only view summaries for their own subjects"));
      }
      if (ctx?.role === "hod" && (!ctx.departmentId || String(off.departmentId) !== String(ctx.departmentId))) {
        return next(forbidden("HOD can only view summaries in their own department"));
      }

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
router.get("/corrections", authorizePermission("correction_requests", "read"), validate({ query: requestStatusQuery }), async (req, res, next) => {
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
      const sDoc = session as unknown as {
        _id: unknown;
        offeringId: unknown;
        teacherId?: unknown;
        records?: Array<{ studentId: unknown }>;
      };

      // Ownership / membership verification (blocks IDOR correction spamming)
      if (ctx?.role === "student") {
        const inSession = (sDoc.records || []).some((r) => String(r.studentId) === String(ctx.userId));
        if (!inSession) {
          return next(forbidden("You can only request corrections for your own class sessions"));
        }
      } else if (ctx?.role === "teacher") {
        const offering = await SubjectOfferingModel.findById(sDoc.offeringId).lean();
        if (String((offering as unknown as { teacherId?: unknown } | null)?.teacherId) !== String(ctx.userId)) {
          return next(forbidden("You can only request corrections for your own assigned subjects"));
        }
      }

      const targetApprover = ctx?.role === "student" ? "teacher" : "hod";
      const doc = await AttendanceCorrectionRequestModel.create({
        sessionId: sDoc._id,
        offeringId: sDoc.offeringId,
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
          sessionId: String(sDoc._id),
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
        (!ctx.departmentId ||
          String((offering as unknown as { departmentId?: unknown } | null)?.departmentId) !== String(ctx.departmentId))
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
router.get("/leaves", authorizePermission("leave_requests", "read"), validate({ query: requestStatusQuery }), async (req, res, next) => {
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
      if (ctx?.role === "hod" && (!ctx.departmentId || String(lr.departmentId) !== String(ctx.departmentId))) {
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

/* ---------- C8: Condonation Adjustments (HOD/Admin approved, audited) ---------- */
router.get("/condonation", requireRoles("college_admin", "hod"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const filter: Record<string, unknown> = {};
    if (ctx?.role === "hod") {
      if (!ctx.departmentId) return res.json({ data: [] });
      const offs = await SubjectOfferingModel.find({ departmentId: ctx.departmentId, deletedAt: null }).select("_id").lean();
      filter.offeringId = { $in: offs.map((o: unknown) => (o as { _id: unknown })._id) };
    }
    const data = await CondonationAdjustmentModel.find(filter)
      .populate("studentId", "name rollNo email")
      .populate("offeringId", "code name semesterNumber")
      .populate("approvedBy", "name role")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.post(
  "/condonation",
  requireRoles("college_admin", "hod"),
  validate({
    body: z
      .object({
        offeringId: objectIdSchema,
        studentId: objectIdSchema,
        addedPresentCount: z.coerce.number().int().min(1).max(50),
        reason: z.string().trim().min(5, "Reason is required").max(400),
      })
      .strict(),
  }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const offering = await SubjectOfferingModel.findOne({ _id: req.body.offeringId, deletedAt: null }).lean();
      if (!offering) return next(notFound("Subject offering not found"));
      const off = offering as unknown as { departmentId?: unknown; academicSessionId: unknown; code?: string };
      if (ctx?.role === "hod" && (!ctx.departmentId || String(off.departmentId) !== String(ctx.departmentId))) {
        return next(forbidden("HOD can only approve condonation in their own department"));
      }

      const adj = await CondonationAdjustmentModel.create({
        academicSessionId: off.academicSessionId,
        offeringId: req.body.offeringId,
        studentId: req.body.studentId,
        addedPresentCount: req.body.addedPresentCount,
        reason: req.body.reason,
        approvedBy: ctx?.userId,
        approvedAt: new Date(),
      });

      const college = await CollegeModel.findById(ctx?.collegeId).select("settings.leaveCountsAsPresent").lean();
      const leaveCounts = Boolean(
        (college as unknown as { settings?: { leaveCountsAsPresent?: boolean } } | null)?.settings?.leaveCountsAsPresent
      );
      await recomputeOfferingSummaries(req.body.offeringId, String(off.academicSessionId), leaveCounts);

      await createInAppNotification({
        collegeId: ctx?.collegeId,
        recipientId: req.body.studentId,
        type: "approval",
        title: `Condonation applied (${off.code || "Subject"})`,
        body: `+${req.body.addedPresentCount} attendance credit applied. Reason: ${req.body.reason}`,
        meta: { condonationId: String(adj._id) },
      });

      await recordAudit({
        action: "attendance.condonation.create",
        entityType: "CondonationAdjustment",
        entityId: String(adj._id),
        newValue: req.body,
      });
      res.status(201).json({ data: adj });
    } catch (err) {
      next(err);
    }
  }
);

/* ---------- A6: Reminders for unmarked classes today (IST) ---------- */
router.post("/reminders/unmarked", requireRoles("college_admin", "hod"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const college = await CollegeModel.findById(ctx?.collegeId).select("settings.timezone").lean();
    const tz = (college as unknown as { settings?: { timezone?: string } } | null)?.settings?.timezone || "Asia/Kolkata";
    const date = getTodayIso(tz);
    const dayNames = ["Sun", ...DAYS];
    const day = dayNames[new Date(`${date}T00:00:00Z`).getUTCDay()];
    if (day === "Sun") return res.json({ data: { date, day, unmarkedCount: 0, notifiedTeachers: 0 } });

    const blocking = await CalendarEventModel.findOne({
      type: { $in: ["holiday", "exam"] },
      deletedAt: null,
      date: { $lte: date },
      $or: [{ endDate: null }, { endDate: { $gte: date } }],
    }).lean();
    if (blocking) return res.json({ data: { date, day, skippedHolidayOrExam: true, unmarkedCount: 0, notifiedTeachers: 0 } });

    const slotFilter: Record<string, unknown> = { day, active: true, deletedAt: null };
    if (ctx?.role === "hod") {
      if (!ctx.departmentId) return res.json({ data: { date, day, unmarkedCount: 0, notifiedTeachers: 0 } });
      const offs = await SubjectOfferingModel.find({ departmentId: ctx.departmentId, deletedAt: null }).select("_id").lean();
      slotFilter.offeringId = { $in: offs.map((o: unknown) => (o as { _id: unknown })._id) };
    }

    const [slots, marked] = await Promise.all([
      TimetableSlotModel.find(slotFilter).populate("offeringId", "code name").select("offeringId period teacherId").lean(),
      AttendanceSessionModel.find({ date, deletedAt: null }).select("offeringId period").lean(),
    ]);
    const markedSet = new Set(
      marked.map((m: unknown) => {
        const r = m as { offeringId: unknown; period: number };
        return `${String(r.offeringId)}:${r.period}`;
      })
    );

    const unmarked = slots.filter((s: unknown) => {
      const r = s as { offeringId?: { _id?: unknown }; period: number };
      return r.offeringId?._id && !markedSet.has(`${String(r.offeringId._id)}:${r.period}`);
    });

    const teacherIds = new Set<string>();
    for (const u of unmarked) {
      const r = u as unknown as { teacherId: unknown; period: number; offeringId?: { code?: string; name?: string } };
      teacherIds.add(String(r.teacherId));
      await createInAppNotification({
        collegeId: ctx?.collegeId,
        recipientId: r.teacherId,
        type: "system",
        title: `Reminder: mark attendance for ${r.offeringId?.code || "class"}`,
        body: `Attendance for ${r.offeringId?.code || "class"} (Period ${r.period}, ${date}) has not been marked yet.`,
        meta: { date, period: r.period },
      });
    }

    await recordAudit({
      action: "attendance.reminders_sent",
      entityType: "College",
      entityId: ctx?.collegeId || "",
      newValue: { date, unmarkedCount: unmarked.length, notifiedTeachers: teacherIds.size },
    });
    res.json({ data: { date, day, unmarkedCount: unmarked.length, notifiedTeachers: teacherIds.size } });
  } catch (err) {
    next(err);
  }
});

/* ---------- C10: Threshold Alerts (configurable e.g. [80, 75], in-app + email) ---------- */
router.post("/alerts/check-thresholds", requireRoles("college_admin", "hod"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const college = await CollegeModel.findById(ctx?.collegeId).select("name settings").lean();
    const cRow = college as unknown as { name?: string; settings?: { alertThresholds?: number[]; minAttendancePct?: number; emailSenderName?: string } } | null;
    const rawThresholds = Array.isArray(cRow?.settings?.alertThresholds) && cRow!.settings!.alertThresholds.length > 0
      ? cRow!.settings!.alertThresholds
      : [80, cRow?.settings?.minAttendancePct ?? 75];
    const thresholds = Array.from(new Set(rawThresholds)).sort((a, b) => a - b); // lowest (strictest) first
    const maxThreshold = thresholds[thresholds.length - 1];

    const sumFilter: Record<string, unknown> = { held: { $gt: 0 }, percentage: { $lt: maxThreshold } };
    if (ctx?.role === "hod") {
      if (!ctx.departmentId) return res.json({ data: { alertedCount: 0, thresholds } });
      const offs = await SubjectOfferingModel.find({ departmentId: ctx.departmentId, deletedAt: null }).select("_id").lean();
      sumFilter.offeringId = { $in: offs.map((o: unknown) => (o as { _id: unknown })._id) };
    }

    const lowSummaries = await AttendanceSummaryModel.find(sumFilter)
      .populate("studentId", "name email")
      .populate("offeringId", "code name")
      .limit(300)
      .lean();

    const senderName = cRow?.settings?.emailSenderName || cRow?.name || "College Attendance";
    let alertedCount = 0;
    for (const s of lowSummaries) {
      const row = s as unknown as {
        percentage: number;
        countedAttended: number;
        held: number;
        studentId?: { _id: unknown; name?: string; email?: string };
        offeringId?: { code?: string; name?: string };
      };
      if (!row.studentId?._id) continue;
      const breached = thresholds.find((t) => row.percentage < t) ?? maxThreshold;
      const subj = row.offeringId?.code || "Subject";
      const title = `Attendance alert: ${subj} below ${breached}%`;
      const body = `Your attendance in ${subj} is ${row.percentage}% (${row.countedAttended}/${row.held}). Please attend upcoming classes regularly.`;

      await createInAppNotification({
        collegeId: ctx?.collegeId,
        recipientId: row.studentId._id,
        type: "system",
        title,
        body,
        meta: { threshold: breached, percentage: row.percentage, subjectCode: subj },
      });

      if (row.studentId.email) {
        queueEmail({
          collegeId: ctx?.collegeId || null,
          recipientId: String(row.studentId._id),
          to: row.studentId.email,
          subject: `${senderName} — ${title}`,
          html: `<p>Hi <b>${escapeHtml(row.studentId.name || "Student")}</b>,</p><p>${escapeHtml(body)}</p>`,
          type: "system",
        });
      }
      alertedCount++;
    }

    await recordAudit({
      action: "attendance.threshold_alerts_sent",
      entityType: "College",
      entityId: ctx?.collegeId || "",
      newValue: { thresholds, alertedCount },
    });
    res.json({ data: { alertedCount, thresholds } });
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
