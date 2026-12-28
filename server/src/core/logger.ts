import pino from "pino";

export const REDACT_PATHS = [
  "password",
  "currentPassword",
  "newPassword",
  "tempPassword",
  "token",
  "resetToken",
  "setupToken",
  "otp",
  "activationCode",
  "totpCode",
  "totpSecret",
  "totpSecretEncrypted",
  "totpPendingSecretEncrypted",
  "adminKey",
  "teacherCode",
  "email",
  "rollNo",
  "smtpPass",
  "req.headers.authorization",
  "req.headers.cookie",
  "req.body.password",
  "req.body.currentPassword",
  "req.body.newPassword",
  "req.body.token",
  "req.body.resetToken",
  "req.body.setupToken",
  "req.body.otp",
  "req.body.activationCode",
  "req.body.totpCode",
  "req.body.totpSecret",
  "req.body.adminKey",
  "req.body.teacherCode",
  "req.body.email",
  "req.body.rollNo",
  "req.query.token",
  "req.query.otp",
  'res.headers["set-cookie"]',
];

export function createLogger(level: string = process.env.LOG_LEVEL || "info") {
  return pino({
    level: process.env.NODE_ENV === "test" ? "silent" : level,
    redact: {
      paths: REDACT_PATHS,
      censor: "[REDACTED]",
    },
    base: {
      service: "attendance-api",
      env: process.env.NODE_ENV || "development",
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

export const logger = createLogger();
