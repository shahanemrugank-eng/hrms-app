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
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function formatEnvError(error: z.ZodError): string {
  const lines = error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
  return `Invalid environment variables:\n${lines.join("\n")}\nSee .env.example.`;
}
