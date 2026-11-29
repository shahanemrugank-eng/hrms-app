import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { inr, monthName, RUN_STATUS_LABEL } from "@/features/payroll/format";
import { requireCompanyPage } from "@/lib/auth/session";
import { todayIn } from "@/lib/dates";
import { sum } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import { PayrollTabs } from "./payroll-tabs";
import { NewRun } from "./runs-client";

export const metadata: Metadata = { title: "Payroll" };

export default async function PayrollPage() {
  const { company } = await requireCompanyPage("payroll.manage", "/payroll");
  const supabase = await createClient();
  const { data: runs } = await supabase
    .from("payroll_runs")
    .select("id, month, kind, status, payroll_items(net)")
    .eq("company_id", company.id)
    .order("month", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(36);

  return (
    <>
      <PageHeader
        title="Payroll"
        description="Monthly payroll: compute, review, approve, pay and lock. The app never moves money."
      />
      <PayrollTabs current="runs" />
      <div className="grid gap-8">
        {company.supportMode ? null : (
          <NewRun companyId={company.id} thisMonth={todayIn(company.timezone).slice(0, 7)} />
        )}
        {!runs?.length ? (
          <EmptyState title="No payroll yet" description="Start one for a month once salaries are set." />
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">People</TableHead>
                  <TableHead className="text-right">Net pay</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">
                      <Link href={`/payroll/runs/${r.id}`} className="hover:underline">
                        {monthName(r.month)}
                      </Link>
                    </TableCell>
                    <TableCell>{r.kind === "regular" ? "Regular" : "Off-cycle"}</TableCell>
                    <TableCell>
                      <StatusBadge
                        status={
                          r.status === "paid" || r.status === "locked"
                            ? "approved"
                            : r.status === "approved"
                              ? "active"
                              : r.status === "draft"
                                ? "draft"
                                : "pending"
                        }
                        label={RUN_STATUS_LABEL[r.status]}
                      />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.payroll_items.length || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.payroll_items.length ? inr(sum(r.payroll_items.map((i) => String(i.net))).toFixed(2)) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </>
  );
}
