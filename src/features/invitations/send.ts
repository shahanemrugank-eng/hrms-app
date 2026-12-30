import "server-only";

import { appUrl, sendEmail } from "@/lib/email";
import type { Role } from "@/lib/capabilities";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";
import { generateToken, hashToken } from "@/lib/tokens";

type Client = Awaited<ReturnType<typeof createClient>> | ReturnType<typeof createAdminClient>;

/**
 * Create an invitation as the signed-in user (row-level security decides whether they may)
 * and email the single-use link. Any earlier open invitation for the same email is withdrawn.
 */
export async function createAndSendInvitation(
  supabase: Client,
  /** invitedBy is null when the daily job sends an invitation an admin scheduled earlier. */
  args: { companyId: string; companyName: string; email: string; role: Role; invitedBy: string | null },
) {
  const { error: revokeError } = await supabase
    .from("invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("company_id", args.companyId)
    .eq("email", args.email)
    .is("accepted_at", null)
    .is("revoked_at", null);
  if (revokeError) throw revokeError;

  const token = generateToken();
  const { error } = await supabase.from("invitations").insert({
    company_id: args.companyId,
    email: args.email,
    role: args.role,
    token_hash: hashToken(token),
    invited_by: args.invitedBy,
  });
  if (error) throw error;

  const link = appUrl(`/invite/${token}`);
  await sendEmail({
    to: args.email,
    subject: `You're invited to join ${args.companyName} on HRMS`,
    text:
      `You have been invited to join ${args.companyName} on HRMS.\n\n` +
      `Accept the invitation here (the link works once and expires in 7 days):\n${link}\n\n` +
      `If you were not expecting this, you can ignore this email.\n`,
  });
}
