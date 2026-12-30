import Decimal from "decimal.js";
import { z } from "zod";

/** The joiner's forms. Each section maps to one database write when an admin approves it (apply_submission). */
export const FORM_SECTIONS = [
  "personal",
  "pan",
  "aadhaar",
  "bank",
  "statutory",
  "emergency",
  "nominees_pf",
  "nominees_gratuity",
  "nominees_esi",
  "history",
] as const;
export type FormSection = (typeof FORM_SECTIONS)[number];

/** Same rule as private.no_aadhaar() in the database: no 12-digit number, with or without spaces or dashes. */
const AADHAAR_LIKE = /[0-9]{4}[ -]?[0-9]{4}[ -]?[0-9]{4}/;
export const hasAadhaarLike = (s: string) => AADHAAR_LIKE.test(s);
const AADHAAR_MESSAGE = "Don't enter an Aadhaar number (or any 12-digit number) here";

/** A field the form may leave out (not rendered, or an empty row cell) reads as "". */
const orBlank = <T extends z.ZodType>(schema: T) => z.preprocess((v) => v ?? "", schema);

const text = (max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min, "This is required")
    .max(max, `At most ${max} characters`)
    .refine((v) => !hasAadhaarLike(v), AADHAAR_MESSAGE);
const optionalText = (max: number) => orBlank(z.union([text(max), z.literal("")]).transform((v) => v || null));

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date")
  .refine((v) => {
    // Zod runs this even when the regex failed, so an invalid string must not throw.
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
  }, "Not a real date");
const optionalDate = orBlank(z.union([isoDate, z.literal("")]).transform((v) => v || null));
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a phone number, e.g. +91 98765 43210");

export const personalSchema = z
  .object({
    date_of_birth: isoDate,
    marital_status: orBlank(
      z.enum(["", "single", "married", "widowed", "divorced", "separated"]).transform((v) => v || null),
    ),
    father_or_spouse_name: optionalText(120),
    blood_group: orBlank(z.enum(["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]).transform((v) => v || null)),
    personal_email: orBlank(
      z.union([z.email("Enter a valid email").trim().toLowerCase(), z.literal("")]).transform((v) => v || null),
    ),
    phone: orBlank(z.union([phone, z.literal("")]).transform((v) => v || null)),
    address_current: text(500, 5),
    address_permanent: orBlank(z.union([text(500, 5), z.literal("")]).transform((v) => v || null)),
    same_address: z.literal("on").optional(),
  })
  .transform(({ same_address, ...v }) => ({
    ...v,
    address_permanent: same_address ? v.address_current : v.address_permanent,
  }))
  .refine((v) => v.address_permanent, { message: "Enter your permanent address", path: ["address_permanent"] });

export const panSchema = z.object({
  pan: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, "PAN looks like ABCDE1234F"),
});

export const aadhaarSchema = z.object({
  aadhaar_last4: z
    .string()
    .trim()
    .regex(/^[0-9]{4}$/, "Enter only the last 4 digits of your Aadhaar number"),
});

export const bankSchema = z
  .object({
    bank_account: z
      .string()
      .trim()
      .regex(/^[0-9]{9,18}$/, "Account number: 9 to 18 digits"),
    bank_account_confirm: z.string().trim(),
    ifsc: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "IFSC looks like HDFC0001234"),
  })
  .refine((v) => v.bank_account === v.bank_account_confirm, {
    message: "The account numbers do not match",
    path: ["bank_account_confirm"],
  });

export const statutorySchema = z.object({
  uan: orBlank(
    z
      .union([
        z
          .string()
          .trim()
          .regex(/^[0-9]{12}$/, "UAN: 12 digits"),
        z.literal(""),
      ])
      .transform((v) => v || null),
  ),
  previous_pf_member_id: orBlank(
    z
      .union([
        z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z0-9/]{5,30}$/, "PF member id: letters, digits and /"),
        z.literal(""),
      ])
      .transform((v) => v || null),
  ),
  international_worker: z.literal("on").optional().transform(Boolean),
});

const contactSchema = z.object({ name: text(120, 2), relationship: text(40, 2), phone });

const nomineeSchema = z.object({
  scheme: z.enum(["pf", "eps", "gratuity", "esi"]),
  name: text(120, 2),
  relationship: text(40, 2),
  date_of_birth: optionalDate,
  share_percent: orBlank(
    z
      .union([
        z
          .string()
          .trim()
          .regex(/^\d{1,3}(\.\d{1,2})?$/, "Share: a percentage like 50"),
        z.literal(""),
      ])
      .transform((v) => v || null),
  ),
  guardian_name: optionalText(120),
});

const jobSchema = z
  .object({
    employer: text(200, 2),
    designation: optionalText(100),
    from_date: isoDate,
    to_date: optionalDate,
    last_ctc: orBlank(
      z
        .union([
          z
            .string()
            .trim()
            .regex(/^\d{1,12}(\.\d{1,2})?$/, "CTC: an amount in rupees"),
          z.literal(""),
        ])
        .transform((v) => v || null),
    ),
    reason_for_leaving: optionalText(300),
  })
  .refine((j) => !j.to_date || j.to_date >= j.from_date, { message: "The end date is before the start date" });

