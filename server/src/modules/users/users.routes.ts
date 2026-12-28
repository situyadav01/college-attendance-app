import { Router } from "express";
import { createStaffUserSchema, objectIdSchema, paginationQuerySchema, rejectUserSchema } from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { badRequest, conflict, forbidden, notFound } from "../../core/errors";
import { CollegeModel } from "../colleges/college.model";
import { getContext } from "../../core/context";
import { generateTempPassword } from "../../core/utils/activation";
import { RefreshTokenModel } from "../auth/refreshToken.model";
import { recordAudit } from "../audit/audit.service";
import { NotificationModel } from "../notifications/notification.model";
import { DepartmentModel } from "../academics/models";

const User = require("../../../models/User");

const router = Router();
router.use(authenticateV2);

const idParam = z.object({ id: objectIdSchema }).strict();
const userListQuery = paginationQuerySchema
  .extend({
    role: z.enum(["college_admin", "hod", "teacher", "student"]).optional(),
    status: z.enum(["pending", "invited", "active", "suspended"]).optional(),
  })
  .strict();

// Paginated, tenant-scoped user list (HOD sees own dept only; fails closed without dept; students see self only)
router.get("/", authorizePermission("users", "read"), validate({ query: userListQuery }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const { page, limit, search, order, role, status } = req.query as unknown as {
      page: number;
      limit: number;
      search?: string;
      order: "asc" | "desc";
      role?: string;
      status?: string;
    };
    const filter: Record<string, unknown> = { collegeId: ctx?.collegeId, deletedAt: null };
    if (role) filter.role = role;
    if (status) filter.status = status;
    if (ctx?.role === "hod") {
      if (!ctx.departmentId) return next(forbidden("HOD account is not assigned to a department"));
      const hodDept = await DepartmentModel.findOne({ _id: ctx.departmentId, collegeId: ctx.collegeId, deletedAt: null })
        .select("code")
        .lean();
      const deptCode = (hodDept as { code?: string } | null)?.code;
      const deptScope: Record<string, unknown>[] = [{ departmentId: ctx.departmentId }];
      if (deptCode) {
        deptScope.push({ departmentId: null, branch: new RegExp(`^${deptCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") });
        deptScope.push({ departmentId: null, department: new RegExp(`^${deptCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") });
      }
      filter.$and = [{ $or: deptScope }];
    }
    if (ctx?.role === "student") filter._id = ctx.userId;

    if (search) {
      const safe = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(safe, "i");
      const searchCond = { $or: [{ name: rx }, { email: rx }, { rollNo: rx }] };
      if (Array.isArray(filter.$and)) {
        (filter.$and as Record<string, unknown>[]).push(searchCond);
      } else {
        filter.$or = searchCond.$or;
      }
    }

    const [data, total] = await Promise.all([
      User.find(filter)
        .select("-password -totpSecretEncrypted -totpPendingSecretEncrypted")
        .populate("departmentId", "code name")
        .sort({ createdAt: order === "asc" ? 1 : -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    res.json({ data, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (err) {
    next(err);
  }
});

// College Admin creates additional College Admins, HODs, or Teachers
router.post("/", authorizePermission("users", "create"), validate({ body: createStaffUserSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const { name, email, password, role, departmentCode } = req.body;
    const exists = await User.findOne({ email: email.toLowerCase() });
    if (exists) return next(conflict("Email already registered"));

    let departmentId = null;
    if (departmentCode) {
      let dept = await DepartmentModel.findOne({
        collegeId: ctx?.collegeId,
        code: departmentCode.toUpperCase(),
        deletedAt: null,
      }).lean();
      if (!dept) {
        dept = await DepartmentModel.create({
          collegeId: ctx?.collegeId,
          name: `${departmentCode.toUpperCase()} Department`,
          code: departmentCode.toUpperCase(),
        });
      }
      departmentId = (dept as { _id: unknown })._id;
    }

    const user = await User.create({
      collegeId: ctx?.collegeId,
      departmentId,
      department: departmentCode ? departmentCode.toUpperCase() : undefined,
      name,
      email: email.toLowerCase(),
      password,
      role,
      status: "active",
      active: true,
      emailVerified: true,
    });

    await recordAudit({
      action: "user.create",
      entityType: "User",
      entityId: String(user._id),
      newValue: { name, email: user.email, role, department: departmentCode || null },
    });

    const out = user.toObject();
    delete out.password;
    res.status(201).json({ data: out });
  } catch (err) {
    next(err);
  }
});

router.get("/pending/count", authorizePermission("users", "approve"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const filter: Record<string, unknown> = { collegeId: ctx?.collegeId, status: "pending", deletedAt: null };
    if (ctx?.role === "hod") {
      if (!ctx.departmentId) return res.json({ data: { count: 0 } });
      filter.departmentId = ctx.departmentId;
    }
    const count = await User.countDocuments(filter);
    res.json({ data: { count } });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/approve", authorizePermission("users", "approve"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const user = await User.findOne({ _id: req.params.id, collegeId: ctx?.collegeId, deletedAt: null });
    if (!user) return next(notFound("User not found"));
    if (ctx?.role === "hod") {
      if (!ctx.departmentId) return next(forbidden("HOD can only approve users in their own department"));
      const sameDeptId = user.departmentId && String(user.departmentId) === String(ctx.departmentId);
      let sameBranchFallback = false;
      if (!user.departmentId && (user.branch || user.department)) {
        const hodDept = await DepartmentModel.findOne({ _id: ctx.departmentId, collegeId: ctx.collegeId, deletedAt: null })
          .select("code")
          .lean();
        const code = (hodDept as { code?: string } | null)?.code?.toUpperCase();
        sameBranchFallback = Boolean(
          code &&
            (String(user.branch || "").trim().toUpperCase() === code ||
              String(user.department || "").trim().toUpperCase() === code)
        );
      }
      if (!sameDeptId && !sameBranchFallback) {
        return next(forbidden("HOD can only approve users in their own department"));
      }
      if (!user.departmentId && sameBranchFallback) {
        user.departmentId = ctx.departmentId;
      }
    }
    const oldStatus = user.status;
    user.status = "active";
    user.active = true;
    if (user.claimPendingReview) {
      user.claimPendingReview = false;
      user.claimedAt = new Date();
      if (!user.email && user.pendingClaimEmail) {
        user.email = user.pendingClaimEmail;
      }
      user.pendingClaimEmail = null;
    }
    await user.save();

    // Link requested subjects to newly approved teacher (if unassigned)
    let linkedSubjects = 0;
    if (user.role === "teacher" && Array.isArray(user.requestedSubjectIds) && user.requestedSubjectIds.length > 0) {
      try {
        const Subject = require("../../../models/Subject");
        const { SubjectOfferingModel } = await import("../academics/models");
        const [r1, r2] = await Promise.all([
          Subject.updateMany(
            { _id: { $in: user.requestedSubjectIds }, $or: [{ teacher: null }, { teacher: { $exists: false } }] },
            { $set: { teacher: user._id } }
          ).catch(() => ({ modifiedCount: 0 })),
          SubjectOfferingModel.updateMany(
            { _id: { $in: user.requestedSubjectIds }, $or: [{ teacherId: null }, { teacherId: { $exists: false } }] },
            { $set: { teacherId: user._id } }
          ).catch(() => ({ modifiedCount: 0 })),
        ]);
        linkedSubjects = Number((r1 as { modifiedCount?: number }).modifiedCount || 0) + Number((r2 as { modifiedCount?: number }).modifiedCount || 0);
      } catch {
        // non-fatal link attempt
      }
    }

    await NotificationModel.create({
      collegeId: ctx?.collegeId,
      recipientId: user._id,
      channel: "in_app",
      type: "approval",
      title: "Account approved",
      body: "Your account registration has been approved. You can now log in.",
      deliveryStatus: "sent",
    });

    await recordAudit({
      action: "user.approve",
      entityType: "User",
      entityId: String(user._id),
      oldValue: { status: oldStatus },
      newValue: { status: "active", linkedSubjects },
    });
    res.json({ data: { _id: user._id, status: user.status, active: user.active, linkedSubjects } });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/reject", authorizePermission("users", "approve"), validate({ params: idParam, body: rejectUserSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const user = await User.findOne({ _id: req.params.id, collegeId: ctx?.collegeId, deletedAt: null });
    if (!user) return next(notFound("User not found"));
    if (ctx?.role === "hod") {
      if (!ctx.departmentId) return next(forbidden("HOD can only reject users in their own department"));
      const sameDeptId = user.departmentId && String(user.departmentId) === String(ctx.departmentId);
      let sameBranchFallback = false;
      if (!user.departmentId && (user.branch || user.department)) {
        const hodDept = await DepartmentModel.findOne({ _id: ctx.departmentId, collegeId: ctx.collegeId, deletedAt: null })
          .select("code")
          .lean();
        const code = (hodDept as { code?: string } | null)?.code?.toUpperCase();
        sameBranchFallback = Boolean(
          code &&
            (String(user.branch || "").trim().toUpperCase() === code ||
              String(user.department || "").trim().toUpperCase() === code)
        );
      }
      if (!sameDeptId && !sameBranchFallback) {
        return next(forbidden("HOD can only reject users in their own department"));
      }
    }
    const oldStatus = user.status;
    user.status = "suspended";
    user.active = false;
    await user.save();

    await NotificationModel.create({
      collegeId: ctx?.collegeId,
      recipientId: user._id,
      channel: "in_app",
      type: "approval",
      title: "Account request rejected",
      body: `Your registration request was rejected. Reason: ${req.body.reason}`,
      meta: { reason: req.body.reason },
      deliveryStatus: "sent",
    });

    await recordAudit({
      action: "user.reject",
      entityType: "User",
      entityId: String(user._id),
      oldValue: { status: oldStatus },
      newValue: { status: "suspended", reason: req.body.reason },
    });
    res.json({ data: { _id: user._id, status: user.status, reason: req.body.reason } });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", authorizePermission("users", "delete"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const target = await User.findOne({ _id: req.params.id, collegeId: ctx?.collegeId, deletedAt: null });
    if (!target) return next(notFound("User not found"));
    // B6: Protect the last active College Admin from deletion/lockout
    if (["college_admin", "admin"].includes(target.role)) {
      const adminCount = await User.countDocuments({
        collegeId: ctx?.collegeId,
        role: { $in: ["college_admin", "admin"] },
        active: true,
        deletedAt: null,
      });
      if (adminCount <= 1) {
        return next(badRequest("Cannot remove the last active College Admin account"));
      }
    }
    target.deletedAt = new Date();
    target.active = false;
    target.status = "suspended";
    await target.save();
    await RefreshTokenModel.updateMany({ userId: target._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    await recordAudit({ action: "user.soft_delete", entityType: "User", entityId: String(target._id) });
    res.json({ data: { message: "User soft-deleted", _id: target._id } });
  } catch (err) {
    next(err);
  }
});

// Safe admin password reset: generates a random 12-char temporary password shown ONCE,
// forces change on next login, revokes all active refresh tokens, and audits (never logs password).
router.post("/:id/reset-password", authorizePermission("users", "manage"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const user = await User.findOne({ _id: req.params.id, collegeId: ctx?.collegeId, deletedAt: null });
    if (!user) return next(notFound("User not found"));

    const tempPassword = generateTempPassword(12);
    user.password = tempPassword;
    user.mustChangePassword = true;
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    if (user.status === "invited") {
      user.status = "active";
      user.active = true;
    }
    await user.save();

    await RefreshTokenModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    await recordAudit({
      action: "auth.admin_reset_password",
      entityType: "User",
      entityId: String(user._id),
    });

    res.json({
      data: {
        message: "Temporary password generated. Share securely — the user must change it at next login.",
        tempPassword,
        mustChangePassword: true,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Admin role update (audited explicitly)
const updateRoleSchema = z.object({ role: z.enum(["college_admin", "hod", "teacher", "student"]) }).strict();
router.patch("/:id/role", authorizePermission("users", "manage"), validate({ params: idParam, body: updateRoleSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const user = await User.findOne({ _id: req.params.id, collegeId: ctx?.collegeId, deletedAt: null });
    if (!user) return next(notFound("User not found"));
    const oldRole = user.role;
    // B6: Protect the last active College Admin from being demoted
    if (["college_admin", "admin"].includes(oldRole) && req.body.role !== "college_admin") {
      const adminCount = await User.countDocuments({
        collegeId: ctx?.collegeId,
        role: { $in: ["college_admin", "admin"] },
        active: true,
        deletedAt: null,
      });
      if (adminCount <= 1) {
        return next(badRequest("Cannot demote the last active College Admin account"));
      }
    }
    user.role = req.body.role;
    await user.save();
    await RefreshTokenModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    await recordAudit({
      action: "user.role_change",
      entityType: "User",
      entityId: String(user._id),
      oldValue: { role: oldRole },
      newValue: { role: req.body.role },
    });
    res.json({ data: { _id: user._id, role: user.role } });
  } catch (err) {
    next(err);
  }
});

/* ---------- Recycle Bin (soft-deleted users with configurable retention) ---------- */
router.get("/recycle-bin", authorizePermission("users", "manage"), async (_req, res, next) => {
  try {
    const ctx = getContext();
    const college = ctx?.collegeId ? await CollegeModel.findById(ctx.collegeId).select("settings.recycleBinRetentionDays").lean() : null;
    const retentionDays =
      (college as unknown as { settings?: { recycleBinRetentionDays?: number } } | null)?.settings?.recycleBinRetentionDays ?? 30;
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

    const rows = await User.find({ collegeId: ctx?.collegeId, deletedAt: { $ne: null } })
      .select("name email role rollNo branch department deletedAt")
      .sort({ deletedAt: -1 })
      .limit(100)
      .lean();

    const data = rows.map((u: Record<string, unknown> & { deletedAt: Date }) => {
      const deletedMs = new Date(u.deletedAt).getTime();
      const expiresMs = deletedMs + retentionDays * 24 * 60 * 60 * 1000;
      const daysRemaining = Math.max(0, Math.ceil((expiresMs - Date.now()) / (24 * 60 * 60 * 1000)));
      return {
        ...u,
        daysRemaining,
        canRestore: deletedMs >= cutoff,
      };
    });

    res.json({ data, meta: { retentionDays } });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/restore", authorizePermission("users", "manage"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const college = ctx?.collegeId ? await CollegeModel.findById(ctx.collegeId).select("settings.recycleBinRetentionDays").lean() : null;
    const retentionDays =
      (college as unknown as { settings?: { recycleBinRetentionDays?: number } } | null)?.settings?.recycleBinRetentionDays ?? 30;

    const user = await User.findOne({ _id: req.params.id, collegeId: ctx?.collegeId, deletedAt: { $ne: null } });
    if (!user) return next(notFound("Deleted user not found in recycle bin"));

    const ageDays = (Date.now() - new Date(user.deletedAt).getTime()) / (24 * 60 * 60 * 1000);
    if (ageDays > retentionDays) {
      return next(badRequest(`Restore window of ${retentionDays} days has expired`));
    }

    user.deletedAt = null;
    user.status = user.password ? "active" : "invited";
    user.active = Boolean(user.password);
    await user.save();

    await recordAudit({
      action: "recycle_bin.restore",
      entityType: "User",
      entityId: String(user._id),
      newValue: { email: user.email, role: user.role, status: user.status },
    });

    res.json({ data: { _id: user._id, name: user.name, status: user.status, message: "User restored from recycle bin" } });
  } catch (err) {
    next(err);
  }
});

export default router;
