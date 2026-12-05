import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";
import { todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { AdjustForm, BalanceTable, RunJobs } from "./leave-balances-client";

export const metadata: Metadata = { title: "Leave balances" };

export default async function LeaveBalancesPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const { company } = await requireCompanyPage("leave.manage", "/settings/leave-balances");
  const supabase = await createClient();
  const { data: c } = await supabase.from("companies").select("settings").eq("id", company.id).single();
  const startMonth = Number((c?.settings as Record<string, unknown> | null)?.leave_year_start_month ?? 1);
  const today = todayIn(company.timezone);
  const currentYear =
    Number(today.slice(5, 7)) >= startMonth ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) - 1;
  const wanted = Number((await searchParams).year);
  const year = Number.isInteger(wanted) && wanted > 1999 && wanted < 2101 ? wanted : currentYear;

  const [{ data: types }, { data: people }, { data: ledger }] = await Promise.all([
    supabase
      .from("leave_types")
      .select("id, code, name")
      .eq("company_id", company.id)
      .eq("paid", true)
      .eq("active", true)
      .order("code"),
    supabase.rpc("company_directory", { p_company_id: company.id }),
    supabase
      .from("leave_ledger")
      .select("employee_id, leave_type_id, delta")
      .eq("company_id", company.id)
      .eq("leave_year", year),
  ]);
  const balances = new Map<string, number>();
  for (const l of ledger ?? []) {
    const key = `${l.employee_id}:${l.leave_type_id}`;
    balances.set(key, (balances.get(key) ?? 0) + Number(l.delta));
  }
  const employees = (people ?? []).filter((p) => p.membership_status !== "inactive");

  return (
    <>
      <PageHeader
        title="Leave balances"
        description={`Leave year ${year}. Balances are the sum of each person's ledger.`}
      />
      <div className="grid gap-8">
        {company.supportMode ? null : (
          <div className="grid gap-6 lg:grid-cols-2">
            <AdjustForm
              companyId={company.id}
              year={year}
              people={employees.map((p) => ({ id: p.employee_id, label: `${p.full_name || p.email} (${p.code})` }))}
              types={types ?? []}
            />
            <RunJobs companyId={company.id} closingYear={currentYear - 1} />
          </div>
        )}
        <BalanceTable
          types={types ?? []}
          rows={employees.map((p) => ({
            id: p.employee_id,
            name: p.full_name || p.email,
            code: p.code,
            balances: Object.fromEntries(
              (types ?? []).map((t) => [t.id, balances.get(`${p.employee_id}:${t.id}`) ?? 0]),
            ),
          }))}
        />
      </div>
    </>
  );
}
