# Readiness Audit & Master Execution Plan (P0)

Generated: 2026-12-27 (Phase P0 — verification & planning only; zero source changes).

## Summary Counts

| Status | Count |
|---|---:|
| DONE | 105 |
| PARTIAL | 11 |
| MISSING | 0 |
| **Total Tracked Items** | **116** |

Breakdown:
- **Core (23):** DONE 21 | PARTIAL 2 | MISSING 0
- **Scenarios A (10):** DONE 9 | PARTIAL 1 | MISSING 0
- **Scenarios B (12):** DONE 12 | PARTIAL 0 | MISSING 0
- **Scenarios C (13):** DONE 12 | PARTIAL 1 | MISSING 0
- **Scenarios D (7):** DONE 7 | PARTIAL 0 | MISSING 0
- **Scenarios E (7):** DONE 7 | PARTIAL 0 | MISSING 0
- **Scenarios F (10):** DONE 8 | PARTIAL 2 | MISSING 0
- **Scenarios G (7):** DONE 6 | PARTIAL 1 | MISSING 0
- **Security (10):** DONE 7 | PARTIAL 3 | MISSING 0
- **UI (9):** DONE 9 | PARTIAL 0 | MISSING 0
- **Ops & Deployment (8):** DONE 7 | PARTIAL 1 | MISSING 0

---

## Discrepancies vs Prompt "CURRENT STATE"

Re-verifying the live codebase showed several items are **already further ahead** than the prompt text assumed:
1. **Legacy routes already removed** (`server/routes/*`, `server/controllers/*`, `server/middleware/auth.js` deleted; `taskS2-security.test.ts` confirms 8 legacy endpoints return `404`).
2. **Production `npm audit` is down from 10 → 6** (`1 moderate, 3 high, 2 critical`), with all 5 high/critical advisories tracked in `security/audit-allowlist.json` (`exceljs`, `unzipper`, `mongodb`, `mongoose`, `zod`) and `continue-on-error` already removed from `.github/workflows/ci.yml`.
3. **Formula neutralization & HTML escaping already implemented** (`server/src/core/utils/safeOutput.ts`, `excel.ts`, `monthlyReport.js`, `mail.ts`; tested in `taskS2-security.test.ts`).
4. **Passwordless activation codes & random temp passwords already implemented** (`activation.ts`, `auth.routes.ts`, `imports.routes.ts`, `campus.routes.ts`, `ClaimAccount.jsx`).
5. **CI TypeScript errors fixed locally** (21 Mongoose `.lean()` errors resolved; `npm run typecheck` passes locally with 0 errors). GitHub run `51970248177` still shows failure because those fixes are uncommitted/unpushed.
6. **Campus photos already processed and applied** (`client/public/images/auth/*`, 18 AVIF/WebP/JPEG variants ≤66 KB AVIF / ≤123 KB JPEG, login text cropped, `I ♥ GECWC` sign kept unobstructed).
7. **Admin vs HOD role split updated** (per user instruction: Admin handles overview, college reports, HOD accounts, audit logs, settings, batch promote; HOD handles own department approvals, students + Excel import, teachers + Excel import, subjects + assignment, timetable, reports, and monthly email dispatch).

---

## Baseline Verification Evidence (P0 Run)

- **Build (`npm run build`):** PASS (`BUILD_EXIT=0`, Vite client built in 1m 12s)
- **Typecheck (`npm run typecheck`):** PASS (`TYPECHECK_EXIT=0`, 0 errors across `shared`, `server`, `client`)
- **Lint (`npm run lint`):** PASS (`LINT_EXIT=0`, 0 errors, 2 warnings: `TeacherDashboard.jsx:54`, `server/server.js:18`)
- **Playwright (`npx playwright test --reporter=list`):** PASS (`8/8` passed in `2.7m`: `approvals-flow.spec.ts` 1/1, `auth-and-isolation.spec.ts` 4/4, `shell-and-styleguide.spec.ts` 3/3)
- **Production audit (`npm audit --omit=dev`):** 6 total (`info: 0, low: 0, moderate: 1, high: 3, critical: 2`) — `node scripts/check-audit.mjs` PASSED (`CHECK_AUDIT_EXIT=0`, all 5 high/critical unexpired in `security/audit-allowlist.json`)
- **Secret scan (`node scripts/secret-scan.mjs`):** PASS (`SECRET_SCAN_EXIT=0`, 167 tracked files checked)
- **Live health:** `http://localhost:5000/ready` → `{"status":"ready","checks":{"database":"up"}}`; `http://localhost:5173` → `200`
- **GitHub CI status:** Run `51970248177` (`f44205b`) = `failure` (old unpushed commit; local Task S2 fixes have not been pushed yet)
- **Jest (`npm run test`):** PASS (`10/10` suites, `80/80` tests passed, `JEST_EXIT=0`, `151.361s`)

---

## Full Readiness Matrix

### 1. Core Items (`CORE-01` – `CORE-23`)

