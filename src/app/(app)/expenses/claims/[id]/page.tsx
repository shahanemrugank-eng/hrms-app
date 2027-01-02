import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { can } from "@/lib/capabilities";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate, todayIn } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import {
  ClaimOwnerActions,
  DecideClaim,
  FinanceCheckButton,
  LineForm,
  ReceiptButton,
  ReceiptUpload,
  ReimburseForm,
  RemoveLineButton,
  ReopenWindowForm,
} from "../../expenses-client";

export const metadata: Metadata = { title: "Expense claim" };

export default async function ClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, company } = await requireCompanyPage("expenses.self", `/expenses/claims/${id}`);
  const supabase = await createClient();
  const { data: claim } = await supabase
    .from("expense_claims")
    .select(
      "id, employee_id, title, status, total, approved_total, approver_id, submitted_at, decision_note, finance_at, finance_note, window_reopened_reason, reimbursed_via, reimbursed_amount, reimbursed_on, reimbursement_ref, decided_by, travel_requests(purpose, from_city, to_city, depart_on, return_on)",
    )
    .eq("id", id)
    .eq("company_id", company.id)
    .maybeSingle();
  if (!claim) notFound();

  const [
    { data: me },
    { data: membership },
    { data: lines },
    { data: categories },
    { data: settings },
    { data: people },
  ] = await Promise.all([
    supabase.rpc("my_employee_id", { p_company_id: company.id }),
    supabase.from("memberships").select("id").eq("company_id", company.id).eq("user_id", session.userId).maybeSingle(),
    supabase
      .from("expense_lines")
      .select(
        "id, spent_on, description, city, city_tier, units, amount, km, vehicle, limit_amount, over_limit, justification, receipt_path, vendor_name, vendor_gstin, invoice_no, gst_amount, approved_amount, expense_categories(name, kind, requires_receipt)",
      )
      .eq("claim_id", id)
      .order("spent_on"),
    supabase
      .from("expense_categories")
      .select("id, name, kind, requires_receipt")
      .eq("company_id", company.id)
      .eq("active", true)
      .order("name"),
    supabase
      .from("expense_settings")
      .select("mileage_rates, require_finance_check, receipt_required_above")
      .eq("company_id", company.id)
      .maybeSingle(),
    supabase.rpc("company_directory", { p_company_id: company.id }),
  ]);

  const readOnly = company.supportMode;
  const isOwner = claim.employee_id === me;
  const isAdmin = !readOnly && can(company.role, "expenses.manage");
  const isApprover = !readOnly && !isOwner && !!membership && claim.approver_id === membership.id;
  const canDecide = claim.status === "submitted" && (isApprover || (isAdmin && !isOwner));
  const editable = !readOnly && isOwner && claim.status === "draft";
  const person = (people ?? []).find((p) => p.employee_id === claim.employee_id);
  const threshold = Number(settings?.receipt_required_above ?? 500);
  const trip = claim.travel_requests;
  const today = todayIn(company.timezone);

  return (
    <>
      <PageHeader
        title={claim.title}
        description={`${person?.full_name ?? ""}${trip ? ` · trip: ${trip.purpose}, ${trip.from_city} to ${trip.to_city}, ${formatDate(trip.depart_on)} to ${formatDate(trip.return_on)}` : ""}`}
        actions={
          <Link
            href={isOwner ? "/expenses" : isAdmin ? "/expense-claims" : "/approvals"}
            className="text-sm underline-offset-4 hover:underline"
          >
            Back
          </Link>
        }
      />
      <div className="grid gap-6">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <StatusBadge status={claim.status} />
          <span>
            Claimed <strong className="tabular-nums">{formatINR(claim.total)}</strong>
          </span>
          {claim.approved_total !== null ? (
            <span>
              Approved <strong className="tabular-nums">{formatINR(claim.approved_total)}</strong>
            </span>
          ) : null}
          {claim.reimbursed_on ? (
            <span>
              Paid {formatINR(claim.reimbursed_amount ?? 0)}{" "}
              {claim.reimbursed_via === "payroll" ? "with salary for" : "by transfer on"}{" "}
              {formatDate(claim.reimbursed_on)}
              {claim.reimbursement_ref ? ` (${claim.reimbursement_ref})` : ""}
            </span>
          ) : null}
        </div>
        {claim.decision_note ? <p className="text-sm">Approver&apos;s note: {claim.decision_note}</p> : null}
        {claim.finance_note ? <p className="text-sm">Finance note: {claim.finance_note}</p> : null}
        {claim.window_reopened_reason ? (
          <p className="text-sm text-muted-foreground">Older expenses allowed: {claim.window_reopened_reason}</p>
        ) : null}

        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Expense</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Limit</TableHead>
                <TableHead className="text-right">Approved</TableHead>
                <TableHead>Receipt</TableHead>
                {editable ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(lines ?? []).map((l) => {
                const cat = l.expense_categories;
                const needsReceipt = cat?.kind === "amount" && (cat.requires_receipt || Number(l.amount) > threshold);
                return (
                  <TableRow key={l.id}>
                    <TableCell className="whitespace-nowrap">{formatDate(l.spent_on)}</TableCell>
                    <TableCell>
                      <div className="font-medium">
                        {cat?.name}: {l.description}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {[
                          l.city ? `${l.city} (tier ${l.city_tier})` : null,
                          l.km ? `${l.km} km` : null,
                          cat?.kind !== "mileage" && Number(l.units) !== 1 ? `${l.units} days` : null,
                          l.vendor_gstin ? `GSTIN ${l.vendor_gstin}, invoice ${l.invoice_no}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                      {l.over_limit ? (
                        <div className="text-xs text-amber-700">Over the limit: {l.justification}</div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(l.amount)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {l.limit_amount === null ? "-" : formatINR(l.limit_amount)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {l.approved_amount === null ? "-" : formatINR(l.approved_amount)}
                    </TableCell>
                    <TableCell>
                      {l.receipt_path ? (
                        <ReceiptButton companyId={company.id} lineId={l.id} />
                      ) : editable && cat?.kind === "amount" ? (
                        <ReceiptUpload companyId={company.id} lineId={l.id} />
                      ) : needsReceipt ? (
                        <span className="text-xs text-destructive">Needed</span>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                    {editable ? (
                      <TableCell className="text-right">
                        <RemoveLineButton companyId={company.id} lineId={l.id} />
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        {editable ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add an expense</CardTitle>
              <CardDescription>
                Distance and daily allowances are worked out from the company policy. Receipts are PDF, PNG or JPEG, up
                to 10 MB, and each receipt can be claimed once.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <LineForm
                companyId={company.id}
                claimId={claim.id}
                today={today}
                rates={(settings?.mileage_rates ?? {}) as Record<string, number>}
                categories={(categories ?? []).map((c) => ({
                  id: c.id,
                  name: c.name,
                  kind: c.kind as "amount" | "mileage" | "per_diem",
                  requiresReceipt: c.requires_receipt,
                }))}
              />
            </CardContent>
          </Card>
        ) : null}

        {!readOnly && isOwner ? (
          <ClaimOwnerActions companyId={company.id} claimId={claim.id} status={claim.status} />
        ) : null}

        {canDecide ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Your decision</CardTitle>
              <CardDescription>
                Lower an amount to approve part of an expense. You cannot approve more than claimed.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <DecideClaim
                companyId={company.id}
                claimId={claim.id}
                lines={(lines ?? []).map((l) => ({
                  id: l.id,
                  label: `${formatDate(l.spent_on)} ${l.expense_categories?.name}: ${l.description}`,
                  amount: Number(l.amount).toFixed(2),
                  overLimit: l.over_limit,
                }))}
              />
            </CardContent>
          </Card>
        ) : null}

        {isAdmin && !isOwner && claim.status === "approved" && settings?.require_finance_check ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Finance check</CardTitle>
              <CardDescription>
                Check the receipts and GST details. It must be someone other than the approver.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FinanceCheckButton companyId={company.id} claimId={claim.id} />
            </CardContent>
          </Card>
        ) : null}

        {isAdmin &&
        (claim.status === "finance_checked" || (claim.status === "approved" && !settings?.require_finance_check)) ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Reimburse</CardTitle>
              <CardDescription>
                Through payroll it is added to net pay as a reimbursement (not salary). An open trip advance is set off
                first.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ReimburseForm companyId={company.id} claimId={claim.id} month={today.slice(0, 7)} />
            </CardContent>
          </Card>
        ) : null}

        {isAdmin && claim.status === "draft" && !claim.window_reopened_reason ? (
          <ReopenWindowForm companyId={company.id} claimId={claim.id} />
        ) : null}
      </div>
    </>
  );
}
