import { ERROR_CODES, type ErrorCode } from "@attendance/shared";

export interface ErrorDetail {
  field?: string;
  message: string;
}

export class AppError extends Error {
  public readonly status: number;
  public readonly code: ErrorCode;
  public readonly details?: ErrorDetail[];

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    details?: ErrorDetail[]
  ) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

export const badRequest = (message: string, details?: ErrorDetail[]) =>
  new AppError(400, ERROR_CODES.BAD_REQUEST, message, details);

export const validationError = (message: string, details: ErrorDetail[]) =>
  new AppError(400, ERROR_CODES.VALIDATION_ERROR, message, details);

export const unauthorized = (message = "Not authorized") =>
  new AppError(401, ERROR_CODES.UNAUTHORIZED, message);

export const forbidden = (message = "Access denied") =>
  new AppError(403, ERROR_CODES.FORBIDDEN, message);

export const notFound = (message = "Resource not found") =>
  new AppError(404, ERROR_CODES.NOT_FOUND, message);

export const conflict = (message = "Resource already exists") =>
  new AppError(409, ERROR_CODES.CONFLICT, message);

export const tooManyRequests = (message = "Too many requests") =>
  new AppError(429, ERROR_CODES.RATE_LIMITED, message);
