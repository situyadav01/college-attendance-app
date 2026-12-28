import { z } from "zod";
import { DAYS } from "../constants/roles";

export const collegeSettingsSchema = z
  .object({
    minAttendancePct: z.coerce.number().min(1).max(100).default(75),
    editWindowDays: z.coerce.number().int().min(0).max(30).default(3),
    periodsPerDay: z.coerce.number().int().min(1).max(12).default(8),
    semestersCount: z.coerce.number().int().min(1).max(12).default(8),
    workingDays: z.array(z.enum(DAYS)).min(1).default(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]),
    rollNoRegex: z.string().min(1).max(120).default("^[A-Z0-9-]{4,30}$"),
    registrationNoRegex: z.string().min(1).max(120).default("^[A-Z0-9-]{4,30}$"),
    leaveCountsAsPresent: z.boolean().default(false),
    emailSenderName: z.string().trim().min(1).max(80).default("College Attendance"),
    timezone: z.string().trim().min(1).max(60).default("Asia/Kolkata"),
    allowedDomains: z.array(z.string().trim().toLowerCase().min(3).max(100)).default([]),
    idleTimeoutMinutes: z.coerce.number().int().min(0).max(1440).default(60),
    totpRequiredForAdmins: z.boolean().default(false),
    recycleBinRetentionDays: z.coerce.number().int().min(1).max(365).default(30),
    alumniAccessDays: z.coerce.number().int().min(0).max(3650).default(180),
    rolloverUndoWindowHours: z.coerce.number().int().min(1).max(720).default(72),
    alertThresholds: z.array(z.coerce.number().min(1).max(100)).max(5).default([80, 75]),
    pauseAttendanceOnExams: z.boolean().default(true),
  })
  .strict();

export const updateCollegeSchema = z
  .object({
    name: z.string().trim().min(2, "College name is required").max(160).optional(),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{2,20}$/, "Code must be 2-20 uppercase alphanumeric characters")
      .optional(),
    city: z.string().trim().min(2, "City is required").max(80).optional(),
    logoUrl: z
      .string()
      .trim()
      .max(500)
      .refine((v) => v === "" || /^https?:\/\//i.test(v) || v.startsWith("/"), {
        message: "Logo URL must be an http(s) URL or relative path",
      })
      .optional(),
    settings: collegeSettingsSchema.partial().optional(),
  })
  .strict();

export type CollegeSettings = z.infer<typeof collegeSettingsSchema>;
export type UpdateCollegeInput = z.infer<typeof updateCollegeSchema>;
