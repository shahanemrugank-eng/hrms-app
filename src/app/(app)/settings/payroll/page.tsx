import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { RulesPanel } from "@/features/payroll/rules-panel";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate, todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { Components, PayrollSettingsForm } from "./settings-client";

export const metadata: Metadata = { title: "Payroll settings" };

export default async function PayrollSettingsPage() {
  const { session, company } = await requireCompanyPage("payroll.manage", "/settings/payroll");
  const supabase = await createClient();
  const [{ data: settings }, { data: components }, { data: rules }] = await Promise.all([
    supabase.from("payroll_settings").select("*").eq("company_id", company.id).single(),
    supabase
      .from("salary_components")
      .select("id, name, code, type, counts_as_wage, prorated, active, sort")
      .eq("company_id", company.id)
      .order("sort")
      .order("code"),
    supabase
      .from("statutory_rules")
      .select("id, company_id, type, state, effective_from, values, verified_by, verified_on")
      .or(`company_id.is.null,company_id.eq.${company.id}`)
      .order("type")
      .order("state", { nullsFirst: true })
      .order("effective_from"),
  ]);
  const regs = (settings?.registrations ?? {}) as { pf_code?: string; esi_code?: string };
  const readOnly = company.supportMode;

  return (
    <>
      <PageHeader
        title="Payroll settings"
        description="How pay is prorated, who approves, salary components and the statutory rules in use."
      />
      <div className="grid gap-10">
        <PayrollSettingsForm
          companyId={company.id}
          readOnly={readOnly}
          settings={{
            proration_basis: settings?.proration_basis ?? "calendar_days",
            require_second_approver: settings?.require_second_approver ?? false,
            pf_on_full_wages: settings?.pf_on_full_wages ?? false,
            pf_code: regs.pf_code ?? "",
            esi_code: regs.esi_code ?? "",
          }}
        />
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Salary components</h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Components that count as wages are the base for PF and ESI (with the 50% rule). Codes cannot change once
            created.
          </p>
          <Components companyId={company.id} readOnly={readOnly} components={components ?? []} />
        </section>
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Statutory rules</h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            The rule in force on the 1st of a month applies to that month. A payroll cannot be approved while a rule it
            uses is unverified: record who checked it and when. Defaults are maintained by the platform; this company
            can add its own.
          </p>
          <RulesPanel
            companyId={company.id}
            canAdd={!readOnly}
            today={todayIn(company.timezone)}
            rules={(rules ?? []).map((r) => ({
              id: r.id,
              scope: r.company_id ? "company" : "platform",
              type: r.type,
              state: r.state,
              effectiveFrom: r.effective_from,
              effectiveLabel: formatDate(r.effective_from),
              values: r.values,
              verifiedBy: r.verified_by,
              verifiedOn: r.verified_on ? formatDate(r.verified_on) : null,
              canVerify: !readOnly && (r.company_id ? true : session.isPlatformAdmin && session.aal2),
            }))}
          />
        </section>
      </div>
    </>
  );
}