| ID | Description | Status | Proof / Gap | Phase |
|---|---|---|---|---|
| CORE-01 | Teacher replaced mid-semester (future slots move, past keeps snapshot) | DONE | `staff.routes.ts` preview/confirm, `teacherNameSnapshot`, `TeacherReassignPanel`, `p2-staff-and-hod.test.ts` | P2 |
| CORE-02 | Substitute teacher (dates/periods, UI, approval) | DONE | `GET/POST /timetable/substitutes`, `/:id/review`, `SwapsAndSubstitutesPanel`, P2 tests | P2 |
| CORE-03 | HOD change / acting HOD (handover, history) | DONE | `DepartmentHeadAssignmentModel`, `POST /staff/hods/handover`, `HodHandoverPanel`, P2 test | P2 |
| CORE-04 | Semester close (lock edits, frozen snapshot, final reports) | DONE | Close freezes `AttendanceSnapshot`+locks sessions (`p3-lifecycle` D1)+final PDF/XLSX (`p5-reports-and-imports` CORE-16) | P3/P5 |
| CORE-05 | Promote batch (preview, exceptions, undo, UI, test) | DONE | `lifecycle.routes.ts` preview/commit/undo + atomic lock, `RolloverAndYearPanel`, `p3-lifecycle.test.ts` | P3 |
| CORE-06 | Detained / repeat / backlog student | DONE | `lifecycle.routes.ts` `detained`/`backlog_enroll`, `StudentLifecycleModal`, `p3-lifecycle.test.ts` | P3 |
| CORE-07 | Student section/branch transfer (effective date) | DONE | `section_transfer`/`branch_transfer`, `StudentStatusHistoryModel`, `StudentLifecycleModal`, `p3-lifecycle.test.ts` | P3 |
| CORE-08 | Final-year graduation to alumni (read-only window, then disable) | DONE | `authV2.ts`/`auth.routes.ts` read-only+expiry, `Layout.jsx` banner, `p3-lifecycle.test.ts` | P3 |
| CORE-09 | New academic year setup (copy subjects, teachers, timetable) | DONE | `POST /lifecycle/academic-year/copy`, `RolloverAndYearPanel`, `p3-lifecycle.test.ts` | P3 |
| CORE-10 | Student views each past semester separately | DONE | `GET /attendance/semesters/me`, `/summary/me` frozen snapshot, `StudentDashboard` selector (`p4-calendar-and-history`) | P4 |
| CORE-11 | Attendance correction after edit window (HOD review + audit) | DONE | `attendance.routes.ts` `/corrections`, `taskC.test.ts`, `phase4.test.ts`, `approvals-flow.spec.ts` | P4 |
| CORE-12 | Monthly email uses right semester after promotion | DONE | `monthlyReport.resolveSnapshotSummary` + `buildHtml` (`p4-calendar-and-history` D7/CORE-12) | P4 |
| CORE-13 | Register-style monthly sheet (PDF/Excel) | DONE | `GET /reports/register?format=json|xlsx|pdf` w/ letterhead+signatures (`p5-reports-and-imports` CORE-13) | P5 |
| CORE-14 | Defaulter list (below min %) | DONE | `GET /reports/low-attendance` PDF/XLSX + HOD fail-closed 403 (`p5-reports-and-imports` CORE-14) | P5 |
| CORE-15 | Teacher compliance report (scheduled vs marked) | DONE | `GET /reports/compliance` scheduled-vs-marked + `ReportsTab` UI (`p5-reports-and-imports` CORE-15) | P5 |
| CORE-16 | Final semester report per student/class (PDF/Excel) | DONE | `/reports/final-semester` + `/reports/student-statement/me` PDF/XLSX (`p5-reports-and-imports` CORE-16) | P5 |
| CORE-17 | Single-college Setup locked after first use, no super_admin/BEU | DONE | `taskF.test.ts` (6/6 pass); note stale doc `docs/APP_WORKFLOW_GUIDE.md` | P1 |
| CORE-18 | Login, signup, approval, OTP, reset, forced pw change | PARTIAL | All routes/pages exist; OTP, claim, reset, force-change lack E2E tests | P1 |
| CORE-19 | Security: rate limits, rotation, authz, formula safety | PARTIAL | `taskS2-security.test.ts`, `principal-hod-split.test.ts`; full matrix, 2FA, idle timeout left | P1 |
| CORE-20 | Excel import (preview, errors CSV, dupes, rollback, job progress) | DONE | Async queue `202`+`/status`, error CSV, rollback UI (`p5-reports-and-imports` E1–E7) | P5 |
| CORE-21 | Append-only audit log covering all sensitive actions | DONE | `AuditLogModel` immutable + S2/P1/P2 events (handover, restore, 2FA, login_failed) + redaction test | P1 |
| CORE-22 | Backup and restore documented & tested | DONE | `scripts/backup-restore-drill.mjs` live Atlas parity `ok: true` + `p7-reliability.test.ts` F8 + `RUNBOOK.md` | P7 |
| CORE-23 | Premium UI for all 4 roles + alumni + mobile | DONE | All 4 dashboards, alumni banner, `TimetableGrid`, `FileDropzone`, checklist (`shell-and-styleguide.spec.ts` 360px) | P6 |

