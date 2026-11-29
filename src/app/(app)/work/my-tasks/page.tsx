import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { dueGroup, STATUS_LABELS } from "@/features/work/schemas";
import { canView, requireCompanyPage } from "@/lib/auth/session";
import { formatDate, todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { WorkTabs } from "../work-tabs";

export const metadata: Metadata = { title: "My tasks" };

const GROUPS = [
  { id: "overdue", title: "Overdue" },
  { id: "today", title: "Due today" },
  { id: "later", title: "Later" },
] as const;

export default async function MyTasksPage() {
  const { company } = await requireCompanyPage("work.view", "/work/my-tasks");
  const supabase = await createClient();
  const { data: me } = await supabase.rpc("my_employee_id", { p_company_id: company.id });
  const { data: tasks } = me
    ? await supabase
        .from("tasks")
        .select("id, title, status, due_date, priority, project_id, projects(name, code)")
        .eq("assignee_id", me)
        .neq("status", "done")
        .is("archived_at", null)
        .order("due_date", { ascending: true, nullsFirst: false })
    : { data: [] };
  const today = todayIn(company.timezone);

  return (
    <>
      <PageHeader title="Work" description="Tasks assigned to you that are not done yet." />
      <WorkTabs current="mine" showWorkload={canView(company, "projects.create") && !company.supportMode} />
      {!tasks?.length ? (
        <EmptyState title="Nothing assigned to you" description="New tasks appear here when someone assigns them." />
      ) : (
        <div className="grid max-w-3xl gap-6">
          {GROUPS.map((g) => {
            const list = tasks.filter((t) => dueGroup(t.due_date, today) === g.id);
            if (!list.length) return null;
            return (
              <section key={g.id} aria-label={g.title} className="grid gap-2">
                <h2 className={`text-sm font-semibold ${g.id === "overdue" ? "text-destructive" : ""}`}>
                  {g.title} <span className="text-muted-foreground">({list.length})</span>
                </h2>
                <ul className="divide-y rounded-md border">
                  {list.map((t) => (
                    <li key={t.id}>
                      <Link
                        href={`/work/projects/${t.project_id}?task=${t.id}`}
                        className="flex flex-wrap items-center gap-3 p-3 text-sm hover:bg-accent"
                      >
                        <span className="font-mono text-xs text-muted-foreground">{t.projects?.code}</span>
                        <span className="min-w-0 flex-1 truncate font-medium">{t.title}</span>
                        {t.priority === "high" ? <span className="text-xs text-destructive">High</span> : null}
                        <span className="text-xs text-muted-foreground">
                          {t.due_date ? formatDate(t.due_date) : "No due date"}
                        </span>
                        <StatusBadge status={t.status} label={STATUS_LABELS[t.status]} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
