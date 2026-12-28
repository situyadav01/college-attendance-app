import { Writable } from "stream";
import jwt from "jsonwebtoken";
import pino from "pino";
import request from "supertest";
import { buildTotpUri, createTotpSecret, generateTotpCode, verifyTotpCode } from "../core/utils/totp";
import { paginationQuerySchema } from "@attendance/shared";
import { resetEnvCache, validateEnv } from "../core/env";
import { createApp } from "../app";
import { decryptSecret, encryptSecret, hashToken, parseDeviceLabel } from "../core/utils/crypto";
import { REDACT_PATHS } from "../core/logger";
import { CollegeModel } from "../modules/colleges/college.model";
import { DepartmentModel } from "../modules/academics/models";
import { RefreshTokenModel } from "../modules/auth/refreshToken.model";
import { NotificationModel } from "../modules/notifications/notification.model";
import * as auditService from "../modules/audit/audit.service";

const User = require("../../models/User");

const COLLEGE_ID = "507f1f77bcf86cd799439011";
const DEPT_CSE_ID = "507f1f77bcf86cd799439021";
const DEPT_ECE_ID = "507f1f77bcf86cd799439022";
const ADMIN_ID = "507f1f77bcf86cd799439031";
const HOD_CSE_ID = "507f1f77bcf86cd799439032";
const HOD_ECE_ID = "507f1f77bcf86cd799439033";
const TEACHER_ID = "507f1f77bcf86cd799439034";
const STUDENT_ID = "507f1f77bcf86cd799439035";
const DELETED_ID = "507f1f77bcf86cd799439036";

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
  [TEACHER_ID]: { _id: TEACHER_ID, name: "Teacher", email: "t@demo.edu", role: "teacher", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
  [STUDENT_ID]: { _id: STUDENT_ID, name: "Student", email: "s@demo.edu", role: "student", collegeId: COLLEGE_ID, departmentId: DEPT_CSE_ID, status: "active", active: true },
};

function bearer(userId: string, role: string, departmentId?: string | null, sid = "session-family-1") {
  return `Bearer ${jwt.sign(
    { sub: userId, role, collegeId: COLLEGE_ID, departmentId: departmentId ?? null, sid, type: "access" },
    baseEnv.JWT_SECRET,
    { expiresIn: "15m" }
  )}`;
}

function leanChain<T>(value: T) {
  const obj = {
    select: () => obj,
    sort: () => obj,
    skip: () => obj,
    limit: () => obj,
    populate: () => obj,
    lean: async () => value,
  };
  return obj;
}

