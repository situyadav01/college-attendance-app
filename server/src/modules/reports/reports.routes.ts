import { Router } from "express";
import { calcAttendancePct, objectIdSchema } from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission, requireRoles } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { badRequest, forbidden, notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { buildXlsxFromAoA } from "../../core/utils/excel";
import { CollegeModel } from "../colleges/college.model";
import { AttendanceSessionModel, AttendanceSummaryModel } from "../attendance/models";
import { AttendanceSnapshotModel } from "../lifecycle/models";
import { AcademicSessionModel, DepartmentModel, SubjectOfferingModel } from "../academics/models";
import { TimetableSlotModel } from "../timetable/models";
import { recordAudit } from "../audit/audit.service";
import { buildTableReportPdf, type ReportLetterhead } from "./pdfBuilder";

const User = require("../../../models/User");

const router = Router();
router.use(authenticateV2);

const formatEnum = z.enum(["json", "xlsx", "pdf"]).default("json");

async function loadCollegeLetterheadBase(collegeId?: string) {
  const college = collegeId ? await CollegeModel.findById(collegeId).lean() : null;
  const c = college as unknown as {
    name?: string;
    code?: string;
    city?: string;
    logoUrl?: string;
    settings?: { minAttendancePct?: number; leaveCountsAsPresent?: boolean };
  } | null;
  return {
    collegeName: c?.name || "College Attendance System",
    collegeCode: c?.code || "ERP",
    city: c?.city || "",
    logoUrl: c?.logoUrl || "",
    minPct: c?.settings?.minAttendancePct ?? 75,
    leaveCountsAsPresent: Boolean(c?.settings?.leaveCountsAsPresent),
  };
}

function buildXlsxLetterheadRows(lh: ReportLetterhead, columns: string[], rows: Array<Array<string | number>>, includeSignatures = true) {
  const out: Array<Array<string | number>> = [
    [lh.collegeName],
    [`${lh.collegeCode}${lh.city ? ` · ${lh.city}` : ""}`],
    [lh.title],
  ];
  if (lh.meta) {
    out.push([
      Object.entries(lh.meta)
        .filter(([, v]) => v !== undefined && v !== null && String(v) !== "")
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(" | "),
    ]);
  }
  out.push([]);
  out.push(columns);
  for (const r of rows) out.push(r);
  if (includeSignatures) {
    out.push([]);
    out.push(["Class Teacher", "", "Head of Department (HOD)", "", "Principal / Admin"]);
  }
  return out;
}

async function getDeptOfferingsFilter(ctx: ReturnType<typeof getContext>): Promise<Record<string, unknown> | null> {
  if (ctx?.role !== "hod") return {};
  if (!ctx.departmentId) return null; // fail closed
  const offs = await SubjectOfferingModel.find({
    departmentId: ctx.departmentId,
    deletedAt: null,
  })
    .select("_id")
    .lean();
  const ids = offs.map((o) => (o as unknown as { _id: unknown })._id);
  return { offeringId: { $in: ids } };
}

async function getDepartmentCode(departmentId?: string): Promise<string> {
  if (!departmentId) return "All Departments";
  const d = await DepartmentModel.findById(departmentId).select("code name").lean();
  const row = d as unknown as { code?: string; name?: string } | null;
  return row?.code || "Department";
}

// College/Dept analytics overview (HOD strictly scoped to own department)
router.get("/overview", authorizePermission("reports", "read"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const offFilter = await getDeptOfferingsFilter(ctx);
    if (offFilter === null) return next(forbidden("HOD account is not assigned to a department"));

    const base = await loadCollegeLetterheadBase(ctx?.collegeId);
    const minPct = base.minPct;

    const userScope: Record<string, unknown> = { collegeId: ctx?.collegeId, active: true, deletedAt: null };
    if (ctx?.role === "hod") userScope.departmentId = ctx.departmentId;

    const offeringScope: Record<string, unknown> = { deletedAt: null };
    if (ctx?.role === "hod") offeringScope.departmentId = ctx.departmentId;

    const [students, teachers, offerings, sessionsCount, lowCount, avgAgg] = await Promise.all([
      User.countDocuments({ ...userScope, role: "student" }),
      User.countDocuments({ ...userScope, role: "teacher" }),
      SubjectOfferingModel.countDocuments(offeringScope),
      AttendanceSessionModel.countDocuments({ deletedAt: null, ...offFilter }),
      AttendanceSummaryModel.countDocuments({ held: { $gt: 0 }, percentage: { $lt: minPct }, ...offFilter }),
      AttendanceSummaryModel.aggregate([
        { $match: { held: { $gt: 0 }, ...offFilter } },
        { $group: { _id: null, avgPercentage: { $avg: "$percentage" } } },
      ]),
    ]);

    await recordAudit({ action: "report.generate", entityType: "Report", entityId: "overview" });

    res.json({
      data: {
        students,
        teachers,
        offerings,
        sessionsCount,
        lowAttendanceEntries: lowCount,
        avgAttendancePct: avgAgg[0] ? Math.round(avgAgg[0].avgPercentage * 100) / 100 : 0,
        minAttendancePct: minPct,
      },
    });
  } catch (err) {
    next(err);
  }
});

