import mongoose from "mongoose";
import { tenantPlugin } from "../../core/plugins/tenantPlugin";

const importBatchSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["students", "teachers", "enrollments", "subjects"],
      required: true,
    },
    fileName: { type: String, required: true, trim: true },
    fileHash: { type: String, required: true, index: true }, // SHA-256 for idempotency
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Department", default: null },
    status: {
      type: String,
      enum: ["preview", "queued", "processing", "completed", "failed", "rolled_back"],
      default: "preview",
    },
    counts: {
      total: { type: Number, default: 0 },
      valid: { type: Number, default: 0 },
      created: { type: Number, default: 0 },
      skipped: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
    },
    rowErrors: {
      type: [
        {
          row: Number,
          field: String,
          message: String,
        },
      ],
      default: [],
    },
    progress: {
      processed: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
    },
    jobId: { type: String, default: null },
    validRowsPreview: { type: [mongoose.Schema.Types.Mixed], default: [] },
    rolledBackAt: { type: Date, default: null },
    rolledBackBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);
importBatchSchema.plugin(tenantPlugin);
importBatchSchema.index({ collegeId: 1, fileHash: 1, type: 1 });
importBatchSchema.index({ collegeId: 1, createdAt: -1 });

export const ImportBatchModel =
  mongoose.models.ImportBatch || mongoose.model("ImportBatch", importBatchSchema);
