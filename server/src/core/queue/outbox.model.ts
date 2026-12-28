import mongoose from "mongoose";

/**
 * Durable MongoDB outbox for restart-safe background jobs (F3).
 * Unique sparse `idempotencyKey` prevents duplicate sends on retry or process restart.
 */
const jobOutboxSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, index: true },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },
    idempotencyKey: { type: String, default: null },
    status: {
      type: String,
      enum: ["queued", "running", "completed", "failed"],
      default: "queued",
      index: true,
    },
    attempts: { type: Number, default: 0 },
    maxRetries: { type: Number, default: 2 },
    nextAttemptAt: { type: Date, default: Date.now },
    lastError: { type: String, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

jobOutboxSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } }
);
jobOutboxSchema.index({ status: 1, nextAttemptAt: 1 });

export const JobOutboxModel =
  mongoose.models.JobOutbox || mongoose.model("JobOutbox", jobOutboxSchema);
