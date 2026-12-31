import { IMPORT_COLUMNS } from "@/features/assets/schemas";
import { toCsv } from "@/lib/csv";

export const dynamic = "force-static";

/** CSV template for importing the asset register. */
export function GET() {
  const csv = toCsv([
    [...IMPORT_COLUMNS],
    [
      "LT-0001",
      "laptop",
      "Dell Latitude 5440",
      "Dell",
      "Latitude 5440",
      "7HX2JK3",
      "2025-06-12",
      "68500.00",
      "Acme IT Supplies",
      "INV-2291",
      "2028-06-11",
      "Pune office",
      "good",
      "",
    ],
    [
      "CH-0001",
      "furniture",
      "Ergonomic chair",
      "",
      "",
      "",
      "2024-11-02",
      "12400.00",
      "",
      "",
      "",
      "Pune office",
      "fair",
      "Seat cushion worn",
    ],
  ]);
  return new Response(`\uFEFF${csv}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="asset-import-template.csv"',
    },
  });
}
