import { type FilterQuery } from "mongoose";
import { AuditLogModel, type IAuditLog } from "./audit.model";
import { getContext } from "../../core/context";
import { logger } from "../../core/logger";
import { isValidObjectId, toObjectId } from "../../core/utils/mongo";

export interface WriteAuditInput {
  collegeId?: string | null;
  actorId?: string | null;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
}

const SENSITIVE_KEYS = new Set([
  "password",
  "passwordHash",
  "currentPassword",
  "newPassword",
  "token",
  "tokenHash",
  "adminKey",
  "teacherCode",
  "otp",
  "activationCode",
  "totpCode",
  "totpSecret",
  "totpSecretEncrypted",
  "totpPendingSecretEncrypted",
  "tempPassword",
]);

export function sanitizeAuditValue(
  val: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!val || typeof val !== "object") return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val)) {
    if (SENSITIVE_KEYS.has(k)) {
      out[k] = "[REDACTED]";
    } else if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date)) {
      out[k] = sanitizeAuditValue(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export async function recordAudit(input: WriteAuditInput): Promise<void> {
  try {
    const ctx = getContext();
    const collegeId = input.collegeId !== undefined ? input.collegeId : ctx?.collegeId ?? null;
    const actorId = input.actorId !== undefined ? input.actorId : ctx?.userId ?? null;

    await AuditLogModel.create({
      collegeId: collegeId && isValidObjectId(collegeId) ? collegeId : null,
      actorId: actorId && isValidObjectId(actorId) ? actorId : null,
      actorRole: input.actorRole || ctx?.role || "system",
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      oldValue: sanitizeAuditValue(input.oldValue),
      newValue: sanitizeAuditValue(input.newValue),
      requestId: ctx?.requestId,
      ip: ctx?.ip,
      userAgent: ctx?.userAgent,
    });
  } catch (err) {
    logger.error(
      { err: err instanceof Error ? err.message : String(err), action: input.action },
      "Failed to persist audit log entry"
    );
  }
}

export async function listAuditLogs(query: {
  page: number;
  limit: number;
  entityType?: string;
  entityId?: string;
  action?: string;
  actorId?: string;
  from?: string;
  to?: string;
}) {
  const ctx = getContext();
  const filter: FilterQuery<IAuditLog> = {};

  // Always scope audit log queries to the authenticated college
  if (!ctx?.collegeId) {
    throw new Error("TENANT_CONTEXT_MISSING: collegeId required to query audit logs");
  }
  filter.collegeId = toObjectId(ctx.collegeId);

  if (query.entityType) filter.entityType = query.entityType;
  if (query.entityId) filter.entityId = query.entityId;
  if (query.action) filter.action = query.action;
  if (query.actorId && isValidObjectId(query.actorId)) {
    filter.actorId = toObjectId(query.actorId);
  }
  if (query.from || query.to) {
    filter.createdAt = {};
    if (query.from) (filter.createdAt as Record<string, Date>).$gte = new Date(query.from);
    if (query.to) (filter.createdAt as Record<string, Date>).$lte = new Date(query.to);
  }

  const page = Math.max(1, query.page || 1);
  const limit = Math.min(100, Math.max(1, query.limit || 20));
  const skip = (page - 1) * limit;

  const [data, total] = await Promise.all([
    AuditLogModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLogModel.countDocuments(filter),
  ]);

  return {
    data,
    meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}
