import type { Metadata } from "next";

import { AuditTable } from "@/components/shared/audit-table";
import { PageHeader } from "@/components/shared/page-header";
import { requirePlatformAdmin } from "@/lib/auth/require";
import { DEFAULT_TIMEZONE } from "@/lib/dates";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Platform audit" };

export default async function PlatformAuditPage() {
  await requirePlatformAdmin();
  const supabase = await createClient();
  // Row-level security limits this to platform events (company_id is null).
  const { data } = await supabase
    .from("audit_log")
    .select("id, created_at, action, entity, entity_id, before, after, actor_id")
    .is("company_id", null)
    .order("created_at", { ascending: false })
    .limit(200);

  // Actors of platform events are platform admins; look up their emails (verified platform admin above).
  const actorIds = [...new Set((data ?? []).map((r) => r.actor_id).filter((id): id is string => !!id))];
  const { data: actors } = actorIds.length
    ? await createAdminClient().from("profiles").select("id, email").in("id", actorIds)
    : { data: [] };
  const emailById = new Map((actors ?? []).map((a) => [a.id, a.email]));

  const rows = (data ?? []).map((r) => ({ ...r, actor: (r.actor_id && emailById.get(r.actor_id)) || "System" }));

  return (
    <>
      <PageHeader
        title="Platform audit"
        description="Platform-level events: companies, first admins, platform admins."
      />
      <AuditTable rows={rows} timezone={DEFAULT_TIMEZONE} />
    </>
  );
}
