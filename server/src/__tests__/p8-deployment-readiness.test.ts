import express from "express";
import request from "supertest";
import { validateEnv } from "../core/env";
import { errorHandler } from "../core/middleware/errorHandler";
import { registerErrorReporter } from "../core/errorReporter";
import { assertNonProduction } from "../seeds/demoStory";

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
  SENTRY_DSN: "https://public@example.ingest.sentry.io/123",
};

describe("P8 — Deployment Readiness, Split-Domain Cookies, Error Reporter & Demo Guard", () => {
  afterEach(() => {
    registerErrorReporter(null);
  });

  it("OPS-03: validates split-domain COOKIE_SAMESITE, TRUST_PROXY, and SENTRY_DSN env options", () => {
    const parsed = validateEnv(baseEnv);
    expect(parsed.COOKIE_SAMESITE).toBe("none");
    expect(parsed.TRUST_PROXY).toBe(1);
    expect(parsed.SENTRY_DSN).toBe("https://public@example.ingest.sentry.io/123");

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
});
