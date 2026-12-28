# College Pilot Plan (1 Branch, 1 Semester)

## Scope
- **Pilot cohort:** 1 department (e.g., CSE), 1 semester (e.g., Sem 3), 5–8 faculty members, 60–120 students.
- **Duration:** 4 weeks running **in parallel with the paper register**.

## Parallel-Run Rules
1. Teachers mark the **paper register first** (or immediately after class) and enter the digital session within the **3-day edit window**.
2. Every Friday, the HOD runs **Monthly Register PDF** and compares totals against the physical register.
3. Discrepancies are corrected through **Correction Requests** (never silent edits) so every fix is audited.
4. Keep daily read-only backups via `node scripts/backup-restore-drill.mjs --out manifest-YYYY-MM-DD.json`.

## Teacher Feedback Form (End of Week 2 & Week 4)
Rate 1–5 (1 = Poor, 5 = Excellent):
- Time taken to mark a 60-student class on mobile (`target: < 60 sec`)
- Clarity of Today view & tap-to-mark cards
- Reliability when classroom network is weak (`Pending sync` indicator)
- Ease of reviewing student correction requests
- What is the #1 friction point to fix before college-wide rollout?

## Success Measures (Go / No-Go Gate for Full College Rollout)
- **Accuracy:** `>= 99.5%` match between digital register and physical paper register.
- **Compliance:** `>= 90%` of scheduled classes marked within 48 hours.
- **Reliability:** `0` lost attendance records and `0` cross-department data leaks.
- **Satisfaction:** Average teacher rating `>= 4.0 / 5.0` and zero unresolved critical bugs.
