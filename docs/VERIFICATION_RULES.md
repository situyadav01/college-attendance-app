# Verification & Integrity Rules

| Rule | Enforcement Location | Reason | Covered By Test |
|---|---|---|---|
| Env vars validated at startup (fail fast) | `server/src/core/env.ts` | Prevent insecure/broken boot (`ADMIN_SECRET`, `JWT_SECRET`) | `phase1.test.ts` |
| Constant-time secret check (no `undefined === undefined` bypass) | `server/controllers/authController.js` | Prevent unauthorized admin signup | `phase1.test.ts` |
| Strict Zod validation (reject unknown fields) | `packages/shared/src/schemas/*` + `validate.ts` | Prevent mass assignment & malformed data | `phase1.test.ts` |
| Tenant isolation (`collegeId` from ALS only) | `server/src/core/plugins/tenantPlugin.ts` | College A can never read/write College B | `phase2.test.ts` |
| Immutable `AuditLog` with recursive PII/secret redaction | `server/src/modules/audit/*` | Tamper-evident history without leaking secrets | `phase2.test.ts` |
| No future attendance dates | `attendance.service.ts` (`assertAttendanceDateRules`) | Prevent pre-marking classes | `phase4.test.ts` |
| No attendance on holidays | `attendance.service.ts` (`CalendarEventModel`) | Respect college calendar | `phase4.test.ts` |
| Closed session/semester locked | `attendance.service.ts` | Protect finalized semester records | `phase4.test.ts` |
| Edit window (default 3 days, configurable per college) | `attendance.service.ts` | Require HOD approval via correction request after window | `phase4.test.ts` |
| Teacher ownership & enrolled-only students | `attendance.service.ts` | Prevent marking wrong class or non-enrolled student | `attendance.service.ts` |
| Teacher timetable double-booking prevention | `TimetableSlot` unique index + `timetable.routes.ts` | Same teacher cannot be in 2 classes at once | Schema + route check |
| Soft-delete only for attendance & users | `attendance.routes.ts`, `users.routes.ts` | Preserve auditability & history | Route guards |
| Import SHA-256 idempotency + rollback | `imports.routes.ts` | Safe re-uploads & reversible imports | `ImportBatch` |
| Nightly summary reconciliation | `reconcileCollegeSummaries()` | Guarantee stored % equals raw sessions | `attendance.service.ts` |
| Background job retry + concurrency lock | `core/queue/queue.ts` | Prevent duplicate blasts & transient errors | `phase5.test.ts` |
