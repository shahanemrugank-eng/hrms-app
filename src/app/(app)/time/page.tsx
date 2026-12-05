import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { weekStartOf } from "@/features/time/duration";
import { canView, requireCompanyPage } from "@/lib/auth/session";
import { addDays, todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { TimeTabs } from "./time-tabs";
import { WeekGrid, type GridRow } from "./week-grid";

export const metadata: Metadata = { title: "Time" };

export default async function TimePage({ searchParams }: { searchParams: Promise<{ week?: string; date?: string }> }) {
  const { company } = await requireCompanyPage("time.log", "/time");
  const sp = await searchParams;
  const supabase = await createClient();
  const today = todayIn(company.timezone);
  const { data: me } = await supabase.rpc("my_employee_id", { p_company_id: company.id });
  const showTeam = canView(company, "time.team") && !company.supportMode;
  if (!me) {
    return (
      <>
        <PageHeader title="Time" />
        <TimeTabs current="mine" showTeam={showTeam} />
        <EmptyState title="No employee record" description="Ask your administrator to add you as an employee." />
      </>
    );
  }

  const valid = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
  const thisWeek = weekStartOf(today);
  let week = weekStartOf(valid(sp.week) ?? valid(sp.date) ?? today);
  if (week > thisWeek) week = thisWeek;
  const weekEnd = addDays(week, 6);
  const lastWeek = addDays(week, -7);

  const [sheet, entries, expected, myProjects, categories, lastWeekEntries, correction, holidays, leave] =
    await Promise.all([
      supabase
        .from("timesheets")
        .select("id, status, decision_note, correction_open")
        .eq("employee_id", me)
        .eq("week_start", week)
        .maybeSingle(),
      supabase
        .from("time_entries")
        .select("work_date, minutes, note, task_id, category_id")
        .eq("employee_id", me)
        .gte("work_date", week)
        .lte("work_date", weekEnd),
      supabase.rpc("expected_minutes", { p_employee: me, p_from: week, p_to: weekEnd }),
      supabase.from("project_members").select("project_id").eq("employee_id", me),
      supabase.from("time_categories").select("id, name, active").eq("company_id", company.id).order("name"),
      supabase
        .from("time_entries")
        .select("task_id, category_id")
        .eq("employee_id", me)
        .gte("work_date", lastWeek)
        .lt("work_date", week),
      supabase
        .from("correction_requests")
        .select("id, status")
        .eq("employee_id", me)
        .eq("week_start", week)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("holidays")
        .select("date, name")
        .eq("company_id", company.id)
        .gte("date", week)
        .lte("date", weekEnd),
      supabase
        .from("leave_request_days")
        .select("date, fraction, leave_requests!inner(status)")
        .eq("employee_id", me)
        .eq("live", true)
        .eq("leave_requests.status", "approved")
        .gte("date", week)
        .lte("date", weekEnd),
    ]);

  const projectIds = (myProjects.data ?? []).map((p) => p.project_id);
  const { data: tasks } = projectIds.length
    ? await supabase
        .from("tasks")
        .select("id, title, archived_at, projects!inner(code, status)")
        .in("project_id", projectIds)
        .neq("projects.status", "closed")
        .order("title")
    : { data: [] };
  // Tasks already in this or last week's sheet keep their label even if archived or closed since.
  const usedTaskIds = [...(entries.data ?? []), ...(lastWeekEntries.data ?? [])]
    .map((e) => e.task_id)
    .filter((x): x is string => !!x);
  const { data: usedTasks } = usedTaskIds.length
    ? await supabase.from("tasks").select("id, title, projects(code)").in("id", usedTaskIds)
    : { data: [] };

  const label = new Map<string, { label: string; sub?: string }>();
  for (const t of [...(usedTasks ?? []), ...(tasks ?? [])])
    label.set(`task:${t.id}`, { label: t.title, sub: t.projects?.code });
  for (const c of categories.data ?? []) label.set(`cat:${c.id}`, { label: c.name });
  const keyOf = (e: { task_id: string | null; category_id: string | null }) =>
    e.task_id ? `task:${e.task_id}` : `cat:${e.category_id}`;

  const options: GridRow[] = [
    ...(tasks ?? [])
      .filter((t) => !t.archived_at)
      .map((t) => ({ key: `task:${t.id}`, label: t.title, sub: t.projects.code })),
    ...(categories.data ?? []).filter((c) => c.active).map((c) => ({ key: `cat:${c.id}`, label: c.name })),
  ];
  const rowOf = (key: string): GridRow => ({ key, ...(label.get(key) ?? { label: "Unavailable" }) });

  return (
    <>
      <PageHeader title="Time" />
      <TimeTabs current="mine" showTeam={showTeam} />
      <WeekGrid
        key={week}
        companyId={company.id}
        week={week}
        thisWeek={thisWeek}
        today={today}
        initialDay={valid(sp.date)}
        readOnly={company.supportMode}
        sheet={sheet.data ?? null}
        rows={[...new Set((entries.data ?? []).map(keyOf))].map(rowOf)}
        lastWeekRows={[...new Set((lastWeekEntries.data ?? []).map(keyOf))].map(rowOf)}
        options={options}
        cells={(entries.data ?? []).map((e) => ({
          key: keyOf(e),
          date: e.work_date,
          minutes: e.minutes,
          note: e.note,
        }))}
        expected={(expected.data ?? []).map((x) => ({ date: x.day, minutes: x.minutes }))}
        dayLabels={[
          ...(holidays.data ?? []).map((h) => ({ date: h.date, label: h.name })),
          ...(leave.data ?? []).map((l) => ({ date: l.date, label: Number(l.fraction) === 0.5 ? "½ leave" : "Leave" })),
        ]}
        correction={correction.data ?? null}
      />
    </>
  );
}
