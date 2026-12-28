import jwt from "jsonwebtoken";
import request from "supertest";
import { resetEnvCache, validateEnv } from "../core/env";
import { createApp } from "../app";
import { DepartmentModel, SubjectOfferingModel } from "../modules/academics/models";
import { AttendanceCorrectionRequestModel } from "../modules/attendance/models";
import { SubstituteAssignmentModel, TimetableSlotModel } from "../modules/timetable/models";
import { DepartmentHeadAssignmentModel, PeriodSwapRequestModel } from "../modules/staff/models";
import { RefreshTokenModel } from "../modules/auth/refreshToken.model";
import * as auditService from "../modules/audit/audit.service";

const User = require("../../models/User");
const Subject = require("../../models/Subject");
const Timetable = require("../../models/Timetable");

const COLLEGE_ID = "507f1f77bcf86cd799439011";
const DEPT_CSE_ID = "507f1f77bcf86cd799439021";
const DEPT_ECE_ID = "507f1f77bcf86cd799439022";
const ADMIN_ID = "507f1f77bcf86cd799439031";
const HOD_CSE_ID = "507f1f77bcf86cd799439032";
const TEACHER_A_ID = "507f1f77bcf86cd799439033";
const TEACHER_B_ID = "507f1f77bcf86cd799439034";
const TEACHER_ECE_ID = "507f1f77bcf86cd799439035";
const STUDENT_ID = "507f1f77bcf86cd799439036";
const OFF_ID = "507f1f77bcf86cd799439041";
const SLOT_A_ID = "507f1f77bcf86cd799439051";
const SLOT_B_ID = "507f1f77bcf86cd799439052";
const SWAP_ID = "507f1f77bcf86cd799439061";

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
  [HOD_CSE_ID]: { _id: HOD_CSE_ID, name: "CSE HOD", email: "hod.cse@demo.edu", role: "hod", secondaryRoles: ["teacher"], collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
  [TEACHER_A_ID]: { _id: TEACHER_A_ID, name: "Prof A", email: "a@demo.edu", role: "teacher", secondaryRoles: [], collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
  [TEACHER_B_ID]: { _id: TEACHER_B_ID, name: "Prof B", email: "b@demo.edu", role: "teacher", secondaryRoles: [], collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
  [TEACHER_ECE_ID]: { _id: TEACHER_ECE_ID, name: "Prof ECE", email: "e@demo.edu", role: "teacher", secondaryRoles: [], collegeId: COLLEGE_ID, departmentId: DEPT_ECE_ID, status: "active", active: true },
  [STUDENT_ID]: { _id: STUDENT_ID, name: "Student", email: "s@demo.edu", role: "student", secondaryRoles: [], collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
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

describe("P2 — Staff Replacement, Substitutes, Swaps, Co-teaching, HOD Handover & Last Admin", () => {
  const app = createApp(validateEnv(baseEnv));

  beforeAll(() => {
    Object.assign(process.env, baseEnv);
    resetEnvCache();
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(User, "findById").mockImplementation(((id: unknown) => leanChain(usersById[String(id)] || null)) as never);
    jest.spyOn(DepartmentModel, "findOne").mockImplementation(((q?: Record<string, unknown>) => {
      if (String(q?._id) === DEPT_CSE_ID) return leanChain({ _id: DEPT_CSE_ID, code: "CSE", name: "Computer Science", hodUserId: HOD_CSE_ID });
      return leanChain(null);
    }) as never);
    jest.spyOn(auditService, "recordAudit").mockResolvedValue(undefined as never);
  });

  it("A1: previews and confirms teacher reassignment, keeping past sessions intact and revoking leaving teacher sessions", async () => {
    const leavingDoc = {
      ...usersById[TEACHER_A_ID],
      save: jest.fn().mockResolvedValue(undefined),
    };
    jest.spyOn(User, "findOne").mockImplementation(((q: Record<string, unknown>) => {
      if (String(q._id) === TEACHER_A_ID) {
        return { ...leavingDoc, ...leanChain(leavingDoc) };
      }
      if (String(q._id) === TEACHER_B_ID) return leanChain(usersById[TEACHER_B_ID]);
      return leanChain(null);
    }) as never);
    jest.spyOn(SubjectOfferingModel, "find").mockReturnValue(leanChain([{ _id: OFF_ID, code: "CSE301", name: "DSA" }]) as never);
    jest.spyOn(SubjectOfferingModel, "updateMany").mockResolvedValue({ modifiedCount: 1 } as never);
    jest.spyOn(Subject, "find").mockReturnValue(leanChain([]) as never);
    jest.spyOn(TimetableSlotModel, "countDocuments").mockResolvedValue(2 as never);
    jest.spyOn(TimetableSlotModel, "updateMany").mockResolvedValue({ modifiedCount: 2 } as never);
    jest.spyOn(Timetable, "countDocuments").mockResolvedValue(0 as never);
    jest.spyOn(AttendanceCorrectionRequestModel, "countDocuments").mockResolvedValue(1 as never);
    jest.spyOn(AttendanceCorrectionRequestModel, "updateMany").mockResolvedValue({ modifiedCount: 1 } as never);
    jest.spyOn(RefreshTokenModel, "updateMany").mockResolvedValue({ modifiedCount: 1 } as never);

    const preview = await request(app)
      .post("/api/v1/staff/teachers/reassign/preview")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ leavingTeacherId: TEACHER_A_ID, replacementTeacherId: TEACHER_B_ID, effectiveDate: "2026-12-27" });
    expect(preview.status).toBe(200);
    expect(preview.body.data.affectedOfferings).toHaveLength(1);
    expect(preview.body.data.futureTimetableSlots).toBe(2);
    expect(preview.body.data.pastSessionsPreserved).toBe(true);

    const confirm = await request(app)
      .post("/api/v1/staff/teachers/reassign/confirm")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ leavingTeacherId: TEACHER_A_ID, replacementTeacherId: TEACHER_B_ID, effectiveDate: "2026-12-27", deactivateLeavingTeacher: true });
    expect(confirm.status).toBe(200);
    expect(confirm.body.data.offeringsMoved).toBe(1);
    expect(confirm.body.data.deactivated).toBe(true);
    expect(leavingDoc.save).toHaveBeenCalled();
    expect(RefreshTokenModel.updateMany).toHaveBeenCalled();
  });

  it("A1/B4: blocks CSE HOD from reassigning an ECE teacher", async () => {
    jest.spyOn(User, "findOne").mockReturnValue(leanChain(usersById[TEACHER_ECE_ID]) as never);
    const res = await request(app)
      .post("/api/v1/staff/teachers/reassign/preview")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ leavingTeacherId: TEACHER_ECE_ID });
    expect(res.status).toBe(403);
  });

  it("A2: flags unassigned subjects with no teacher assigned", async () => {
    jest.spyOn(SubjectOfferingModel, "find").mockReturnValue(leanChain([{ _id: OFF_ID, code: "CSE309", name: "AI" }]) as never);
    jest.spyOn(Subject, "find").mockReturnValue(leanChain([]) as never);
    const res = await request(app)
      .get("/api/v1/staff/warnings/unassigned-subjects")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID));
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(1);
    expect(res.body.data.offerings[0].code).toBe("CSE309");
  });

  it("A4: creates a period swap request and HOD approval generates two substitute entries", async () => {
    jest.spyOn(TimetableSlotModel, "findOne").mockImplementation(((q: Record<string, unknown>) => {
      if (String(q._id) === SLOT_A_ID) return leanChain({ _id: SLOT_A_ID, teacherId: TEACHER_A_ID, offeringId: OFF_ID });
      if (String(q._id) === SLOT_B_ID) return leanChain({ _id: SLOT_B_ID, teacherId: TEACHER_B_ID, offeringId: OFF_ID });
      return leanChain(null);
    }) as never);
    jest.spyOn(SubjectOfferingModel, "findById").mockReturnValue(leanChain({ departmentId: DEPT_CSE_ID }) as never);
    jest.spyOn(PeriodSwapRequestModel, "create").mockImplementation((async (doc: Record<string, unknown>) => ({ _id: SWAP_ID, ...doc })) as never);

    const createRes = await request(app)
      .post("/api/v1/staff/swaps")
      .set("Authorization", bearer(TEACHER_A_ID, "teacher", DEPT_CSE_ID))
      .send({ date: "2026-12-28", requesterSlotId: SLOT_A_ID, partnerSlotId: SLOT_B_ID, reason: "Attending university workshop" });
    expect(createRes.status).toBe(201);

    const swapDoc = {
      _id: SWAP_ID,
      departmentId: DEPT_CSE_ID,
      date: "2026-12-28",
      requesterTeacherId: TEACHER_A_ID,
      requesterSlotId: SLOT_A_ID,
      partnerTeacherId: TEACHER_B_ID,
      partnerSlotId: SLOT_B_ID,
      reason: "Attending university workshop",
      status: "pending",
      save: jest.fn().mockResolvedValue(undefined),
    };
    jest.spyOn(PeriodSwapRequestModel, "findById").mockResolvedValue(swapDoc as never);
    const subSpy = jest.spyOn(SubstituteAssignmentModel, "findOneAndUpdate").mockResolvedValue({} as never);

    const approveRes = await request(app)
      .post(`/api/v1/staff/swaps/${SWAP_ID}/review`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ decision: "approved" });
    expect(approveRes.status).toBe(200);
    expect(subSpy).toHaveBeenCalledTimes(2);
  });

  it("A8: updates co-teachers on a department offering", async () => {
    const offDoc = { _id: OFF_ID, departmentId: DEPT_CSE_ID, coTeacherIds: [] as string[], save: jest.fn().mockResolvedValue(undefined) };
    jest.spyOn(SubjectOfferingModel, "findOne").mockResolvedValue(offDoc as never);
    const res = await request(app)
      .patch(`/api/v1/staff/offerings/${OFF_ID}/co-teachers`)
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ coTeacherIds: [TEACHER_B_ID] });
    expect(res.status).toBe(200);
    expect(offDoc.coTeacherIds).toEqual([TEACHER_B_ID]);
  });

  it("B1/B2: executes primary HOD handover, revokes outgoing HOD tokens immediately, and logs transferred approvals", async () => {
    const deptDoc = { _id: DEPT_CSE_ID, code: "CSE", name: "Computer Science", hodUserId: HOD_CSE_ID, save: jest.fn().mockResolvedValue(undefined) };
    const oldHodDoc = { _id: HOD_CSE_ID, role: "hod", secondaryRoles: ["teacher"], save: jest.fn().mockResolvedValue(undefined) };
    const newHodDoc = { _id: TEACHER_A_ID, role: "teacher", secondaryRoles: [], save: jest.fn().mockResolvedValue(undefined) };

    jest.spyOn(DepartmentModel, "findOne").mockResolvedValue(deptDoc as never);
    jest.spyOn(User, "findOne").mockResolvedValue(newHodDoc);
    jest.spyOn(User, "findById").mockImplementation(((id: unknown) => {
      if (String(id) === ADMIN_ID) return leanChain(usersById[ADMIN_ID]);
      if (String(id) === HOD_CSE_ID) return Promise.resolve(oldHodDoc);
      return leanChain(null);
    }) as never);
    jest.spyOn(SubjectOfferingModel, "find").mockReturnValue(leanChain([{ _id: OFF_ID }]) as never);
    jest.spyOn(User, "countDocuments").mockResolvedValue(2 as never);
    jest.spyOn(AttendanceCorrectionRequestModel, "countDocuments").mockResolvedValue(3 as never);
    jest.spyOn(DepartmentHeadAssignmentModel, "updateMany").mockResolvedValue({ modifiedCount: 1 } as never);
    jest.spyOn(DepartmentHeadAssignmentModel, "create").mockResolvedValue({ _id: "507f1f77bcf86cd799439071", type: "primary" } as never);
    const revSpy = jest.spyOn(RefreshTokenModel, "updateMany").mockResolvedValue({ modifiedCount: 2 } as never);

    const res = await request(app)
      .post("/api/v1/staff/hods/handover")
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .send({
        departmentId: DEPT_CSE_ID,
        newHodUserId: TEACHER_A_ID,
        type: "primary",
        startDate: "2026-12-27",
        oldHodAction: "demote_to_teacher",
      });
    expect(res.status).toBe(201);
    expect(res.body.data.oldHodRevoked).toBe(true);
    expect(res.body.data.transferredPendingApprovals).toEqual({ pendingUsers: 2, pendingCorrections: 3 });
    expect(oldHodDoc.role).toBe("teacher");
    expect(newHodDoc.role).toBe("hod");
    expect(newHodDoc.secondaryRoles).toContain("teacher");
    expect(revSpy).toHaveBeenCalledWith({ userId: HOD_CSE_ID, revokedAt: null }, expect.anything());
  });

  it("B3: lets dual-role HOD+Teacher switch views and blocks unauthorized role escalation", async () => {
    const okRes = await request(app)
      .post("/api/v1/auth/v2/switch-view")
      .set("Authorization", bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID))
      .send({ targetRole: "teacher" });
    expect(okRes.status).toBe(200);
    expect(okRes.body.user.role).toBe("teacher");

    const badRes = await request(app)
      .post("/api/v1/auth/v2/switch-view")
      .set("Authorization", bearer(TEACHER_A_ID, "teacher", DEPT_CSE_ID))
      .send({ targetRole: "hod" });
    expect(badRes.status).toBe(403);
  });

  it("B6: prevents deleting or demoting the last active College Admin", async () => {
    jest.spyOn(User, "findOne").mockResolvedValue({ _id: ADMIN_ID, role: "college_admin", collegeId: COLLEGE_ID, active: true });
    jest.spyOn(User, "countDocuments").mockResolvedValue(1 as never);

    const delRes = await request(app)
      .delete(`/api/v1/users/${ADMIN_ID}`)
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null));
    expect(delRes.status).toBe(400);
    expect(delRes.body.message).toMatch(/last active college admin/i);

    const roleRes = await request(app)
      .patch(`/api/v1/users/${ADMIN_ID}/role`)
      .set("Authorization", bearer(ADMIN_ID, "college_admin", null))
      .send({ role: "hod" });
    expect(roleRes.status).toBe(400);
    expect(roleRes.body.message).toMatch(/last active college admin/i);
  });

  it("A9: newly joined teacher cannot read or mark another teacher's subject", async () => {
    jest.spyOn(Subject, "findById").mockResolvedValue({ _id: OFF_ID, teacher: TEACHER_A_ID });
    const res = await request(app)
      .get(`/api/v1/campus/teacher/subjects/${OFF_ID}/students`)
      .set("Authorization", bearer(TEACHER_B_ID, "teacher", DEPT_CSE_ID));
    expect(res.status).toBe(403);
  });
});
