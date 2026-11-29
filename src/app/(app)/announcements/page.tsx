import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { canView, requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { AnnouncementList, ComposeAnnouncement } from "./announcements-client";

export const metadata: Metadata = { title: "Announcements" };

export default async function AnnouncementsPage() {
  const { company } = await requireCompanyPage("announcements.read", "/announcements");
  const supabase = await createClient();
  const { data } = await supabase
    .from("announcements")
    .select("id, title, body, published_at, created_at")
    .eq("company_id", company.id)
    .order("published_at", { ascending: false, nullsFirst: true })
    .limit(100);
  const canManage = canView(company, "announcements.manage") && !company.supportMode;

  return (
    <>
      <PageHeader title="Announcements" />
      <div className="grid max-w-2xl gap-6">
        {canManage ? <ComposeAnnouncement companyId={company.id} /> : null}
        <AnnouncementList companyId={company.id} items={data ?? []} canManage={canManage} timezone={company.timezone} />
      </div>
    </>
  );
}
