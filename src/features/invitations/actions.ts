"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { fail, friendlyError, type ActionResult } from "@/lib/action";
import { ACTIVE_COMPANY_COOKIE } from "@/lib/auth/constants";
import { notify } from "@/lib/notify";
import { allow, clientIp, limited, LIMITS, RATE_LIMITED } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { hashToken } from "@/lib/tokens";

import { firstIssue, fullNameSchema, passwordSchema } from "../auth/schemas";

const tokenSchema = z.string().min(20).max(200);

async function finishAcceptance(token: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: companyId, error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error || !companyId) return fail(friendlyError(error, "We could not accept this invitation."));

  (await cookies()).set(ACTIVE_COMPANY_COOKIE, companyId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });

  // Tell whoever sent the invitation.
  const admin = createAdminClient();
  const { data: inv } = await admin
    .from("invitations")
    .select("invited_by, email")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (inv?.invited_by) {
    await notify({
      companyId,
      userIds: [inv.invited_by],
      type: "invitation.accepted",
      title: `${inv.email} accepted your invitation`,
      link: "/settings/users",
    });
  }

  redirect("/");
}

/** Signed-in user (any company) accepts an invitation sent to their email. */
export async function acceptInvitation(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const token = tokenSchema.safeParse(form.get("token"));
  if (!token.success) return fail("This invitation link is not valid.");
  const ipKey = `invitation:ip:${await clientIp()}`;
  if (await limited(ipKey, LIMITS.invitationIp)) return fail(RATE_LIMITED);
  const result = await finishAcceptance(token.data); // redirects on success
  await allow(ipKey, LIMITS.invitationIp); // so only failures are counted
  return result;
}

const newAccountSchema = z.object({
  token: tokenSchema,
  fullName: fullNameSchema,
  password: passwordSchema,
});

/**
 * First-time user: create the account for the invited email, sign in, accept.
 * Public sign-up is disabled, so this invitation is the only way an account gets created.
 */
export async function createAccountAndAccept(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = newAccountSchema.safeParse({
    token: form.get("token"),
    fullName: form.get("fullName"),
    password: form.get("password"),
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  if (form.get("password") !== form.get("confirm")) return fail("The passwords do not match.");
  const ipKey = `invitation:ip:${await clientIp()}`;
  if (await limited(ipKey, LIMITS.invitationIp)) return fail(RATE_LIMITED);

  const supabase = await createClient();
  const { data: preview } = await supabase.rpc("get_invitation", { p_token: parsed.data.token });
  const invitation = preview?.[0];
  if (!invitation || invitation.state !== "valid") {
    await allow(ipKey, LIMITS.invitationIp); // count wrong or stale tokens
    return fail("This invitation is no longer valid.");
  }

  const admin = createAdminClient();
  const { data: existing } = await admin.from("profiles").select("id").eq("email", invitation.email).maybeSingle();
  if (existing) {
    // Added as an employee before they had an account: the account exists but has never been used.
    // Holding this invitation lets them choose its password, once.
    const { data: found } = await admin.auth.admin.getUserById(existing.id);
    const user = found?.user;
    if (!user || user.last_sign_in_at || user.app_metadata?.provisioned !== true) {
      return fail("You already have an account. Sign in to accept this invitation.");
    }
    const { error: updateError } = await admin.auth.admin.updateUserById(existing.id, {
      password: parsed.data.password,
      user_metadata: { full_name: parsed.data.fullName },
      app_metadata: { provisioned: false },
    });
    if (updateError) return fail(friendlyError(updateError, "We could not set up your account."));
    await admin.from("profiles").update({ full_name: parsed.data.fullName }).eq("id", existing.id);
  } else {
    const { error: createError } = await admin.auth.admin.createUser({
      email: invitation.email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: { full_name: parsed.data.fullName },
    });
    if (createError) return fail(friendlyError(createError, "We could not create your account."));
  }

  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: invitation.email,
    password: parsed.data.password,
  });
  if (signInError) return fail("Your account was created. Sign in to continue.");

  return finishAcceptance(parsed.data.token);
}
