import mongoose, { type Schema, type Query, type Aggregate } from "mongoose";
import { getContext } from "../context";
import { isValidObjectId, toObjectId } from "../utils/mongo";

const TENANT_QUERIES = [
  "find",
  "findOne",
  "findOneAndUpdate",
  "findOneAndDelete",
  "findOneAndReplace",
  "updateOne",
  "updateMany",
  "deleteOne",
  "deleteMany",
  "countDocuments",
  "distinct",
] as const;

export interface TenantPluginOptions {
  /** If true, documents must carry a valid collegeId (immutable after creation). */
  required?: boolean;
}

/**
 * Central multi-tenancy Mongoose plugin.
 * Every query/save on a tenant-owned model automatically enforces `collegeId`
 * from AsyncLocalStorage request context (never from client request bodies).
 */
export function tenantPlugin(schema: Schema, options: TenantPluginOptions = { required: true }): void {
  if (!schema.path("collegeId")) {
    schema.add({
      collegeId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "College",
        required: options.required !== false,
        immutable: true,
        index: true,
      },
    });
  }

  // Enforce collegeId on every document save
  schema.pre("validate", function (next) {
    const ctx = getContext();
    if (ctx?.bypassTenantScope) return next();

    if (this.isNew) {
      if (ctx?.collegeId) {
        if (!this.get("collegeId")) {
          this.set("collegeId", toObjectId(ctx.collegeId));
        } else if (String(this.get("collegeId")) !== String(ctx.collegeId)) {
          return next(new Error("TENANT_MISMATCH: Cannot write document for another college"));
        }
      } else if (options.required !== false && !this.get("collegeId")) {
        return next(new Error("TENANT_CONTEXT_MISSING: collegeId required to create document"));
      }
    } else if (this.isModified("collegeId")) {
      return next(new Error("TENANT_IMMUTABLE: collegeId cannot be modified"));
    }
    next();
  });

  // Enforce collegeId on every query middleware hook
  for (const op of TENANT_QUERIES) {
    schema.pre(op as "find", function (this: Query<unknown, unknown>, next) {
      const ctx = getContext();
      if (ctx?.bypassTenantScope) return next();

      const filter = this.getFilter() as Record<string, unknown>;
      if (!ctx?.collegeId) {
        // Reject unscoped queries when no tenant context is active
        return next(new Error(`TENANT_CONTEXT_MISSING: Refusing unscoped ${op} query`));
      }

      const ctxCollegeObjId = isValidObjectId(ctx.collegeId)
        ? toObjectId(ctx.collegeId)
        : ctx.collegeId;

      if (filter.collegeId !== undefined && String(filter.collegeId) !== String(ctx.collegeId)) {
        return next(new Error("TENANT_MISMATCH: Cross-tenant query blocked"));
      }

      this.where({ collegeId: ctxCollegeObjId });

      // Never allow updates to mutate collegeId
      if (op === "updateOne" || op === "updateMany" || op === "findOneAndUpdate") {
        const update = this.getUpdate() as Record<string, unknown> | null;
        if (update) {
          if ("collegeId" in update) delete update.collegeId;
          if (update.$set && typeof update.$set === "object") {
            delete (update.$set as Record<string, unknown>).collegeId;
          }
        }
      }
      next();
    });
  }

  // Enforce collegeId $match at start of aggregation pipelines
  schema.pre("aggregate", function (this: Aggregate<unknown[]>, next) {
    const ctx = getContext();
    if (ctx?.bypassTenantScope) return next();
    if (!ctx?.collegeId) {
      return next(new Error("TENANT_CONTEXT_MISSING: Refusing unscoped aggregate query"));
    }

    const pipeline = this.pipeline();
    const ctxCollegeObjId = isValidObjectId(ctx.collegeId)
      ? toObjectId(ctx.collegeId)
      : ctx.collegeId;

    const first = pipeline[0] as { $match?: Record<string, unknown> } | undefined;
    if (first?.$match && first.$match.collegeId !== undefined) {
      if (String(first.$match.collegeId) !== String(ctx.collegeId)) {
        return next(new Error("TENANT_MISMATCH: Cross-tenant aggregate blocked"));
      }
      return next();
    }

    pipeline.unshift({ $match: { collegeId: ctxCollegeObjId } });
    next();
  });
}
