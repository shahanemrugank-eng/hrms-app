import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { canView, requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { CompanySettingsForm, SupportAccess } from "./company-client";

export const metadata: Metadata = { title: "Company settings" };

export default async function CompanySettingsPage() {
  const { company } = await requireCompanyPage("company.settings", "/settings/company");
  const supabase = await createClient();
  const [details, members, grants] = await Promise.all([
    supabase.from("companies").select("name, slug, timezone, fallback_approver_id").eq("id", company.id).single(),
    supabase
      .from("memberships")
      .select("id, profiles(full_name, email)")
      .eq("company_id", company.id)
      .eq("status", "active"),
    canView(company, "support.grant") && !company.supportMode
      ? supabase
          .from("support_grants")
          .select("id, reason, created_at, expires_at, revoked_at")
          .eq("company_id", company.id)
          .order("created_at", { ascending: false })
          .limit(20)
      : Promise.resolve({ data: null }),
  ]);

  const people = (members.data ?? []).map((m) => ({
    id: m.id,
    label: m.profiles?.full_name ? `${m.profiles.full_name} (${m.profiles.email})` : (m.profiles?.email ?? m.id),
  }));

  return (
    <>
      <PageHeader
        title="Company settings"
        description={details.data ? `Short name: ${details.data.slug}` : undefined}
      />
      <div className="grid max-w-2xl gap-8">
        {details.data ? (
          <CompanySettingsForm
            companyId={company.id}
            readOnly={company.supportMode}
            values={{
              name: details.data.name,
              timezone: details.data.timezone,
              fallbackApproverId: details.data.fallback_approver_id ?? "",
            }}
            people={people}
          />
        ) : null}
        {grants.data ? <SupportAccess companyId={company.id} grants={grants.data} timezone={company.timezone} /> : null}
      </div>
    </>
  );
}
