"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { errorHint, fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { requireCapability } from "@/lib/auth/require";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/capabilities";
import { notify } from "@/lib/notify";
import { allow, LIMITS, RATE_LIMITED } from "@/lib/rate-limit";

import { emailSchema, firstIssue } from "../auth/schemas";
import { createAndSendInvitation } from "../invitations/send";

const roleSchema = z.enum(ROLES as [Role, ...Role[]]);

const inviteSchema = z.object({ companyId: z.uuid(), email: emailSchema, role: roleSchema });

export async function inviteUser(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = inviteSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { companyId, email, role } = parsed.data;
  try {
    const { supabase, session, membership } = await requireCapability(companyId, "people.manage");
    if (!(await allow(`invite:company:${companyId}`, LIMITS.inviteCompany))) return fail(RATE_LIMITED);

    const { data: existing } = await supabase
      .from("memberships")
      .select("id, status, profiles!inner(email)")
      .eq("company_id", companyId)
      .eq("profiles.email", email)
      .maybeSingle();
    if (existing?.status === "active" || existing?.status === "pre_joining")
      return fail("That person is already an active member.");

    await createAndSendInvitation(supabase, {
      companyId,
      companyName: membership.name,
      email,
      role,
      invitedBy: session.userId,
    });
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/users");
  return ok(undefined, `Invitation sent to ${email}`);
}

export async function revokeInvitation(companyId: string, invitationId: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "people.manage");
    const { error } = await supabase
      .from("invitations")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", invitationId)
      .eq("company_id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/users");
  return ok(undefined, "Invitation withdrawn");
}

export async function changeRole(companyId: string, membershipId: string, role: Role): Promise<ActionResult> {
  const parsedRole = roleSchema.safeParse(role);
  if (!parsedRole.success) return fail("Choose a valid role.");
  try {
    const { supabase, membership } = await requireCapability(companyId, "people.manage");
    const { data, error } = await supabase
      .from("memberships")
      .update({ role: parsedRole.data })
      .eq("id", membershipId)
      .eq("company_id", companyId)
      .select("user_id")
      .single();
    if (error) return fail(friendlyError(error));
    await notify({
      companyId,
      userIds: [data.user_id],
      type: "membership.role_changed",
      title: `Your role in ${membership.name} is now ${ROLE_LABELS[parsedRole.data]}`,
      link: "/",
    });
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/users");
  return ok(undefined, "Role updated");
}

/**
 * Deactivate or reactivate. Users are never deleted. Deactivating someone with direct reports fails
 * with code "has_reports" until a replacement manager is given.
 */
export async function setMemberStatus(
  companyId: string,
  membershipId: string,
  status: "active" | "inactive",
  replacementEmployeeId?: string,
): Promise<ActionResult> {
  if (status !== "active" && status !== "inactive") return fail("Invalid status.");
  try {
    const { supabase } = await requireCapability(companyId, "people.manage");
    const { error } =
      status === "inactive"
        ? await supabase.rpc("deactivate_member", {
            p_membership_id: membershipId,
            p_replacement_employee: replacementEmployeeId || undefined,
          })
        : await supabase.from("memberships").update({ status }).eq("id", membershipId).eq("company_id", companyId);
    if (error) return fail(friendlyError(error), errorHint(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/users");
  return ok(undefined, status === "inactive" ? "User deactivated" : "User reactivated");
}
