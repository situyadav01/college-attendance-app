# Operations Runbook

## Health Checks & Monitoring
- Liveness: `GET /health` → `200 { status: "ok" }`
- Readiness: `GET /ready` → `200 { status: "ready" }` (returns `503` if MongoDB is disconnected)
- Logs: structured JSON (`pino`) with `requestId` header (`X-Request-Id`) for tracing errors.

## Common Operational Tasks
1. **Seed 2 isolated demo colleges**:
   `cd server && npx tsx src/seeds/seed.ts`
2. **Migrate MVP data to v2 schema**:
   - Dry-run: `npx tsx src/migrations/001_mvp_to_v2_sessions.ts --dry-run`
   - Apply: `npx tsx src/migrations/001_mvp_to_v2_sessions.ts --apply`
3. **Reconcile Attendance Summaries**:
   `POST /api/v1/attendance/reconcile` (College Admin) with `{ "autoFix": true }`.
4. **Backup & Restore (MongoDB)**:
   - Backup: `mongodump --uri="$MONGO_URI" --archive=backup-$(date +%F).gz --gzip`
   - Restore: `mongorestore --uri="$MONGO_URI" --archive=backup-YYYY-MM-DD.gz --gzip --drop`
   - Verify after restore: hit `/ready` and run `/api/v1/attendance/reconcile` with `autoFix: false` (expect `mismatchCount: 0`).
5. **Rollback an erroneous Excel import**:
   `POST /api/v1/imports/:batchId/rollback` (soft-deletes imported users and updates `AuditLog`).
