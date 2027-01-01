import { formatDate, type IsoDate } from "@/lib/dates";
import { formatINR, sum } from "@/lib/money";

/**
 * Appointment, confirmation, relieving and experience letters: the facts a letter needs, which of them must be present before it can be
 * issued, and placeholder substitution. Pure: the server gathers the facts, renders the PDF and stores it.
 */
export type LetterKind = "appointment" | "confirmation" | "relieving" | "experience";
export const LETTER_KINDS: LetterKind[] = ["appointment", "confirmation", "relieving", "experience"];
export const LETTER_LABELS: Record<LetterKind, string> = {
  appointment: "Appointment letter",
  confirmation: "Confirmation letter",
  relieving: "Relieving letter",
  experience: "Experience letter",
};

export interface LetterFacts {
  company: {
    legal_name: string | null;
    registered_address: string | null;
    registration_no: string | null;
    signatory_name: string | null;
    signatory_designation: string | null;
  };
  employee: {
    name: string;
    code: string;
    address: string | null;
    designation: string | null;
    department: string | null;
    grade: string | null;
    skill_category: string | null;
    employment_type: string;
    join_date: IsoDate;
    work_state: string | null;
    probation_end: IsoDate | null;
    contract_end: IsoDate | null;
    notice_days: number | null;
  };
  /** The salary structure in force on the join date (earnings only). */
  wages: { lines: { label: string; amount: string }[]; pf: boolean; esi: boolean } | null;
  work: { hours_per_day: number; weekly_offs: Record<string, "all" | number[]> };
  leave: { name: string; annual_quota: number }[];
  /** Relieving and experience letters: the accepted (or closed) separation's last day. */
  exit: { last_day: IsoDate } | null;
  letter: { reference: string; date: IsoDate };
}

export const SKILL_LABELS: Record<string, string> = {
  unskilled: "Unskilled",
  semi_skilled: "Semi-skilled",
  skilled: "Skilled",
  highly_skilled: "Highly skilled",
};

export const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  permanent: "Permanent",
  probation: "On probation",
  fixed_term: "Fixed term",
  intern: "Intern",
  consultant: "Consultant",
};

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORDINAL = ["", "1st", "2nd", "3rd", "4th", "5th"];

/** "Sunday; Saturday (2nd and 4th)". */
export function describeWeeklyOffs(offs: Record<string, "all" | number[]>): string {
  const parts = Object.entries(offs)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([day, which]) => {
      const name = DAYS[Number(day)] ?? day;
      if (which === "all") return name;
      const list = [...which].sort().map((n) => ORDINAL[n] ?? String(n));
      return `${name} (${list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0]})`;
    });
  return parts.length ? parts.join("; ") : "None";
}

/** Fields a letter cannot be issued without, with the label shown when one is missing. */
const MUST: Record<LetterKind, [string, string][]> = {
  appointment: [
    ["company.legal_name", "Company legal name (Onboarding settings)"],
    ["company.registered_address", "Registered address (Onboarding settings)"],
    ["company.signatory_name", "Signatory name (Onboarding settings)"],
    ["company.signatory_designation", "Signatory designation (Onboarding settings)"],
    ["employee.address", "Employee's current address (personal details)"],
    ["employee.designation", "Designation"],
    ["employee.grade", "Grade"],
    ["employee.skill_category", "Skill category"],
    ["employee.work_state", "Work state"],
    ["employee.notice_days", "Notice period"],
    ["wages.gross", "Salary structure in force on the join date"],
  ],
  confirmation: [
    ["company.legal_name", "Company legal name (Onboarding settings)"],
    ["company.signatory_name", "Signatory name (Onboarding settings)"],
    ["company.signatory_designation", "Signatory designation (Onboarding settings)"],
    ["employee.designation", "Designation"],
    ["employee.probation_end", "Probation end date"],
    ["employee.notice_days", "Notice period"],
  ],
  relieving: [
    ["company.legal_name", "Company legal name (Onboarding settings)"],
    ["company.signatory_name", "Signatory name (Onboarding settings)"],
    ["company.signatory_designation", "Signatory designation (Onboarding settings)"],
    ["employee.designation", "Designation"],
    ["exit.last_day", "An accepted separation with a last day"],
  ],
  experience: [
    ["company.legal_name", "Company legal name (Onboarding settings)"],
    ["company.signatory_name", "Signatory name (Onboarding settings)"],
    ["company.signatory_designation", "Signatory designation (Onboarding settings)"],
    ["employee.designation", "Designation"],
    ["exit.last_day", "An accepted separation with a last day"],
  ],
};

