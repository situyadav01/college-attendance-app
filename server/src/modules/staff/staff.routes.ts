import { Router } from "express";
import { isoDateSchema, normalizeRole, objectIdSchema, reviewRequestSchema } from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { requireRoles } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { badRequest, forbidden, notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { getTodayIso } from "../attendance/attendance.service";
import { DepartmentModel, SubjectOfferingModel } from "../academics/models";
import { AttendanceCorrectionRequestModel } from "../attendance/models";
import { SubstituteAssignmentModel, TimetableSlotModel } from "../timetable/models";
import { RefreshTokenModel } from "../auth/refreshToken.model";
import { recordAudit } from "../audit/audit.service";
import { DepartmentHeadAssignmentModel, PeriodSwapRequestModel } from "./models";

const User = require("../../../models/User");
const Subject = require("../../../models/Subject");
const Timetable = require("../../../models/Timetable");

const router = Router();
router.use(authenticateV2);

const idParam = z.object({ id: objectIdSchema }).strict();
const userIdParam = z.object({ userId: objectIdSchema }).strict();

async function getDeptCode(departmentId: string | undefined): Promise<string | null> {
  if (!departmentId) return null;
  const d = await DepartmentModel.findOne({ _id: departmentId, deletedAt: null }).select("code").lean();
  return (d as unknown as { code?: string } | null)?.code || null;
}

/* ---------- A2: Unassigned subject warning list ---------- */
router.get("/warnings/unassigned-subjects", requireRoles("college_admin", "hod"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const offFilter: Record<string, unknown> = {
      deletedAt: null,
      active: true,
      teacherId: null,
      $or: [{ coTeacherIds: { $size: 0 } }, { coTeacherIds: { $exists: false } }],
    };
    const legacyFilter: Record<string, unknown> = { teacher: null };

    if (ctx?.role === "hod") {
      if (!ctx.departmentId) return next(forbidden("HOD account is not assigned to a department"));
      offFilter.departmentId = ctx.departmentId;
      const code = await getDeptCode(ctx.departmentId);
      if (code) legacyFilter.branch = code;
    }

    const [offerings, legacySubjects] = await Promise.all([
      SubjectOfferingModel.find(offFilter)
        .select("code name semesterNumber departmentId sectionId")
        .populate("departmentId", "code name")
        .populate("sectionId", "name")
        .limit(100)
        .lean(),
      Subject.find(legacyFilter).select("code name branch semester").limit(100).lean(),
    ]);

    res.json({
      data: {
        offerings,
        legacySubjects,
        total: offerings.length + legacySubjects.length,
      },
    });
  } catch (err) {
    next(err);
  }
});

/* ---------- A1: Teacher reassignment mid-semester (preview & confirm) ---------- */
const reassignBody = z
  .object({
    leavingTeacherId: objectIdSchema,
    replacementTeacherId: objectIdSchema.nullable().optional(),
    effectiveDate: isoDateSchema.optional(),
    offeringIds: z.array(objectIdSchema).optional(),
    legacySubjectIds: z.array(objectIdSchema).optional(),
    deactivateLeavingTeacher: z.boolean().optional().default(false),
  })
  .strict();

