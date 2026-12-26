import { Router } from "express";
import { auditQuerySchema, objectIdSchema } from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { AuditLogModel } from "./audit.model";
import { listAuditLogs } from "./audit.service";

const router = Router();
router.use(authenticateV2, authorizePermission("audit_logs", "read"));

router.get("/", validate({ query: auditQuerySchema }), async (req, res, next) => {
  try {
    const result = await listAuditLogs(req.query as never);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get(
  "/:id",
  validate({ params: z.object({ id: objectIdSchema }).strict() }),
  async (req, res, next) => {
    try {
      const ctx = getContext();
      const filter: Record<string, unknown> = { _id: req.params.id };
      if (ctx?.role !== "super_admin") {
        filter.collegeId = ctx?.collegeId;
      }
      const entry = await AuditLogModel.findOne(filter).lean();
      if (!entry) return next(notFound("Audit log entry not found"));
      res.json({ data: entry });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
