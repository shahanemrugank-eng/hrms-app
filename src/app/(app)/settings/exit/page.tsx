import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { OWNER_LABEL } from "@/features/exit/schemas";

import { EncashToggle, ExitSettingsForm, TemplateItemForm } from "../../exits/exit-client";

export const metadata: Metadata = { title: "Exit settings" };

const AUTO_LABEL: Record<string, string> = {
  assets: "closes when every asset is returned",
  expenses: "closes when claims and advances are settled",
  leave: "closes when no leave is booked after the last day",
};

export default async function ExitSettingsPage() {
  const { company } = await requireCompanyPage("exit.manage", "/settings/exit");
  const supabase = await createClient();
  const readOnly = company.supportMode;
  const [{ data: s }, { data: items }, { data: leaveTypes }] = await Promise.all([
    supabase.from("exit_settings").select("*").eq("company_id", company.id).maybeSingle(),
    supabase
      .from("exit_template_items")
      .select("id, title, owner, required, due_offset_days, sort, active, auto")
      .eq("company_id", company.id)
      .order("sort"),
    supabase
      .from("leave_types")
      .select("id, code, name, paid, encash_on_exit, active")
      .eq("company_id", company.id)
      .eq("active", true)
      .order("code"),
  ]);

  return (
    <>
      <PageHeader
        title="Exit settings"
        description="Notice, settlement rules, the clearance checklist and record keeping."
      />
      <div className="grid max-w-5xl gap-10">
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Rules</h2>
          {s ? (
            readOnly ? (
              <pre className="rounded-md border p-3 text-xs">{JSON.stringify(s, null, 2)}</pre>
            ) : (
              <ExitSettingsForm
                companyId={company.id}
                initial={{
                  defaultNoticeDays: s.default_notice_days,
                  shortfallBasis: s.shortfall_basis as "basic" | "gross",
                  encashmentDivisor: s.encashment_divisor === 30 ? 30 : 26,
                  gratuityRoundHalfYear: s.gratuity_round_half_year,
                  withholdRelievingLetter: s.withhold_relieving_letter,
                  retentionYears: s.retention_years,
                  optionalEraseAfterMonths: s.optional_erase_after_months,
                }}
              />
            )
          ) : null}
          <p className="text-sm text-muted-foreground">
            Gratuity: wages × 15 ÷ 26 × years of service, after 5 years (fixed-term: after 1 year, pro rata; death: no
            minimum), at most ₹20,00,000. Recoveries are limited to half of the wages in the settlement; the rest is
            shown as &quot;recover separately&quot;.
          </p>
        </section>

        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Leave encashed on exit</h2>
          <ul className="grid gap-2">
            {(leaveTypes ?? [])
              .filter((t) => t.paid)
              .map((t) => (
                <li
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                >
                  <span>
                    <span className="font-medium">{t.name}</span> ({t.code}) ·{" "}
                    {t.encash_on_exit ? "the available balance is paid in the settlement" : "not encashed"}
                  </span>
                  {readOnly ? null : <EncashToggle companyId={company.id} leaveTypeId={t.id} on={t.encash_on_exit} />}
                </li>
              ))}
          </ul>
        </section>

        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Clearance checklist</h2>
          <p className="text-sm text-muted-foreground">
            Copied to each exit when it is accepted. Owners: {Object.values(OWNER_LABEL).join(", ")}. Tasks marked
            automatic close themselves.
          </p>
          <div className="grid gap-4">
            {(items ?? []).map((i) => (
              <div key={i.id} className="grid gap-1">
                {readOnly ? (
                  <div className="text-sm">
                    {i.title} · {OWNER_LABEL[i.owner]}
                  </div>
                ) : (
                  <TemplateItemForm companyId={company.id} item={i} />
                )}
                {i.auto ? <div className="text-xs text-muted-foreground">Automatic: {AUTO_LABEL[i.auto]}</div> : null}
              </div>
            ))}
            {readOnly ? null : (
              <div className="grid gap-1 border-t pt-4">
                <div className="text-sm font-medium">Add a task</div>
                <TemplateItemForm companyId={company.id} item={null} />
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
