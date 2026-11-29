import { describe, expect, it } from "vitest";

import { emailSchema, passwordSchema } from "./schemas";

describe("auth schemas", () => {
  it("normalises email", () => {
    expect(emailSchema.parse("  Asha@Example.COM ")).toBe("asha@example.com");
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
  });

  it("enforces the password policy", () => {
    expect(passwordSchema.safeParse("Short1").success).toBe(false);
    expect(passwordSchema.safeParse("alllowercase1").success).toBe(false);
    expect(passwordSchema.safeParse("NoDigitsHere").success).toBe(false);
    expect(passwordSchema.safeParse("GoodPassw0rd").success).toBe(true);
  });
});
