"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { ACTIVE_COMPANY_COOKIE } from "@/lib/auth/constants";
import { requireCapability } from "@/lib/auth/require";
import { getSession } from "@/lib/auth/session";
import { isValidTimeZone } from "@/lib/dates";
import { notify } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

import { firstIssue } from "../auth/schemas";

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

export async function switchCompany(companyId: string): Promise<ActionResult> {
  const session = await getSession();
  const target = session?.companies.find((c) => c.companyId === companyId && c.status === "active");
  if (!target) return fail("You are not an active member of that company.");
  (await cookies()).set(ACTIVE_COMPANY_COOKIE, companyId, cookieOptions);
  revalidatePath("/", "layout");
  return ok(undefined, `Switched to ${target.name}`);
}

const settingsSchema = z.object({
  companyId: z.uuid(),
  name: z.string().trim().min(2, "Enter the company name.").max(120),
  timezone: z.string().refine(isValidTimeZone, "Choose a valid time zone."),
  fallbackApproverId: z.union([z.uuid(), z.literal("")]),
});

export async function updateCompanySettings(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = settingsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { companyId, name, timezone, fallbackApproverId } = parsed.data;
  try {
    const { supabase } = await requireCapability(companyId, "company.settings");
    const { error } = await supabase
      .from("companies")
      .update({ name, timezone, fallback_approver_id: fallbackApproverId || null })
      .eq("id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/", "layout");
  return ok(undefined, "Company settings saved");
}

const grantSchema = z.object({
  companyId: z.uuid(),
  hours: z.coerce.number().int().min(1, "At least 1 hour.").max(72, "At most 72 hours."),
  reason: z.string().trim().min(5, "Say why support needs access.").max(500),
});

export async function grantSupportAccess(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = grantSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { companyId, hours, reason } = parsed.data;
  try {
    const { supabase, membership } = await requireCapability(companyId, "support.grant");
    const expiresAt = new Date(Date.now() + hours * 3_600_000 - 60_000).toISOString(); // a minute inside the limit
    const { error } = await supabase
      .from("support_grants")
      .insert({ company_id: companyId, reason, expires_at: expiresAt });
    if (error) return fail(friendlyError(error));

    const { data: platformAdmins } = await createAdminClient().from("platform_admins").select("user_id");
    await notify({
      companyId: null,
      userIds: (platformAdmins ?? []).map((p) => p.user_id),
      type: "support.granted",
      title: `${membership.name} granted read-only support access for ${hours} h`,
      link: "/platform",
    });
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/company");
  return ok(undefined, "Support access granted");
}

export async function revokeSupportAccess(companyId: string, grantId: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "support.grant");
    const { error } = await supabase
      .from("support_grants")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", grantId)
      .eq("company_id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/settings/company");
  return ok(undefined, "Support access revoked");
}
