import { z } from "zod";

/** Variables that are safe to expose to the browser (NEXT_PUBLIC_*). */
export const clientEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  NEXT_PUBLIC_APP_URL: z.url(),
  NEXT_PUBLIC_DEFAULT_TIMEZONE: z.string().default("Asia/Kolkata"),
});

/** Server-only variables. Never import these into client components. */
export const serverEnvSchema = clientEnvSchema.extend({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  /** 32 random bytes, base64. Encrypts PAN and bank account numbers. Generate: openssl rand -base64 32 */
  PII_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64 (openssl rand -base64 32)"),
  /** SMTP connection for app emails, e.g. smtp://user:pass@smtp.example.com:587. Unset = log emails to the console. */
  SMTP_URL: z.url().optional(),
  EMAIL_FROM: z.string().default("HRMS <no-reply@hrms.local>"),
  /** Protects /api/jobs/* (Vercel Cron sends it as a Bearer token). At least 32 characters. Unset = jobs refused. */
  CRON_SECRET: z.string().min(32).optional(),
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function formatEnvError(error: z.ZodError): string {
  const lines = error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
  return `Invalid environment variables:\n${lines.join("\n")}\nSee .env.example.`;
}
