# Academic & People Lifecycle Guide

All lifecycle operations preserve historical accuracy: past attendance records never change retroactively when staff leave, timetables update, or batches promote.

## 1. Staff & HOD Changes (`P2`)
- **Teacher Replacement (`POST /api/v1/staff/teachers/reassign/{preview,confirm}`):** Moves offerings, future timetable slots, and pending requests to a replacement teacher from an effective date. Past `AttendanceSession` documents keep `teacherNameSnapshot`. Optionally deactivates the outgoing account and revokes all active tokens.
- **Unassigned Subject Warning (`GET /api/v1/staff/warnings/unassigned-subjects`):** Alerts Admin & HOD when an offering has no teacher; marking is blocked until assigned.
- **Substitute Teacher & Period Swaps:** Department-scoped substitute assignments and teacher-initiated one-day period swaps (`POST /api/v1/staff/swaps`). HOD approval creates two substitute entries automatically.
- **Co-teaching:** Multiple teachers (`coTeacherIds`) can mark theory/lab offerings.
- **HOD Handover & Acting HOD (`POST /api/v1/staff/hods/handover`):** Dated primary or acting assignment; outgoing HOD tokens are revoked immediately and pending approvals count transfers cleanly.
- **Dual-role View Switch (`POST /api/v1/auth/v2/switch-view`):** HODs with `secondaryRoles: ["teacher"]` can toggle cleanly between HOD and Teacher views.
- **Last-Admin Protection:** The last active `college_admin` cannot be deleted or demoted.

## 2. Semester Close, Rollover & Academic Year (`P3`)
- **Semester Close (`POST /api/v1/lifecycle/semesters/:id/close`):** Locks attendance sessions and writes immutable `AttendanceSnapshot` rows per student and offering.
- **Batch Promotion / Graduation Wizard (`POST /api/v1/lifecycle/rollover/{preview,commit,undo}`):**
  - Previews counts and detained exceptions.
  - Uses an atomic unique partial `lockKey` (`409 Conflict` prevents double-click races).
  - Stores previous state snapshots so admins/HODs can **Undo** within `rolloverUndoWindowHours` (default 72h).
  - Optionally clones offerings (zero attendance copied) into the next semester.
- **Graduation to Alumni:** Sets `status: "alumni"`, `isReadOnly: true`, and `alumniUntil` (`alumniAccessDays`, default 180). Active alumni have GET-only access; expired alumni are blocked from login and API (`403`).
- **New Academic Year Copy (`POST /api/v1/lifecycle/academic-year/copy`):** Clones offerings and timetable slots for odd/even terms into a new session without copying attendance.

## 3. Student Lifecycle (`P3` & `P4`)
- **Late Admission (`lateral_entry`):** Sets explicit `Enrollment.startDate` (`YYYY-MM-DD`); earlier sessions are excluded from totals.
- **Dropout / TC (`dropout`, `tc`):** Sets `exitDate`, deactivates login, revokes sessions, sets `Enrollment.endDate`; future sessions excluded.
- **Detained / Repeat / Backlog:** Sets `repeatFlag` or creates `isBacklog: true` cross-semester enrollment.
- **Transfers & Corrections:** Effective-dated `section_transfer`, `branch_transfer`, and `semester_correction` (recomputes summaries) logged to `StudentStatusHistory`.
- **Duplicate Merge (Admin only):** Moves enrollments & correction requests onto the primary account, soft-deletes the duplicate, audits everything.

## 4. Calendar & Events (`P4`)
- **Post-Marking Holiday:** Declaring a holiday over already-marked sessions flags them (`flaggedHoliday: true`) and recomputes summaries; deleting the holiday restores them.
- **Exam Days:** Automatically pause attendance marking when `pauseAttendanceOnExams` is enabled.
- **Class Cancel / Restore:** Cancelled classes carry a reason and never count as held.
- **Condonation Adjustments:** HOD/Admin-approved attendance credits capped at `held`, fully audited and notified.
- **Past Semesters:** Students view each closed semester separately via frozen `AttendanceSnapshot` rows; monthly emails support frozen snapshot mode after promotion.
