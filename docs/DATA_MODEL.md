# Data Model — Single-College Schema & Indexes

The data layer keeps `collegeId: ObjectId` scoping (`tenantPlugin`) on college-owned collections, with a unique `singletonKey: "primary"` index on `College` enforcing one college per installation.

| Collection | Unique / Key Indexes | Purpose |
|---|---|---|
| `College` | `{ singletonKey: 1 }` unique, `{ code: 1 }` unique | Single college branding (`name`, `code`, `city`, `logoUrl`) & settings (`minAttendancePct`, `editWindowDays`, `periodsPerDay`, `registrationNoRegex`) |
| `Department` | `{ collegeId: 1, code: 1 }` unique | Academic branches / departments |
| `AcademicSession` | `{ collegeId: 1, label: 1, term: 1 }` unique | Odd/even academic sessions |
| `Batch` | `{ collegeId: 1, departmentId: 1, label: 1 }` unique | Student cohorts |
| `Semester` | `{ collegeId: 1, academicSessionId: 1, number: 1 }` unique | Open/closed semester lock |
| `Section` | `{ collegeId: 1, batchId: 1, semesterNumber: 1, name: 1 }` unique | Theory sections & lab groups |
| `User` | `{ email: 1 }` unique, `{ collegeId: 1, role: 1, status: 1 }` | Roles: `college_admin`, `hod`, `teacher`, `student` |
| `StudentProfile` | `{ collegeId: 1, rollNo: 1 }` unique, `{ collegeId: 1, registrationNo: 1 }` partial unique | Academic profile & optional generic `registrationNo` |
| `TeacherProfile` | `{ collegeId: 1, userId: 1 }` unique, `{ collegeId: 1, employeeCode: 1 }` partial unique | Department & load limits |
| `RefreshToken` | `{ tokenHash: 1 }` unique, TTL `{ expiresAt: 1 }` | Rotating refresh token family |
| `AuthToken` | `{ tokenHash: 1 }` unique, TTL `{ expiresAt: 1 }` | OTP & password reset tokens |
| `SubjectMaster` | `{ collegeId: 1, code: 1, branchCode: 1, semester: 1, syllabusVersion: 1 }` unique | College-owned subject master list |
| `SubjectOffering` | `{ collegeId: 1, academicSessionId: 1, code: 1, sectionId: 1 }` unique | Course taught in a section by a teacher |
| `Enrollment` | `{ collegeId: 1, offeringId: 1, studentId: 1 }` unique | Student × offering link |
| `TimetableSlot` | Unique on `{ sectionId, day, period }` AND `{ teacherId, day, period }` | Prevents class & teacher clashes |
| `CalendarEvent` | `{ collegeId: 1, date: 1, type: 1 }` | Holidays, exams, events |
| `SubstituteAssignment` | `{ collegeId: 1, timetableSlotId: 1, date: 1 }` unique | Substitute teacher overrides |
| `AttendanceSession` | `{ collegeId: 1, offeringId: 1, date: 1, period: 1 }` unique | 1 doc per class held |
| `AttendanceSummary` | `{ collegeId: 1, studentId: 1, offeringId: 1 }` unique | Fast dashboard summaries |
| `AttendanceCorrectionRequest` | `{ collegeId: 1, status: 1, targetApprover: 1 }` | Correction request workflow |
| `LeaveRequest` | `{ collegeId: 1, departmentId: 1, status: 1 }` | Student leave workflow |
| `ImportBatch` | `{ collegeId: 1, fileHash: 1, type: 1 }` | Idempotent imports (`rowErrors`) & rollback |
| `AuditLog` | `{ collegeId: 1, createdAt: -1 }` | Immutable append-only audit trail |
| `Notification` | `{ collegeId: 1, recipientId: 1, readAt: 1, createdAt: -1 }` | In-app/email delivery logs |

## Roadmap
Multi-college mode (sharing one database across multiple colleges) is a possible future feature and is **NOT implemented**.
