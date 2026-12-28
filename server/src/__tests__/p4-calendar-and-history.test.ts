import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { resetEnvCache, validateEnv } from "../core/env";
import { createApp } from "../app";
import { CollegeModel } from "../modules/colleges/college.model";
import { AcademicSessionModel, EnrollmentModel, SubjectOfferingModel } from "../modules/academics/models";
import { CalendarEventModel, SubstituteAssignmentModel, TimetableSlotModel } from "../modules/timetable/models";
import {
  AttendanceSessionModel,
  AttendanceSummaryModel,
  CondonationAdjustmentModel,
} from "../modules/attendance/models";
import { AttendanceSnapshotModel } from "../modules/lifecycle/models";
import { NotificationModel } from "../modules/notifications/notification.model";
import {
  assertAttendanceDateRules,
  getTodayIso,
  markAttendanceSession,
  recomputeOfferingSummaries,
} from "../modules/attendance/attendance.service";
import { runWithContext } from "../core/context";
import * as mail from "../core/mail";
import * as auditService from "../modules/audit/audit.service";

const User = require("../../models/User");
const monthlyReport = require("../../jobs/monthlyReport");

const COLLEGE_ID = "507f1f77bcf86cd799439011";
const DEPT_CSE_ID = "507f1f77bcf86cd799439021";
const DEPT_ECE_ID = "507f1f77bcf86cd799439022";
const ADMIN_ID = "507f1f77bcf86cd799439031";
const HOD_CSE_ID = "507f1f77bcf86cd799439032";
const HOD_ECE_ID = "507f1f77bcf86cd799439033";
const TEACHER_ID = "507f1f77bcf86cd799439034";
const STU_ID = "507f1f77bcf86cd799439035";
const SESSION_OLD_ID = "507f1f77bcf86cd799439041";
const SESSION_CUR_ID = "507f1f77bcf86cd799439042";
const OFF_1_ID = "507f1f77bcf86cd799439051";
const OFF_2_ID = "507f1f77bcf86cd799439052";
const ATT_SESS_ID = "507f1f77bcf86cd799439061";
const SLOT_1_ID = "507f1f77bcf86cd799439071";
const SLOT_2_ID = "507f1f77bcf86cd799439072";
const CAL_ID = "507f1f77bcf86cd799439081";

const baseEnv = {
  NODE_ENV: "test",
  PORT: "5000",
  LOG_LEVEL: "silent",
  MONGO_URI: "mongodb://127.0.0.1:27017/attendance_test",
  JWT_SECRET: "test_jwt_secret_at_least_32_characters_long",
  ADMIN_SECRET: "test_admin_secret_123",
  SETUP_TOKEN: "test_setup_token_12345",
  TEACHER_CODE: "",
  CLIENT_URL: "http://localhost:5173",
  RATE_LIMIT_MAX: "1200",
  AUTH_RATE_LIMIT_MAX: "20",
};

