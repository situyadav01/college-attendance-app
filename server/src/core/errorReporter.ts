import { logger } from "./logger";

export interface ErrorReportMeta {
  requestId?: string;
  status: number;
  userId?: unknown;
}

export type ErrorReporterFn = (err: Error, meta: ErrorReportMeta) => void | Promise<void>;

let activeReporter: ErrorReporterFn | null = null;

/**
 * Registers an external error-tracking adapter (e.g. @sentry/node when SENTRY_DSN is set).
 * Keeps core runtime zero-dependency when error tracking is disabled.
 */
export function registerErrorReporter(fn: ErrorReporterFn | null): void {
  activeReporter = fn;
}

export function reportError(err: Error, meta: ErrorReportMeta): void {
  if (!activeReporter) {
    if (process.env.SENTRY_DSN) {
      logger.warn({ requestId: meta.requestId }, "SENTRY_DSN is set but no error reporter adapter is registered");
    }
    return;
  }
  try {
    void Promise.resolve(activeReporter(err, meta)).catch(() => {});
  } catch {
    // Error tracking must never crash the request error handler
  }
}
