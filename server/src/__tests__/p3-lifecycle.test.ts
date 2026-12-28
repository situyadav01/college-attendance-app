import jwt from "jsonwebtoken";
import request from "supertest";
import { resetEnvCache, validateEnv } from "../core/env";
import { createApp } from "../app";
import { CollegeModel } from "../modules/colleges/college.model";
import {
  AcademicSessionModel,
  BatchModel,
  EnrollmentModel,
  SemesterModel,
  SubjectOfferingModel,
} from "../modules/academics/models";
import { AttendanceCorrectionRequestModel, AttendanceSessionModel, AttendanceSummaryModel, CondonationAdjustmentModel } from "../modules/attendance/models";
import { TimetableSlotModel } from "../modules/timetable/models";
import { StudentProfileModel } from "../modules/users/profiles.model";
import { RefreshTokenModel } from "../modules/auth/refreshToken.model";
import { AttendanceSnapshotModel, RolloverBatchModel, StudentStatusHistoryModel } from "../modules/lifecycle/models";
import { recomputeOfferingSummaries } from "../modules/attendance/attendance.service";
import * as auditService from "../modules/audit/audit.service";

const User = require("../../models/User");

const COLLEGE_ID = "507f1f77bcf86cd799439011";
const DEPT_CSE_ID = "507f1f77bcf86cd799439021";
const DEPT_ECE_ID = "507f1f77bcf86cd799439022";
const ADMIN_ID = "507f1f77bcf86cd799439031";
const HOD_CSE_ID = "507f1f77bcf86cd799439032";
const HOD_ECE_ID = "507f1f77bcf86cd799439033";
const STU_1_ID = "507f1f77bcf86cd799439034";
const STU_2_ID = "507f1f77bcf86cd799439035";
const ALUMNI_ACTIVE_ID = "507f1f77bcf86cd799439036";
const ALUMNI_EXPIRED_ID = "507f1f77bcf86cd799439037";
const TEACHER_ID = "507f1f77bcf86cd799439038";
const SESSION_1_ID = "507f1f77bcf86cd799439041";
const SESSION_2_ID = "507f1f77bcf86cd799439042";
const SEM_ID = "507f1f77bcf86cd799439051";
const BATCH_ID = "507f1f77bcf86cd799439061";
const SECTION_ID = "507f1f77bcf86cd799439062";
const OFF_ID = "507f1f77bcf86cd799439071";
const ROLLOVER_ID = "507f1f77bcf86cd799439081";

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

const futureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
const pastDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);

