import { z } from "zod";
import { LEGACY_SIGNUP_ROLES } from "../constants/roles";

export const emailSchema = z.string().trim().toLowerCase().email("Invalid email address").max(254);

export const passwordSchema = z
  .string()
  .min(6, "Password must be at least 6 characters")
  .max(128, "Password must not exceed 128 characters");

export const loginSchema = z
  .object({
    email: z.string().trim().min(2, "Email or ID is required").max(254),
    password: z.string().min(1, "Password is required").max(128),
    totpCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Two-factor code must be 6 digits")
      .optional(),
  })
  .strict();

export const signupSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(120),
    email: emailSchema,
    password: passwordSchema,
    role: z.enum(LEGACY_SIGNUP_ROLES),
    rollNo: z.string().trim().toUpperCase().max(40).optional(),
    branch: z.string().trim().max(40).optional(),
    batch: z.string().trim().max(40).optional(),
    semester: z.coerce.number().int().min(1).max(8).optional(),
    department: z.string().trim().max(60).optional(),
    adminKey: z.string().max(256).optional(),
    teacherCode: z.string().max(256).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.role === "student") {
      if (!val.rollNo) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["rollNo"], message: "Roll no is required for students" });
      }
      if (!val.branch) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["branch"], message: "Branch is required for students" });
      }
      if (!val.batch) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["batch"], message: "Batch is required for students" });
      }
      if (!val.semester) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["semester"], message: "Semester is required for students" });
      }
    }
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required").max(128),
    newPassword: passwordSchema,
  })
  .strict();

export type LoginInput = z.infer<typeof loginSchema>;
export type SignupInput = z.infer<typeof signupSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
