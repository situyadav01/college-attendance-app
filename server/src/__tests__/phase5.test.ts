import { jobQueue } from "../core/queue/queue";

describe("Phase 5 — Background Job Queue (in-process dev fallback)", () => {
  it("retries failing jobs with backoff and eventually completes", async () => {
    let attempts = 0;
    jobQueue.register("flaky-task", async () => {
      attempts++;
      if (attempts < 2) throw new Error("Temporary failure");
      return { ok: true };
    });

    const enq = await jobQueue.enqueue("flaky-task", {}, { maxRetries: 2 });
    expect(enq.status).toBe("queued");

    await new Promise((r) => setTimeout(r, 450));
    const job = jobQueue.getJob(enq.jobId);
    expect(job?.status).toBe("completed");
    expect(attempts).toBe(2);
    expect(job?.result).toEqual({ ok: true });
  });

  it("prevents concurrent execution when lockKey is already active", async () => {
    jobQueue.register("slow-locked-task", async () => {
      await new Promise((r) => setTimeout(r, 150));
      return "done";
    });

    const first = await jobQueue.enqueue("slow-locked-task", {}, { lockKey: "monthly-report" });
    const second = await jobQueue.enqueue("slow-locked-task", {}, { lockKey: "monthly-report" });
    expect(first.status).toBe("queued");
    expect(second.status).toBe("already_running");

    await new Promise((r) => setTimeout(r, 250));
  });
});
