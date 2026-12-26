# API Reference (`/api/v1`)

Interactive OpenAPI 3.0 documentation is served live at:
- Swagger UI: `GET /api/v1/docs`
- OpenAPI JSON: `GET /api/v1/docs.json`

## System Probes
- `GET /health` — liveness probe (200)
- `GET /ready` — readiness probe checking MongoDB connectivity (200 / 503)

## v2 Modular Endpoints (`/api/v1`)
- **Auth v2**: `/auth/v2/{login, refresh, logout, register, accept-invite, claim, verify-otp, resend-otp, forgot-password, reset-password, me}`
- **Colleges**: `/colleges` (`GET`, `POST`, `GET /stats/platform`, `GET /me`, `PATCH /me/settings`, `GET/PATCH /:id`, `POST /:id/invite-admin`)
- **Academics**: `/academics/{departments, sessions, batches, batches/:id/rollover, semesters/:id/close, sections, catalog, offerings, offerings/:id/enrollments}`
- **Users**: `/users` (`GET`, `GET /pending/count`, `POST /:id/approve`, `POST /:id/reject`, `DELETE /:id` soft-delete)
- **Timetable**: `/timetable/{slots, today, calendar, substitutes}`
- **Attendance**: `/attendance/{sessions, sessions/:id/approve-extra, summary/me, summary/offering/:offeringId, corrections, corrections/:id/review, leaves, leaves/:id/review, reconcile}`
- **Imports**: `/imports` (`GET`, `GET /templates/:type`, `POST /preview`, `GET /:id/errors.csv`, `POST /:id/commit`, `POST /:id/rollback`)
- **Notifications**: `/notifications` (`GET`, `PATCH /:id/read`, `POST /read-all`, `POST /announcements`, `GET /delivery-logs`)
- **Reports**: `/reports/{overview, low-attendance, compliance}`
- **Audit**: `/audit` (`GET`, `GET /:id`)

Legacy MVP routes remain mounted under `/api/v1/{auth,admin,teacher,student}` and deprecated `/api/*` (`Deprecation: true`).
