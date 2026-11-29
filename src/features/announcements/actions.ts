"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { requireCapability } from "@/lib/auth/require";
import { notify } from "@/lib/notify";

import { firstIssue } from "../auth/schemas";

const schema = z.object({
  companyId: z.uuid(),
  title: z.string().trim().min(1, "Enter a title").max(200),
  body: z.string().trim().min(1, "Write something").max(10000),
  publish: z.enum(["now", "draft"]),
});

export async function createAnnouncement(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  try {
    const { supabase } = await requireCapability(v.companyId, "announcements.manage");
    const { error } = await supabase.from("announcements").insert({
      company_id: v.companyId,
      title: v.title,
      body: v.body,
      published_at: v.publish === "now" ? new Date().toISOString() : null,
    });
    if (error) return fail(friendlyError(error));
    if (v.publish === "now") await notifyEveryone(v.companyId, v.title);
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/announcements");
  return ok(undefined, v.publish === "now" ? "Announcement published" : "Draft saved");
}

async function notifyEveryone(companyId: string, title: string) {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { data } = await createAdminClient()
    .from("memberships")
    .select("user_id")
    .eq("company_id", companyId)
    .eq("status", "active");
  // In-app only: a company-wide email for every announcement would be noise.
  await notify({
    companyId,
    userIds: (data ?? []).map((m) => m.user_id),
    type: "announcement.published",
    title: `New announcement: ${title}`,
    link: "/announcements",
    email: false,
  });
}

export async function setPublished(companyId: string, id: string, publish: boolean): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "announcements.manage");
    const { data, error } = await supabase
      .from("announcements")
      .update({ published_at: publish ? new Date().toISOString() : null })
      .eq("id", id)
      .eq("company_id", companyId)
      .select("title")
      .single();
    if (error) return fail(friendlyError(error));
    if (publish) await notifyEveryone(companyId, data.title);
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/announcements");
  return ok(undefined, publish ? "Published" : "Moved back to drafts");
}

export async function deleteAnnouncement(companyId: string, id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireCapability(companyId, "announcements.manage");
    const { error } = await supabase.from("announcements").delete().eq("id", id).eq("company_id", companyId);
    if (error) return fail(friendlyError(error));
  } catch (error) {
    return fail(friendlyError(error));
  }
  revalidatePath("/announcements");
  return ok(undefined, "Announcement deleted");
}
