import { z } from "zod";

import { hasAadhaarLike } from "../onboarding/schemas";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
const text = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label} is too short`)
    .max(max, `${label} is too long`)
    .refine((v) => !hasAadhaarLike(v), "Do not enter Aadhaar numbers here");
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} is too long`)
    .refine((v) => !hasAadhaarLike(v), "Do not enter Aadhaar numbers here")
    .transform((v) => v || undefined);

export const SEPARATION_TYPES = [
  "resignation",
  "termination",
  "retirement",
  "end_of_contract",
  "death",
  "absconding",
  "mutual",
] as const;
export const TYPE_LABEL: Record<(typeof SEPARATION_TYPES)[number], string> = {
  resignation: "Resignation",
  termination: "Termination",
  retirement: "Retirement",
  end_of_contract: "End of contract",
  death: "Death in service",
  absconding: "Absconding",
  mutual: "Mutual separation",
};

export const REASONS = [
  "better_opportunity",
  "compensation",
  "relocation",
  "higher_studies",
  "health",
  "personal",
  "performance",
  "misconduct",
  "redundancy",
  "contract_end",
  "retirement",
  "death",
  "other",
] as const;
export const REASON_LABEL: Record<(typeof REASONS)[number], string> = {
  better_opportunity: "Better opportunity",
  compensation: "Compensation",
  relocation: "Relocation",
  higher_studies: "Higher studies",
  health: "Health",
  personal: "Personal reasons",
  performance: "Performance",
  misconduct: "Misconduct",
  redundancy: "Redundancy",
  contract_end: "Contract ended",
  retirement: "Retirement",
  death: "Death",
  other: "Other",
};
/** The reasons an employee can choose when resigning. */
export const RESIGNATION_REASONS = REASONS.filter((r) =>
  ["better_opportunity", "compensation", "relocation", "higher_studies", "health", "personal", "other"].includes(r),
);

export const SHORTFALL_ACTIONS = ["recover", "waive", "adjust_leave"] as const;
export const SHORTFALL_LABEL: Record<(typeof SHORTFALL_ACTIONS)[number], string> = {
  recover: "Recover from the settlement",
  waive: "Waive",
  adjust_leave: "Set off against leave, recover the rest",
};

/** EPFO exit reasons (Form 10C / ECR): C cessation, S superannuation, R retirement, D death, P permanent disablement. */
export const EPF_REASONS = ["C", "S", "R", "D", "P"] as const;
export const EPF_LABEL: Record<(typeof EPF_REASONS)[number], string> = {
  C: "C: cessation (short service)",
  S: "S: superannuation",
  R: "R: retirement",
  D: "D: death in service",
  P: "P: permanent disablement",
};

export const STATUS_LABEL: Record<string, string> = {
  submitted: "Waiting for acceptance",
  accepted: "Serving notice",
  withdrawn: "Withdrawn",
  cancelled: "Cancelled",
  closed: "Closed",
};
export const FNF_STATUS_LABEL: Record<string, string> = {
  draft: "Not calculated",
  computed: "Calculated",
  reviewed: "Reviewed",
  approved: "Approved",
  paid: "Paid",
  cancelled: "Cancelled",
};
export const OWNER_LABEL: Record<string, string> = {
  employee: "Employee",
  manager: "Manager",
  it: "IT",
  admin: "Admin",
  finance: "Finance",
  hr: "HR",
};

export const resignationSchema = z.object({
  lastDay: date,
  reason: z.enum(RESIGNATION_REASONS as unknown as [string, ...string[]], { message: "Choose a reason" }),
  reasonText: optionalText(1000, "Your note"),
});

export const recordSchema = z.object({
  employeeId: z.uuid("Choose a person"),
  type: z.enum(SEPARATION_TYPES, { message: "Choose a type" }),
  submittedOn: date,
  lastDay: date,
  reason: z.enum(REASONS, { message: "Choose a reason" }),
  reasonText: optionalText(1000, "The note"),
  noticeDays: z
    .string()
    .trim()
    .regex(/^\d{0,3}$/, "Notice days must be a whole number")
    .transform((v) => (v ? Number(v) : undefined)),
  shortfallAction: z.union([z.enum(SHORTFALL_ACTIONS), z.literal("")]).transform((v) => v || undefined),
  shortfallNote: optionalText(500, "The shortfall note"),
});

export const acceptSchema = z
  .object({
    lastDay: date,
    shortfallAction: z.union([z.enum(SHORTFALL_ACTIONS), z.literal("")]).transform((v) => v || undefined),
    note: optionalText(500, "The note"),
    replacementManager: z.union([z.uuid(), z.literal("")]).transform((v) => v || undefined),
  })
  .refine((v) => v.shortfallAction !== "waive" || (v.note?.length ?? 0) >= 3, {
    message: "Say why the shortfall is waived",
    path: ["note"],
  });

export const itemSchema = z.object({
  label: text(2, 120, "The label"),
  side: z.enum(["earning", "deduction"]),
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter an amount in rupees")
    .refine((v) => Number(v) > 0, "The amount must be more than zero"),
  reason: text(3, 500, "The reason"),
});

export const amountSchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter an amount in rupees");

export const interviewSchema = z.object({
  conductedOn: date,
  primaryReason: z.enum(REASONS),
  wouldReturn: z.enum(["yes", "maybe", "no"]),
  rating: z.enum(["1", "2", "3", "4", "5"]),
  liked: optionalText(1000, "What they liked"),
  improve: optionalText(1000, "What could be better"),
  notes: optionalText(2000, "Notes"),
});

export const settingsSchema = z.object({
  defaultNoticeDays: z.coerce.number().int().min(0).max(365),
  shortfallBasis: z.enum(["basic", "gross"]),
  encashmentDivisor: z.union([z.literal(26), z.literal(30)]),
  gratuityRoundHalfYear: z.boolean(),
  withholdRelievingLetter: z.boolean(),
  retentionYears: z.coerce.number().int().min(1).max(30),
  optionalEraseAfterMonths: z.coerce.number().int().min(1).max(120),
});

export const templateItemSchema = z.object({
  title: text(2, 200, "The task"),
  owner: z.enum(["employee", "manager", "it", "admin", "finance", "hr"]),
  required: z.boolean(),
  dueOffsetDays: z.coerce.number().int().min(-90).max(90),
  sort: z.coerce.number().int().min(0).max(1000),
  active: z.boolean(),
});