/* ---------- CORE-13: Register-style Monthly Sheet (dates x students grid) ---------- */
router.get(
  "/register",
  authorizePermission("reports", "read"),
  validate({
    query: z
      .object({
        offeringId: objectIdSchema,
        month: z.string().regex(/^\d{4}-\d{2}$/, "Format must be YYYY-MM"),
        format: formatEnum.optional(),
      })
      .strict(),
  }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const { offeringId, month, format = "json" } = req.query as unknown as {
        offeringId: string;
        month: string;
        format?: "json" | "xlsx" | "pdf";
      };

      const offering = await SubjectOfferingModel.findOne({ _id: offeringId, deletedAt: null })
        .populate("teacherId", "name")
        .populate("departmentId", "code name")
        .lean();
      if (!offering) return next(notFound("Subject offering not found"));

      const off = offering as unknown as {
        _id: unknown;
        code: string;
        name: string;
        semesterNumber: number;
        departmentId?: { _id?: unknown; code?: string; name?: string };
        teacherId?: { _id?: unknown; name?: string };
      };

      if (ctx?.role === "hod" && (!ctx.departmentId || String(off.departmentId?._id) !== String(ctx.departmentId))) {
        return next(forbidden("HOD can only generate register sheets for their own department"));
      }
      if (ctx?.role === "teacher" && String(off.teacherId?._id) !== String(ctx.userId)) {
        return next(forbidden("Teachers can only generate register sheets for their own subjects"));
      }

      const base = await loadCollegeLetterheadBase(ctx?.collegeId);
      const fromDate = `${month}-01`;
      const toDate = `${month}-31`;

      const sessions = await AttendanceSessionModel.find({
        offeringId,
        deletedAt: null,
        status: { $nin: ["deleted", "cancelled"] },
        flaggedHoliday: { $ne: true },
        date: { $gte: fromDate, $lte: toDate },
        $or: [{ isExtraClass: false }, { extraClassStatus: "approved" }],
      })
        .sort({ date: 1, period: 1 })
        .lean();

      const studentIdSet = new Set<string>();
      for (const s of sessions) {
        const sRow = s as unknown as { records?: Array<{ studentId: unknown }> };
        for (const r of sRow.records || []) studentIdSet.add(String(r.studentId));
      }

      const studentDocs = studentIdSet.size
        ? await User.find({ _id: { $in: Array.from(studentIdSet) } })
            .select("name rollNo")
            .sort({ rollNo: 1, name: 1 })
            .lean()
        : [];

      const sessionCols = sessions.map((s) => {
        const sRow = s as unknown as { _id: unknown; date: string; period: number };
        const day = sRow.date.slice(8, 10);
        return { key: `${sRow.date}#P${sRow.period}`, label: `${day}(P${sRow.period})`, date: sRow.date, period: sRow.period };
      });

      const matrix = (studentDocs as Array<{ _id: unknown; name: string; rollNo?: string }>).map((stu) => {
        const sid = String(stu._id);
        let held = 0;
        let attended = 0;
        const marks: Record<string, string> = {};
        for (const s of sessions) {
          const sRow = s as unknown as { date: string; period: number; records?: Array<{ studentId: unknown; status: string }> };
          const rec = (sRow.records || []).find((r) => String(r.studentId) === sid);
          const colKey = `${sRow.date}#P${sRow.period}`;
          if (!rec) {
            marks[colKey] = "-";
            continue;
          }
          held += 1;
          if (rec.status === "present") {
            marks[colKey] = "P";
            attended += 1;
          } else if (rec.status === "leave") {
            marks[colKey] = "L";
            if (base.leaveCountsAsPresent) attended += 1;
          } else {
            marks[colKey] = "A";
          }
        }
        return {
          studentId: sid,
          rollNo: stu.rollNo || "-",
          name: stu.name,
          marks,
          held,
          attended,
          percentage: calcAttendancePct(attended, held),
        };
      });

      const lh: ReportLetterhead = {
        collegeName: base.collegeName,
        collegeCode: base.collegeCode,
        city: base.city,
        logoUrl: base.logoUrl,
        title: "Monthly Attendance Register",
        meta: {
          Department: off.departmentId?.code || "-",
          Semester: off.semesterNumber,
          Subject: `${off.code} - ${off.name}`,
          Teacher: off.teacherId?.name || "Unassigned",
          Month: month,
        },
      };

      const columns = ["Roll No", "Student Name", ...sessionCols.map((c) => c.label), "Held", "Att", "%"];
      const tableRows = matrix.map((m) => [
        m.rollNo,
        m.name,
        ...sessionCols.map((c) => m.marks[c.key] || "-"),
        m.held,
        m.attended,
        `${m.percentage}%`,
      ]);

      await recordAudit({
        action: format === "json" ? "report.generate" : "export.register",
        entityType: "Report",
        entityId: offeringId,
        newValue: { month, format, students: matrix.length, sessions: sessions.length },
      });

      if (format === "xlsx") {
        const buf = await buildXlsxFromAoA(buildXlsxLetterheadRows(lh, columns, tableRows), `Register-${off.code}`);
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="register-${off.code}-${month}.xlsx"`);
        return res.send(buf);
      }
      if (format === "pdf") {
        const buf = await buildTableReportPdf({ letterhead: lh, columns, rows: tableRows, landscape: true });
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="register-${off.code}-${month}.pdf"`);
        return res.send(buf);
      }

      res.json({ data: { letterhead: lh, sessions: sessionCols, students: matrix } });
    } catch (err) {
      next(err);
    }
  }
);

