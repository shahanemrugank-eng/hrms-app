import { describe, expect, it } from "vitest";

import { assetSchema, categorySchema, recoverySchema, validateImportRows } from "./schemas";

const base = {
  tag: " lt-0042 ",
  categoryId: "6f1c1b7e-3b2a-4c1d-9e8f-0a1b2c3d4e5f",
  name: "Dell Latitude 5440",
  make: "",
  model: "",
  serialNo: "7HX2JK3",
  warrantyUntil: "",
  location: "",
  condition: "new",
  notes: "",
  purchaseDate: "2025-06-12",
  cost: "68500.00",
  vendor: "",
  invoiceNo: "",
};

describe("asset form", () => {
  it("upper-cases and trims the tag", () => {
    const r = assetSchema.safeParse(base);
    expect(r.success && r.data.tag).toBe("LT-0042");
  });
  it("refuses a tag with spaces or symbols", () => {
    expect(assetSchema.safeParse({ ...base, tag: "LT 42" }).success).toBe(false);
    expect(assetSchema.safeParse({ ...base, tag: "=cmd" }).success).toBe(false);
  });
  it("needs money as a plain number with at most two decimals", () => {
    expect(assetSchema.safeParse({ ...base, cost: "68,500" }).success).toBe(false);
    expect(assetSchema.safeParse({ ...base, cost: "1.005" }).success).toBe(false);
    expect(assetSchema.safeParse({ ...base, cost: "" }).success).toBe(true);
  });
  it("refuses impossible dates without throwing", () => {
    expect(assetSchema.safeParse({ ...base, purchaseDate: "2025-13-40" }).success).toBe(false);
    expect(assetSchema.safeParse({ ...base, purchaseDate: "soon" }).success).toBe(false);
  });
});

describe("recovery", () => {
  const ok = {
    assignmentId: "6f1c1b7e-3b2a-4c1d-9e8f-0a1b2c3d4e5f",
    kind: "damage",
    lossAmount: "8000",
    amount: "5000",
    basis: "Screen replacement quote",
  };
  it("accepts an amount up to the loss", () => {
    expect(recoverySchema.safeParse(ok).success).toBe(true);
    expect(recoverySchema.safeParse({ ...ok, amount: "8000" }).success).toBe(true);
  });
  it("refuses more than the actual loss", () => {
    const r = recoverySchema.safeParse({ ...ok, amount: "8000.01" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(/more than the loss/);
  });
  it("does not throw on a malformed amount", () => {
    expect(recoverySchema.safeParse({ ...ok, amount: "lots" }).success).toBe(false);
  });
});

describe("category", () => {
  it("lower-cases codes and refuses odd ones", () => {
    const flags = { needsSerial: true, returnable: true, wipeOnReturn: true, perquisiteFlag: "none", active: true };
    const r = categorySchema.safeParse({ code: "Tablet", name: "Tablet", ...flags });
    expect(r.success && r.data.code).toBe("tablet");
    expect(categorySchema.safeParse({ code: "1x", name: "X", ...flags }).success).toBe(false);
  });
});

describe("CSV import preview", () => {
  it("marks each bad field with its row number", () => {
    const errors = validateImportRows([
      { tag: "LT-1", category: "laptop", name: "Laptop", cost: "54999.00", purchase_date: "2025-01-02" },
      { tag: "", category: "", name: "x", cost: "1,000", purchase_date: "02/01/2025", condition: "broken" },
    ]);
    expect(errors.filter((e) => e.row === 1)).toEqual([]);
    expect(errors.filter((e) => e.row === 2).map((e) => e.field)).toEqual([
      "tag",
      "category",
      "name",
      "purchase_date",
      "cost",
      "condition",
    ]);
  });
});