/** Rows of a repeated form, named `prefix.0.field`, `prefix.1.field`, ... Rows left completely blank are dropped. */
export function rowsFrom(form: FormData, prefix: string): Record<string, string>[] {
  const rows = new Map<number, Record<string, string>>();
  for (const [key, value] of form.entries()) {
    const m = key.match(new RegExp(`^${prefix}\\.(\\d+)\\.(\\w+)$`));
    if (!m || typeof value !== "string") continue;
    const i = Number(m[1]);
    rows.set(i, { ...(rows.get(i) ?? {}), [m[2]!]: value });
  }
  return [...rows.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, r]) => r)
    .filter((r) => Object.entries(r).some(([k, v]) => k !== "scheme" && v.trim() !== ""));
}

const NOMINEE_SCHEMES: Record<string, readonly string[]> = {
  nominees_pf: ["pf", "eps"],
  nominees_gratuity: ["gratuity"],
  nominees_esi: ["esi"],
};

/** Ages are judged on the given date (the company's today). */
function isMinor(dob: string | null, today: string): boolean {
  if (!dob) return false;
  const [y, m, d] = today.split("-").map(Number);
  const eighteenth = `${String(y! - 18).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return dob > eighteenth;
}

export type PayloadResult = { ok: true; payload: Record<string, unknown> } | { ok: false; error: string };

const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Check the form and try again.";

/**
 * Validate one section of the joiner's form and build the payload stored for review.
 * PAN and bank account are encrypted here (with `encrypt`), so only ciphertext and the last 4 reach the database.
 */
export function buildPayload(
  section: FormSection,
  form: FormData,
  deps: { encrypt: (plain: string) => string; today: string },
): PayloadResult {
  const fields = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")) as Record<
    string,
    string
  >;
  const last4 = (s: string) => s.slice(-4);

  switch (section) {
    case "personal": {
      const r = personalSchema.safeParse(fields);
      return r.success ? { ok: true, payload: r.data } : { ok: false, error: firstError(r.error) };
    }
    case "pan": {
      const r = panSchema.safeParse(fields);
      if (!r.success) return { ok: false, error: firstError(r.error) };
      return { ok: true, payload: { pan: deps.encrypt(r.data.pan), pan_last4: last4(r.data.pan) } };
    }
    case "aadhaar": {
      const r = aadhaarSchema.safeParse(fields);
      return r.success ? { ok: true, payload: r.data } : { ok: false, error: firstError(r.error) };
    }
    case "bank": {
      const r = bankSchema.safeParse(fields);
      if (!r.success) return { ok: false, error: firstError(r.error) };
      return {
        ok: true,
        payload: {
          bank_account: deps.encrypt(r.data.bank_account),
          bank_account_last4: last4(r.data.bank_account),
          ifsc: r.data.ifsc,
        },
      };
    }
    case "statutory": {
      const r = statutorySchema.safeParse(fields);
      return r.success ? { ok: true, payload: r.data } : { ok: false, error: firstError(r.error) };
    }
    case "emergency": {
      const rows = rowsFrom(form, "contacts");
      if (rows.length < 1 || rows.length > 3) return { ok: false, error: "Give one to three emergency contacts" };
      const parsed = rows.map((r) => contactSchema.safeParse(r));
      const bad = parsed.find((p) => !p.success);
      if (bad && !bad.success) return { ok: false, error: firstError(bad.error) };
      return { ok: true, payload: { contacts: parsed.map((p) => p.data) } };
    }
    case "nominees_pf":
    case "nominees_gratuity":
    case "nominees_esi": {
      const schemes = NOMINEE_SCHEMES[section]!;
      const rows = rowsFrom(form, "nominees").map((r) => ({ ...r, scheme: r.scheme || schemes[0]! }));
      if (rows.length < 1 || rows.length > 10) return { ok: false, error: "Give at least one nominee" };
      const parsed = rows.map((r) => nomineeSchema.safeParse(r));
      const bad = parsed.find((p) => !p.success);
      if (bad && !bad.success) return { ok: false, error: firstError(bad.error) };
      const nominees = parsed.map((p) => p.data!);
      if (nominees.some((n) => !schemes.includes(n.scheme))) return { ok: false, error: "Unexpected scheme" };
      for (const scheme of schemes.filter((s) => s !== "esi")) {
        const of = nominees.filter((n) => n.scheme === scheme);
        if (!of.length) continue;
        if (of.some((n) => !n.share_percent)) return { ok: false, error: "Give each nominee's share" };
        const total = of.reduce((t, n) => t.plus(n.share_percent!), new Decimal(0));
        if (!total.eq(100)) {
          return {
            ok: false,
            error: `Shares for ${scheme.toUpperCase()} must add up to 100% (now ${total.toString()}%)`,
          };
        }
      }
      if (nominees.some((n) => isMinor(n.date_of_birth, deps.today) && !n.guardian_name)) {
        return { ok: false, error: "A nominee under 18 needs a guardian" };
      }
      return { ok: true, payload: { nominees } };
    }
    case "history": {
      const rows = rowsFrom(form, "jobs");
      if (rows.length > 10) return { ok: false, error: "Give at most ten previous jobs" };
      const parsed = rows.map((r) => jobSchema.safeParse(r));
      const bad = parsed.find((p) => !p.success);
      if (bad && !bad.success) return { ok: false, error: firstError(bad.error) };
      return { ok: true, payload: { jobs: parsed.map((p) => p.data) } };
    }
  }
}
