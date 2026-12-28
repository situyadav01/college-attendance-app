# 5-Minute Live Demo Script

> Use a **non-production database** seeded with `cd server && npx tsx src/seeds/demoStory.ts`. Never run `demoStory.ts` on production.

1. **0:00 – Branded First Impression (`/login`):**
   - Show the college portrait, dynamic college name/logo loaded from Settings, and mobile-responsive login layout.
2. **0:45 – Admin Overview & Guided Checklist (`/college-admin`):**
   - Log in as College Admin. Point out **Guided Setup Checklist**, unassigned-subject warning banner, **Reports** (PDF Register, Defaulter List, Teacher Compliance, Final Semester Report with letterhead & signatures), and **Audit Logs** (`Audit History` | `Recycle Bin` | `Failed Emails`).
3. **1:45 – HOD Handover & Teacher Replacement (`/college-admin` → `HODs & Staff` / `/hod` → `Teachers`):**
   - Show **HOD Handover** (primary/acting assignment, old tokens revoked immediately).
   - Switch to HOD → **Teachers** → **Reassign & Offboard**: preview moving `Prof. Outgoing`'s subject to `Prof. Incoming`, highlight that past sessions keep `teacherNameSnapshot`.
4. **2:45 – Semester Rollover with Undo (`/college-admin` → `Settings` → `Rollover & Academic Year`):**
   - Select batch `2k24-28 (Sem 3)` → click **Preview rollover** (shows counts + offerings to copy).
   - Commit rollover (atomic lock prevents double-click) → show **Rollover History** → click **Undo** to restore previous state cleanly.
5. **3:45 – Teacher 3-Tap Marking & Offline Queue (`/teacher`):**
   - Show **Today** StatCards → open **Mark Attendance** → tap large Present/Absent cards → show sticky save bar and draft/offline queue safety.
6. **4:20 – Student Past Semester & Statement PDF (`/student`):**
   - Show **ProgressRing**, risk badges & advice, switch semester dropdown to `Sem 2 · 2025-26 (Frozen)`, and download the official **Attendance Statement (PDF)**.
