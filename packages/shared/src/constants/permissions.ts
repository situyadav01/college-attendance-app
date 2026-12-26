import type { Role } from "./roles";

export type Resource =
  | "colleges"
  | "subject_catalog"
  | "academics"
  | "users"
  | "subject_offerings"
  | "enrollments"
  | "timetable"
  | "calendar_events"
  | "substitutes"
  | "attendance_sessions"
  | "attendance_summary"
  | "correction_requests"
  | "leave_requests"
  | "imports"
  | "reports"
  | "audit_logs"
  | "notifications";

export type Action = "create" | "read" | "update" | "delete" | "approve" | "export" | "manage";

export type CanonicalRole = "super_admin" | "college_admin" | "hod" | "teacher" | "student";

/** Maps legacy MVP `admin` role to `college_admin` */
export function normalizeRole(role: Role | string): CanonicalRole {
  if (role === "admin") return "college_admin";
  if (
    role === "super_admin" ||
    role === "college_admin" ||
    role === "hod" ||
    role === "teacher" ||
    role === "student"
  ) {
    return role;
  }
  return "student";
}

/**
 * Single source of truth for RBAC (resource x action x role).
 * Documented in docs/SECURITY.md and enforced by authorizePermission middleware.
 */
export const PERMISSION_MATRIX: Record<Resource, Partial<Record<Action, CanonicalRole[]>>> = {
  colleges: {
    create: ["super_admin"],
    read: ["super_admin", "college_admin", "hod", "teacher", "student"],
    update: ["super_admin", "college_admin"],
    manage: ["super_admin"],
  },
  subject_catalog: {
    create: ["super_admin"],
    read: ["super_admin", "college_admin", "hod", "teacher", "student"],
    update: ["super_admin"],
    delete: ["super_admin"],
  },
  academics: {
    create: ["college_admin", "hod"],
    read: ["college_admin", "hod", "teacher", "student"],
    update: ["college_admin", "hod"],
    delete: ["college_admin"],
    manage: ["college_admin"],
  },
  users: {
    create: ["college_admin"],
    read: ["college_admin", "hod", "teacher", "student"],
    update: ["college_admin", "hod"],
    delete: ["college_admin"],
    approve: ["college_admin", "hod"],
    manage: ["college_admin"],
  },
  subject_offerings: {
    create: ["college_admin", "hod"],
    read: ["college_admin", "hod", "teacher", "student"],
    update: ["college_admin", "hod"],
    delete: ["college_admin", "hod"],
  },
  enrollments: {
    create: ["college_admin", "hod"],
    read: ["college_admin", "hod", "teacher", "student"],
    update: ["college_admin", "hod"],
    delete: ["college_admin", "hod"],
  },
  timetable: {
    create: ["college_admin", "hod"],
    read: ["college_admin", "hod", "teacher", "student"],
    update: ["college_admin", "hod"],
    delete: ["college_admin", "hod"],
  },
  calendar_events: {
    create: ["college_admin", "hod"],
    read: ["college_admin", "hod", "teacher", "student"],
    update: ["college_admin", "hod"],
    delete: ["college_admin"],
  },
  substitutes: {
    create: ["college_admin", "hod"],
    read: ["college_admin", "hod", "teacher"],
    update: ["college_admin", "hod"],
    approve: ["college_admin", "hod"],
    delete: ["college_admin", "hod"],
  },
  attendance_sessions: {
    create: ["teacher"],
    read: ["college_admin", "hod", "teacher", "student"],
    update: ["college_admin", "hod", "teacher"],
    delete: ["college_admin"],
    approve: ["college_admin", "hod"],
    manage: ["college_admin"],
  },
  attendance_summary: {
    read: ["college_admin", "hod", "teacher", "student"],
    manage: ["college_admin"],
  },
  correction_requests: {
    create: ["student", "teacher"],
    read: ["college_admin", "hod", "teacher", "student"],
    approve: ["college_admin", "hod", "teacher"],
  },
  leave_requests: {
    create: ["student"],
    read: ["college_admin", "hod", "teacher", "student"],
    approve: ["college_admin", "hod"],
  },
  imports: {
    create: ["college_admin", "hod"],
    read: ["college_admin", "hod"],
    delete: ["college_admin"],
    manage: ["college_admin"],
  },
  reports: {
    read: ["super_admin", "college_admin", "hod", "teacher", "student"],
    export: ["college_admin", "hod", "teacher", "student"],
  },
  audit_logs: {
    read: ["super_admin", "college_admin", "hod"],
  },
  notifications: {
    create: ["super_admin", "college_admin", "hod", "teacher"],
    read: ["super_admin", "college_admin", "hod", "teacher", "student"],
    update: ["super_admin", "college_admin", "hod", "teacher", "student"],
    manage: ["college_admin"],
  },
};

export function hasPermission(role: Role | string, resource: Resource, action: Action): boolean {
  const canonical = normalizeRole(role);
  const allowed = PERMISSION_MATRIX[resource]?.[action];
  return Array.isArray(allowed) && allowed.includes(canonical);
}