/* ---------- CORE-14: Defaulter List (below minimum %, HOD-scoped, JSON/XLSX/PDF) ---------- */
router.get(
  "/low-attendance",
  authorizePermission("reports", "read"),
  validate({
    query: z
      .object({
        offeringId: objectIdSchema.optional(),
        semesterNumber: z.coerce.number().int().min(1).max(12).optional(),
        format: formatEnum.optional(),
      })
      .strict(),
  }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const { offeringId, semesterNumber, format = "json" } = req.query as unknown as {
        offeringId?: string;
        semesterNumber?: number;
        format?: "json" | "xlsx" | "pdf";
      };

      const offFilter = await getDeptOfferingsFilter(ctx);
      if (offFilter === null) return next(forbidden("HOD account is not assigned to a department"));

      const base = await loadCollegeLetterheadBase(ctx?.collegeId);
      const minPct = base.minPct;

      const query: Record<string, unknown> = {
        held: { $gt: 0 },
        percentage: { $lt: minPct },
        ...offFilter,
      };
      if (offeringId) query.offeringId = offeringId;

      const raw = await AttendanceSummaryModel.find(query)
        .populate("studentId", "name rollNo email")
        .populate("offeringId", "code name semesterNumber departmentId")
        .sort({ percentage: 1 })
        .limit(500)
        .lean();

      const data = semesterNumber
        ? raw.filter((r) => (r as unknown as { offeringId?: { semesterNumber?: number } }).offeringId?.semesterNumber === semesterNumber)
        : raw;

      const deptLabel = ctx?.role === "hod" ? await getDepartmentCode(ctx.departmentId) : "All Departments";
      const lh: ReportLetterhead = {
        collegeName: base.collegeName,
        collegeCode: base.collegeCode,
        city: base.city,
        logoUrl: base.logoUrl,
        title: `Defaulter List (Below ${minPct}%)`,
        meta: {
          Department: deptLabel,
          Semester: semesterNumber ? `Sem ${semesterNumber}` : "All",
          Threshold: `${minPct}%`,
          Total: data.length,
        },
      };

      const columns = ["Roll No", "Student Name", "Subject", "Sem", "Held", "Attended", "%"];
      const tableRows = data.map((row) => {
        const r = row as unknown as {
          studentId?: { rollNo?: string; name?: string };
          offeringId?: { code?: string; name?: string; semesterNumber?: number };
          held: number;
          countedAttended: number;
          percentage: number;
        };
        return [
          r.studentId?.rollNo || "-",
          r.studentId?.name || "-",
          r.offeringId ? `${r.offeringId.code} - ${r.offeringId.name}` : "-",
          r.offeringId?.semesterNumber ?? "-",
          r.held,
          r.countedAttended,
          `${r.percentage}%`,
        ];
      });

      await recordAudit({
        action: format === "json" ? "report.generate" : "export.defaulters",
        entityType: "Report",
        entityId: "low-attendance",
        newValue: { count: data.length, format },
      });

      if (format === "xlsx") {
        const buf = await buildXlsxFromAoA(buildXlsxLetterheadRows(lh, columns, tableRows), "Defaulters");
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="defaulters-${deptLabel}.xlsx"`);
        return res.send(buf);
      }
      if (format === "pdf") {
        const buf = await buildTableReportPdf({ letterhead: lh, columns, rows: tableRows, landscape: true });
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="defaulters-${deptLabel}.pdf"`);
        return res.send(buf);
      }

      res.json({ data, meta: { threshold: minPct, total: data.length } });
    } catch (err) {
      next(err);
    }
  }
);

