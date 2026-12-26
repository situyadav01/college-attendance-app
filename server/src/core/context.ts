import { AsyncLocalStorage } from "async_hooks";
import type { CanonicalRole } from "@attendance/shared";

export interface RequestContext {
  requestId?: string;
  userId?: string;
  role?: CanonicalRole;
  collegeId?: string;
  departmentId?: string;
  ip?: string;
  userAgent?: string;
  bypassTenantScope?: boolean;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function getContext(): RequestContext | undefined {
  return storage.getStore();
}

export function runWithContext<T>(ctx: RequestContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

/**
 * Explicit opt-out for system jobs, bootstrap/seed, auth lookup, or Super Admin aggregate stats.
 * Never call this inside tenant-facing user controllers unless strictly scoped afterwards.
 */
export function runWithoutTenantScope<T>(fn: () => T): T {
  const current = storage.getStore() || {};
  return storage.run({ ...current, bypassTenantScope: true }, fn);
}

export function requireCollegeId(): string {
  const ctx = storage.getStore();
  if (!ctx?.collegeId) {
    throw new Error("TENANT_CONTEXT_MISSING: collegeId is required for this operation");
  }
  return ctx.collegeId;
}
