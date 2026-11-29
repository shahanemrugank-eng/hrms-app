import { formatINR } from "@/lib/money";

export const inr = (v: string | number | null | undefined) => formatINR(String(v ?? 0), { decimals: 0 });

export const monthName = (month: string) =>
  new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month.slice(0, 7)}-01T00:00:00Z`),
  );

export const RUN_STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  computed: "Computed",
  reviewed: "Reviewed",
  approved: "Approved",
  paid: "Paid",
  locked: "Locked",
};
