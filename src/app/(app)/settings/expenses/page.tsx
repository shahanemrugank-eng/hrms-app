import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import { CategoryRow, CityTierForm, LimitForm, PolicyForm, RemoveLimitButton } from "../../expenses/expenses-client";

export const metadata: Metadata = { title: "Expense policy" };

export default async function ExpenseSettingsPage() {
  const { company } = await requireCompanyPage("expenses.manage", "/settings/expenses");
  const supabase = await createClient();
  const readOnly = company.supportMode;
  const [{ data: settings }, { data: categories }, { data: limits }, { data: tiers }] = await Promise.all([
    supabase.from("expense_settings").select("*").eq("company_id", company.id).maybeSingle(),
    supabase.from("expense_categories").select("*").eq("company_id", company.id).order("name"),
    supabase
      .from("expense_limits")
      .select("id, grade, city_tier, amount, per, expense_categories(name)")
      .eq("company_id", company.id)
      .order("amount", { ascending: false }),
    supabase.from("city_tiers").select("id, city, tier").eq("company_id", company.id).order("tier").order("city"),
  ]);

  return (
    <>
      <PageHeader
        title="Expense policy"
        description="Limits, mileage rates and rules for claims. The defaults are common Indian practice: adjust them to your policy."
      />
      <div className="grid gap-8">
        {settings ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Rules</CardTitle>
            </CardHeader>
            <CardContent>
              {readOnly ? (
                <p className="text-sm text-muted-foreground">Read-only in support view.</p>
              ) : (
                <PolicyForm
                  companyId={company.id}
                  initial={{
                    claimWindowDays: settings.claim_window_days,
                    receiptRequiredAbove: Number(settings.receipt_required_above).toFixed(2),
                    requireFinanceCheck: settings.require_finance_check,
                    tripApprovalRequired: settings.trip_approval_required,
                    mileage: settings.mileage_rates as Record<string, number>,
                    gstins: Object.values((settings.company_gstins ?? {}) as Record<string, string>),
                  }}
                />
              )}
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Limits</CardTitle>
            <CardDescription>
              The most specific limit applies: grade and tier, then grade, then tier, then everyone. Above the limit the
              employee must explain why, and the approver sees it.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Category</TableHead>
                    <TableHead>Grade</TableHead>
                    <TableHead>City tier</TableHead>
                    <TableHead className="text-right">Limit</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(limits ?? []).map((l) => (
                    <TableRow key={l.id}>
                      <TableCell>{l.expense_categories?.name}</TableCell>
                      <TableCell>{l.grade ?? "Everyone"}</TableCell>
                      <TableCell>{l.city_tier ?? "Any"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatINR(l.amount)} per {l.per}
                      </TableCell>
                      <TableCell className="text-right">
                        {readOnly ? null : <RemoveLimitButton companyId={company.id} limitId={l.id} />}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {readOnly ? null : (
              <LimitForm
                companyId={company.id}
                categories={(categories ?? []).map((c) => ({ id: c.id, name: c.name }))}
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Categories</CardTitle>
            <CardDescription>
              Whether a category is a taxable perquisite or eligible for GST credit depends on your facts: confirm each
              with your accountant. Food, cabs and hotels used personally are usually blocked for GST credit.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {(categories ?? []).map((c) =>
              readOnly ? (
                <div key={c.id} className="text-sm">
                  {c.name}
                </div>
              ) : (
                <CategoryRow
                  key={c.id}
                  companyId={company.id}
                  row={{
                    id: c.id,
                    name: c.name,
                    requiresReceipt: c.requires_receipt,
                    travel: c.travel,
                    taxable: c.taxable,
                    itcEligible: c.itc_eligible,
                    active: c.active,
                    reviewedOn: c.tax_reviewed_on,
                  }}
                />
              ),
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">City tiers</CardTitle>
            <CardDescription>Cities not listed are tier 3.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {[1, 2].map((t) => (
              <p key={t} className="text-sm">
                <span className="font-medium">Tier {t}: </span>
                {(tiers ?? [])
                  .filter((c) => c.tier === t)
                  .map((c) => c.city)
                  .join(", ")}
              </p>
            ))}
            {readOnly ? null : <CityTierForm companyId={company.id} />}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
