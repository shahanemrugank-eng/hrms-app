"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { audit } from "@/lib/audit";
import { ACTIVE_COMPANY_COOKIE } from "@/lib/auth/constants";
import { requirePlatformAdmin } from "@/lib/auth/require";
import { isValidTimeZone } from "@/lib/dates";

import { emailSchema, firstIssue } from "../auth/schemas";
import { createAndSendInvitation } from "../invitations/send";

const createSchema = z.object({
  name: z.string().trim().min(2, "Enter the company name.").max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/, "Use 3–50 lower-case letters, digits and hyphens."),
  timezone: z.string().refine(isValidTimeZone, "Choose a valid time zone."),
  adminEmail: z.union([emailSchema, z.literal("")]),
});

export async function createCompany(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = createSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { name, slug, timezone, adminEmail } = parsed.data;
  try {
    const { supabase, session } = await requirePlatformAdmin();
    const { data: company, error } = await supabase
      .from("companies")
      .insert({ name, slug, timezone })
      .select("id, name")
      .single();
    if (error) return fail(error.code === "23505" ? "That short name is already taken." : friendlyError(error));
    if (adminEmail) {
      await createAndSendInvitation(supabase, {
        companyId: company.id,
        companyName: company.name,
        email: adminEmail,
        role: "admin",
        invitedBy: session.userId,
      });
    }
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/platform");
  return ok(undefined, adminEmail ? `Company created; invitation sent to ${adminEmail}` : "Company created");
}

export async function setCompanyStatus(companyId: string, status: "active" | "suspended"): Promise<ActionResult> {
  if (status !== "active" && status !== "suspended") return fail("Invalid status.");
  try {
    const { supabase } = await requirePlatformAdmin();
    const { error } = await supabase.from("companies").update({ status }).eq("id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/platform");
  return ok(undefined, status === "suspended" ? "Company suspended" : "Company reactivated");
}

const inviteAdminSchema = z.object({ companyId: z.uuid(), email: emailSchema });

/** Platform admins may invite the FIRST admin only; the database refuses once a company has one. */
export async function inviteFirstAdmin(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = inviteAdminSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  try {
    const { supabase, session } = await requirePlatformAdmin();
    const { data: company } = await supabase.from("companies").select("name").eq("id", parsed.data.companyId).single();
    if (!company) return fail("Company not found.");
    await createAndSendInvitation(supabase, {
      companyId: parsed.data.companyId,
      companyName: company.name,
      email: parsed.data.email,
      role: "admin",
      invitedBy: session.userId,
    });
  } catch (error) {
    const msg = friendlyError(error);
    return fail(
      msg.startsWith("You don't have permission")
        ? "This company already has an admin. They invite everyone else."
        : msg,
    );
  }
  revalidatePath("/platform");
  return ok(undefined, `Invitation sent to ${parsed.data.email}`);
}

/** Open a company read-only through an active support grant. Logged. */
export async function openSupportView(companyId: string): Promise<ActionResult> {
  try {
    const { supabase } = await requirePlatformAdmin();
    const { data: allowed } = await supabase.rpc("has_support_access", { p_company_id: companyId });
    if (!allowed) return fail("There is no active support grant for this company.");
    await audit({ companyId, action: "support.viewed", entity: "companies", entityId: companyId });
    (await cookies()).set(ACTIVE_COMPANY_COOKIE, companyId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
  } catch (error) {
    return fail(friendlyError(error));
  }
  redirect("/");
}

export async function exitSupportView(): Promise<void> {
  (await cookies()).delete(ACTIVE_COMPANY_COOKIE);
  redirect("/platform");
}
