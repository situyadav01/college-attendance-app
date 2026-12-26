# Complete Workflow & Permissions Guide
## Single-College Attendance Management System

> Updated for single-college mode (4 roles: `college_admin`, `hod`, `teacher`, `student`). Super Admin and multi-college mode have been removed; see `docs/INSTALL_FOR_YOUR_COLLEGE.md` for fresh setup.

This guide explains **who can do what, where to click, how everything connects, and why things behave the way they do** — in plain, simple language.

---

## 1. Big Picture: How This App Is Organized

One platform serves **many colleges** (multi-tenant). Inside each college, data is split by **department** (CSE, ECE, ME, CE, EE), **batch**, **semester**, and **subject**.

```mermaid
flowchart TD
    SA["1. Super Admin (Platform Owner)"]
    CA1["2. College Admin — GEC-DEMO (Patna)"]
    CA2["2. College Admin — BCE-DEMO (Bhagalpur)"]

    SA -->|"Creates colleges & invites admins"| CA1
    SA -->|"Creates colleges & invites admins"| CA2

    subgraph GEC["GEC-DEMO (Completely Isolated Data)"]
        HOD_C["3. HOD — CSE Dept"]
        HOD_E["3. HOD — ECE Dept"]
        T1["4. Teacher (own subjects only)"]
        S1["5. Student (own data only)"]
        CA1 --> HOD_C
        CA1 --> HOD_E
        HOD_C --> T1
        T1 --> S1
    end

    subgraph BCE["BCE-DEMO (Completely Isolated Data)"]
        HOD_B["3. HOD — CSE Dept"]
        T2["4. Teacher"]
        S2["5. Student"]
        CA2 --> HOD_B
        HOD_B --> T2
        T2 --> S2
    end
```

> [!IMPORTANT]
> **Hard isolation rule:** A `GEC-DEMO` user can **never** see `BCE-DEMO` data. Inside `GEC-DEMO`, the **CSE HOD** can **never** see **ECE** requests or students. A **Student** can only see their own attendance and requests.

---

## 2. The 5 Roles — What Each Person Can Do & Where

### Role 1: Super Admin (`super_admin`)
- **Login page redirects to:** `/super-admin`
- **Job:** Owns the entire platform across all BEU colleges.
- **Can do:**
  - View platform counts (how many colleges, active students, active teachers).
  - Create / suspend colleges and invite each college's first **College Admin** (API).
  - Manage the shared BEU **Subject Catalog** syllabus (API).
- **Cannot do:** Mark attendance, edit individual students' attendance, or browse student data by default.

### Role 2: College Admin (`college_admin`)
- **Login page redirects to:** `/college-admin`
- **Job:** Runs **one college** completely.
- **Tabs you see in the sidebar:**
  - **Home** — counts of active students, teachers, subjects, setup checklist, quick action buttons.
  - **Approvals** *(with live red count badge)* — approve or reject (reason required!) Pending Users, Attendance Corrections, and Extra-Class Requests across the whole college.
  - **Students** — add one student, **Upload Excel** (preview → import), search, filter by branch/semester chips, edit, reset password to roll no, bulk move semester / delete, **Download Excel** list.
  - **Teachers** — add or delete teacher logins.
  - **Subjects** — create subjects (code + name + branch + semester) and **assign a teacher**.
  - **Timetable** — pick branch + semester and fill Day × Period slots (Mon–Sat, P1–P8).
  - **Reports** — class-wise attendance table, filter `<75%`, **Download Excel**.
  - **Settings** — promote a batch to the next semester, manually trigger monthly attendance emails.
- **Cannot do:** Create new colleges or see any other college's data.

### Role 3: HOD — Head of Department (`hod`)
- **Login page redirects to:** `/hod`
- **Job:** Manages approvals & oversight for **one department only** (e.g., CSE).
- **Tabs you see in the sidebar:**
  - **Approvals** *(with live red count badge)* — 3 sub-tabs scoped strictly to their department:
    1. **Pending Users** (new student/teacher signups from their department)
    2. **Attendance Corrections** (student/teacher requests to change an attendance mark)
    3. **Extra-Class Requests** (extra classes submitted by department teachers)
    - Clicking **Reject** always opens a dialog requiring a reason (min 3 characters).
  - **Department** — directory of users inside their department + counts.
- **Cannot do:** See other departments' requests, change college-wide settings, or see other colleges.

### Role 4: Teacher (`teacher`)
- **Login page redirects to:** `/teacher`
- **Job:** Marks attendance for **their assigned subjects** and reviews student correction requests for their classes.
- **Tabs you see in the sidebar:**
  - **Today** — today's scheduled classes from the timetable with **Marked / Pending** status and a **Mark now / Edit** button.
  - **Mark Attendance** — pick **Subject**, **Date**, and **Period** → all students in that branch + semester appear (defaulted to **Present**) → tap pills to toggle **Present / Absent** → click **Save attendance**.
  - **Correction Requests** *(with badge count)* — approve or reject student correction requests for their classes (reason required on reject).
  - **Semester Report** — held / attended / % for every student in their subject (`<75%` highlighted in red).
  - **My Timetable** — weekly grid of their own classes.
