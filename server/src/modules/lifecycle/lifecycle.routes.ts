import { Router } from "express";
import { isoDateSchema, objectIdSchema } from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { requireRoles } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { badRequest, conflict, forbidden, notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { getTodayIso, recomputeOfferingSummaries } from "../attendance/attendance.service";
import {
  AcademicSessionModel,
  BatchModel,
  DepartmentModel,
  EnrollmentModel,
  SemesterModel,
  SubjectOfferingModel,
} from "../academics/models";
import { AttendanceCorrectionRequestModel, AttendanceSessionModel, AttendanceSummaryModel } from "../attendance/models";
import { TimetableSlotModel } from "../timetable/models";
import { CollegeModel } from "../colleges/college.model";
import { StudentProfileModel } from "../users/profiles.model";
import { RefreshTokenModel } from "../auth/refreshToken.model";
import { recordAudit } from "../audit/audit.service";
import { AttendanceSnapshotModel, RolloverBatchModel, StudentStatusHistoryModel } from "./models";

const User = require("../../../models/User");

const router = Router();
router.use(authenticateV2);

const idParam = z.object({ id: objectIdSchema }).strict();

/* ---------- D1: Semester Close (locks edits + freezes AttendanceSnapshot) ---------- */
router.post("/semesters/:id/close", requireRoles("college_admin"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const sem = await SemesterModel.findOne({ _id: req.params.id, deletedAt: null });
    if (!sem) return next(notFound("Semester not found"));

    sem.status = "closed";
    await sem.save();

    const offerings = await SubjectOfferingModel.find({
      academicSessionId: sem.academicSessionId,
      semesterNumber: sem.number,
      deletedAt: null,
    })
      .select("_id code name teacherId")
      .lean();

    const offIds = offerings.map((o: unknown) => (o as { _id: unknown })._id);
    const offMap = new Map<string, { code: string; name: string; teacherId: unknown }>(
      offerings.map((o: unknown) => {
        const row = o as { _id: unknown; code: string; name: string; teacherId: unknown };
        return [String(row._id), { code: row.code, name: row.name, teacherId: row.teacherId }];
      })
    );

    const summaries = await AttendanceSummaryModel.find({ offeringId: { $in: offIds } }).lean();
    const teacherIds = Array.from(
      new Set(offerings.map((o: unknown) => String((o as { teacherId?: unknown }).teacherId || "")).filter(Boolean))
    );
    const teachers = teacherIds.length
      ? await User.find({ _id: { $in: teacherIds } }).select("name").lean()
      : [];
    const teacherNames = new Map<string, string>(
      teachers.map((t: { _id: unknown; name: string }) => [String(t._id), t.name])
    );

    let frozenCount = 0;
    if (summaries.length) {
      const ops = summaries.map((sum: unknown) => {
        const s = sum as {
          academicSessionId: unknown;
          studentId: unknown;
          offeringId: unknown;
          held: number;
          present: number;
          absent: number;
          leave: number;
          countedAttended: number;
          percentage: number;
        };
        const off = offMap.get(String(s.offeringId));
        return {
          updateOne: {
            filter: {
              collegeId: ctx?.collegeId,
              studentId: s.studentId,
              academicSessionId: s.academicSessionId,
              offeringId: s.offeringId,
            },
            update: {
              $set: {
                semesterId: sem._id,
                semesterNumber: sem.number,
                offeringCode: off?.code || "",
                offeringName: off?.name || "",
                teacherId: off?.teacherId || null,
                teacherNameSnapshot: off?.teacherId ? teacherNames.get(String(off.teacherId)) || "" : "",
                held: s.held,
                present: s.present,
                absent: s.absent,
                leave: s.leave,
                countedAttended: s.countedAttended,
                percentage: s.percentage,
                frozenAt: new Date(),
                frozenBy: ctx?.userId || null,
              },
            },
            upsert: true,
          },
        };
      });
      await AttendanceSnapshotModel.bulkWrite(ops);
      frozenCount = ops.length;
    }

    await AttendanceSessionModel.updateMany(
      { offeringId: { $in: offIds }, deletedAt: null },
      { $set: { status: "locked" } }
    );

    await recordAudit({
      action: "semester.close_and_freeze",
      entityType: "Semester",
      entityId: String(sem._id),
      newValue: { frozenSnapshots: frozenCount, offeringsLocked: offIds.length },
    });

    res.json({ data: { semester: sem, frozenSnapshots: frozenCount, offeringsLocked: offIds.length } });
  } catch (err) {
    next(err);
  }
});

