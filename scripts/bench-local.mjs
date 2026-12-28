/**
 * Local Node HTTP Latency Benchmark (runs without external k6 CLI).
 * Measures real p50 / p95 / max latency against http://localhost:5000.
 */
const BASE_URL = process.env.BASE_URL || "http://localhost:5000";
const TOTAL = Number(process.env.BENCH_REQUESTS || 100);
const CONCURRENCY = Number(process.env.BENCH_CONCURRENCY || 20);

function pct(arr, p) {
  const sorted = [...arr].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] * 100) / 100;
}

async function bench(name, path) {
  const times = [];
  let errors = 0;
  let next = 0;
  const worker = async () => {
    while (next < TOTAL) {
      next++;
      const t0 = performance.now();
      try {
        const res = await fetch(`${BASE_URL}${path}`);
        if (!res.ok) errors++;
        await res.arrayBuffer();
      } catch {
        errors++;
      }
      times.push(performance.now() - t0);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(
    JSON.stringify({
      endpoint: name,
      requests: TOTAL,
      concurrency: CONCURRENCY,
      errors,
      p50Ms: pct(times, 50),
      p95Ms: pct(times, 95),
      maxMs: Math.round(Math.max(...times) * 100) / 100,
    })
  );
}

await bench("health", "/health");
await bench("ready", "/ready");
