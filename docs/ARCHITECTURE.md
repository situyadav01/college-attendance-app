# Architecture — BEU Multi-Tenant College Attendance System

## Overview
Modular monolith built on Node.js, Express, TypeScript (incremental), Mongoose (MongoDB), React + Vite (PWA), and shared Zod schemas (`packages/shared`).

```mermaid
flowchart TB
    Client["React + Vite PWA (Light/Dark + Offline Queue)"] --> Edge["Helmet + CORS Allowlist + RateLimit + MongoSanitize + RequestID"]
    Edge --> Auth["Auth (JWT + Refresh) + RBAC Matrix + AsyncLocalStorage Tenant Context"]
    Auth --> Mods["Feature Modules: auth | colleges | academics | users | timetable | attendance | imports | notifications | reports | audit"]
    Mods --> Tenant["tenantPlugin + BaseRepository (enforces collegeId)"]
    Tenant --> Mongo[("MongoDB Atlas")]
    Mods --> Queue["JobQueueManager (BullMQ/Redis or In-Process Fallback)"]
    Queue --> Mongo
```

## Key Architectural Principles
1. **Centralized Multi-Tenancy**: `collegeId` is populated from the authenticated DB user inside `AsyncLocalStorage` (`server/src/core/context.ts`). Never trusted from request bodies/query params.
2. **Versioned Stateless API**: Primary routes under `/api/v1/*`, temporary deprecated `/api/*` aliases (`Deprecation: true`), health probes at `/health` and `/ready`.
3. **Standard Error Format**: `{ code, message, details?, requestId }`.
4. **Session + Summary Pattern**: `AttendanceSession` stores one document per class held (embedded student records); `AttendanceSummary` stores pre-aggregated `student x offering` stats for fast dashboard reads.
5. **Immutable Audit Trail**: Every mutation appends to `AuditLog`, whose update/delete Mongoose hooks reject modifications.

## Core Flows
- **Attendance Marking**: Teacher submits `POST /api/v1/attendance/sessions` → validates Zod `.strict()` → checks teacher ownership, holiday calendar, closed session, edit window, and enrollment → upserts `AttendanceSession` → updates `AttendanceSummary` → writes `AuditLog`.
- **Idempotent Imports**: Upload `.xlsx/.csv` → compute SHA-256 hash → duplicate hash returns existing batch → dry-run preview with downloadable error CSV → commit → optional one-click soft-delete rollback.
