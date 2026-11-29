import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { inr, monthName } from "@/features/payroll/format";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My payslips" };

export default async function PayslipsPage() {
  const { company } = await requireCompanyPage("payslips.view", "/payslips");
  const supabase = await createClient();
  const { data: me } = await supabase.rpc("my_employee_id", { p_company_id: company.id });
  // Row-level security returns only this person's payslips from paid payrolls (admins see all, so filter).
  const { data: items } = me
    ? await supabase
        .from("payroll_items")
        .select("id, gross, deductions, net, payroll_runs!inner(month, kind, status, paid_on)")
        .eq("employee_id", me)
        .in("payroll_runs.status", ["paid", "locked"])
    : { data: [] };
  const rows = [...(items ?? [])].sort((a, b) =>
    (b.payroll_runs?.month ?? "").localeCompare(a.payroll_runs?.month ?? ""),
  );

  return (
    <>
      <PageHeader title="My payslips" description="Your payslips appear here once the month's salary is paid." />
      {!rows.length ? (
        <EmptyState title="No payslips yet" />
      ) : (
        <div className="max-w-3xl overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">Gross</TableHead>
                <TableHead className="text-right">Deductions</TableHead>
                <TableHead className="text-right">Net pay</TableHead>
                <TableHead>Paid on</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="font-medium">
                    {monthName(i.payroll_runs?.month ?? "")}
                    {i.payroll_runs?.kind === "off_cycle" ? " (off-cycle)" : ""}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{inr(String(i.gross))}</TableCell>
                  <TableCell className="text-right tabular-nums">{inr(String(i.deductions))}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{inr(String(i.net))}</TableCell>
                  <TableCell>{i.payroll_runs?.paid_on ? formatDate(i.payroll_runs.paid_on) : "—"}</TableCell>
                  <TableCell>
                    <a href={`/api/payslips/${i.id}`} target="_blank" rel="noopener" className="text-sm underline">
                      Payslip (PDF)
                    </a>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
