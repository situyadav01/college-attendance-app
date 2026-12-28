# Operations Runbook

## Health Checks & Monitoring
- Liveness: `GET /health` → `200 { status: "ok" }`
- Readiness: `GET /ready` → `200 { status: "ready" }` (`503` if MongoDB is disconnected)
- Logs: structured JSON (`pino`) with `X-Request-Id` header and PII/secret redaction (`REDACT_PATHS`).

## Common Operational Tasks
1. **Single-college demo seed (refuses `NODE_ENV=production`):**
   `cd server && npm run seed`
2. **Reset a locked-out College Admin password (CLI only):**
   `cd server && npm run admin:reset-password -- --email admin@yourcollege.edu`
3. **Test SMTP email delivery:**
   `cd server && npm run mail:test -- --to you@gmail.com`
4. **Reconcile Attendance Summaries:**
   `POST /api/v1/attendance/reconcile` (College Admin) with `{ "autoFix": true }`.
5. **Durable Background Job Recovery:**
   Jobs persisted via `jobQueue.enqueueDurable(...)` are stored in MongoDB `JobOutbox` with unique sparse `idempotencyKey`. Call `jobQueue.recoverPendingJobs()` after an unplanned restart to retry stalled jobs without duplicate sends.
6. **Backup & Restore Verification Drill (works without `mongodump`):**
   - Capture manifest & checksums (read-only): `node scripts/backup-restore-drill.mjs --out backup-manifest.json`
   - Verify restored DB counts, SHA-256 digests & avg attendance %: `node scripts/backup-restore-drill.mjs --verify backup-manifest.json`
   - Full binary backup/restore (when MongoDB Database Tools are installed):
     - Backup: `mongodump --uri="$MONGO_URI" --archive=backup-$(date +%F).gz --gzip`
     - Restore: `mongorestore --uri="$MONGO_URI" --archive=backup-YYYY-MM-DD.gz --gzip --drop`
7. **Load Testing:**
   - Full k6 suite (requires k6 CLI): `k6 run -e BASE_URL=http://localhost:5000 -e STUDENT_TOKEN=... -e TEACHER_TOKEN=... -e OFFERING_ID=... -e STUDENT_IDS=id1,id2 tests/load/k6-attendance.js`
   - Local HTTP latency benchmark (Node): `node scripts/bench-local.mjs`
8. **Rollback an erroneous Excel import:**
   `POST /api/v1/imports/:batchId/rollback` (or click **Rollback** under Recent Import Batches).
9. **Offline Queue Troubleshooting (Teacher):**
   Pending sessions live in browser `localStorage` under `attendance_offline_queue_v1`. They sync automatically on reconnect or via the **Sync now** button. Conflicts (`409`) stay queued with the server message for manual review.
