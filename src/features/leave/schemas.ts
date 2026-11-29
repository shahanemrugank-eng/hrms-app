import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");

export const leaveRequestSchema = z
  .object({
    companyId: z.uuid(),
    leaveTypeId: z.uuid({ message: "Choose a leave type" }),
    from: isoDate,
    to: isoDate,
    fromHalf: z.enum(["full", "second"]).default("full"),
    toHalf: z.enum(["full", "first"]).default("full"),
    reason: z.string().trim().max(1000).optional().default(""),
  })
  .refine((v) => v.to >= v.from, { message: "The end date is before the start date", path: ["to"] });

export type LeaveRequestInput = z.infer<typeof leaveRequestSchema>;

export const leaveTypeSchema = z.object({
  companyId: z.uuid(),
  id: z.union([z.uuid(), z.literal("")]).optional(),
  name: z.string().trim().min(1, "Enter a name").max(80),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{0,9}$/, "Code: up to 10 capital letters or digits, starting with a letter"),
  paid: z.coerce.boolean(),
  annual_quota: z.coerce
    .number()
    .min(0)
    .max(365)
    .refine((n) => Number.isInteger(n * 2), "Use whole or half days"),
  accrual: z.enum(["yearly", "monthly"]),
  carry_forward_max: z.coerce
    .number()
    .min(0)
    .max(365)
    .refine((n) => Number.isInteger(n * 2), "Use whole or half days"),
  allow_half_day: z.coerce.boolean(),
  allow_negative: z.coerce.boolean(),
  count_non_working_days: z.coerce.boolean(),
  active: z.coerce.boolean(),
});

export const adjustmentSchema = z.object({
  companyId: z.uuid(),
  employeeId: z.uuid({ message: "Choose a person" }),
  leaveTypeId: z.uuid({ message: "Choose a leave type" }),
  year: z.coerce.number().int().min(2000).max(2100),
  delta: z.coerce
    .number()
    .refine((n) => n !== 0, "Enter a non-zero number of days")
    .refine((n) => Number.isInteger(n * 2), "Use whole or half days"),
  note: z.string().trim().min(3, "Say why (required)").max(500),
});

/** Checkboxes post "on" or nothing; z.coerce.boolean("") is false. */
export function checkbox(form: FormData, name: string): string {
  return form.get(name) ? "true" : "";
}
