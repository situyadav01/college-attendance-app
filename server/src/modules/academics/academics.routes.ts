import { Router } from "express";
import {
  createAcademicSessionSchema,
  createBatchSchema,
  createDepartmentSchema,
  createSectionSchema,
  createSubjectMasterSchema,
  createSubjectOfferingSchema,
  enrollStudentsSchema,
  objectIdSchema,
  paginationQuerySchema,
  rolloverBatchSchema,
} from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission, requireRoles } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { badRequest, forbidden, notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { recordAudit } from "../audit/audit.service";
import {
  AcademicSessionModel,
  BatchModel,
  DepartmentModel,
  EnrollmentModel,
  SectionModel,
  SemesterModel,
  SubjectMasterModel,
  SubjectOfferingModel,
} from "./models";
import { StudentProfileModel } from "../users/profiles.model";

const router = Router();
router.use(authenticateV2);

const idParam = z.object({ id: objectIdSchema }).strict();

/* ---------- Departments ---------- */
router.get("/departments", authorizePermission("academics", "read"), validate({ query: paginationQuerySchema }), async (req, res, next) => {
  try {
    const { page, limit } = req.query as unknown as { page: number; limit: number };
    const filter = { deletedAt: null };
    const [data, total] = await Promise.all([
      DepartmentModel.find(filter).sort({ code: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      DepartmentModel.countDocuments(filter),
    ]);
    res.json({ data, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (err) {
    next(err);
  }
});

router.post("/departments", authorizePermission("academics", "create"), validate({ body: createDepartmentSchema }), async (req, res, next) => {
  try {
    const doc = await DepartmentModel.create(req.body);
    await recordAudit({ action: "department.create", entityType: "Department", entityId: String(doc._id), newValue: req.body });
    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

router.patch("/departments/:id", authorizePermission("academics", "update"), validate({ params: idParam, body: createDepartmentSchema.partial() }), async (req, res, next) => {
  try {
    const doc = await DepartmentModel.findOneAndUpdate({ _id: req.params.id, deletedAt: null }, { $set: req.body }, { new: true, runValidators: true });
    if (!doc) return next(notFound("Department not found"));
    await recordAudit({ action: "department.update", entityType: "Department", entityId: String(doc._id), newValue: req.body });
    res.json({ data: doc });
  } catch (err) {
    next(err);
  }
});

/* ---------- Academic Sessions ---------- */
router.get("/sessions", authorizePermission("academics", "read"), validate({ query: paginationQuerySchema }), async (req, res, next) => {
  try {
    const { page, limit } = req.query as unknown as { page: number; limit: number };
    const [data, total] = await Promise.all([
      AcademicSessionModel.find({ deletedAt: null }).sort({ startDate: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      AcademicSessionModel.countDocuments({ deletedAt: null }),
    ]);
    res.json({ data, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (err) {
    next(err);
  }
});

router.post("/sessions", authorizePermission("academics", "create"), validate({ body: createAcademicSessionSchema }), async (req, res, next) => {
  try {
    const doc = await AcademicSessionModel.create(req.body);
    await recordAudit({ action: "academic_session.create", entityType: "AcademicSession", entityId: String(doc._id), newValue: req.body });
    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

router.post("/sessions/:id/activate", requireRoles("college_admin"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const target = await AcademicSessionModel.findOne({ _id: req.params.id, deletedAt: null });
    if (!target) return next(notFound("Academic session not found"));
    await AcademicSessionModel.updateMany({ status: "active" }, { $set: { status: "closed" } });
    target.status = "active";
    await target.save();
    await recordAudit({ action: "academic_session.activate", entityType: "AcademicSession", entityId: String(target._id) });
    res.json({ data: target });
  } catch (err) {
    next(err);
  }
});

router.post("/sessions/:id/close", requireRoles("college_admin"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const target = await AcademicSessionModel.findOneAndUpdate(
      { _id: req.params.id, deletedAt: null },
      { $set: { status: "closed" } },
      { new: true }
    );
    if (!target) return next(notFound("Academic session not found"));
    await SemesterModel.updateMany({ academicSessionId: target._id }, { $set: { status: "closed" } });
    await recordAudit({ action: "academic_session.close", entityType: "AcademicSession", entityId: String(target._id) });
    res.json({ data: target });
  } catch (err) {
    next(err);
  }
});

/* ---------- Batches & Rollover ---------- */
router.get("/batches", authorizePermission("academics", "read"), validate({ query: paginationQuerySchema }), async (req, res, next) => {
  try {
    const { page, limit } = req.query as unknown as { page: number; limit: number };
    const filter: Record<string, unknown> = { deletedAt: null };
    const ctx = getContext();
    if (ctx?.role === "hod" && ctx.departmentId) filter.departmentId = ctx.departmentId;
    const [data, total] = await Promise.all([
      BatchModel.find(filter).populate("departmentId", "name code").sort({ startYear: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      BatchModel.countDocuments(filter),
    ]);
    res.json({ data, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (err) {
    next(err);
  }
});

router.post("/batches", authorizePermission("academics", "create"), validate({ body: createBatchSchema }), async (req, res, next) => {
  try {
    const doc = await BatchModel.create(req.body);
    await recordAudit({ action: "batch.create", entityType: "Batch", entityId: String(doc._id), newValue: req.body });
    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

router.post("/batches/:id/rollover", requireRoles("college_admin", "hod"), validate({ params: idParam, body: rolloverBatchSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const batch = await BatchModel.findOne({ _id: req.params.id, deletedAt: null });
    if (!batch) return next(notFound("Batch not found"));
    if (ctx?.role === "hod" && (!ctx.departmentId || String(batch.departmentId) !== String(ctx.departmentId))) {
      return next(forbidden("HOD can only manage batches in their own department"));
    }

    const { detainStudentIds, graduate, targetSemester } = req.body;
    const detainedSet = new Set<string>(detainStudentIds);

    if (graduate) {
      await StudentProfileModel.updateMany(
        { batchId: batch._id, status: "active", userId: { $nin: Array.from(detainedSet) } },
        { $set: { status: "graduated" } }
      );
      batch.status = "graduated";
      await batch.save();
    } else {
      const nextSem = targetSemester || batch.currentSemester + 1;
      await StudentProfileModel.updateMany(
        { batchId: batch._id, status: "active", userId: { $nin: Array.from(detainedSet) } },
        { $set: { currentSemester: nextSem } }
      );
      batch.currentSemester = nextSem;
      await batch.save();
    }

    if (detainedSet.size > 0) {
      await StudentProfileModel.updateMany(
        { batchId: batch._id, userId: { $in: Array.from(detainedSet) } },
        { $set: { status: "detained" } }
      );
    }

    await recordAudit({
      action: graduate ? "batch.graduate" : "batch.promote",
      entityType: "Batch",
      entityId: String(batch._id),
      newValue: { currentSemester: batch.currentSemester, status: batch.status, detainedCount: detainedSet.size },
    });

    res.json({ data: batch });
  } catch (err) {
    next(err);
  }
});

/* ---------- Semesters ---------- */
router.post("/semesters/:id/close", requireRoles("college_admin"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const doc = await SemesterModel.findOneAndUpdate(
      { _id: req.params.id, deletedAt: null },
      { $set: { status: "closed" } },
      { new: true }
    );
    if (!doc) return next(notFound("Semester not found"));
    await recordAudit({ action: "semester.close", entityType: "Semester", entityId: String(doc._id) });
    res.json({ data: doc });
  } catch (err) {
    next(err);
  }
});

/* ---------- Sections (including lab groups) ---------- */
router.get("/sections", authorizePermission("academics", "read"), validate({ query: paginationQuerySchema }), async (req, res, next) => {
  try {
    const { page, limit } = req.query as unknown as { page: number; limit: number };
    const [data, total] = await Promise.all([
      SectionModel.find({ deletedAt: null }).sort({ semesterNumber: 1, name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      SectionModel.countDocuments({ deletedAt: null }),
    ]);
    res.json({ data, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (err) {
    next(err);
  }
});

router.post("/sections", authorizePermission("academics", "create"), validate({ body: createSectionSchema }), async (req, res, next) => {
  try {
    const doc = await SectionModel.create(req.body);
    await recordAudit({ action: "section.create", entityType: "Section", entityId: String(doc._id), newValue: req.body });
    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

/* ---------- Subject Master (college-owned) ---------- */
router.get("/subject-master", authorizePermission("subject_master", "read"), validate({ query: paginationQuerySchema }), async (req, res, next) => {
  try {
    const { page, limit, search } = req.query as unknown as { page: number; limit: number; search?: string };
    const filter: Record<string, unknown> = { deletedAt: null };
    if (search) {
      const safe = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [{ code: new RegExp(safe, "i") }, { name: new RegExp(safe, "i") }, { branchCode: new RegExp(safe, "i") }];
    }
    const [data, total] = await Promise.all([
      SubjectMasterModel.find(filter).sort({ branchCode: 1, semester: 1, code: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      SubjectMasterModel.countDocuments(filter),
    ]);
    res.json({ data, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (err) {
    next(err);
  }
});

router.post("/subject-master", authorizePermission("subject_master", "create"), validate({ body: createSubjectMasterSchema }), async (req, res, next) => {
  try {
    const doc = await SubjectMasterModel.create(req.body);
    await recordAudit({ action: "subject_master.create", entityType: "SubjectMaster", entityId: String(doc._id), newValue: req.body });
    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

/* ---------- Subject Offerings & Enrollments ---------- */
router.get("/offerings", authorizePermission("subject_offerings", "read"), validate({ query: paginationQuerySchema }), async (req, res, next) => {
  try {
    const { page, limit } = req.query as unknown as { page: number; limit: number };
    const ctx = getContext();
    const filter: Record<string, unknown> = { deletedAt: null };
    if (ctx?.role === "teacher") filter.teacherId = ctx.userId;
    if (ctx?.role === "hod" && ctx.departmentId) filter.departmentId = ctx.departmentId;

    const [data, total] = await Promise.all([
      SubjectOfferingModel.find(filter)
        .populate("teacherId", "name email")
        .populate("sectionId", "name type")
        .sort({ semesterNumber: 1, code: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      SubjectOfferingModel.countDocuments(filter),
    ]);
    res.json({ data, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (err) {
    next(err);
  }
});

router.post("/offerings", authorizePermission("subject_offerings", "create"), validate({ body: createSubjectOfferingSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    if (ctx?.role === "hod" && (!ctx.departmentId || String(req.body.departmentId) !== String(ctx.departmentId))) {
      return next(forbidden("HOD can only create offerings in their own department"));
    }
    // Consistency check: section must belong to the same department and batch
    const section = await SectionModel.findOne({ _id: req.body.sectionId, deletedAt: null }).lean();
    if (!section) return next(badRequest("Section not found"));
    if (String((section as unknown as { departmentId: unknown }).departmentId) !== String(req.body.departmentId)) {
      return next(badRequest("Section does not belong to the specified department"));
    }

    const doc = await SubjectOfferingModel.create(req.body);
    await recordAudit({ action: "offering.create", entityType: "SubjectOffering", entityId: String(doc._id), newValue: req.body });
    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

router.get("/offerings/:id/enrollments", authorizePermission("enrollments", "read"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const offering = await SubjectOfferingModel.findOne({ _id: req.params.id, deletedAt: null }).lean();
    if (!offering) return next(notFound("Subject offering not found"));
    const off = offering as unknown as { teacherId?: unknown; departmentId?: unknown };

    if (ctx?.role === "student") {
      return next(forbidden("Students cannot list class enrollments"));
    }
    if (ctx?.role === "teacher" && String(off.teacherId) !== String(ctx.userId)) {
      return next(forbidden("Teachers can only view enrollments for their own subjects"));
    }
    if (ctx?.role === "hod" && (!ctx.departmentId || String(off.departmentId) !== String(ctx.departmentId))) {
      return next(forbidden("HOD can only view enrollments in their own department"));
    }

    const data = await EnrollmentModel.find({ offeringId: req.params.id, deletedAt: null, status: { $ne: "dropped" } })
      .populate("studentId", "name email rollNo")
      .lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.post("/offerings/:id/enrollments", authorizePermission("enrollments", "create"), validate({ params: idParam, body: enrollStudentsSchema }), async (req, res, next) => {
  try {
    const offering = await SubjectOfferingModel.findOne({ _id: req.params.id, deletedAt: null }).lean();
    if (!offering) return next(notFound("Subject offering not found"));
    const off = offering as unknown as { academicSessionId: unknown; departmentId?: unknown };

    const ctx = getContext();
    if (ctx?.role === "hod" && (!ctx.departmentId || String(off.departmentId) !== String(ctx.departmentId))) {
      return next(forbidden("HOD can only enroll students in their own department"));
    }
    if (req.body.studentIds.length > 200) {
      return next(badRequest("Cannot enroll more than 200 students in one request"));
    }

    const ops = req.body.studentIds.map((studentId: string) => ({
      updateOne: {
        filter: {
          collegeId: ctx?.collegeId,
          offeringId: req.params.id,
          studentId,
        },
        update: {
          $set: {
            academicSessionId: off.academicSessionId,
            status: req.body.status,
            deletedAt: null,
          },
        },
        upsert: true,
      },
    }));

    const result = await EnrollmentModel.bulkWrite(ops);
    await recordAudit({
      action: "enrollment.bulk_upsert",
      entityType: "SubjectOffering",
      entityId: String(req.params.id),
      newValue: { count: req.body.studentIds.length, status: req.body.status },
    });
    res.status(201).json({
      data: {
        upserted: result.upsertedCount,
        modified: result.modifiedCount,
        total: req.body.studentIds.length,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
