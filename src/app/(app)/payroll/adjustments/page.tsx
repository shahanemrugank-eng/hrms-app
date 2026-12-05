import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { inr, monthName } from "@/features/payroll/format";
import { requireCompanyPage } from "@/lib/auth/session";
import { todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { PayrollTabs } from "../payroll-tabs";
import { AdjustmentForm, CancelAdjustment } from "./adjustments-client";

export const metadata: Metadata = { title: "Payroll adjustments" };

export default async function AdjustmentsPage() {
  const { company } = await requireCompanyPage("payroll.manage", "/payroll/adjustments");
  const supabase = await createClient();
  const [{ data: people }, { data: adjustments }] = await Promise.all([
    supabase.rpc("company_directory", { p_company_id: company.id }),
    supabase
      .from("payroll_adjustments")
      .select("id, employee_id, month, label, side, amount, counts_as_wage, reason, paid_in_run, cancelled_at")
      .eq("company_id", company.id)
      .order("month", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  const names = new Map((people ?? []).map((p) => [p.employee_id, p.full_name || p.email]));

  return (
    <>
      <PageHeader
        title="Payroll"
        description="One-off earnings or deductions for a month: arrears, bonuses, recoveries. Corrections after a locked month go here, in a later month."
      />
      <PayrollTabs current="adjustments" />
      <div className="grid gap-8">
        {company.supportMode ? null : (
          <AdjustmentForm
            companyId={company.id}
            thisMonth={todayIn(company.timezone).slice(0, 7)}
            people={(people ?? [])
              .filter((p) => p.membership_status === "active")
              .map((p) => ({ id: p.employee_id, label: `${p.full_name || p.email} (${p.code})` }))}
          />
        )}
        <ul className="max-w-3xl divide-y rounded-md border text-sm">
          {(adjustments ?? []).map((a) => (
            <li key={a.id} className={`flex flex-wrap items-center gap-3 p-3 ${a.cancelled_at ? "opacity-50" : ""}`}>
              <span className="font-medium">{names.get(a.employee_id) ?? "—"}</span>
              <span>{monthName(a.month)}</span>
              <span>
                {a.label}: {a.side === "deduction" ? "−" : "+"}
                {inr(String(a.amount))}
                {a.counts_as_wage ? " (wages)" : ""}
              </span>
              <span className="text-muted-foreground">{a.reason}</span>
              <span className="ml-auto text-xs text-muted-foreground">
                {a.cancelled_at ? "Cancelled" : a.paid_in_run ? "Paid" : "Pending"}
              </span>
              {!a.cancelled_at && !a.paid_in_run && !company.supportMode ? (
                <CancelAdjustment companyId={company.id} id={a.id} />
              ) : null}
            </li>
          ))}
          {!adjustments?.length ? <li className="p-3 text-muted-foreground">No adjustments yet.</li> : null}
        </ul>
      </div>
    </>
  );
}
