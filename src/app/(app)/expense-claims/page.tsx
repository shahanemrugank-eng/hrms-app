import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireCompanyPage } from "@/lib/auth/session";
import { addDays, formatDate, todayIn } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import { AdvanceForm, ExportForm } from "../expenses/expenses-client";

export const metadata: Metadata = { title: "Expense claims" };

const OPEN = ["submitted", "approved", "finance_checked"];

export default async function ExpenseClaimsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { company } = await requireCompanyPage("expenses.manage", "/expense-claims");
  const { status } = await searchParams;
  const supabase = await createClient();
  const today = todayIn(company.timezone);
  const readOnly = company.supportMode;

  let claimQuery = supabase
    .from("expense_claims")
    .select("id, employee_id, title, status, total, approved_total, submitted_at, reimbursed_on, advance_id")
    .eq("company_id", company.id)
    .order("submitted_at", { ascending: false, nullsFirst: false })
    .limit(200);
  claimQuery = status && status !== "open" ? claimQuery.eq("status", status) : claimQuery.in("status", OPEN);

  const [{ data: claims }, { data: trips }, { data: advances }, { data: people }, { data: settings }] =
    await Promise.all([
      claimQuery,
      supabase
        .from("travel_requests")
        .select("id, employee_id, purpose, depart_on, advance_requested, advances(id)")
        .eq("company_id", company.id)
        .eq("status", "approved")
        .not("advance_requested", "is", null)
        .order("depart_on"),
      supabase
        .from("advances")
        .select("id, employee_id, amount, issued_on, travel_requests(purpose, return_on)")
        .eq("company_id", company.id)
        .eq("status", "open")
        .order("issued_on"),
      supabase.rpc("company_directory", { p_company_id: company.id }),
      supabase.from("expense_settings").select("require_finance_check").eq("company_id", company.id).maybeSingle(),
    ]);
  const who = new Map((people ?? []).map((p) => [p.employee_id, p.full_name]));
  const needAdvance = (trips ?? []).filter((t) => !t.advances?.length);
  const tabs = [
    ["open", "Open"],
    ["reimbursed", "Reimbursed"],
    ["rejected", "Rejected"],
    ["draft", "Drafts"],
  ];
  const next = (s: string) =>
    s === "submitted"
      ? "Waiting for the approver"
      : s === "approved" && settings?.require_finance_check
        ? "Finance check"
        : s === "approved" || s === "finance_checked"
          ? "Reimburse"
          : "";

  return (
    <>
      <PageHeader
        title="Expense claims"
        description="Check, reimburse and report on claims. Approvers decide in Approvals; you can decide any claim but your own."
      />
      <div className="grid gap-8">
        <nav className="flex gap-3 text-sm">
          {tabs.map(([k, label]) => (
            <Link
              key={k}
              href={`/expense-claims?status=${k}`}
              className={
                (status ?? "open") === k ? "font-semibold underline underline-offset-4" : "text-muted-foreground"
              }
            >
              {label}
            </Link>
          ))}
        </nav>
        {claims?.length ? (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Claim</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Claimed</TableHead>
                  <TableHead className="text-right">Approved</TableHead>
                  <TableHead>Next</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {claims.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>{who.get(c.employee_id) ?? "-"}</TableCell>
                    <TableCell>
                      <Link
                        href={`/expenses/claims/${c.id}`}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {c.title}
                      </Link>
                      {c.submitted_at ? (
                        <div className="text-xs text-muted-foreground">
                          Submitted {formatDate(todayIn(company.timezone, new Date(c.submitted_at)))}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={c.status} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(c.total)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {c.approved_total === null ? "-" : formatINR(c.approved_total)}
                    </TableCell>
                    <TableCell className="text-sm">{next(c.status)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <EmptyState title="No claims here" />
        )}

        {needAdvance.length ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Advances to pay</h2>
            {needAdvance.map((t) => (
              <div key={t.id} className="grid gap-2 rounded-md border p-3 text-sm">
                <div>
                  <span className="font-medium">{who.get(t.employee_id)}</span> · {t.purpose} · leaves{" "}
                  {formatDate(t.depart_on)} · asked {formatINR(t.advance_requested ?? 0)}
                </div>
                {readOnly ? null : (
                  <AdvanceForm
                    companyId={company.id}
                    requestId={t.id}
                    suggested={Number(t.advance_requested).toFixed(2)}
                    today={today}
                  />
                )}
              </div>
            ))}
          </section>
        ) : null}

        {advances?.length ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Open advances</h2>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Trip</TableHead>
                    <TableHead>Paid on</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {advances.map((a) => {
                    const back = a.travel_requests?.return_on;
                    const overdue = back && addDays(back, 30) < today;
                    return (
                      <TableRow key={a.id}>
                        <TableCell>{who.get(a.employee_id)}</TableCell>
                        <TableCell>
                          {a.travel_requests?.purpose}
                          {overdue ? (
                            <div className="text-xs text-amber-700">Trip ended over 30 days ago: no claim yet</div>
                          ) : null}
                        </TableCell>
                        <TableCell>{formatDate(a.issued_on)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatINR(a.amount)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <p className="text-sm text-muted-foreground">
              Exit settlement reads open advances: anything not claimed is recovered then.
            </p>
          </section>
        ) : null}

        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Registers</h2>
          <p className="text-sm text-muted-foreground">
            The GST register lists bills in the company&apos;s name with a vendor GSTIN, for your accountant to match in
            GSTR-2B.
          </p>
          <ExportForm companyId={company.id} from={`${today.slice(0, 7)}-01`} to={today} />
        </section>
      </div>
    </>
  );
}