/* ---------- D2, D3, D6, C3, C13: Batch Promotion / Graduation Wizard + Undo + Atomic Lock ---------- */
const rolloverSchema = z
  .object({
    batchId: objectIdSchema,
    targetSemester: z.coerce.number().int().min(1).max(12).optional(),
    graduate: z.boolean().optional().default(false),
    detainStudentIds: z.array(objectIdSchema).max(500).optional().default([]),
    copyOfferings: z.boolean().optional().default(true),
  })
  .strict();

router.post("/rollover/preview", requireRoles("college_admin", "hod"), validate({ body: rolloverSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const batch = await BatchModel.findOne({ _id: req.body.batchId, deletedAt: null }).lean();
    if (!batch) return next(notFound("Batch not found"));
    const b = batch as unknown as { _id: unknown; departmentId: unknown; label: string; currentSemester: number; status: string };
    if (ctx?.role === "hod" && (!ctx.departmentId || String(b.departmentId) !== String(ctx.departmentId))) {
      return next(forbidden("HOD can only preview rollovers for their own department"));
    }

    const profiles = await StudentProfileModel.find({
      batchId: b._id,
      status: { $in: ["active", "detained"] },
      deletedAt: null,
    })
      .select("userId status currentSemester")
      .lean();

    const detainedSet = new Set<string>(req.body.detainStudentIds);
    const activeProfiles = profiles.filter((p: unknown) => (p as { status: string }).status === "active");
    const toDetain = activeProfiles.filter((p: unknown) => detainedSet.has(String((p as { userId: unknown }).userId))).length;
    const toAdvance = activeProfiles.length - toDetain;

    const prevOfferings = await SubjectOfferingModel.countDocuments({
      batchId: b._id,
      semesterNumber: b.currentSemester,
      deletedAt: null,
    });

    res.json({
      data: {
        batch: { _id: b._id, label: b.label, currentSemester: b.currentSemester, status: b.status },
        targetSemester: req.body.graduate ? null : req.body.targetSemester || b.currentSemester + 1,
        graduate: Boolean(req.body.graduate),
        totalStudents: profiles.length,
        toPromote: req.body.graduate ? 0 : toAdvance,
        toGraduate: req.body.graduate ? toAdvance : 0,
        toDetain,
        previousOfferingsToCopy: req.body.graduate ? 0 : prevOfferings,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post("/rollover/commit", requireRoles("college_admin", "hod"), validate({ body: rolloverSchema }), async (req, res, next) => {
  const ctx = getContext();
  let lockDoc: { _id: unknown; status: string; save: () => Promise<unknown> } | null = null;
  try {
    const batch = await BatchModel.findOne({ _id: req.body.batchId, deletedAt: null });
    if (!batch) return next(notFound("Batch not found"));
    if (ctx?.role === "hod" && (!ctx.departmentId || String(batch.departmentId) !== String(ctx.departmentId))) {
      return next(forbidden("HOD can only run rollovers for their own department"));
    }

    const college = ctx?.collegeId ? await CollegeModel.findById(ctx.collegeId).select("settings").lean() : null;
    const settings = (college as unknown as { settings?: { alumniAccessDays?: number; rolloverUndoWindowHours?: number } } | null)?.settings;
    const undoHours = settings?.rolloverUndoWindowHours ?? 72;
    const alumniDays = settings?.alumniAccessDays ?? 180;

    // F6: Atomic DB lock — double-click or two admins cannot run rollover simultaneously
    const lockKey = `rollover:${String(batch._id)}`;
    try {
      lockDoc = (await RolloverBatchModel.create({
        batchId: batch._id,
        departmentId: batch.departmentId,
        type: req.body.graduate ? "graduate" : "promote",
        lockKey,
        fromSemester: batch.currentSemester,
        toSemester: req.body.graduate ? null : req.body.targetSemester || batch.currentSemester + 1,
        detainedStudentIds: req.body.detainStudentIds,
        status: "processing",
        performedBy: ctx?.userId,
      })) as unknown as { _id: unknown; status: string; save: () => Promise<unknown> };
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        return next(conflict("A rollover for this batch is already in progress. Please wait."));
      }
      throw err;
    }

    const profiles = await StudentProfileModel.find({ batchId: batch._id, deletedAt: null });
    const previousStudentStates = profiles.map((p) => ({
      profileId: String(p._id),
      userId: String(p.userId),
      currentSemester: p.currentSemester,
      status: p.status,
      repeatFlag: Boolean(p.repeatFlag),
      alumniExpiresAt: p.alumniExpiresAt || null,
    }));

    const detainedSet = new Set<string>(req.body.detainStudentIds);
    const promotedUserIds: string[] = [];
    const targetSem = req.body.graduate ? batch.currentSemester : req.body.targetSemester || batch.currentSemester + 1;
    const alumniExpiry = new Date(Date.now() + alumniDays * 24 * 60 * 60 * 1000);
    const prevBatchState = { currentSemester: batch.currentSemester, status: batch.status };

    for (const p of profiles) {
      const uid = String(p.userId);
      if (detainedSet.has(uid)) {
        p.status = "detained";
        p.repeatFlag = true;
        await p.save();
        await User.updateOne({ _id: p.userId }, { $set: { repeatFlag: true } });
        continue;
      }
      if (p.status !== "active") continue;

      if (req.body.graduate) {
        p.status = "alumni";
        p.alumniExpiresAt = alumniExpiry;
        await p.save();
        await User.updateOne(
          { _id: p.userId },
          { $set: { isReadOnly: true, alumniUntil: alumniExpiry } }
        );
      } else {
        p.currentSemester = targetSem;
        await p.save();
        await User.updateOne({ _id: p.userId }, { $set: { semester: targetSem } });
      }
      promotedUserIds.push(uid);
    }

    // Clone previous semester's offerings into next semester (editable, zero attendance copied)
    const createdOfferingIds: unknown[] = [];
    if (!req.body.graduate && req.body.copyOfferings) {
      const prevOffs = await SubjectOfferingModel.find({
        batchId: batch._id,
        semesterNumber: batch.currentSemester,
        deletedAt: null,
      }).lean();
      for (const o of prevOffs) {
        const off = o as unknown as {
          subjectMasterId?: unknown;
          code: string;
          name: string;
          type: string;
          departmentId: unknown;
          academicSessionId: unknown;
          batchId: unknown;
          sectionId: unknown;
          teacherId?: unknown;
          coTeacherIds?: unknown[];
        };
        const exists = await SubjectOfferingModel.findOne({
          academicSessionId: off.academicSessionId,
          code: off.code,
          sectionId: off.sectionId,
          deletedAt: null,
        }).lean();
        if (!exists) {
          const created = await SubjectOfferingModel.create({
            subjectMasterId: off.subjectMasterId || null,
            code: off.code,
            name: off.name,
            type: off.type,
            departmentId: off.departmentId,
            academicSessionId: off.academicSessionId,
            batchId: off.batchId,
            semesterNumber: targetSem,
            sectionId: off.sectionId,
            teacherId: off.teacherId || null,
            coTeacherIds: off.coTeacherIds || [],
          });
          createdOfferingIds.push(created._id);
        }
      }
    }

    batch.currentSemester = req.body.graduate ? batch.currentSemester : targetSem;
    batch.status = req.body.graduate ? "graduated" : "active";
    await batch.save();

    const undoUntil = new Date(Date.now() + undoHours * 60 * 60 * 1000);
    await RolloverBatchModel.updateOne(
      { _id: lockDoc._id },
      {
        $set: {
          status: "completed",
          lockKey: null,
          promotedStudentIds: promotedUserIds,
          previousStudentStates,
          previousBatchState: prevBatchState,
          createdOfferingIds,
          undoUntil,
        },
      }
    );

    await recordAudit({
      action: req.body.graduate ? "batch.graduate" : "batch.promote_wizard",
      entityType: "Batch",
      entityId: String(batch._id),
      oldValue: prevBatchState,
      newValue: {
        currentSemester: batch.currentSemester,
        status: batch.status,
        promotedCount: promotedUserIds.length,
        detainedCount: detainedSet.size,
        undoUntil,
      },
    });

    res.status(201).json({
      data: {
        rolloverId: lockDoc._id,
        promotedCount: promotedUserIds.length,
        detainedCount: detainedSet.size,
        createdOfferings: createdOfferingIds.length,
        undoUntil,
      },
    });
  } catch (err) {
    if (lockDoc) {
      await RolloverBatchModel.updateOne({ _id: lockDoc._id }, { $set: { status: "failed", lockKey: null } }).catch(() => {});
    }
    next(err);
  }
});

router.get("/rollover/history", requireRoles("college_admin", "hod"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const filter: Record<string, unknown> = {};
    if (ctx?.role === "hod" && ctx.departmentId) filter.departmentId = ctx.departmentId;
    const rows = await RolloverBatchModel.find(filter)
      .select("batchId type fromSemester toSemester status undoUntil createdAt undoneAt promotedStudentIds detainedStudentIds")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    const data = rows.map((r: unknown) => {
      const row = r as { status: string; undoUntil?: Date; promotedStudentIds?: unknown[]; detainedStudentIds?: unknown[] };
      return {
        ...row,
        promotedCount: row.promotedStudentIds?.length || 0,
        detainedCount: row.detainedStudentIds?.length || 0,
        canUndo: row.status === "completed" && Boolean(row.undoUntil && new Date(row.undoUntil).getTime() >= Date.now()),
      };
    });
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.post("/rollover/:id/undo", requireRoles("college_admin", "hod"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const rb = await RolloverBatchModel.findById(req.params.id);
    if (!rb) return next(notFound("Rollover batch not found"));
    if (ctx?.role === "hod" && (!ctx.departmentId || String(rb.departmentId) !== String(ctx.departmentId))) {
      return next(forbidden("HOD can only undo rollovers in their own department"));
    }
    if (rb.status !== "completed") return next(badRequest("Only completed rollovers can be undone"));
    if (!rb.undoUntil || new Date(rb.undoUntil).getTime() < Date.now()) {
      return next(badRequest("Rollover undo window has expired"));
    }

    for (const st of (rb.previousStudentStates || []) as Array<{
      profileId: string;
      userId: string;
      currentSemester: number;
      status: string;
      repeatFlag: boolean;
      alumniExpiresAt: Date | null;
    }>) {
      await StudentProfileModel.updateOne(
        { _id: st.profileId },
        { $set: { currentSemester: st.currentSemester, status: st.status, repeatFlag: st.repeatFlag, alumniExpiresAt: st.alumniExpiresAt } }
      );
      await User.updateOne(
        { _id: st.userId },
        { $set: { semester: st.currentSemester, repeatFlag: st.repeatFlag, isReadOnly: st.status === "alumni", alumniUntil: st.alumniExpiresAt } }
      );
    }

    if (rb.batchId && rb.previousBatchState) {
      const prev = rb.previousBatchState as { currentSemester: number; status: string };
      await BatchModel.updateOne({ _id: rb.batchId }, { $set: { currentSemester: prev.currentSemester, status: prev.status } });
    }

    if (rb.createdOfferingIds?.length) {
      await SubjectOfferingModel.updateMany({ _id: { $in: rb.createdOfferingIds } }, { $set: { deletedAt: new Date(), active: false } });
    }

    rb.status = "undone";
    rb.undoneBy = ctx?.userId as never;
    rb.undoneAt = new Date();
    await rb.save();

    await recordAudit({ action: "batch.rollover_undo", entityType: "RolloverBatch", entityId: String(rb._id) });
    res.json({ data: { message: "Rollover undone and previous student states restored" } });
  } catch (err) {
    next(err);
  }
});

/* ---------- D4 & D5: New Academic Year Copy ---------- */
const copyYearSchema = z
  .object({
    sourceSessionId: objectIdSchema,
    targetLabel: z.string().trim().min(4).max(20),
    targetTerm: z.enum(["odd", "even"]),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
  })
  .strict();

router.post("/academic-year/copy", requireRoles("college_admin"), validate({ body: copyYearSchema }), async (req, res, next) => {
  try {
    const { sourceSessionId, targetLabel, targetTerm, startDate, endDate } = req.body;
    const source = await AcademicSessionModel.findOne({ _id: sourceSessionId, deletedAt: null }).lean();
    if (!source) return next(notFound("Source academic session not found"));

    let target = await AcademicSessionModel.findOne({ label: targetLabel, term: targetTerm, deletedAt: null });
    if (!target) {
      target = await AcademicSessionModel.create({ label: targetLabel, term: targetTerm, startDate, endDate, status: "upcoming" });
    }

    const oldOfferings = await SubjectOfferingModel.find({ academicSessionId: sourceSessionId, deletedAt: null }).lean();
    const offeringIdMap = new Map<string, unknown>();
    for (const o of oldOfferings) {
      const off = o as unknown as {
        _id: unknown;
        subjectMasterId?: unknown;
        code: string;
        name: string;
        type: string;
        departmentId: unknown;
        batchId: unknown;
        semesterNumber: number;
        sectionId: unknown;
        teacherId?: unknown;
        coTeacherIds?: unknown[];
        isCommonFirstYear?: boolean;
        sharedBranchCodes?: string[];
      };
      const created = await SubjectOfferingModel.create({
        subjectMasterId: off.subjectMasterId || null,
        code: off.code,
        name: off.name,
        type: off.type,
        departmentId: off.departmentId,
        academicSessionId: target._id,
        batchId: off.batchId,
        semesterNumber: off.semesterNumber,
        sectionId: off.sectionId,
        teacherId: off.teacherId || null,
        coTeacherIds: off.coTeacherIds || [],
        isCommonFirstYear: Boolean(off.isCommonFirstYear),
        sharedBranchCodes: off.sharedBranchCodes || [],
      });
      offeringIdMap.set(String(off._id), created._id);
    }

    const oldSlots = await TimetableSlotModel.find({ academicSessionId: sourceSessionId, active: true, deletedAt: null }).lean();
    let slotsCopied = 0;
    for (const s of oldSlots) {
      const slot = s as unknown as {
        offeringId: unknown;
        sectionId: unknown;
        teacherId: unknown;
        day: string;
        period: number;
        startTime?: string;
        endTime?: string;
        room?: string;
      };
      const mappedOff = offeringIdMap.get(String(slot.offeringId));
      if (!mappedOff) continue;
      await TimetableSlotModel.create({
        academicSessionId: target._id,
        offeringId: mappedOff,
        sectionId: slot.sectionId,
        teacherId: slot.teacherId,
        day: slot.day,
        period: slot.period,
        startTime: slot.startTime || null,
        endTime: slot.endTime || null,
        room: slot.room || null,
        effectiveFrom: startDate,
      });
      slotsCopied++;
    }

    await recordAudit({
      action: "academic_year.copy",
      entityType: "AcademicSession",
      entityId: String(target._id),
      newValue: { sourceSessionId, targetLabel, targetTerm, offeringsCopied: offeringIdMap.size, slotsCopied },
    });

    res.status(201).json({
      data: {
        targetSession: target,
        offeringsCopied: offeringIdMap.size,
        slotsCopied,
      },
    });
  } catch (err) {
    next(err);
  }
});

/* ---------- B5: First-year Common Subjects Shared Across Branches ---------- */
router.patch(
  "/offerings/:id/shared-branches",
  requireRoles("college_admin", "hod"),
  validate({
    params: idParam,
    body: z.object({ isCommonFirstYear: z.boolean(), sharedBranchCodes: z.array(z.string().trim().toUpperCase().min(2).max(20)).max(20) }).strict(),
  }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const offering = await SubjectOfferingModel.findOne({ _id: req.params.id, deletedAt: null });
      if (!offering) return next(notFound("Subject offering not found"));
      if (ctx?.role === "hod" && (!ctx.departmentId || String(offering.departmentId) !== String(ctx.departmentId))) {
        return next(forbidden("HOD can only configure shared branches for their own department"));
      }
      offering.isCommonFirstYear = req.body.isCommonFirstYear;
      offering.sharedBranchCodes = Array.from(new Set(req.body.sharedBranchCodes));
      await offering.save();
      await recordAudit({
        action: "offering.shared_branches_update",
        entityType: "SubjectOffering",
        entityId: String(offering._id),
        newValue: req.body,
      });
      res.json({ data: offering });
    } catch (err) {
      next(err);
    }
  }
);

/* ---------- C1-C5 & B7: Student Lifecycle Events ---------- */
async function isStudentInHodDept(
  student: { departmentId?: unknown; branch?: string | null },
  hodDepartmentId?: string | null
): Promise<boolean> {
  if (!hodDepartmentId) return false;
  if (student.departmentId && String(student.departmentId) === String(hodDepartmentId)) return true;
  if (student.departmentId) return false;
  // Support Excel-imported / legacy students that carry branch string without departmentId
  if (!student.branch) return false;
  const dept = await DepartmentModel.findById(hodDepartmentId).select("code name").lean();
  const d = dept as unknown as { code?: string; name?: string } | null;
  if (!d) return false;
  const norm = student.branch.trim().toLowerCase();
  return norm === (d.code || "").trim().toLowerCase() || norm === (d.name || "").trim().toLowerCase();
}

const lifecycleEventSchema = z
  .object({
    eventType: z.enum(["lateral_entry", "dropout", "tc", "detained", "backlog_enroll", "section_transfer", "branch_transfer", "semester_correction"]),
    effectiveDate: isoDateSchema.optional(),
    reason: z.string().trim().min(3).max(400),
    newBranch: z.string().trim().toUpperCase().max(20).optional(),
    newSectionId: objectIdSchema.optional(),
    newSemester: z.coerce.number().int().min(1).max(12).optional(),
    newBatch: z.string().trim().max(40).optional(),
    backlogOfferingId: objectIdSchema.optional(),
  })
  .strict();

router.post("/students/:id/lifecycle-event", requireRoles("college_admin", "hod"), validate({ params: idParam, body: lifecycleEventSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const student = await User.findOne({ _id: req.params.id, collegeId: ctx?.collegeId, role: "student", deletedAt: null });
    if (!student) return next(notFound("Student not found"));
    if (ctx?.role === "hod" && !(await isStudentInHodDept(student, ctx.departmentId))) {
      return next(forbidden("HOD can only update students in their own department"));
    }

    const effectiveDate = req.body.effectiveDate || getTodayIso();
    const oldValue = {
      branch: student.branch,
      batch: student.batch,
      semester: student.semester,
      status: student.status,
      active: student.active,
      enrollmentStartDate: student.enrollmentStartDate || null,
      exitDate: student.exitDate || null,
    };

    const { eventType } = req.body;
    if (eventType === "lateral_entry") {
      student.enrollmentStartDate = effectiveDate;
      await StudentProfileModel.updateOne({ userId: student._id }, { $set: { enrollmentStartDate: effectiveDate } });
      await EnrollmentModel.updateMany({ studentId: student._id, deletedAt: null }, { $set: { startDate: effectiveDate } });
    } else if (eventType === "dropout" || eventType === "tc") {
      student.exitDate = effectiveDate;
      student.active = false;
      student.status = "suspended";
      await StudentProfileModel.updateOne({ userId: student._id }, { $set: { exitDate: effectiveDate, status: eventType } });
      await EnrollmentModel.updateMany({ studentId: student._id, deletedAt: null }, { $set: { endDate: effectiveDate } });
      await RefreshTokenModel.updateMany({ userId: student._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    } else if (eventType === "detained") {
      student.repeatFlag = true;
      await StudentProfileModel.updateOne({ userId: student._id }, { $set: { status: "detained", repeatFlag: true } });
    } else if (eventType === "backlog_enroll") {
      if (!req.body.backlogOfferingId) return next(badRequest("backlogOfferingId is required"));
      const off = await SubjectOfferingModel.findOne({ _id: req.body.backlogOfferingId, deletedAt: null }).lean();
      if (!off) return next(notFound("Backlog offering not found"));
      await EnrollmentModel.findOneAndUpdate(
        { offeringId: req.body.backlogOfferingId, studentId: student._id },
        {
          $set: {
            academicSessionId: (off as unknown as { academicSessionId: unknown }).academicSessionId,
            status: "repeat",
            isBacklog: true,
            enrolledAt: new Date(`${effectiveDate}T00:00:00Z`),
            deletedAt: null,
          },
        },
        { upsert: true, new: true }
      );
    } else if (eventType === "section_transfer") {
      if (!req.body.newSectionId) return next(badRequest("newSectionId is required"));
      await StudentProfileModel.updateOne({ userId: student._id }, { $set: { sectionId: req.body.newSectionId } });
    } else if (eventType === "branch_transfer") {
      if (!req.body.newBranch) return next(badRequest("newBranch is required"));
      student.branch = req.body.newBranch;
    } else if (eventType === "semester_correction") {
      if (req.body.newSemester) student.semester = req.body.newSemester;
      if (req.body.newBatch) student.batch = req.body.newBatch;
      await StudentProfileModel.updateOne(
        { userId: student._id },
        { $set: { ...(req.body.newSemester ? { currentSemester: req.body.newSemester } : {}) } }
      );
      // B7: Recompute summaries for student's active offerings
      const offs = await EnrollmentModel.find({ studentId: student._id, deletedAt: null }).select("offeringId academicSessionId").lean();
      for (const e of offs) {
        const en = e as unknown as { offeringId: unknown; academicSessionId: unknown };
        await recomputeOfferingSummaries(String(en.offeringId), String(en.academicSessionId), false);
      }
    }

    await student.save();

    const hist = await StudentStatusHistoryModel.create({
      studentId: student._id,
      eventType,
      effectiveDate,
      oldValue,
      newValue: {
        branch: student.branch,
        batch: student.batch,
        semester: student.semester,
        status: student.status,
        enrollmentStartDate: student.enrollmentStartDate || null,
        exitDate: student.exitDate || null,
      },
      reason: req.body.reason,
      performedBy: ctx?.userId,
    });

    await recordAudit({
      action: `student.lifecycle.${eventType}`,
      entityType: "User",
      entityId: String(student._id),
      oldValue,
      newValue: { eventType, effectiveDate, reason: req.body.reason },
    });

    res.status(201).json({ data: { history: hist, studentId: student._id, eventType } });
  } catch (err) {
    next(err);
  }
});

/* ---------- C6: Duplicate Student Merge (Admin only, audited) ---------- */
router.post(
  "/students/merge-duplicates",
  requireRoles("college_admin"),
  validate({
    body: z.object({ primaryUserId: objectIdSchema, duplicateUserId: objectIdSchema, reason: z.string().trim().min(5).max(300) }).strict(),
  }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const { primaryUserId, duplicateUserId, reason } = req.body;
      if (primaryUserId === duplicateUserId) return next(badRequest("Cannot merge a user into themselves"));

      const [primary, dup] = await Promise.all([
        User.findOne({ _id: primaryUserId, collegeId: ctx?.collegeId, role: "student", deletedAt: null }),
        User.findOne({ _id: duplicateUserId, collegeId: ctx?.collegeId, role: "student", deletedAt: null }),
      ]);
      if (!primary || !dup) return next(notFound("Both primary and duplicate student records must exist"));

      await EnrollmentModel.updateMany(
        { studentId: dup._id },
        { $set: { studentId: primary._id } }
      ).catch(() => {});
      await AttendanceCorrectionRequestModel.updateMany(
        { studentId: dup._id },
        { $set: { studentId: primary._id } }
      );

      dup.deletedAt = new Date();
      dup.active = false;
      dup.status = "suspended";
      await dup.save();
      await RefreshTokenModel.updateMany({ userId: dup._id, revokedAt: null }, { $set: { revokedAt: new Date() } });

      await StudentStatusHistoryModel.create({
        studentId: primary._id,
        eventType: "duplicate_merge",
        effectiveDate: getTodayIso(),
        oldValue: { duplicateUserId: String(dup._id), duplicateEmail: dup.email },
        newValue: { mergedInto: String(primary._id) },
        reason,
        performedBy: ctx?.userId,
      });

      await recordAudit({
        action: "student.merge_duplicates",
        entityType: "User",
        entityId: String(primary._id),
        newValue: { duplicateUserId: String(dup._id), reason },
      });

      res.json({ data: { message: "Duplicate student merged and archived safely", primaryUserId, duplicateUserId } });
    } catch (err) {
      next(err);
    }
  }
);

router.get("/students/:id/history", requireRoles("college_admin", "hod", "student"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    if (ctx?.role === "student" && String(ctx.userId) !== req.params.id) {
      return next(forbidden("Students can only view their own lifecycle history"));
    }
    if (ctx?.role === "hod") {
      const target = await User.findOne({ _id: req.params.id, collegeId: ctx.collegeId, deletedAt: null })
        .select("departmentId branch")
        .lean();
      if (!target) return next(notFound("Student not found"));
      if (!(await isStudentInHodDept(target as { departmentId?: unknown; branch?: string | null }, ctx.departmentId))) {
        return next(forbidden("HOD can only view lifecycle history in their own department"));
      }
    }
    const data = await StudentStatusHistoryModel.find({ studentId: req.params.id })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

export default router;