/* ---------- CORE-15: Teacher Compliance Report (scheduled vs marked, HOD-scoped) ---------- */
router.get(
  "/compliance",
  authorizePermission("reports", "read"),
  validate({
    query: z
      .object({
        month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
        format: formatEnum.optional(),
      })
      .strict(),
  }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const { month, format = "json" } = req.query as unknown as { month?: string; format?: "json" | "xlsx" | "pdf" };
      const offFilter = await getDeptOfferingsFilter(ctx);
      if (offFilter === null) return next(forbidden("HOD account is not assigned to a department"));

      const match: Record<string, unknown> = {
        deletedAt: null,
        status: { $nin: ["deleted", "cancelled"] },
        ...offFilter,
      };
      if (month) match.date = { $gte: `${month}-01`, $lte: `${month}-31` };

      const [markedAgg, scheduledSlots] = await Promise.all([
        AttendanceSessionModel.aggregate([
          { $match: match },
          {
            $group: {
              _id: "$teacherId",
              sessionsMarked: { $sum: 1 },
              lastMarkedDate: { $max: "$date" },
            },
          },
          {
            $lookup: {
              from: "users",
              localField: "_id",
              foreignField: "_id",
              as: "teacher",
            },
          },
          { $unwind: { path: "$teacher", preserveNullAndEmptyArrays: true } },
          {
            $project: {
              teacherId: "$_id",
              name: "$teacher.name",
              email: "$teacher.email",
              sessionsMarked: 1,
              lastMarkedDate: 1,
            },
          },
          { $sort: { sessionsMarked: -1 } },
        ]),
        TimetableSlotModel.find({ active: true, deletedAt: null, ...offFilter })
          .select("teacherId")
          .lean(),
      ]);

      const weeklyByTeacher = new Map<string, number>();
      for (const s of scheduledSlots) {
        const tid = String((s as unknown as { teacherId: unknown }).teacherId);
        weeklyByTeacher.set(tid, (weeklyByTeacher.get(tid) || 0) + 1);
      }

      const weeksFactor = month ? 4 : 1;
      const data = markedAgg.map((row: Record<string, unknown>) => {
        const tid = String(row.teacherId);
        const scheduledPerWeek = weeklyByTeacher.get(tid) || 0;
        const expected = scheduledPerWeek * weeksFactor;
        const marked = Number(row.sessionsMarked || 0);
        return {
          ...row,
          scheduledPerWeek,
          expectedSessions: expected,
          compliancePct: expected > 0 ? Math.min(100, Math.round((marked / expected) * 1000) / 10) : marked > 0 ? 100 : 0,
        };
      });

      const base = await loadCollegeLetterheadBase(ctx?.collegeId);
      const deptLabel = ctx?.role === "hod" ? await getDepartmentCode(ctx.departmentId) : "All Departments";
      const lh: ReportLetterhead = {
        collegeName: base.collegeName,
        collegeCode: base.collegeCode,
        city: base.city,
        logoUrl: base.logoUrl,
        title: "Teacher Attendance Marking Compliance Report",
        meta: {
          Department: deptLabel,
          Month: month || "All Time",
          Teachers: data.length,
        },
      };

      const columns = ["Teacher", "Email", "Scheduled/Wk", "Expected", "Marked", "Compliance %", "Last Marked"];
      const tableRows = data.map((r) => {
        const row = r as {
          name?: string;
          email?: string;
          scheduledPerWeek: number;
          expectedSessions: number;
          sessionsMarked?: number;
          compliancePct: number;
          lastMarkedDate?: string;
        };
        return [
          row.name || "-",
          row.email || "-",
          row.scheduledPerWeek,
          row.expectedSessions,
          row.sessionsMarked ?? 0,
          `${row.compliancePct}%`,
          row.lastMarkedDate || "-",
        ];
      });

      await recordAudit({
        action: format === "json" ? "report.generate" : "export.compliance",
        entityType: "Report",
        entityId: "compliance",
        newValue: { month: month || "all", format, count: data.length },
      });

      if (format === "xlsx") {
        const buf = await buildXlsxFromAoA(buildXlsxLetterheadRows(lh, columns, tableRows), "Compliance");
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="teacher-compliance-${deptLabel}.xlsx"`);
        return res.send(buf);
      }
      if (format === "pdf") {
        const buf = await buildTableReportPdf({ letterhead: lh, columns, rows: tableRows, landscape: true });
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="teacher-compliance-${deptLabel}.pdf"`);
        return res.send(buf);
      }

      res.json({ data });
    } catch (err) {
      next(err);
    }
  }
);

