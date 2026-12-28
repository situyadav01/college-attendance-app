import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { normalizeRole } from "@attendance/shared";
import { getEnv } from "../env";
import { forbidden, unauthorized } from "../errors";
import { runWithContext } from "../context";

const User = require("../../../models/User");

export interface AccessTokenPayload {
  sub: string;
  role: string;
  activeRole?: string | null;
  collegeId?: string | null;
  departmentId?: string | null;
  sid?: string | null;
  type?: "access" | "refresh";
}

/**
 * Authenticates Bearer JWT (supports both v2 `sub` and legacy `id` claims),
 * loads user state, blocks pending/suspended accounts, and establishes
 * AsyncLocalStorage tenant context strictly from the DB user (never client input).
 */
export async function authenticateV2(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;
    if (!token) return next(unauthorized("Not authorized, token missing"));

    const env = getEnv();
    const decoded = jwt.verify(token, env.JWT_SECRET) as AccessTokenPayload & { id?: string };
    // Reject non-access tokens (e.g. refresh tokens or legacy tokens lacking type claim)
    if (decoded.type && decoded.type !== "access") {
      return next(unauthorized("Invalid token type"));
    }
    const userId = decoded.sub || decoded.id;
    if (!userId) return next(unauthorized("Invalid token payload"));

    const user = await User.findById(userId)
      .select("-password -totpSecretEncrypted -totpPendingSecretEncrypted")
      .lean();
    if (!user || user.deletedAt) return next(unauthorized("User not found"));

    const status = user.status || (user.active === false ? "suspended" : "active");
    if (status === "pending") return next(forbidden("Account is pending approval"));
    if (status === "suspended" || user.active === false) {
      return next(forbidden("Account is deactivated or suspended"));
    }

    // C13 / D6 / G7: Enforce alumni read-only access window & auto-expiry
    if (user.isReadOnly) {
      if (user.alumniUntil && new Date(user.alumniUntil).getTime() < Date.now()) {
        return next(forbidden("Alumni read-only access period has expired"));
      }
      const method = req.method.toUpperCase();
      const allowedReadOnlyWrite =
        req.originalUrl.includes("/auth/v2/logout") ||
        req.originalUrl.includes("/auth/v2/refresh") ||
        req.originalUrl.includes("/auth/v2/change-password") ||
        req.originalUrl.includes("/notifications/");
      if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && !allowedReadOnlyWrite) {
        return next(forbidden("Alumni accounts have read-only access"));
      }
    }

    const dbRole = normalizeRole(user.role);
    const secondaryRoles: string[] = Array.isArray(user.secondaryRoles)
      ? user.secondaryRoles.map((r: string) => normalizeRole(r))
      : [];
    // B3: Honor activeRole view switch ONLY if user genuinely holds that role in DB
    const requestedActive = decoded.activeRole ? normalizeRole(decoded.activeRole) : dbRole;
    const role = requestedActive === dbRole || secondaryRoles.includes(requestedActive) ? requestedActive : dbRole;
    const collegeId = user.collegeId ? String(user.collegeId) : undefined;
    const departmentId = user.departmentId ? String(user.departmentId) : undefined;

    req.user = {
      ...user,
      _id: user._id,
      role,
      primaryRole: dbRole,
      secondaryRoles,
      collegeId,
      departmentId,
      sessionId: decoded.sid || null,
    };

    runWithContext(
      {
        requestId: req.id,
        userId: String(user._id),
        role,
        collegeId,
        departmentId,
        ip: req.ip,
        userAgent: req.header("user-agent"),
        bypassTenantScope: false,
      },
      () => next()
    );
  } catch {
    next(unauthorized("Invalid or expired token"));
  }
}
