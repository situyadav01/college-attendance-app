# Security & RBAC Specification

## Authentication (v2)
- **Access JWT**: 15-minute expiry stored strictly in memory (`sub`, `role`, `collegeId`, `departmentId`).
- **Refresh Token**: 7-day opaque token stored hashed (SHA-256) in MongoDB, sent via `httpOnly`, `sameSite: lax`, `secure` (prod) cookie (`attendance_refresh`), rotated on every use with reuse detection.
- **Passwords**: `bcryptjs` cost 12; lockout after 5 failed attempts (15-min cooldown).
- **Onboarding**:
  - One-time first-run `/api/v1/setup` requires `SETUP_TOKEN` from `.env`, rate-limited, atomic singleton creation, permanently returns `404` after setup.
  - College Admin creates additional College Admins, HODs, and Teachers via `POST /api/v1/users`.
  - Public `/api/v1/auth/v2/register` creates `student`/`teacher` accounts with status `pending` until HOD/Admin approves.
  - Emergency College Admin password reset is CLI-only (`npm run admin:reset-password -- --email <email>`).

## RBAC Permission Matrix (4 Roles)
Enforced centrally by `authorizePermission(resource, action)` using `packages/shared/src/constants/permissions.ts`:
- **`college_admin`**: full college settings, `subject_master`, users, approvals, reports, audit logs.
- **`hod`**: department-scoped approvals (pending users, corrections, extra classes, leaves), academics, offerings, timetable, reports, audit logs.
- **`teacher`**: own offerings attendance marking, own class correction reviews, own timetable & reports.
- **`student`**: own summary/history, correction & leave requests, notifications, own timetable.

## OWASP Top 10 Checklist
- [x] **A01 Broken Access Control**: Central RBAC matrix + internal `collegeId` scoping + department/offering ownership checks.
- [x] **A02 Cryptographic Failures**: bcrypt cost 12, SHA-256 hashed tokens/OTPs, timing-safe secret checks.
- [x] **A03 Injection**: Zod `.strict()` schemas + `express-mongo-sanitize` + escaped regex search inputs.
- [x] **A04 Insecure Design**: Fail-fast env validation, singleton setup lock, edit windows, closed-semester locks, immutable `AuditLog`.
- [x] **A05 Security Misconfiguration**: `helmet()`, `x-powered-by` disabled, strict CORS allowlist, 1 MB body limit.
- [x] **A06 Vulnerable Components**: `npm audit --omit=dev --audit-level=high` in CI; replaced `xlsx@0.18.5` with `exceljs`.
- [x] **A07 Identification & Auth Failures**: Rate limiting on credential endpoints, login lockout, rotating refresh tokens, OTP attempt cap.
- [x] **A08 Software & Data Integrity Failures**: SHA-256 import idempotency, immutable `AuditLog`, reconciliation job.
- [x] **A09 Logging & Monitoring Failures**: Structured `pino` JSON logs with request IDs and secret/PII redaction.
- [x] **A10 SSRF**: No arbitrary server-side URL fetching endpoints exposed.

## Roadmap
Multi-college mode (central Super Admin + multiple colleges) is a possible future feature and is **NOT implemented**.
