# Security Audit Report (Task S1)

- **Date:** 2026-12-27
- **Scope:** Full-stack read-only audit of `server/` (v2 modular API + legacy MVP routes), `client/`, `packages/shared/`, Dockerfiles, `docker-compose.yml`, and `.github/workflows/ci.yml`.
- **Backup created:** `c:\Users\hp\Desktop\attendance-backup-before-S1` (source files unchanged).
- **Mode:** Report only — **no code changes applied**.

---

## 1. Summary Scorecard

| Area | Status | Summary |
|---|---|---|
| **A. Authentication & Sessions** | **Weak** | Strong v2 foundation (in-memory 15m JWT, rotating httpOnly refresh cookie with reuse detection, bcrypt cost 12, atomic `/setup`). Undermined by still-mounted legacy `/auth/signup` + 7d JWT, predictable roll-no passwords in imports/admin reset, weak `min(6)` password policy, email enumeration on `/register`, missing OTP resend cooldown, missing `type: "access"` claim check, no CSRF Origin check on cookie routes, no idle timeout / "sign out all devices", no 2FA. |
| **B. Authorization & Scoping** | **Weak** | Centralized `PERMISSION_MATRIX` + `tenantPlugin` work well on v2 core, but several IDOR/scope gaps remain: HOD missing-`departmentId` fallback bypasses dept scoping, `POST /academics/batches/:id/rollover` lacks HOD dept check, `GET /attendance/summary/offering/:offeringId` lacks ownership check, `POST /attendance/corrections` does not check student membership in the session, `GET /reports/*` lacks HOD dept scoping, and legacy `/admin/*` allows hard-deletes and modifying `college_admin` accounts (checks only `"admin"`). |
| **C. Input, Files & Data Handling** | **Weak** | Zod `.strict()` + `mongoSanitize` + `exceljs` + central error handler are good, **but** legacy routes skip Zod, `multer` on legacy `/admin/students/bulk` has no `fileFilter`, v2 `/imports/preview` lacks magic-byte/column-limit checks, CSV/Excel exports lack formula-injection neutralization (`= + - @`), email HTML in `monthlyReport.js` interpolates unescaped user strings, and logger redaction omits `otp`/`resetToken`/`setupToken`. |
| **D. Web & Transport** | **Weak** | Exact CORS allowlist, `x-powered-by` disabled, `helmet` enabled, no `localStorage` tokens, zero `dangerouslySetInnerHTML`, Vite source maps off by default. **Gaps:** no `trust proxy` (breaks real-IP rate limits behind proxies), Swagger `/api/v1/docs` exposed unauthenticated in production, default Helmet CSP (needs tightened policy + inline script hash/externalization in `client/index.html`). |
| **E. Data, Infra & Operations** | **Weak** | Zero tracked `.env` or real secrets; append-only `AuditLog` model blocks update/delete via Mongoose hooks; server container runs as non-root `USER node`. **Gaps:** **10 production `npm audit` vulnerabilities (2 Critical, 5 High, 3 Moderate)** and CI ignores failures (`continue-on-error: true`); failed logins, exports, and announcements are not audited; Docker `mongo`/`redis` exposed without auth; floating image tags + `npm install` + devDeps copied into runner; `client/Dockerfile` runs nginx as root; no privacy notice on `/login`. |
| **F. Abuse & Availability** | **Weak** | Global + auth IP rate limiters and 1–5 MB upload limits exist. **Gaps:** no dedicated rate limit on exports/reports/imports/emails/announcements, no per-account rate limit on login/OTP/forgot-password, unbounded queries on legacy lists and `/timetable/slots`, in-process `monthlyReport` / no daily email quota. |

### Findings Count by Severity

| Critical | High | Medium | Low | Total |
|---|---|---|---|---|
| **5** | **13** | **14** | **5** | **37** |

---

## 2. What Is Already Done Well