describe("P1 — Authorization Matrix, IDOR, Sessions, 2FA, Recycle Bin & Redaction", () => {
  const app = createApp(validateEnv(baseEnv));

  beforeAll(() => {
    Object.assign(process.env, baseEnv);
    resetEnvCache();
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(User, "findById").mockImplementation(((id: unknown) => leanChain(usersById[String(id)] || null)) as never);
    jest.spyOn(DepartmentModel, "findOne").mockImplementation(((q?: Record<string, unknown>) => {
      if (String(q?._id) === DEPT_CSE_ID) return leanChain({ _id: DEPT_CSE_ID, code: "CSE", name: "Computer Science" });
      if (String(q?._id) === DEPT_ECE_ID) return leanChain({ _id: DEPT_ECE_ID, code: "ECE", name: "Electronics" });
      return leanChain(null);
    }) as never);
    jest.spyOn(CollegeModel, "findById").mockReturnValue(
      leanChain({ _id: COLLEGE_ID, code: "TEST", name: "Test College", settings: { idleTimeoutMinutes: 60, recycleBinRetentionDays: 30 } }) as never
    );
    jest.spyOn(auditService, "recordAudit").mockResolvedValue(undefined as never);
  });

  describe("G3 — Route x Role Authorization Matrix", () => {
    const matrix: Array<{
      method: "get" | "post";
      path: string;
      body?: Record<string, unknown>;
      deny: Array<"unauth" | "student" | "teacher" | "hod_cse" | "college_admin">;
    }> = [
      { method: "get", path: "/api/v1/users/recycle-bin", deny: ["unauth", "student", "teacher", "hod_cse"] },
      { method: "get", path: "/api/v1/notifications/failed-emails", deny: ["unauth", "student", "teacher", "hod_cse"] },
      { method: "get", path: "/api/v1/reports/overview", deny: ["unauth", "student", "teacher"] },
      { method: "get", path: "/api/v1/reports/low-attendance", deny: ["unauth", "student", "teacher"] },
      { method: "get", path: "/api/v1/reports/compliance", deny: ["unauth", "student", "teacher"] },
      { method: "get", path: "/api/v1/audit", deny: ["unauth", "student", "teacher"] },
      { method: "post", path: "/api/v1/auth/v2/2fa/setup", deny: ["unauth", "student", "teacher"] },
      { method: "get", path: "/api/v1/auth/v2/sessions", deny: ["unauth"] },
      { method: "post", path: "/api/v1/campus/admin/send-report", body: {}, deny: ["unauth", "student", "teacher", "college_admin"] },
      { method: "post", path: "/api/v1/campus/admin/subjects", body: { name: "X", code: "X1", branch: "CSE", semester: 1 }, deny: ["unauth", "student", "teacher", "college_admin"] },
      { method: "post", path: "/api/v1/notifications/announcements", body: { title: "Hi", body: "Notice text", targetRole: "hod" }, deny: ["unauth", "student", "teacher"] },
    ];

    const headers: Record<string, string | null> = {
      unauth: null,
      student: bearer(STUDENT_ID, "student", DEPT_CSE_ID),
      teacher: bearer(TEACHER_ID, "teacher", DEPT_CSE_ID),
      hod_cse: bearer(HOD_CSE_ID, "hod", DEPT_CSE_ID),
      college_admin: bearer(ADMIN_ID, "college_admin", null),
    };

    for (const row of matrix) {
      for (const actor of row.deny) {
        it(`denies ${actor} on ${row.method.toUpperCase()} ${row.path}`, async () => {
          const req = row.method === "post" ? request(app).post(row.path).send(row.body || {}) : request(app).get(row.path);
          if (headers[actor]) req.set("Authorization", headers[actor] as string);
          const res = await req;
          expect(res.status).toBe(actor === "unauth" ? 401 : 403);
        });
      }
    }
  });

  describe("G3 — Mass assignment & pagination caps", () => {
    it("rejects unknown role/collegeId fields on login via strict Zod", async () => {
      const res = await request(app)
        .post("/api/v1/auth/v2/login")
        .send({ email: "a@b.com", password: "Password123", role: "college_admin", collegeId: COLLEGE_ID });
      expect(res.status).toBe(400);
    });

    it("caps paginationQuerySchema limit at 100", () => {
      expect(paginationQuerySchema.safeParse({ page: 1, limit: 100 }).success).toBe(true);
      expect(paginationQuerySchema.safeParse({ page: 1, limit: 500 }).success).toBe(false);
    });
  });

  describe("G5 — Pending user blocked & failed login audited without password", () => {
    it("blocks pending users from logging in (403)", async () => {
      jest.spyOn(User, "findOne").mockResolvedValue({
        _id: STUDENT_ID,
        role: "student",
        collegeId: COLLEGE_ID,
        status: "pending",
        active: false,
        password: "hash",
        matchPassword: jest.fn().mockResolvedValue(true),
      });
      const res = await request(app)
        .post("/api/v1/auth/v2/login")
        .send({ email: "pending@demo.edu", password: "Password123" });
      expect(res.status).toBe(403);
    });

    it("audits failed logins without ever storing the submitted password", async () => {
      jest.spyOn(User, "findOne").mockResolvedValue({
        _id: STUDENT_ID,
        role: "student",
        collegeId: COLLEGE_ID,
        status: "active",
        active: true,
        password: "hash",
        failedLoginAttempts: 0,
        matchPassword: jest.fn().mockResolvedValue(false),
        save: jest.fn().mockResolvedValue(undefined),
      });
      const res = await request(app)
        .post("/api/v1/auth/v2/login")
        .send({ email: "s@demo.edu", password: "SuperSecretWrongPassword99!" });
      expect(res.status).toBe(401);
      const calls = (auditService.recordAudit as jest.Mock).mock.calls;
      const serialized = JSON.stringify(calls);
      expect(serialized).toContain("auth.login_failed");
      expect(serialized).not.toContain("SuperSecretWrongPassword99!");
    });
  });

  describe("G1/G2/SEC-04..07 — Crypto, TOTP 2FA, CSRF, Sessions & Idle Timeout", () => {
    it("encrypts/decrypts TOTP secrets with AES-256-GCM and rejects tampering", () => {
      const secret = createTotpSecret();
      const enc = encryptSecret(secret, baseEnv.JWT_SECRET);
      expect(enc).not.toContain(secret);
      expect(decryptSecret(enc, baseEnv.JWT_SECRET)).toBe(secret);
      const tampered = enc.slice(0, -1) + (enc.endsWith("0") ? "1" : "0");
      expect(() => decryptSecret(tampered, baseEnv.JWT_SECRET)).toThrow();
    });

    it("generates and verifies 6-digit TOTP codes and builds device labels", () => {
      const secret = createTotpSecret();
      expect(buildTotpUri({ issuer: "TEST", label: "admin@demo.edu", secret })).toContain("otpauth://");
      const code = generateTotpCode(secret);
      expect(verifyTotpCode(secret, code)).toBe(true);
      expect(verifyTotpCode(secret, "000000")).toBe(false);
      // Official RFC 6238 SHA-1 vector ("12345678901234567890" at t=59s -> 287082 mod 10^6)
      expect(generateTotpCode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59_000)).toBe("287082");
      expect(parseDeviceLabel("Mozilla/5.0 (Windows NT 10.0) Chrome/120.0")).toBe("Chrome on Windows");
    });

    it("enforces TOTP step on login when totpEnabled is true", async () => {
      const secret = createTotpSecret();
      const enc = encryptSecret(secret, baseEnv.JWT_SECRET);
      jest.spyOn(User, "findOne").mockResolvedValue({
        _id: ADMIN_ID,
        role: "college_admin",
        collegeId: COLLEGE_ID,
        email: "admin@demo.edu",
        status: "active",
        active: true,
        password: "hash",
        totpEnabled: true,
        totpSecretEncrypted: enc,
        failedLoginAttempts: 0,
        matchPassword: jest.fn().mockResolvedValue(true),
        save: jest.fn().mockResolvedValue(undefined),
        toObject: () => ({ _id: ADMIN_ID, role: "college_admin", email: "admin@demo.edu", totpEnabled: true, totpSecretEncrypted: enc }),
      });
      jest.spyOn(RefreshTokenModel, "create").mockResolvedValue({} as never);

      const step1 = await request(app).post("/api/v1/auth/v2/login").send({ email: "admin@demo.edu", password: "Password123" });
      expect(step1.status).toBe(401);
      expect(step1.body.code).toBe("TOTP_REQUIRED");

      const step2 = await request(app)
        .post("/api/v1/auth/v2/login")
        .send({ email: "admin@demo.edu", password: "Password123", totpCode: generateTotpCode(secret) });
      expect(step2.status).toBe(200);
      expect(step2.body.user.totpSecretEncrypted).toBeUndefined();
    });

    it("blocks untrusted Origin header on cookie-based /refresh and /logout (CSRF)", async () => {
      const r1 = await request(app).post("/api/v1/auth/v2/refresh").set("Origin", "https://evil.example");
      expect(r1.status).toBe(403);
      const r2 = await request(app).post("/api/v1/auth/v2/logout").set("Origin", "https://evil.example");
      expect(r2.status).toBe(403);
    });

    it("lists active sessions without tokenHash and blocks revoking another user's session", async () => {
      jest.spyOn(RefreshTokenModel, "find").mockReturnValue(
        leanChain([
          {
            familyId: "session-family-1",
            deviceLabel: "Chrome on Windows",
            ip: "127.0.0.1",
            createdAt: new Date(),
            lastUsedAt: new Date(),
            expiresAt: new Date(Date.now() + 86400_000),
          },
        ]) as never
      );
      const listRes = await request(app)
        .get("/api/v1/auth/v2/sessions")
        .set("Authorization", bearer(STUDENT_ID, "student", DEPT_CSE_ID, "session-family-1"));
      expect(listRes.status).toBe(200);
      expect(listRes.body.data[0].isCurrent).toBe(true);
      expect(listRes.body.data[0].tokenHash).toBeUndefined();

      jest.spyOn(RefreshTokenModel, "updateMany").mockResolvedValue({ modifiedCount: 0 } as never);
      const badRevoke = await request(app)
        .delete("/api/v1/auth/v2/sessions/other-users-session")
        .set("Authorization", bearer(STUDENT_ID, "student", DEPT_CSE_ID));
      expect(badRevoke.status).toBe(404);
    });

    it("enforces configurable idle session timeout on /refresh", async () => {
      const raw = "a".repeat(64);
      jest.spyOn(RefreshTokenModel, "findOne").mockResolvedValue({
        userId: STUDENT_ID,
        tokenHash: hashToken(raw),
        familyId: "fam-idle",
        revokedAt: null,
        createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
        lastUsedAt: new Date(Date.now() - 2 * 60 * 60 * 1000), // 120m idle > 60m setting
        expiresAt: new Date(Date.now() + 86400_000),
      } as never);
      jest.spyOn(RefreshTokenModel, "updateMany").mockResolvedValue({ modifiedCount: 1 } as never);

      const res = await request(app)
        .post("/api/v1/auth/v2/refresh")
        .set("Cookie", [`attendance_refresh=${raw}`]);
      expect(res.status).toBe(401);
      expect(res.body.message).toMatch(/inactivity/i);
      expect(auditService.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "auth.idle_timeout" }));
    });
  });

  describe("G6 — Recycle bin restore & retention window", () => {
    it("restores a soft-deleted user within retention days and audits recycle_bin.restore", async () => {
      const doc = {
        _id: DELETED_ID,
        name: "Deleted Stu",
        email: "del@demo.edu",
        role: "student",
        password: "hash",
        deletedAt: new Date(Date.now() - 2 * 86400_000),
        active: false,
        status: "suspended",
        save: jest.fn().mockResolvedValue(undefined),
      };
      jest.spyOn(User, "findOne").mockResolvedValue(doc);
      const res = await request(app)
        .post(`/api/v1/users/${DELETED_ID}/restore`)
        .set("Authorization", bearer(ADMIN_ID, "college_admin", null));
      expect(res.status).toBe(200);
      expect(doc.deletedAt).toBeNull();
      expect(doc.status).toBe("active");
      expect(auditService.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "recycle_bin.restore" }));
    });

    it("rejects restoring a user past the recycleBinRetentionDays window", async () => {
      jest.spyOn(User, "findOne").mockResolvedValue({
        _id: DELETED_ID,
        name: "Old Del",
        email: "old@demo.edu",
        role: "student",
        deletedAt: new Date(Date.now() - 45 * 86400_000), // > 30d default
      });
      const res = await request(app)
        .post(`/api/v1/users/${DELETED_ID}/restore`)
        .set("Authorization", bearer(ADMIN_ID, "college_admin", null));
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/expired/i);
    });
  });

  describe("SEC-08/09 — Passwordless student template & failed emails viewer", () => {
    it("omits password column from the student CSV template", async () => {
      const res = await request(app)
        .get("/api/v1/imports/templates/students")
        .set("Authorization", bearer(ADMIN_ID, "college_admin", null));
      expect(res.status).toBe(200);
      const firstLine = res.text.split("\n")[0];
      expect(firstLine).not.toContain("password");
    });

    it("returns failed email rows for college_admin only", async () => {
      jest.spyOn(NotificationModel, "find").mockReturnValue(
        leanChain([{ _id: "1", title: "Activate", error: "SMTP timeout", createdAt: new Date() }]) as never
      );
      const res = await request(app)
        .get("/api/v1/notifications/failed-emails")
        .set("Authorization", bearer(ADMIN_ID, "college_admin", null));
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
    });
  });

  describe("G7 — Pino JSON redaction removes secrets and PII", () => {
    it("serializes sensitive fields as [REDACTED] in JSON log output", () => {
      const lines: string[] = [];
      const stream = new Writable({
        write(chunk, _enc, cb) {
          lines.push(chunk.toString("utf8"));
          cb();
        },
      });
      const testLogger = pino(
        {
          redact: {
            paths: REDACT_PATHS,
            censor: "[REDACTED]",
          },
        },
        stream
      );
      testLogger.info({
        password: "MyPassword123",
        otp: "654321",
        activationCode: "ABCD-EFGH",
        tempPassword: "TempPassword9!",
        resetToken: "tok_secret_123",
        totpSecret: "BASE32SECRETKEY",
        email: "student@demo.edu",
      });
      const out = lines.join("");
      expect(out).not.toContain("MyPassword123");
      expect(out).not.toContain("654321");
      expect(out).not.toContain("ABCD-EFGH");
      expect(out).not.toContain("TempPassword9!");
      expect(out).not.toContain("tok_secret_123");
      expect(out).not.toContain("BASE32SECRETKEY");
      expect(out).not.toContain("student@demo.edu");
      expect(out).toContain("[REDACTED]");
    });
  });
});