### 2. Scenario Catalog (`A1` – `G7`)

#### A. Teachers (`A1` – `A10`)
| ID | Scenario | Status | Proof / Gap | Phase |
|---|---|---|---|---|
| A1 | Teacher replaced mid-semester | DONE | `POST /staff/teachers/reassign/{preview,confirm}`, `teacherNameSnapshot`, P2 test | P2 |
| A2 | Teacher leaves w/o replacement ("no teacher" alert + block) | DONE | `GET /staff/warnings/unassigned-subjects`, `UnassignedSubjectsBanner`, marking blocked, P2 test | P2 |
| A3 | Substitute teacher for dates/periods | DONE | `/timetable/substitutes` + approval + `SwapsAndSubstitutesPanel` + `attendance.service.ts` | P2 |
| A4 | One-day period swap between teachers | DONE | `PeriodSwapRequestModel`, `/staff/swaps` + review creates 2 subs, `SwapsAndSubstitutesPanel`, P2 test | P2 |
| A5 | Teacher teaches multiple sections/branches/semesters | DONE | `GET /timetable/today` groups across sections/semesters (`p4-calendar-and-history` B12/A5/F5) | P4 |
| A6 | Teacher forgot to mark (reminder + late-entry flag) | DONE | `isLateEntry` flag + `POST /attendance/reminders/unmarked` (`p4-calendar-and-history` A6/F1/F9) | P4 |
| A7 | Teacher marked wrongly (edit in window / HOD correction) | DONE | `phase4.test.ts` edit-window test + `approvals-flow.spec.ts` | P4 |
| A8 | Co-teaching & lab batches | DONE | `SubjectOffering.coTeacherIds`, `PATCH /staff/offerings/:id/co-teachers`, P2 test | P2 |
| A9 | New teacher joins mid-semester (sees only assigned) | DONE | `ownSubject()` + `p2-staff-and-hod.test.ts` blocks cross-teacher access (`403`) | P2 |
| A10 | Teacher forgot pw / lost phone (reset + revoke all) | PARTIAL | Endpoints exist (`reset-password`, `logout-all`); no E2E test | P1 |

#### B. HOD and Admin (`B1` – `B12`)
| ID | Scenario | Status | Proof / Gap | Phase |
|---|---|---|---|---|
| B1 | HOD changes (dated assignment, handover, history) | DONE | `DepartmentHeadAssignmentModel`, `POST /staff/hods/handover`, instant revoke, P2 test | P2 |
| B2 | Acting HOD during leave | DONE | `type: "acting"` assignment + `HodHandoverPanel` + P2 test | P2 |
| B3 | HOD who is also a teacher (role switcher, no leak) | DONE | `POST /auth/v2/switch-view`, `authV2.ts` `activeRole`, `Layout.jsx`, P2 test | P2 |
| B4 | Departments isolated (HOD never sees other dept) | DONE | `principal-hod-split.test.ts`, `teacher-import-hod.test.ts`, `approvals-flow.spec.ts` | P2 |
| B5 | First-year common subjects across branches/sections | DONE | `PATCH /lifecycle/offerings/:id/shared-branches` + HOD scope + `p3-lifecycle.test.ts` | P3 |
| B6 | Admin change / 2nd admin / last-admin protection | DONE | `users.routes.ts` delete/demote guard refuses removing last active admin (`p2-staff-and-hod.test.ts`) | P2 |
| B7 | Wrong semester/batch corrected w/ audit & recompute | DONE | `semester_correction` event recomputes summaries + history + audit (`p3-lifecycle.test.ts`) | P3 |
| B8 | Holiday declared after marking flags sessions & recomputes | DONE | `POST/DELETE /timetable/calendar` flags/unflags sessions & recomputes (`p4-calendar-and-history` B8) | P4 |
| B9 | Class cancelled (excluded from held + reason) | DONE | `POST /attendance/sessions/:id/{cancel,restore}` excludes cancelled (`p4-calendar-and-history` B9) | P4 |
| B10 | Extra/makeup class with approval | DONE | `POST /sessions/:id/approve-extra` notifies & recomputes (`p4-calendar-and-history` B10) | P4 |
| B11 | Exam days / events pause attendance | DONE | `pauseAttendanceOnExams` + `assertAttendanceDateRules` (`p4-calendar-and-history` B11) | P4 |
| B12 | Effective-dated timetable changes | DONE | `effectiveDateClause` + `POST /timetable/slots/:id/end-date` (`p4-calendar-and-history` B12/A5/F5) | P4 |

