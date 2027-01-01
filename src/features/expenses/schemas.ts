import { z } from "zod";

export const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const VEHICLES = ["two_wheeler", "car_petrol", "car_diesel", "ev"] as const;
export const VEHICLE_LABEL: Record<(typeof VEHICLES)[number], string> = {
  two_wheeler: "Two-wheeler",
  car_petrol: "Car (petrol)",
  car_diesel: "Car (diesel)",
  ev: "Electric vehicle",
};
export const MODES = ["air", "rail", "bus", "car", "other"] as const;
export const LIMIT_PER = ["day", "night", "claim", "month"] as const;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine((v) => !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()), "Not a real date");
export const money = z
  .string()
  .trim()
  .regex(/^\d{1,12}(\.\d{1,2})?$/, "Use a number like 1250.50");
const optionalText = (max: number) => z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().max(max));

export const travelSchema = z
  .object({
    purpose: z.string().trim().min(3, "Say what the trip is for").max(300),
    fromCity: z.string().trim().min(2, "From where?").max(60),
    toCity: z.string().trim().min(2, "To where?").max(60),
    departOn: isoDate,
    returnOn: isoDate,
    mode: z.enum(MODES),
    estimatedCost: z.union([z.literal(""), money]),
    advanceRequested: z.union([z.literal(""), money]),
  })
  .refine((v) => !/^\d{4}-\d{2}-\d{2}$/.test(v.returnOn) || v.returnOn >= v.departOn, {
    message: "The return date is before the departure",
    path: ["returnOn"],
  });

/** What the app sends for a line. The database computes mileage and per diem amounts and checks the limit. */
export const lineSchema = z.object({
  categoryId: z.uuid("Choose a category"),
  spentOn: isoDate,
  description: z.string().trim().min(2, "Describe the expense").max(300),
  city: optionalText(60),
  units: z.union([z.literal(""), z.string().regex(/^\d{1,2}(\.5)?$/, "Whole or half days")]),
  amount: z.union([z.literal(""), money]),
  km: z.union([z.literal(""), z.string().regex(/^\d{1,4}(\.\d)?$/, "Distance in km, like 42.5")]),
  vehicle: z.union([z.literal(""), z.enum(VEHICLES)]),
  justification: optionalText(500),
  vendorName: optionalText(120),
  vendorGstin: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toUpperCase() : ""),
    z.union([z.literal(""), z.string().regex(GSTIN, "Not a valid GSTIN")]),
  ),
  invoiceNo: optionalText(40),
  gstAmount: z.union([z.literal(""), money]),
  companyGstinOnBill: z.boolean(),
});
export type LineInput = z.input<typeof lineSchema>;

/** The JSON the save_expense_line function reads. */
export function lineJson(v: z.infer<typeof lineSchema>) {
  return {
    category_id: v.categoryId,
    spent_on: v.spentOn,
    description: v.description,
    city: v.city,
    units: v.units,
    amount: v.amount,
    km: v.km,
    vehicle: v.vehicle,
    justification: v.justification,
    vendor_name: v.vendorName,
    vendor_gstin: v.vendorGstin,
    invoice_no: v.invoiceNo,
    gst_amount: v.gstAmount,
    company_gstin_on_bill: v.companyGstinOnBill,
  };
}

export const settingsSchema = z.object({
  claimWindowDays: z.number().int().min(7).max(365),
  receiptRequiredAbove: money,
  requireFinanceCheck: z.boolean(),
  tripApprovalRequired: z.boolean(),
  mileage: z.record(z.enum(VEHICLES), z.number().positive().max(100)),
  gstins: z.array(z.string().trim().toUpperCase().regex(GSTIN, "Not a valid GSTIN")).max(40),
});

/** Company GSTINs keyed by their state code (the first two digits). */
export function gstinsByState(list: string[]): Record<string, string> {
  return Object.fromEntries(list.map((g) => [g.slice(0, 2), g]));
}

export const limitSchema = z.object({
  categoryId: z.uuid(),
  grade: optionalText(40),
  cityTier: z.union([z.literal(""), z.enum(["1", "2", "3"])]),
  amount: money,
  per: z.enum(LIMIT_PER),
});

export const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  submitted: "Waiting for approval",
  approved: "Approved",
  finance_checked: "Checked by finance",
  rejected: "Rejected",
  reimbursed: "Reimbursed",
  cancelled: "Cancelled",
  completed: "Completed",
  open: "Open",
  settled: "Settled",
  recovered: "Recovered",
};
