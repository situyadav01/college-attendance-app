import { z } from "zod";
import { emailSchema, passwordSchema } from "./auth";

export const setupSchema = z
  .object({
    setupToken: z.string().trim().min(1, "Setup token is required").max(256),
    collegeName: z.string().trim().min(2, "College full name is required").max(160),
    collegeCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{2,20}$/, "Short code must be 2-20 uppercase alphanumeric characters"),
    collegeCity: z.string().trim().min(2, "City is required").max(80),
    logoUrl: z
      .string()
      .trim()
      .max(500)
      .refine((v) => v === "" || /^https?:\/\//i.test(v) || v.startsWith("/"), {
        message: "Logo URL must be an http(s) URL or relative path",
      })
      .optional(),
    adminName: z.string().trim().min(2, "Admin name is required").max(120),
    adminEmail: emailSchema,
    adminPassword: passwordSchema,
  })
  .strict();

export const createStaffUserSchema = z
  .object({
    name: z.string().trim().min(2, "Name is required").max(120),
    email: emailSchema,
    password: passwordSchema,
    role: z.enum(["college_admin", "hod", "teacher"]),
    departmentCode: z.string().trim().toUpperCase().max(20).optional(),
  })
  .strict();

export type SetupInput = z.infer<typeof setupSchema>;
export type CreateStaffUserInput = z.infer<typeof createStaffUserSchema>;
