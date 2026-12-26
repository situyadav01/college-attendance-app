import { z } from "zod";
import { emailSchema, passwordSchema } from "./auth";

export const acceptInviteSchema = z
  .object({
    token: z.string().min(16).max(256),
    password: passwordSchema,
  })
  .strict();

export const otpVerifySchema = z
  .object({
    email: emailSchema,
    otp: z.string().regex(/^\d{6}$/, "OTP must be 6 digits"),
  })
  .strict();

export const resendOtpSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const claimAccountSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const forgotPasswordSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().min(16).max(256),
    newPassword: passwordSchema,
  })
  .strict();

export const registerPendingUserSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: emailSchema,
    password: passwordSchema,
    role: z.enum(["student", "teacher"]),
    collegeCode: z.string().trim().toUpperCase().min(2).max(20),
    departmentCode: z.string().trim().toUpperCase().max(20).optional(),
    rollNo: z.string().trim().toUpperCase().max(40).optional(),
    batch: z.string().trim().max(40).optional(),
    semester: z.coerce.number().int().min(1).max(12).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.role === "student") {
      if (!v.rollNo) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["rollNo"], message: "Roll no is required" });
      if (!v.batch) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["batch"], message: "Batch is required" });
      if (!v.semester) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["semester"], message: "Semester is required" });
    }
  });

export const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128)
  .regex(/[A-Za-z]/, "Password must contain at least one letter")
  .regex(/\d/, "Password must contain at least one number");

export const auditQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    entityType: z.string().trim().max(60).optional(),
    entityId: z.string().trim().max(60).optional(),
    action: z.string().trim().max(60).optional(),
    actorId: z.string().trim().max(60).optional(),
    from: z.string().optional(),
    to: z.string().optional(),
  })
  .strict();
