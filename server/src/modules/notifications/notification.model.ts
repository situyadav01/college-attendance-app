import mongoose from "mongoose";
import { tenantPlugin } from "../../core/plugins/tenantPlugin";

const notificationSchema = new mongoose.Schema(
  {
    recipientId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    channel: { type: String, enum: ["in_app", "email"], default: "in_app" },
    type: {
      type: String,
      enum: ["low_attendance", "monthly_report", "approval", "correction", "leave", "announcement", "system"],
      required: true,
    },
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
    readAt: { type: Date, default: null },
    deliveryStatus: { type: String, enum: ["queued", "sent", "failed"], default: "sent" },
    error: { type: String, default: null },
    sentAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
notificationSchema.plugin(tenantPlugin);
notificationSchema.index({ collegeId: 1, recipientId: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ collegeId: 1, deliveryStatus: 1, createdAt: -1 });

export const NotificationModel =
  mongoose.models.Notification || mongoose.model("Notification", notificationSchema);
