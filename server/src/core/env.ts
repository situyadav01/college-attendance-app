import { z } from "zod";

const optionalUrl = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined));

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    MONGO_URI: z.string().min(1, "MONGO_URI is required"),
    REDIS_URL: optionalUrl,
    JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
    ADMIN_SECRET: z.string().min(8, "ADMIN_SECRET must be at least 8 characters"),
    SETUP_TOKEN: z.string().optional().default(""),
    TEACHER_CODE: z.string().optional().default(""),
    CLIENT_URL: z.string().min(1).default("http://localhost:5173"),
    COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).default("lax"),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    SENTRY_DSN: optionalUrl,
    ENABLE_API_DOCS: z
      .enum(["true", "false"])
      .optional()
      .default("false")
      .transform((v) => v === "true"),
    RATE_LIMIT_MAX: z.coerce.number().int().min(10).default(1200),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(5).default(20),
    SMTP_ENABLED: z
      .enum(["true", "false"])
      .optional()
      .default("false")
      .transform((v) => v === "true"),
    ALLOW_NO_SMTP: z
      .enum(["true", "false"])
      .optional()
      .default("false")
      .transform((v) => v === "true"),
    SMTP_HOST: z.string().default("smtp.gmail.com"),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: z.string().optional().default(""),
    SMTP_PASS: z.string().optional().default(""),
    MAIL_FROM: z.string().default("College Attendance <no-reply@college.edu>"),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production" && env.JWT_SECRET.length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_SECRET"],
        message: "JWT_SECRET must be at least 32 characters in production",
      });
    }
    if (env.NODE_ENV === "production" && env.CLIENT_URL.includes("*")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CLIENT_URL"],
        message: "Wildcard CORS origin is not allowed in production",
      });
    }
    // Fail fast if SMTP is explicitly enabled or partially configured
    const hasPartialSmtp = Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASS);
    if (env.SMTP_ENABLED && (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SMTP_USER"],
        message: "SMTP_HOST, SMTP_USER, and SMTP_PASS are all required when SMTP_ENABLED=true",
      });
    } else if (hasPartialSmtp) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SMTP_PASS"],
        message: "Both SMTP_USER and SMTP_PASS must be set together",
      });
    } else if (env.NODE_ENV === "production" && !env.SMTP_ENABLED && !env.ALLOW_NO_SMTP) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SMTP_ENABLED"],
        message: "SMTP_ENABLED=true is required in production (or set ALLOW_NO_SMTP=true explicitly for offline pilots)",
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `  - ${i.path.join(".") || "env"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return parsed.data;
}

export function parseCorsOrigins(clientUrl: string): string[] {
  return clientUrl
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

let cachedEnv: Env | null = null;

export function getEnv(): Env {
  if (!cachedEnv) {
    cachedEnv = validateEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
