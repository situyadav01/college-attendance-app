export const ROLES = ["college_admin", "hod", "teacher", "student", "admin"] as const;
export type Role = (typeof ROLES)[number];

/** Legacy MVP roles kept for compatibility */
export const LEGACY_SIGNUP_ROLES = ["admin", "teacher", "student"] as const;

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export type DayOfWeek = (typeof DAYS)[number];

export const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

/** Default college configuration values (all configurable in College Settings) */
export const DEFAULT_COLLEGE_SETTINGS = {
  minAttendancePct: 75,
  editWindowDays: 3,
  periodsPerDay: 8,
  semestersCount: 8,
  workingDays: DAYS,
  leaveCountsAsPresent: false,
  timezone: "Asia/Kolkata",
  idleTimeoutMinutes: 60,
  totpRequiredForAdmins: false,
  recycleBinRetentionDays: 30,
  alumniAccessDays: 180,
  rolloverUndoWindowHours: 72,
  alertThresholds: [80, 75],
  pauseAttendanceOnExams: true,
} as const;

export const DEFAULT_BRANCHES = ["ECE", "CSE", "ME", "CE", "EE"] as const;
