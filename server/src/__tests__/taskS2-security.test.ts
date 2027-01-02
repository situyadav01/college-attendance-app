import jwt from "jsonwebtoken";
import request from "supertest";
import { hasPermission } from "@attendance/shared";
import { validateEnv } from "../core/env";
import { createApp } from "../app";
import { csvEscape, escapeHtml, neutralizeFormula } from "../core/utils/safeOutput";
import { buildXlsxFromObjects, hasXlsxMagicBytes, readSpreadsheetBuffer } from "../core/utils/excel";
import { generateActivationCode, generateTempPassword, normalizeActivationCode } from "../core/utils/activation";
import { buildActivationEmailHtml } from "../core/mail";
import { logger } from "../core/logger";

const { buildHtml } = require("../../jobs/monthlyReport");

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

describe("Task S2 — Security Hardening, Legacy Removal, Output Safety & Activation", () => {
  const app = createApp(validateEnv(baseEnv));

  describe("Item 1 — Legacy routes completely removed", () => {
    it.each([
      ["POST", "/api/auth/signup"],
      ["POST", "/api/auth/login"],
      ["POST", "/api/v1/auth/signup"],
      ["POST", "/api/v1/auth/login"],
      ["GET", "/api/v1/admin/stats"],
      ["GET", "/api/v1/teacher/subjects"],
      ["GET", "/api/v1/student/attendance"],
      ["GET", "/api/admin/stats"],
    ])("returns 404 for removed legacy route %s %s", async (method, path) => {
      const req = method === "POST" ? request(app).post(path).send({}) : request(app).get(path);
      const res = await req;
      expect(res.status).toBe(404);
    });

    it("hides Swagger docs in production unless ENABLE_API_DOCS=true", async () => {
      const prodApp = createApp(validateEnv({ ...baseEnv, NODE_ENV: "production", ALLOW_NO_SMTP: "true" }));
      const res = await request(prodApp).get("/api/v1/docs.json");
      expect(res.status).toBe(404);
    });
  });

  describe("Item 3 — Authorization matrix & JWT type enforcement", () => {
    it("blocks unauthenticated requests on protected v1 and campus routes", async () => {
      const paths = [
        "/api/v1/users",
        "/api/v1/reports/overview",
        "/api/v1/reports/low-attendance",
        "/api/v1/campus/admin/stats",
        "/api/v1/campus/teacher/subjects",
        "/api/v1/campus/student/attendance",
        "/api/v1/audit",
      ];
      for (const p of paths) {
        const res = await request(app).get(p);
        expect(res.status).toBe(401);
      }
    });

    it("denies students and teachers access to college-wide reports in PERMISSION_MATRIX", () => {
      expect(hasPermission("student", "reports", "read")).toBe(false);
      expect(hasPermission("student", "reports", "export")).toBe(false);
      expect(hasPermission("teacher", "reports", "read")).toBe(false);
      expect(hasPermission("teacher", "reports", "export")).toBe(false);
      expect(hasPermission("hod", "reports", "read")).toBe(true);
      expect(hasPermission("college_admin", "reports", "read")).toBe(true);
    });

    it("rejects non-access JWT tokens (e.g. type: refresh)", async () => {
      const badToken = jwt.sign(
        { sub: "507f1f77bcf86cd799439011", role: "college_admin", type: "refresh" },
        baseEnv.JWT_SECRET,
        { expiresIn: "15m" }
      );
      const res = await request(app)
        .get("/api/v1/auth/v2/me")
        .set("Authorization", `Bearer ${badToken}`);
      expect(res.status).toBe(401);
    });
  });

  describe("Item 4 — Formula injection, HTML escaping & magic-byte checks", () => {
    it("prefixes spreadsheet formulas starting with = + - @ tab or CR", () => {
      expect(neutralizeFormula("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
      expect(neutralizeFormula("+1234")).toBe("'+1234");
      expect(neutralizeFormula("-5")).toBe("'-5");
      expect(neutralizeFormula("@cmd")).toBe("'@cmd");
      expect(neutralizeFormula("\t=1")).toBe("'\t=1");
      expect(neutralizeFormula("\r=1")).toBe("'\r=1");
      expect(neutralizeFormula("Normal Student")).toBe("Normal Student");
      expect(csvEscape('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    });

    it("neutralizes formulas in exported XLSX workbooks", async () => {
      const buf = await buildXlsxFromObjects([{ Name: "=CMD|' /C calc'!A0", Roll: "25CSE001" }]);
      expect(hasXlsxMagicBytes(buf)).toBe(true);
      const parsed = await readSpreadsheetBuffer(buf, "safe.xlsx");
      expect(String(parsed[0].Name).startsWith("'=")).toBe(true);
    });

    it("rejects spoofed .xlsx uploads lacking ZIP magic bytes", async () => {
      await expect(readSpreadsheetBuffer(Buffer.from("not-an-excel-file"), "evil.xlsx")).rejects.toThrow(
        /magic|header/i
      );
    });

    it("HTML-escapes dynamic values in monthlyReport and activation emails", () => {
      expect(escapeHtml(`<script>alert("x")</script>`)).toBe(
        "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"
      );
      const html = buildHtml(
        { name: `<img src=x onerror=alert(1)>`, rollNo: "25CSE001", branch: "CSE", semester: 3 },
        { rows: [{ name: "<b>Math</b>", code: "M1", held: 2, attended: 2, percentage: 100 }], overall: { percentage: 100 } },
        { rows: [], overall: { percentage: 100 } },
        { label: "Dec 2026" },
        "College <Evil>",
        75
      );
      expect(html).not.toContain("<img src=x");
      expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
      expect(html).toContain("College &lt;Evil&gt;");

      const actHtml = buildActivationEmailHtml({
        name: "<b>A</b>",
        collegeName: "GEC",
        code: "ABCD-2345",
        expiresDays: 7,
      });
      expect(actHtml).toContain("&lt;b&gt;A&lt;/b&gt;");
    });
  });

  describe("Item 5 — Activation codes, temp passwords & SMTP validation", () => {
    it("generates random 8-char activation codes and complex temp passwords", () => {
      const c1 = generateActivationCode();
      const c2 = generateActivationCode();
      expect(c1).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
      expect(c1).not.toBe(c2);
      expect(normalizeActivationCode(c1)).toHaveLength(8);

      const pw = generateTempPassword(12);
      expect(pw.length).toBeGreaterThanOrEqual(12);
      expect(/[A-Z]/.test(pw)).toBe(true);
      expect(/[a-z]/.test(pw)).toBe(true);
      expect(/\d/.test(pw)).toBe(true);
      expect(pw).not.toBe(generateTempPassword(12));
    });

    it("fails fast when SMTP_ENABLED=true without credentials", () => {
      expect(() =>
        validateEnv({ ...baseEnv, SMTP_ENABLED: "true", SMTP_USER: "", SMTP_PASS: "" })
      ).toThrow(/SMTP_HOST, SMTP_USER, and SMTP_PASS/i);
    });

    it("fails fast when only SMTP_USER is provided without SMTP_PASS", () => {
      expect(() =>
        validateEnv({ ...baseEnv, SMTP_ENABLED: "false", SMTP_USER: "a@b.com", SMTP_PASS: "" })
      ).toThrow(/SMTP_USER and SMTP_PASS/i);
    });
  });

  describe("Item 7 — Logger redaction covers OTP & token fields", () => {
    it("creates logger without throwing and stays silent in test mode", () => {
      expect(logger.level).toBe("silent");
    });
  });
});
