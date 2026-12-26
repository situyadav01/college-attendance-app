# Deployment Guide

## Recommended Stack
- **Database**: MongoDB Atlas (M0/M10+, replica set enabled, daily snapshots)
- **Redis**: Upstash Redis or managed Redis (optional in dev; recommended for multi-instance prod)
- **API**: Render / Railway (Docker build from `server/Dockerfile`)
- **Web / PWA**: Vercel (build `client`, set `VITE_API_URL=https://api.your-domain.edu/api/v1`)

## Required Production Environment Variables (API)
- `NODE_ENV=production`
- `PORT=5000`
- `MONGO_URI=<atlas-connection-string>`
- `REDIS_URL=<redis-connection-string>` (optional)
- `JWT_SECRET=<random 32+ char secret>`
- `ADMIN_SECRET=<random 16+ char secret>`
- `CLIENT_URL=https://your-app.vercel.app` (NO wildcards)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`

## Docker Compose (Self-Hosted / Staging)
```bash
JWT_SECRET="replace_with_32_plus_char_random_secret" \
ADMIN_SECRET="replace_with_admin_secret" \
docker compose up --build -d
```
- Web UI: `http://localhost:8080`
- API Health: `http://localhost:5000/health`
- Swagger Docs: `http://localhost:5000/api/v1/docs`
