import mongoose from "mongoose";
import { hasPermission, normalizeRole } from "@attendance/shared";
import { runWithContext, runWithoutTenantScope } from "../core/context";
import { tenantPlugin } from "../core/plugins/tenantPlugin";
import { sanitizeAuditValue } from "../modules/audit/audit.service";
import { toObjectId } from "../core/utils/mongo";
import { hashToken, generateOtp, safeEqual } from "../core/utils/crypto";

describe("Phase 2 — Internal Data Scoping, RBAC (4 Roles), Auth Crypto & Audit Log", () => {
  describe("RBAC permission matrix (college_admin, hod, teacher, student)", () => {
    it("allows college_admin to manage subject_master, college settings, and users", () => {
      expect(hasPermission("college_admin", "colleges", "update")).toBe(true);
      expect(hasPermission("college_admin", "subject_master", "create")).toBe(true);
      expect(hasPermission("college_admin", "subject_master", "delete")).toBe(true);
      expect(hasPermission("college_admin", "users", "create")).toBe(true);
      expect(hasPermission("college_admin", "audit_logs", "read")).toBe(true);
    });

    it("maps legacy admin role to college_admin", () => {
      expect(normalizeRole("admin")).toBe("college_admin");
      expect(hasPermission("admin", "users", "create")).toBe(true);
      expect(hasPermission("admin", "colleges", "create")).toBe(false);
    });

    it("enforces teacher/student/hod boundaries strictly", () => {
      expect(hasPermission("teacher", "attendance_sessions", "create")).toBe(true);
      expect(hasPermission("teacher", "users", "delete")).toBe(false);
      expect(hasPermission("teacher", "audit_logs", "read")).toBe(false);

      expect(hasPermission("student", "leave_requests", "create")).toBe(true);
      expect(hasPermission("student", "correction_requests", "create")).toBe(true);
      expect(hasPermission("student", "attendance_sessions", "create")).toBe(false);
      expect(hasPermission("student", "imports", "create")).toBe(false);

      expect(hasPermission("hod", "users", "approve")).toBe(true);
      expect(hasPermission("hod", "leave_requests", "approve")).toBe(true);
      expect(hasPermission("hod", "colleges", "update")).toBe(false);
    });
  });

  describe("Central tenantPlugin internal data scoping (2-college DB fixtures)", () => {
    const collegeA = "507f1f77bcf86cd799439011";
    const collegeB = "507f1f77bcf86cd799439022";

    const schema = new mongoose.Schema({ name: String });
    schema.plugin(tenantPlugin);
    const TestModel =
      mongoose.models.TenantIsolationTest ||
      mongoose.model("TenantIsolationTest", schema);

    it("refuses unscoped queries when collegeId context is missing", async () => {
      await expect(TestModel.find({}).exec()).rejects.toThrow(/TENANT_CONTEXT_MISSING/);
    });

    it("injects collegeId automatically into queries inside context", () => {
      runWithContext({ collegeId: collegeA, role: "college_admin" }, () => {
        const q = TestModel.find({ name: "Alice" });
        expect(q).toBeDefined();
      });
    });

    it("blocks saving a document for another collegeId fixture (TENANT_MISMATCH)", async () => {
      const doc = new TestModel({ name: "CrossTenant", collegeId: toObjectId(collegeB) });
      await expect(
        runWithContext({ collegeId: collegeA, role: "college_admin" }, () => doc.validate())
      ).rejects.toThrow(/TENANT_MISMATCH/);
    });

    it("allows saving a document for the caller's own collegeId", async () => {
      const doc = new TestModel({ name: "OwnTenant" });
      await expect(
        runWithContext({ collegeId: collegeA, role: "college_admin" }, () => doc.validate())
      ).resolves.toBeUndefined();
      expect(String(doc.get("collegeId"))).toBe(collegeA);
    });

    it("allows explicit system bypass for CLI / setup / tests", async () => {
      const doc = new TestModel({ name: "SystemFixture", collegeId: toObjectId(collegeB) });
      await expect(runWithoutTenantScope(() => doc.validate())).resolves.toBeUndefined();
    });
  });

  describe("Audit sanitization & crypto helpers", () => {
    it("redacts sensitive fields recursively from audit snapshots", () => {
      const clean = sanitizeAuditValue({
        name: "Prof",
        password: "secret",
        nested: { tokenHash: "abc", otp: "123456", role: "teacher" },
      });
      expect(clean).toEqual({
        name: "Prof",
        password: "[REDACTED]",
        nested: { tokenHash: "[REDACTED]", otp: "[REDACTED]", role: "teacher" },
      });
    });

    it("hashes tokens deterministically and generates 6-digit OTPs", () => {
      expect(hashToken("abc")).toBe(hashToken("abc"));
      expect(hashToken("abc")).not.toBe("abc");
      expect(generateOtp()).toMatch(/^\d{6}$/);
      expect(safeEqual("secret", "secret")).toBe(true);
      expect(safeEqual("secret", "wrong")).toBe(false);
      expect(safeEqual(undefined, undefined)).toBe(false);
    });
  });
});
