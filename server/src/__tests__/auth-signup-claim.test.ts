import jwt from "jsonwebtoken";
import request from "supertest";
import { resetEnvCache, validateEnv } from "../core/env";
import { createApp } from "../app";
import { hashToken } from "../core/utils/crypto";
import { CollegeModel } from "../modules/colleges/college.model";
import { DepartmentModel, SubjectOfferingModel } from "../modules/academics/models";
import { AuthTokenModel } from "../modules/auth/authToken.model";
import { RefreshTokenModel } from "../modules/auth/refreshToken.model";
import { NotificationModel } from "../modules/notifications/notification.model";
import * as mail from "../core/mail";
import * as auditService from "../modules/audit/audit.service";
import { checkStrongPassword } from "@attendance/shared";

const User = require("../../models/User");
const Subject = require("../../models/Subject");

const COLLEGE_ID = "507f1f77bcf86cd799439011";
const DEPT_CSE_ID = "507f1f77bcf86cd799439021";
const DEPT_ECE_ID = "507f1f77bcf86cd799439022";
const SUBJ_ID = "507f1f77bcf86cd799439041";
const HOD_ID = "507f1f77bcf86cd799439032";
const TEACHER_ID = "507f1f77bcf86cd799439033";
const STU_ID = "507f1f77bcf86cd799439035";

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
  AUTH_RATE_LIMIT_MAX: "100",
};

function bearer(userId: string, role: string, departmentId: string | null = null) {
  return `Bearer ${jwt.sign(
    { sub: userId, role, activeRole: role, collegeId: COLLEGE_ID, departmentId, type: "access" },
    baseEnv.JWT_SECRET,
    { expiresIn: "15m" }
  )}`;
}

function leanChain<T>(value: T) {
  const obj = {
    select: () => obj,
    sort: () => obj,
    limit: () => obj,
    lean: async () => value,
    catch: async () => value,
  };
  return obj;
}

