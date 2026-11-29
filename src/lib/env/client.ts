import { clientEnvSchema, formatEnvError } from "./schema";

// Each NEXT_PUBLIC_* variable must be referenced literally so Next.js can inline it.
const parsed = clientEnvSchema.safeParse({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_DEFAULT_TIMEZONE: process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE,
});

if (!parsed.success) {
  throw new Error(formatEnvError(parsed.error));
}

export const clientEnv = parsed.data;
