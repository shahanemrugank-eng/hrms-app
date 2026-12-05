import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { inr } from "@/features/payroll/format";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate, todayIn } from "@/lib/dates";
import { sum } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import { PayrollTabs } from "../../payroll-tabs";
import { StructureForm } from "./structure-form";

export const metadata: Metadata = { title: "Salary history" };

export default async function SalaryHistoryPage({ params }: { params: Promise<{ employeeId: string }> }) {
  const { employeeId } = await params;
  const { company } = await requireCompanyPage("payroll.manage", `/payroll/salaries/${employeeId}`);
  const supabase = await createClient();
  const [{ data: people }, { data: structures }, { data: components }, { data: settings }] = await Promise.all([
    supabase.rpc("company_directory", { p_company_id: company.id }),
    supabase
      .from("salary_structures")
      .select(
        "id, effective_from, pf_applicable, eps_eligible, esi_applicable, pf_full_wages, pt_category, monthly_tds, note, structure_lines(component_id, monthly_amount)",
      )
      .eq("employee_id", employeeId)
      .eq("company_id", company.id)
      .order("effective_from", { ascending: false }),
    supabase
      .from("salary_components")
      .select("id, name, code, type, counts_as_wage, active, sort")
      .eq("company_id", company.id)
      .order("sort")
      .order("code"),
    supabase.from("payroll_settings").select("pf_on_full_wages").eq("company_id", company.id).single(),
  ]);
  const person = (people ?? []).find((p) => p.employee_id === employeeId);
  if (!person) notFound();
  const compName = new Map((components ?? []).map((c) => [c.id, c]));
  const latest = structures?.[0];

  return (
    <>
      <PageHeader
        title={person.full_name || person.email}
        description={`${person.code} · joined ${formatDate(person.join_date)}${person.work_state ? ` · works in ${person.work_state}` : ""}`}
        actions={
          <Link href="/payroll/salaries" className="text-sm text-muted-foreground hover:underline">
            All salaries
          </Link>
        }
      />
      <PayrollTabs current="salaries" />
      <div className="grid gap-8">
        {company.supportMode ? null : (
          <StructureForm
            companyId={company.id}
            employeeId={employeeId}
            today={todayIn(company.timezone)}
            joinDate={person.join_date}
            components={(components ?? [])
              .filter((c) => c.active)
              .map((c) => ({ id: c.id, name: c.name, type: c.type, countsAsWage: c.counts_as_wage }))}
            defaults={{
              amounts: Object.fromEntries(
                (latest?.structure_lines ?? []).map((l) => [l.component_id, String(l.monthly_amount)]),
              ),
              pf_applicable: latest?.pf_applicable ?? true,
              eps_eligible: latest?.eps_eligible ?? true,
              esi_applicable: latest?.esi_applicable ?? true,
              pf_full_wages: latest?.pf_full_wages ?? settings?.pf_on_full_wages ?? false,
              pt_category: latest?.pt_category ?? "standard",
              monthly_tds: latest ? String(latest.monthly_tds) : "0",
            }}
          />
        )}
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">History</h2>
          {!structures?.length ? (
            <p className="text-sm text-muted-foreground">No salary set yet.</p>
          ) : (
            <ul className="max-w-3xl divide-y rounded-md border text-sm">
              {structures.map((s) => {
                const earnings = s.structure_lines.filter((l) => compName.get(l.component_id)?.type === "earning");
                return (
                  <li key={s.id} className="grid gap-1 p-3">
                    <div className="flex flex-wrap items-baseline gap-3">
                      <span className="font-medium">From {formatDate(s.effective_from)}</span>
                      <span className="tabular-nums">
                        {inr(sum(earnings.map((l) => String(l.monthly_amount))).toFixed(2))} a month
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      {s.structure_lines
                        .map((l) => `${compName.get(l.component_id)?.name ?? "?"} ${inr(String(l.monthly_amount))}`)
                        .join(" · ")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[
                        s.pf_applicable ? (s.pf_full_wages ? "PF on full wages" : "PF") : "No PF",
                        s.pf_applicable && !s.eps_eligible ? "not EPS-eligible" : null,
                        s.esi_applicable ? "ESI if covered" : "No ESI",
                        s.pt_category === "exempt" ? "PT exempt" : s.pt_category === "women" ? "PT women's slab" : "PT",
                        Number(s.monthly_tds) ? `TDS ${inr(String(s.monthly_tds))}` : null,
                        s.note,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
