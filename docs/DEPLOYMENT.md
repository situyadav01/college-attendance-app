# Deployment Guide (Small College & Cloud)

## 1. Recommended Stack
- **Database:** MongoDB Atlas (M0 free tier for pilot; M10+ with daily backups for production).
- **API:** Render or Railway (Docker build from `server/Dockerfile`, non-root `USER node`).
- **Web / PWA:** Vercel (root directory `client`, env `VITE_API_URL=https://api.yourcollege.edu/api/v1`).
- **Optional Redis:** Upstash Redis (`REDIS_URL`). Without Redis, background jobs fall back safely to MongoDB `JobOutbox` + in-process retries.

## 2. MongoDB Atlas Hardening
1. Create a **dedicated least-privilege database user** (`readWrite` on `attendance_app` only — never Atlas project owner).
2. Restrict **Network Access IP allowlist** to your API host egress IPs (or VPC peering on M10+).
3. Keep TLS enabled (`mongodb+srv://...`), separate dev/staging/prod databases, and enable daily snapshots.

## 3. Production Environment Variables (API)
- `NODE_ENV=production`
- `PORT=5000`
- `MONGO_URI=<atlas-connection-string>`
- `JWT_SECRET=<random 32+ char secret>`
- `ADMIN_SECRET=<random 16+ char secret>`
- `SETUP_TOKEN=<one-time random token for /setup>`
- `CLIENT_URL=https://attendance.yourcollege.edu` (exact origin allowlist — **no wildcards**)
- `COOKIE_SAMESITE=none` *(use `none` for split Vercel web + Render/Railway API over HTTPS; use `lax` if served on the same domain)*
- `TRUST_PROXY=1` *(required behind Render/Railway/Nginx so rate limits read real client IPs)*
- `ENABLE_API_DOCS=false` *(keep Swagger off in production unless needed)*
- `SENTRY_DSN=` *(optional — plug in a Sentry adapter to capture 5xx errors)*
- `SMTP_ENABLED=true`, `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` *(see `docs/EMAIL_SETUP.md`)*

## 4. Production Docker Compose (Single College Server)
```bash
docker compose -f docker-compose.prod.yml up --build -d
```
- Readiness check: `GET /ready` (`200 { status: "ready" }`)
- Web UI: port `80` (place behind Caddy/Nginx TLS terminator for HTTPS)

## 5. First-Time College Launch Steps
1. Open `https://attendance.yourcollege.edu/setup`, enter `SETUP_TOKEN`, college name, short code, city, and first **College Admin** account. *(Route permanently locks to `404` after success.)*
2. Sign in as **College Admin → Settings** → set logo URL, minimum `%`, edit window, idle timeout, and alert thresholds.
3. Open **HODs & Staff** → create one HOD account per department.
4. Each **HOD** imports **Teachers** and **Students** via Excel (`Preview → Commit → Print Activation Sheet`).
5. Students activate via **Claim account** using their one-time `XXXX-XXXX` code and set their own password.
6. Run `npm run mail:test -- --to your-email@gmail.com` inside `server/` to verify SMTP delivery.