#### C. Students (`C1` – `C13`)
| ID | Scenario | Status | Proof / Gap | Phase |
|---|---|---|---|---|
| C1 | Late admission / lateral entry (from enrollment date) | DONE | `lateral_entry` + `recomputeOfferingSummaries` excludes sessions before `enrolledAt` (`p3-lifecycle.test.ts`) | P3 |
| C2 | Dropout / transfer certificate (end date, exclude future) | DONE | `dropout`/`tc` sets `exitDate`, revokes tokens, excludes after `endDate` (`p3-lifecycle.test.ts`) | P3 |
| C3 | Detained / repeat status | DONE | `detained` in rollover & lifecycle event + `repeatFlag` (`p3-lifecycle.test.ts`) | P3 |
| C4 | Backlog / carry-over subjects | DONE | `backlog_enroll` creates `isBacklog`/`repeat` enrollment (`p3-lifecycle.test.ts`) | P3 |
| C5 | Section/branch change with effective date | DONE | `section_transfer`/`branch_transfer` + `StudentStatusHistoryModel` (`p3-lifecycle.test.ts`) | P3 |
| C6 | Name/email/roll no correction (admin audit + dup merge) | DONE | `POST /lifecycle/students/merge-duplicates` admin-only + soft delete + audit (`p3-lifecycle.test.ts`) | P3 |
| C7 | Forgot pw / no activation email (sheet / reset) | PARTIAL | Activation codes + XLSX sheet + reset exist; no E2E test | P1 |
| C8 | Medical/approved leave (configurable counts-as-present) | DONE | Leave tab in `ApprovalsInbox.tsx` + `CondonationAdjustmentModel` + `/condonation` (`p4-calendar-and-history` C8) | P4 |
| C9 | Student disputes record (correction request) | DONE | `approvals-flow.spec.ts` (E2E) + `taskC.test.ts` | P4 |
| C10 | Threshold alerts, advice, monthly email | DONE | `alertThresholds` + `POST /attendance/alerts/check-thresholds` HTML-escaped (`p4-calendar-and-history` C10) | P4 |
| C11 | Past semesters viewable separately | DONE | `/semesters/me` + `/summary/me` frozen snapshots + `StudentDashboard` selector (`p4-calendar-and-history`) | P4 |
| C12 | Shared pw / lost device (active sessions list + revoke all) | DONE | `GET/DELETE /auth/v2/sessions`, `AccountSecurityModal.jsx`, `p1-security-and-authz.test.ts` | P1 |
| C13 | Graduation to alumni (read-only window then disabled) | DONE | `authV2.ts`/`auth.routes.ts` enforce read-only & expiry + `Layout.jsx` banner (`p3-lifecycle.test.ts`) | P3 |

#### D. Semester and Year (`D1` – `D7`)
| ID | Scenario | Status | Proof / Gap | Phase |
|---|---|---|---|---|
| D1 | Semester close (edits locked, snapshot stored, reports) | DONE | Close freezes snapshot+locks (`p3-lifecycle` D1)+final PDF/XLSX reports (`p5-reports-and-imports` CORE-16) | P3/P5 |
| D2 | Promotion preview with exceptions | DONE | `POST /lifecycle/rollover/preview` + HOD scope + `RolloverAndYearPanel` (`p3-lifecycle.test.ts`) | P3 |
| D3 | Promotion undo within configured window | DONE | `POST /lifecycle/rollover/:id/undo` + expiry check + `RolloverAndYearPanel` (`p3-lifecycle.test.ts`) | P3 |
| D4 | New academic year copy (subjects, teachers, timetable) | DONE | `POST /lifecycle/academic-year/copy` + `RolloverAndYearPanel` (`p3-lifecycle.test.ts`) | P3 |
| D5 | Odd/even semester sessions | DONE | `academic-year/copy` odd/even term + `RolloverAndYearPanel` (`p3-lifecycle.test.ts`) | P3 |
| D6 | Final-year batch graduates to alumni | DONE | `rollover/commit` `graduate: true` sets `alumni` + `alumniExpiresAt` (`p3-lifecycle.test.ts`) | P3 |
| D7 | Monthly email & % use right semester after promotion | DONE | `monthlyReport.resolveSnapshotSummary` + `buildHtml` (`p4-calendar-and-history` D7/CORE-12) | P4 |

#### E. Data and Imports (`E1` – `E7`)
| ID | Scenario | Status | Proof / Gap | Phase |
|---|---|---|---|---|
| E1 | Dupes, bad emails, missing fields + error CSV | DONE | Preview errors + formula-safe error CSV (`p5-reports-and-imports` E1–E7) | P5 |
| E2 | Same file uploaded twice (idempotent SHA-256) | DONE | SHA-256 returns `duplicate: true` (`p5-reports-and-imports` E1–E7) | P5 |
| E3 | One-click rollback of whole batch | DONE | Soft-delete rollback + cross-dept block + UI button (`p5-reports-and-imports` E3) | P5 |
| E4 | Large import (2000 rows) background job w/ progress | DONE | Async `202` commit + `/status` progress polling + UI col (`p5-reports-and-imports` E4) | P5 |
| E5 | Existing students skipped (no silent overwrite) | DONE | Existing DB emails/rolls skipped cleanly (`p5-reports-and-imports` E1–E7) | P5 |
| E6 | Hindi/Devanagari & special-char names | DONE | UTF-8 preview + XLSX round-trip + PDF builder (`p5-reports-and-imports` E6/E7) | P5 |
| E7 | Formula text neutralized & emails HTML-escaped | DONE | `taskS2-security.test.ts` (XLSX + `buildHtml` + `buildActivationEmailHtml`) | P1 |