- **Access token storage:** Access JWT lives strictly in memory (`client/src/api/axios.js:3-4`), never in `localStorage`. Verified by Playwright (`tests/e2e/auth-and-isolation.spec.ts:17`).
- **Rotating refresh tokens with reuse detection:** SHA-256 hashed storage, unique `familyId`, family-wide revocation on reuse, httpOnly cookie scoped to `/api/v1/auth`, full revocation on logout and password reset (`server/src/modules/auth/auth.routes.ts:52-60,134-199,393`).
- **Password hashing:** `bcryptjs` cost **12** in dev/prod (`server/models/User.js:52-56`).
- **Timing-safe token compare on setup & legacy secret checks:** `safeEqual` uses `crypto.timingSafeEqual` (`server/src/core/utils/crypto.ts:16-23`, `server/src/modules/setup/setup.routes.ts:49`).
- **Atomic first-run setup lock:** `College.singletonKey` unique index + rollback on admin creation failure + permanent `404` once a college exists (`server/src/modules/setup/setup.routes.ts:43-124`).
- **Append-only `AuditLog` schema:** Mongoose pre-hooks block `updateOne`, `updateMany`, `findOneAndUpdate`, `deleteOne`, `deleteMany`, and `findOneAndDelete`, and no update/delete HTTP route exists (`server/src/modules/audit/audit.model.ts:41-52`).
- **Centralized RBAC & validation on v2 modules:** `PERMISSION_MATRIX` + `authorizePermission` (`packages/shared/src/constants/permissions.ts`, `server/src/core/middleware/rbac.ts`), Zod `.strict()` middleware (`server/src/core/middleware/validate.ts`), central error handler with `requestId` (`server/src/core/middleware/errorHandler.ts`).
- **NoSQL-injection & basic hardening:** `express-mongo-sanitize`, `helmet`, `x-powered-by` disabled, exact CORS allowlist, `1mb` JSON/urlencoded body limit, strict `env.ts` validation (`JWT_SECRET >= 32` chars and no wildcard CORS in production).
- **Clean secret hygiene & frontend XSS baseline:** Only `.env.example` files tracked in Git; zero `dangerouslySetInnerHTML`, `eval`, or `new Function` hits; `exceljs` already replaced vulnerable `xlsx@0.18.5`.
- **Server container runs as non-root:** `USER node` in `server/Dockerfile:29`.
- **Pino log redaction baseline:** Redacts passwords, headers, cookies, email, rollNo, and `set-cookie` (`server/src/core/logger.ts:3-23`).

---

## 3. Detailed Findings

Effort scale: **S** (< 2 hours), **M** (0.5–1.5 days), **L** (2+ days).

