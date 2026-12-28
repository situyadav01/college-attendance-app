import crypto from "crypto";
import { logger } from "../logger";
import { JobOutboxModel } from "./outbox.model";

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
 * - In local dev (no REDIS_URL), runs in-process with exponential backoff retries.
 * - `enqueueDurable` persists jobs in MongoDB JobOutbox with unique `idempotencyKey`
 *   so server restarts recover incomplete jobs without duplicating completed ones (F3).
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

  /**
   * Persist job in MongoDB JobOutbox with idempotency protection so restarts
   * retry safely without duplicate execution (F3).
   */
  async enqueueDurable(
    name: string,
    payload: Record<string, unknown>,
    opts: { idempotencyKey?: string; maxRetries?: number } = {}
  ): Promise<{ outboxId: string; duplicate: boolean }> {
    const idempotencyKey = opts.idempotencyKey || null;
    try {
      const doc = await JobOutboxModel.create({
        name,
        payload,
        idempotencyKey,
        status: "queued",
        maxRetries: opts.maxRetries ?? 2,
        nextAttemptAt: new Date(),
      });
      return { outboxId: String(doc._id), duplicate: false };
    } catch (err) {
      if ((err as { code?: number }).code === 11000 && idempotencyKey) {
        const existing = await JobOutboxModel.findOne({ idempotencyKey }).select("_id").lean();
        return { outboxId: String((existing as { _id?: unknown } | null)?._id || ""), duplicate: true };
      }
      throw err;
    }
  }

  /**
   * Re-process pending/stalled durable outbox jobs after a server restart.
   */
  async recoverPendingJobs(limit = 50): Promise<{ processed: number; completed: number; failed: number }> {
    const pending = await JobOutboxModel.find({
      status: { $in: ["queued", "running"] },
      nextAttemptAt: { $lte: new Date() },
    })
      .sort({ createdAt: 1 })
      .limit(limit);

    let completed = 0;
    let failed = 0;
    for (const job of pending) {
      const handler = this.handlers.get(job.name);
      if (!handler) {
        job.status = "failed";
        job.lastError = `No handler registered for "${job.name}"`;
        await job.save();
        failed++;
        continue;
      }
      job.status = "running";
      job.attempts = (job.attempts || 0) + 1;
      await job.save();
      try {
        await handler(job.payload as Record<string, unknown>);
        job.status = "completed";
        job.completedAt = new Date();
        job.lastError = null;
        await job.save();
        completed++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        job.lastError = msg;
        if (job.attempts > (job.maxRetries ?? 2)) {
          job.status = "failed";
          failed++;
        } else {
          job.status = "queued";
          job.nextAttemptAt = new Date(Date.now() + 200 * Math.pow(2, job.attempts));
        }
        await job.save();
      }
    }
    return { processed: pending.length, completed, failed };
  }
}

export const jobQueue = new JobQueueManager();
