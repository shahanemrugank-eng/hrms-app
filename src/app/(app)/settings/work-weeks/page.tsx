import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { WorkWeeks, type WorkWeek } from "./work-weeks-client";

export const metadata: Metadata = { title: "Work weeks" };

export default async function WorkWeeksPage() {
  const { company } = await requireCompanyPage("calendar.manage", "/settings/work-weeks");
  const supabase = await createClient();
  const [{ data: weeks }, { data: emps }] = await Promise.all([
    supabase
      .from("work_weeks")
      .select("id, name, weekly_offs, hours_per_day, is_default")
      .eq("company_id", company.id)
      .order("name"),
    supabase.from("employees").select("work_week_id").eq("company_id", company.id),
  ]);
  const counts = new Map<string, number>();
  for (const e of emps ?? []) if (e.work_week_id) counts.set(e.work_week_id, (counts.get(e.work_week_id) ?? 0) + 1);

  return (
    <>
      <PageHeader
        title="Work weeks"
        description="Which days are off each week, including alternate Saturdays. People without one use the default."
      />
      <WorkWeeks
        companyId={company.id}
        readOnly={company.supportMode}
        weeks={(weeks ?? []).map((w) => ({ ...(w as WorkWeek), people: counts.get(w.id) ?? 0 }))}
      />
    </>
  );
}
