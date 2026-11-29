import { IMPORT_COLUMNS } from "@/features/people/schemas";
import { toCsv } from "@/lib/csv";

export const dynamic = "force-static";

/** CSV template for importing people. */
export function GET() {
  const csv = toCsv([
    [...IMPORT_COLUMNS],
    ["asha.rao@example.com", "Asha Rao", "E001", "Engineering", "Engineering Manager", "", "MH", "", "2026-04-01"],
    ["ravi.k@example.com", "Ravi Kumar", "E002", "Engineering", "Software Engineer", "E001", "KA", "", "2026-04-15"],
  ]);
  return new Response(`﻿${csv}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="people-import-template.csv"',
    },
  });
}
