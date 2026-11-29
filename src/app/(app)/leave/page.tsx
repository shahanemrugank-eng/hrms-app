import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate, todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { LeaveTabs } from "./leave-tabs";
import { ApplyLeaveForm, BalanceCards, LedgerHistory, MyRequests } from "./my-leave";

export const metadata: Metadata = { title: "Leave" };

export default async function LeavePage() {
  const { company } = await requireCompanyPage("leave.apply", "/leave");
  const supabase = await createClient();
  const { data: employeeId } = await supabase.rpc("my_employee_id", { p_company_id: company.id });
  if (!employeeId) {
    return (
      <>
        <PageHeader title="Leave" />
        <EmptyState title="No employee record" description="Ask your administrator to add you as an employee." />
      </>
    );
  }

  const [balances, types, requests, ledger] = await Promise.all([
    supabase.rpc("leave_balances", { p_company: company.id }),
    supabase
      .from("leave_types")
      .select("id, code, name, paid, allow_half_day")
      .eq("company_id", company.id)
      .eq("active", true)
      .order("code"),
    supabase
      .from("leave_requests")
      .select(
        "id, from_date, to_date, from_half, to_half, days, status, reason, decision_note, created_at, leave_types(code, name)",
      )
      .eq("employee_id", employeeId)
      .order("from_date", { ascending: false })
      .limit(50),
    supabase
      .from("leave_ledger")
      .select("id, leave_year, delta, kind, note, created_at, leave_type_id")
      .eq("employee_id", employeeId)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  const today = todayIn(company.timezone);

  return (
    <>
      <PageHeader title="Leave" description={`Balances for the current leave year · today is ${formatDate(today)}`} />
      <LeaveTabs current="mine" />
      <div className="grid gap-8">
        <BalanceCards
          balances={(balances.data ?? []).map((b) => ({
            ...b,
            balance: Number(b.balance),
            pending: Number(b.pending),
            available: Number(b.available),
          }))}
        />
        {company.supportMode ? null : <ApplyLeaveForm companyId={company.id} types={types.data ?? []} today={today} />}
        <MyRequests
          companyId={company.id}
          today={today}
          readOnly={company.supportMode}
          requests={(requests.data ?? []).map((r) => ({ ...r, days: Number(r.days), code: r.leave_types?.code ?? "" }))}
        />
        <LedgerHistory
          rows={(ledger.data ?? []).map((l) => ({
            ...l,
            delta: Number(l.delta),
            code: (types.data ?? []).find((t) => t.id === l.leave_type_id)?.code ?? "",
          }))}
          timezone={company.timezone}
        />
      </div>
    </>
  );
}
