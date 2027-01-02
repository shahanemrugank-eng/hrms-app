import { describe, expect, it } from "vitest";

import { gstinsByState, lineJson, lineSchema, travelSchema } from "./schemas";

const line = {
  categoryId: "7d1f5c1e-3b7a-4d2e-9a61-1f4c2b3a4d5e",
  spentOn: "2026-12-20",
  description: "Hotel, two nights",
  city: " Mumbai ",
  units: "2",
  amount: "7500",
  km: "",
  vehicle: "",
  justification: "",
  vendorName: "",
  vendorGstin: " 27aaacr5055k1z5 ",
  invoiceNo: "INV-1",
  gstAmount: "900",
  companyGstinOnBill: true,
} as const;

describe("expense schemas", () => {
  it("normalises a line and maps it to the database keys", () => {
    const v = lineSchema.parse(line);
    expect(v.vendorGstin).toBe("27AAACR5055K1Z5");
    expect(lineJson(v)).toMatchObject({ city: "Mumbai", units: "2", vendor_gstin: "27AAACR5055K1Z5", amount: "7500" });
  });

  it("refuses a bad GSTIN, a bad amount and half-kilometres beyond one decimal", () => {
    expect(lineSchema.safeParse({ ...line, vendorGstin: "27AAACR5055K1" }).success).toBe(false);
    expect(lineSchema.safeParse({ ...line, amount: "12.345" }).success).toBe(false);
    expect(lineSchema.safeParse({ ...line, km: "12.34" }).success).toBe(false);
  });

  it("refuses a trip that returns before it leaves, without throwing on a bad date", () => {
    const trip = {
      purpose: "Plant audit",
      fromCity: "Mumbai",
      toCity: "Pune",
      departOn: "2027-01-10",
      returnOn: "2027-01-08",
      mode: "rail",
      estimatedCost: "",
      advanceRequested: "5000",
    };
    expect(travelSchema.safeParse(trip).success).toBe(false);
    expect(travelSchema.safeParse({ ...trip, returnOn: "2027-01-12" }).success).toBe(true);
    expect(() => travelSchema.safeParse({ ...trip, returnOn: "soon" })).not.toThrow();
  });

  it("keys company GSTINs by state code", () => {
    expect(gstinsByState(["27AAACR5055K1Z5", "29AAACR5055K1Z3"])).toEqual({
      "27": "27AAACR5055K1Z5",
      "29": "29AAACR5055K1Z3",
    });
  });
});
