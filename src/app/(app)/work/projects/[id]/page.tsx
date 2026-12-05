import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDateTime, todayIn } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

import { Board, Members, NewTask, ProjectSettings, TaskList, TaskPanel, type TaskRow } from "./project-client";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string; task?: string; archived?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { company } = await requireCompanyPage("work.view", `/work/projects/${id}`);
  const supabase = await createClient();
  const { data: project } = await supabase
    .from("projects")
    .select("*")
    .eq("id", id)
    .eq("company_id", company.id)
    .maybeSingle();
  if (!project) notFound();

  const showArchived = sp.archived === "1";
  let taskQuery = supabase
    .from("tasks")
    .select(
      "id, title, description, status, blocked_reason, priority, due_date, estimate_minutes, assignee_id, archived_at, completed_at",
    )
    .eq("project_id", id)
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("created_at");
  if (!showArchived) taskQuery = taskQuery.is("archived_at", null);

  const [{ data: tasks }, { data: members }, { data: people }, { data: manage }, { data: me }] = await Promise.all([
    taskQuery,
    supabase.from("project_members").select("employee_id").eq("project_id", id),
    supabase.rpc("company_directory", { p_company_id: company.id }),
    supabase.rpc("can_manage_project", { p_project: id }),
    supabase.rpc("my_employee_id", { p_company_id: company.id }),
  ]);
  const names = new Map((people ?? []).map((p) => [p.employee_id, p.full_name || p.email]));
  const canManage = !!manage && !company.supportMode;
  const memberList = (members ?? []).map((m) => ({ id: m.employee_id, name: names.get(m.employee_id) ?? "—" }));
  const rows: TaskRow[] = (tasks ?? []).map((t) => ({
    ...t,
    assigneeName: t.assignee_id ? (names.get(t.assignee_id) ?? "—") : null,
  }));

  // The side panel for ?task=<id>.
  const selected = sp.task ? rows.find((t) => t.id === sp.task) : undefined;
  const [{ data: comments }, { data: files }] = selected
    ? await Promise.all([
        supabase
          .from("task_comments")
          .select("id, body, author_id, created_at")
          .eq("task_id", selected.id)
          .order("created_at"),
        supabase
          .from("task_attachments")
          .select("id, name, size, created_at, archived_at")
          .eq("task_id", selected.id)
          .is("archived_at", null)
          .order("created_at"),
      ])
    : [{ data: null }, { data: null }];

  const view = sp.view === "list" ? "list" : "board";
  const base = `/work/projects/${id}`;
  const today = todayIn(company.timezone);

  return (
    <>
      <PageHeader
        title={project.name}
        description={[project.code, `owner ${names.get(project.owner_id) ?? "—"}`, project.description]
          .filter(Boolean)
          .join(" · ")}
        actions={<StatusBadge status={project.status} />}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <nav aria-label="View" className="flex rounded-md border p-0.5 text-sm">
          {(["board", "list"] as const).map((v) => (
            <Link
              key={v}
              href={`${base}?view=${v}${showArchived ? "&archived=1" : ""}`}
              aria-current={view === v ? "page" : undefined}
              className={cn(
                "rounded px-3 py-1 capitalize",
                view === v ? "bg-accent font-medium" : "text-muted-foreground",
              )}
            >
              {v}
            </Link>
          ))}
        </nav>
        <Link
          href={`${base}?view=${view}${showArchived ? "" : "&archived=1"}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          {showArchived ? "Hide archived" : "Show archived"}
        </Link>
      </div>

      <div className="grid gap-6">
        {canManage && project.status !== "closed" ? (
          <NewTask companyId={company.id} projectId={id} members={memberList} />
        ) : null}
        {view === "board" ? (
          <Board tasks={rows} base={`${base}?view=board`} today={today} />
        ) : (
          <TaskList tasks={rows} base={`${base}?view=list`} today={today} />
        )}
        <Members
          companyId={company.id}
          projectId={id}
          ownerId={project.owner_id}
          members={memberList}
          canManage={canManage}
          candidates={(people ?? [])
            .filter((p) => p.membership_status === "active" && !memberList.some((m) => m.id === p.employee_id))
            .map((p) => ({ id: p.employee_id, name: p.full_name || p.email }))}
        />
        {canManage ? (
          <ProjectSettings
            companyId={company.id}
            isAdmin={company.role === "admin"}
            project={project}
            people={(people ?? [])
              .filter((p) => p.membership_status === "active")
              .map((p) => ({ id: p.employee_id, label: p.full_name || p.email }))}
          />
        ) : null}
      </div>

      {selected ? (
        <TaskPanel
          companyId={company.id}
          projectId={id}
          closeHref={`${base}?view=${view}${showArchived ? "&archived=1" : ""}`}
          task={selected}
          canManage={canManage}
          isAssignee={!!me && selected.assignee_id === me && !company.supportMode}
          canComment={!company.supportMode && memberList.some((m) => m.id === me)}
          members={memberList}
          comments={(comments ?? []).map((c) => ({
            id: c.id,
            body: c.body,
            author: names.get(c.author_id) ?? "—",
            when: formatDateTime(new Date(c.created_at), company.timezone),
          }))}
          files={(files ?? []).map((f) => ({ id: f.id, name: f.name, size: Number(f.size) }))}
        />
      ) : null}
    </>
  );
}
