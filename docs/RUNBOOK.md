# Operations Runbook

## Health Checks & Monitoring
- Liveness: `GET /health` → `200 { status: "ok" }`
- Readiness: `GET /ready` → `200 { status: "ready" }` (`503` if MongoDB is disconnected)
- Logs: structured JSON (`pino`) with `X-Request-Id` header for tracing.

## Common Operational Tasks
1. **Single-college demo seed (refuses `NODE_ENV=production`):**
   `cd server && npm run seed`
2. **Reset a locked-out College Admin password (CLI only):**
   `cd server && npm run admin:reset-password -- --email admin@yourcollege.edu`
3. **Single-college cleanup migration:**
   - Dry-run: `npx tsx src/migrations/002_single_college_cleanup.ts --dry-run`
   - Apply: `npx tsx src/migrations/002_single_college_cleanup.ts --apply`
4. **Reconcile Attendance Summaries:**
   `POST /api/v1/attendance/reconcile` (College Admin) with `{ "autoFix": true }`.
5. **Backup & Restore (MongoDB):**
   - Backup: `mongodump --uri="$MONGO_URI" --archive=backup-$(date +%F).gz --gzip`
   - Restore: `mongorestore --uri="$MONGO_URI" --archive=backup-YYYY-MM-DD.gz --gzip --drop`
6. **Rollback an erroneous Excel import:**
   `POST /api/v1/imports/:batchId/rollback`
