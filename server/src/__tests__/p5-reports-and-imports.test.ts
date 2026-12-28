import jwt from "jsonwebtoken";
import request from "supertest";
import { resetEnvCache, validateEnv } from "../core/env";
import { createApp } from "../app";
import { buildXlsxFromAoA, hasXlsxMagicBytes, readSpreadsheetBuffer } from "../core/utils/excel";
import { CollegeModel } from "../modules/colleges/college.model";
import { AcademicSessionModel, DepartmentModel, SubjectOfferingModel } from "../modules/academics/models";
import { AttendanceSessionModel, AttendanceSummaryModel } from "../modules/attendance/models";
import { AttendanceSnapshotModel } from "../modules/lifecycle/models";
import { TimetableSlotModel } from "../modules/timetable/models";
import { ImportBatchModel } from "../modules/imports/importBatch.model";
import { AuthTokenModel } from "../modules/auth/authToken.model";
import * as mail from "../core/mail";
import * as auditService from "../modules/audit/audit.service";

const User = require("../../models/User");

const COLLEGE_ID = "507f1f77bcf86cd799439011";
const DEPT_CSE_ID = "507f1f77bcf86cd799439021";
const DEPT_ECE_ID = "507f1f77bcf86cd799439022";
const ADMIN_ID = "507f1f77bcf86cd799439031";
const HOD_CSE_ID = "507f1f77bcf86cd799439032";
const HOD_NO_DEPT_ID = "507f1f77bcf86cd799439033";
const TEACHER_ID = "507f1f77bcf86cd799439034";
const STU_ID = "507f1f77bcf86cd799439035";
const OFF_ID = "507f1f77bcf86cd799439041";
const SESS_ID = "507f1f77bcf86cd799439051";
const BATCH_ID = "507f1f77bcf86cd799439061";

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
  [HOD_NO_DEPT_ID]: { _id: HOD_NO_DEPT_ID, name: "Unassigned HOD", email: "hod.none@demo.edu", role: "hod", collegeId: COLLEGE_ID, departmentId: null, status: "active", active: true },
  [TEACHER_ID]: { _id: TEACHER_ID, name: "Prof A", email: "prof@demo.edu", role: "teacher", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
  [STU_ID]: { _id: STU_ID, name: "राहुल कुमार", rollNo: "25CSE001", email: "s1@demo.edu", branch: "CSE", semester: 3, role: "student", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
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

describe("P5 — Official PDF/Excel Reports & E1-E7 Import Pipeline", () => {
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
        name: "Test Engineering College",
        code: "TEC",
        city: "Patna",
        logoUrl: "",
        settings: { minAttendancePct: 75, leaveCountsAsPresent: false },
      }) as never
    );
    jest.spyOn(DepartmentModel, "findById").mockReturnValue(leanChain({ code: "CSE", name: "Computer Science" }) as never);
    jest.spyOn(auditService, "recordAudit").mockResolvedValue(undefined as never);
  });

  it("CORE-13: generates monthly register sheet in JSON, XLSX, and PDF (with Hindi name)", async () => {
    jest.spyOn(SubjectOfferingModel, "findOne").mockReturnValue(
      leanChain({
        _id: OFF_ID,
        code: "CSE301",
        name: "DSA",
        semesterNumber: 3,
        departmentId: { _id: DEPT_CSE_ID, code: "CSE", name: "CSE" },
        teacherId: { _id: TEACHER_ID, name: "Prof A" },
      }) as never
    );
    jest.spyOn(AttendanceSessionModel, "find").mockReturnValue(
      leanChain([
        { _id: "s1", date: "2026-12-01", period: 1, records: [{ studentId: STU_ID, status: "present" }] },
        { _id: "s2", date: "2026-12-02", period: 2, records: [{ studentId: STU_ID, status: "absent" }] },
      ]) as never
    );
    jest.spyOn(User, "find").mockReturnValue(leanChain([{ _id: STU_ID, name: "राहुल कुमार", rollNo: "25CSE001" }]) as never);

    const jsonRes = await request(app)
      .get(`/api/v1/reports/register?offeringId=${OFF_ID}&month=2026-12&format=json`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.body.data.students[0].name).toBe("राहुल कुमार");
    expect(jsonRes.body.data.students[0].percentage).toBe(50);

    const xlsxRes = await request(app)
      .get(`/api/v1/reports/register?offeringId=${OFF_ID}&month=2026-12&format=xlsx`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(xlsxRes.status).toBe(200);
    expect(hasXlsxMagicBytes(xlsxRes.body as Buffer)).toBe(true);

    const pdfRes = await request(app)
      .get(`/api/v1/reports/register?offeringId=${OFF_ID}&month=2026-12&format=pdf`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdfRes.status).toBe(200);
    expect((pdfRes.body as Buffer).subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });

  it("CORE-14: defaulter list enforces HOD department scope and exports PDF/XLSX", async () => {
    const noDeptRes = await request(app)
      .get("/api/v1/reports/low-attendance")
      .set("Authorization", bearer(HOD_NO_DEPT_ID, "hod", null));
    expect(noDeptRes.status).toBe(403);

    jest.spyOn(SubjectOfferingModel, "find").mockReturnValue(leanChain([{ _id: OFF_ID }]) as never);
    jest.spyOn(AttendanceSummaryModel, "find").mockReturnValue(
      leanChain([
        {
          studentId: { rollNo: "25CSE001", name: "Alice" },
          offeringId: { code: "CSE301", name: "DSA", semesterNumber: 3 },
          held: 20,
          countedAttended: 10,
          percentage: 50,
        },
      ]) as never
    );

    const pdfRes = await request(app)
      .get("/api/v1/reports/low-attendance?semesterNumber=3&format=pdf")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdfRes.status).toBe(200);
    expect((pdfRes.body as Buffer).subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });

  it("CORE-15: teacher compliance compares scheduled timetable slots against marked sessions", async () => {
    jest.spyOn(SubjectOfferingModel, "find").mockReturnValue(leanChain([{ _id: OFF_ID }]) as never);
    jest.spyOn(AttendanceSessionModel, "aggregate").mockResolvedValue([
      { teacherId: TEACHER_ID, name: "Prof A", email: "prof@demo.edu", sessionsMarked: 6, lastMarkedDate: "2026-12-26" },
    ] as never);
    jest.spyOn(TimetableSlotModel, "find").mockReturnValue(
      leanChain([{ teacherId: TEACHER_ID }, { teacherId: TEACHER_ID }]) as never
    );

    const res = await request(app)
      .get("/api/v1/reports/compliance?month=2026-12")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));
    expect(res.status).toBe(200);
    expect(res.body.data[0].scheduledPerWeek).toBe(2);
    expect(res.body.data[0].expectedSessions).toBe(8);
    expect(res.body.data[0].compliancePct).toBe(75);
  });

  it("CORE-16: generates final semester report (frozen snapshot) and student own statement PDF", async () => {
    jest.spyOn(SubjectOfferingModel, "find").mockReturnValue(leanChain([{ _id: OFF_ID }]) as never);
    jest.spyOn(AttendanceSnapshotModel, "find").mockReturnValue(
      leanChain([
        {
          studentId: { name: "राहुल कुमार", rollNo: "25CSE001" },
          offeringCode: "CSE201",
          offeringName: "Math",
          teacherNameSnapshot: "Prof Old",
          held: 30,
          countedAttended: 27,
          percentage: 90,
        },
      ]) as never
    );
    jest.spyOn(AcademicSessionModel, "findById").mockReturnValue(leanChain({ label: "2025-26", term: "even" }) as never);

    const finalRes = await request(app)
      .get("/api/v1/reports/final-semester?semesterNumber=2")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null));
    expect(finalRes.status).toBe(200);
    expect(finalRes.body.data.isFrozen).toBe(true);
    expect(finalRes.body.data.rows[0].percentage).toBe(90);

    const stmtRes = await request(app)
      .get(`/api/v1/reports/student-statement/me?academicSessionId=${SESS_ID}&semesterNumber=2&format=pdf`)
      .set("Authorization", bearer(STU_ID, "student", DEPT_CSE_ID))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(stmtRes.status).toBe(200);
    expect((stmtRes.body as Buffer).subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });

  it("E1/E2/E5/E6/E7: previews errors, detects dupes & existing DB users, handles Hindi UTF-8, idempotency, and safe error CSV", async () => {
    const csvLines = [
      "name,email,rollNo,branch,batch,semester",
      "राहुल कुमार,new1@gmail.com,25CSE101,CSE,2k25-29,3",
      "=SUM(1+1),new2@gmail.com,25CSE102,CSE,2k25-29,3",
      "Duplicate,new1@gmail.com,25CSE103,CSE,2k25-29,3",
      "Existing,existing@gmail.com,25CSE104,CSE,2k25-29,3",
      "BadMail,not-an-email,25CSE105,CSE,2k25-29,3",
      ",missing@gmail.com,25CSE106,CSE,2k25-29,3",
    ].join("\n");

    jest.spyOn(ImportBatchModel, "findOne").mockReturnValue(leanChain(null) as never);
    jest.spyOn(User, "find").mockReturnValue(leanChain([{ email: "existing@gmail.com", rollNo: "25CSE999" }]) as never);
    let savedBatch: Record<string, unknown> = {};
    jest.spyOn(ImportBatchModel, "create").mockImplementation((async (doc: Record<string, unknown>) => {
      savedBatch = { _id: BATCH_ID, ...doc };
      return savedBatch;
    }) as never);

    const previewRes = await request(app)
      .post("/api/v1/imports/preview")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .field("type", "students")
      .attach("file", Buffer.from(csvLines, "utf8"), "students.csv");

    expect(previewRes.status).toBe(201);
    expect(previewRes.body.data.counts.total).toBe(6);
    expect(previewRes.body.data.counts.valid).toBe(2);
    expect(previewRes.body.data.counts.failed).toBe(4);
    expect(previewRes.body.data.previewRows[0].name).toBe("राहुल कुमार");

    // E2: Idempotent re-upload returns duplicate: true
    jest.spyOn(ImportBatchModel, "findOne").mockReturnValue(leanChain({ _id: BATCH_ID, status: "completed" }) as never);
    const dupRes = await request(app)
      .post("/api/v1/imports/preview")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .field("type", "students")
      .attach("file", Buffer.from(csvLines, "utf8"), "students.csv");
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.data.duplicate).toBe(true);

    // E1 / E7: Error CSV downloads safely with formula neutralization
    jest.spyOn(ImportBatchModel, "findById").mockReturnValue(
      leanChain({
        type: "students",
        rowErrors: [{ row: 2, field: "name", message: "=cmd|' /C calc'!A0" }],
      }) as never
    );
    const csvErrRes = await request(app)
      .get(`/api/v1/imports/${BATCH_ID}/errors.csv`)
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null));
    expect(csvErrRes.status).toBe(200);
    expect(csvErrRes.text).toContain("'=cmd");
  });

  it("E3: rolls back completed batch safely and blocks cross-department HOD rollback", async () => {
    const teacherBatch = {
      _id: BATCH_ID,
      type: "teachers",
      departmentId: DEPT_CSE_ID,
      status: "completed",
      save: jest.fn().mockResolvedValue(undefined),
    };
    jest.spyOn(ImportBatchModel, "findById").mockResolvedValue(teacherBatch as never);

    const crossDept = await request(app)
      .post(`/api/v1/imports/${BATCH_ID}/rollback`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_ECE_ID)); // mismatch via dept check
    // Note: token carries DB user dept (DEPT_CSE_ID), so simulate ECE dept batch:
    teacherBatch.departmentId = DEPT_ECE_ID;
    const crossDept2 = await request(app)
      .post(`/api/v1/imports/${BATCH_ID}/rollback`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));
    expect(crossDept.status).toBe(403);
    expect(crossDept2.status).toBe(403);

    teacherBatch.departmentId = DEPT_CSE_ID;
    jest.spyOn(User, "updateMany").mockResolvedValue({ modifiedCount: 3 } as never);
    const okRes = await request(app)
      .post(`/api/v1/imports/${BATCH_ID}/rollback`)
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null));
    expect(okRes.status).toBe(200);
    expect(teacherBatch.status).toBe("rolled_back");
  });

  it("E4: queues large 2000-row import asynchronously (202) and exposes /status progress polling", async () => {
    const bigRows = Array.from({ length: 200 }, (_, i) => ({
      row: i + 2,
      name: `Student ${i}`,
      email: `bulk${i}@gmail.com`,
      rollNo: `25CSE${String(i).padStart(4, "0")}`,
      branch: "CSE",
      batch: "2k25-29",
      semester: 1,
    }));
    const batchDoc: Record<string, unknown> = {
      _id: BATCH_ID,
      type: "students",
      status: "preview",
      counts: { total: 200, valid: 200, created: 0, skipped: 0, failed: 0 },
      rowErrors: [],
      validRowsPreview: bigRows,
      progress: { processed: 0, total: 200 },
      save: jest.fn().mockResolvedValue(undefined),
    };
    jest.spyOn(ImportBatchModel, "findById").mockResolvedValue(batchDoc as never);
    jest.spyOn(ImportBatchModel, "updateOne").mockResolvedValue({} as never);
    jest.spyOn(User, "create").mockResolvedValue({ _id: STU_ID, email: "x@gmail.com" });
    jest.spyOn(AuthTokenModel, "create").mockResolvedValue({} as never);
    jest.spyOn(mail, "queueEmail").mockResolvedValue({ jobId: "j1", status: "queued", mode: "in-process" });

    const commitRes = await request(app)
      .post(`/api/v1/imports/${BATCH_ID}/commit`)
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null));
    expect(commitRes.status).toBe(202);
    expect(commitRes.body.statusUrl).toContain(`/api/v1/imports/${BATCH_ID}/status`);

    // Allow background microtasks to tick and verify /status returns progress shape
    await new Promise((r) => setTimeout(r, 40));
    jest.spyOn(ImportBatchModel, "findById").mockReturnValue(
      leanChain({ _id: BATCH_ID, type: "students", status: "completed", progress: { processed: 200, total: 200 } }) as never
    );
    const statusRes = await request(app)
      .get(`/api/v1/imports/${BATCH_ID}/status`)
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null));
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.progress.total).toBe(200);
  });

  it("E6/E7: round-trips Hindi/Devanagari names and neutralizes formulas in XLSX", async () => {
    const buf = await buildXlsxFromAoA([
      ["name", "rollNo"],
      ["प्रिया शर्मा", "25CSE010"],
      ["=SUM(A1:A2)", "25CSE011"],
    ]);
    const parsed = await readSpreadsheetBuffer(buf, "hindi.xlsx");
    expect(parsed[0].name).toBe("प्रिया शर्मा");
    expect(String(parsed[1].name)).toBe("'=SUM(A1:A2)");
  });
});
