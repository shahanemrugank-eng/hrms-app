import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { loadReport, REPORTS, type ReportKind } from "@/features/reports/data";
import { canView, requireCompanyPage } from "@/lib/auth/session";
import { addDays, todayIn } from "@/lib/dates";
import { sum } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

import { ExportButton } from "./reports-client";

export const metadata: Metadata = { title: "Reports" };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ r?: string; from?: string; to?: string; year?: string; month?: string }>;
}) {
  const { company } = await requireCompanyPage("reports.view", "/reports");
  const sp = await searchParams;
  const today = todayIn(company.timezone);
  const canPayroll = canView(company, "payroll.manage") && !company.supportMode;
  const kinds = (Object.keys(REPORTS) as ReportKind[]).filter((k) => k !== "payroll" || canPayroll);
  const kind: ReportKind = kinds.includes(sp.r as ReportKind) ? (sp.r as ReportKind) : "time";
  const from = sp.from && ISO.test(sp.from) ? sp.from : `${today.slice(0, 8)}01`;
  const to = sp.to && ISO.test(sp.to) && sp.to >= from ? sp.to : today;
  const year = sp.year && /^\d{4}$/.test(sp.year) ? Number(sp.year) : Number(today.slice(0, 4));
  const lastMonth = addDays(`${today.slice(0, 8)}01`, -1).slice(0, 7);
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : lastMonth;
  const params = { from, to, year, month };

  let table: Awaited<ReturnType<typeof loadReport>> | null = null;
  let error: string | null = null;
  try {
    table = await loadReport(await createClient(), company.id, kind, params);
  } catch (e) {
    error = (e as { message?: string }).message ?? "The report could not be produced.";
  }
  const scope =
    company.role === "admin" || company.supportMode
      ? "everyone"
      : company.role === "manager"
        ? "you and your direct reports"
        : "you";

  return (
    <>
      <PageHeader title="Reports" description={`Each report shows what your screens show: here, ${scope}.`} />
      <nav aria-label="Reports" className="mb-6 flex gap-1 overflow-x-auto border-b">
        {kinds.map((k) => (
          <Link
            key={k}
            href={`/reports?r=${k}`}
            aria-current={k === kind ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium text-muted-foreground",
              k === kind ? "border-primary text-foreground" : "border-transparent hover:text-foreground",
            )}
          >
            {REPORTS[k]}
          </Link>
        ))}
      </nav>

      <form className="mb-4 flex flex-wrap items-end gap-3" method="get">
        <input type="hidden" name="r" value={kind} />
        {kind === "time" || kind === "attendance" ? (
          <>
            <label className="grid gap-1 text-sm">
              From
              <Input type="date" name="from" defaultValue={from} max={today} className="w-40" />
            </label>
            <label className="grid gap-1 text-sm">
              To
              <Input type="date" name="to" defaultValue={to} max={today} className="w-40" />
            </label>
          </>
        ) : null}
        {kind === "leave" ? (
          <label className="grid gap-1 text-sm">
            Leave year
            <Input type="number" name="year" defaultValue={year} min={2000} max={2100} className="w-28" />
          </label>
        ) : null}
        {kind === "payroll" ? (
          <label className="grid gap-1 text-sm">
            Month
            <Input type="month" name="month" defaultValue={month} className="w-44" />
          </label>
        ) : null}
        {kind !== "estimates" ? (
          <Button type="submit" variant="outline">
            Show
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">
            Open tasks and their logged time, for projects you own or as an admin.
          </p>
        )}
        {table?.rows.length ? <ExportButton companyId={company.id} kind={kind} params={params} /> : null}
      </form>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : !table?.rows.length ? (
        <EmptyState
          title="Nothing to show"
          description={kind === "payroll" ? "No approved payroll for this month." : "Try another period."}
        />
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table data-testid="report-table">
            <TableHeader>
              <TableRow>
                {table.columns.map((c, i) => (
                  <TableHead key={c} className={table!.numeric.includes(i) ? "text-right" : undefined}>
                    {c}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {table.rows.map((r, ri) => (
                <TableRow key={ri}>
                  {r.map((v, i) => (
                    <TableCell key={i} className={table!.numeric.includes(i) ? "text-right tabular-nums" : undefined}>
                      {v}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
              <TableRow className="font-medium">
                {table.columns.map((_, i) => (
                  <TableCell key={i} className={table!.numeric.includes(i) ? "text-right tabular-nums" : undefined}>
                    {i === 0
                      ? "Total"
                      : table!.numeric.includes(i)
                        ? sum(table!.rows.map((r) => String(r[i])))
                            .toFixed(2)
                            .replace(/\.00$/, "")
                        : ""}
                  </TableCell>
                ))}
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
