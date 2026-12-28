# Complete Workflow & Permissions Guide
## Single-College Attendance Management System

> This app runs for **one college per installation**. College name, short code, city, logo, and attendance rules are loaded from **College Settings** (never hardcoded). There is no central multi-college platform and no `super_admin` role.

---

## 1. Roles (4 Active Roles + Alumni Status)

```mermaid
flowchart TD
    CA["1. College Admin (/college-admin)"]
    HOD_C["2. HOD — CSE Dept (/hod)"]
    HOD_E["2. HOD — ECE Dept (/hod)"]
    T1["3. Teacher (/teacher)"]
    S1["4. Student (/student)"]
    AL["Alumni (read-only student window)"]

    CA -->|"Assigns/hands over HODs, settings, audit logs, college reports"| HOD_C
    CA -->|"Assigns/hands over HODs, settings, audit logs, college reports"| HOD_E
    HOD_C -->|"Manages dept students, teachers, subjects, timetable, approvals"| T1
    T1 -->|"Marks attendance, reviews student corrections"| S1
    S1 -->|"After graduation rollover"| AL
```

- **College Admin (`college_admin`):** Institution-wide overview, guided setup checklist, college reports (PDF/Excel), HOD assignments & handovers, immutable audit logs, Recycle Bin, Failed Emails log, College Settings, Academic Year copy & Semester Close.
- **HOD (`hod`, own department only):** Approvals inbox (Pending Users, Attendance Corrections, Extra Classes, Leave Requests), department Students (manual add, Excel import, lifecycle events), department Teachers (manual add, Excel import, reassign/offboard, substitutes & period swaps), Subjects (with co-teachers & shared first-year branches), Timetable (effective-dated), Reports & monthly email dispatch.
- **Teacher (`teacher`, assigned classes only):** Today view (grouped across sections/semesters), 3-tap Mark Attendance (with offline queue & draft preservation), Correction Requests review, Semester Report, My Timetable.
- **Student (`student`, self only):** Attendance dashboard (progress rings, risk indicators, advice, past frozen semester selector, PDF statement download), class History with correction requests, Leave Requests & My Requests, Timetable.
- **Alumni (`isReadOnly: true`):** Read-only access to own attendance history & statements until `alumniUntil` expires, after which login and API access are blocked automatically.

---

## 2. Authentication & Onboarding Flows

- **First-run Setup (`/setup`):** Available only while no `College` exists in the database and protected by `SETUP_TOKEN` from `.env`. Permanently returns `404` after creation.
- **Pre-registered / Excel-imported users (`/claim-account`):** Admin/HOD imports generate **no predictable password** — each user receives a one-time activation code (`XXXX-XXXX`), sets their own password, and becomes active immediately.
- **Self-signup (`/signup`):** Students/teachers submit a request with the college code and start as `pending`. They verify email OTP (`/verify-otp`), then **cannot log in until the HOD/Admin approves them**.
- **Security:** 15-minute access JWT stored **in memory only** + 7-day `httpOnly` rotating refresh cookie with reuse detection, CSRF Origin checks, idle timeout, active sessions list, optional TOTP 2FA for Admin/HOD, and 5-attempt login lockout.

---

## 3. Approvals, Corrections & Audit Flow

Every create/update/approve/reject/export/import/handover/restore action writes an immutable entry to `AuditLog` with secrets and PII redacted. Rejecting any pending user, correction, extra-class, or leave request requires a reason (minimum 3 characters).

- **Within edit window (default 3 days):** Teacher edits attendance directly (flagged `isLateEntry` if past today).
- **After edit window or locked semester:** Correction request submitted → reviewed by HOD/Admin → approved edits update `AttendanceSession`, recompute `AttendanceSummary`, notify the requester, and audit the decision.

---

## 4. Local URLs
- Web App: `http://localhost:5173/login`
- Style Guide: `http://localhost:5173/style-guide`
- API Readiness: `http://localhost:5000/ready`
- Swagger API Docs: `http://localhost:5000/api/v1/docs`
