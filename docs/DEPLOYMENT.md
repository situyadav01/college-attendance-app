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
- `SMTP_ENABLED=true`, `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` *(required in production; set `ALLOW_NO_SMTP=true` ONLY for explicit offline pilots — see `docs/EMAIL_SETUP.md`)*
- `DOMAIN=attendance.yourcollege.edu` *(used by `Caddyfile` when running the single-VPS TLS profile)*

## 4. Production Docker Compose (Single College Server)
```bash
# Behind your own reverse proxy / load balancer (web on port 80)
docker compose -f docker-compose.prod.yml up --build -d

# Built-in automatic HTTPS via Let's Encrypt (Caddyfile)
DOMAIN=attendance.yourcollege.edu docker compose -f docker-compose.prod.yml --profile tls up --build -d
```
- Readiness check: `GET /ready` (`200 { status: "ready" }`)
- Web UI: `client/nginx.conf` serves gzipped immutable assets with `server_tokens off`, security headers, `*.map` blocked, and `build.sourcemap = false`.
- **Hindi / Devanagari PDF font on Linux:** mount or bundle `NotoSansDevanagari-Regular.ttf` at `/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf` (or `server/assets/fonts/NotoSansDevanagari-Regular.ttf`) for Devanagari glyphs in generated PDFs.

## 5. Production Preflight Check
Run the read-only preflight validator before launching on any real environment (never prints secrets or personal emails):
```bash
npm run prod:preflight
# Or check environment & audit allowlist expiry only (no DB connection):
node scripts/prod-preflight.mjs --env-only
```
It verifies `NODE_ENV=production`, secret strength, HTTPS `CLIENT_URL`, `TRUST_PROXY >= 1`, `ENABLE_API_DOCS=false`, SMTP config, unexpired `security/audit-allowlist.json` entries, exactly 1 `College`, **zero `@demo.edu` accounts**, and active admin count (warning if 2FA is not enabled).

## 6. First-Time College Launch Steps
1. Open `https://attendance.yourcollege.edu/setup`, enter `SETUP_TOKEN`, college name, short code, city, and first **College Admin** account. *(Route permanently locks to `404` after success.)*
2. Sign in as **College Admin → Settings** → set logo URL, minimum `%`, edit window, idle timeout, and alert thresholds.
3. Open **HODs & Staff** → create one HOD account per department.
4. Each **HOD** imports **Teachers** and **Students** via Excel (`Preview → Commit → Print Activation Sheet`).
5. Students activate via **Claim account** using their one-time `XXXX-XXXX` code and set their own password.
6. Run `npm run mail:test -- --to your-email@gmail.com` inside `server/` to verify SMTP delivery.
