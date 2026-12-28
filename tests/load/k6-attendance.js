/**
 * k6 Load Test Script — College Attendance System (F7 / OPS-05)
 * Targets:
 *   - Student dashboard summary < 200ms p95
 *   - Teacher marking 70 students < 300ms p95
 *   - Large 120-student class marking < 400ms p95
 *   - 500 concurrent teachers scenario
 *
 * Run:
 *   k6 run -e BASE_URL=http://localhost:5000 -e STUDENT_TOKEN=... -e TEACHER_TOKEN=... -e OFFERING_ID=... -e STUDENT_IDS=id1,id2,... tests/load/k6-attendance.js
 */
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  scenarios: {
    student_dashboard: {
      executor: "ramping-vus",
      startVUs: 10,
      stages: [
        { duration: "15s", target: 50 },
        { duration: "30s", target: 200 },
        { duration: "15s", target: 0 },
      ],
      exec: "studentFlow",
    },
    concurrent_teachers_500: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "20s", target: 100 },
        { duration: "30s", target: 500 },
        { duration: "15s", target: 0 },
      ],
      exec: "teacherFlow",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{endpoint:health}": ["p(95)<100"],
    "http_req_duration{endpoint:student_summary}": ["p(95)<200"],
    "http_req_duration{endpoint:mark_70}": ["p(95)<300"],
    "http_req_duration{endpoint:mark_120}": ["p(95)<400"],
  },
};

const BASE_URL = __ENV.BASE_URL || "http://localhost:5000";
const STUDENT_IDS = (__ENV.STUDENT_IDS || "").split(",").filter(Boolean);

export function studentFlow() {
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

export function teacherFlow() {
  if (!__ENV.TEACHER_TOKEN || !__ENV.OFFERING_ID || STUDENT_IDS.length === 0) {
    const res = http.get(`${BASE_URL}/ready`, { tags: { endpoint: "health" } });
    check(res, { "ready 200": (r) => r.status === 200 });
    sleep(0.5);
    return;
  }

  const size = __VU % 5 === 0 ? 120 : 70;
  const records = Array.from({ length: size }, (_, i) => ({
    studentId: STUDENT_IDS[i % STUDENT_IDS.length],
    status: i % 8 === 0 ? "absent" : "present",
  }));

  const res = http.post(
    `${BASE_URL}/api/v1/attendance/sessions`,
    JSON.stringify({
      offeringId: __ENV.OFFERING_ID,
      date: __ENV.TEST_DATE || "2026-12-27",
      period: ((__VU + __ITER) % 8) + 1,
      records,
    }),
    {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${__ENV.TEACHER_TOKEN}`,
      },
      tags: { endpoint: size === 120 ? "mark_120" : "mark_70" },
    }
  );
  check(res, { "mark ok or conflict": (r) => r.status === 200 || r.status === 201 || r.status === 409 });
  sleep(0.5);
}
