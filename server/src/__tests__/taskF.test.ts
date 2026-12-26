import request from "supertest";
import { ERROR_CODES, setupSchema } from "@attendance/shared";
import { validateEnv } from "../core/env";
import { createApp } from "../app";
import { CollegeModel } from "../modules/colleges/college.model";
import { createSingleCollege } from "../modules/colleges/college.service";

const baseEnv = {
  NODE_ENV: "test",
  PORT: "5000",
  LOG_LEVEL: "silent",
  MONGO_URI: "mongodb://127.0.0.1:27017/attendance_test",
  JWT_SECRET: "test_jwt_secret_at_least_16_chars",
  ADMIN_SECRET: "test_admin_secret_123",
  SETUP_TOKEN: "test_setup_token_12345",
  TEACHER_CODE: "",
  CLIENT_URL: "http://localhost:5173",
  RATE_LIMIT_MAX: "300",
  AUTH_RATE_LIMIT_MAX: "20",
};

describe("Task F — Single-College Mode, First-Run Setup & Removed Super Admin Routes", () => {
  const app = createApp(validateEnv(baseEnv));

  it("refuses to create a second College in the service layer", async () => {
    jest.spyOn(CollegeModel, "countDocuments").mockResolvedValue(1);
    await expect(
      createSingleCollege({
        name: "Second College",
        code: "SECOND",
        city: "Nowhere",
      })
    ).rejects.toThrow(/only one college/i);
  });

  it("validates setupSchema strictly", () => {
    expect(
      setupSchema.safeParse({
        setupToken: "tok",
        collegeName: "Demo Engineering College",
        collegeCode: "DEC",
        collegeCity: "Patna",
        adminName: "Admin",
        adminEmail: "admin@dec.edu",
        adminPassword: "Password123",
      }).success
    ).toBe(true);

    expect(
      setupSchema.safeParse({
        setupToken: "",
        collegeName: "Demo",
        collegeCode: "DEC",
        collegeCity: "Patna",
        adminName: "Admin",
        adminEmail: "bad-email",
        adminPassword: "123",
      }).success
    ).toBe(false);
  });

  it("GET /api/v1/setup/status returns initialized=false when no college exists", async () => {
    jest.spyOn(CollegeModel, "findOne").mockReturnValue({
      lean: jest.fn().mockResolvedValue(null),
    } as never);

    const res = await request(app).get("/api/v1/setup/status");
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ initialized: false, college: null });
  });

  it("POST /api/v1/setup returns 404 permanently when a college already exists", async () => {
    jest.spyOn(CollegeModel, "countDocuments").mockResolvedValue(1);

    const res = await request(app).post("/api/v1/setup").send({
      setupToken: baseEnv.SETUP_TOKEN,
      collegeName: "Another College",
      collegeCode: "OTH",
      collegeCity: "City",
      adminName: "Admin",
      adminEmail: "a@oth.edu",
      adminPassword: "Password123",
    });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe(ERROR_CODES.NOT_FOUND);
  });

  it("POST /api/v1/setup returns 403 when SETUP_TOKEN is wrong on an empty DB", async () => {
    jest.spyOn(CollegeModel, "countDocuments").mockResolvedValue(0);

    const prev = process.env.SETUP_TOKEN;
    process.env.SETUP_TOKEN = baseEnv.SETUP_TOKEN;
    try {
      const res = await request(app).post("/api/v1/setup").send({
        setupToken: "wrong_token",
        collegeName: "Demo College",
        collegeCode: "DEC",
        collegeCity: "City",
        adminName: "Admin",
        adminEmail: "a@dec.edu",
        adminPassword: "Password123",
      });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe(ERROR_CODES.FORBIDDEN);
    } finally {
      if (prev === undefined) delete process.env.SETUP_TOKEN;
      else process.env.SETUP_TOKEN = prev;
    }
  });

  it("removed multi-college and super_admin invite endpoints return 401/404 as expected", async () => {
    const inviteRes = await request(app).post("/api/v1/auth/v2/accept-invite").send({});
    expect(inviteRes.status).toBe(404);
  });
});
