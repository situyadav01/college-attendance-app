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
  collegeId?: string | null;
  departmentId?: string | null;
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
    const userId = decoded.sub || decoded.id;
    if (!userId) return next(unauthorized("Invalid token payload"));

    const user = await User.findById(userId).select("-password").lean();
    if (!user || user.deletedAt) return next(unauthorized("User not found"));

    const status = user.status || (user.active === false ? "suspended" : "active");
    if (status === "pending") return next(forbidden("Account is pending approval"));
    if (status === "suspended" || user.active === false) {
      return next(forbidden("Account is deactivated or suspended"));
    }

    const role = normalizeRole(user.role);
    const collegeId = user.collegeId ? String(user.collegeId) : undefined;
    const departmentId = user.departmentId ? String(user.departmentId) : undefined;

    req.user = {
      ...user,
      _id: user._id,
      role,
      collegeId,
      departmentId,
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
        bypassTenantScope: role === "super_admin",
      },
      () => next()
    );
  } catch {
    next(unauthorized("Invalid or expired token"));
  }
}
