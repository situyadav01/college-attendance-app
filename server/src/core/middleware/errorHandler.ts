import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { ERROR_CODES } from "@attendance/shared";
import { AppError } from "../errors";
import { reportError } from "../errorReporter";
import { logger } from "../logger";

interface MongoLikeError extends Error {
  code?: number | string;
  status?: number;
  type?: string;
  errors?: Record<string, { path?: string; message: string }>;
  keyPattern?: Record<string, unknown>;
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    code: ERROR_CODES.NOT_FOUND,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
    requestId: req.id,
  });
}

export function errorHandler(
  err: MongoLikeError,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = req.id;

  if (err instanceof AppError) {
    res.status(err.status).json({
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
      requestId,
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: "Validation failed",
      details: err.issues.map((i) => ({
        field: i.path.join(".") || undefined,
        message: i.message,
      })),
      requestId,
    });
    return;
  }

  if (err.type === "entity.parse.failed") {
    res.status(400).json({
      code: ERROR_CODES.BAD_REQUEST,
      message: "Malformed JSON request body",
      requestId,
    });
    return;
  }

  if (err.type === "entity.too.large" || err.code === "LIMIT_FILE_SIZE") {
    res.status(413).json({
      code: ERROR_CODES.PAYLOAD_TOO_LARGE,
      message: "Request or uploaded file is too large",
      requestId,
    });
    return;
  }

  if (err.code === 11000) {
    const field = err.keyPattern ? Object.keys(err.keyPattern).join(", ") : undefined;
    res.status(409).json({
      code: ERROR_CODES.CONFLICT,
      message: "Already exists (duplicate email / roll no / entry)",
      ...(field ? { details: [{ field, message: "Duplicate value" }] } : {}),
      requestId,
    });
    return;
  }

  if (err.name === "ValidationError" && err.errors) {
    const details = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    res.status(400).json({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: details.map((d) => d.message).join(", "),
      details,
      requestId,
    });
    return;
  }

  if (err.name === "CastError") {
    res.status(400).json({
      code: ERROR_CODES.BAD_REQUEST,
      message: "Invalid identifier or value format",
      requestId,
    });
    return;
  }

  const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
  logger.error(
    {
      requestId,
      errName: err.name,
      errMessage: err.message,
      status,
      userId: req.user?._id,
    },
    "Unhandled request error"
  );

  if (status >= 500) {
    reportError(err, { requestId, status, userId: req.user?._id });
  }

  res.status(status).json({
    code: status >= 500 ? ERROR_CODES.INTERNAL_ERROR : ERROR_CODES.BAD_REQUEST,
    message:
      status >= 500 && process.env.NODE_ENV === "production"
        ? "Internal server error"
        : err.message || "Server error",
    requestId,
  });
}
