import jwt from "jsonwebtoken";
import request from "supertest";
import { resetEnvCache, validateEnv } from "../core/env";
import { createApp } from "../app";
import { DepartmentModel } from "../modules/academics/models";
import * as auditService from "../modules/audit/audit.service";

const User = require("../../models/User");
const Subject = require("../../models/Subject");
const Timetable = require("../../models/Timetable");

const COLLEGE_ID = "507f1f77bcf86cd799439011";
const DEPT_CSE_ID = "507f1f77bcf86cd799439021";
const DEPT_ECE_ID = "507f1f77bcf86cd799439022";
const ADMIN_ID = "507f1f77bcf86cd799439031";
const HOD_CSE_ID = "507f1f77bcf86cd799439032";
const CSE_TEACHER_ID = "507f1f77bcf86cd799439033";
const ECE_TEACHER_ID = "507f1f77bcf86cd799439034";
const ECE_SUBJECT_ID = "507f1f77bcf86cd799439041";
const CSE_SUBJECT_ID = "507f1f77bcf86cd799439042";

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
  RATE_LIMIT_MAX: "300",
  AUTH_RATE_LIMIT_MAX: "20",
};

const usersById: Record<string, Record<string, unknown>> = {
  [ADMIN_ID]: { _id: ADMIN_ID, role: "college_admin", collegeId: COLLEGE_ID, status: "active", active: true },
  [HOD_CSE_ID]: { _id: HOD_CSE_ID, role: "hod", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
  [CSE_TEACHER_ID]: { _id: CSE_TEACHER_ID, role: "teacher", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, department: "CSE", status: "active", active: true },
  [ECE_TEACHER_ID]: { _id: ECE_TEACHER_ID, role: "teacher", collegeId: COLLEGE_ID, departmentId: DEPT_ECE_ID, department: "ECE", status: "active", active: true },
};

function bearer(userId: string, role: string, departmentId?: string | null) {
  return `Bearer ${jwt.sign(
    { sub: userId, role, collegeId: COLLEGE_ID, departmentId: departmentId ?? null, type: "access" },
    baseEnv.JWT_SECRET,
    { expiresIn: "15m" }
  )}`;
}

function leanQuery<T>(value: T) {
  return {
    select: () => ({ lean: async () => value }),
    lean: async () => value,
  };
}

describe("Admin (College Admin) vs HOD Split & Department Isolation", () => {
  const app = createApp(validateEnv(baseEnv));

  beforeAll(() => {
    Object.assign(process.env, baseEnv);
    resetEnvCache();
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(User, "findById").mockImplementation(((id: unknown) => leanQuery(usersById[String(id)] || null)) as never);
    jest.spyOn(DepartmentModel, "findOne").mockImplementation(((query?: Record<string, unknown>) => {
      if (String(query?._id) === DEPT_CSE_ID) {
        return { lean: async () => ({ _id: DEPT_CSE_ID, code: "CSE", name: "Computer Science" }) };
      }
      if (String(query?._id) === DEPT_ECE_ID) {
        return { lean: async () => ({ _id: DEPT_ECE_ID, code: "ECE", name: "Electronics" }) };
      }
      return { lean: async () => null };
    }) as never);
    jest.spyOn(auditService, "recordAudit").mockResolvedValue(undefined as never);
  });

  it("blocks Admin from directly creating subjects, timetable slots, students, or teachers", async () => {
    const subRes = await request(app)
      .post("/api/v1/campus/admin/subjects")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .send({ name: "DSA", code: "CSE301", branch: "CSE", semester: 3 });
    expect(subRes.status).toBe(403);

    const ttRes = await request(app)
      .post("/api/v1/campus/admin/timetable")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .send({ branch: "CSE", semester: 3, day: "Mon", period: 1, subject: CSE_SUBJECT_ID });
    expect(ttRes.status).toBe(403);

    const stuRes = await request(app)
      .post("/api/v1/campus/admin/users")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .send({ name: "Stu", email: "stu@gmail.com", role: "student", rollNo: "25CSE001", branch: "CSE", batch: "2k25-29", semester: 3 });
    expect(stuRes.status).toBe(403);

    const tchRes = await request(app)
      .post("/api/v1/campus/admin/users")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .send({ name: "Prof", email: "prof@gmail.com", role: "teacher", department: "CSE" });
    expect(tchRes.status).toBe(403);
  });

  it("blocks CSE HOD from creating HOD accounts or reading/editing ECE subjects, timetable, or reports", async () => {
    const hodRes = await request(app)
      .post("/api/v1/campus/admin/users")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ name: "New HOD", email: "newhod@gmail.com", role: "hod", departmentCode: "ECE" });
    expect(hodRes.status).toBe(403);

    const eceSubList = await request(app)
      .get("/api/v1/campus/admin/subjects?branch=ECE")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));
    expect(eceSubList.status).toBe(403);

    const eceTt = await request(app)
      .get("/api/v1/campus/admin/timetable?branch=ECE&semester=3")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));
    expect(eceTt.status).toBe(403);

    const eceRep = await request(app)
      .get("/api/v1/campus/admin/report?branch=ECE&semester=3")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));
    expect(eceRep.status).toBe(403);
  });

  it("blocks CSE HOD from assigning an ECE teacher to a CSE subject or editing an ECE subject", async () => {
    jest.spyOn(User, "findOne").mockImplementation(((q: Record<string, unknown>) => leanQuery(usersById[String(q._id)] || null)) as never);
    jest.spyOn(Subject, "findById").mockImplementation(((id: unknown) => {
      if (String(id) === ECE_SUBJECT_ID) return Promise.resolve({ _id: ECE_SUBJECT_ID, branch: "ECE", semester: 3 });
      return Promise.resolve(null);
    }) as never);

    const assignWrongTeacher = await request(app)
      .post("/api/v1/campus/admin/subjects")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ name: "OS", code: "CSE302", branch: "CSE", semester: 3, teacher: ECE_TEACHER_ID });
    expect(assignWrongTeacher.status).toBe(403);

    const editEceSub = await request(app)
      .put(`/api/v1/campus/admin/subjects/${ECE_SUBJECT_ID}`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ name: "Hacked" });
    expect(editEceSub.status).toBe(403);
  });

  it("allows CSE HOD to create a CSE subject with a CSE teacher and delete only own dept timetable slots", async () => {
    jest.spyOn(User, "findOne").mockImplementation(((q: Record<string, unknown>) => leanQuery(usersById[String(q._id)] || null)) as never);
    jest.spyOn(Subject, "create").mockImplementation((async (doc: Record<string, unknown>) => ({ _id: CSE_SUBJECT_ID, ...doc })) as never);

    const okSub = await request(app)
      .post("/api/v1/campus/admin/subjects")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ name: "Operating Systems", code: "CSE302", branch: "CSE", semester: 3, teacher: CSE_TEACHER_ID });
    expect(okSub.status).toBe(201);
    expect(okSub.body.branch).toBe("CSE");

    jest.spyOn(Timetable, "findById").mockResolvedValue({ _id: "507f1f77bcf86cd799439055", branch: "ECE" } as never);
    const badDel = await request(app)
      .delete("/api/v1/campus/admin/timetable/507f1f77bcf86cd799439055")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));
    expect(badDel.status).toBe(403);
  });

  it("allows only HOD (not Admin) to dispatch department monthly student reports", async () => {
    const adminSend = await request(app)
      .post("/api/v1/campus/admin/send-report")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .send({});
    expect(adminSend.status).toBe(403);

    const monthlyReport = require("../../jobs/monthlyReport");
    const spy = jest.spyOn(monthlyReport, "sendMonthlyReports").mockResolvedValue({ sent: 0, failed: 0, total: 0, month: "Dec 2026" });

    const hodSend = await request(app)
      .post("/api/v1/campus/admin/send-report")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({});
    expect(hodSend.status).toBe(200);
    expect(hodSend.body.message).toContain("CSE");
    expect(spy).toHaveBeenCalledWith(undefined, { branch: "CSE" });
  });
});
