import jwt from "jsonwebtoken";
import request from "supertest";
import { resetEnvCache, validateEnv } from "../core/env";
import { createApp } from "../app";
import { JobOutboxModel } from "../core/queue/outbox.model";
import { jobQueue } from "../core/queue/queue";
import { AuthTokenModel } from "../modules/auth/authToken.model";
import { NotificationModel } from "../modules/notifications/notification.model";
import * as mail from "../core/mail";
import * as auditService from "../modules/audit/audit.service";

const User = require("../../models/User");
const monthlyReport = require("../../jobs/monthlyReport");

const COLLEGE_ID = "507f1f77bcf86cd799439011";
const ADMIN_ID = "507f1f77bcf86cd799439031";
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
  AUTH_RATE_LIMIT_MAX: "20",
};

function bearer(userId: string, role: string) {
  return `Bearer ${jwt.sign(
    { sub: userId, role, activeRole: role, collegeId: COLLEGE_ID, departmentId: null, type: "access" },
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
  };
  return obj;
}

describe("P7 — Reliability: Durable Outbox, Failed Emails, Backup Parity, IST MonthRange, Claim Email", () => {
  const app = createApp(validateEnv(baseEnv));

  beforeAll(() => {
    Object.assign(process.env, baseEnv);
    resetEnvCache();
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(User, "findById").mockImplementation(((id: unknown) =>
      leanChain(
        String(id) === ADMIN_ID
          ? { _id: ADMIN_ID, name: "Admin", email: "admin@demo.edu", role: "college_admin", collegeId: COLLEGE_ID, status: "active", active: true }
          : null
      )) as never);
    jest.spyOn(auditService, "recordAudit").mockResolvedValue(undefined as never);
  });

  it("F3: enqueueDurable deduplicates idempotencyKey and recoverPendingJobs retries stalled jobs", async () => {
    jest.spyOn(JobOutboxModel, "create")
      .mockResolvedValueOnce({ _id: "job-1" } as never)
      .mockRejectedValueOnce(Object.assign(new Error("E11000"), { code: 11000 }));
    jest.spyOn(JobOutboxModel, "findOne").mockReturnValue(leanChain({ _id: "job-1" }) as never);

    const first = await jobQueue.enqueueDurable("test-email-durable", { to: "a@demo.edu" }, { idempotencyKey: "msg-1" });
    const dup = await jobQueue.enqueueDurable("test-email-durable", { to: "a@demo.edu" }, { idempotencyKey: "msg-1" });
    expect(first).toEqual({ outboxId: "job-1", duplicate: false });
    expect(dup).toEqual({ outboxId: "job-1", duplicate: true });

    const handled: string[] = [];
    jobQueue.register("test-email-durable", async (data) => {
      handled.push(String(data.to));
    });
    const stalledJob = {
      _id: "job-1",
      name: "test-email-durable",
      payload: { to: "recovered@demo.edu" },
      status: "running",
      attempts: 0,
      maxRetries: 2,
      lastError: null,
      completedAt: null,
      save: jest.fn().mockResolvedValue(undefined),
    };
    jest.spyOn(JobOutboxModel, "find").mockReturnValue({
      sort: () => ({ limit: async () => [stalledJob] }),
    } as never);

    const res = await jobQueue.recoverPendingJobs();
    expect(res).toEqual({ processed: 1, completed: 1, failed: 0 });
    expect(stalledJob.status).toBe("completed");
    expect(handled).toEqual(["recovered@demo.edu"]);
  });

  it("F4: admin can retrieve failed email delivery logs", async () => {
    jest.spyOn(NotificationModel, "find").mockReturnValue(
      leanChain([{ _id: "n1", title: "Monthly Report", deliveryStatus: "failed", error: "SMTP timeout" }]) as never
    );
    const res = await request(app)
      .get("/api/v1/notifications/failed-emails")
      .set("Authorization", bearer(ADMIN_ID, "college_admin"));
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(1);
    expect(res.body.data[0].error).toBe("SMTP timeout");
  });

  it("F8: backup-restore-drill checksum verification detects count, hash, and percentage mismatches", () => {
    const { execFileSync } = require("child_process");
    const path = require("path");
    const drillUrl = `file:///${path.resolve(process.cwd(), "../scripts/backup-restore-drill.mjs").replace(/\\/g, "/")}`;
    const script = `
      import { computeCollectionDigest, verifySnapshotParity } from "${drillUrl}";
      const hA = computeCollectionDigest([{ _id: "1", pct: 80 }, { _id: "2", pct: 90 }]);
      const hB = computeCollectionDigest([{ _id: "2", pct: 90 }, { _id: "1", pct: 80 }]);
      const snap = { collections: { users: { count: 2, sha256: hA } }, avgAttendancePct: 85 };
      const ok = verifySnapshotParity(snap, snap);
      const drifted = verifySnapshotParity(snap, { collections: { users: { count: 1, sha256: "bad" } }, avgAttendancePct: 70 });
      console.log(JSON.stringify({ sameOrderHash: hA === hB, ok: ok.ok, driftedOk: drifted.ok, mismatchCount: drifted.mismatches.length }));
    `;
    const out = JSON.parse(execFileSync("node", ["--input-type=module", "-e", script], { encoding: "utf8" }).trim());
    expect(out.sameOrderHash).toBe(true);
    expect(out.ok).toBe(true);
    expect(out.driftedOk).toBe(false);
    expect(out.mismatchCount).toBeGreaterThanOrEqual(2);
  });

  it("F5/cleanup: monthlyReport.monthRange computes UTC-safe month boundaries", () => {
    expect(monthlyReport.monthRange("2026-02")).toMatchObject({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthlyReport.monthRange("2028-02")).toMatchObject({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthlyReport.monthRange("2026-12")).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
  });

  it("OTP fix: POST /auth/v2/claim queues verification email in addition to returning devOtp in non-prod", async () => {
    jest.spyOn(User, "findOne").mockResolvedValue({
      _id: STU_ID,
      collegeId: COLLEGE_ID,
      name: "Alice",
      email: "alice@gmail.com",
      emailVerified: false,
    });
    jest.spyOn(AuthTokenModel, "updateMany").mockResolvedValue({} as never);
    jest.spyOn(AuthTokenModel, "create").mockResolvedValue({} as never);
    const mailSpy = jest.spyOn(mail, "queueEmail").mockResolvedValue({ jobId: "j1", status: "queued", mode: "in-process" });

    const res = await request(app).post("/api/v1/auth/v2/claim").send({ email: "alice@gmail.com" });
    expect(res.status).toBe(200);
    expect(res.body.devOtp).toMatch(/^\d{6}$/);
    expect(mailSpy).toHaveBeenCalledTimes(1);
    expect(mailSpy.mock.calls[0][0].to).toBe("alice@gmail.com");
  });
});
