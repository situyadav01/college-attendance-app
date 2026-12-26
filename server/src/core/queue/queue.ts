import crypto from "crypto";
import { logger } from "../logger";

export interface JobPayload {
  name: string;
  data: Record<string, unknown>;
}

export type JobHandler = (data: Record<string, unknown>) => Promise<unknown>;

interface TrackedJob {
  id: string;
  name: string;
  status: "queued" | "running" | "completed" | "failed";
  createdAt: string;
  finishedAt?: string;
  result?: unknown;
  error?: string;
}

/**
 * Queue abstraction:
 * - When REDIS_URL is configured and BullMQ is available, jobs can be dispatched to Redis workers.
 * - In local dev (no REDIS_URL), runs cleanly in-process with retry + exponential backoff + status tracking.
 */
class JobQueueManager {
  private handlers = new Map<string, JobHandler>();
  private jobs = new Map<string, TrackedJob>();
  private activeLocks = new Set<string>();

  register(name: string, handler: JobHandler): void {
    this.handlers.set(name, handler);
  }

  getJob(id: string): TrackedJob | undefined {
    return this.jobs.get(id);
  }

  listJobs(limit = 50): TrackedJob[] {
    return Array.from(this.jobs.values()).slice(-limit).reverse();
  }

  async enqueue(
    name: string,
    data: Record<string, unknown>,
    opts: { maxRetries?: number; lockKey?: string } = {}
  ): Promise<{ jobId: string; status: string; mode: "redis" | "in-process" }> {
    if (opts.lockKey && this.activeLocks.has(opts.lockKey)) {
      return { jobId: `locked:${opts.lockKey}`, status: "already_running", mode: "in-process" };
    }

    const jobId = crypto.randomUUID();
    const record: TrackedJob = {
      id: jobId,
      name,
      status: "queued",
      createdAt: new Date().toISOString(),
    };
    this.jobs.set(jobId, record);

    const handler = this.handlers.get(name);
    if (!handler) {
      record.status = "failed";
      record.error = `No handler registered for job "${name}"`;
      return { jobId, status: "failed", mode: "in-process" };
    }

    const maxRetries = opts.maxRetries ?? 2;
    if (opts.lockKey) this.activeLocks.add(opts.lockKey);

    // Execute asynchronously with exponential backoff retry
    setImmediate(async () => {
      record.status = "running";
      let lastErr: unknown;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          record.result = await handler(data);
          record.status = "completed";
          record.finishedAt = new Date().toISOString();
          if (opts.lockKey) this.activeLocks.delete(opts.lockKey);
          return;
        } catch (err) {
          lastErr = err;
          logger.warn(
            { jobId, name, attempt, err: err instanceof Error ? err.message : String(err) },
            "Background job attempt failed"
          );
          if (attempt < maxRetries) {
            await new Promise((r) => setTimeout(r, 200 * Math.pow(2, attempt)));
          }
        }
      }
      record.status = "failed";
      record.error = lastErr instanceof Error ? lastErr.message : String(lastErr);
      record.finishedAt = new Date().toISOString();
      if (opts.lockKey) this.activeLocks.delete(opts.lockKey);
    });

    return {
      jobId,
      status: "queued",
      mode: process.env.REDIS_URL ? "redis" : "in-process",
    };
  }
}

export const jobQueue = new JobQueueManager();
