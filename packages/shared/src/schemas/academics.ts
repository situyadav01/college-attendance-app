import { z } from "zod";
import { DAYS } from "../constants/roles";
import { isoDateSchema, objectIdSchema } from "./common";

/* ---------- Academics ---------- */
export const createDepartmentSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,15}$/),
    hodUserId: objectIdSchema.optional().nullable(),
  })
  .strict();

export const createAcademicSessionSchema = z
  .object({
    label: z.string().trim().regex(/^\d{4}-\d{2}$/, "Format must be YYYY-YY, e.g. 2026-27"),
    term: z.enum(["odd", "even"]),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
  })
  .strict()
  .refine((v) => v.endDate > v.startDate, {
    message: "endDate must be after startDate",
    path: ["endDate"],
  });

export const createBatchSchema = z
  .object({
    departmentId: objectIdSchema,
    label: z.string().trim().min(3).max(30),
    startYear: z.coerce.number().int().min(2000).max(2100),
    endYear: z.coerce.number().int().min(2000).max(2105),
    currentSemester: z.coerce.number().int().min(1).max(12).default(1),
  })
  .strict()
  .refine((v) => v.endYear > v.startYear, {
    message: "endYear must be after startYear",
    path: ["endYear"],
  });

export const createSectionSchema = z
  .object({
    departmentId: objectIdSchema,
    batchId: objectIdSchema,
    semesterNumber: z.coerce.number().int().min(1).max(12),
    name: z.string().trim().toUpperCase().min(1).max(20),
    type: z.enum(["theory", "lab"]).default("theory"),
    parentSectionId: objectIdSchema.optional().nullable(),
  })
  .strict();

export const createSubjectMasterSchema = z
  .object({
    code: z.string().trim().toUpperCase().min(2).max(20),
    name: z.string().trim().min(2).max(160),
    branchCode: z.string().trim().toUpperCase().min(2).max(20),
    semester: z.coerce.number().int().min(1).max(12),
    credits: z.coerce.number().min(0).max(20).default(3),
    type: z.enum(["theory", "lab"]).default("theory"),
    syllabusVersion: z.string().trim().min(1).max(30).default("V1"),
  })
  .strict();

export const createSubjectOfferingSchema = z
  .object({
    subjectMasterId: objectIdSchema.optional().nullable(),
    code: z.string().trim().toUpperCase().min(2).max(20),
    name: z.string().trim().min(2).max(160),
    type: z.enum(["theory", "lab"]).default("theory"),
    departmentId: objectIdSchema,
    academicSessionId: objectIdSchema,
    batchId: objectIdSchema,
    semesterNumber: z.coerce.number().int().min(1).max(12),
    sectionId: objectIdSchema,
    teacherId: objectIdSchema.optional().nullable(),
  })
  .strict();

export const enrollStudentsSchema = z
  .object({
    studentIds: z.array(objectIdSchema).min(1).max(500),
    status: z.enum(["enrolled", "repeat"]).default("enrolled"),
  })
  .strict();

export const rolloverBatchSchema = z
  .object({
    detainStudentIds: z.array(objectIdSchema).default([]),
    targetSemester: z.coerce.number().int().min(1).max(12).optional(),
    graduate: z.boolean().default(false),
  })
  .strict();

/* ---------- Timetable & Calendar ---------- */
export const createTimetableSlotSchema = z
  .object({
    academicSessionId: objectIdSchema,
    offeringId: objectIdSchema,
    sectionId: objectIdSchema,
    teacherId: objectIdSchema,
    day: z.enum(DAYS),
    period: z.coerce.number().int().min(1).max(12),
    startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    room: z.string().trim().max(40).optional(),
    effectiveFrom: isoDateSchema.optional(),
    effectiveTo: isoDateSchema.optional().nullable(),
  })
  .strict();

export const createCalendarEventSchema = z
  .object({
    academicSessionId: objectIdSchema.optional().nullable(),
    date: isoDateSchema,
    endDate: isoDateSchema.optional(),
    type: z.enum(["holiday", "exam", "event"]),
    title: z.string().trim().min(2).max(160),
    departmentId: objectIdSchema.optional().nullable(),
  })
  .strict();

export const createSubstituteSchema = z
  .object({
    timetableSlotId: objectIdSchema,
    date: isoDateSchema,
    substituteTeacherId: objectIdSchema,
    reason: z.string().trim().min(2).max(240),
  })
  .strict();

/* ---------- Attendance Engine (Phase 4) ---------- */
export const attendanceStatusEnum = z.enum(["present", "absent", "leave"]);

export const markAttendanceSessionSchema = z
  .object({
    offeringId: objectIdSchema,
    date: isoDateSchema,
    period: z.coerce.number().int().min(1).max(12),
    startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    isExtraClass: z.boolean().default(false),
    topic: z.string().trim().max(240).optional(),
    clientUpdatedAt: z.string().optional(),
    expectedVersion: z.coerce.number().int().min(1).optional(),
    records: z
      .array(
        z
          .object({
            studentId: objectIdSchema,
            status: attendanceStatusEnum,
            remark: z.string().trim().max(160).optional(),
          })
          .strict()
      )
      .min(1)
      .max(500),
  })
  .strict();

export const createCorrectionRequestSchema = z
  .object({
    sessionId: objectIdSchema,
    studentId: objectIdSchema.optional(),
    proposedStatus: attendanceStatusEnum.optional(),
    proposedRecords: z
      .array(
        z
          .object({
            studentId: objectIdSchema,
            status: attendanceStatusEnum,
          })
          .strict()
      )
      .optional(),
    reason: z.string().trim().min(5, "Please provide a clear reason").max(500),
  })
  .strict();

export const reviewRequestSchema = z
  .object({
    decision: z.enum(["approved", "rejected"]),
    reviewNote: z.string().trim().max(400).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.decision === "rejected" && (!v.reviewNote || v.reviewNote.trim().length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reviewNote"],
        message: "A rejection reason (at least 3 characters) is required",
      });
    }
  });

export const rejectUserSchema = z
  .object({
    reason: z.string().trim().min(3, "Rejection reason (at least 3 characters) is required").max(400),
  })
  .strict();

export const createLeaveRequestSchema = z
  .object({
    fromDate: isoDateSchema,
    toDate: isoDateSchema,
    type: z.enum(["medical", "personal", "official"]),
    reason: z.string().trim().min(5).max(500),
    attachmentUrl: z.string().url().optional(),
  })
  .strict()
  .refine((v) => v.toDate >= v.fromDate, {
    message: "toDate cannot be earlier than fromDate",
    path: ["toDate"],
  });
