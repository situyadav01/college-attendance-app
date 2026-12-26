# Data Model — Multi-Tenant Schema & Indexes

All tenant-owned collections include `collegeId: ObjectId (required, immutable)` enforced by `tenantPlugin`, with every compound index starting with `collegeId: 1`.

| Collection | Scope | Unique / Key Indexes | Est. Growth (1 College / yr) | Purpose |
|---|---|---|---|---|
| `College` | Global | `{ code: 1 }` unique | ~38 total | Tenant config & BEU settings |
| `Department` | Tenant | `{ collegeId: 1, code: 1 }` unique | ~5–10 | Branches (CSE, ECE, ME, CE, EE) |
| `AcademicSession` | Tenant | `{ collegeId: 1, label: 1, term: 1 }` unique | ~2/yr | Odd/even academic sessions |
| `Batch` | Tenant | `{ collegeId: 1, departmentId: 1, label: 1 }` unique | ~5–20 | Student cohorts (e.g. `2k25-29`) |
| `Semester` | Tenant | `{ collegeId: 1, academicSessionId: 1, number: 1 }` unique | ~8–16/yr | Open/closed lock tracking |
| `Section` | Tenant | `{ collegeId: 1, batchId: 1, semesterNumber: 1, name: 1 }` unique | ~20–60 | Theory sections & lab groups (A1/A2) |
| `User` | Global/Tenant | `{ email: 1 }` unique, `{ collegeId: 1, role: 1, status: 1 }` | ~1,100 | Auth identity & lifecycle |
| `StudentProfile` | Tenant | `{ collegeId: 1, rollNo: 1 }` unique, `{ collegeId: 1, beuRegNo: 1 }` sparse unique | ~1,000 | Academic profile & guardian email |
| `TeacherProfile` | Tenant | `{ collegeId: 1, userId: 1 }` unique, `{ collegeId: 1, employeeCode: 1 }` sparse unique | ~60 | Department & load limits |
| `RefreshToken` | Global | `{ tokenHash: 1 }` unique, TTL `{ expiresAt: 1 }` | ~10k rolling | Rotation & reuse detection |
| `AuthToken` | Global | `{ tokenHash: 1 }` unique, TTL `{ expiresAt: 1 }` | ~5k rolling | Invites, OTPs, password resets |
| `SubjectCatalog` | Global | `{ code: 1, branchCode: 1, semester: 1, syllabusVersion: 1 }` unique | ~300–500 | Shared BEU common syllabus |
| `SubjectOffering` | Tenant | `{ collegeId: 1, academicSessionId: 1, code: 1, sectionId: 1 }` unique | ~150–300/yr | Taught subject per section/teacher |
| `Enrollment` | Tenant | `{ collegeId: 1, offeringId: 1, studentId: 1 }` unique | ~6k–10k/yr | Supports electives & repeaters |
| `TimetableSlot` | Tenant | Unique on `{ sectionId, day, period }` AND `{ teacherId, day, period }` | ~500–1,000/yr | Prevents class & teacher clashes |
| `CalendarEvent` | Tenant | `{ collegeId: 1, date: 1, type: 1 }` | ~30–60/yr | Holidays, exams, events |
| `SubstituteAssignment` | Tenant | `{ collegeId: 1, timetableSlotId: 1, date: 1 }` unique | ~200–500/yr | Substitute teacher overrides |
| `AttendanceSession` | Tenant | `{ collegeId: 1, offeringId: 1, date: 1, period: 1 }` unique | ~6k–18k/yr | 1 doc per class held (embedded records) |
| `AttendanceSummary` | Tenant | `{ collegeId: 1, studentId: 1, offeringId: 1 }` unique | ~6k–10k/yr | Fast dashboard reads (<200ms) |
| `AttendanceCorrectionRequest` | Tenant | `{ collegeId: 1, status: 1, targetApprover: 1 }` | ~500–2,000/yr | Student/teacher correction workflow |
| `LeaveRequest` | Tenant | `{ collegeId: 1, departmentId: 1, status: 1 }` | ~500–2,000/yr | Student medical/official leaves |
| `ImportBatch` | Tenant | `{ collegeId: 1, fileHash: 1, type: 1 }` | ~20–100/yr | Idempotent imports & rollback |
| `AuditLog` | Tenant/Global | `{ collegeId: 1, createdAt: -1 }` | ~50k–150k/yr | Append-only immutable audit trail |
| `Notification` | Tenant | `{ collegeId: 1, recipientId: 1, readAt: 1, createdAt: -1 }` | ~30k–100k/yr | In-app/email delivery logs |

## Migration from MVP Schema
Run dry-run first:
```bash
cd server
npx tsx src/migrations/001_mvp_to_v2_sessions.ts --dry-run
npx tsx src/migrations/001_mvp_to_v2_sessions.ts --apply
```
The script verifies `0` percentage deltas between old per-student `Attendance` records and new `AttendanceSession` + `AttendanceSummary` aggregates before applying.
