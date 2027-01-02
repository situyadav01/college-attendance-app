import express from "express";
import request from "supertest";

const mockUserFindOne = jest.fn();
const mockRefreshTokenUpdateMany = jest.fn();
const mockRecordAudit = jest.fn();

jest.mock("../../models/User", () => ({
  findOne: mockUserFindOne,
}));
jest.mock("../modules/auth/refreshToken.model", () => ({
  RefreshTokenModel: {
    updateMany: mockRefreshTokenUpdateMany,
  },
}));
jest.mock("../modules/audit/audit.service", () => ({
  recordAudit: mockRecordAudit,
}));

import { validateEnv } from "../core/env";
import { errorHandler } from "../core/middleware/errorHandler";
import { registerErrorReporter } from "../core/errorReporter";
import { assertNonProduction } from "../seeds/demoStory";
import { resetAdminPasswordByEmail } from "../cli/resetAdminPassword";

const baseEnv = {
  NODE_ENV: "production",
  PORT: "5000",
  LOG_LEVEL: "silent",
  MONGO_URI: "mongodb://127.0.0.1:27017/attendance_prod",
  JWT_SECRET: "production_jwt_secret_at_least_32_characters_long",
  ADMIN_SECRET: "prod_admin_secret_1234",
  CLIENT_URL: "https://attendance.college.edu",
  COOKIE_SAMESITE: "none",
  TRUST_PROXY: "1",
  ALLOW_NO_SMTP: "true",
  SENTRY_DSN: "https://public@example.ingest.sentry.io/123",
};

describe("P8 — Deployment Readiness, Split-Domain Cookies, Error Reporter, Demo Guard & CLI Reset (G4)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    registerErrorReporter(null);
  });

  it("OPS-03: validates split-domain COOKIE_SAMESITE, TRUST_PROXY, SENTRY_DSN, and production SMTP guard", () => {
    const parsed = validateEnv(baseEnv);
    expect(parsed.COOKIE_SAMESITE).toBe("none");
    expect(parsed.TRUST_PROXY).toBe(1);
    expect(parsed.ALLOW_NO_SMTP).toBe(true);
    expect(parsed.SENTRY_DSN).toBe("https://public@example.ingest.sentry.io/123");

    expect(() => validateEnv({ ...baseEnv, ALLOW_NO_SMTP: "false", SMTP_ENABLED: "false" })).toThrow(/SMTP_ENABLED/i);
    expect(() =>
      validateEnv({
        ...baseEnv,
        ALLOW_NO_SMTP: "false",
        SMTP_ENABLED: "true",
        SMTP_HOST: "smtp.example.com",
        SMTP_USER: "noreply@college.edu",
        SMTP_PASS: "app_password_here",
      })
    ).not.toThrow();

    expect(() => validateEnv({ ...baseEnv, CLIENT_URL: "https://*.college.edu" })).toThrow(/wildcard/i);
    expect(() => validateEnv({ ...baseEnv, JWT_SECRET: "too_short" })).toThrow(/32 characters/i);
  });

  it("OPS-04: invokes registered error reporter adapter strictly for 5xx errors and hides stack traces in prod", async () => {
    const captured: Array<{ message: string; status: number }> = [];
    registerErrorReporter((err, meta) => {
      captured.push({ message: err.message, status: meta.status });
    });

    const mini = express();
    mini.get("/boom", () => {
      throw new Error("Sensitive DB detail");
    });
    mini.get("/bad", (_req, _res, next) => {
      const e = Object.assign(new Error("Bad input"), { status: 400 });
      next(e);
    });
    mini.use(errorHandler);

    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const r500 = await request(mini).get("/boom");
      expect(r500.status).toBe(500);
      expect(r500.body.message).toBe("Internal server error");
      expect(captured).toEqual([{ message: "Sensitive DB detail", status: 500 }]);

      const r400 = await request(mini).get("/bad");
      expect(r400.status).toBe(400);
      expect(captured).toHaveLength(1); // 4xx NOT sent to error tracker
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it("OPS-07: demoStory seed refuses to run when NODE_ENV=production", () => {
    expect(() => assertNonProduction("production")).toThrow(/production/i);
    expect(() => assertNonProduction("development")).not.toThrow();
    expect(() => assertNonProduction("test")).not.toThrow();
  });

  it("G4: resetAdminPasswordByEmail validates role & password strength, resets lock, revokes sessions, and audits", async () => {
    mockUserFindOne.mockResolvedValueOnce({
      _id: "u-student-1",
      collegeId: "c1",
      name: "Student One",
      email: "student@college.edu",
      role: "student",
      save: jest.fn(),
    });
    await expect(resetAdminPasswordByEmail("student@college.edu", "Str0ng!Pass#99")).rejects.toThrow(/role/i);

    const saveMock = jest.fn().mockResolvedValue(undefined);
    mockUserFindOne.mockResolvedValueOnce({
      _id: "u-admin-1",
      collegeId: "c1",
      name: "College Admin",
      email: "admin@college.edu",
      role: "college_admin",
      password: "old",
      mustChangePassword: true,
      failedLoginAttempts: 5,
      lockUntil: new Date(Date.now() + 60_000),
      save: saveMock,
    });
    await expect(resetAdminPasswordByEmail("admin@college.edu", "password123")).rejects.toThrow();
    expect(saveMock).not.toHaveBeenCalled();

    const adminDoc = {
      _id: "u-admin-1",
      collegeId: "c1",
      name: "College Admin",
      email: "admin@college.edu",
      role: "college_admin",
      password: "old",
      mustChangePassword: true,
      failedLoginAttempts: 5,
      lockUntil: new Date(Date.now() + 60_000),
      save: saveMock,
    };
    mockUserFindOne.mockResolvedValueOnce(adminDoc);
    mockRefreshTokenUpdateMany.mockResolvedValueOnce({ modifiedCount: 2 });
    mockRecordAudit.mockResolvedValueOnce(undefined);

    const result = await resetAdminPasswordByEmail("ADMIN@college.edu", "N3w$ecure!Vault#2027");
    expect(result).toEqual({ userId: "u-admin-1", email: "admin@college.edu" });
    expect(adminDoc.password).toBe("N3w$ecure!Vault#2027");
    expect(adminDoc.mustChangePassword).toBe(false);
    expect(adminDoc.failedLoginAttempts).toBe(0);
    expect(adminDoc.lockUntil).toBeNull();
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(mockRefreshTokenUpdateMany).toHaveBeenCalledWith(
      { userId: "u-admin-1", revokedAt: null },
      { $set: { revokedAt: expect.any(Date) } }
    );
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        collegeId: "c1",
        actorRole: "system_cli",
        action: "admin.password_reset_cli",
        entityId: "u-admin-1",
      })
    );
  });
});
