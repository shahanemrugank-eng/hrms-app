import { describe, expect, it } from "vitest";

import { acceptSchema, itemSchema, recordSchema, resignationSchema } from "./schemas";

describe("exit forms", () => {
  it("a resignation needs a date and one of the employee's reasons", () => {
    expect(resignationSchema.safeParse({ lastDay: "2027-04-09", reason: "personal", reasonText: "" }).success).toBe(
      true,
    );
    expect(resignationSchema.safeParse({ lastDay: "2027-04-09", reason: "misconduct", reasonText: "" }).success).toBe(
      false,
    );
    expect(resignationSchema.safeParse({ lastDay: "", reason: "personal", reasonText: "" }).success).toBe(false);
  });

  it("refuses Aadhaar numbers in free text", () => {
    const r = resignationSchema.safeParse({
      lastDay: "2027-04-09",
      reason: "other",
      reasonText: "My Aadhaar 2345 6789 0123",
    });
    expect(r.success).toBe(false);
  });

  it("a waived shortfall needs a reason", () => {
    const base = { lastDay: "2027-03-31", replacementManager: "" };
    expect(acceptSchema.safeParse({ ...base, shortfallAction: "waive", note: "" }).success).toBe(false);
    expect(acceptSchema.safeParse({ ...base, shortfallAction: "waive", note: "Project ended" }).success).toBe(true);
    expect(acceptSchema.safeParse({ ...base, shortfallAction: "", note: "" }).success).toBe(true);
  });

  it("admin-recorded exits and settlement items", () => {
    const r = recordSchema.safeParse({
      employeeId: "7b0c6a1e-4f5d-4c2b-9a1e-3d2c1b0a9f8e",
      type: "termination",
      submittedOn: "2027-03-10",
      lastDay: "2027-03-31",
      reason: "performance",
      reasonText: "",
      noticeDays: "",
      shortfallAction: "",
      shortfallNote: "",
    });
    expect(r.success && r.data.noticeDays).toBe(undefined);
    expect(itemSchema.safeParse({ label: "Bonus", side: "earning", amount: "0", reason: "Agreed" }).success).toBe(
      false,
    );
    expect(itemSchema.safeParse({ label: "Bonus", side: "earning", amount: "5000.50", reason: "Agreed" }).success).toBe(
      true,
    );
  });
});
