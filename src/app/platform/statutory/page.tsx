import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { RulesPanel } from "@/features/payroll/rules-panel";
import { requirePlatformAdmin } from "@/lib/auth/require";
import { DEFAULT_TIMEZONE, formatDate, todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Statutory rules" };

export default async function PlatformStatutoryPage() {
  await requirePlatformAdmin();
  const supabase = await createClient();
  const { data: rules } = await supabase
    .from("statutory_rules")
    .select("id, type, state, effective_from, values, verified_by, verified_on")
    .is("company_id", null)
    .order("type")
    .order("state", { nullsFirst: true })
    .order("effective_from");
  return (
    <>
      <PageHeader
        title="Statutory rules"
        description="Platform defaults every company uses unless it adds its own. Record an accountant's check for each rule before payroll can be approved."
      />
      <RulesPanel
        companyId={null}
        canAdd
        today={todayIn(DEFAULT_TIMEZONE)}
        rules={(rules ?? []).map((r) => ({
          id: r.id,
          scope: "platform",
          type: r.type,
          state: r.state,
          effectiveFrom: r.effective_from,
          effectiveLabel: formatDate(r.effective_from),
          values: r.values,
          verifiedBy: r.verified_by,
          verifiedOn: r.verified_on ? formatDate(r.verified_on) : null,
          canVerify: true,
        }))}
      />
    </>
  );
}
