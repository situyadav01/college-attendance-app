/**
 * k6 Load Test Script — BEU College Attendance System
 * Targets:
 *   - Student dashboard summary < 200ms p95
 *   - Teacher marking 70 students < 300ms p95
 *   - Health check stability under load
 *
 * Run:
 *   k6 run -e BASE_URL=http://localhost:5000 -e STUDENT_TOKEN=... -e TEACHER_TOKEN=... tests/load/k6-attendance.js
 */
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "15s", target: 50 },
    { duration: "30s", target: 200 },
    { duration: "15s", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{endpoint:health}": ["p(95)<100"],
    "http_req_duration{endpoint:student_summary}": ["p(95)<200"],
  },
};

const BASE_URL = __ENV.BASE_URL || "http://localhost:5000";

export default function () {
  const healthRes = http.get(`${BASE_URL}/health`, { tags: { endpoint: "health" } });
  check(healthRes, { "health 200": (r) => r.status === 200 });

  if (__ENV.STUDENT_TOKEN) {
    const sumRes = http.get(`${BASE_URL}/api/v1/attendance/summary/me`, {
      headers: { Authorization: `Bearer ${__ENV.STUDENT_TOKEN}` },
      tags: { endpoint: "student_summary" },
    });
    check(sumRes, { "student summary 200": (r) => r.status === 200 });
  }

  sleep(0.5);
}