/* ---------- CORE-16: Final Semester Report (uses frozen AttendanceSnapshot when closed) ---------- */
router.get(
  "/final-semester",
  authorizePermission("reports", "read"),
  validate({
    query: z
      .object({
        academicSessionId: objectIdSchema.optional(),
        semesterNumber: z.coerce.number().int().min(1).max(12),
        format: formatEnum.optional(),
      })
      .strict(),
  }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const { academicSessionId, semesterNumber, format = "json" } = req.query as unknown as {
        academicSessionId?: string;
        semesterNumber: number;
        format?: "json" | "xlsx" | "pdf";
      };

      const offFilter = await getDeptOfferingsFilter(ctx);
      if (offFilter === null) return next(forbidden("HOD account is not assigned to a department"));

      const snapQuery: Record<string, unknown> = { semesterNumber, ...offFilter };
      if (academicSessionId) snapQuery.academicSessionId = academicSessionId;
      const snaps = await AttendanceSnapshotModel.find(snapQuery)
        .populate("studentId", "name rollNo")
        .sort({ percentage: 1 })
        .limit(1000)
        .lean();

      const isFrozen = snaps.length > 0;
      let rows: Array<{
        rollNo: string;
        name: string;
        subject: string;
        teacher: string;
        held: number;
        attended: number;
        percentage: number;
      }> = [];

      if (isFrozen) {
        rows = snaps.map((s) => {
          const r = s as unknown as {
            studentId?: { rollNo?: string; name?: string };
            offeringCode?: string;
            offeringName?: string;
            teacherNameSnapshot?: string;
            held: number;
            countedAttended: number;
            percentage: number;
          };
          return {
            rollNo: r.studentId?.rollNo || "-",
            name: r.studentId?.name || "-",
            subject: `${r.offeringCode || ""} - ${r.offeringName || ""}`.trim(),
            teacher: r.teacherNameSnapshot || "-",
            held: r.held,
            attended: r.countedAttended,
            percentage: r.percentage,
          };
        });
      } else {
        const liveQuery: Record<string, unknown> = { ...offFilter };
        if (academicSessionId) liveQuery.academicSessionId = academicSessionId;
        const live = await AttendanceSummaryModel.find(liveQuery)
          .populate("studentId", "name rollNo")
          .populate("offeringId", "code name semesterNumber")
          .sort({ percentage: 1 })
          .limit(1000)
          .lean();
        rows = live
          .filter((l) => (l as unknown as { offeringId?: { semesterNumber?: number } }).offeringId?.semesterNumber === semesterNumber)
          .map((l) => {
            const r = l as unknown as {
              studentId?: { rollNo?: string; name?: string };
              offeringId?: { code?: string; name?: string };
              held: number;
              countedAttended: number;
              percentage: number;
            };
            return {
              rollNo: r.studentId?.rollNo || "-",
              name: r.studentId?.name || "-",
              subject: r.offeringId ? `${r.offeringId.code} - ${r.offeringId.name}` : "-",
              teacher: "-",
              held: r.held,
              attended: r.countedAttended,
              percentage: r.percentage,
            };
          });
      }

      const base = await loadCollegeLetterheadBase(ctx?.collegeId);
      const deptLabel = ctx?.role === "hod" ? await getDepartmentCode(ctx.departmentId) : "All Departments";
      const lh: ReportLetterhead = {
        collegeName: base.collegeName,
        collegeCode: base.collegeCode,
        city: base.city,
        logoUrl: base.logoUrl,
        title: `Final Semester Report — Semester ${semesterNumber}${isFrozen ? " (Frozen)" : " (Live)"}`,
        meta: {
          Department: deptLabel,
          Semester: `Sem ${semesterNumber}`,
          Records: rows.length,
        },
      };

      const columns = ["Roll No", "Student Name", "Subject", "Teacher", "Held", "Attended", "%"];
      const tableRows = rows.map((r) => [r.rollNo, r.name, r.subject, r.teacher, r.held, r.attended, `${r.percentage}%`]);

      await recordAudit({
        action: format === "json" ? "report.generate" : "export.final_semester",
        entityType: "Report",
        entityId: `sem-${semesterNumber}`,
        newValue: { semesterNumber, isFrozen, format, count: rows.length },
      });

      if (format === "xlsx") {
        const buf = await buildXlsxFromAoA(buildXlsxLetterheadRows(lh, columns, tableRows), `Final-Sem${semesterNumber}`);
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="final-semester-sem${semesterNumber}.xlsx"`);
        return res.send(buf);
      }
      if (format === "pdf") {
        const buf = await buildTableReportPdf({ letterhead: lh, columns, rows: tableRows, landscape: true });
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="final-semester-sem${semesterNumber}.pdf"`);
        return res.send(buf);
      }

      res.json({ data: { isFrozen, semesterNumber, rows } });
    } catch (err) {
      next(err);
    }
  }
);

