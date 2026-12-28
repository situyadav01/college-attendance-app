import { Router } from "express";
import { objectIdSchema } from "@attendance/shared";
import { z } from "zod";
import { authenticateV2 } from "../../core/middleware/authV2";
import { authorizePermission } from "../../core/middleware/rbac";
import { validate } from "../../core/middleware/validate";
import { forbidden, notFound } from "../../core/errors";
import { getContext } from "../../core/context";
import { jobQueue } from "../../core/queue/queue";
import { recordAudit } from "../audit/audit.service";
import { NotificationModel } from "./notification.model";

const User = require("../../../models/User");

const router = Router();
router.use(authenticateV2);

const announcementSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    body: z.string().trim().min(5).max(1000),
    targetRole: z.enum(["all", "student", "teacher", "hod"]).default("all"),
  })
  .strict();

router.get("/", async (_req, res, next) => {
  try {
    const ctx = getContext();
    const data = await NotificationModel.find({ recipientId: ctx?.userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    const unreadCount = data.filter((n) => !n.readAt).length;
    res.json({ data, meta: { unreadCount } });
  } catch (err) {
    next(err);
  }
});

router.patch("/:id/read", validate({ params: z.object({ id: objectIdSchema }).strict() }), async (req, res, next) => {
  try {
    const ctx = getContext();
    const doc = await NotificationModel.findOneAndUpdate(
      { _id: req.params.id, recipientId: ctx?.userId },
      { $set: { readAt: new Date() } },
      { new: true }
    );
    if (!doc) return next(notFound("Notification not found"));
    res.json({ data: doc });
  } catch (err) {
    next(err);
  }
});

router.post("/read-all", async (_req, res, next) => {
  try {
    const ctx = getContext();
    await NotificationModel.updateMany({ recipientId: ctx?.userId, readAt: null }, { $set: { readAt: new Date() } });
    res.json({ data: { message: "All notifications marked as read" } });
  } catch (err) {
    next(err);
  }
});

router.post("/announcements", authorizePermission("notifications", "create"), validate({ body: announcementSchema }), async (req, res, next) => {
  try {
    const ctx = getContext();
    // Teachers cannot broadcast college-wide or to admins/HODs/other teachers
    if (ctx?.role === "teacher" && req.body.targetRole !== "student") {
      return next(forbidden("Teachers can only send announcements to students"));
    }
    const filter: Record<string, unknown> = { collegeId: ctx?.collegeId, active: true, deletedAt: null };
    if (req.body.targetRole !== "all") filter.role = req.body.targetRole;
    if (ctx?.role === "hod") {
      if (!ctx.departmentId) return next(forbidden("HOD account is not assigned to a department"));
      filter.departmentId = ctx.departmentId;
    }

    const recipients = await User.find(filter).select("_id").lean();
    if (recipients.length) {
      await NotificationModel.insertMany(
        recipients.map((r: { _id: unknown }) => ({
          collegeId: ctx?.collegeId,
          recipientId: r._id,
          channel: "in_app",
          type: "announcement",
          title: req.body.title,
          body: req.body.body,
          deliveryStatus: "sent",
        }))
      );
    }
    await recordAudit({
      action: "announcement.create",
      entityType: "Notification",
      newValue: { targetRole: req.body.targetRole, recipientCount: recipients.length },
    });
    res.status(201).json({ data: { sent: recipients.length } });
  } catch (err) {
    next(err);
  }
});

router.get("/delivery-logs", authorizePermission("notifications", "manage"), async (_req, res, next) => {
  try {
    const data = await NotificationModel.find({}).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ data, jobs: jobQueue.listJobs(20) });
  } catch (err) {
    next(err);
  }
});

router.get("/failed-emails", authorizePermission("notifications", "manage"), async (_req, res, next) => {
  try {
    const data = await NotificationModel.find({ channel: "email", deliveryStatus: "failed" })
      .select("recipientId title body error type createdAt")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ data, meta: { total: data.length } });
  } catch (err) {
    next(err);
  }
});

export default router;