describe("Signup, Claim Account, OTP, Reset Password & Login Security", () => {
  const app = createApp(validateEnv(baseEnv));

  beforeAll(() => {
    Object.assign(process.env, baseEnv);
    resetEnvCache();
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(auditService, "recordAudit").mockResolvedValue(undefined as never);
    jest.spyOn(mail, "queueEmail").mockResolvedValue(undefined as never);
    jest.spyOn(AuthTokenModel, "updateMany").mockResolvedValue({ modifiedCount: 0 } as never);
    jest.spyOn(AuthTokenModel, "create").mockImplementation((async (doc: Record<string, unknown>) => ({ _id: "tok-1", ...doc })) as never);
    jest.spyOn(RefreshTokenModel, "updateMany").mockResolvedValue({ modifiedCount: 0 } as never);
    jest.spyOn(NotificationModel, "create").mockResolvedValue({ _id: "notif-1" } as never);
    jest.spyOn(CollegeModel, "findOne").mockReturnValue(
      leanChain({ _id: COLLEGE_ID, code: "TESTC", name: "Test College", status: "active" }) as never
    );
  });

  it("blocks weak, common, name-based, rollNo-based, and email-based passwords", () => {
    expect(checkStrongPassword("short")).toMatch(/8 characters/i);
    expect(checkStrongPassword("Password123")).toMatch(/common/i);
    expect(checkStrongPassword("12345678")).toMatch(/common/i);
    expect(checkStrongPassword("Rahul@9999", { name: "Rahul Kumar" })).toMatch(/name/i);
    expect(checkStrongPassword("My25CSE001!", { rollNo: "25CSE001" })).toMatch(/roll number/i);
    expect(checkStrongPassword("xrahulkumar1", { email: "rahulkumar@gmail.com" })).toMatch(/email/i);
    expect(checkStrongPassword("V3ry$afe!2026", { name: "Rahul Kumar", rollNo: "25CSE001", email: "rahul@gmail.com" })).toBeNull();
  });

  it("rejects empty/invalid fields and self-escalation (role=college_admin / status=active)", async () => {
    const emptyRes = await request(app).post("/api/v1/auth/v2/register").send({});
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.code).toBe("VALIDATION_ERROR");

    const escRole = await request(app).post("/api/v1/auth/v2/register").send({
      name: "Attacker",
      email: "atk@gmail.com",
      password: "Safe!Password99",
      role: "college_admin",
      collegeCode: "TESTC",
    });
    expect(escRole.status).toBe(400);

    const escStatus = await request(app).post("/api/v1/auth/v2/register").send({
      name: "Attacker",
      email: "atk@gmail.com",
      password: "Safe!Password99",
      role: "teacher",
      status: "active",
      collegeCode: "TESTC",
      subjectIds: [SUBJ_ID],
    });
    expect(escStatus.status).toBe(400);
  });

  it("rejects wrong branch code on /catalog/branch-check, /register, and /claim, and confirms valid branch code", async () => {
    jest.spyOn(DepartmentModel, "findOne").mockImplementation(((q: { code?: string }) =>
      leanChain(q.code === "CSE" ? { _id: DEPT_CSE_ID, code: "CSE", name: "Computer Science & Engineering" } : null)) as never);

    const badCheck = await request(app).get("/api/v1/auth/v2/catalog/branch-check?code=XYZ&collegeCode=TESTC");
    expect(badCheck.status).toBe(200);
    expect(badCheck.body.valid).toBe(false);

    const okCheck = await request(app).get("/api/v1/auth/v2/catalog/branch-check?code=CSE&collegeCode=TESTC");
    expect(okCheck.status).toBe(200);
    expect(okCheck.body).toEqual({ valid: true, code: "CSE", name: "Computer Science & Engineering" });

    const badReg = await request(app).post("/api/v1/auth/v2/register").send({
      name: "Asha Kumari",
      email: "asha@gmail.com",
      password: "Safe!Password99",
      role: "student",
      collegeCode: "TESTC",
      departmentCode: "XYZ",
      rollNo: "25XYZ001",
      batch: "2k25-29",
      semester: 1,
    });
    expect(badReg.status).toBe(400);
    expect(badReg.body.details?.[0]?.field).toBe("departmentCode");

    const badClaim = await request(app).post("/api/v1/auth/v2/claim").send({
      collegeCode: "TESTC",
      branchCode: "XYZ",
      rollNo: "25CSE001",
    });
    expect(badClaim.status).toBe(400);
    expect(badClaim.body.details?.[0]?.field).toBe("branchCode");
  });

  it("blocks teacher fields mixing, links pre-added teacher without duplicate, stays pending, and links subjects on HOD approve", async () => {
    // Student fields rejected on teacher signup
    const mixed = await request(app).post("/api/v1/auth/v2/register").send({
      name: "Prof Test",
      email: "prof@gmail.com",
      password: "Safe!Password99",
      role: "teacher",
      collegeCode: "TESTC",
      subjectIds: [SUBJ_ID],
      rollNo: "25CSE001",
    });
    expect(mixed.status).toBe(400);

    // Teacher signup links to pre-added invited teacher without User.create duplicate
    jest.spyOn(Subject, "find").mockReturnValue(leanChain([{ _id: SUBJ_ID, branch: "CSE" }]) as never);
    jest.spyOn(SubjectOfferingModel, "find").mockReturnValue(leanChain([]) as never);
    jest.spyOn(DepartmentModel, "findOne").mockReturnValue(leanChain({ _id: DEPT_CSE_ID, code: "CSE" }) as never);

    const invitedTeacher: Record<string, unknown> = {
      _id: TEACHER_ID,
      collegeId: COLLEGE_ID,
      departmentId: DEPT_CSE_ID,
      name: "Old Name",
      email: "prof.linked@gmail.com",
      role: "teacher",
      status: "invited",
      active: false,
      emailVerified: false,
      requestedSubjectIds: [],
      save: jest.fn().mockResolvedValue(true),
    };
    jest.spyOn(User, "findOne").mockResolvedValue(invitedTeacher as never);
    const createSpy = jest.spyOn(User, "create");

    const regRes = await request(app).post("/api/v1/auth/v2/register").send({
      name: "Prof Linked",
      email: "prof.linked@gmail.com",
      password: "Safe!Password99",
      role: "teacher",
      collegeCode: "TESTC",
      subjectIds: [SUBJ_ID],
    });
    expect(regRes.status).toBe(201);
    expect(createSpy).not.toHaveBeenCalled();
    expect(invitedTeacher.status).toBe("pending");
    expect(invitedTeacher.active).toBe(false);
    expect(invitedTeacher.requestedSubjectIds).toEqual([SUBJ_ID]);

    // Pending teacher cannot log in
    jest.spyOn(User, "findOne").mockResolvedValue({
      ...invitedTeacher,
      password: "hashed",
      matchPassword: async () => true,
    } as never);
    const loginPending = await request(app).post("/api/v1/auth/v2/login").send({
      email: "prof.linked@gmail.com",
      password: "Safe!Password99",
    });
    expect(loginPending.status).toBe(403);

    // HOD approves teacher -> active + links unassigned subjects
    jest.spyOn(User, "findById").mockReturnValue(
      leanChain({ _id: HOD_ID, role: "hod", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true }) as never
    );
    jest.spyOn(User, "findOne").mockResolvedValue(invitedTeacher as never);
    const subjUpdate = jest.spyOn(Subject, "updateMany").mockResolvedValue({ modifiedCount: 1 } as never);
    jest.spyOn(SubjectOfferingModel, "updateMany").mockResolvedValue({ modifiedCount: 0 } as never);

    const approveRes = await request(app)
      .post(`/api/v1/users/${TEACHER_ID}/approve`)
      .set("Authorization", bearer(HOD_ID, "hod", DEPT_CSE_ID));
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe("active");
    expect(approveRes.body.data.linkedSubjects).toBe(1);
    expect(subjUpdate).toHaveBeenCalled();
  });

  it("claim security: blocks claiming another branch's student, blocks teachers, blocks double-claim, sends OTP only to saved email, routes missing-email to HOD", async () => {
    jest.spyOn(DepartmentModel, "findOne").mockImplementation(((q: { code?: string }) =>
      leanChain(
        q.code === "CSE"
          ? { _id: DEPT_CSE_ID, code: "CSE", name: "Computer Science" }
          : q.code === "ECE"
          ? { _id: DEPT_ECE_ID, code: "ECE", name: "Electronics" }
          : null
      )) as never);

    // Cross-branch student record blocked (403)
    jest.spyOn(User, "findOne").mockResolvedValue({
      _id: STU_ID,
      role: "student",
      rollNo: "25CSE009",
      branch: "CSE",
      departmentId: DEPT_CSE_ID,
      email: "real.student@gmail.com",
      status: "invited",
    } as never);
    const crossBranch = await request(app).post("/api/v1/auth/v2/claim").send({
      collegeCode: "TESTC",
      branchCode: "ECE",
      rollNo: "25CSE009",
    });
    expect(crossBranch.status).toBe(403);

    // Teacher trying to claim rejected (403)
    jest.spyOn(User, "findOne").mockResolvedValue({
      _id: TEACHER_ID,
      role: "teacher",
      rollNo: "TCH01",
      email: "t@gmail.com",
      status: "invited",
    } as never);
    const teacherClaim = await request(app).post("/api/v1/auth/v2/claim").send({
      collegeCode: "TESTC",
      branchCode: "CSE",
      rollNo: "TCH01",
    });
    expect(teacherClaim.status).toBe(403);

    // Already claimed student rejected (409)
    jest.spyOn(User, "findOne").mockResolvedValue({
      _id: STU_ID,
      role: "student",
      rollNo: "25CSE009",
      branch: "CSE",
      departmentId: DEPT_CSE_ID,
      email: "real.student@gmail.com",
      claimedAt: new Date(),
      status: "active",
    } as never);
    const doubleClaim = await request(app).post("/api/v1/auth/v2/claim").send({
      collegeCode: "TESTC",
      branchCode: "CSE",
      rollNo: "25CSE009",
    });
    expect(doubleClaim.status).toBe(409);

    // Valid claim sends OTP strictly to admin-saved email (ignores contactEmail)
    jest.spyOn(User, "findOne").mockResolvedValue({
      _id: STU_ID,
      collegeId: COLLEGE_ID,
      name: "Student Nine",
      role: "student",
      rollNo: "25CSE009",
      branch: "CSE",
      departmentId: DEPT_CSE_ID,
      email: "real.student@gmail.com",
      status: "invited",
      emailVerified: false,
    } as never);
    const qEmail = jest.spyOn(mail, "queueEmail");
    const okClaim = await request(app).post("/api/v1/auth/v2/claim").send({
      collegeCode: "TESTC",
      branchCode: "CSE",
      rollNo: "25CSE009",
      contactEmail: "attacker@gmail.com",
    });
    expect(okClaim.status).toBe(200);
    expect(okClaim.body.requiresApproval).toBe(false);
    expect(qEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "real.student@gmail.com" }));

    // Student with NO saved email -> routes to HOD approval, sends NO email
    qEmail.mockClear();
    const noEmailStudent: Record<string, unknown> = {
      _id: STU_ID,
      collegeId: COLLEGE_ID,
      name: "No Mail Student",
      role: "student",
      rollNo: "25CSE010",
      branch: "CSE",
      departmentId: DEPT_CSE_ID,
      email: "",
      status: "invited",
      save: jest.fn().mockResolvedValue(true),
    };
    jest.spyOn(User, "findOne").mockResolvedValue(noEmailStudent as never);
    jest.spyOn(User, "find").mockReturnValue(leanChain([{ _id: HOD_ID }]) as never);
    const notifSpy = jest.spyOn(NotificationModel, "create");
    const hodRoute = await request(app).post("/api/v1/auth/v2/claim").send({
      collegeCode: "TESTC",
      branchCode: "CSE",
      rollNo: "25CSE010",
      contactEmail: "student.new@gmail.com",
    });
    expect(hodRoute.status).toBe(200);
    expect(hodRoute.body.requiresApproval).toBe(true);
    expect(hodRoute.body.message).toMatch(/CSE HOD for approval/i);
    expect(noEmailStudent.claimPendingReview).toBe(true);
    expect(noEmailStudent.pendingClaimEmail).toBe("student.new@gmail.com");
    expect(notifSpy).toHaveBeenCalledWith(expect.objectContaining({ recipientId: HOD_ID, type: "approval" }));
    expect(qEmail).not.toHaveBeenCalled();
  });

  it("OTP enforces max 5 wrong attempts and locks out on 6th try", async () => {
    const tokenDoc = {
      _id: "tok-otp",
      email: "otp@gmail.com",
      type: "otp_verify",
      tokenHash: hashToken("123456"),
      attempts: 4,
      maxAttempts: 5,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      usedAt: null,
      save: jest.fn().mockResolvedValue(true),
    };
    jest.spyOn(AuthTokenModel, "findOne").mockReturnValue({ sort: async () => tokenDoc } as never);

    const wrong5 = await request(app).post("/api/v1/auth/v2/verify-otp").send({
      email: "otp@gmail.com",
      otp: "000000",
    });
    expect(wrong5.status).toBe(400);
    expect(tokenDoc.attempts).toBe(5);

    const try6 = await request(app).post("/api/v1/auth/v2/verify-otp").send({
      email: "otp@gmail.com",
      otp: "123456",
    });
    expect(try6.status).toBe(403);
  });

  it("verify-otp notifies matching department HOD and returns clear HOD approval message", async () => {
    const tokenDoc = {
      _id: "tok-otp-2",
      userId: STU_ID,
      email: "newstu@gmail.com",
      type: "otp_verify",
      tokenHash: hashToken("654321"),
      attempts: 0,
      maxAttempts: 5,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      usedAt: null,
      save: jest.fn().mockResolvedValue(true),
    };
    jest.spyOn(AuthTokenModel, "findOne").mockReturnValue({ sort: async () => tokenDoc } as never);
    jest.spyOn(User, "findByIdAndUpdate").mockReturnValue(
      leanChain({
        _id: STU_ID,
        name: "New Student",
        role: "student",
        rollNo: "25CSE055",
        branch: "CSE",
        departmentId: DEPT_CSE_ID,
        collegeId: COLLEGE_ID,
        status: "pending",
      }) as never
    );
    jest.spyOn(User, "find").mockReturnValue(leanChain([{ _id: HOD_ID }]) as never);
    const notifSpy = jest.spyOn(NotificationModel, "create");

    const okRes = await request(app).post("/api/v1/auth/v2/verify-otp").send({
      email: "newstu@gmail.com",
      otp: "654321",
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.verified).toBe(true);
    expect(okRes.body.message).toMatch(/sent to your CSE HOD for approval/i);
    expect(notifSpy).toHaveBeenCalledWith(expect.objectContaining({ recipientId: HOD_ID, type: "approval" }));
  });

  it("allows HOD and teacher to activate with an admin-issued XXXX-XXXX code", async () => {
    const tokenDoc = {
      _id: "tok-act-hod",
      userId: HOD_ID,
      email: "new.hod@gmail.com",
      type: "activation",
      tokenHash: hashToken("ABCD1234"),
      attempts: 0,
      maxAttempts: 5,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      usedAt: null,
      save: jest.fn().mockResolvedValue(true),
    };
    const hodDoc: Record<string, unknown> = {
      _id: HOD_ID,
      collegeId: COLLEGE_ID,
      name: "Dr. Meera Singh",
      email: "new.hod@gmail.com",
      role: "hod",
      status: "invited",
      active: false,
      claimedAt: null,
      save: jest.fn().mockResolvedValue(true),
    };
    jest.spyOn(AuthTokenModel, "findOne").mockReturnValue({ sort: async () => tokenDoc } as never);
    jest.spyOn(User, "findOne").mockResolvedValue(hodDoc as never);

    const actRes = await request(app).post("/api/v1/auth/v2/activate").send({
      email: "new.hod@gmail.com",
      activationCode: "ABCD-1234",
      newPassword: "Strong!HodPassword2026",
    });
    expect(actRes.status).toBe(200);
    expect(hodDoc.status).toBe("active");
    expect(hodDoc.active).toBe(true);
    expect(hodDoc.claimedAt).toBeTruthy();
  });

  it("login accepts rollNo ID and always returns 'Wrong ID or password' on unknown/wrong credentials", async () => {
    jest.spyOn(User, "findOne").mockResolvedValue(null as never);
    const unknownRes = await request(app).post("/api/v1/auth/v2/login").send({
      email: "25CSE999",
      password: "SomePassword1",
    });
    expect(unknownRes.status).toBe(401);
    expect(unknownRes.body.message).toBe("Wrong ID or password");

    const studentUser = {
      _id: STU_ID,
      role: "student",
      collegeId: COLLEGE_ID,
      rollNo: "25CSE001",
      email: "s@gmail.com",
      password: "hashed-password",
      status: "active",
      active: true,
      failedLoginAttempts: 0,
      matchPassword: async () => false,
      save: jest.fn().mockResolvedValue(true),
    };
    jest.spyOn(User, "findOne").mockResolvedValue(studentUser as never);
    const wrongPw = await request(app).post("/api/v1/auth/v2/login").send({
      email: "25CSE001",
      password: "WrongPassword1",
    });
    expect(wrongPw.status).toBe(401);
    expect(wrongPw.body.message).toBe("Wrong ID or password");
  });
});
