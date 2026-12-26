import { Router } from "express";
import { createStaffUserSchema, objectIdSchema, paginationQuerySchema, rejectUserSchema } from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { conflict, forbidden, notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { recordAudit } from "../audit/audit.service";
import { NotificationModel } from "../notifications/notification.model";
import { DepartmentModel } from "../academics/models";

const User = require("../../../models/User");

const router = Router();
router.use(authenticateV2);

const idParam = z.object({ id: objectIdSchema }).strict();

// Paginated, tenant-scoped user list (HOD sees own dept only; students see self only)
router.get("/", authorizePermission("users", "read"), validate({ query: paginationQuerySchema.extend({ role: z.string().optional(), status: z.string().optional() }).strict() }), async (req, res, next) => {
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
    if (ctx?.role === "hod" && ctx.departmentId) filter.departmentId = ctx.departmentId;
    if (ctx?.role === "student") filter._id = ctx.userId;

    if (search) {
      const safe = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(safe, "i");
      filter.$or = [{ name: rx }, { email: rx }, { rollNo: rx }];
    }

    const [data, total] = await Promise.all([
      User.find(filter)
        .select("-password")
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
    if (ctx?.role === "hod" && ctx.departmentId) filter.departmentId = ctx.departmentId;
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
    if (ctx?.role === "hod" && ctx.departmentId && String(user.departmentId) !== String(ctx.departmentId)) {
      return next(forbidden("HOD can only approve users in their own department"));
    }
    const oldStatus = user.status;
    user.status = "active";
    user.active = true;
    await user.save();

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
      newValue: { status: "active" },
    });
    res.json({ data: { _id: user._id, status: user.status, active: user.active } });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/reject", authorizePermission("users", "approve"), validate({ params: idParam, body: rejectUserSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const user = await User.findOne({ _id: req.params.id, collegeId: ctx?.collegeId, deletedAt: null });
    if (!user) return next(notFound("User not found"));
    if (ctx?.role === "hod" && ctx.departmentId && String(user.departmentId) !== String(ctx.departmentId)) {
      return next(forbidden("HOD can only reject users in their own department"));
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
    const user = await User.findOneAndUpdate(
      { _id: req.params.id, collegeId: ctx?.collegeId, deletedAt: null },
      { $set: { deletedAt: new Date(), active: false, status: "suspended" } },
      { new: true }
    );
    if (!user) return next(notFound("User not found"));
    await recordAudit({ action: "user.soft_delete", entityType: "User", entityId: String(user._id) });
    res.json({ data: { message: "User soft-deleted", _id: user._id } });
  } catch (err) {
    next(err);
  }
});

export default router;
