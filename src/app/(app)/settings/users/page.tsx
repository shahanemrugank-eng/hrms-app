import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { InvitationsList, InviteForm, MembersTable, type MemberRow } from "./users-client";

export const metadata: Metadata = { title: "Users and roles" };

export default async function UsersPage() {
  const { session, company } = await requireCompanyPage("people.manage", "/settings/users");
  const supabase = await createClient();
  const [members, invitations] = await Promise.all([
    supabase
      .from("memberships")
      .select("id, role, status, user_id, profiles(full_name, email)")
      .eq("company_id", company.id)
      .order("created_at"),
    supabase
      .from("invitations")
      .select("id, email, role, expires_at")
      .eq("company_id", company.id)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
  ]);

  const rows: MemberRow[] = (members.data ?? []).map((m) => ({
    id: m.id,
    name: m.profiles?.full_name || "—",
    email: m.profiles?.email ?? "",
    role: m.role,
    status: m.status,
    isMe: m.user_id === session.userId,
  }));
  const readOnly = company.supportMode;

  return (
    <>
      <PageHeader title="Users and roles" description="Invite people, change roles, deactivate accounts." />
      <div className="grid gap-8">
        {readOnly ? null : <InviteForm companyId={company.id} />}
        <MembersTable companyId={company.id} rows={rows} readOnly={readOnly} />
        <InvitationsList companyId={company.id} invitations={invitations.data ?? []} readOnly={readOnly} />
      </div>
    </>
  );
}
