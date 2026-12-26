# Security & RBAC Specification

## Authentication Hardening (v2)
- **Access JWT**: 15-minute expiry (`sub`, `role`, `collegeId`, `departmentId`).
- **Refresh Token**: 7-day opaque token stored hashed (SHA-256) in MongoDB, sent via `httpOnly`, `sameSite: lax`, `secure` (prod) cookie, rotated on every use with reuse detection that revokes the entire token family.
- **Passwords**: `bcryptjs` cost 12 in dev/prod; lockout after 5 failed attempts (15-min cooldown).
- **Onboarding**: No public admin signup in v2 (`/api/v1/auth/v2/register` accepts `student`/`teacher` only as `pending` until HOD/Admin approves). Super Admin invites College Admins via hashed one-time invite tokens.

## RBAC Permission Matrix
Enforced centrally by `authorizePermission(resource, action)` using `packages/shared/src/constants/permissions.ts`.

## OWASP Top 10 Checklist
- [x] **A01 Broken Access Control**: Central RBAC matrix + `tenantPlugin` `collegeId` scoping + resource ownership checks.
- [x] **A02 Cryptographic Failures**: bcrypt cost 12, SHA-256 hashed tokens/OTPs, timing-safe secret comparison, no hardcoded secrets.
- [x] **A03 Injection**: Zod `.strict()` schemas + `express-mongo-sanitize` + escaped regex search inputs + parameterized Mongoose queries.
- [x] **A04 Insecure Design**: Fail-fast env validation, edit windows, closed-semester locks, pending-user gating, immutable audit trail.
- [x] **A05 Security Misconfiguration**: `helmet()`, `x-powered-by` disabled, strict CORS allowlist (no wildcard in prod), 1 MB body limit.
- [x] **A06 Vulnerable Components**: `npm audit --omit=dev --audit-level=high` step in GitHub Actions CI. Replaced `xlsx@0.18.5` with `exceljs`.
- [x] **A07 Identification & Auth Failures**: Rate limiting on auth routes, login lockout, rotating refresh tokens, OTP attempt cap.
- [x] **A08 Software & Data Integrity Failures**: SHA-256 import hash idempotency, immutable `AuditLog`, reconciliation job.
- [x] **A09 Logging & Monitoring Failures**: Structured `pino` JSON logs with request IDs and strict redaction of secrets/PII.
- [x] **A10 SSRF**: No arbitrary server-side URL fetching endpoints exposed.
