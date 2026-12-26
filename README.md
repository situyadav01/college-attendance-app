# College Attendance Management System

A production-oriented MERN + TypeScript monorepo (`packages/shared`, `server`, `client`) designed for a **single engineering college installation**. Each college runs its own isolated copy with its own MongoDB database, branding, and attendance rules.

## Quick Start
See the complete step-by-step installation guide in [docs/INSTALL_FOR_YOUR_COLLEGE.md](docs/INSTALL_FOR_YOUR_COLLEGE.md).

```bash
npm install
cp server/.env.example server/.env
cp client/.env.example client/.env
# Edit server/.env (MONGO_URI, JWT_SECRET, ADMIN_SECRET, SETUP_TOKEN)
npm run dev:server   # http://localhost:5000 (Swagger: /api/v1/docs)
npm run dev:client   # http://localhost:5173 (First-run setup: /setup)
```

For local testing on a fresh DB, you can optionally load one demo college (`NODE_ENV` must not be `production`):
```bash
cd server && npm run seed
```

## Verify Everything
```bash
npm run build
npm run typecheck
npm run lint
npm test
```

## Documentation
- [Install for Your College](docs/INSTALL_FOR_YOUR_COLLEGE.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Data Model & Indexes](docs/DATA_MODEL.md)
- [Verification Rules](docs/VERIFICATION_RULES.md)
- [Security & RBAC](docs/SECURITY.md)
- [API Reference](docs/API.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Operations Runbook](docs/RUNBOOK.md)

## Roadmap
A central university-wide multi-college mode (multiple colleges + Super Admin in one instance) is a possible future feature and is **NOT implemented**.