- **Cannot do:** Add/delete users, edit other teachers' subjects, mark future dates (blocked in UI & API), or view audit logs.

### Role 5: Student (`student`)
- **Login page redirects to:** `/student`
- **Job:** Tracks their own attendance, requests corrections/leaves, and views notifications.
- **Tabs you see in the sidebar:**
  - **Attendance** — overall % card, low-attendance `<75%` red alert, today's classes, whole-semester or monthly view, progress bar per subject, exact **"you can miss N classes / attend next N classes"** math.
  - **History** — class-by-class attendance log (only their own status — never other students' records) with a **Request correction** button on every class.
  - **My Requests** — submit a **Leave request** (dates, type: medical/personal/official, reason) and view all submitted corrections & leaves with status (`pending` / `approved` / `rejected`) and any reviewer reason.
  - **Timetable** — weekly grid of their semester classes.
  - **Notifications Bell** *(top navbar)* — unread badge showing approval/rejection decisions and reviewer notes.
- **Cannot do:** Mark attendance, see classmates' attendance, or access any other role's route.

---

## 3. Permissions Matrix (Who Can Do What)

| Action | Super Admin | College Admin | HOD (own dept) | Teacher (own classes) | Student (self) |
|---|:---:|:---:|:---:|:---:|:---:|
| Create / view all colleges | ✅ | Own only | Own only | Own only | Own only |
| Upload students via Excel | — | ✅ | API ready | — | — |
| Create subjects & timetable | — | ✅ | API ready | — | — |
| Approve pending signups | — | ✅ (college) | ✅ (dept) | — | — |
| Mark attendance | — | — | — | ✅ | — |
| View own attendance % | — | — | — | — | ✅ |
| Request attendance correction | — | — | — | ✅ (via API) | ✅ (UI) |
| Approve / reject correction | — | ✅ (college) | ✅ (dept) | ✅ (own class) | — |
| Approve / reject extra class | — | ✅ (college) | ✅ (dept) | — | — |
| Submit leave request | — | — | — | — | ✅ |
| Approve / reject leave | — | ✅ (API) | ✅ (API) | — | — |
| View immutable audit logs | ✅ (API) | ✅ (API) | ✅ (API) | — | — |
| Send monthly report email | — | ✅ | — | — | — |

---

## 4. End-to-End College Workflow (Step by Step)

```mermaid
flowchart LR
    A["1. Admin adds Teachers"] --> B["2. Admin adds Students (1-by-1 or Excel Upload)"]
    B --> C["3. Admin adds Subjects & assigns Teacher"]
    C --> D["4. Admin builds Timetable (optional)"]
    D --> E["5. Teacher marks Attendance (Today / Mark Attendance)"]
    E --> F["6. Student views % & History"]
    F --> G{"Wrong mark?"}
    G -->|Yes| H["7. Student clicks Request correction"]
    H --> I["8. HOD or Teacher Approves / Rejects (reason required)"]
    I --> J["9. Notification bell + % updates automatically + AuditLog saved"]
    G -->|No| K["10. Admin Reports & Monthly Email (1st of month, 8 AM IST)"]
```

### Exact Steps When You Upload Students via Excel
1. **Admin → Students → Upload Excel**
   - Download template → fill `name, email, rollNo, branch, batch, semester` (password optional — blank defaults to roll no).
   - Click **Preview** → check green (valid) vs red (error/duplicate) rows → click **Import**.
2. **Admin → Subjects**
   - Add at least one subject matching the **exact Branch and Semester** of those uploaded students (e.g., `CSE` + `Sem 3`, `ECE` + `Sem 3`, etc.) and assign a Teacher.
3. **Admin → Timetable** *(optional, recommended)*
   - Add the subject to a Day + Period slot so it appears on the teacher's **Today** page.
4. **Teacher → Today / Mark Attendance**
   - Select Subject, Date, Period → toggle any Absent students → **Save attendance**.
5. **Reports**
   - Teacher checks **Semester Report**; Admin checks **Reports → Show report / Download Excel**.

---

## 5. Correction, Extra-Class & Pending-User Approval Flow

```mermaid
sequenceDiagram
    participant S as Student
    participant API as Backend (/api/v1)
    participant H as HOD (same dept) / Teacher
    participant DB as MongoDB Atlas

    S->>API: POST /attendance/corrections (reason min 5 chars)
    API->>DB: Save CorrectionRequest (status: pending)
    API->>DB: Write immutable AuditLog (correction_request.create)
    Note over H: Approvals badge count increments automatically
    H->>API: Review: Approve OR Reject (reason min 3 chars required)
    API->>DB: Update request status & reviewer info
    alt Approved
        API->>DB: Update AttendanceSession record & recompute AttendanceSummary %
    end
    API->>DB: Create in-app Notification for student
    API->>DB: Write immutable AuditLog (correction_request.approved/rejected)
    S->>API: Opens Notifications bell & Attendance tab
    Note over S: Sees decision + note + updated % immediately
```

---

## 6. How Login & Security Work (Auth v2)

```mermaid
flowchart LR
    L["User logs in (/login)"] --> V["POST /api/v1/auth/v2/login"]
    V -->|"Status = pending/suspended"| B["Blocked (403)"]
    V -->|"5 wrong passwords"| LK["15-min Account Lock"]
    V -->|"Valid"| T["Short 15-min Access JWT stored in MEMORY ONLY\n+ 7-day HttpOnly Refresh Cookie"]
    T --> R["Page refresh / 401 -> silent POST /auth/v2/refresh"]
    R --> O["Logout -> revokes refresh token family in MongoDB"]
```

**Public Auth Pages (linked from `/login`):**
- `/signup` — **Request account** (Student/Teacher only with `collegeCode`; starts as `pending` until HOD/Admin approves).
- `/pending-approval` — Message shown after signup + link to OTP verification.
- `/verify-otp` — Enter 6-digit email OTP (shown inline in dev mode since SMTP isn't configured yet).
- `/claim-account` — For students/teachers pre-registered by Excel import who want to verify their email.
- `/forgot-password` & `/reset-password` — Token-based reset (dev link shown inline).
- `/change-password` — Forced password change if `mustChangePassword` is true on first login.

> [!NOTE]
> Access tokens are **never** stored in `localStorage`. Only an `httpOnly` refresh cookie is used, keeping tokens safer from XSS attacks.

---

## 7. Important Thing to Know (Why Two Data Paths Currently Coexist)

Right now, the project has **both** the evolved MVP screens and the new v2 multi-tenant API running side-by-side:

| Feature / Screen | Backend Collections Used |
|---|---|
| Admin **Students / Teachers / Subjects / Timetable / Reports**, Teacher **Today / Mark Attendance / Semester Report** | Legacy `User` (branch/batch/semester strings), `Subject`, `Timetable`, `Attendance` |
| **Approvals Inbox**, **Teacher Correction Requests**, **Student History / My Requests**, **Notifications**, **Super Admin**, **HOD** | v2 `College`, `Department`, `SubjectOffering`, `Enrollment`, `AttendanceSession`, `AttendanceSummary`, `AttendanceCorrectionRequest`, `LeaveRequest`, `Notification`, `AuditLog` |

**What this means for testing right now:**
- The **students you uploaded via Excel** work immediately once you add matching **Subjects** in Admin → Subjects and mark attendance as Teacher.
- The **seeded demo students** (`student1–5.gec@demo.edu`, `student1–5.bce@demo.edu`) also have v2 `AttendanceSession` & `AttendanceSummary` records so you can test **History → Request Correction → HOD Approve → Notification → Live % Update** immediately.
- When you're ready, the next clean upgrade is unifying Admin/Teacher tabs onto the v2 `SubjectOffering` / `AttendanceSession` tables so **every** uploaded student automatically appears in both places.

---

## 8. All Live URLs & Demo Logins

- **Web App:** `http://localhost:5173/login`
- **Style Guide:** `http://localhost:5173/style-guide`
- **Swagger API Docs:** `http://localhost:5000/api/v1/docs`

| Role | College / Dept | Email | Password |
|---|---|---|---|
| Super Admin | Platform | `superadmin@beu-platform.edu` | `SuperAdmin123` |
| College Admin | `GEC-DEMO` | `admin.gec@demo.edu` | `Password123` |
| HOD (CSE) | `GEC-DEMO` / CSE | `hod.cse.gec@demo.edu` | `Password123` |
| HOD (ECE) | `GEC-DEMO` / ECE | `hod.ece.gec@demo.edu` | `Password123` |
| Teacher | `GEC-DEMO` / CSE | `teacher.gec@demo.edu` | `Password123` |
| Students 1–5 | `GEC-DEMO` / CSE | `student1.gec@demo.edu` … `student5.gec@demo.edu` | `Password123` |
| College Admin | `BCE-DEMO` | `admin.bce@demo.edu` | `Password123` |
| HOD (CSE) | `BCE-DEMO` / CSE | `hod.cse.bce@demo.edu` | `Password123` |
| HOD (ECE) | `BCE-DEMO` / ECE | `hod.ece.bce@demo.edu` | `Password123` |
| Teacher | `BCE-DEMO` / CSE | `teacher.bce@demo.edu` | `Password123` |
| Students 1–5 | `BCE-DEMO` / CSE | `student1.bce@demo.edu` … `student5.bce@demo.edu` | `Password123` |
