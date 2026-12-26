import { Router } from "express";
import { updateCollegeSchema } from "@attendance/shared";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission, requireRoles } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { forbidden, notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { CollegeModel } from "./college.model";
import { recordAudit } from "../audit/audit.service";

const router = Router();
router.use(authenticateV2);

// Read current college profile & settings (any authenticated role)
router.get("/me", authorizePermission("colleges", "read"), async (_req, res, next) => {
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

// College Admin updates college profile (name, code, city, logoUrl) and settings
router.patch(
  "/me/settings",
  authorizePermission("colleges", "update"),
  requireRoles("college_admin"),
  validate({ body: updateCollegeSchema }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      if (!ctx?.collegeId) return next(forbidden("College context required"));
      const existing = await CollegeModel.findOne({ _id: ctx.collegeId, deletedAt: null });
      if (!existing) return next(notFound("College not found"));

      const oldSnapshot = {
        name: existing.name,
        code: existing.code,
        city: existing.city,
        logoUrl: existing.logoUrl,
        settings: existing.settings?.toObject?.() ?? existing.settings,
      };

      if (req.body.name !== undefined) existing.name = req.body.name;
      if (req.body.code !== undefined) existing.code = req.body.code;
      if (req.body.city !== undefined) existing.city = req.body.city;
      if (req.body.logoUrl !== undefined) existing.logoUrl = req.body.logoUrl;
      if (req.body.settings) {
        const currentSettings = existing.settings?.toObject?.() ?? existing.settings;
        existing.settings = { ...currentSettings, ...req.body.settings };
      }

      await existing.save();

      await recordAudit({
        action: "college.settings.update",
        entityType: "College",
        entityId: String(existing._id),
        oldValue: oldSnapshot as Record<string, unknown>,
        newValue: {
          name: existing.name,
          code: existing.code,
          city: existing.city,
          logoUrl: existing.logoUrl,
          settings: existing.settings,
        } as unknown as Record<string, unknown>,
      });

      res.json({ data: existing });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
