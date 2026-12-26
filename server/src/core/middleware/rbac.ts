import type { NextFunction, Request, Response } from "express";
import { hasPermission, normalizeRole, type Action, type Resource } from "@attendance/shared";
import { forbidden, unauthorized } from "../errors";

/**
 * Single centralized RBAC middleware backed by the shared PERMISSION_MATRIX.
 */
export function authorizePermission(resource: Resource, action: Action) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(unauthorized("Authentication required"));
    if (!hasPermission(req.user.role, resource, action)) {
      return next(forbidden(`Missing permission: ${resource}:${action}`));
    }
    next();
  };
}

export function requireRoles(...roles: string[]) {
  const allowed = new Set(roles.map((r) => normalizeRole(r)));
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(unauthorized("Authentication required"));
    if (!allowed.has(normalizeRole(req.user.role))) {
      return next(forbidden("Access denied for this role"));
    }
    next();
  };
}