/** Every placeholder value for a letter, and the "must" fields that are empty. */
export function letterFields(kind: LetterKind, f: LetterFacts): { values: Record<string, string>; missing: string[] } {
  const e = f.employee;
  const gross = f.wages?.lines.length ? sum(f.wages.lines.map((l) => l.amount)) : null;
  const term =
    e.employment_type === "fixed_term" && e.contract_end
      ? ` The contract ends on ${formatDate(e.contract_end)}.`
      : e.probation_end
        ? ` You will be on probation until ${formatDate(e.probation_end)}.`
        : "";
  const values: Record<string, string> = {
    "company.legal_name": f.company.legal_name ?? "",
    "company.registered_address": f.company.registered_address ?? "",
    "company.registration_no": f.company.registration_no ?? "",
    "company.signatory_name": f.company.signatory_name ?? "",
    "company.signatory_designation": f.company.signatory_designation ?? "",
    "letter.reference": f.letter.reference,
    "letter.date": formatDate(f.letter.date),
    "employee.name": e.name,
    "employee.code": e.code,
    "employee.address": e.address ?? "",
    "employee.designation": e.designation ?? "",
    "employee.department": e.department ?? "the company",
    "employee.grade": e.grade ?? "",
    "employee.skill_category": e.skill_category ? (SKILL_LABELS[e.skill_category] ?? e.skill_category) : "",
    "employee.employment_type": EMPLOYMENT_TYPE_LABELS[e.employment_type] ?? e.employment_type,
    "employee.term_line": term,
    "employee.join_date": formatDate(e.join_date),
    "employee.work_state": e.work_state ?? "",
    "employee.probation_end": e.probation_end ? formatDate(e.probation_end) : "",
    "employee.notice_days": e.notice_days === null ? "" : String(e.notice_days),
    "wages.gross": gross ? `Rs. ${formatINR(gross, { symbol: false })}` : "",
    "wages.lines": (f.wages?.lines ?? [])
      .map((l) => `   - ${l.label}: Rs. ${formatINR(l.amount, { symbol: false })} a month`)
      .join("\n"),
    "work.hours_per_day": String(f.work.hours_per_day),
    "work.weekly_offs": describeWeeklyOffs(f.work.weekly_offs),
    "leave.entitlement": f.leave.length
      ? f.leave
          .filter((l) => l.annual_quota > 0)
          .map((l) => `${l.name} ${l.annual_quota} days a year`)
          .join("; ") || "as per the company's leave policy"
      : "as per the company's leave policy",
    "benefits.pf": f.wages ? (f.wages.pf ? "applies" : "does not apply") : "",
    "benefits.esi": f.wages ? (f.wages.esi ? "applies" : "does not apply") : "",
    "exit.last_day": f.exit ? formatDate(f.exit.last_day) : "",
  };
  const missing = MUST[kind].filter(([key]) => !values[key]).map(([, label]) => label);
  return { values, missing };
}

/** Replace {{placeholders}}. Unknown placeholders are reported so a template typo is caught before issuing. */
export function renderLetter(body: string, values: Record<string, string>): { text: string; unknown: string[] } {
  const unknown = new Set<string>();
  const text = body.replace(/\{\{\s*([a-z_]+\.[a-z_]+)\s*\}\}/g, (_, key: string) => {
    if (key in values) return values[key]!;
    unknown.add(key);
    return "";
  });
  return { text, unknown: [...unknown] };
}

/** Placeholders a template may use, for the settings page. */
export const PLACEHOLDERS = [
  "company.legal_name",
  "company.registered_address",
  "company.registration_no",
  "company.signatory_name",
  "company.signatory_designation",
  "letter.reference",
  "letter.date",
  "employee.name",
  "employee.code",
  "employee.address",
  "employee.designation",
  "employee.department",
  "employee.grade",
  "employee.skill_category",
  "employee.employment_type",
  "employee.term_line",
  "employee.join_date",
  "employee.work_state",
  "employee.probation_end",
  "employee.notice_days",
  "wages.gross",
  "wages.lines",
  "work.hours_per_day",
  "work.weekly_offs",
  "leave.entitlement",
  "benefits.pf",
  "benefits.esi",
  "exit.last_day",
] as const;

const PREFIX: Record<LetterKind, string> = {
  appointment: "APT",
  confirmation: "CNF",
  relieving: "REL",
  experience: "EXP",
};

/** e.g. "APT/E009/20261230-1". Must match issued_letters.reference_no. */
export function letterReference(kind: LetterKind, code: string, date: IsoDate, n: number): string {
  const prefix = PREFIX[kind];
  const safeCode = code.toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  return `${prefix}/${safeCode}/${date.replaceAll("-", "")}-${n}`;
}