const usersById: Record<string, Record<string, unknown>> = {
  [ADMIN_ID]: { _id: ADMIN_ID, name: "Admin", email: "admin@demo.edu", role: "college_admin", collegeId: COLLEGE_ID, status: "active", active: true },
  [HOD_CSE_ID]: { _id: HOD_CSE_ID, name: "CSE HOD", email: "hod.cse@demo.edu", role: "hod", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
  [HOD_ECE_ID]: { _id: HOD_ECE_ID, name: "ECE HOD", email: "hod.ece@demo.edu", role: "hod", collegeId: COLLEGE_ID, departmentId: DEPT_ECE_ID, status: "active", active: true },
  [TEACHER_ID]: { _id: TEACHER_ID, name: "Prof A", email: "prof@demo.edu", role: "teacher", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
  [STU_1_ID]: { _id: STU_1_ID, name: "Student One", email: "s1@demo.edu", role: "student", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, semester: 3, batch: "2k25-29", branch: "CSE", status: "active", active: true },
  [STU_2_ID]: { _id: STU_2_ID, name: "Student Two", email: "s2@demo.edu", role: "student", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, semester: 3, batch: "2k25-29", branch: "CSE", status: "active", active: true },
  [ALUMNI_ACTIVE_ID]: { _id: ALUMNI_ACTIVE_ID, name: "Alumni Active", email: "alum1@demo.edu", role: "student", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true, isReadOnly: true, alumniUntil: futureDate },
  [ALUMNI_EXPIRED_ID]: { _id: ALUMNI_EXPIRED_ID, name: "Alumni Expired", email: "alum2@demo.edu", role: "student", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true, isReadOnly: true, alumniUntil: pastDate },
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
    populate: () => obj,
    lean: async () => value,
  };
  return obj;
}

describe("P3 — Semester Close, Rollover Wizard & Undo, Academic Year Copy, Alumni & Student Lifecycle", () => {
  const app = createApp(validateEnv(baseEnv));

  beforeAll(() => {
    Object.assign(process.env, baseEnv);
    resetEnvCache();
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(User, "findById").mockImplementation(((id: unknown) => leanChain(usersById[String(id)] || null)) as never);
    jest.spyOn(CollegeModel, "findById").mockReturnValue(
      leanChain({ _id: COLLEGE_ID, settings: { minAttendancePct: 75, alumniAccessDays: 180, rolloverUndoWindowHours: 72, countLeaveAsPresent: false } }) as never
    );
    jest.spyOn(CondonationAdjustmentModel, "find").mockReturnValue(leanChain([]) as never);
    jest.spyOn(auditService, "recordAudit").mockResolvedValue(undefined as never);
  });

  it("D1: closes a semester, freezes AttendanceSnapshot rows, and locks attendance sessions", async () => {
    const semDoc = { _id: SEM_ID, academicSessionId: SESSION_1_ID, number: 3, status: "active", save: jest.fn().mockResolvedValue(undefined) };
    jest.spyOn(SemesterModel, "findOne").mockResolvedValue(semDoc as never);
    jest.spyOn(SubjectOfferingModel, "find").mockReturnValue(leanChain([{ _id: OFF_ID, code: "CSE301", name: "DSA", teacherId: TEACHER_ID }]) as never);
    jest.spyOn(AttendanceSummaryModel, "find").mockReturnValue(
      leanChain([
        {
          academicSessionId: SESSION_1_ID,
          studentId: STU_1_ID,
          offeringId: OFF_ID,
          held: 20,
          present: 16,
          absent: 4,
          leave: 0,
          countedAttended: 16,
          percentage: 80,
        },
      ]) as never
    );
    jest.spyOn(User, "find").mockReturnValue(leanChain([{ _id: TEACHER_ID, name: "Prof A" }]) as never);
    const bulkSpy = jest.spyOn(AttendanceSnapshotModel, "bulkWrite").mockResolvedValue({ upsertedCount: 1 } as never);
    const lockSpy = jest.spyOn(AttendanceSessionModel, "updateMany").mockResolvedValue({ modifiedCount: 20 } as never);

    const hodDeny = await request(app)
      .post(`/api/v1/lifecycle/semesters/${SEM_ID}/close`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));
    expect(hodDeny.status).toBe(403);

    const res = await request(app)
      .post(`/api/v1/lifecycle/semesters/${SEM_ID}/close`)
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null));

    expect(res.status).toBe(200);
    expect(semDoc.status).toBe("closed");
    expect(res.body.data.frozenSnapshots).toBe(1);
    expect(bulkSpy).toHaveBeenCalledTimes(1);
    expect(lockSpy).toHaveBeenCalledWith({ offeringId: { $in: [OFF_ID] }, deletedAt: null }, { $set: { status: "locked" } });
  });

  it("D2: previews batch promotion with detained exceptions and enforces HOD department scope", async () => {
    jest.spyOn(BatchModel, "findOne").mockReturnValue(
      leanChain({ _id: BATCH_ID, departmentId: DEPT_CSE_ID, label: "2k25-29", currentSemester: 3, status: "active" }) as never
    );
    jest.spyOn(StudentProfileModel, "find").mockReturnValue(
      leanChain([
        { userId: STU_1_ID, status: "active", currentSemester: 3 },
        { userId: STU_2_ID, status: "active", currentSemester: 3 },
      ]) as never
    );
    jest.spyOn(SubjectOfferingModel, "countDocuments").mockResolvedValue(5 as never);

    const crossDept = await request(app)
      .post("/api/v1/lifecycle/rollover/preview")
      .set("Authorization", bearer(HOD_ECE_ID, "hod", DEPT_ECE_ID))
      .send({ batchId: BATCH_ID, targetSemester: 4, detainStudentIds: [STU_2_ID] });
    expect(crossDept.status).toBe(403);

    const res = await request(app)
      .post("/api/v1/lifecycle/rollover/preview")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ batchId: BATCH_ID, targetSemester: 4, detainStudentIds: [STU_2_ID] });

    expect(res.status).toBe(200);
    expect(res.body.data.toPromote).toBe(1);
    expect(res.body.data.toDetain).toBe(1);
    expect(res.body.data.previousOfferingsToCopy).toBe(5);
  });

  it("F6: rejects concurrent duplicate rollover commits with 409 Conflict via atomic lockKey", async () => {
    const batchDoc = { _id: BATCH_ID, departmentId: DEPT_CSE_ID, currentSemester: 3, status: "active", save: jest.fn() };
    jest.spyOn(BatchModel, "findOne").mockResolvedValue(batchDoc as never);
    jest.spyOn(RolloverBatchModel, "create").mockRejectedValue(Object.assign(new Error("E11000"), { code: 11000 }));

    const res = await request(app)
      .post("/api/v1/lifecycle/rollover/commit")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ batchId: BATCH_ID, targetSemester: 4 });

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/already in progress/i);
  });

  it("D3: commits promotion with offering clone, then undoes within window, and rejects expired undo", async () => {
    const batchDoc = { _id: BATCH_ID, departmentId: DEPT_CSE_ID, currentSemester: 3, status: "active", save: jest.fn().mockResolvedValue(undefined) };
    const prof1 = { _id: "p1", userId: STU_1_ID, currentSemester: 3, status: "active", repeatFlag: false, alumniExpiresAt: null, save: jest.fn().mockResolvedValue(undefined) };
    const prof2 = { _id: "p2", userId: STU_2_ID, currentSemester: 3, status: "active", repeatFlag: false, alumniExpiresAt: null, save: jest.fn().mockResolvedValue(undefined) };
    jest.spyOn(BatchModel, "findOne").mockResolvedValue(batchDoc as never);
    jest.spyOn(RolloverBatchModel, "create").mockResolvedValue({ _id: ROLLOVER_ID, status: "processing", save: jest.fn() } as never);
    jest.spyOn(RolloverBatchModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    jest.spyOn(StudentProfileModel, "find").mockResolvedValue([prof1, prof2] as never);
    jest.spyOn(User, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    jest.spyOn(SubjectOfferingModel, "find").mockReturnValue(
      leanChain([
        {
          subjectMasterId: null,
          code: "CSE301",
          name: "DSA",
          type: "theory",
          departmentId: DEPT_CSE_ID,
          academicSessionId: SESSION_1_ID,
          batchId: BATCH_ID,
          sectionId: SECTION_ID,
          teacherId: TEACHER_ID,
          coTeacherIds: [],
        },
      ]) as never
    );
    jest.spyOn(SubjectOfferingModel, "findOne").mockReturnValue(leanChain(null) as never);
    jest.spyOn(SubjectOfferingModel, "create").mockResolvedValue({ _id: "507f1f77bcf86cd799439099" } as never);

    const commitRes = await request(app)
      .post("/api/v1/lifecycle/rollover/commit")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ batchId: BATCH_ID, targetSemester: 4, detainStudentIds: [STU_2_ID], copyOfferings: true });

    expect(commitRes.status).toBe(201);
    expect(commitRes.body.data.promotedCount).toBe(1);
    expect(commitRes.body.data.detainedCount).toBe(1);
    expect(commitRes.body.data.createdOfferings).toBe(1);
    expect(prof1.currentSemester).toBe(4);
    expect(prof2.status).toBe("detained");
    expect(prof2.repeatFlag).toBe(true);

    // Undo within window
    const rbDoc = {
      _id: ROLLOVER_ID,
      batchId: BATCH_ID,
      departmentId: DEPT_CSE_ID,
      status: "completed",
      undoUntil: futureDate,
      previousStudentStates: [{ profileId: "p1", userId: STU_1_ID, currentSemester: 3, status: "active", repeatFlag: false, alumniExpiresAt: null }],
      previousBatchState: { currentSemester: 3, status: "active" },
      createdOfferingIds: ["507f1f77bcf86cd799439099"],
      save: jest.fn().mockResolvedValue(undefined),
    };
    jest.spyOn(RolloverBatchModel, "findById").mockResolvedValue(rbDoc as never);
    const profRestoreSpy = jest.spyOn(StudentProfileModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    const batchRestoreSpy = jest.spyOn(BatchModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    const offSoftDeleteSpy = jest.spyOn(SubjectOfferingModel, "updateMany").mockResolvedValue({ modifiedCount: 1 } as never);

    const undoRes = await request(app)
      .post(`/api/v1/lifecycle/rollover/${ROLLOVER_ID}/undo`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));
    expect(undoRes.status).toBe(200);
    expect(rbDoc.status).toBe("undone");
    expect(profRestoreSpy).toHaveBeenCalled();
    expect(batchRestoreSpy).toHaveBeenCalledWith({ _id: BATCH_ID }, { $set: { currentSemester: 3, status: "active" } });
    expect(offSoftDeleteSpy).toHaveBeenCalled();

    // Expired undo rejected
    jest.spyOn(RolloverBatchModel, "findById").mockResolvedValue({ ...rbDoc, status: "completed", undoUntil: pastDate } as never);
    const expiredUndo = await request(app)
      .post(`/api/v1/lifecycle/rollover/${ROLLOVER_ID}/undo`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));
    expect(expiredUndo.status).toBe(400);
    expect(expiredUndo.body.message).toMatch(/expired/i);
  });

  it("D4/D5: copies offerings and timetable slots into a new academic year session", async () => {
    jest.spyOn(AcademicSessionModel, "findOne").mockImplementation(((q: Record<string, unknown>) => {
      if (q._id) return leanChain({ _id: SESSION_1_ID, label: "2026-27", term: "odd" });
      return Promise.resolve(null);
    }) as never);
    jest.spyOn(AcademicSessionModel, "create").mockResolvedValue({ _id: SESSION_2_ID, label: "2027-28", term: "odd" } as never);
    jest.spyOn(SubjectOfferingModel, "find").mockReturnValue(
      leanChain([{ _id: OFF_ID, code: "CSE301", name: "DSA", type: "theory", departmentId: DEPT_CSE_ID, batchId: BATCH_ID, semesterNumber: 3, sectionId: SECTION_ID, teacherId: TEACHER_ID }]) as never
    );
    jest.spyOn(SubjectOfferingModel, "create").mockResolvedValue({ _id: "507f1f77bcf86cd799439098" } as never);
    jest.spyOn(TimetableSlotModel, "find").mockReturnValue(
      leanChain([{ offeringId: OFF_ID, sectionId: SECTION_ID, teacherId: TEACHER_ID, day: "Mon", period: 1 }]) as never
    );
    const slotCreateSpy = jest.spyOn(TimetableSlotModel, "create").mockResolvedValue({} as never);

    const res = await request(app)
      .post("/api/v1/lifecycle/academic-year/copy")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .send({ sourceSessionId: SESSION_1_ID, targetLabel: "2027-28", targetTerm: "odd", startDate: "2027-07-01", endDate: "2027-12-15" });

    expect(res.status).toBe(201);
    expect(res.body.data.offeringsCopied).toBe(1);
    expect(res.body.data.slotsCopied).toBe(1);
    expect(slotCreateSpy).toHaveBeenCalledTimes(1);
  });

  it("D6/C13/G7: graduates batch to alumni, enforces read-only writes (403) and blocks expired alumni (403)", async () => {
    const batchDoc = { _id: BATCH_ID, departmentId: DEPT_CSE_ID, currentSemester: 8, status: "active", save: jest.fn().mockResolvedValue(undefined) };
    const prof = { _id: "p1", userId: STU_1_ID, currentSemester: 8, status: "active", repeatFlag: false, alumniExpiresAt: null as Date | null, save: jest.fn().mockResolvedValue(undefined) };
    jest.spyOn(BatchModel, "findOne").mockResolvedValue(batchDoc as never);
    jest.spyOn(RolloverBatchModel, "create").mockResolvedValue({ _id: ROLLOVER_ID, status: "processing" } as never);
    jest.spyOn(RolloverBatchModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    jest.spyOn(StudentProfileModel, "find").mockResolvedValue([prof] as never);
    const userUpdSpy = jest.spyOn(User, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);

    const gradRes = await request(app)
      .post("/api/v1/lifecycle/rollover/commit")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .send({ batchId: BATCH_ID, graduate: true });

    expect(gradRes.status).toBe(201);
    expect(prof.status).toBe("alumni");
    expect(batchDoc.status).toBe("graduated");
    expect(userUpdSpy).toHaveBeenCalledWith({ _id: STU_1_ID }, expect.objectContaining({ $set: expect.objectContaining({ isReadOnly: true }) }));

    // Active alumni: GET allowed
    jest.spyOn(StudentStatusHistoryModel, "find").mockReturnValue(leanChain([]) as never);
    const okGet = await request(app)
      .get(`/api/v1/lifecycle/students/${ALUMNI_ACTIVE_ID}/history`)
      .set("Authorization", bearer(ALUMNI_ACTIVE_ID, "student", DEPT_CSE_ID));
    expect(okGet.status).toBe(200);

    // Active alumni: POST/write blocked
    const denyWrite = await request(app)
      .post("/api/v1/attendance/leaves")
      .set("Authorization", bearer(ALUMNI_ACTIVE_ID, "student", DEPT_CSE_ID))
      .send({ fromDate: "2026-12-27", toDate: "2026-12-28", reason: "Trying to write" });
    expect(denyWrite.status).toBe(403);
    expect(denyWrite.body.message).toMatch(/read-only/i);

    // Expired alumni: blocked on every endpoint
    const denyExpired = await request(app)
      .get(`/api/v1/lifecycle/students/${ALUMNI_EXPIRED_ID}/history`)
      .set("Authorization", bearer(ALUMNI_EXPIRED_ID, "student", DEPT_CSE_ID));
    expect(denyExpired.status).toBe(403);
    expect(denyExpired.body.message).toMatch(/expired/i);

    // Expired alumni: login blocked
    jest.spyOn(User, "findOne").mockResolvedValue({
      ...usersById[ALUMNI_EXPIRED_ID],
      password: "hash",
      matchPassword: jest.fn().mockResolvedValue(true),
    });
    const denyLogin = await request(app)
      .post("/api/v1/auth/v2/login")
      .send({ email: "alum2@demo.edu", password: "Password123!" });
    expect(denyLogin.status).toBe(403);
    expect(denyLogin.body.message).toMatch(/expired/i);
  });

  it("C1/C2: recomputeOfferingSummaries respects explicit startDate/endDate without dropping regular sessions", async () => {
    jest.spyOn(EnrollmentModel, "find").mockReturnValue(
      leanChain([
        {
          studentId: STU_1_ID,
          enrolledAt: new Date("2026-12-27T00:00:00.000Z"),
          startDate: "2026-08-10",
          endDate: "2026-08-20",
          status: "active",
        },
        {
          studentId: STU_2_ID,
          enrolledAt: new Date("2026-12-27T00:00:00.000Z"),
          startDate: null,
          endDate: null,
          status: "enrolled",
        },
      ]) as never
    );
    jest.spyOn(AttendanceSessionModel, "find").mockReturnValue(
      leanChain([
        { date: "2026-08-05", records: [{ studentId: STU_1_ID, status: "absent" }, { studentId: STU_2_ID, status: "absent" }] },
        { date: "2026-08-12", records: [{ studentId: STU_1_ID, status: "present" }, { studentId: STU_2_ID, status: "present" }] },
        { date: "2026-08-25", records: [{ studentId: STU_1_ID, status: "absent" }, { studentId: STU_2_ID, status: "absent" }] },
      ]) as never
    );
    const bulkSpy = jest.spyOn(AttendanceSummaryModel, "bulkWrite").mockResolvedValue({} as never);

    await recomputeOfferingSummaries(OFF_ID, SESSION_1_ID, false);

    expect(bulkSpy).toHaveBeenCalledTimes(1);
    const ops = bulkSpy.mock.calls[0][0] as unknown as Array<{ updateOne: { filter: { studentId: string }; update: { $set: { held: number; present: number; percentage: number } } } }>;
    const stu1 = ops.find((o) => o.updateOne.filter.studentId === STU_1_ID)!;
    const stu2 = ops.find((o) => o.updateOne.filter.studentId === STU_2_ID)!;
    expect(stu1.updateOne.update.$set.held).toBe(1);
    expect(stu1.updateOne.update.$set.present).toBe(1);
    expect(stu1.updateOne.update.$set.percentage).toBe(100);
    // Regular student with default enrolledAt (later than session dates) keeps all 3 sessions
    expect(stu2.updateOne.update.$set.held).toBe(3);
    expect(stu2.updateOne.update.$set.present).toBe(1);
  });

  it("C2/C3/C4/C5/B7: records lifecycle events, revokes tokens on TC, and recomputes on semester correction", async () => {
    const stuDoc: Record<string, unknown> = { ...usersById[STU_1_ID], save: jest.fn().mockResolvedValue(undefined) };
    jest.spyOn(User, "findOne").mockResolvedValue(stuDoc);
    jest.spyOn(StudentProfileModel, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    jest.spyOn(EnrollmentModel, "updateMany").mockResolvedValue({ modifiedCount: 1 } as never);
    jest.spyOn(EnrollmentModel, "findOneAndUpdate").mockResolvedValue({ _id: "enr1" } as never);
    jest.spyOn(EnrollmentModel, "find").mockReturnValue(leanChain([]) as never);
    jest.spyOn(SubjectOfferingModel, "findOne").mockReturnValue(leanChain({ _id: OFF_ID, academicSessionId: SESSION_1_ID }) as never);
    const revokeSpy = jest.spyOn(RefreshTokenModel, "updateMany").mockResolvedValue({ modifiedCount: 1 } as never);
    const histSpy = jest.spyOn(StudentStatusHistoryModel, "create").mockResolvedValue({ _id: "h1" } as never);

    const tcRes = await request(app)
      .post(`/api/v1/lifecycle/students/${STU_1_ID}/lifecycle-event`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ eventType: "tc", effectiveDate: "2026-12-27", reason: "Transfer certificate issued" });
    expect(tcRes.status).toBe(201);
    expect(stuDoc.active).toBe(false);
    expect(stuDoc.exitDate).toBe("2026-12-27");
    expect(revokeSpy).toHaveBeenCalled();

    const backlogRes = await request(app)
      .post(`/api/v1/lifecycle/students/${STU_1_ID}/lifecycle-event`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ eventType: "backlog_enroll", backlogOfferingId: OFF_ID, reason: "Carry-over DSA backlog" });
    expect(backlogRes.status).toBe(201);

    const transferRes = await request(app)
      .post(`/api/v1/lifecycle/students/${STU_1_ID}/lifecycle-event`)
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .send({ eventType: "branch_transfer", newBranch: "ECE", reason: "Approved branch upgrade" });
    expect(transferRes.status).toBe(201);
    expect(stuDoc.branch).toBe("ECE");

    const fixSemRes = await request(app)
      .post(`/api/v1/lifecycle/students/${STU_1_ID}/lifecycle-event`)
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .send({ eventType: "semester_correction", newSemester: 4, reason: "Correcting data entry error" });
    expect(fixSemRes.status).toBe(201);
    expect(stuDoc.semester).toBe(4);
    expect(histSpy).toHaveBeenCalledTimes(4);
  });

  it("C6: merges duplicate student records safely (admin only) and blocks cross-dept HOD history reads", async () => {
    const primary: Record<string, unknown> = { ...usersById[STU_1_ID], save: jest.fn().mockResolvedValue(undefined) };
    const dup: Record<string, unknown> = { ...usersById[STU_2_ID], save: jest.fn().mockResolvedValue(undefined) };
    jest.spyOn(User, "findOne").mockImplementation(((q: Record<string, unknown>) => {
      if (String(q._id) === STU_1_ID) return Promise.resolve(primary);
      if (String(q._id) === STU_2_ID) return Promise.resolve(dup);
      return leanChain(null);
    }) as never);
    jest.spyOn(EnrollmentModel, "updateMany").mockResolvedValue({ modifiedCount: 2 } as never);
    jest.spyOn(AttendanceCorrectionRequestModel, "updateMany").mockResolvedValue({ modifiedCount: 1 } as never);
    jest.spyOn(RefreshTokenModel, "updateMany").mockResolvedValue({ modifiedCount: 1 } as never);
    jest.spyOn(StudentStatusHistoryModel, "create").mockResolvedValue({ _id: "h-merge" } as never);

    const hodMerge = await request(app)
      .post("/api/v1/lifecycle/students/merge-duplicates")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ primaryUserId: STU_1_ID, duplicateUserId: STU_2_ID, reason: "Duplicate roll number import" });
    expect(hodMerge.status).toBe(403);

    const mergeRes = await request(app)
      .post("/api/v1/lifecycle/students/merge-duplicates")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .send({ primaryUserId: STU_1_ID, duplicateUserId: STU_2_ID, reason: "Duplicate roll number import" });
    expect(mergeRes.status).toBe(200);
    expect(dup.active).toBe(false);
    expect(dup.deletedAt).toBeTruthy();

    jest.spyOn(User, "findOne").mockReturnValue(leanChain({ departmentId: DEPT_CSE_ID }) as never);
    const crossHist = await request(app)
      .get(`/api/v1/lifecycle/students/${STU_1_ID}/history`)
      .set("Authorization", bearer(HOD_ECE_ID, "hod", DEPT_ECE_ID));
    expect(crossHist.status).toBe(403);
  });

  it("B5: marks a first-year common subject offering shared across branches with HOD scoping", async () => {
    const offDoc = { _id: OFF_ID, departmentId: DEPT_CSE_ID, isCommonFirstYear: false, sharedBranchCodes: [] as string[], save: jest.fn().mockResolvedValue(undefined) };
    jest.spyOn(SubjectOfferingModel, "findOne").mockResolvedValue(offDoc as never);

    const crossDept = await request(app)
      .patch(`/api/v1/lifecycle/offerings/${OFF_ID}/shared-branches`)
      .set("Authorization", bearer(HOD_ECE_ID, "hod", DEPT_ECE_ID))
      .send({ isCommonFirstYear: true, sharedBranchCodes: ["CSE", "ECE"] });
    expect(crossDept.status).toBe(403);

    const res = await request(app)
      .patch(`/api/v1/lifecycle/offerings/${OFF_ID}/shared-branches`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ isCommonFirstYear: true, sharedBranchCodes: ["cse", "ECE", "ME", "CSE"] });
    expect(res.status).toBe(200);
    expect(offDoc.isCommonFirstYear).toBe(true);
    expect(offDoc.sharedBranchCodes).toEqual(["CSE", "ECE", "ME"]);
  });
});