| ID | Severity | Area | File & Line | What Is Wrong | Potential Abuse Impact | Recommended Fix | Effort |
|---|---|---|---|---|---|---|---|
| **S1-01** | **Critical** | A / B | `server/src/app.ts:65,153-162`; `server/controllers/authController.js:22-72` | Legacy `/api/v1/auth/*` and `/api/auth/*` endpoints remain active. Legacy `/signup` bypasses approval + OTP, creates active accounts with 7-day non-revocable JWTs, and allows teacher signup with **no code** if `TEACHER_CODE` is empty (`authController.js:38`). Legacy `/login` has no lockout. | Anyone can register an active teacher/student account without approval, bypass lockout via brute force, or hold 7-day unrevocable tokens even after password change. | Remove or disable legacy `/auth/signup` and `/auth/login` (and `/api/*` aliases) behind an explicit off-by-default flag, routing all clients to `/api/v1/auth/v2/*`. | M |
| **S1-02** | **Critical** | A / C | `server/src/modules/imports/imports.routes.ts:227`; `server/controllers/adminController.js:81,191,231-235` | Default/reset passwords fall back to **predictable roll number** (`row.rollNo`) or hardcoded `"ChangeMe123"`. Legacy import/create/reset do not set `mustChangePassword: true` or require OTP claim. | Any classmate or attacker who knows a student's roll number (often sequential like `25CSE001`) can log into their account before they change it. | Generate cryptographically random temporary passwords (or invite/claim OTP tokens with no password until claimed) and always enforce `mustChangePassword: true` and email verification. | M |
| **S1-03** | **Critical** | B | `server/controllers/adminController.js:211-280,315-323` | Legacy `/admin/users/:id` (`PUT`/`DELETE`/`reset-password`) checks `user.role === "admin"` (misses `"college_admin"`), skips Zod validation, and **hard-deletes** users, subjects, timetables, and **all attendance records** (`Attendance.deleteMany`, `user.deleteOne`). Legacy `bulk-update`/`bulk-delete` accept unbounded `ids` arrays with no `collegeId` scope. | Compromised or careless admin call can permanently destroy attendance history, bypass audit logs, or overwrite a `college_admin` password/account. | Deprecate legacy `/admin/*` destructive routes in favour of soft-delete v2 routes; protect both `admin` and `college_admin`; enforce `collegeId` + Zod + max array length + AuditLog. | M |
| **S1-04** | **Critical** | E | `package-lock.json` (`npm audit --omit=dev`); `.github/workflows/ci.yml:44-45` | Production dependencies contain **10 known vulnerabilities (2 Critical: `mongodb`, `mongoose`; 5 High: `exceljs`, `nodemailer`, `react-router`, `unzipper`, `zod`; 3 Moderate: `node-cron`, `react-router-dom`, `uuid`)**. CI runs audit with `continue-on-error: true`. | Known parser/driver/router vulnerabilities remain shippable and CI stays green despite critical advisories. | Run `npm audit` review, upgrade affected packages cleanly, re-test thoroughly, and remove `continue-on-error: true` for `--audit-level=high`. | M |
| **S1-05** | **Critical** | C | `server/src/core/utils/excel.ts:71-104`; `server/src/modules/imports/imports.routes.ts:34,63-67,180-191`; `server/controllers/adminController.js:116-123,372-383` | CSV and Excel exports write user-controlled fields (`name`, `message`, etc.) directly with **no formula-injection neutralization** (cells starting with `=`, `+`, `-`, `@`, `\t`, `\r`). | An attacker putting a formula inside a student name or uploaded error field can execute spreadsheet formulas when an admin/HOD opens exported `.xlsx`/`.csv` in Excel or LibreOffice. | Prefix exported string cells matching `/^[=+\-@\t\r]/` with `'` (apostrophe) inside shared CSV/Excel helpers and add unit tests. | S |
| **S1-06** | **High** | B | `server/src/modules/academics/academics.routes.ts:154-194` | `POST /academics/batches/:id/rollover` allows `hod` role with **no check** that `batch.departmentId === ctx.departmentId`. | An HOD from ECE can promote, graduate, or detain students in CSE's batch. | Enforce `batch.departmentId` matches `ctx.departmentId` for HOD (fail closed if `departmentId` missing). | S |
| **S1-07** | **High** | B | `server/src/modules/attendance/attendance.routes.ts:390-401`; `server/src/modules/academics/academics.routes.ts:294-300` | `GET /attendance/summary/offering/:offeringId` and `GET /academics/offerings/:id/enrollments` only check permission (`read`) — **no ownership/scope check**. `student` and `teacher` both hold `read` in `PERMISSION_MATRIX`. | Any authenticated student or teacher who guesses/obtains another class's `offeringId` can read its full student list, emails, roll numbers, and attendance percentages. | Verify teacher owns the offering, HOD's department owns it, and restrict students from listing classmates' summaries/enrollments. | S |
| **S1-08** | **High** | B | `server/src/modules/attendance/attendance.routes.ts:448-476` | `POST /attendance/corrections` checks that `sessionId` exists, **not** that a student appears in `session.records` or that a teacher owns the offering. | A student can spam correction requests against other classes' sessions, polluting HOD/teacher approval queues (and modifying attendance if blindly approved). | Verify student is enrolled / present in `session.records`, and teacher is assigned to `session.offeringId`; reject otherwise with `403`. | S |
| **S1-09** | **High** | B | `server/src/modules/users/users.routes.ts:34,113,127,161`; `server/src/modules/attendance/attendance.routes.ts:108,266,496,629`; `server/src/modules/reports/reports.routes.ts:15-106` | HOD department scoping checks `if (ctx.role === "hod" && ctx.departmentId)`. If an HOD lacks `departmentId`, the filter is skipped. Additionally, `reports.routes.ts` (`/overview`, `/low-attendance`, `/compliance`) applies **no HOD department filter at all**. | An HOD can view college-wide attendance analytics, compliance, and low-attendance student lists (and any misconfigured HOD without `departmentId` gets full college scope). | Fail closed (`403` or empty set) if `role === "hod"` and `!ctx.departmentId`; scope all `/reports/*` queries to the HOD's department offerings/students. | S |
| **S1-10** | **High** | B / F | `server/controllers/teacherController.js:60-85` | Legacy `POST /teacher/attendance` has **no future-date block, no holiday check, no edit-window check, and no AuditLog**. | A teacher (or compromised teacher account) can silently overwrite past semester records or mark attendance for future dates with zero audit trail. | Route teachers to v2 `POST /attendance/sessions` (which enforces all rules and audits), or add the same guards + AuditLog to the legacy handler until removed. | M |
| **S1-11** | **High** | D / F | `server/src/app.ts:71-120` | **No `trust proxy` setting** is configured on Express. | Behind Render/Railway/Nginx/Cloudflare, `req.ip` is always the reverse proxy's IP — rate limiting either throttles the **entire college together** or lets attackers bypass per-IP tracking, and AuditLog records the proxy IP. | Set `app.set("trust proxy", env.TRUST_PROXY)` (e.g. `1` in single-proxy cloud deployments, configurable via env). | S |
| **S1-12** | **High** | A | `server/src/modules/auth/auth.routes.ts:340-361` | `POST /auth/v2/resend-otp` has **no resend cooldown**, does not invalidate prior unused OTPs, and `verify-otp` uses `!==` instead of `safeEqual` (`auth.routes.ts:304`). `forgot-password` does not invalidate prior reset tokens or enforce per-account cooldown. | Spam/email-bombing of a victim's inbox, multiple active OTPs increasing guess window, and minor timing discrepancy in OTP hash compare. | Invalidate prior unused tokens on resend/reset, enforce 60s per-email cooldown + daily cap, and use `safeEqual` for OTP hash comparison. | S |
| **S1-13** | **High** | A | `server/src/modules/auth/auth.routes.ts:241-242`; `server/src/modules/auth/auth.routes.ts:80-95` | `POST /auth/v2/register` returns `409 "Email already registered"` (**account enumeration**). Login lockout returns a distinct message revealing valid locked accounts (`auth.routes.ts:78`), and there is **no per-account rate limit** beyond the 5-attempt lockout. | Attackers can enumerate which emails belong to the college before targeting them with phishing or credential stuffing. | Return generic messages on `/register` (matching `/claim` and `/forgot-password`), add per-email + per-IP rate limiting, and audit every failed login. | S |
| **S1-14** | **High** | C | `server/routes/adminRoutes.js:6`; `server/src/modules/imports/imports.routes.ts:17-25`; `server/src/core/utils/excel.ts:28-68` | Legacy `multer` upload has **no `fileFilter`** (accepts any file type). v2 `multer` only checks filename extension (no magic-byte verification for `.xlsx` ZIP header `PK\x03\x04` or CSV text check). `readSpreadsheetBuffer` has **no max column count or decompression limit**. | Uploading renamed malicious binaries or crafted wide/zip-bomb `.xlsx` files can spike API memory/CPU (DoS) or exploit parser bugs. | Enforce magic-byte validation, explicit MIME check, max column count (e.g., 30), max cell length, and safe streaming limits in `excel.ts`. | M |
| **S1-15** | **High** | C | `server/jobs/monthlyReport.js:42,54-56,95` | Email HTML interpolates `collegeName`, `student.name`, `student.rollNo`, `student.branch`, `r.name`, and `r.code` **without HTML escaping**; line 95 logs `s.email` to console. | Crafted user names or subject names can inject arbitrary HTML/phishing links into automated monthly emails sent to students/guardians. | Add an `escapeHtml()` helper for every interpolated value in email templates and log `userId` instead of `s.email`. | S |
| **S1-16** | **High** | A | `server/src/modules/auth/auth.routes.ts:52-60,134-199` | Refresh cookie uses `sameSite: "lax"` with **no CSRF Origin/custom-header verification** on cookie-authenticated `/refresh` and `/logout`. Also `authenticateV2` (`authV2.ts:30-32`) does **not** verify `decoded.type === "access"`. | If deployed with cross-site subdomains or relaxed cookie config later, cross-site requests could trigger unintended logout/refresh; non-access JWTs signed with the same secret would be accepted. | Require `Origin` allowlist check (or `X-Requested-With` custom header) on `/refresh` and `/logout`; verify `decoded.type === "access"` (and use separate secrets/audiences for access vs other tokens). | S |
| **S1-17** | **High** | E | `docker-compose.yml:5-25` | `mongo` (`27017`) and `redis` (`6379`) bind to all host interfaces (`0.0.0.0`) with **no authentication credentials**. | If deployed on a VPS/shared network using `docker-compose.yml`, anyone reaching ports 27017/6379 has full read/write database and queue access. | Bind ports to `127.0.0.1` (or omit host publishing in prod), enable MongoDB auth + Redis `requirepass`, and pass credentials via `.env`. | S |
| **S1-18** | **High** | B / C | `server/src/modules/imports/imports.routes.ts:118-130`; `server/controllers/adminController.js:161` | Import duplicate check queries `User.find({ $or: [...] })` globally (no `collegeId` filter because legacy `User` lacks `tenantPlugin`). | If multi-college mode is ever enabled, imports would leak existence of emails/roll numbers across colleges (and fail on global unique `rollNo` index). | Add explicit `collegeId` filter on `User` lookups in `imports.routes.ts` and `adminController.js` (and register compound `collegeId` unique indexes in future multi-college mode). | S |
| **S1-19** | **Medium** | A | `packages/shared/src/schemas/auth.ts`; `server/models/User.js:13`; `server/src/cli/resetAdminPassword.ts:38-44` | Password policy is only `min(6)` (even though `strongPasswordSchema` exists in `authV2.ts:57`, it isn't wired!). No common-password check or check rejecting user's name/email/rollNo inside password. | Weak passwords (`123456`, `password`, email prefix) are easily guessed or stuffed. | Enforce `strongPasswordSchema` (≥8–10 chars, letter + number, reject common passwords and name/email/rollNo) across signup, setup, reset, change-password, and CLI. | M |
| **S1-20** | **Medium** | D | `server/src/app.ts:144-145` | Swagger UI (`/api/v1/docs` and `/api/v1/docs.json`) is publicly accessible in production with **no auth and no `NODE_ENV` guard**. | Gives attackers a complete blueprint of every endpoint, parameter, and schema in production. | Disable Swagger in `production` (or protect behind `college_admin` auth / env flag `ENABLE_API_DOCS=true`). | S |
| **S1-21** | **Medium** | D | `server/src/app.ts:89-93`; `client/index.html:10-18` | `helmet({ contentSecurityPolicy: env.NODE_ENV === "production" })` uses defaults without custom strict directives; `client/index.html` contains an inline `<script>` for theme restore, incompatible with strict CSP without a hash/external file. | Weaker XSS defense-in-depth if any script injection occurs. | Move the theme-restore script to an external file (or SHA-256 CSP hash) and configure explicit strict CSP directives (`default-src 'self'`, `script-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`). | M |
| **S1-22** | **Medium** | C | `server/src/core/logger.ts:3-23` | Log `REDACT_PATHS` omits `otp`, `resetToken`, `setupToken`, `req.body.otp`, `req.body.token`, `req.body.setupToken`, `req.query.token`, and `req.body.email` is redacted but `pino-http` logs URLs (`req.url`) which could carry query tokens. | Sensitive one-time codes/tokens could accidentally appear in structured logs if logged in errors or debug mode. | Add all token/OTP/setupToken/query paths to `REDACT_PATHS` and avoid passing tokens in URL query strings. | S |
| **S1-23** | **Medium** | E | `server/src/modules/auth/auth.routes.ts:74-100`; `server/src/modules/imports/imports.routes.ts:180`; `server/src/modules/notifications/notifications.routes.ts:62-84`; `server/controllers/adminController.js:116,372` | **Incomplete AuditLog coverage:** Failed logins, account lockouts, refresh-token reuse events, CSV/Excel exports, and mass announcements are **not recorded** in `AuditLog`. | Incident response cannot detect brute-force attempts, session hijacking (reuse detection), mass data exfiltration via exports, or abusive announcements. | Add `recordAudit` calls for `auth.login_failed`, `auth.account_locked`, `auth.token_reuse_detected`, `export.students`, `export.attendance_report`, `import.errors_export`, and `announcement.create`. | M |
| **S1-24** | **Medium** | F | `server/src/app.ts:119-160`; `server/src/modules/reports/reports.routes.ts`; `server/src/modules/imports/imports.routes.ts`; `server/src/modules/notifications/notifications.routes.ts` | Expensive endpoints (Excel imports/exports, reports aggregations, monthly report email triggers, announcements) share only the general 300/15min limiter with **no dedicated stricter rate limits or daily email quota**. | A single authenticated account could exhaust CPU/DB memory or burn through SMTP quota / get the college's email domain blacklisted. | Add route-specific rate limiters (e.g., 10/15min imports/exports, 5/day manual report emails, daily per-recipient email caps). | S |
| **S1-25** | **Medium** | B / C | `server/src/modules/users/users.routes.ts:21`; `server/src/modules/attendance/attendance.routes.ts:408,582`; `server/src/modules/timetable/timetable.routes.ts:21-35,138-145`; `server/controllers/studentController.js:18` | Several query parameters (`role`, `status`, `sectionId`, `academicSessionId`, `type`, `month`) are passed without Zod enum/ObjectId/format validation. Legacy list endpoints and `/timetable/slots`, `/timetable/calendar` have **no pagination/max limit**. | Unexpected types/objects or huge collections can trigger errors (`CastError` / `monthRange` crash) or unbounded memory reads. | Validate every query param with Zod `.strict()` and enforce `paginationQuerySchema` (`limit <= 100`) on all list routes. | M |
| **S1-26** | **Medium** | A | `server/src/modules/auth/auth.routes.ts:363-395` | `POST /auth/v2/reset-password` does not check `user.deletedAt` or `user.status === "suspended"` before resetting, and `authToken.model.ts` does not count failed attempts on `password_reset` lookups. | Soft-deleted or suspended accounts can still have their passwords silently changed via a leaked reset token. | Reject reset for deleted/suspended accounts and invalidate all unused reset tokens when a user is soft-deleted or suspended. | S |
| **S1-27** | **Medium** | A | Missing feature (`auth.routes.ts`, `Layout.jsx`) | **Missing:** Idle session timeout, **"Sign out of all devices"** button/API endpoint, and optional **TOTP two-factor authentication (2FA)** for `college_admin` and `hod`. | Unattended admin/HOD laptops or stolen refresh cookies remain signed in for 7 days; no MFA protects highest-privilege roles. | Add `POST /auth/v2/logout-all` (revokes all user refresh tokens), frontend inactivity timer (e.g., 30 min warn + logout), and optional TOTP 2FA (`otplib` + hashed backup codes) for admin/HOD. | L |
| **S1-28** | **Medium** | E | `server/Dockerfile:1,8,14,19`; `client/Dockerfile:1,16` | Dockerfiles use floating `node:22-alpine` / `nginx:1.27-alpine` tags, run `npm install` instead of `npm ci`, copy `devDependencies` into `server` runner, and `client/Dockerfile` runs nginx as root. | Non-reproducible builds, larger image attack surface, and unnecessary root privileges in web container. | Pin base image digests/patch versions, use `npm ci --omit=dev` for runner stage, and switch `client` to `nginxinc/nginx-unprivileged`. | S |
| **S1-29** | **Medium** | E | `server/src/modules/auth/auth.routes.ts:52` + `client/vite.config.js` | When running on `https` in production across different origins (`app.college.edu` + `api.college.edu`), `sameSite: "lax"` blocks sending the refresh cookie on cross-origin XHR/fetch. | Works via same-origin proxy today, but misconfigured cross-domain deploy will silently break refresh sessions or tempt unsafe `CORS`/`sameSite` loosening. | Document & enforce same-site deployment (or proxy `/api` under the web origin); if truly cross-origin, pair `sameSite: "none"; secure: true` with strict CSRF Origin checks. | S |
| **S1-30** | **Medium** | E | `server/src/core/env.ts:15` + `server/src/core/db.ts` | No documented/automated **JWT secret rotation** (dual-secret verification / `kid` header) and no encrypted automated backup-restore test drill scheduled in CI/ops. | Rotating a leaked `JWT_SECRET` forces immediate outage; unverified backups may fail during real data loss. | Add optional `JWT_SECRET_PREVIOUS` verification fallback during rotation window; document and schedule encrypted Atlas backup restore checks in `docs/RUNBOOK.md`. | M |
| **S1-31** | **Medium** | E | `client/src/pages/Login.jsx` | **Missing privacy notice** explaining what student/staff data is collected, why it is stored, and how to request correction/deletion. | Compliance/transparency gap for real institutional deployment (e.g., DPDP Act 2023 in India). | Add a concise privacy notice link/modal on `/login` and `/signup` (draft provided in Section 7 below). | S |
| **S1-32** | **Medium** | F | `server/src/modules/attendance/attendance.routes.ts:43-50,350-380`; `server/src/core/queue/queue.ts` | In-process job queue loses pending jobs on server restart and `monthlyReport.js` sends sequentially with `sleep(300)` without retry/delivery logs in DB. | Server crash during bulk report/import drops work mid-flight without resumability or failure tracking. | Use Redis + BullMQ in production for persistent retries, and record per-email delivery status in `NotificationModel`. | L |
| **S1-33** | **Low** | A | `server/src/cli/resetAdminPassword.ts:20-37` | CLI accepts `--password <value>` argument (exposed in shell history and OS process list) and echoes typed password in terminal when prompted interactively. | Local user/shell history could leak the reset admin password. | Remove `--password` flag (or warn strongly), mask stdin echo, and enforce `strongPasswordSchema`. | S |
| **S1-34** | **Low** | B | `server/src/modules/notifications/notifications.routes.ts:62-84`; `packages/shared/src/constants/permissions.ts:135` | `teacher` holds `notifications:create`, which allows `POST /notifications/announcements` with `targetRole: "all"` (campus-wide broadcast to admins, HODs, teachers, and all students!). | A teacher could send college-wide announcements instead of class-only notices. | Restrict `targetRole: "all"` / `"hod"` / `"teacher"` announcements to `college_admin` and `hod` (teachers scoped to enrolled students only). | S |
| **S1-35** | **Low** | B | `server/src/modules/academics/academics.routes.ts:276-290` | `POST /academics/offerings` checks `section.departmentId`, **not** HOD's own `departmentId`, and `POST /offerings/:id/enrollments` has no cap on `studentIds` size or HOD dept check. | An HOD could create offerings/enrollments in another department. | Add HOD department ownership checks and cap `studentIds` (e.g., max 200 per request). | S |
| **S1-36** | **Low** | D | `server/src/modules/setup/setup.routes.ts:48` | `setup.routes.ts` reads `process.env.SETUP_TOKEN` directly; weak/short `SETUP_TOKEN` values are not blocked in `env.ts` production validation. | If an admin sets a weak setup token before first boot, automated bots could guess it during the setup window. | Require `SETUP_TOKEN.length >= 24` in `env.ts` when not yet initialized in production (and clear/remove it after setup). | S |
| **S1-37** | **Low** | C | `server/src/core/middleware/errorHandler.ts:116-123` | In non-production (`development`), raw `err.message` is returned on `500` errors (safe in `production`, fine locally, worth documenting to never deploy with `NODE_ENV=development`). Also `docker-compose.yml:39` sets `NODE_ENV: development`. | Accidental deployment using `docker-compose.yml` as-is exposes `devOtp`, `devResetToken`, verbose errors, and skips `production` env checks. | Add a separate production compose override (or default `NODE_ENV: production`) and ensure prod hosts verify `NODE_ENV=production`. | S |

---

## 4. Authorization Matrix (Endpoints × Roles)

Legend: **Allow** = allowed · **Scoped** = allowed only for own record / offering / dept · **Gap** = allowed when it should be scoped/restricted (see Finding ID) · **Deny** = blocked (`401`/`403`)

### A. v2 Modular API (`/api/v1/*`)

| Route | Unauth | `student` | `teacher` | `hod` | `college_admin` | Notes |
|---|---|---|---|---|---|---|
| `GET /setup/status` | Allow | Allow | Allow | Allow | Allow | Public safe branding only |
| `POST /setup` | Token (1x) | 404 | 404 | 404 | 404 | Disabled permanently after first college |
| `POST /auth/v2/login`, `/register`, `/claim`, `/verify-otp`, `/resend-otp`, `/forgot-password`, `/reset-password`, `/refresh`, `/logout` | Allow | Allow | Allow | Allow | Allow | Rate-limited (see S1-12, S1-13, S1-16) |
| `GET /auth/v2/me`, `PUT /auth/v2/change-password` | Deny | Scoped | Scoped | Scoped | Scoped | Own account only |
| `GET /colleges/me` | Deny | Allow | Allow | Allow | Allow | Own college |
| `PATCH /colleges/me/settings` | Deny | Deny | Deny | Deny | Allow | |
| `GET /users` | Deny | Scoped | Allow | Scoped (Gap S1-09) | Allow | Check `hod` null `departmentId` |
| `POST /users`, `DELETE /users/:id` | Deny | Deny | Deny | Deny | Allow | |
| `GET /users/pending/count`, `POST /users/:id/approve`, `POST /users/:id/reject` | Deny | Deny | Deny | Scoped (Gap S1-09) | Allow | |
| `GET /academics/departments`, `/sessions`, `/batches`, `/sections`, `/subject-master`, `/offerings` | Deny | Allow | Scoped (`offerings`) | Scoped | Allow | |
| `POST /academics/batches/:id/rollover` | Deny | Deny | Deny | **Gap (S1-06)** | Allow | Missing HOD dept check |
| `POST /academics/sessions/:id/activate`, `/close`, `/semesters/:id/close` | Deny | Deny | Deny | Deny | Allow | |
| `GET /academics/offerings/:id/enrollments` | Deny | **Gap (S1-07)** | **Gap (S1-07)** | **Gap (S1-07)** | Allow | Missing ownership check |
| `POST /academics/offerings/:id/enrollments` | Deny | Deny | Deny | **Gap (S1-35)** | Allow | Missing HOD dept check |
| `GET /timetable/slots`, `/today`, `/calendar` | Deny | Allow | Scoped | Allow | Allow | Unpaginated (S1-25) |
| `POST/DELETE /timetable/slots`, `/calendar`, `POST /substitutes` | Deny | Deny | Deny | Allow | Allow | `DELETE /calendar` admin-only |
| `GET /attendance/approvals/counts` | Deny | Scoped | Scoped | Scoped (Gap S1-09) | Allow | |
| `GET /attendance/sessions` | Deny | Scoped | Scoped | Scoped | Allow | Student gets own record only |
| `POST /attendance/sessions` | Deny | Deny | Allow | Deny | Deny | Service validates teacher ownership |
| `POST /attendance/sessions/:id/approve-extra` | Deny | Deny | Deny | Scoped (Gap S1-09) | Allow | |
| `DELETE /attendance/sessions/:id` | Deny | Deny | Deny | Deny | Allow | Soft-delete only |
| `GET /attendance/summary/me` | Deny | Scoped | Deny | Deny | Deny | |
| `GET /attendance/summary/offering/:offeringId` | Deny | **Gap (S1-07)** | **Gap (S1-07)** | **Gap (S1-07)** | Allow | Missing ownership check |
| `GET /attendance/corrections` | Deny | Scoped | Scoped | Scoped | Allow | |
| `POST /attendance/corrections` | Deny | **Gap (S1-08)** | **Gap (S1-08)** | Deny | Deny | Missing session membership/owner check |
| `POST /attendance/corrections/:id/review` | Deny | Deny | Scoped | Scoped (Gap S1-09) | Allow | |
| `GET /attendance/leaves`, `POST /attendance/leaves`, `POST /attendance/leaves/:id/review` | Deny | Scoped / Create | Deny review | Scoped (Gap S1-09) | Allow | |
| `POST /attendance/reconcile` | Deny | Deny | Deny | Deny | Allow | |
| `GET /imports`, `/templates/:type`, `/:id/errors.csv`, `POST /imports/preview`, `/:id/commit` | Deny | Deny | Deny | Allow | Allow | `rollback` admin-only |
| `POST /imports/:id/rollback` | Deny | Deny | Deny | Deny | Allow | |
| `GET /notifications`, `PATCH /:id/read`, `POST /read-all` | Deny | Scoped | Scoped | Scoped | Scoped | Own notifications only |
| `POST /notifications/announcements` | Deny | Deny | **Gap (S1-34)** | Allow | Allow | Teacher can target `"all"` |
| `GET /notifications/delivery-logs` | Deny | Deny | Deny | Deny | Allow | |
| `GET /reports/overview`, `/low-attendance`, `/compliance` | Deny | Deny? (Allowed!) | Allowed! | **Gap (S1-09)** | Allow | `PERMISSION_MATRIX` grants `reports:read` to all 4 roles — verify if students should access college-wide `/reports/*`! |
| `GET /audit`, `GET /audit/:id` | Deny | Deny | Deny | Allow | Allow | Read-only (no write/delete routes) |

> **Important Matrix Note:** `reports:read` in `packages/shared/src/constants/permissions.ts:127` currently includes `["college_admin", "hod", "teacher", "student"]`, so a **student** can call `GET /api/v1/reports/overview`, `/low-attendance`, and `/compliance` and read **other students' roll numbers, emails, and low-attendance records**! Tighten `reports:read` on college-wide endpoints to `college_admin` and dept-scoped `hod` immediately.

### B. Legacy MVP API (`/api/v1/*` and deprecated `/api/*`)

| Route | Unauth | `student` | `teacher` | `hod` | `college_admin` | Notes |
|---|---|---|---|---|---|---|
| `POST /auth/signup`, `POST /auth/login` | Allow | Allow | Allow | Allow | Allow | **S1-01 Critical** — disable ASAP |
| `GET /auth/me`, `PUT /auth/change-password` | Deny | Scoped | Scoped | Scoped | Scoped | No token revocation |
| `/admin/*` (all 20 routes) | Deny | Deny | Deny | Deny | Allow | **S1-03 Critical** — hard-deletes, no Zod, no AuditLog |
| `/teacher/*` (all 7 routes) | Deny | Deny | Scoped | Deny | Deny | **S1-10 High** — no edit-window/holiday/audit checks |
| `/student/*` (2 routes) | Deny | Scoped | Deny | Deny | Deny | `month` query unvalidated |

---

## 5. `npm audit` Results (Exact Run Output)

### Production dependencies (`npm audit --omit=dev`)
- **Total: 10** (`0` info, `0` low, **`3` moderate**, **`5` high**, **`2` critical**)
- Affected packages (all reported `fixAvailable: true`):
  - `mongodb` (**critical**, transitive via `mongoose`)
  - `mongoose` (**critical**, direct)
  - `exceljs` (**high**, direct)
  - `nodemailer` (**high**, direct)
  - `react-router` (**high**, transitive via `react-router-dom`)
  - `unzipper` (**high**, transitive via `exceljs`)
  - `zod` (**high**, direct)
  - `node-cron` (**moderate**, direct)
  - `react-router-dom` (**moderate**, direct)
  - `uuid` (**moderate**, transitive)

### All dependencies including dev (`npm audit`)
- **Total: 13** (`0` info, `0` low, **`4` moderate**, **`6` high**, **`3` critical**)
- Additional dev-only vulnerabilities:
  - `vite` (**critical**, direct)
  - `postcss` (**high**, direct)
  - `esbuild` (**moderate**, transitive via `vite`)

---

## 6. Secret Scan Results (Tracked Files)

- **Tracked env/key files:** `['client/.env.example', 'server/.env.example']` only (no real `.env`, `.pem`, `.key`, `.crt` tracked).
- **Regex hits (values redacted; all are docs/tests):**
  - `docs/DEPLOYMENT.md:21` — example placeholder
  - `docs/INSTALL_FOR_YOUR_COLLEGE.md:20` — example placeholder
  - `server/src/__tests__/phase1.test.ts:11,41,48` — test fixture secret
  - `server/src/__tests__/taskF.test.ts:13,15` — test fixture secret / setup token
  - `tests/e2e/auth-and-isolation.spec.ts:17` — assertion checking `localStorage.getItem("token")` is `null`
- **Real hardcoded secrets found:** **0**.
- **MongoDB / AWS / OpenAI / GitHub / private key matches:** **0**.
- **Frontend `dangerouslySetInnerHTML` / `eval` / `new Function` hits:** **0**.

---

## 7. Recommended Privacy Notice Text (for Login / Signup)

> **Privacy Notice:** This portal collects your name, institutional email, roll number, department, semester, and class attendance records solely to manage academic attendance, leave/correction requests, and college notifications. Records are visible only to you and authorised college staff according to their role. For corrections or deletion requests, contact your College Admin or HOD.

---

## 8. Suggested Fix Order (Next Task)

1. **Immediate (Critical + High data exposure):**
   - Disable legacy `/auth/signup`, `/auth/login`, and destructive `/admin/*` endpoints (S1-01, S1-03).
   - Remove roll-number/hardcoded default passwords (S1-02).
   - Fix **authorization gaps**: `reports:read` restricting students, HOD dept scoping + fail-closed `departmentId`, `batches/:id/rollover`, `summary/offering/:offeringId`, `offerings/:id/enrollments`, `corrections` membership check, `announcements` teacher scope (S1-06, S1-07, S1-08, S1-09, S1-34, S1-35).
   - Upgrade vulnerable dependencies and make CI fail on high/critical audit issues (S1-04).
   - Neutralize CSV/Excel formula injection (S1-05) and escape email HTML (S1-15).
2. **Hardening Sprint (High + Medium):**
   - Set `trust proxy`, protect Swagger in prod, add CSRF Origin check + `decoded.type === "access"`, OTP resend cooldown + `safeEqual`, generic `/register` response, complete AuditLog coverage, magic-byte file checks, lock down `docker-compose.yml` ports/auth, redact OTP/token log keys, enforce `strongPasswordSchema`, add privacy notice on `/login`.
3. **Resilience Sprint:**
   - Add ErrorBoundary & friendly offline retry UX on frontend, Redis/BullMQ queue in prod, idle timeout + "Sign out of all devices", optional TOTP 2FA for admin/HOD, pinned non-root Docker images.

---

*End of Task S1 Report. No source files were modified. Waiting for approval before fixing anything.*