const usersById: Record<string, Record<string, unknown>> = {
  [ADMIN_ID]: { _id: ADMIN_ID, name: "Admin", email: "admin@demo.edu", role: "college_admin", collegeId: COLLEGE_ID, status: "active", active: true },
  [HOD_CSE_ID]: { _id: HOD_CSE_ID, name: "CSE HOD", email: "hod.cse@demo.edu", role: "hod", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
  [HOD_ECE_ID]: { _id: HOD_ECE_ID, name: "ECE HOD", email: "hod.ece@demo.edu", role: "hod", collegeId: COLLEGE_ID, departmentId: DEPT_ECE_ID, status: "active", active: true },
  [TEACHER_ID]: { _id: TEACHER_ID, name: "Prof A", email: "prof@demo.edu", role: "teacher", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
  [STU_ID]: { _id: STU_ID, name: "Student One", email: "s1@demo.edu", role: "student", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
};

function bearer(userId: string, role: string, departmentId?: string | null) {
  return `Bearer ${jwt.sign(
    { sub: userId, role, activeRole: role, collegeId: COLLEGE_ID, departmentId: departmentId ?? null, type: "access" },
    baseEnv.JWT_SECRET,
    { expiresIn: "15m" }
  )}`;
}

function leanChain<T>(value: T) {
  const obj = {
    select: () => obj,
    sort: () => obj,
    limit: () => obj,
    skip: () => obj,
    populate: () => obj,
    lean: async () => value,
  };
  return obj;
}

describe("P4 — Calendar, Class Events, History, Concurrency, Reminders & Threshold Alerts", () => {
  const app = createApp(validateEnv(baseEnv));

  beforeAll(() => {
    Object.assign(process.env, baseEnv);
    resetEnvCache();
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(User, "findById").mockImplementation(((id: unknown) => leanChain(usersById[String(id)] || null)) as never);
    jest.spyOn(CollegeModel, "findById").mockReturnValue(
      leanChain({
        _id: COLLEGE_ID,
        name: "Test College",
        settings: {
          minAttendancePct: 75,
          editWindowDays: 3,
          timezone: "Asia/Kolkata",
          leaveCountsAsPresent: false,
          pauseAttendanceOnExams: true,
          alertThresholds: [80, 75],
          emailSenderName: "Test College",
        },
      }) as never
    );
    jest.spyOn(auditService, "recordAudit").mockResolvedValue(undefined as never);
    jest.spyOn(NotificationModel, "create").mockResolvedValue({ _id: "n1" } as never);
    jest.spyOn(CondonationAdjustmentModel, "find").mockReturnValue(leanChain([]) as never);
  });

  it("B8: holiday declared after marking flags affected sessions and recomputes summaries; delete clears flags", async () => {
    jest.spyOn(CalendarEventModel, "create").mockResolvedValue({ _id: CAL_ID, type: "holiday", date: "2026-12-20", title: "Winter Break" } as never);
    jest.spyOn(AttendanceSessionModel, "find").mockImplementation(((q: Record<string, unknown>) => {
      if (q.offeringId) return leanChain([]);
      return leanChain([{ _id: ATT_SESS_ID, offeringId: OFF_1_ID, academicSessionId: SESSION_CUR_ID }]);
    }) as never);
    const updSpy = jest.spyOn(AttendanceSessionModel, "updateMany").mockResolvedValue({ modifiedCount: 1 } as never);
    jest.spyOn(EnrollmentModel, "find").mockReturnValue(leanChain([]) as never);

    const createRes = await request(app)
      .post("/api/v1/timetable/calendar")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .send({ date: "2026-12-20", type: "holiday", title: "Winter Break" });

    expect(createRes.status).toBe(201);
    expect(createRes.body.flaggedSessions).toBe(1);
    expect(createRes.body.affectedOfferings).toBe(1);
    expect(updSpy).toHaveBeenCalledWith(
      { _id: { $in: [ATT_SESS_ID] } },
      { $set: { flaggedHoliday: true, flaggedHolidayTitle: "Winter Break" } }
    );

    jest.spyOn(CalendarEventModel, "findOneAndUpdate").mockResolvedValue({ _id: CAL_ID, type: "holiday", date: "2026-12-20" } as never);
    const delRes = await request(app)
      .delete(`/api/v1/timetable/calendar/${CAL_ID}`)
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null));
    expect(delRes.status).toBe(200);
    expect(updSpy).toHaveBeenCalledWith(
      { _id: { $in: [ATT_SESS_ID] } },
      { $set: { flaggedHoliday: false, flaggedHolidayTitle: "" } }
    );
  });

  it("B9: cancels a class with reason, excludes it from held counts, and supports restore", async () => {
    const sessDoc: Record<string, unknown> = {
      _id: ATT_SESS_ID,
      collegeId: COLLEGE_ID,
      offeringId: OFF_1_ID,
      academicSessionId: SESSION_CUR_ID,
      status: "submitted",
      cancelReason: "",
      version: 1,
      save: jest.fn().mockResolvedValue(undefined),
    };
    jest.spyOn(AttendanceSessionModel, "findOne").mockResolvedValue(sessDoc as never);
    jest.spyOn(SubjectOfferingModel, "findById").mockReturnValue(leanChain({ teacherId: TEACHER_ID, departmentId: DEPT_CSE_ID }) as never);
    jest.spyOn(AttendanceSessionModel, "find").mockReturnValue(leanChain([]) as never);
    jest.spyOn(EnrollmentModel, "find").mockReturnValue(leanChain([]) as never);

    const cancelRes = await request(app)
      .post(`/api/v1/attendance/sessions/${ATT_SESS_ID}/cancel`)
      .set("Authorization", bearer(TEACHER_ID, "teacher", DEPT_CSE_ID))
      .send({ reason: "Faculty meeting cancelled class" });
    expect(cancelRes.status).toBe(200);
    expect(sessDoc.status).toBe("cancelled");
    expect(sessDoc.cancelReason).toBe("Faculty meeting cancelled class");

    const restoreRes = await request(app)
      .post(`/api/v1/attendance/sessions/${ATT_SESS_ID}/restore`)
      .set("Authorization", bearer(TEACHER_ID, "teacher", DEPT_CSE_ID));
    expect(restoreRes.status).toBe(200);
    expect(sessDoc.status).toBe("submitted");
    expect(sessDoc.cancelReason).toBe("");
  });

  it("B10: approving an extra class recomputes summaries and sends teacher notification", async () => {
    const extraDoc: Record<string, unknown> = {
      _id: ATT_SESS_ID,
      collegeId: COLLEGE_ID,
      offeringId: OFF_1_ID,
      academicSessionId: SESSION_CUR_ID,
      teacherId: TEACHER_ID,
      date: "2026-12-26",
      period: 7,
      isExtraClass: true,
      extraClassStatus: "pending",
      save: jest.fn().mockResolvedValue(undefined),
    };
    jest.spyOn(AttendanceSessionModel, "findOne").mockResolvedValue(extraDoc as never);
    jest.spyOn(SubjectOfferingModel, "findById").mockReturnValue(leanChain({ code: "CSE301", departmentId: DEPT_CSE_ID }) as never);
    jest.spyOn(AttendanceSessionModel, "find").mockReturnValue(leanChain([]) as never);
    jest.spyOn(EnrollmentModel, "find").mockReturnValue(leanChain([]) as never);

    const res = await request(app)
      .post(`/api/v1/attendance/sessions/${ATT_SESS_ID}/approve-extra`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ decision: "approved" });

    expect(res.status).toBe(200);
    expect(extraDoc.extraClassStatus).toBe("approved");
    expect(NotificationModel.create).toHaveBeenCalledWith(expect.objectContaining({ title: "Extra class approved" }));
  });

  it("B11: pauses attendance marking on exam days with clear error message", () => {
    expect(() =>
      assertAttendanceDateRules({
        date: "2026-12-27",
        todayIso: "2026-12-27",
        editWindowDays: 3,
        isHoliday: false,
        isExamDay: true,
        semesterClosed: false,
      })
    ).toThrow(/exam days/i);
  });

  it("B12/A5/F5: effective-dates timetable slots, groups Today view across sections, and defaults to Asia/Kolkata", async () => {
    const slotDoc = { _id: SLOT_1_ID, effectiveTo: "2026-12-31" };
    jest.spyOn(TimetableSlotModel, "findOneAndUpdate").mockResolvedValue(slotDoc as never);

    const endRes = await request(app)
      .post(`/api/v1/timetable/slots/${SLOT_1_ID}/end-date`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ effectiveTo: "2026-12-31" });
    expect(endRes.status).toBe(200);

    // Pick a known Monday (2026-12-28)
    jest.spyOn(TimetableSlotModel, "find").mockReturnValue(
      leanChain([
        { _id: SLOT_1_ID, period: 1, offeringId: { code: "CSE301", semesterNumber: 3 }, sectionId: { name: "CSE-A", semesterNumber: 3 } },
        { _id: SLOT_2_ID, period: 2, offeringId: { code: "ECE501", semesterNumber: 5 }, sectionId: { name: "ECE-B", semesterNumber: 5 } },
      ]) as never
    );
    jest.spyOn(SubstituteAssignmentModel, "find").mockReturnValue(leanChain([]) as never);

    const todayRes = await request(app)
      .get("/api/v1/timetable/today?date=2026-12-28")
      .set("Authorization", bearer(TEACHER_ID, "teacher", DEPT_CSE_ID));
    expect(todayRes.status).toBe(200);
    expect(todayRes.body.data.timezone).toBe("Asia/Kolkata");
    expect(Object.keys(todayRes.body.data.groups)).toEqual(["CSE-A · Sem 3", "ECE-B · Sem 5"]);

    // Default date without query uses IST (Asia/Kolkata)
    const defaultRes = await request(app)
      .get("/api/v1/timetable/today")
      .set("Authorization", bearer(TEACHER_ID, "teacher", DEPT_CSE_ID));
    expect(defaultRes.status).toBe(200);
    expect(defaultRes.body.data.date).toBe(getTodayIso("Asia/Kolkata"));
  });

  it("A6/F1/F9: flags late entry, blocks optimistic version conflict (409) & duplicate 11000 race, and ignores spoofed client clock", async () => {
    const todayIso = getTodayIso("Asia/Kolkata");
    const yesterday = new Date(`${todayIso}T00:00:00Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const yesterdayIso = yesterday.toISOString().slice(0, 10);
    const tomorrow = new Date(`${todayIso}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const tomorrowIso = tomorrow.toISOString().slice(0, 10);

    jest.spyOn(SubjectOfferingModel, "findOne").mockReturnValue(
      leanChain({ _id: OFF_1_ID, teacherId: TEACHER_ID, coTeacherIds: [], academicSessionId: SESSION_CUR_ID, sectionId: SLOT_1_ID, departmentId: DEPT_CSE_ID }) as never
    );
    jest.spyOn(AcademicSessionModel, "findById").mockReturnValue(leanChain({ status: "active" }) as never);
    jest.spyOn(CalendarEventModel, "findOne").mockReturnValue(leanChain(null) as never);
    jest.spyOn(EnrollmentModel, "find").mockReturnValue(leanChain([{ studentId: STU_ID, startDate: null, endDate: null }]) as never);

    // F9: Future date rejected even if clientUpdatedAt pretends it's in the past
    await expect(
      runWithContext(
        { requestId: "r1", userId: TEACHER_ID, role: "teacher", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID },
        () =>
          markAttendanceSession({
            offeringId: OFF_1_ID,
            date: tomorrowIso,
            period: 1,
            clientUpdatedAt: "2025-01-01T00:00:00.000Z",
            records: [{ studentId: STU_ID, status: "present" }],
          })
      )
    ).rejects.toThrow(/future dates/i);

    // A6: Yesterday within edit window sets isLateEntry = true
    jest.spyOn(AttendanceSessionModel, "findOne").mockResolvedValue(null as never);
    jest.spyOn(AttendanceSessionModel, "find").mockReturnValue(leanChain([]) as never);
    const createSpy = jest.spyOn(AttendanceSessionModel, "create").mockResolvedValue({ _id: ATT_SESS_ID, isLateEntry: true } as never);

    await runWithContext(
      { requestId: "r2", userId: TEACHER_ID, role: "teacher", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID },
      () =>
        markAttendanceSession({
          offeringId: OFF_1_ID,
          date: yesterdayIso,
          period: 1,
          records: [{ studentId: STU_ID, status: "present" }],
        })
    );
    expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({ isLateEntry: true }));

    // F1: 11000 race returns 409 conflict message
    createSpy.mockRejectedValueOnce(Object.assign(new Error("E11000"), { code: 11000 }));
    await expect(
      runWithContext(
        { requestId: "r3", userId: TEACHER_ID, role: "teacher", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID },
        () =>
          markAttendanceSession({
            offeringId: OFF_1_ID,
            date: todayIso,
            period: 2,
            records: [{ studentId: STU_ID, status: "present" }],
          })
      )
    ).rejects.toThrow(/another teacher just saved/i);

    // F1: expectedVersion mismatch returns 409 conflict
    jest.spyOn(AttendanceSessionModel, "findOne").mockResolvedValue({ _id: ATT_SESS_ID, status: "submitted", version: 3 } as never);
    await expect(
      runWithContext(
        { requestId: "r4", userId: TEACHER_ID, role: "teacher", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID },
        () =>
          markAttendanceSession({
            offeringId: OFF_1_ID,
            date: todayIso,
            period: 1,
            expectedVersion: 2,
            records: [{ studentId: STU_ID, status: "present" }],
          })
      )
    ).rejects.toThrow(/refresh and review/i);

    // A6: Unmarked class reminders endpoint notifies teacher
    jest.spyOn(SubjectOfferingModel, "find").mockReturnValue(leanChain([{ _id: OFF_1_ID }]) as never);
    jest.spyOn(TimetableSlotModel, "find").mockReturnValue(
      leanChain([{ offeringId: { _id: OFF_1_ID, code: "CSE301" }, period: 1, teacherId: TEACHER_ID }]) as never
    );
    jest.spyOn(AttendanceSessionModel, "find").mockReturnValue(leanChain([]) as never);
    const remRes = await request(app)
      .post("/api/v1/attendance/reminders/unmarked")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));
    expect(remRes.status).toBe(200);
    if (!remRes.body.data.skippedHolidayOrExam && remRes.body.data.day !== "Sun") {
      expect(remRes.body.data.unmarkedCount).toBe(1);
      expect(remRes.body.data.notifiedTeachers).toBe(1);
    }
  });

  it("C8: applies HOD-scoped condonation credit capped at held", async () => {
    jest.spyOn(SubjectOfferingModel, "findOne").mockReturnValue(
      leanChain({ _id: OFF_1_ID, code: "CSE301", departmentId: DEPT_CSE_ID, academicSessionId: SESSION_CUR_ID }) as never
    );
    const crossDept = await request(app)
      .post("/api/v1/attendance/condonation")
      .set("Authorization", bearer(HOD_ECE_ID, "hod", DEPT_ECE_ID))
      .send({ offeringId: OFF_1_ID, studentId: STU_ID, addedPresentCount: 2, reason: "Medical condonation" });
    expect(crossDept.status).toBe(403);

    jest.spyOn(CondonationAdjustmentModel, "create").mockResolvedValue({ _id: "cond1" } as never);
    jest.spyOn(AttendanceSessionModel, "find").mockReturnValue(
      leanChain([
        { date: "2026-12-20", records: [{ studentId: STU_ID, status: "present" }] },
        { date: "2026-12-21", records: [{ studentId: STU_ID, status: "absent" }] },
      ]) as never
    );
    jest.spyOn(EnrollmentModel, "find").mockReturnValue(leanChain([]) as never);
    jest.spyOn(CondonationAdjustmentModel, "find").mockReturnValue(
      leanChain([{ studentId: STU_ID, addedPresentCount: 5 }]) as never
    );
    const bulkSpy = jest.spyOn(AttendanceSummaryModel, "bulkWrite").mockResolvedValue({} as never);

    const okRes = await request(app)
      .post("/api/v1/attendance/condonation")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ offeringId: OFF_1_ID, studentId: STU_ID, addedPresentCount: 5, reason: "Approved medical condonation" });
    expect(okRes.status).toBe(201);

    await recomputeOfferingSummaries(OFF_1_ID, SESSION_CUR_ID, false);
    const ops = bulkSpy.mock.calls[0][0] as unknown as Array<{ updateOne: { update: { $set: { held: number; countedAttended: number; percentage: number } } } }>;
    expect(ops[0].updateOne.update.$set.held).toBe(2);
    expect(ops[0].updateOne.update.$set.countedAttended).toBe(2); // capped at held
    expect(ops[0].updateOne.update.$set.percentage).toBe(100);
  });

  it("C10: sends HTML-escaped threshold alerts at configurable [80, 75] levels", async () => {
    jest.spyOn(SubjectOfferingModel, "find").mockReturnValue(leanChain([{ _id: OFF_1_ID }]) as never);
    jest.spyOn(AttendanceSummaryModel, "find").mockReturnValue(
      leanChain([
        {
          percentage: 72,
          countedAttended: 18,
          held: 25,
          studentId: { _id: STU_ID, name: "<script>alert(1)</script>", email: "s1@demo.edu" },
          offeringId: { code: "CSE301", name: "DSA" },
        },
      ]) as never
    );
    const mailSpy = jest.spyOn(mail, "queueEmail").mockResolvedValue({ jobId: "j1", status: "queued", mode: "in-process" });

    const res = await request(app)
      .post("/api/v1/attendance/alerts/check-thresholds")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));

    expect(res.status).toBe(200);
    expect(res.body.data.alertedCount).toBe(1);
    expect(res.body.data.thresholds).toEqual([75, 80]);
    expect(mailSpy).toHaveBeenCalledTimes(1);
    expect(mailSpy.mock.calls[0][0].html).not.toContain("<script>");
    expect(mailSpy.mock.calls[0][0].html).toContain("&lt;script&gt;");
  });

  it("C11/CORE-10: returns past frozen semesters separately from live semester without mixing", async () => {
    jest.spyOn(AttendanceSnapshotModel, "find").mockReturnValue(
      leanChain([
        {
          _id: "snap1",
          academicSessionId: SESSION_OLD_ID,
          offeringId: OFF_1_ID,
          offeringCode: "CSE201",
          offeringName: "Discrete Math",
          semesterNumber: 2,
          teacherNameSnapshot: "Prof Old",
          held: 30,
          present: 24,
          absent: 6,
          leave: 0,
          countedAttended: 24,
          percentage: 80,
        },
      ]) as never
    );
    jest.spyOn(AttendanceSummaryModel, "find").mockReturnValue(
      leanChain([{ academicSessionId: SESSION_CUR_ID, offeringId: { _id: OFF_2_ID, semesterNumber: 3 } }]) as never
    );
    jest.spyOn(AcademicSessionModel, "find").mockReturnValue(
      leanChain([
        { _id: SESSION_OLD_ID, label: "2025-26", term: "even", status: "closed" },
        { _id: SESSION_CUR_ID, label: "2026-27", term: "odd", status: "active" },
      ]) as never
    );

    const semRes = await request(app)
      .get("/api/v1/attendance/semesters/me")
      .set("Authorization", bearer(STU_ID, "student", DEPT_CSE_ID));
    expect(semRes.status).toBe(200);
    expect(semRes.body.data).toHaveLength(2);
    expect(semRes.body.data.find((x: { semesterNumber: number }) => x.semesterNumber === 2).isFrozen).toBe(true);
    expect(semRes.body.data.find((x: { semesterNumber: number }) => x.semesterNumber === 3).isFrozen).toBe(false);

    const pastRes = await request(app)
      .get(`/api/v1/attendance/summary/me?academicSessionId=${SESSION_OLD_ID}&semesterNumber=2`)
      .set("Authorization", bearer(STU_ID, "student", DEPT_CSE_ID));
    expect(pastRes.status).toBe(200);
    expect(pastRes.body.data.isFrozen).toBe(true);
    expect(pastRes.body.data.rows[0].offeringId.code).toBe("CSE201");
    expect(pastRes.body.data.overall.percentage).toBe(80);
  });

  it("D7/CORE-12: monthly email resolves frozen snapshot semester after student promotion", async () => {
    const origConn = mongoose.connection.db;
    Object.defineProperty(mongoose.connection, "db", {
      configurable: true,
      value: {
        collection: () => ({
          find: () => ({
            toArray: async () => [
              {
                offeringName: "DSA",
                offeringCode: "CSE301",
                semesterNumber: 3,
                held: 40,
                countedAttended: 32,
                percentage: 80,
              },
            ],
          }),
        }),
      },
    });

    try {
      const snap = await monthlyReport.resolveSnapshotSummary(STU_ID, { semesterNumber: 3 });
      expect(snap).not.toBeNull();
      expect(snap.semesterNumber).toBe(3);
      expect(snap.overall.percentage).toBe(80);

      const html = monthlyReport.buildHtml(
        { name: "Alice", rollNo: "25CSE001", branch: "CSE", semester: 4 },
        snap,
        snap,
        { label: "November 2026" },
        "Test College",
        75,
        snap.semesterNumber
      );
      expect(html).toContain("Semester 3");
      expect(html).toContain("frozen snapshot");
      expect(html).not.toContain("Semester 4");
    } finally {
      Object.defineProperty(mongoose.connection, "db", { configurable: true, value: origConn });
    }
  });
});
