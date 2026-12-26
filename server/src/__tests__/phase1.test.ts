import request from "supertest";
import { calcAttendanceAdvice, calcAttendancePct, ERROR_CODES } from "@attendance/shared";
import { validateEnv } from "../core/env";
import { createApp } from "../app";

const baseEnv = {
  NODE_ENV: "test",
  PORT: "5000",
  LOG_LEVEL: "silent",
  MONGO_URI: "mongodb://127.0.0.1:27017/attendance_test",
  JWT_SECRET: "test_jwt_secret_at_least_16_chars",
  ADMIN_SECRET: "test_admin_secret_123",
  TEACHER_CODE: "",
  CLIENT_URL: "http://localhost:5173",
  RATE_LIMIT_MAX: "300",
  AUTH_RATE_LIMIT_MAX: "20",
};

describe("Phase 1 Foundation", () => {
  describe("Environment validation (fail-fast)", () => {
    it("accepts a valid test configuration", () => {
      const env = validateEnv(baseEnv);
      expect(env.PORT).toBe(5000);
      expect(env.JWT_SECRET).toBe(baseEnv.JWT_SECRET);
    });

    it("fails when MONGO_URI is missing", () => {
      expect(() => validateEnv({ ...baseEnv, MONGO_URI: "" })).toThrow(/MONGO_URI/);
    });

    it("fails when JWT_SECRET is too short", () => {
      expect(() => validateEnv({ ...baseEnv, JWT_SECRET: "short" })).toThrow(/JWT_SECRET/);
    });

    it("fails when ADMIN_SECRET is missing", () => {
      expect(() => validateEnv({ ...baseEnv, ADMIN_SECRET: undefined })).toThrow(/ADMIN_SECRET/);
    });

    it("enforces stronger JWT_SECRET and disallows wildcard CORS in production", () => {
      expect(() =>
        validateEnv({ ...baseEnv, NODE_ENV: "production", JWT_SECRET: "16_char_secret_ok" })
      ).toThrow(/32 characters/);

      expect(() =>
        validateEnv({
          ...baseEnv,
          NODE_ENV: "production",
          JWT_SECRET: "a_very_strong_production_secret_over_32_characters",
          CLIENT_URL: "*",
        })
      ).toThrow(/Wildcard CORS/);
    });
  });

  describe("Shared attendance math utilities", () => {
    it("computes percentages accurately", () => {
      expect(calcAttendancePct(0, 0)).toBe(0);
      expect(calcAttendancePct(3, 4)).toBe(75);
      expect(calcAttendancePct(2, 3)).toBe(66.67);
    });

    it("computes 75% attendance advice accurately", () => {
      expect(calcAttendanceAdvice(0, 0).status).toBe("no_classes");
      expect(calcAttendanceAdvice(3, 4)).toMatchObject({
        status: "borderline",
        classesCanMiss: 0,
        classesMustAttend: 0,
      });
      expect(calcAttendanceAdvice(10, 10)).toMatchObject({
        status: "safe",
        classesCanMiss: 3,
      });
      expect(calcAttendanceAdvice(6, 10)).toMatchObject({
        status: "low",
        classesMustAttend: 6,
      });
    });
  });

  describe("HTTP app hardening & API v1", () => {
    const app = createApp(validateEnv(baseEnv));

    it("GET /health returns 200 with request id and security headers", async () => {
      const res = await request(app).get("/health");
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("ok");
      expect(res.headers["x-request-id"]).toBeTruthy();
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-powered-by"]).toBeUndefined();
    });

    it("GET /ready returns 503 when MongoDB is disconnected", async () => {
      const res = await request(app).get("/ready");
      expect(res.status).toBe(503);
      expect(res.body.status).toBe("not_ready");
      expect(res.body.checks.database).toBe("down");
    });

    it("serves OpenAPI spec at /api/v1/docs.json", async () => {
      const res = await request(app).get("/api/v1/docs.json");
      expect(res.status).toBe(200);
      expect(res.body.openapi).toBe("3.0.3");
      expect(res.body.paths["/auth/login"]).toBeDefined();
    });

    it("rejects untrusted CORS origin with 403", async () => {
      const res = await request(app)
        .get("/api/v1/docs.json")
        .set("Origin", "https://evil.example.com");
      expect(res.status).toBe(403);
      expect(res.body.code).toBe(ERROR_CODES.FORBIDDEN);
    });

    it("marks legacy /api/* routes as deprecated", async () => {
      const res = await request(app).get("/api/auth/me");
      expect(res.headers.deprecation).toBe("true");
      expect(res.status).toBe(401);
    });

    it("returns consistent 404 payload for unknown routes", async () => {
      const res = await request(app).get("/api/v1/does-not-exist");
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({
        code: ERROR_CODES.NOT_FOUND,
      });
      expect(res.body.requestId).toBeTruthy();
    });

    it("rejects unknown fields on login via strict Zod validation", async () => {
      const res = await request(app).post("/api/v1/auth/login").send({
        email: "user@college.edu",
        password: "password123",
        isAdmin: true,
      });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe(ERROR_CODES.VALIDATION_ERROR);
      expect(Array.isArray(res.body.details)).toBe(true);
    });

    it("rejects malformed JSON with standard error format", async () => {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .set("Content-Type", "application/json")
        .send("{bad json");
      expect(res.status).toBe(400);
      expect(res.body.code).toBe(ERROR_CODES.BAD_REQUEST);
    });

    it("blocks admin signup when ADMIN_SECRET is unset (undefined === undefined regression)", async () => {
      const prev = process.env.ADMIN_SECRET;
      delete process.env.ADMIN_SECRET;
      try {
        const res = await request(app).post("/api/v1/auth/signup").send({
          name: "Attacker",
          email: "attacker@example.com",
          password: "password123",
          role: "admin",
        });
        expect(res.status).toBe(403);
        expect(res.body.code).toBe(ERROR_CODES.FORBIDDEN);
      } finally {
        if (prev !== undefined) process.env.ADMIN_SECRET = prev;
      }
    });
  });

  describe("MVP bug-fix regressions", () => {
    it("sorts subjects by code in getStudentSummary to match class report headers", async () => {
      const Subject = require("../../models/Subject");
      const Attendance = require("../../models/Attendance");
      const { getStudentSummary } = require("../../utils/attendanceCalc");

      const sortSpy = jest.fn().mockResolvedValue([
        { _id: "s1", name: "Electronics", code: "ECE101", teacher: { name: "Prof A" } },
      ]);
      const populateSpy = jest.fn().mockReturnValue({ sort: sortSpy });
      jest.spyOn(Subject, "find").mockReturnValue({ populate: populateSpy });
      jest.spyOn(Attendance, "aggregate").mockResolvedValue([{ _id: "s1", held: 4, attended: 3 }]);

      const result = await getStudentSummary({ _id: "u1", branch: "ECE", semester: 1 });
      expect(sortSpy).toHaveBeenCalledWith({ code: 1 });
      expect(result.rows[0].percentage).toBe(75);
      expect(result.overall.percentage).toBe(75);
    });

    it("filters stats counts to active users only", async () => {
      const User = require("../../models/User");
      const Subject = require("../../models/Subject");
      const adminController = require("../../controllers/adminController");

      const countSpy = jest.spyOn(User, "countDocuments").mockResolvedValue(10);
      jest.spyOn(Subject, "countDocuments").mockResolvedValue(3);
      const aggSpy = jest.spyOn(User, "aggregate").mockResolvedValue([]);

      const json = jest.fn();
      await adminController.stats({}, { json }, jest.fn());

      expect(countSpy).toHaveBeenCalledWith({ role: "student", active: true });
      expect(countSpy).toHaveBeenCalledWith({ role: "teacher", active: true });
      expect(aggSpy).toHaveBeenCalledWith(
        expect.arrayContaining([{ $match: { role: "student", active: true } }])
      );
      expect(json).toHaveBeenCalledWith({
        students: 10,
        teachers: 10,
        subjects: 3,
        classes: [],
      });
    });
  });
});
