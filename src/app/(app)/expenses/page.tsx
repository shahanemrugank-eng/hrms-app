import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate, todayIn } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import { CancelTripButton, NewClaimForm, TripForm } from "./expenses-client";

export const metadata: Metadata = { title: "Travel and expenses" };

export default async function ExpensesPage() {
  const { company } = await requireCompanyPage("expenses.self", "/expenses");
  const supabase = await createClient();
  const { data: me } = await supabase.rpc("my_employee_id", { p_company_id: company.id });
  if (!me) {
    return (
      <>
        <PageHeader title="Travel and expenses" />
        <EmptyState title="You have no employee record in this company" />
      </>
    );
  }
  const readOnly = company.supportMode;
  const today = todayIn(company.timezone);

  const [{ data: trips }, { data: claims }, { data: advances }, { data: settings }] = await Promise.all([
    supabase
      .from("travel_requests")
      .select("id, purpose, from_city, to_city, depart_on, return_on, status, advance_requested, decision_note")
      .eq("employee_id", me)
      .order("depart_on", { ascending: false })
      .limit(30),
    supabase
      .from("expense_claims")
      .select("id, title, status, total, approved_total, submitted_at, reimbursed_via, reimbursed_on, decision_note")
      .eq("employee_id", me)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("advances")
      .select("id, amount, issued_on, status, settled_amount, travel_requests(purpose)")
      .eq("employee_id", me)
      .order("issued_on", { ascending: false }),
    supabase.from("expense_settings").select("claim_window_days").eq("company_id", company.id).maybeSingle(),
  ]);
  const claimable = (trips ?? [])
    .filter((t) => t.status === "approved" || t.status === "completed")
    .map((t) => ({ id: t.id, name: `${t.purpose} (${formatDate(t.depart_on)})` }));

  return (
    <>
      <PageHeader
        title="Travel and expenses"
        description={`Request trips, claim what you spent and see when it is paid. Claim within ${settings?.claim_window_days ?? 60} days of spending.`}
      />
      <div className="grid gap-8">
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">My claims</h2>
          {readOnly ? null : (
            <Card>
              <CardContent className="pt-6">
                <NewClaimForm companyId={company.id} trips={claimable} />
              </CardContent>
            </Card>
          )}
          {claims?.length ? (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Claim</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Claimed</TableHead>
                    <TableHead className="text-right">Approved</TableHead>
                    <TableHead>Paid</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {claims.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <Link
                          href={`/expenses/claims/${c.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {c.title}
                        </Link>
                        {c.decision_note ? (
                          <div className="text-xs text-muted-foreground">{c.decision_note}</div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={c.status} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(c.total)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {c.approved_total === null ? "-" : formatINR(c.approved_total)}
                      </TableCell>
                      <TableCell className="text-sm">
                        {c.reimbursed_on
                          ? `${c.reimbursed_via === "payroll" ? "With salary for" : "Bank transfer"} ${formatDate(c.reimbursed_on)}`
                          : "-"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <EmptyState title="No claims yet" description="Start a claim, add each expense and attach its receipt." />
          )}
        </section>

        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Trips</h2>
          {readOnly ? null : (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Request a trip</CardTitle>
                <CardDescription>Your manager approves it. Ask for an advance here if you need one.</CardDescription>
              </CardHeader>
              <CardContent>
                <TripForm companyId={company.id} today={today} />
              </CardContent>
            </Card>
          )}
          {trips?.length ? (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Trip</TableHead>
                    <TableHead>Dates</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Advance asked</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {trips.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell>
                        <div className="font-medium">{t.purpose}</div>
                        <div className="text-xs text-muted-foreground">
                          {t.from_city} to {t.to_city}
                          {t.decision_note ? ` · ${t.decision_note}` : ""}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">
                        {formatDate(t.depart_on)} to {formatDate(t.return_on)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={t.status} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {t.advance_requested ? formatINR(t.advance_requested) : "-"}
                      </TableCell>
                      <TableCell className="text-right">
                        {!readOnly && (t.status === "submitted" || t.status === "approved") ? (
                          <CancelTripButton companyId={company.id} requestId={t.id} />
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : null}
        </section>

        {advances?.length ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Advances</h2>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Trip</TableHead>
                    <TableHead>Paid on</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {advances.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>{a.travel_requests?.purpose}</TableCell>
                      <TableCell>{formatDate(a.issued_on)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(a.amount)}</TableCell>
                      <TableCell>
                        <StatusBadge status={a.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="text-sm text-muted-foreground">
              An open advance is set off against the trip&apos;s claim: you are paid the difference, or the extra is
              recovered from your salary.
            </p>
          </section>
        ) : null}
      </div>
    </>
  );
}