#### F. System (`F1` – `F10`)
| ID | Scenario | Status | Proof / Gap | Phase |
|---|---|---|---|---|
| F1 | Concurrent marking of same session (no corruption) | DONE | `expectedVersion` 409 + `11000` race 409 (`p4-calendar-and-history` A6/F1/F9) | P4 |
| F2 | Offline marking queue w/ pending sync & conflicts | DONE | `offlineQueue.js` + `TeacherDashboard` sync badge + `p7-offline-and-draft.spec.ts` | P7 |
| F3 | Server restart during email batch (retry, no dupes) | DONE | `JobOutboxModel` + `enqueueDurable`/`recoverPendingJobs` (`p7-reliability.test.ts` F3) | P7 |
| F4 | Email failure/bounce log & admin failed list | DONE | `GET /notifications/failed-emails` + `AuditLogsTab` (`p7-reliability.test.ts` F4) | P7 |
| F5 | Time zone & midnight use `Asia/Kolkata` | DONE | `timetable.routes.ts` switched UTC → `getTodayIso(tz)` (`p4-calendar-and-history` B12/A5/F5) | P4 |
| F6 | Rollover double-click / two admins lock | DONE | `RolloverBatchModel` partial unique `lockKey` → `409 Conflict` (`p3-lifecycle.test.ts`) | P3 |
| F7 | Large class (120 students) speed target | PARTIAL | `k6-attendance.js` expanded (70/120/500 VUs) + `bench-local.mjs` `/ready` p95 `133.6ms`; `k6` CLI not installed locally | P7 |
| F8 | Database restore drill verified | DONE | `scripts/backup-restore-drill.mjs` live parity `ok: true` + `p7-reliability.test.ts` F8 | P7 |
| F9 | Wrong phone clock (server time authoritative) | DONE | Server time enforced; spoofed `clientUpdatedAt` ignored (`p4-calendar-and-history` A6/F1/F9) | P4 |
| F10 | Session expires while marking (draft kept) | PARTIAL | `sessionStorage` draft save/restore in `TeacherDashboard.jsx`; E2E test pending P7 | P7 |

#### G. Security and Privacy (`G1` – `G7`)
| ID | Scenario | Status | Proof / Gap | Phase |
|---|---|---|---|---|
| G1 | Stolen/shared pw (lockout, session list, revoke, disable) | DONE | `p1-security-and-authz.test.ts`, `AccountSecurityModal.jsx`, lockout/disable | P1 |
| G2 | Lost phone (sign out of all devices) | DONE | `AccountSecurityModal.jsx`, `POST /logout-all`, `GET/DELETE /sessions`, P1 tests | P1 |
| G3 | Role abuse & IDOR matrix tests | DONE | `p1-security-and-authz.test.ts` (35 matrix checks + strict Zod + limit cap) | P1 |
| G4 | Lost admin account (CLI-only reset) | PARTIAL | `server/src/cli/resetAdminPassword.ts` exists; untested | P1 |
| G5 | Unapproved/pending user cannot log in | DONE | `p1-security-and-authz.test.ts` (`blocks pending users from logging in (403)`) | P1 |
| G6 | Soft delete + Recycle bin restore | DONE | `/users/recycle-bin` & `/:id/restore`, `AuditLogsTab.jsx`, P1 restore+expiry tests | P1 |
| G7 | Privacy (role-scoped, alumni read-only, no PII in logs) | DONE | `REDACT_PATHS` log test + alumni read-only write/expiry blocks (`p3-lifecycle.test.ts`) | P1/P3 |

