import { Router } from "express";
import {
  createCalendarEventSchema,
  createSubstituteSchema,
  createTimetableSlotSchema,
  DAYS,
  objectIdSchema,
  reviewRequestSchema,
} from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { badRequest, conflict, forbidden, notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { recordAudit } from "../audit/audit.service";
import { CollegeModel } from "../colleges/college.model";
import { SubjectOfferingModel } from "../academics/models";
import { AttendanceSessionModel } from "../attendance/models";
import { getTodayIso, recomputeOfferingSummaries } from "../attendance/attendance.service";
import { CalendarEventModel, SubstituteAssignmentModel, TimetableSlotModel } from "./models";

const router = Router();
router.use(authenticateV2);

const idParam = z.object({ id: objectIdSchema }).strict();

const slotQuerySchema = z
  .object({
    sectionId: objectIdSchema.optional(),
    academicSessionId: objectIdSchema.optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  })
  .strict();

function effectiveDateClause(dateIso: string) {
  return {
    $and: [
      { $or: [{ effectiveFrom: null }, { effectiveFrom: "" }, { effectiveFrom: { $lte: dateIso } }] },
      { $or: [{ effectiveTo: null }, { effectiveTo: "" }, { effectiveTo: { $gte: dateIso } }] },
    ],
  };
}

router.get("/slots", authorizePermission("timetable", "read"), validate({ query: slotQuerySchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const filter: Record<string, unknown> = { deletedAt: null, active: true };
    if (req.query.sectionId) filter.sectionId = req.query.sectionId;
    if (req.query.academicSessionId) filter.academicSessionId = req.query.academicSessionId;
    if (ctx?.role === "teacher") filter.teacherId = ctx.userId;
    if (typeof req.query.date === "string") {
      Object.assign(filter, effectiveDateClause(req.query.date));
    }

    const data = await TimetableSlotModel.find(filter)
      .populate("offeringId", "code name type semesterNumber departmentId")
      .populate("sectionId", "name type semesterNumber")
      .populate("teacherId", "name")
      .sort({ day: 1, period: 1 })
      .limit(200)
      .lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.post("/slots", authorizePermission("timetable", "create"), validate({ body: createTimetableSlotSchema }), async (req, res, next) => {
  try {
    // Explicit conflict check for clear error message (also backed by unique DB indexes)
    const teacherConflict = await TimetableSlotModel.findOne({
      academicSessionId: req.body.academicSessionId,
      teacherId: req.body.teacherId,
      day: req.body.day,
      period: req.body.period,
      active: true,
      deletedAt: null,
    }).lean();
    if (teacherConflict) {
      return next(conflict("Teacher is already assigned to another class at this day and period"));
    }

    const sectionConflict = await TimetableSlotModel.findOne({
      academicSessionId: req.body.academicSessionId,
      sectionId: req.body.sectionId,
      day: req.body.day,
      period: req.body.period,
      active: true,
      deletedAt: null,
    }).lean();
    if (sectionConflict) {
      return next(conflict("This section already has a class scheduled at this day and period"));
    }

    const slot = await TimetableSlotModel.create(req.body);
    await recordAudit({ action: "timetable_slot.create", entityType: "TimetableSlot", entityId: String(slot._id), newValue: req.body });
    res.status(201).json({ data: slot });
  } catch (err) {
    next(err);
  }
});

router.delete("/slots/:id", authorizePermission("timetable", "delete"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const slot = await TimetableSlotModel.findOneAndUpdate(
      { _id: req.params.id, deletedAt: null },
      { $set: { deletedAt: new Date(), active: false } },
      { new: true }
    );
    if (!slot) return next(notFound("Timetable slot not found"));
    await recordAudit({ action: "timetable_slot.delete", entityType: "TimetableSlot", entityId: String(slot._id) });
    res.json({ data: slot });
  } catch (err) {
    next(err);
  }
});

// B12: Effective-date end a timetable slot without altering past history
router.post(
  "/slots/:id/end-date",
  authorizePermission("timetable", "update"),
  validate({
    params: idParam,
    body: z.object({ effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict(),
  }),
  async (req, res, next) => {
    try {
      const slot = await TimetableSlotModel.findOneAndUpdate(
        { _id: req.params.id, deletedAt: null },
        { $set: { effectiveTo: req.body.effectiveTo } },
        { new: true }
      );
      if (!slot) return next(notFound("Timetable slot not found"));
      await recordAudit({
        action: "timetable_slot.end_date",
        entityType: "TimetableSlot",
        entityId: String(slot._id),
        newValue: { effectiveTo: req.body.effectiveTo },
      });
      res.json({ data: slot });
    } catch (err) {
      next(err);
    }
  }
);

router.get("/today", authorizePermission("timetable", "read"), async (req, res, next) => {
  try {
    const ctx = getContext();
    const college = ctx?.collegeId ? await CollegeModel.findById(ctx.collegeId).select("settings.timezone").lean() : null;
    const tz = (college as unknown as { settings?: { timezone?: string } } | null)?.settings?.timezone || "Asia/Kolkata";
    // F5: Default strictly to server Asia/Kolkata date, never UTC
    const date = typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : getTodayIso(tz);
    const dayNames = ["Sun", ...DAYS];
    const day = dayNames[new Date(`${date}T00:00:00Z`).getUTCDay()];

    if (day === "Sun") return res.json({ data: { date, day, classes: [], groups: {} } });

    const [regular, subs] = await Promise.all([
      TimetableSlotModel.find({
        teacherId: ctx?.userId,
        day,
        active: true,
        deletedAt: null,
        ...effectiveDateClause(date),
      })
        .populate("offeringId", "code name type sectionId semesterNumber departmentId")
        .populate("sectionId", "name type semesterNumber")
        .sort({ period: 1 })
        .lean(),
      SubstituteAssignmentModel.find({
        date,
        substituteTeacherId: ctx?.userId,
        status: "approved",
        deletedAt: null,
      })
        .populate({
          path: "timetableSlotId",
          populate: [
            { path: "offeringId", select: "code name type sectionId semesterNumber departmentId" },
            { path: "sectionId", select: "name type semesterNumber" },
          ],
        })
        .lean(),
    ]);

    // A5: Enrich & group classes cleanly across sections/branches/semesters
    const decorate = (entry: Record<string, unknown>, isSubstitute: boolean, substituteReason?: string) => {
      const off = entry.offeringId as { code?: string; semesterNumber?: number } | undefined;
      const sec = entry.sectionId as { name?: string; semesterNumber?: number } | undefined;
      const sem = off?.semesterNumber ?? sec?.semesterNumber ?? "";
      const classGroup = `${sec?.name || "Sec"} · Sem ${sem || "-"}`;
      return {
        ...entry,
        isSubstitute,
        ...(substituteReason ? { substituteReason } : {}),
        classGroup,
      };
    };

    const merged = [
      ...regular.map((r) => decorate(r as unknown as Record<string, unknown>, false)),
      ...subs
        .filter((s) => s.timetableSlotId)
        .map((s) => decorate(s.timetableSlotId as unknown as Record<string, unknown>, true, s.reason)),
    ].sort((a, b) => Number((a as { period?: number }).period || 0) - Number((b as { period?: number }).period || 0));

    const groups: Record<string, unknown[]> = {};
    for (const cls of merged) {
      const key = String((cls as { classGroup?: string }).classGroup || "Other");
      groups[key] = groups[key] || [];
      groups[key].push(cls);
    }
    res.json({ data: { date, day, timezone: tz, classes: merged, groups } });
  } catch (err) {
    next(err);
  }
});

/* ---------- Calendar Events (Holidays / Exams) ---------- */
const calendarQuerySchema = z
  .object({
    type: z.enum(["holiday", "exam", "event"]).optional(),
  })
  .strict();

router.get("/calendar", authorizePermission("calendar_events", "read"), validate({ query: calendarQuerySchema }), async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = { deletedAt: null };
    if (req.query.type) filter.type = req.query.type;
    const data = await CalendarEventModel.find(filter).sort({ date: 1 }).limit(200).lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.post("/calendar", authorizePermission("calendar_events", "create"), validate({ body: createCalendarEventSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const event = await CalendarEventModel.create(req.body);

    // B8: If a holiday is declared after attendance was already marked, flag affected sessions & recompute summaries
    let flaggedSessions = 0;
    let affectedOfferings = 0;
    if (req.body.type === "holiday") {
      const fromDate = req.body.date;
      const toDate = req.body.endDate || req.body.date;
      const sessionFilter: Record<string, unknown> = {
        deletedAt: null,
        date: { $gte: fromDate, $lte: toDate },
      };
      if (req.body.departmentId) {
        const deptOffs = await SubjectOfferingModel.find({
          departmentId: req.body.departmentId,
          deletedAt: null,
        })
          .select("_id")
          .lean();
        sessionFilter.offeringId = { $in: deptOffs.map((o: unknown) => (o as { _id: unknown })._id) };
      }

      const affected = await AttendanceSessionModel.find(sessionFilter)
        .select("_id offeringId academicSessionId")
        .lean();
      if (affected.length > 0) {
        await AttendanceSessionModel.updateMany(
          { _id: { $in: affected.map((a: unknown) => (a as { _id: unknown })._id) } },
          { $set: { flaggedHoliday: true, flaggedHolidayTitle: req.body.title } }
        );
        flaggedSessions = affected.length;

        const college = ctx?.collegeId ? await CollegeModel.findById(ctx.collegeId).select("settings.leaveCountsAsPresent").lean() : null;
        const leaveCounts = Boolean(
          (college as unknown as { settings?: { leaveCountsAsPresent?: boolean } } | null)?.settings?.leaveCountsAsPresent
        );
        const uniqueOfferings = new Map<string, string>();
        for (const a of affected) {
          const row = a as unknown as { offeringId: unknown; academicSessionId: unknown };
          uniqueOfferings.set(String(row.offeringId), String(row.academicSessionId));
        }
        for (const [offId, sessId] of uniqueOfferings.entries()) {
          await recomputeOfferingSummaries(offId, sessId, leaveCounts);
        }
        affectedOfferings = uniqueOfferings.size;
      }
    }

    await recordAudit({
      action: "calendar_event.create",
      entityType: "CalendarEvent",
      entityId: String(event._id),
      newValue: { ...req.body, flaggedSessions, affectedOfferings },
    });
    res.status(201).json({ data: event, flaggedSessions, affectedOfferings });
  } catch (err) {
    next(err);
  }
});

router.delete("/calendar/:id", authorizePermission("calendar_events", "delete"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const event = await CalendarEventModel.findOneAndUpdate(
      { _id: req.params.id, deletedAt: null },
      { $set: { deletedAt: new Date() } },
      { new: true }
    );
    if (!event) return next(notFound("Calendar event not found"));

    // Clear holiday flags and restore summaries when a holiday is removed
    if (event.type === "holiday") {
      const fromDate = event.date;
      const toDate = event.endDate || event.date;
      const affected = await AttendanceSessionModel.find({
        deletedAt: null,
        flaggedHoliday: true,
        date: { $gte: fromDate, $lte: toDate },
      })
        .select("_id offeringId academicSessionId")
        .lean();
      if (affected.length > 0) {
        await AttendanceSessionModel.updateMany(
          { _id: { $in: affected.map((a: unknown) => (a as { _id: unknown })._id) } },
          { $set: { flaggedHoliday: false, flaggedHolidayTitle: "" } }
        );
        const college = ctx?.collegeId ? await CollegeModel.findById(ctx.collegeId).select("settings.leaveCountsAsPresent").lean() : null;
        const leaveCounts = Boolean(
          (college as unknown as { settings?: { leaveCountsAsPresent?: boolean } } | null)?.settings?.leaveCountsAsPresent
        );
        const uniqueOfferings = new Map<string, string>();
        for (const a of affected) {
          const row = a as unknown as { offeringId: unknown; academicSessionId: unknown };
          uniqueOfferings.set(String(row.offeringId), String(row.academicSessionId));
        }
        for (const [offId, sessId] of uniqueOfferings.entries()) {
          await recomputeOfferingSummaries(offId, sessId, leaveCounts);
        }
      }
    }

    await recordAudit({ action: "calendar_event.delete", entityType: "CalendarEvent", entityId: String(event._id) });
    res.json({ data: event });
  } catch (err) {
    next(err);
  }
});

/* ---------- Substitutes (list, request/create, HOD approval) ---------- */
router.get("/substitutes", authorizePermission("substitutes", "read"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const filter: Record<string, unknown> = { deletedAt: null };
    if (ctx?.role === "teacher") {
      filter.$or = [{ originalTeacherId: ctx.userId }, { substituteTeacherId: ctx.userId }];
    }
    const data = await SubstituteAssignmentModel.find(filter)
      .populate("originalTeacherId", "name email")
      .populate("substituteTeacherId", "name email")
      .populate("timetableSlotId", "day period offeringId")
      .sort({ date: -1 })
      .limit(100)
      .lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.post("/substitutes", authorizePermission("substitutes", "create"), validate({ body: createSubstituteSchema }), async (req, res, next) => {
  try {
    const slot = await TimetableSlotModel.findOne({ _id: req.body.timetableSlotId, deletedAt: null }).lean();
    if (!slot) return next(notFound("Timetable slot not found"));

    const ctx = getContext();
    if (ctx?.role === "hod") {
      const off = await SubjectOfferingModel.findById((slot as unknown as { offeringId: unknown }).offeringId).select("departmentId").lean();
      if (!ctx.departmentId || String((off as unknown as { departmentId?: unknown } | null)?.departmentId) !== String(ctx.departmentId)) {
        return next(forbidden("HOD can only assign substitutes in their own department"));
      }
    }

    const doc = await SubstituteAssignmentModel.create({
      ...req.body,
      originalTeacherId: (slot as unknown as { teacherId: unknown }).teacherId,
      approvedBy: ctx?.userId,
      status: "approved",
    });
    await recordAudit({ action: "substitute.create", entityType: "SubstituteAssignment", entityId: String(doc._id), newValue: req.body });
    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

router.post(
  "/substitutes/:id/review",
  authorizePermission("substitutes", "approve"),
  validate({ params: idParam, body: reviewRequestSchema }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const doc = await SubstituteAssignmentModel.findById(req.params.id);
      if (!doc) return next(notFound("Substitute assignment not found"));
      if (doc.status !== "pending") return next(badRequest("Substitute assignment already reviewed"));
      doc.status = req.body.decision;
      doc.approvedBy = ctx?.userId as never;
      await doc.save();
      await recordAudit({
        action: `substitute.${doc.status}`,
        entityType: "SubstituteAssignment",
        entityId: String(doc._id),
      });
      res.json({ data: doc });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
