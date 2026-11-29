import { z } from "zod";

import { neutralise } from "@/lib/csv";

const optional = (schema: z.ZodString) => z.union([schema, z.literal("")]).transform((v) => v || undefined);
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-04-01")
  .refine(
    (v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v),
    "Not a real date",
  );

/** One employee, as typed into the add form or a CSV row. Database checks references (department, manager…). */
export const employeeRowSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ message: "Enter a valid email" })),
  full_name: z
    .string()
    .trim()
    .max(120, "Name is too long")
    .transform((v) => neutralise(v))
    .optional()
    .default(""),
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/, "Use letters, digits, - or _ (max 20)"),
  department: z.string().trim().max(80).optional().default(""),
  designation: z
    .string()
    .trim()
    .max(100, "Designation is too long")
    .transform((v) => neutralise(v))
    .optional()
    .default(""),
  manager_code: z.string().trim().max(20).optional().default(""),
  work_state: optional(
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, "Use a two-letter state code, e.g. MH"),
  ).optional(),
  work_week: z.string().trim().max(80).optional().default(""),
  join_date: isoDate,
});

export type EmployeeRow = z.infer<typeof employeeRowSchema>;

export const IMPORT_COLUMNS = [
  "email",
  "full_name",
  "code",
  "department",
  "designation",
  "manager_code",
  "work_state",
  "work_week",
  "join_date",
] as const;

export interface RowError {
  row: number;
  field: string;
  message: string;
}

/** Validate raw rows (1-based row numbers, as the user sees them under the header). */
export function validateRows(raw: Record<string, string>[]): { rows: EmployeeRow[]; errors: RowError[] } {
  const rows: EmployeeRow[] = [];
  const errors: RowError[] = [];
  raw.forEach((r, i) => {
    const parsed = employeeRowSchema.safeParse(r);
    if (parsed.success) rows.push(parsed.data);
    else {
      for (const issue of parsed.error.issues) {
        errors.push({ row: i + 1, field: String(issue.path[0] ?? "row"), message: issue.message });
      }
      rows.push(r as unknown as EmployeeRow);
    }
  });
  return { rows, errors };
}

export const privateSchema = z.object({
  date_of_birth: z.union([isoDate, z.literal("")]),
  pan: z.union([
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, "PAN looks like ABCDE1234F"),
    z.literal(""),
  ]),
  bank_account: z.union([
    z
      .string()
      .trim()
      .regex(/^[0-9]{9,18}$/, "Bank account: 9 to 18 digits"),
    z.literal(""),
  ]),
  ifsc: z.union([
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "IFSC looks like HDFC0001234"),
    z.literal(""),
  ]),
  uan: z.union([
    z
      .string()
      .trim()
      .regex(/^[0-9]{12}$/, "UAN: 12 digits"),
    z.literal(""),
  ]),
  esi_number: z.union([
    z
      .string()
      .trim()
      .regex(/^([0-9]{10}|[0-9]{17})$/, "ESI number: 10 or 17 digits"),
    z.literal(""),
  ]),
});
