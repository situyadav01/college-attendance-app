import { Router } from "express";
import { objectIdSchema, paginationQuerySchema } from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { forbidden, notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { recordAudit } from "../audit/audit.service";

const User = require("../../../models/User");

const router = Router();
router.use(authenticateV2);

const idParam = z.object({ id: objectIdSchema }).strict();

// Paginated, tenant-scoped user list (HOD sees own dept only; students see self only)
router.get("/", authorizePermission("users", "read"), validate({ query: paginationQuerySchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const { page, limit, search, order } = req.query as unknown as {
      page: number;
      limit: number;
      search?: string;
      order: "asc" | "desc";
    };
    const filter: Record<string, unknown> = { collegeId: ctx?.collegeId, deletedAt: null };
    if (req.query.role) filter.role = req.query.role;
    if (req.query.status) filter.status = req.query.status;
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
    user.status = "active";
    user.active = true;
    await user.save();
    await recordAudit({ action: "user.approve", entityType: "User", entityId: String(user._id) });
    res.json({ data: { _id: user._id, status: user.status, active: user.active } });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/reject", authorizePermission("users", "approve"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const user = await User.findOne({ _id: req.params.id, collegeId: ctx?.collegeId, deletedAt: null });
    if (!user) return next(notFound("User not found"));
    user.status = "suspended";
    user.active = false;
    await user.save();
    await recordAudit({ action: "user.reject", entityType: "User", entityId: String(user._id) });
    res.json({ data: { _id: user._id, status: user.status } });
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
