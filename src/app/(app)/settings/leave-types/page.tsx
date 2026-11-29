import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { LeaveTypes, LeaveYearStart, type LeaveType } from "./leave-types-client";

export const metadata: Metadata = { title: "Leave types" };

export default async function LeaveTypesPage() {
  const { company } = await requireCompanyPage("leave.manage", "/settings/leave-types");
  const supabase = await createClient();
  const [{ data: types }, { data: c }, { count }] = await Promise.all([
    supabase
      .from("leave_types")
      .select("*")
      .eq("company_id", company.id)
      .order("active", { ascending: false })
      .order("code"),
    supabase.from("companies").select("settings").eq("id", company.id).single(),
    supabase.from("leave_ledger").select("id", { count: "exact", head: true }).eq("company_id", company.id),
  ]);
  const startMonth = Number((c?.settings as Record<string, unknown> | null)?.leave_year_start_month ?? 1);

  return (
    <>
      <PageHeader title="Leave types" description="Quotas, accrual, carry-forward and rules for each kind of leave." />
      <div className="grid max-w-3xl gap-6">
        <LeaveYearStart
          companyId={company.id}
          month={startMonth}
          locked={(count ?? 0) > 0}
          readOnly={company.supportMode}
        />
        <LeaveTypes
          companyId={company.id}
          readOnly={company.supportMode}
          types={(types ?? []).map(
            (t) =>
              ({
                ...t,
                annual_quota: Number(t.annual_quota),
                carry_forward_max: Number(t.carry_forward_max),
              }) as LeaveType,
          )}
        />
      </div>
    </>
  );
}