/* ---------- Student's Own Attendance Statement PDF/Excel (past or current semester) ---------- */
router.get(
  "/student-statement/me",
  requireRoles("student"),
  validate({
    query: z
      .object({
        academicSessionId: objectIdSchema.optional(),
        semesterNumber: z.coerce.number().int().min(1).max(12).optional(),
        format: formatEnum.optional(),
      })
      .strict(),
  }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const { academicSessionId, semesterNumber, format = "pdf" } = req.query as unknown as {
        academicSessionId?: string;
        semesterNumber?: number;
        format?: "json" | "xlsx" | "pdf";
      };

      const student = await User.findById(ctx?.userId).select("name rollNo email branch semester").lean();
      if (!student) return next(badRequest("Student profile not found"));
      const stu = student as unknown as { name: string; rollNo?: string; branch?: string; semester?: number };

      const base = await loadCollegeLetterheadBase(ctx?.collegeId);
      const sessionDoc = academicSessionId
        ? await AcademicSessionModel.findById(academicSessionId).select("label term").lean()
        : null;
      const sessLabel = (sessionDoc as unknown as { label?: string; term?: string } | null)?.label || "";

      const snapFilter: Record<string, unknown> = { studentId: ctx?.userId };
      if (academicSessionId) snapFilter.academicSessionId = academicSessionId;
      if (semesterNumber) snapFilter.semesterNumber = semesterNumber;
      const snaps = academicSessionId || semesterNumber ? await AttendanceSnapshotModel.find(snapFilter).lean() : [];

      let rows: Array<{ code: string; name: string; held: number; attended: number; percentage: number; status: string }> = [];
      const isFrozen = snaps.length > 0;
      if (isFrozen) {
        rows = snaps.map((s) => {
          const r = s as unknown as { offeringCode?: string; offeringName?: string; held: number; countedAttended: number; percentage: number };
          return {
            code: r.offeringCode || "-",
            name: r.offeringName || "-",
            held: r.held,
            attended: r.countedAttended,
            percentage: r.percentage,
            status: r.percentage >= base.minPct ? "Eligible" : "Shortage",
          };
        });
      } else {
        const live = await AttendanceSummaryModel.find({ studentId: ctx?.userId })
          .populate("offeringId", "code name semesterNumber")
          .lean();
        rows = live
          .filter((l) => !semesterNumber || (l as unknown as { offeringId?: { semesterNumber?: number } }).offeringId?.semesterNumber === semesterNumber)
          .map((l) => {
            const r = l as unknown as { offeringId?: { code?: string; name?: string }; held: number; countedAttended: number; percentage: number };
            return {
              code: r.offeringId?.code || "-",
              name: r.offeringId?.name || "-",
              held: r.held,
              attended: r.countedAttended,
              percentage: r.percentage,
              status: r.held === 0 ? "-" : r.percentage >= base.minPct ? "Eligible" : "Shortage",
            };
          });
      }

      const totalHeld = rows.reduce((a, r) => a + r.held, 0);
      const totalAtt = rows.reduce((a, r) => a + r.attended, 0);
      const overallPct = calcAttendancePct(totalAtt, totalHeld);
      const semDisplay = semesterNumber || stu.semester || "-";

      const lh: ReportLetterhead = {
        collegeName: base.collegeName,
        collegeCode: base.collegeCode,
        city: base.city,
        logoUrl: base.logoUrl,
        title: `Student Attendance Statement${isFrozen ? " (Frozen Snapshot)" : ""}`,
        meta: {
          Name: stu.name,
          "Roll No": stu.rollNo || "-",
          Branch: stu.branch || "-",
          Semester: `Sem ${semDisplay}`,
          Session: sessLabel || undefined,
          Overall: `${overallPct}% (${totalAtt}/${totalHeld})`,
        },
      };

      const columns = ["Code", "Subject", "Held", "Attended", "%", "Status"];
      const tableRows = rows.map((r) => [r.code, r.name, r.held, r.attended, `${r.percentage}%`, r.status]);

      await recordAudit({
        action: format === "json" ? "report.generate" : "export.student_statement",
        entityType: "User",
        entityId: String(ctx?.userId || ""),
        newValue: { semesterNumber: semDisplay, isFrozen, format },
      });

      if (format === "xlsx") {
        const buf = await buildXlsxFromAoA(buildXlsxLetterheadRows(lh, columns, tableRows), `Sem${semDisplay}-Statement`);
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="attendance-statement-sem${semDisplay}.xlsx"`);
        return res.send(buf);
      }
      if (format === "pdf") {
        const buf = await buildTableReportPdf({ letterhead: lh, columns, rows: tableRows });
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="attendance-statement-sem${semDisplay}.pdf"`);
        return res.send(buf);
      }

      res.json({ data: { letterhead: lh, isFrozen, overall: { held: totalHeld, attended: totalAtt, percentage: overallPct }, rows } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
