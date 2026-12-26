import { Router } from "express";
import {
  createCalendarEventSchema,
  createSubstituteSchema,
  createTimetableSlotSchema,
  DAYS,
  objectIdSchema,
} from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { conflict, notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { recordAudit } from "../audit/audit.service";
import { CalendarEventModel, SubstituteAssignmentModel, TimetableSlotModel } from "./models";

const router = Router();
router.use(authenticateV2);

const idParam = z.object({ id: objectIdSchema }).strict();

router.get("/slots", authorizePermission("timetable", "read"), async (req, res, next) => {
  try {
    const ctx = getContext();
    const filter: Record<string, unknown> = { deletedAt: null, active: true };
    if (req.query.sectionId) filter.sectionId = req.query.sectionId;
    if (req.query.academicSessionId) filter.academicSessionId = req.query.academicSessionId;
    if (ctx?.role === "teacher") filter.teacherId = ctx.userId;

    const data = await TimetableSlotModel.find(filter)
      .populate("offeringId", "code name type")
      .populate("sectionId", "name type")
      .populate("teacherId", "name")
      .sort({ day: 1, period: 1 })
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

router.get("/today", authorizePermission("timetable", "read"), async (req, res, next) => {
  try {
    const date = typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : new Date().toISOString().slice(0, 10);
    const dayNames = ["Sun", ...DAYS];
    const day = dayNames[new Date(`${date}T00:00:00Z`).getUTCDay()];
    const ctx = getContext();

    if (day === "Sun") return res.json({ data: { date, day, classes: [] } });

    const [regular, subs] = await Promise.all([
      TimetableSlotModel.find({ teacherId: ctx?.userId, day, active: true, deletedAt: null })
        .populate("offeringId", "code name type sectionId")
        .populate("sectionId", "name type")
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
            { path: "offeringId", select: "code name type sectionId" },
            { path: "sectionId", select: "name type" },
          ],
        })
        .lean(),
    ]);

    const merged = [
      ...regular.map((r) => ({ ...r, isSubstitute: false })),
      ...subs
        .filter((s) => s.timetableSlotId)
        .map((s) => ({ ...(s.timetableSlotId as Record<string, unknown>), isSubstitute: true, substituteReason: s.reason })),
    ];
    res.json({ data: { date, day, classes: merged } });
  } catch (err) {
    next(err);
  }
});

/* ---------- Calendar Events (Holidays / Exams) ---------- */
router.get("/calendar", authorizePermission("calendar_events", "read"), async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = { deletedAt: null };
    if (req.query.type) filter.type = req.query.type;
    const data = await CalendarEventModel.find(filter).sort({ date: 1 }).lean();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.post("/calendar", authorizePermission("calendar_events", "create"), validate({ body: createCalendarEventSchema }), async (req, res, next) => {
  try {
    const event = await CalendarEventModel.create(req.body);
    await recordAudit({ action: "calendar_event.create", entityType: "CalendarEvent", entityId: String(event._id), newValue: req.body });
    res.status(201).json({ data: event });
  } catch (err) {
    next(err);
  }
});

router.delete("/calendar/:id", authorizePermission("calendar_events", "delete"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const event = await CalendarEventModel.findOneAndUpdate(
      { _id: req.params.id, deletedAt: null },
      { $set: { deletedAt: new Date() } },
      { new: true }
    );
    if (!event) return next(notFound("Calendar event not found"));
    await recordAudit({ action: "calendar_event.delete", entityType: "CalendarEvent", entityId: String(event._id) });
    res.json({ data: event });
  } catch (err) {
    next(err);
  }
});

/* ---------- Substitutes ---------- */
router.post("/substitutes", authorizePermission("substitutes", "create"), validate({ body: createSubstituteSchema }), async (req, res, next) => {
  try {
    const slot = await TimetableSlotModel.findOne({ _id: req.body.timetableSlotId, deletedAt: null }).lean();
    if (!slot) return next(notFound("Timetable slot not found"));

    const ctx = getContext();
    const doc = await SubstituteAssignmentModel.create({
      ...req.body,
      originalTeacherId: (slot as { teacherId: unknown }).teacherId,
      approvedBy: ctx?.userId,
      status: "approved",
    });
    await recordAudit({ action: "substitute.create", entityType: "SubstituteAssignment", entityId: String(doc._id), newValue: req.body });
    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

export default router;
