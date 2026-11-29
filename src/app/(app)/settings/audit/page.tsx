import type { Metadata } from "next";

import { AuditTable } from "@/components/shared/audit-table";
import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditPage() {
  const { company } = await requireCompanyPage("audit.read", "/settings/audit");
  const supabase = await createClient();
  const { data } = await supabase
    .from("audit_log")
    .select("id, created_at, action, entity, entity_id, before, after, actor:profiles(full_name, email)")
    .eq("company_id", company.id)
    .order("created_at", { ascending: false })
    .limit(200);

  const rows = (data ?? []).map((r) => ({
    ...r,
    actor: r.actor?.full_name || r.actor?.email || "System",
  }));

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every change in this company, newest first. Entries cannot be edited."
      />
      <AuditTable rows={rows} timezone={company.timezone} />
    </>
  );
}
