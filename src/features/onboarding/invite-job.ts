import "server-only";

import { addDays, todayIn, type IsoDate } from "@/lib/dates";
import { createAdminClient } from "@/lib/supabase/admin";

import { createAndSendInvitation } from "../invitations/send";

/**
 * Daily: send the first invitation to people whose join date is now within the company's "days before joining"
 * window. Only people who were never invited: an invitation that expired or was revoked is never re-sent
 * automatically (an admin decides).
 */
export async function sendDueInvitations(now = new Date()): Promise<{ sent: number; failed: number }> {
  const admin = createAdminClient();
  const { data: companies, error } = await admin
    .from("companies")
    .select("id, name, timezone, onboarding_settings(invite_days_before)")
    .eq("status", "active");
  if (error) throw error;

  let sent = 0;
  let failed = 0;
  for (const c of companies ?? []) {
    const cutoff = addDays(todayIn(c.timezone, now) as IsoDate, c.onboarding_settings?.invite_days_before ?? 7);
    const { data: people } = await admin
      .from("employees")
      .select("join_date, memberships!inner(id, status, role, profiles!inner(email))")
      .eq("company_id", c.id)
      .eq("memberships.status", "invited")
      .lte("join_date", cutoff);
    if (!people?.length) continue;
    const emails = people.map((p) => p.memberships.profiles.email);
    const { data: before } = await admin.from("invitations").select("email").eq("company_id", c.id).in("email", emails);
    const already = new Set((before ?? []).map((i) => i.email));
    for (const p of people) {
      const email = p.memberships.profiles.email;
      if (already.has(email)) continue;
      try {
        await createAndSendInvitation(admin, {
          companyId: c.id,
          companyName: c.name,
          email,
          role: p.memberships.role,
          invitedBy: null,
        });
        sent += 1;
      } catch (e) {
        failed += 1;
        console.error("[invite-job] failed", (e as { code?: string })?.code ?? "unknown");
      }
    }
  }
  return { sent, failed };
}
