import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { createClient } from "@/lib/supabase/server";

import { CompaniesTable, CreateCompanyForm, type CompanyRow } from "./platform-client";

export const metadata: Metadata = { title: "Platform console" };

export default async function PlatformPage() {
  const supabase = await createClient();
  const nowIso = new Date().toISOString();
  const [overview, grants] = await Promise.all([
    supabase.rpc("platform_company_overview"),
    supabase.from("support_grants").select("company_id, expires_at").is("revoked_at", null).gt("expires_at", nowIso),
  ]);

  const grantUntil = new Map<string, string>();
  for (const g of grants.data ?? []) {
    const prev = grantUntil.get(g.company_id);
    if (!prev || prev < g.expires_at) grantUntil.set(g.company_id, g.expires_at);
  }

  const rows: CompanyRow[] = (overview.data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    status: c.status,
    activeUsers: Number(c.active_users),
    activeAdmins: Number(c.active_admins),
    openInvitations: Number(c.open_invitations),
    supportUntil: grantUntil.get(c.id) ?? null,
  }));

  return (
    <>
      <PageHeader title="Companies" description="Create companies, invite their first admin, suspend or reactivate." />
      <div className="grid gap-8">
        <CreateCompanyForm />
        <CompaniesTable rows={rows} />
      </div>
    </>
  );
}
