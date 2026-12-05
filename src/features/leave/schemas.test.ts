import { describe, expect, it } from "vitest";

import { adjustmentSchema, leaveRequestSchema, leaveTypeSchema } from "./schemas";

const company = "11111111-1111-4111-8111-111111111111";
const type = "22222222-2222-4222-8222-222222222222";

describe("leave schemas", () => {
  it("accepts a request and rejects a backwards range", () => {
    expect(
      leaveRequestSchema.safeParse({ companyId: company, leaveTypeId: type, from: "2026-03-02", to: "2026-03-06" })
        .success,
    ).toBe(true);
    const bad = leaveRequestSchema.safeParse({
      companyId: company,
      leaveTypeId: type,
      from: "2026-03-06",
      to: "2026-03-02",
    });
    expect(bad.success).toBe(false);
  });

  it("only accepts the half-day values the database understands", () => {
    const r = leaveRequestSchema.safeParse({
      companyId: company,
      leaveTypeId: type,
      from: "2026-04-09",
      to: "2026-04-13",
      fromHalf: "first",
    });
    expect(r.success).toBe(false);
  });

  it("keeps quotas and adjustments in half days", () => {
    const base = {
      companyId: company,
      name: "Casual",
      code: "cl",
      paid: "true",
      accrual: "yearly",
      carry_forward_max: "0",
      allow_half_day: "",
      allow_negative: "",
      count_non_working_days: "",
      active: "true",
    };
    expect(leaveTypeSchema.parse({ ...base, annual_quota: "12" })).toMatchObject({
      code: "CL",
      paid: true,
      allow_half_day: false,
    });
    expect(leaveTypeSchema.safeParse({ ...base, annual_quota: "12.25" }).success).toBe(false);
    expect(
      adjustmentSchema.safeParse({
        companyId: company,
        employeeId: company,
        leaveTypeId: type,
        year: 2026,
        delta: "0",
        note: "x y z",
      }).success,
    ).toBe(false);
  });
});