### 3. Security Items (`SEC-01` – `SEC-10`)
| ID | Item | Status | Proof / Gap | Phase |
|---|---|---|---|---|
| SEC-01 | Legacy routes & controllers removed | DONE | `taskS2-security.test.ts` (8 legacy paths → 404); `phase1.test.ts` | P1 |
| SEC-02 | Production npm audit clean (no high/critical) | PARTIAL | 6 advisories (`1 mod, 3 high, 2 crit`); 5 allowlisted (`audit-allowlist.json`) | P1 |
| SEC-03 | Secret scan & `.env` hygiene | DONE | `node scripts/secret-scan.mjs` PASS (167 files) | P1 |
| SEC-04 | CSRF Origin check on cookie endpoints | DONE | `p1-security-and-authz.test.ts` rejects untrusted Origin (`403`) on `/refresh` & `/logout` | P1 |
| SEC-05 | Optional TOTP 2FA for admin & HOD | DONE | `totp.ts` (RFC 6238 vector verified), AES-256-GCM at rest, `Login.jsx`, `AccountSecurityModal.jsx`, P1 test | P1 |
| SEC-06 | Idle session timeout (configurable setting) | DONE | `idleTimeoutMinutes` in `College.settings` + `/refresh` check + P1 test | P1 |
| SEC-07 | Active sessions list & individual/all revoke UI | DONE | `GET/DELETE /auth/v2/sessions`, `AccountSecurityModal.jsx`, P1 test | P1 |
| SEC-08 | Passwordless activation codes & random temp pw | DONE | Student CSV template password col removed; `taskS2`, `teacher-import-hod`, P1 tests | P1 |
| SEC-09 | SMTP validation, queue retry, `mail:test`, provider docs | PARTIAL | Added `/notifications/failed-emails` UI + test; live SMTP send untested without creds | P1 |
| SEC-10 | CI green on GitHub (TS fixes, audit, secret scan, E2E) | PARTIAL | Local green; GitHub run `51970248177` still shows old unpushed `f44205b` | P1 |

### 4. UI Items (`UI-01` – `UI-09`)
| ID | Item | Status | Proof / Gap | Phase |
|---|---|---|---|---|
| UI-01 | Design system, tokens, light/dark, `/style-guide` | DONE | `docs/DESIGN_SYSTEM.md`, `shell-and-styleguide.spec.ts` | P6 |
| UI-02 | App shell (sidebar, Ctrl+K, mobile bottom bar, 360px) | DONE | `shell-and-styleguide.spec.ts` (3/3 pass) | P6 |
| UI-03 | Campus photos on login/signup (cropped, no upscale, GECWC sign) | DONE | 18 assets in `client/public/images/auth/*`, `authImages.ts` (≤66KB AVIF) | P6 |
| UI-04 | Admin dashboard premium UI | DONE | `AdminDashboard.jsx`, `HodsTab`, `AuditLogsTab`, `SettingsTab`, `ReportsTab` | P6 |
| UI-05 | HOD dashboard premium UI (incl. leave tab + visual timetable) | DONE | Leave tab (P4)+visual `TimetableGrid`+`FileDropzone` (`shell-and-styleguide.spec.ts`) | P6 |
| UI-06 | Teacher dashboard premium UI (tap-to-mark, offline, draft) | DONE | `StatCard`s, tap-to-mark cards, offline alert, draft save, sticky bar (`shell-and-styleguide.spec.ts` 360px) | P6 |
| UI-07 | Student dashboard premium UI (rings, calendar, past sems) | DONE | `ProgressRing`, `AttendanceBadge`, mobile cards, past-sem selector, PDF (`shell-and-styleguide.spec.ts` 360px) | P6 |
| UI-08 | Alumni read-only UI | DONE | `Layout` banner+`StudentDashboard` Read-Only portal title+badge (`p3-lifecycle` D6/C13/G7) | P6 |
| UI-09 | Guided setup checklist & Recycle bin UI | DONE | `AdminDashboard` live Guided Setup Checklist+`AuditLogsTab` Recycle Bin (P1) | P1/P6 |

### 5. Deployment & Ops Items (`OPS-01` – `OPS-08`)
| ID | Item | Status | Proof / Gap | Phase |
|---|---|---|---|---|
| OPS-01 | `/health`, `/ready`, request IDs, structured logs | DONE | `phase1.test.ts` + live `/ready` returns `database: up` | P8 |
| OPS-02 | `docker-compose.yml` + Dockerfiles (`npm ci`, non-root) | DONE | `docker-compose.prod.yml` + `USER node` + `npm ci` + healthchecks | P8 |
| OPS-03 | Split-domain HTTPS/cookie/CORS/proxy config verified | DONE | `COOKIE_SAMESITE` + `TRUST_PROXY` validated (`p8-deployment-readiness.test.ts`) + `DEPLOYMENT.md` | P8 |
| OPS-04 | Error-tracking hook (Sentry-ready) | DONE | `errorReporter.ts` wired into `errorHandler.ts` for 5xx only (`p8-deployment-readiness.test.ts`) | P8 |
| OPS-05 | k6 load tests executed (70/120 students, 500 teachers) | PARTIAL | `k6-attendance.js` expanded + Node bench `/ready` p95 `133.6ms`; `k6` CLI absent on host | P7 |
| OPS-06 | Complete docs suite & user manuals | DONE | `APP_WORKFLOW_GUIDE.md` cleaned, `LIFECYCLE.md`, `USER_MANUAL.md`, updated `RUNBOOK.md` | P7 |
| OPS-07 | Demo story seed (dev-only) + `docs/DEMO_SCRIPT.md` | DONE | `server/src/seeds/demoStory.ts` prod guard tested (`p8-deployment-readiness`) + `DEMO_SCRIPT.md` | P8 |
| OPS-08 | Pilot plan doc + final `docs/READINESS_REPORT.md` | DONE | `docs/PILOT_PLAN.md` + `docs/READINESS_REPORT.md` | P8 |

