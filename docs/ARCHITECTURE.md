# Architecture — Single-College Attendance System

## Overview
Modular monolith built on Node.js, Express, TypeScript (incremental), Mongoose (MongoDB), React + Vite (PWA), and shared Zod schemas (`packages/shared`).

Each college runs its own separate installation. Internal `collegeId` scoping (`tenantPlugin` + `AsyncLocalStorage`) is retained in the data layer so data access remains strictly scoped and future multi-college expansion stays possible.

```mermaid
flowchart TB
    Client["React + Vite PWA (Light/Dark + Dynamic College Branding)"] --> Edge["Helmet + CORS Allowlist + RateLimit + MongoSanitize + RequestID"]
    Edge --> Auth["Auth v2 (JWT + Refresh Cookie) + RBAC Matrix (4 Roles) + AsyncLocalStorage"]
    Auth --> Mods["Feature Modules: setup | auth | colleges | academics | users | timetable | attendance | imports | notifications | reports | audit"]
    Mods --> Scope["tenantPlugin + BaseRepository (internal collegeId scoping)"]
    Scope --> Mongo[("MongoDB")]
    Mods --> Queue["JobQueueManager (In-Process Dev Fallback / Redis Ready)"]
```

## Key Principles
1. **Single-College Singleton**: `College.singletonKey = "primary"` (unique index) + service-layer guard ensures only one college can exist per installation.
2. **One-Time First-Run Setup**: `/api/v1/setup` creates the single college + first `college_admin` atomically (guarded by `SETUP_TOKEN`) and permanently returns `404` afterwards.
3. **4 Roles**: `college_admin`, `hod` (department-scoped), `teacher` (offering-scoped), `student` (self-scoped).
4. **Session + Summary Attendance Pattern**: `AttendanceSession` stores one document per class held; `AttendanceSummary` caches `student × offering` stats.
5. **Immutable Audit Trail**: `AuditLog` rejects updates and deletes at the Mongoose hook layer.

## Roadmap
University-wide multi-college mode (central Super Admin + multiple colleges in one instance) is a possible future feature and is **NOT implemented** in this version.
