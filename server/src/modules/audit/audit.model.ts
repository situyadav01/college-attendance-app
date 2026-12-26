import mongoose, { type Document, type Types } from "mongoose";

export interface IAuditLog extends Document {
  collegeId?: Types.ObjectId | null;
  actorId?: Types.ObjectId | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  requestId?: string;
  ip?: string;
  userAgent?: string;
  createdAt: Date;
}

const auditLogSchema = new mongoose.Schema<IAuditLog>(
  {
    collegeId: { type: mongoose.Schema.Types.ObjectId, ref: "College", default: null, index: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    actorRole: { type: String, required: true, trim: true },
    action: { type: String, required: true, trim: true },
    entityType: { type: String, required: true, trim: true },
    entityId: { type: String, default: null },
    oldValue: { type: mongoose.Schema.Types.Mixed, default: null },
    newValue: { type: mongoose.Schema.Types.Mixed, default: null },
    requestId: { type: String },
    ip: { type: String },
    userAgent: { type: String },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

auditLogSchema.index({ collegeId: 1, createdAt: -1 });
auditLogSchema.index({ collegeId: 1, entityType: 1, entityId: 1, createdAt: -1 });
auditLogSchema.index({ collegeId: 1, actorId: 1, createdAt: -1 });

// AuditLog is strictly append-only / immutable
const blockMutation = function (next: (err?: Error) => void) {
  next(new Error("AUDIT_LOG_IMMUTABLE: Audit logs cannot be modified or deleted"));
};

auditLogSchema.pre("updateOne", blockMutation);
auditLogSchema.pre("updateMany", blockMutation);
auditLogSchema.pre("findOneAndUpdate", blockMutation);
auditLogSchema.pre("deleteOne", blockMutation);
auditLogSchema.pre("deleteMany", blockMutation);
auditLogSchema.pre("findOneAndDelete", blockMutation);

export const AuditLogModel =
  mongoose.models.AuditLog || mongoose.model<IAuditLog>("AuditLog", auditLogSchema);
