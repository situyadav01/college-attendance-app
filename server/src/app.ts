import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import mongoSanitize from "express-mongo-sanitize";
import pinoHttp from "pino-http";
import swaggerUi from "swagger-ui-express";
import { ERROR_CODES } from "@attendance/shared";
import { parseCorsOrigins, type Env } from "./core/env";
import { isDbReady } from "./core/db";
import { logger } from "./core/logger";
import { requestIdMiddleware } from "./core/middleware/requestId";
import { createApiRateLimiter, createAuthRateLimiter } from "./core/middleware/rateLimit";
import { errorHandler, notFoundHandler } from "./core/middleware/errorHandler";
import { openApiSpec } from "./docs/openapi";

import authRoutes from "../routes/authRoutes";
import adminRoutes from "../routes/adminRoutes";
import teacherRoutes from "../routes/teacherRoutes";
import studentRoutes from "../routes/studentRoutes";
import authV2Routes from "./modules/auth/auth.routes";
import setupRoutes from "./modules/setup/setup.routes";
import collegeRoutes from "./modules/colleges/college.routes";
import auditRoutes from "./modules/audit/audit.routes";
import academicsRoutes from "./modules/academics/academics.routes";
import usersRoutes from "./modules/users/users.routes";
import timetableRoutes from "./modules/timetable/timetable.routes";
import attendanceRoutes from "./modules/attendance/attendance.routes";
import importsRoutes from "./modules/imports/imports.routes";
import notificationsRoutes from "./modules/notifications/notifications.routes";
import reportsRoutes from "./modules/reports/reports.routes";

function createCorsOptions(allowedOrigins: string[]): cors.CorsOptions {
  const allowSet = new Set(allowedOrigins);
  return {
    origin(origin, callback) {
      // Allow same-origin / server-to-server / curl requests with no Origin header
      if (!origin) return callback(null, true);
      if (allowSet.has(origin)) return callback(null, true);
      return callback(new Error("Origin not allowed by CORS"));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
    exposedHeaders: ["X-Request-Id", "Content-Disposition"],
  };
}

function buildFeatureRouter(authLimiter: express.RequestHandler, isV1 = true): express.Router {
  const router = express.Router();
  if (isV1) {
    // v2 single-college modular API (retaining internal collegeId scoping)
    router.use("/setup", setupRoutes);
    router.use("/auth/v2", authLimiter, authV2Routes);
    router.use("/colleges", collegeRoutes);
    router.use("/academics", academicsRoutes);
    router.use("/users", usersRoutes);
    router.use("/timetable", timetableRoutes);
    router.use("/attendance", attendanceRoutes);
    router.use("/imports", importsRoutes);
    router.use("/notifications", notificationsRoutes);
    router.use("/reports", reportsRoutes);
    router.use("/audit", auditRoutes);
  }
  router.use("/auth", authLimiter, authRoutes);
  router.use("/admin", adminRoutes);
  router.use("/teacher", teacherRoutes);
  router.use("/student", studentRoutes);
  return router;
}

export function createApp(env: Env): express.Express {
  const app = express();
  app.disable("x-powered-by");

  app.use(requestIdMiddleware);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as Request).id || "",
      customLogLevel: (_req, res, err) => {
        if (res.statusCode >= 500 || err) return "error";
        if (res.statusCode >= 400) return "warn";
        return "info";
      },
    })
  );

  app.use(
    helmet({
      contentSecurityPolicy: env.NODE_ENV === "production",
    }) as unknown as express.RequestHandler
  );

  const corsOptions = createCorsOptions(parseCorsOrigins(env.CLIENT_URL));
  app.use((req: Request, res: Response, next: NextFunction) => {
    cors(corsOptions)(req, res, (err) => {
      if (err) {
        return res.status(403).json({
          code: ERROR_CODES.FORBIDDEN,
          message: "CORS origin not allowed",
          requestId: req.id,
        });
      }
      next();
    });
  });

  app.use(express.json({ limit: "1mb" }) as unknown as express.RequestHandler);
  app.use(express.urlencoded({ extended: true, limit: "1mb" }) as unknown as express.RequestHandler);
  app.use(cookieParser());
  app.use(
    mongoSanitize({
      replaceWith: "_",
    })
  );

  const apiLimiter = createApiRateLimiter(env.RATE_LIMIT_MAX);
  const authLimiter = createAuthRateLimiter(env.AUTH_RATE_LIMIT_MAX);

  // Health & readiness probes (unauthenticated, un-rate-limited for orchestrators)
  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "attendance-api",
      version: "1.0.0",
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/ready", (_req, res) => {
    const dbReady = isDbReady();
    res.status(dbReady ? 200 : 503).json({
      status: dbReady ? "ready" : "not_ready",
      checks: {
        database: dbReady ? "up" : "down",
      },
      timestamp: new Date().toISOString(),
    });
  });

  // OpenAPI docs
  app.get("/api/v1/docs.json", (_req, res) => res.json(openApiSpec));
  app.use("/api/v1/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Primary versioned API
  app.use("/api/v1", apiLimiter, buildFeatureRouter(authLimiter, true));

  // Temporary legacy aliases (deprecated — removed by end of Phase 6)
  app.use(
    "/api",
    apiLimiter,
    (_req, res, next) => {
      res.setHeader("Deprecation", "true");
      res.setHeader("Sunset", "Phase-6");
      next();
    },
    buildFeatureRouter(authLimiter, false)
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
