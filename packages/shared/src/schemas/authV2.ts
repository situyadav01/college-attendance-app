import { z } from "zod";
import { emailSchema } from "./auth";

export const COMMON_PASSWORDS = new Set([
  "password",
  "password1",
  "password12",
  "password123",
  "pass1234",
  "12345678",
  "123456789",
  "1234567890",
  "qwerty12",
  "qwerty123",
  "qwertyuiop",
  "admin123",
  "welcome1",
  "welcome123",
  "letmein1",
  "abc12345",
  "iloveyou",
  "india123",
  "college1",
  "college123",
  "student1",
  "student123",
  "teacher1",
  "teacher123",
]);

/**
 * Checks strong password rules (min 8 chars, blocks common passwords, name tokens,
 * roll number, and email local-part). Returns null if valid, else a readable error string.
 */
export function checkStrongPassword(
  password: string,
  context: { name?: string; rollNo?: string; email?: string } = {}
): string | null {
  if (!password || password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (password.length > 128) {
    return "Password must not exceed 128 characters.";
  }
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) {
    return "This password is too common. Choose a stronger password.";
  }
  const cleanRoll = (context.rollNo || "").trim().toLowerCase();
  if (cleanRoll.length >= 3 && lower.includes(cleanRoll)) {
    return "Password must not contain your roll number.";
  }
  const nameTokens = (context.name || "")
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter((t) => t.length >= 3);
  for (const tok of nameTokens) {
    if (lower.includes(tok)) {
      return "Password must not contain your name.";
    }
  }
  const emailLocal = (context.email || "").toLowerCase().split("@")[0]?.replace(/[^a-z0-9]/g, "") || "";
  if (emailLocal.length >= 4 && lower.includes(emailLocal)) {
    return "Password must not contain your email name.";
  }
  return null;
}

export const otpVerifySchema = z
  .object({
    email: emailSchema,
    otp: z.string().trim().regex(/^\d{6}$/, "OTP must be 6 digits"),
  })
  .strict();

export const resendOtpSchema = z
  .object({
    email: emailSchema.optional(),
    rollNo: z.string().trim().toUpperCase().max(40).optional(),
    collegeCode: z.string().trim().toUpperCase().max(20).optional(),
    purpose: z.enum(["otp_verify", "password_reset_otp", "claim"]).optional().default("otp_verify"),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!v.email && !v.rollNo) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["email"], message: "Email or roll number is required" });
    }
  });

export const claimAccountSchema = z
  .object({
    email: emailSchema.optional(),
    rollNo: z.string().trim().toUpperCase().max(40).optional(),
    branchCode: z.string().trim().toUpperCase().max(20).optional(),
    collegeCode: z.string().trim().toUpperCase().max(20).optional(),
    contactEmail: emailSchema.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!v.email && !v.rollNo) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rollNo"],
        message: "Enter your roll number (or registered email) to claim your account",
      });
    }
  });

export const claimVerifySchema = z
  .object({
    email: emailSchema.optional(),
    rollNo: z.string().trim().toUpperCase().max(40).optional(),
    collegeCode: z.string().trim().toUpperCase().max(20).optional(),
    otp: z.string().trim().regex(/^\d{6}$/, "OTP must be 6 digits"),
    newPassword: z.string().min(8, "Password must be at least 8 characters").max(128),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!v.email && !v.rollNo) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["rollNo"], message: "Roll number or email is required" });
    }
    const pwErr = checkStrongPassword(v.newPassword, { rollNo: v.rollNo, email: v.email });
    if (pwErr) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["newPassword"], message: pwErr });
    }
  });

export const forgotPasswordSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().min(16).max(256).optional(),
    email: emailSchema.optional(),
    otp: z.string().trim().regex(/^\d{6}$/, "OTP must be 6 digits").optional(),
    newPassword: z.string().min(8, "Password must be at least 8 characters").max(128),
  })
  .strict()
  .superRefine((v, ctx) => {
    const hasOtpFlow = Boolean(v.email && v.otp);
    const hasTokenFlow = Boolean(v.token);
    if (!hasOtpFlow && !hasTokenFlow) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["otp"],
        message: "Enter your registered email and 6-digit OTP",
      });
    }
    const pwErr = checkStrongPassword(v.newPassword, { email: v.email });
    if (pwErr) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["newPassword"], message: pwErr });
    }
  });

export const registerPendingUserSchema = z
  .object({
    name: z.string().trim().min(2, "Full name must be at least 2 characters").max(120),
    email: emailSchema,
    password: z.string().min(8, "Password must be at least 8 characters").max(128),
    role: z.enum(["student", "teacher"]),
    collegeCode: z.string().trim().toUpperCase().min(2, "College code is required").max(20),
    departmentCode: z.string().trim().toUpperCase().max(20).optional(),
    subjectIds: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
    rollNo: z.string().trim().toUpperCase().max(40).optional(),
    batch: z.string().trim().max(40).optional(),
    semester: z.coerce.number().int().min(1).max(12).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const pwErr = checkStrongPassword(v.password, {
      name: v.name,
      rollNo: v.role === "student" ? v.rollNo : undefined,
      email: v.email,
    });
    if (pwErr) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["password"], message: pwErr });
    }
    if (v.role === "student") {
      if (!v.departmentCode) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["departmentCode"], message: "Branch code is required" });
      }
      if (!v.rollNo) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["rollNo"], message: "Roll number is required" });
      if (!v.batch) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["batch"], message: "Batch is required" });
      if (!v.semester) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["semester"], message: "Semester is required" });
    }
    if (v.role === "teacher") {
      if (v.rollNo || v.batch || v.semester) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["role"],
          message: "Student fields are not allowed for teacher registration",
        });
      }
      if (!v.subjectIds || v.subjectIds.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["subjectIds"],
          message: "Select at least one subject you teach",
        });
      }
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
