import { describe, expect, it } from "vitest";

import { formatEnvError, serverEnvSchema } from "./schema";

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "a".repeat(40),
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  SUPABASE_SERVICE_ROLE_KEY: "b".repeat(40),
  PII_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
};

describe("env schema", () => {
  it("accepts a complete configuration and applies defaults", () => {
    const env = serverEnvSchema.parse(valid);
    expect(env.NEXT_PUBLIC_DEFAULT_TIMEZONE).toBe("Asia/Kolkata");
  });

  it("names every missing or invalid variable", () => {
    const result = serverEnvSchema.safeParse({
      ...valid,
      NEXT_PUBLIC_SUPABASE_URL: "not a url",
      SUPABASE_SERVICE_ROLE_KEY: undefined,
    });
    expect(result.success).toBe(false);
    const message = formatEnvError(result.error!);
    expect(message).toContain("NEXT_PUBLIC_SUPABASE_URL");
    expect(message).toContain("SUPABASE_SERVICE_ROLE_KEY");
  });

  it("requires a 32-byte encryption key", () => {
    const result = serverEnvSchema.safeParse({ ...valid, PII_ENCRYPTION_KEY: Buffer.alloc(16).toString("base64") });
    expect(result.success).toBe(false);
  });
});
