# API Reference (`/api/v1`)

Interactive OpenAPI 3.0 documentation is served live at:
- Swagger UI: `GET /api/v1/docs`
- OpenAPI JSON: `GET /api/v1/docs.json`

## System & First-Run Setup
- `GET /health` — liveness probe (`200`)
- `GET /ready` — readiness probe checking MongoDB (`200` / `503`)
- `GET /api/v1/setup/status` — public initialization & branding metadata (`initialized`, `college: { name, code, city, logoUrl }`)
- `POST /api/v1/setup` — one-time college + first admin creation (requires `SETUP_TOKEN`, permanently `404` once initialized)

## v2 Modular Endpoints (`/api/v1`)
- **Auth v2**: `/auth/v2/{login, refresh, logout, register, claim, verify-otp, resend-otp, forgot-password, reset-password, change-password, me}`
- **College**: `/colleges/me` (`GET`), `/colleges/me/settings` (`PATCH` — `college_admin` only)
- **Academics**: `/academics/{departments, sessions, batches, batches/:id/rollover, semesters/:id/close, sections, subject-master, offerings, offerings/:id/enrollments}`
- **Users**: `/users` (`GET`, `POST` create admin/hod/teacher, `GET /pending/count`, `POST /:id/approve`, `POST /:id/reject`, `DELETE /:id` soft-delete)
- **Timetable**: `/timetable/{slots, today, calendar, substitutes}`
- **Attendance**: `/attendance/{approvals/counts, sessions, sessions/:id/approve-extra, summary/me, summary/offering/:offeringId, corrections, corrections/:id/review, leaves, leaves/:id/review, reconcile}`
- **Imports**: `/imports` (`GET`, `GET /templates/:type`, `POST /preview`, `GET /:id/errors.csv`, `POST /:id/commit`, `POST /:id/rollback`)
- **Notifications**: `/notifications` (`GET`, `PATCH /:id/read`, `POST /read-all`, `POST /announcements`, `GET /delivery-logs`)
- **Reports**: `/reports/{overview, low-attendance, compliance}`
- **Audit**: `/audit` (`GET`, `GET /:id`)