---

## Proposed New Dependencies (Require Approval on `CONTINUE`)

| Package | Workspace | Phase | One-line Reason |
|---|---|---|---|
| `pdfkit` + `@types/pdfkit` | `@attendance/server` | P5 | Generate register sheets, semester reports, defaulter lists, and student statements as PDFs (no headless Chrome, supports Devanagari TTF). |
| `otplib` | `@attendance/server` | P1 | Standard RFC 6238 TOTP secret generation & verification for optional 2FA on `college_admin` and `hod`. |
| `qrcode` + `@types/qrcode` | `@attendance/server` | P1 | Render authenticator setup QR code data URIs during TOTP enrollment. |
| `bullmq` + `ioredis` | `@attendance/server` | P7 | Optional Redis-backed persistent background queue so email batches and 2000-row imports survive restarts (Mongo/in-process fallback stays). |
| `@sentry/node` | `@attendance/server` | P8 | Optional error-tracking hook activated only when `SENTRY_DSN` is configured. |

*(Upgrade approval notes for P1: clearing the 5 allowlisted advisories in `security/audit-allowlist.json` requires either major upgrades `mongoose@8→9` and `zod@3→4`, or replacing `exceljs`; we will present exact impact in P1 before upgrading majors.)*

---

## Phase-by-Phase Execution Plan (`P1` – `P8`)

### P1 — Security, CI and trust foundations
- **Models/Migrations:** Add `totpEnabled`, `totpSecretEncrypted`, `lastActiveAt` to `User`; add `idleTimeoutMinutes`, `totpRequiredForAdmins`, `recycleBinRetentionDays` to `College.settings`; add `deviceLabel`/`lastUsedAt` to `RefreshToken`.
- **API:** `GET /auth/v2/sessions`, `DELETE /auth/v2/sessions/:id`, TOTP `/auth/v2/2fa/{setup,verify,disable}`; Recycle bin `GET /users/recycle-bin`, `POST /users/:id/restore`; `GET /notifications/failed-emails`; remove `password` column from student import template; tighten mass-assignment & max limits across v1 routes; add explicit `allowedDomains` check opt-in only.
- **UI:** Active sessions + Sign out all devices in Account menu; TOTP enrollment/challenge screen; Recycle bin tab in Admin; email failure list in Admin; remove `placeholder="e.g. GECWC"`.
- **Tests:** Full route × role × IDOR matrix test; G1–G7 + E7 tests; CSRF negative test; pending login block test; CLI reset test; logger JSON redaction assertion; push local fixes so GitHub Actions turns green.

### P2 — Staff and HOD changes (`A1–A10`, `B1–B4`, `B6`)
- **Models/Migrations:** Add `teacherNameSnapshot` on `AttendanceSession`; add `coTeacherIds` on `SubjectOffering`; add `DepartmentHeadAssignment` (`departmentId`, `userId`, `type: "primary"|"acting"`, `startDate`, `endDate`, `active`); add `PeriodSwapRequest` model; add `secondaryRoles` on `User` for HOD+Teacher view switching.
- **API:** Teacher reassignment preview/confirm + offboarding checklist; substitute approval workflow; period swap create/review; HOD handover & acting HOD assignment; role-switch token endpoint; last-admin protection guard; `no-teacher` offering warning endpoint.
- **UI:** Teacher reassignment wizard; Offboarding checklist; Substitute & period-swap UI; HOD handover panel; role view switcher in top bar.
- **Tests:** Scenarios `A1–A10`, `B1–B4`, `B6` + Playwright flows for teacher replacement and HOD handover.

### P3 — Semester, year and student lifecycle (`D1–D6`, `C1–C6`, `C13`, `B5`, `B7`)
- **Models/Migrations:** Add `AttendanceSnapshot` (frozen semester/student/subject summary); add `RolloverBatch` (snapshot + `undoUntil` + atomic lock key); add `StudentStatusHistory` (`lateral_entry`, `detained`, `repeat`, `dropout`, `tc`, `alumni`, `section_transfer`, `branch_transfer` with effective dates); add `alumniAccessDays` & `rolloverUndoWindowHours` to `College.settings`; support `sharedBranchCodes` on `SubjectOffering` (first-year common subjects).
- **API:** Semester close + snapshot freeze; promotion preview/commit/undo (atomic lock); new academic year copy; student transfer/detain/backlog/dropout/TC/duplicate-merge; alumni read-only middleware + auto-expiry check; `enrolledAt` & `exitDate` filtering.
- **UI:** Promotion wizard with exceptions & undo; Semester close screen; Academic year copy; Student lifecycle actions & duplicate merge; Alumni read-only dashboard banner.
- **Tests:** Scenarios `D1–D6`, `C1–C6`, `C13`, `B5`, `B7` + Playwright rollover-with-undo flow.

