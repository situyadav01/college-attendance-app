import { z } from "zod";
import { DAYS } from "../constants/roles";
import { emailSchema } from "./auth";

export const collegeSettingsSchema = z
  .object({
    minAttendancePct: z.coerce.number().min(1).max(100).default(75),
    editWindowDays: z.coerce.number().int().min(0).max(30).default(3),
    periodsPerDay: z.coerce.number().int().min(1).max(12).default(8),
    semestersCount: z.coerce.number().int().min(1).max(12).default(8),
    workingDays: z.array(z.enum(DAYS)).min(1).default(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]),
    rollNoRegex: z.string().min(1).max(120).default("^[A-Z0-9-]{4,30}$"),
    beuRegNoRegex: z.string().min(1).max(120).default("^[A-Z0-9-]{4,30}$"),
    leaveCountsAsPresent: z.boolean().default(false),
    emailSenderName: z.string().trim().min(1).max(80).default("College Attendance"),
    timezone: z.string().trim().min(1).max(60).default("Asia/Kolkata"),
    allowedDomains: z.array(z.string().trim().toLowerCase().min(3).max(100)).default([]),
  })
  .strict();

export const createCollegeSchema = z
  .object({
    name: z.string().trim().min(2, "College name is required").max(160),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{2,20}$/, "Code must be 2-20 uppercase alphanumeric characters"),
    city: z.string().trim().min(2, "City is required").max(80),
    settings: collegeSettingsSchema.partial().optional(),
  })
  .strict();

export const updateCollegeSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    city: z.string().trim().min(2).max(80).optional(),
    status: z.enum(["active", "suspended"]).optional(),
    settings: collegeSettingsSchema.partial().optional(),
  })
  .strict();

export const inviteAdminSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: emailSchema,
  })
  .strict();

export type CollegeSettings = z.infer<typeof collegeSettingsSchema>;
export type CreateCollegeInput = z.infer<typeof createCollegeSchema>;
export type UpdateCollegeInput = z.infer<typeof updateCollegeSchema>;
export type InviteAdminInput = z.infer<typeof inviteAdminSchema>;
