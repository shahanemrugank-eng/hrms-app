"use server";

import { revalidatePath } from "next/cache";

import { fail, friendlyError, ok, type ActionResult } from "@/lib/action";
import { createClient } from "@/lib/supabase/server";

/** Mark one (or, without an id, all) of the user's notifications read. RLS limits this to their own. */
export async function markNotificationsRead(id?: string): Promise<ActionResult> {
  const supabase = await createClient();
  let query = supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (id) query = query.eq("id", id);
  const { error } = await query;
  if (error) return fail(friendlyError(error));
  revalidatePath("/", "layout");
  return ok();
}
