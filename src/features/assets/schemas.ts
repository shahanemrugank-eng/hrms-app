import { z } from "zod";

/** Shared by the register form, the CSV import preview and the SQL importer (which checks the same again). */
export const ASSET_STATUSES = ["in_stock", "assigned", "in_repair", "lost", "retired"] as const;
export const CONDITIONS = ["new", "good", "fair", "damaged"] as const;
export const RETIRED_REASONS = ["sold", "scrapped", "donated", "lost"] as const;
export const EVENT_KINDS = ["repair_out", "repair_in", "wiped", "damaged", "lost", "found", "retired"] as const;
export const RECOVERY_KINDS = ["damage", "loss", "not_returned"] as const;

export const IMPORT_COLUMNS = [
  "tag",
  "category",
  "name",
  "make",
  "model",
  "serial_no",
  "purchase_date",
  "cost",
  "vendor",
  "invoice_no",
  "warranty_until",
  "location",
  "condition",
  "notes",
] as const;

const optional = (schema: z.ZodString) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() : (v ?? "")), z.union([z.literal(""), schema]));

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine(
    (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()),
    "Not a real date",
  );

export const money = z
  .string()
  .trim()
  .regex(/^\d{1,12}(\.\d{1,2})?$/, "Use a number like 54999.00");

export const assetSchema = z.object({
  tag: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9/_-]{0,39}$/, "Use letters, digits, / _ or - (up to 40)")),
  categoryId: z.uuid("Choose a category"),
  name: z.string().trim().min(2, "Give it a name").max(120),
  make: optional(z.string().max(60)),
  model: optional(z.string().max(80)),
  serialNo: optional(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,59}$/, "Use letters, digits, space . / _ or -")),
  warrantyUntil: optional(isoDate),
  location: optional(z.string().max(80)),
  condition: z.enum(CONDITIONS).default("new"),
  notes: optional(z.string().max(1000)),
  purchaseDate: optional(isoDate),
  cost: optional(money),
  vendor: optional(z.string().max(120)),
  invoiceNo: optional(z.string().max(60)),
});
export type AssetInput = z.infer<typeof assetSchema>;

export const recoverySchema = z
  .object({
    assignmentId: z.uuid(),
    kind: z.enum(RECOVERY_KINDS),
    lossAmount: money,
    amount: money,
    basis: z.string().trim().min(3, "Explain how the amount was worked out").max(300),
  })
  .refine(
    (v) =>
      !money.safeParse(v.amount).success ||
      !money.safeParse(v.lossAmount).success ||
      Number(v.amount) <= Number(v.lossAmount),
    {
      message: "The amount to recover cannot be more than the loss",
      path: ["amount"],
    },
  );

export const categorySchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]{1,29}$/, "Lower-case letters, digits and _ (2 to 30)"),
  name: z.string().trim().min(2).max(60),
  needsSerial: z.boolean(),
  returnable: z.boolean(),
  wipeOnReturn: z.boolean(),
  perquisiteFlag: z.enum(["none", "review"]),
  active: z.boolean(),
});

export interface ImportRowError {
  row: number;
  field: string;
  message: string;
}

/** Light checks in TypeScript so the preview can show problems before the database does the full check. */
export function validateImportRows(rows: Record<string, string>[]): ImportRowError[] {
  const errors: ImportRowError[] = [];
  rows.forEach((r, i) => {
    const row = i + 1;
    if (!/^[A-Za-z0-9][A-Za-z0-9/_-]{0,39}$/.test((r.tag ?? "").trim()))
      errors.push({ row, field: "tag", message: "Required: letters, digits, / _ or -" });
    if (!(r.category ?? "").trim()) errors.push({ row, field: "category", message: "Required (a category code)" });
    if ((r.name ?? "").trim().length < 2) errors.push({ row, field: "name", message: "Required" });
    for (const f of ["purchase_date", "warranty_until"] as const) {
      if ((r[f] ?? "").trim() && !isoDate.safeParse(r[f]!.trim()).success)
        errors.push({ row, field: f, message: "Use YYYY-MM-DD" });
    }
    if ((r.cost ?? "").trim() && !money.safeParse(r.cost).success)
      errors.push({ row, field: "cost", message: "Use a number like 54999.00" });
    if ((r.condition ?? "").trim() && !(CONDITIONS as readonly string[]).includes(r.condition!.trim())) {
      errors.push({ row, field: "condition", message: "Use new, good, fair or damaged" });
    }
  });
  return errors;
}

export const STATUS_LABEL: Record<string, string> = {
  in_stock: "In stock",
  assigned: "Assigned",
  in_repair: "In repair",
  lost: "Lost",
  retired: "Retired",
};

export const EVENT_LABEL: Record<string, string> = {
  purchased: "Added",
  assigned: "Handed over",
  returned: "Returned",
  repair_out: "Sent for repair",
  repair_in: "Back from repair",
  wiped: "Data wiped",
  damaged: "Damaged",
  lost: "Lost",
  found: "Found",
  retired: "Retired",
};
