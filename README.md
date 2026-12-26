# BEU College Attendance Management System (Multi-Tenant)

Production-oriented MERN + TypeScript monorepo (`packages/shared`, `server`, `client`) designed for engineering colleges affiliated to **Bihar Engineering University (BEU)**.

## 10-Minute Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```
Edit `server/.env` with your `MONGO_URI`, a strong `JWT_SECRET` (16+ chars dev, 32+ chars prod), and `ADMIN_SECRET` (8+ chars).

### 3. Seed demo data (2 isolated colleges)
```bash
npm run build:shared
cd server && npx tsx src/seeds/seed.ts
```
Demo logins created:
- **Super Admin**: `superadmin@beu-platform.edu` / `SuperAdmin123`
- **College A (GEC-DEMO)**: `admin.gec@demo.edu` | `hod.cse.gec@demo.edu` | `teacher.gec@demo.edu` | `student1.gec@demo.edu` (`Password123`)
- **College B (BCE-DEMO)**: `admin.bce@demo.edu` | `hod.cse.bce@demo.edu` | `teacher.bce@demo.edu` | `student1.bce@demo.edu` (`Password123`)

### 4. Run dev servers
```bash
npm run dev:server   # http://localhost:5000 (docs at /api/v1/docs)
npm run dev:client   # http://localhost:5173 (style guide at /style-guide)
```

### 5. Verify everything
```bash
npm run build
npm run typecheck
npm run lint
npm test
```

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [Data Model & Indexes](docs/DATA_MODEL.md)
- [Verification Rules](docs/VERIFICATION_RULES.md)
- [Security & RBAC](docs/SECURITY.md)
- [API Reference](docs/API.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Operations Runbook](docs/RUNBOOK.md)
