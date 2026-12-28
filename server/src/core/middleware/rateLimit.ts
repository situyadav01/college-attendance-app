import rateLimit from "express-rate-limit";
import { ERROR_CODES } from "@attendance/shared";

export function createApiRateLimiter(max: number) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) =>
      process.env.NODE_ENV === "test" ||
      req.path === "/health" ||
      req.path === "/ready" ||
      req.path === "/setup/status" ||
      req.path === "/auth/v2/refresh",
    handler: (req, res) => {
      res.status(429).json({
        code: ERROR_CODES.RATE_LIMITED,
        message: "Too many requests, please try again later",
        requestId: req.id,
      });
    },
  });
}

export function createAuthRateLimiter(max: number) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    // Keep brute-force limits strict on credential endpoints without locking out normal session refresh/me/logout
    skip: (req) =>
      process.env.NODE_ENV === "test" ||
      req.path.endsWith("/refresh") ||
      req.path.endsWith("/logout") ||
      req.path.endsWith("/me"),
    handler: (req, res) => {
      res.status(429).json({
        code: ERROR_CODES.RATE_LIMITED,
        message: "Too many authentication attempts, please try again later",
        requestId: req.id,
      });
    },
  });
}
