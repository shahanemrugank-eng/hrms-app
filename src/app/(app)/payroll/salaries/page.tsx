import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { inr } from "@/features/payroll/format";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate, todayIn } from "@/lib/dates";
import { sum } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import { PayrollTabs } from "../payroll-tabs";

export const metadata: Metadata = { title: "Salaries" };

export default async function SalariesPage() {
  const { company } = await requireCompanyPage("payroll.manage", "/payroll/salaries");
  const supabase = await createClient();
  const today = todayIn(company.timezone);
  const [{ data: people }, { data: structures }] = await Promise.all([
    supabase.rpc("company_directory", { p_company_id: company.id }),
    supabase
      .from("salary_structures")
      .select("employee_id, effective_from, structure_lines(monthly_amount, salary_components(type))")
      .eq("company_id", company.id)
      .order("effective_from"),
  ]);
  const current = new Map<string, { from: string; gross: string; next: string | null }>();
  for (const s of structures ?? []) {
    const gross = sum(
      s.structure_lines.filter((l) => l.salary_components?.type === "earning").map((l) => String(l.monthly_amount)),
    ).toFixed(2);
    const cur = current.get(s.employee_id);
    if (s.effective_from <= today)
      current.set(s.employee_id, { from: s.effective_from, gross, next: cur?.next ?? null });
    else if (cur) cur.next = s.effective_from;
    else current.set(s.employee_id, { from: "", gross: "", next: s.effective_from });
  }
  const list = (people ?? []).filter(
    // Joiners too (invited or joining soon), so their salary can be set before the first payroll.
    (p) =>
      p.membership_status === "active" ||
      ((p.membership_status === "pre_joining" || p.membership_status === "invited") && !p.exit_date) ||
      (p.exit_date && p.exit_date >= today.slice(0, 8) + "01"),
  );

  return (
    <>
      <PageHeader
        title="Payroll"
        description="Monthly salary of each person. A change takes effect from a date; history is kept."
      />
      <PayrollTabs current="salaries" />
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Person</TableHead>
              <TableHead>Code</TableHead>
              <TableHead className="text-right">Monthly gross</TableHead>
              <TableHead>Since</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((p) => {
              const s = current.get(p.employee_id);
              return (
                <TableRow key={p.employee_id}>
                  <TableCell className="font-medium">
                    <Link href={`/payroll/salaries/${p.employee_id}`} className="hover:underline">
                      {p.full_name || p.email}
                    </Link>
                  </TableCell>
                  <TableCell>{p.code}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {s?.gross ? inr(s.gross) : <span className="text-destructive">Not set</span>}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {s?.from ? formatDate(s.from) : "—"}
                    {s?.next ? ` · change on ${formatDate(s.next)}` : ""}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
