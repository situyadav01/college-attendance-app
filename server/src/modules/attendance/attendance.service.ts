import { calcAttendancePct } from "@attendance/shared";
import { badRequest, forbidden, notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { CollegeModel } from "../colleges/college.model";
import { AcademicSessionModel, EnrollmentModel, SubjectOfferingModel } from "../academics/models";
import { CalendarEventModel } from "../timetable/models";
import { recordAudit } from "../audit/audit.service";
import { AttendanceSessionModel, AttendanceSummaryModel } from "./models";

export interface AttendanceRecordInput {
  studentId: string;
  status: "present" | "absent" | "leave";
  remark?: string;
}

export function getTodayIso(timezone = "Asia/Kolkata"): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function daysBetweenIso(fromDate: string, toDate: string): number {
  const a = new Date(`${fromDate}T00:00:00Z`).getTime();
  const b = new Date(`${toDate}T00:00:00Z`).getTime();
  return Math.floor((b - a) / (24 * 60 * 60 * 1000));
}

export function computeRecordCounts(records: AttendanceRecordInput[]) {
  let present = 0;
  let absent = 0;
  let leave = 0;
  for (const r of records) {
    if (r.status === "present") present++;
    else if (r.status === "leave") leave++;
    else absent++;
  }
  return { present, absent, leave, total: records.length };
}

/**
 * Pure helper verifying date & edit-window rules (easily unit tested).
 */
export function assertAttendanceDateRules(opts: {
  date: string;
  todayIso: string;
  editWindowDays: number;
  isHoliday: boolean;
  semesterClosed: boolean;
  allowBypassWindow?: boolean;
}): void {
  if (opts.semesterClosed) {
    throw forbidden("This academic session/semester is closed. Attendance is locked.");
  }
  if (opts.date > opts.todayIso) {
    throw badRequest("Attendance cannot be marked for future dates");
  }
  if (opts.isHoliday) {
    throw badRequest("Attendance cannot be marked on a college holiday");
  }
  if (!opts.allowBypassWindow) {
    const ageDays = daysBetweenIso(opts.date, opts.todayIso);
    if (ageDays > opts.editWindowDays) {
      throw forbidden(
        `Edit window of ${opts.editWindowDays} days has expired. Submit a correction request to the HOD.`
      );
    }
  }
}

export async function recomputeOfferingSummaries(
  offeringId: string,
  academicSessionId: string,
  leaveCountsAsPresent: boolean
): Promise<{ updated: number }> {
  const sessions = await AttendanceSessionModel.find({
    offeringId,
    deletedAt: null,
    status: { $ne: "deleted" },
    $or: [{ isExtraClass: false }, { extraClassStatus: "approved" }],
  })
    .select("date records")
    .lean();

  const stats = new Map<
    string,
    { held: number; present: number; absent: number; leave: number; lastDate: string | null }
  >();

  for (const s of sessions) {
    const sDate = (s as { date: string }).date;
    for (const r of (s as { records: Array<{ studentId: unknown; status: string }> }).records || []) {
      const sid = String(r.studentId);
      const cur = stats.get(sid) || { held: 0, present: 0, absent: 0, leave: 0, lastDate: null };
      cur.held += 1;
      if (r.status === "present") cur.present += 1;
      else if (r.status === "leave") cur.leave += 1;
      else cur.absent += 1;
      if (!cur.lastDate || sDate > cur.lastDate) cur.lastDate = sDate;
      stats.set(sid, cur);
    }
  }

  const ctx = getContext();
  const ops = Array.from(stats.entries()).map(([studentId, st]) => {
    const countedAttended = st.present + (leaveCountsAsPresent ? st.leave : 0);
    return {
      updateOne: {
        filter: { collegeId: ctx?.collegeId, studentId, offeringId },
        update: {
          $set: {
            academicSessionId,
            held: st.held,
            present: st.present,
            absent: st.absent,
            leave: st.leave,
            countedAttended,
            percentage: calcAttendancePct(countedAttended, st.held),
            lastSessionDate: st.lastDate,
            lastReconciledAt: new Date(),
          },
        },
        upsert: true,
      },
    };
  });

  if (ops.length > 0) {
    await AttendanceSummaryModel.bulkWrite(ops);
  }
  return { updated: ops.length };
}

export async function markAttendanceSession(input: {
  offeringId: string;
  date: string;
  period: number;
  startTime?: string;
  endTime?: string;
  isExtraClass?: boolean;
  topic?: string;
  clientUpdatedAt?: string;
  records: AttendanceRecordInput[];
}) {
  const ctx = getContext();
  if (!ctx?.collegeId || !ctx.userId) throw forbidden("Tenant context required");

  const [college, offering] = await Promise.all([
    CollegeModel.findById(ctx.collegeId).lean(),
    SubjectOfferingModel.findOne({ _id: input.offeringId, deletedAt: null }).lean(),
  ]);
  if (!college) throw notFound("College not found");
  if (!offering) throw notFound("Subject offering not found");

  const off = offering as {
    _id: unknown;
    teacherId?: unknown;
    academicSessionId: unknown;
    sectionId: unknown;
    departmentId: unknown;
  };

  // Ownership check: teachers can only mark their own offering
  if (ctx.role === "teacher" && String(off.teacherId) !== String(ctx.userId)) {
    throw forbidden("You are not assigned to this subject offering");
  }

  const [sessionDoc, holidayDoc] = await Promise.all([
    AcademicSessionModel.findById(off.academicSessionId).lean(),
    CalendarEventModel.findOne({
      type: "holiday",
      deletedAt: null,
      date: { $lte: input.date },
      $or: [{ endDate: null }, { endDate: { $gte: input.date } }],
    }).lean(),
  ]);

  const settings = (college as { settings?: { editWindowDays?: number; timezone?: string; leaveCountsAsPresent?: boolean } }).settings;
  const todayIso = getTodayIso(settings?.timezone || "Asia/Kolkata");
  const isHoliday = Boolean(holidayDoc && ((holidayDoc as { endDate?: string }).endDate ? (holidayDoc as { endDate: string }).endDate >= input.date : (holidayDoc as { date: string }).date === input.date));

  assertAttendanceDateRules({
    date: input.date,
    todayIso,
    editWindowDays: settings?.editWindowDays ?? 3,
    isHoliday,
    semesterClosed: (sessionDoc as { status?: string } | null)?.status === "closed",
    allowBypassWindow: ctx.role === "college_admin",
  });

  // Verify every student in payload is actively enrolled in this offering
  const enrollments = await EnrollmentModel.find({
    offeringId: input.offeringId,
    status: { $ne: "dropped" },
    deletedAt: null,
  })
    .select("studentId")
    .lean();
  const enrolledSet = new Set(enrollments.map((e) => String((e as { studentId: unknown }).studentId)));

  const dedupMap = new Map<string, AttendanceRecordInput>();
  for (const r of input.records) {
    if (!enrolledSet.has(String(r.studentId))) {
      throw badRequest(`Student ${r.studentId} is not enrolled in this offering`);
    }
    dedupMap.set(String(r.studentId), r);
  }
  const cleanRecords = Array.from(dedupMap.values());
  const counts = computeRecordCounts(cleanRecords);

  const existing = await AttendanceSessionModel.findOne({
    offeringId: input.offeringId,
    date: input.date,
    period: input.period,
  });

  const isExtra = Boolean(input.isExtraClass);
  const extraClassStatus = isExtra && ctx.role === "teacher" ? "pending" : "approved";

  let saved;
  if (existing) {
    if (existing.status === "locked") {
      throw forbidden("This attendance session is locked. Submit a correction request.");
    }
    const oldSnap = { counts: existing.counts, version: existing.version };
    existing.records = cleanRecords as never;
    existing.counts = counts;
    existing.markedBy = ctx.userId as never;
    existing.topic = input.topic ?? existing.topic;
    existing.version = (existing.version || 1) + 1;
    existing.deletedAt = null;
    existing.status = "submitted";
    if (input.clientUpdatedAt) existing.clientUpdatedAt = new Date(input.clientUpdatedAt);
    saved = await existing.save();

    await recordAudit({
      action: "attendance.session.update",
      entityType: "AttendanceSession",
      entityId: String(saved._id),
      oldValue: oldSnap,
      newValue: { counts, version: saved.version },
    });
  } else {
    saved = await AttendanceSessionModel.create({
      academicSessionId: off.academicSessionId,
      offeringId: off._id,
      sectionId: off.sectionId,
      date: input.date,
      period: input.period,
      startTime: input.startTime || null,
      endTime: input.endTime || null,
      teacherId: off.teacherId || ctx.userId,
      markedBy: ctx.userId,
      isExtraClass: isExtra,
      extraClassStatus,
      topic: input.topic || "",
      records: cleanRecords,
      counts,
      clientUpdatedAt: input.clientUpdatedAt ? new Date(input.clientUpdatedAt) : null,
    });

    await recordAudit({
      action: "attendance.session.create",
      entityType: "AttendanceSession",
      entityId: String(saved._id),
      newValue: { date: input.date, period: input.period, counts, isExtraClass: isExtra, extraClassStatus },
    });
  }

  // Update materialized summaries immediately if session counts toward totals
  if (extraClassStatus === "approved") {
    await recomputeOfferingSummaries(
      String(off._id),
      String(off.academicSessionId),
      Boolean(settings?.leaveCountsAsPresent)
    );
  }

  return saved;
}

/**
 * Nightly consistency reconciliation job:
 * Recomputes every student x offering summary from raw AttendanceSession docs,
 * compares against stored AttendanceSummary, reports mismatches, and auto-fixes when requested.
 */
export async function reconcileCollegeSummaries(autoFix = true) {
  const ctx = getContext();
  if (!ctx?.collegeId) throw forbidden("Tenant context required");

  const college = await CollegeModel.findById(ctx.collegeId).lean();
  const leaveCountsAsPresent = Boolean(
    (college as { settings?: { leaveCountsAsPresent?: boolean } } | null)?.settings?.leaveCountsAsPresent
  );

  const offerings = await SubjectOfferingModel.find({ deletedAt: null })
    .select("_id academicSessionId")
    .lean();

  const mismatches: Array<{ studentId: string; offeringId: string; storedPct: number; actualPct: number }> = [];
  let checked = 0;

  for (const off of offerings) {
    const offId = String((off as { _id: unknown })._id);
    const stored = await AttendanceSummaryModel.find({ offeringId: offId }).lean();
    const storedMap = new Map(stored.map((s) => [String((s as { studentId: unknown }).studentId), s]));

    const sessions = await AttendanceSessionModel.find({
      offeringId: offId,
      deletedAt: null,
      status: { $ne: "deleted" },
      $or: [{ isExtraClass: false }, { extraClassStatus: "approved" }],
    })
      .select("records")
      .lean();

    const actualMap = new Map<string, { held: number; attended: number }>();
    for (const s of sessions) {
      for (const r of (s as { records: Array<{ studentId: unknown; status: string }> }).records || []) {
        const sid = String(r.studentId);
        const cur = actualMap.get(sid) || { held: 0, attended: 0 };
        cur.held += 1;
        if (r.status === "present" || (leaveCountsAsPresent && r.status === "leave")) {
          cur.attended += 1;
        }
        actualMap.set(sid, cur);
      }
    }

    for (const [sid, act] of actualMap.entries()) {
      checked++;
      const actualPct = calcAttendancePct(act.attended, act.held);
      const st = storedMap.get(sid) as { percentage?: number; held?: number } | undefined;
      if (!st || st.held !== act.held || st.percentage !== actualPct) {
        mismatches.push({
          studentId: sid,
          offeringId: offId,
          storedPct: st?.percentage ?? -1,
          actualPct,
        });
      }
    }

    if (autoFix && mismatches.some((m) => m.offeringId === offId)) {
      await recomputeOfferingSummaries(
        offId,
        String((off as { academicSessionId: unknown }).academicSessionId),
        leaveCountsAsPresent
      );
    }
  }

  await recordAudit({
    action: "attendance.reconcile",
    entityType: "College",
    entityId: ctx.collegeId,
    newValue: { checked, mismatches: mismatches.length, autoFix },
  });

  return { checked, mismatchCount: mismatches.length, mismatches, autoFixed: autoFix };
}
