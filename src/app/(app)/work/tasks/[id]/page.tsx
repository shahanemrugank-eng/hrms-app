import { notFound, redirect } from "next/navigation";

import { requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/** Links in notifications point here; open the task in its project's side panel. */
export default async function TaskRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireCompanyPage("work.view", `/work/tasks/${id}`);
  const supabase = await createClient();
  const { data } = await supabase.from("tasks").select("project_id").eq("id", id).maybeSingle();
  if (!data) notFound();
  redirect(`/work/projects/${data.project_id}?task=${id}`);
}