### P4 — Calendar, class events and history (`B8–B12`, `A5`, `A6`, `C8–C11`, `F1`, `F5`, `F9`, `D7`)
- **Models/Migrations:** Add `cancelled` status + `cancelReason`, `isLateEntry`, `flaggedHoliday` on `AttendanceSession`; add `condonationHours` / `alertThresholds` (e.g. `[80, 75]`) to `College.settings`; add `CondonationAdjustment` model.
- **API:** Fix `timetable.routes.ts:103` UTC → `Asia/Kolkata`; holiday post-marking flag + recompute; exam/event block; class cancel/restore; effective-dated timetable queries; optimistic `version` check (`409 Conflict` on concurrent save); leave approval tab + condonation API; past-semester selector API using `AttendanceSnapshot`; automated reminder & low-attendance alert jobs; monthly email snapshot binding.
- **UI:** Leave approval tab in `ApprovalsInbox`; Calendar event manager + holiday impact warning; Class cancel dialog; Student past-semester selector; Teacher late-entry indicators.
- **Tests:** Scenarios `B8–B12`, `A5`, `A6`, `C8–C11`, `F1`, `F5`, `F9`, `D7`.

### P5 — Reports and documents (`CORE-13..16`, `E1–E7`)
- **Models/Migrations:** Add `ImportJob` progress fields (`processed`, `total`, `status`) on `ImportBatch`.
- **API:** `pdfkit` generator with College letterhead, dept, semester, subject, month, teacher, and teacher/HOD/principal signature boxes + embedded Devanagari TTF font; register-style monthly PDF & Excel; defaulter PDF/Excel; teacher compliance scheduled-vs-marked API; final semester report PDF/Excel; student own attendance statement PDF; async chunked 2000-row import with progress polling + rollback UI endpoint.
- **UI:** Report generator center with preview/print/PDF/Excel; Teacher compliance UI; Import progress bar & one-click rollback button.
- **Tests:** Scenarios `E1–E7` (incl. 2000-row import, idempotency, rollback, Hindi/Devanagari UTF-8 round-trip, formula safety) + PDF/XLSX smoke & HOD scoping tests.

### P6 — Premium UI for every screen
- **UI:** Full redesign of `TeacherDashboard.jsx` (Today grouping, 3-tap tap-to-mark cards, all present default, sticky save bar, keyboard shortcuts, draft banner), `StudentDashboard.jsx` (progress rings, risk icons/labels, advice cards, calendar view, past semesters), `HodDashboard.jsx` (risk list, compliance cards, visual timetable builder), `AdminDashboard.jsx` (guided first-install checklist, charts), `Alumni` read-only view, drag-and-drop import dropzones.
- **Tests:** Playwright across desktop (`1280px`), `360px` mobile, `200%` zoom, light/dark mode, and Lighthouse mobile checks (Perf 90+, A11y 95+).

### P7 — Reliability, tests and documentation (`F2–F4`, `F6–F8`, `F10`, `CORE-22`, `OPS-05..06`)
- **Infra/Code:** IndexedDB offline attendance queue with pending-sync indicator & conflict resolution; `sessionStorage` draft preservation across token expiry; durable email/import queue (BullMQ+Redis or Mongo outbox fallback) preventing duplicate sends after restart; admin email bounce/failure viewer; atomic DB lock for rollover; `scripts/backup-restore-drill.mjs`; expanded `tests/load/k6-attendance.js` (70/120 students, 500 concurrent teachers).
- **Tests:** `tests/scenarios/` suite (1 test per scenario ID) + Playwright E2E flows (teacher replacement, HOD change, rollover+undo, correction, import errors, activation code, offline marking); run real k6 + restore drill and record numbers.
- **Docs:** Update `docs/APP_WORKFLOW_GUIDE.md` (remove stale BEU/super_admin), create `docs/LIFECYCLE.md`, user manuals (Admin/HOD, Teacher, Student), and 1-page First-Week Guide; verify `ARCHITECTURE`, `DATA_MODEL`, `SECURITY`, `VERIFICATION_RULES`, `API`, `RUNBOOK`, `INSTALL_FOR_YOUR_COLLEGE`.

### P8 — Deployment readiness and final proof (`OPS-02..04`, `OPS-07..08`)
- **Infra/Code:** Production `docker-compose.prod.yml`; switch Dockerfiles to `npm ci`; configurable `COOKIE_SAMESITE` (`lax` / `none`) for split web/API domains; optional Sentry error-tracking hook; verify `TRUST_PROXY` rate limiting; dev-only demo story seed (`server/src/seeds/demoStory.ts`, refuses `NODE_ENV=production`).
- **Docs:** `docs/DEPLOYMENT.md` (Render/Railway + Vercel + Atlas least-privilege DB user + IP allowlist + SMTP), `docs/DEMO_SCRIPT.md` (<5-min live demo), `docs/PILOT_PLAN.md` (parallel paper-register rules + teacher feedback form + success metrics), final `docs/READINESS_REPORT.md`.
- **Verification:** Full CI green, clean audit gate, demo story smoke run, pilot checklist sign-off.
