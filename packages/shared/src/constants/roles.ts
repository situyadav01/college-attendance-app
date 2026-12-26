export const ROLES = ["super_admin", "college_admin", "hod", "teacher", "student", "admin"] as const;
export type Role = (typeof ROLES)[number];

/** Legacy MVP roles kept for compatibility until Phase 2 RBAC migration completes */
export const LEGACY_SIGNUP_ROLES = ["admin", "teacher", "student"] as const;

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export type DayOfWeek = (typeof DAYS)[number];

export const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

/** Default BEU college configuration values (all configurable per college in Phase 2+) */
export const DEFAULT_COLLEGE_SETTINGS = {
  minAttendancePct: 75,
  editWindowDays: 3,
  periodsPerDay: 8,
  semestersCount: 8,
  workingDays: DAYS,
  leaveCountsAsPresent: false,
  timezone: "Asia/Kolkata",
} as const;

export const DEFAULT_BRANCHES = ["ECE", "CSE", "ME", "CE", "EE"] as const;
