import { Router } from "express";
import {
  createCollegeSchema,
  inviteAdminSchema,
  objectIdSchema,
  paginationQuerySchema,
  updateCollegeSchema,
} from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission, requireRoles } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { conflict, forbidden, notFound } from "../../core/errors";
import { generateOpaqueToken, hashToken } from "../../core/utils/crypto";
import { getContext } from "../../core/context";
import { CollegeModel } from "./college.model";
import { AuthTokenModel } from "../auth/authToken.model";
import { recordAudit } from "../audit/audit.service";

const User = require("../../../models/User");

const router = Router();
router.use(authenticateV2);

// Platform-level aggregate stats ONLY (no student PII)
router.get("/stats/platform", requireRoles("super_admin"), async (_req, res, next) => {
  try {
    const [colleges, activeColleges, totalUsers, activeStudents, activeTeachers] = await Promise.all([
      CollegeModel.countDocuments({ deletedAt: null }),
      CollegeModel.countDocuments({ deletedAt: null, status: "active" }),
      User.countDocuments({ deletedAt: null }),
      User.countDocuments({ role: "student", active: true, deletedAt: null }),
      User.countDocuments({ role: "teacher", active: true, deletedAt: null }),
    ]);
    res.json({ data: { colleges, activeColleges, totalUsers, activeStudents, activeTeachers } });
  } catch (err) {
    next(err);
  }
});

// Own college details & settings
router.get("/me", async (req, res, next) => {
  try {
    const ctx = getContext();
    if (!ctx?.collegeId) return next(notFound("No college attached to this account"));
    const college = await CollegeModel.findOne({ _id: ctx.collegeId, deletedAt: null }).lean();
    if (!college) return next(notFound("College not found"));
    res.json({ data: college });
  } catch (err) {
    next(err);
  }
});

router.patch(
  "/me/settings",
  authorizePermission("colleges", "update"),
  requireRoles("college_admin"),
  validate({ body: updateCollegeSchema.shape.settings.unwrap() }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      if (!ctx?.collegeId) return next(forbidden("College context required"));
      const existing = await CollegeModel.findOne({ _id: ctx.collegeId, deletedAt: null });
      if (!existing) return next(notFound("College not found"));

      const oldSettings = existing.settings?.toObject?.() ?? existing.settings;
      existing.settings = { ...oldSettings, ...req.body };
      await existing.save();

      await recordAudit({
        action: "college.settings.update",
        entityType: "College",
        entityId: String(existing._id),
        oldValue: oldSettings as Record<string, unknown>,
        newValue: existing.settings as unknown as Record<string, unknown>,
      });

      res.json({ data: existing });
    } catch (err) {
      next(err);
    }
  }
);

// Super Admin: list colleges (paginated)
router.get(
  "/",
  requireRoles("super_admin"),
  validate({ query: paginationQuerySchema }),
  async (req, res, next) => {
    try {
      const { page, limit, order, search } = req.query as unknown as {
        page: number;
        limit: number;
        order: "asc" | "desc";
        search?: string;
      };
      const filter: Record<string, unknown> = { deletedAt: null };
      if (search) {
        const safe = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        filter.$or = [{ name: new RegExp(safe, "i") }, { code: new RegExp(safe, "i") }, { city: new RegExp(safe, "i") }];
      }
      const skip = (page - 1) * limit;
      const [data, total] = await Promise.all([
        CollegeModel.find(filter)
          .sort({ createdAt: order === "asc" ? 1 : -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        CollegeModel.countDocuments(filter),
      ]);
      res.json({
        data,
        meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    } catch (err) {
      next(err);
    }
  }
);

// Super Admin: create college
router.post(
  "/",
  requireRoles("super_admin"),
  validate({ body: createCollegeSchema }),
  async (req, res, next) => {
    try {
      const exists = await CollegeModel.findOne({ code: req.body.code });
      if (exists) return next(conflict(`College with code ${req.body.code} already exists`));

      const college = await CollegeModel.create(req.body);
      await recordAudit({
        collegeId: String(college._id),
        action: "college.create",
        entityType: "College",
        entityId: String(college._id),
        newValue: { name: college.name, code: college.code, city: college.city },
      });
      res.status(201).json({ data: college });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id",
  requireRoles("super_admin"),
  validate({ params: z.object({ id: objectIdSchema }).strict() }),
  async (req, res, next) => {
    try {
      const college = await CollegeModel.findOne({ _id: req.params.id, deletedAt: null }).lean();
      if (!college) return next(notFound("College not found"));
      res.json({ data: college });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requireRoles("super_admin"),
  validate({
    params: z.object({ id: objectIdSchema }).strict(),
    body: updateCollegeSchema,
  }),
  async (req, res, next) => {
    try {
      const college = await CollegeModel.findOne({ _id: req.params.id, deletedAt: null });
      if (!college) return next(notFound("College not found"));
      const oldVal = { name: college.name, city: college.city, status: college.status };
      if (req.body.name) college.name = req.body.name;
      if (req.body.city) college.city = req.body.city;
      if (req.body.status) college.status = req.body.status;
      if (req.body.settings) college.settings = { ...college.settings, ...req.body.settings };
      await college.save();

      await recordAudit({
        collegeId: String(college._id),
        action: "college.update",
        entityType: "College",
        entityId: String(college._id),
        oldValue: oldVal,
        newValue: { name: college.name, city: college.city, status: college.status },
      });
      res.json({ data: college });
    } catch (err) {
      next(err);
    }
  }
);

// Super Admin: invite a College Admin with one-time hashed token
router.post(
  "/:id/invite-admin",
  requireRoles("super_admin"),
  validate({
    params: z.object({ id: objectIdSchema }).strict(),
    body: inviteAdminSchema,
  }),
  async (req, res, next) => {
    try {
      const college = await CollegeModel.findOne({ _id: req.params.id, deletedAt: null });
      if (!college) return next(notFound("College not found"));

      const existingUser = await User.findOne({ email: req.body.email.toLowerCase() });
      if (existingUser) return next(conflict("Email is already registered"));

      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

      await AuthTokenModel.create({
        collegeId: college._id,
        email: req.body.email.toLowerCase(),
        name: req.body.name,
        role: "college_admin",
        type: "invite",
        tokenHash,
        expiresAt,
      });

      await recordAudit({
        collegeId: String(college._id),
        action: "college.admin_invited",
        entityType: "College",
        entityId: String(college._id),
        newValue: { email: req.body.email, name: req.body.name },
      });

      // In production send via email queue; return token only outside production for testing/dev convenience
      const payload: Record<string, unknown> = {
        message: "College admin invite created",
        expiresAt,
      };
      if (process.env.NODE_ENV !== "production") {
        payload.inviteToken = rawToken;
      }
      res.status(201).json({ data: payload });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