router.post("/teachers/reassign/preview", requireRoles("college_admin", "hod"), validate({ body: reassignBody }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const { leavingTeacherId, replacementTeacherId, offeringIds, legacySubjectIds } = req.body;
    const leaving = await User.findOne({ _id: leavingTeacherId, collegeId: ctx?.collegeId, deletedAt: null })
      .select("name email departmentId department role")
      .lean();
    if (!leaving) return next(notFound("Leaving teacher not found"));

    if (ctx?.role === "hod" && (!ctx.departmentId || String(leaving.departmentId) !== String(ctx.departmentId))) {
      return next(forbidden("HOD can only manage teachers in their own department"));
    }

    if (replacementTeacherId) {
      if (replacementTeacherId === leavingTeacherId) {
        return next(badRequest("Replacement teacher must be different from the leaving teacher"));
      }
      const rep = await User.findOne({ _id: replacementTeacherId, collegeId: ctx?.collegeId, deletedAt: null, active: true })
        .select("name departmentId role")
        .lean();
      if (!rep) return next(notFound("Replacement teacher not found"));
      if (ctx?.role === "hod" && String(rep.departmentId) !== String(ctx.departmentId)) {
        return next(forbidden("Replacement teacher must belong to your department"));
      }
    }

    const offFilter: Record<string, unknown> = { teacherId: leavingTeacherId, deletedAt: null };
    if (offeringIds?.length) offFilter._id = { $in: offeringIds };
    if (ctx?.role === "hod") offFilter.departmentId = ctx.departmentId;

    const legFilter: Record<string, unknown> = { teacher: leavingTeacherId };
    if (legacySubjectIds?.length) legFilter._id = { $in: legacySubjectIds };
    if (ctx?.role === "hod") {
      const code = await getDeptCode(ctx.departmentId);
      if (code) legFilter.branch = code;
    }

    const [offerings, legacySubjects] = await Promise.all([
      SubjectOfferingModel.find(offFilter).select("_id code name semesterNumber sectionId").lean(),
      Subject.find(legFilter).select("_id code name branch semester").lean(),
    ]);

    const offIds = offerings.map((o: unknown) => (o as { _id: unknown })._id);
    const legIds = legacySubjects.map((s: { _id: unknown }) => s._id);

    const [futureSlots, legacySlots, pendingCorrections] = await Promise.all([
      TimetableSlotModel.countDocuments({ offeringId: { $in: offIds }, teacherId: leavingTeacherId, active: true, deletedAt: null }),
      Timetable.countDocuments({ subject: { $in: legIds }, teacher: leavingTeacherId }),
      AttendanceCorrectionRequestModel.countDocuments({ offeringId: { $in: offIds }, targetApprover: "teacher", status: "pending" }),
    ]);

    res.json({
      data: {
        leavingTeacher: leaving,
        effectiveDate: req.body.effectiveDate || getTodayIso(),
        affectedOfferings: offerings,
        affectedLegacySubjects: legacySubjects,
        futureTimetableSlots: futureSlots + legacySlots,
        pendingCorrectionRequests: pendingCorrections,
        pastSessionsPreserved: true,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post("/teachers/reassign/confirm", requireRoles("college_admin", "hod"), validate({ body: reassignBody }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const {
      leavingTeacherId,
      replacementTeacherId = null,
      effectiveDate = getTodayIso(),
      offeringIds,
      legacySubjectIds,
      deactivateLeavingTeacher,
    } = req.body;

    const leaving = await User.findOne({ _id: leavingTeacherId, collegeId: ctx?.collegeId, deletedAt: null });
    if (!leaving) return next(notFound("Leaving teacher not found"));
    if (ctx?.role === "hod" && (!ctx.departmentId || String(leaving.departmentId) !== String(ctx.departmentId))) {
      return next(forbidden("HOD can only reassign teachers in their own department"));
    }

    if (replacementTeacherId) {
      if (replacementTeacherId === leavingTeacherId) {
        return next(badRequest("Replacement teacher must be different from the leaving teacher"));
      }
      const rep = await User.findOne({ _id: replacementTeacherId, collegeId: ctx?.collegeId, deletedAt: null, active: true }).lean();
      if (!rep) return next(notFound("Replacement teacher not found"));
      if (ctx?.role === "hod" && String(rep.departmentId) !== String(ctx.departmentId)) {
        return next(forbidden("Replacement teacher must belong to your department"));
      }
    }

    const offFilter: Record<string, unknown> = { teacherId: leavingTeacherId, deletedAt: null };
    if (offeringIds?.length) offFilter._id = { $in: offeringIds };
    if (ctx?.role === "hod") offFilter.departmentId = ctx.departmentId;

    const legFilter: Record<string, unknown> = { teacher: leavingTeacherId };
    if (legacySubjectIds?.length) legFilter._id = { $in: legacySubjectIds };
    if (ctx?.role === "hod") {
      const code = await getDeptCode(ctx.departmentId);
      if (code) legFilter.branch = code;
    }

    const [offerings, legacySubjects] = await Promise.all([
      SubjectOfferingModel.find(offFilter).select("_id").lean(),
      Subject.find(legFilter).select("_id").lean(),
    ]);
    const offIds = offerings.map((o: unknown) => (o as { _id: unknown })._id);
    const legIds = legacySubjects.map((s: { _id: unknown }) => s._id);

    // Move offerings & future timetable slots ONLY — past AttendanceSession rows stay untouched!
    if (offIds.length) {
      await SubjectOfferingModel.updateMany({ _id: { $in: offIds } }, { $set: { teacherId: replacementTeacherId } });
      await TimetableSlotModel.updateMany(
        { offeringId: { $in: offIds }, teacherId: leavingTeacherId, active: true, deletedAt: null },
        {
          $set: replacementTeacherId
            ? { teacherId: replacementTeacherId, effectiveFrom: effectiveDate }
            : { active: false, effectiveTo: effectiveDate },
        }
      );
      if (replacementTeacherId) {
        // Pending teacher correction requests follow the new teacher (or stay HOD-reviewable if unassigned)
        await AttendanceCorrectionRequestModel.updateMany(
          { offeringId: { $in: offIds }, targetApprover: "teacher", status: "pending" },
          { $set: { targetApprover: "teacher" } }
        );
      } else {
        await AttendanceCorrectionRequestModel.updateMany(
          { offeringId: { $in: offIds }, targetApprover: "teacher", status: "pending" },
          { $set: { targetApprover: "hod" } }
        );
      }
    }

    if (legIds.length) {
      await Subject.updateMany({ _id: { $in: legIds } }, { $set: { teacher: replacementTeacherId } });
      await Timetable.updateMany({ subject: { $in: legIds } }, { $set: { teacher: replacementTeacherId } });
    }

    let deactivated = false;
    if (deactivateLeavingTeacher) {
      leaving.active = false;
      leaving.status = "suspended";
      leaving.deletedAt = new Date();
      await leaving.save();
      await RefreshTokenModel.updateMany({ userId: leaving._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
      deactivated = true;
    }

    await recordAudit({
      action: "teacher.reassign",
      entityType: "User",
      entityId: String(leavingTeacherId),
      newValue: {
        replacementTeacherId,
        effectiveDate,
        offeringsMoved: offIds.length,
        legacySubjectsMoved: legIds.length,
        deactivated,
      },
    });

    res.json({
      data: {
        offeringsMoved: offIds.length,
        legacySubjectsMoved: legIds.length,
        deactivated,
        effectiveDate,
        message: replacementTeacherId
          ? `Reassigned ${offIds.length + legIds.length} subject(s) from ${effectiveDate}. Past attendance kept the original teacher.`
          : `Unassigned ${offIds.length + legIds.length} subject(s) from ${effectiveDate} (flagged "No teacher" for assignment).`,
      },
    });
  } catch (err) {
    next(err);
  }
});

/* ---------- A8: Co-teaching & Lab group teachers ---------- */
router.patch(
  "/offerings/:id/co-teachers",
  requireRoles("college_admin", "hod"),
  validate({ params: idParam, body: z.object({ coTeacherIds: z.array(objectIdSchema).max(10) }).strict() }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const offering = await SubjectOfferingModel.findOne({ _id: req.params.id, deletedAt: null });
      if (!offering) return next(notFound("Subject offering not found"));
      if (ctx?.role === "hod" && (!ctx.departmentId || String(offering.departmentId) !== String(ctx.departmentId))) {
        return next(forbidden("HOD can only update co-teachers in their own department"));
      }
      offering.coTeacherIds = Array.from(new Set(req.body.coTeacherIds));
      await offering.save();
      await recordAudit({
        action: "offering.co_teachers_update",
        entityType: "SubjectOffering",
        entityId: String(offering._id),
        newValue: { coTeacherIds: req.body.coTeacherIds },
      });
      res.json({ data: offering });
    } catch (err) {
      next(err);
    }
  }
);

/* ---------- A4: One-day period swap requests ---------- */
const createSwapSchema = z
  .object({
    date: isoDateSchema,
    requesterSlotId: objectIdSchema,
    partnerSlotId: objectIdSchema,
    reason: z.string().trim().min(5).max(400),
  })
  .strict();

router.get("/swaps", requireRoles("college_admin", "hod", "teacher"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const filter: Record<string, unknown> = {};
    if (ctx?.role === "teacher") {
      filter.$or = [{ requesterTeacherId: ctx.userId }, { partnerTeacherId: ctx.userId }];
    } else if (ctx?.role === "hod") {
      if (!ctx.departmentId) return next(forbidden("HOD account is not assigned to a department"));
      filter.departmentId = ctx.departmentId;
    }
    const data = await PeriodSwapRequestModel.find(filter)
      .populate("requesterTeacherId", "name email")
      .populate("partnerTeacherId", "name email")
      .populate("requesterSlotId", "day period offeringId")
      .populate("partnerSlotId", "day period offeringId")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.post("/swaps", requireRoles("teacher"), validate({ body: createSwapSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const [reqSlot, partSlot] = await Promise.all([
      TimetableSlotModel.findOne({ _id: req.body.requesterSlotId, deletedAt: null, active: true }).lean(),
      TimetableSlotModel.findOne({ _id: req.body.partnerSlotId, deletedAt: null, active: true }).lean(),
    ]);
    if (!reqSlot || !partSlot) return next(notFound("Timetable slot not found"));
    const rs = reqSlot as unknown as { teacherId: unknown; offeringId: unknown };
    const ps = partSlot as unknown as { teacherId: unknown };

    if (String(rs.teacherId) !== String(ctx?.userId)) {
      return next(forbidden("You can only request a swap for your own scheduled slot"));
    }
    if (String(ps.teacherId) === String(ctx?.userId)) {
      return next(badRequest("Cannot swap a period with yourself"));
    }

    const off = await SubjectOfferingModel.findById(rs.offeringId).select("departmentId").lean();
    const doc = await PeriodSwapRequestModel.create({
      departmentId: (off as unknown as { departmentId?: unknown } | null)?.departmentId || ctx?.departmentId || null,
      date: req.body.date,
      requesterTeacherId: ctx?.userId,
      requesterSlotId: req.body.requesterSlotId,
      partnerTeacherId: ps.teacherId,
      partnerSlotId: req.body.partnerSlotId,
      reason: req.body.reason,
      status: "pending",
    });

    await recordAudit({ action: "period_swap.create", entityType: "PeriodSwapRequest", entityId: String(doc._id), newValue: req.body });
    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

router.post(
  "/swaps/:id/review",
  requireRoles("college_admin", "hod"),
  validate({ params: idParam, body: reviewRequestSchema }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const doc = await PeriodSwapRequestModel.findById(req.params.id);
      if (!doc) return next(notFound("Period swap request not found"));
      if (ctx?.role === "hod" && (!ctx.departmentId || String(doc.departmentId) !== String(ctx.departmentId))) {
        return next(forbidden("HOD can only review swaps in their own department"));
      }
      if (doc.status !== "pending") return next(badRequest("Swap request already reviewed"));

      doc.status = req.body.decision;
      doc.reviewedBy = ctx?.userId as never;
      doc.reviewNote = req.body.reviewNote || "";
      doc.reviewedAt = new Date();
      await doc.save();

      if (doc.status === "approved") {
        // Create two 1-day SubstituteAssignment entries automatically
        await SubstituteAssignmentModel.findOneAndUpdate(
          { timetableSlotId: doc.requesterSlotId, date: doc.date },
          {
            timetableSlotId: doc.requesterSlotId,
            date: doc.date,
            originalTeacherId: doc.requesterTeacherId,
            substituteTeacherId: doc.partnerTeacherId,
            reason: `Approved period swap: ${doc.reason}`,
            approvedBy: ctx?.userId,
            status: "approved",
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
        await SubstituteAssignmentModel.findOneAndUpdate(
          { timetableSlotId: doc.partnerSlotId, date: doc.date },
          {
            timetableSlotId: doc.partnerSlotId,
            date: doc.date,
            originalTeacherId: doc.partnerTeacherId,
            substituteTeacherId: doc.requesterTeacherId,
            reason: `Approved period swap: ${doc.reason}`,
            approvedBy: ctx?.userId,
            status: "approved",
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
      }

      await recordAudit({
        action: `period_swap.${doc.status}`,
        entityType: "PeriodSwapRequest",
        entityId: String(doc._id),
        newValue: { status: doc.status, reviewNote: doc.reviewNote },
      });
      res.json({ data: doc });
    } catch (err) {
      next(err);
    }
  }
);

/* ---------- B1 & B2: Dated HOD Assignments, Acting HOD & Handover ---------- */
router.get("/hod-assignments", requireRoles("college_admin", "hod"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const filter: Record<string, unknown> = {};
    if (ctx?.role === "hod") {
      if (!ctx.departmentId) return next(forbidden("HOD account is not assigned to a department"));
      filter.departmentId = ctx.departmentId;
    }
    const data = await DepartmentHeadAssignmentModel.find(filter)
      .populate("departmentId", "code name")
      .populate("userId", "name email role")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

const handoverSchema = z
  .object({
    departmentId: objectIdSchema,
    newHodUserId: objectIdSchema,
    type: z.enum(["primary", "acting"]).default("primary"),
    startDate: isoDateSchema,
    endDate: isoDateSchema.optional().nullable(),
    notes: z.string().trim().max(400).optional(),
    oldHodAction: z.enum(["demote_to_teacher", "suspend"]).default("demote_to_teacher"),
  })
  .strict();

router.post("/hods/handover", requireRoles("college_admin"), validate({ body: handoverSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const { departmentId, newHodUserId, type, startDate, endDate = null, notes = "", oldHodAction } = req.body;

    const dept = await DepartmentModel.findOne({ _id: departmentId, deletedAt: null });
    if (!dept) return next(notFound("Department not found"));

    const newHod = await User.findOne({ _id: newHodUserId, collegeId: ctx?.collegeId, deletedAt: null });
    if (!newHod) return next(notFound("Selected user not found"));
    if (normalizeRole(newHod.role) === "student") {
      return next(badRequest("A student account cannot be assigned as HOD"));
    }

    const oldHodId = dept.hodUserId ? String(dept.hodUserId) : null;
    const deptOfferings = await SubjectOfferingModel.find({ departmentId, deletedAt: null }).select("_id").lean();
    const offIds = deptOfferings.map((o) => (o as unknown as { _id: unknown })._id);

    const [pendingUsers, pendingCorrections] = await Promise.all([
      User.countDocuments({ collegeId: ctx?.collegeId, departmentId, status: "pending", deletedAt: null }),
      AttendanceCorrectionRequestModel.countDocuments({ offeringId: { $in: offIds }, status: "pending" }),
    ]);

    if (type === "primary") {
      // End previous active primary assignment(s) and revoke old HOD rights immediately
      await DepartmentHeadAssignmentModel.updateMany(
        { departmentId, type: "primary", active: true },
        { $set: { active: false, endDate: startDate, endedBy: ctx?.userId, endedAt: new Date() } }
      );
      if (oldHodId && oldHodId !== String(newHod._id)) {
        const oldHod = await User.findById(oldHodId);
        if (oldHod && !["college_admin", "admin"].includes(oldHod.role)) {
          oldHod.role = "teacher";
          oldHod.secondaryRoles = (oldHod.secondaryRoles || []).filter((r: string) => r !== "hod");
          if (oldHodAction === "suspend") {
            oldHod.active = false;
            oldHod.status = "suspended";
          }
          await oldHod.save();
          // Immediately revoke old HOD's active refresh tokens so they lose HOD access right away
          await RefreshTokenModel.updateMany({ userId: oldHod._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
        }
      }
      dept.hodUserId = newHod._id;
      await dept.save();
    }

    // Preserve dual-role capability if the incoming HOD also teaches
    const secondary = new Set<string>(Array.isArray(newHod.secondaryRoles) ? newHod.secondaryRoles : []);
    if (normalizeRole(newHod.role) === "teacher") secondary.add("teacher");
    newHod.role = "hod";
    newHod.departmentId = dept._id;
    newHod.department = dept.code;
    newHod.secondaryRoles = Array.from(secondary);
    newHod.active = true;
    newHod.status = "active";
    await newHod.save();

    const assignment = await DepartmentHeadAssignmentModel.create({
      departmentId: dept._id,
      userId: newHod._id,
      type,
      startDate,
      endDate,
      active: true,
      notes,
      assignedBy: ctx?.userId,
    });

    await recordAudit({
      action: type === "acting" ? "hod.acting_assigned" : "hod.handover",
      entityType: "Department",
      entityId: String(dept._id),
      oldValue: { oldHodId },
      newValue: {
        newHodUserId: String(newHod._id),
        type,
        startDate,
        endDate,
        transferredPendingApprovals: pendingUsers + pendingCorrections,
      },
    });

    res.status(201).json({
      data: {
        assignment,
        transferredPendingApprovals: { pendingUsers, pendingCorrections },
        oldHodRevoked: Boolean(type === "primary" && oldHodId && oldHodId !== String(newHod._id)),
      },
    });
  } catch (err) {
    next(err);
  }
});

/* ---------- Offboarding checklist for leaving Teacher or HOD ---------- */
router.get("/offboarding/:userId", requireRoles("college_admin", "hod"), validate({ params: userIdParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const user = await User.findOne({ _id: req.params.userId, collegeId: ctx?.collegeId, deletedAt: null })
      .select("name email role departmentId department status")
      .lean();
    if (!user) return next(notFound("User not found"));
    if (ctx?.role === "hod" && (!ctx.departmentId || String(user.departmentId) !== String(ctx.departmentId))) {
      return next(forbidden("HOD can only view offboarding checklists in their own department"));
    }

    const [offerings, legacySubjects, slots, pendingSubs, activeHodDept] = await Promise.all([
      SubjectOfferingModel.find({ teacherId: user._id, deletedAt: null }).select("code name semesterNumber").lean(),
      Subject.find({ teacher: user._id }).select("code name branch semester").lean(),
      TimetableSlotModel.countDocuments({ teacherId: user._id, active: true, deletedAt: null }),
      SubstituteAssignmentModel.countDocuments({
        $or: [{ originalTeacherId: user._id }, { substituteTeacherId: user._id }],
        status: "pending",
      }),
      DepartmentModel.findOne({ hodUserId: user._id, deletedAt: null }).select("_id code name").lean(),
    ]);

    const offIds = offerings.map((o: unknown) => (o as { _id: unknown })._id);
    const pendingCorrections = await AttendanceCorrectionRequestModel.countDocuments({
      offeringId: { $in: offIds },
      targetApprover: "teacher",
      status: "pending",
    });

    let pendingDeptApprovals = 0;
    if (activeHodDept) {
      const deptId = (activeHodDept as unknown as { _id: unknown })._id;
      const deptUsers = await User.countDocuments({ collegeId: ctx?.collegeId, departmentId: deptId, status: "pending", deletedAt: null });
      const deptOffs = await SubjectOfferingModel.find({ departmentId: deptId, deletedAt: null }).select("_id").lean();
      const deptCorr = await AttendanceCorrectionRequestModel.countDocuments({
        offeringId: { $in: deptOffs.map((o) => (o as unknown as { _id: unknown })._id) },
        status: "pending",
      });
      pendingDeptApprovals = deptUsers + deptCorr;
    }

    res.json({
      data: {
        user,
        assignedOfferings: offerings,
        legacySubjects,
        futureTimetableSlots: slots,
        pendingCorrections,
        pendingSubstitutes: pendingSubs,
        isActiveHod: Boolean(activeHodDept),
        activeHodDepartment: activeHodDept || null,
        pendingDeptApprovals,
        readyToDeactivate: offerings.length === 0 && legacySubjects.length === 0 && !activeHodDept && pendingCorrections === 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
