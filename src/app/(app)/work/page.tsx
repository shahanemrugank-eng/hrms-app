import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { canView, requireCompanyPage } from "@/lib/auth/session";
import { formatDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { NewProject } from "./project-forms";
import { WorkTabs } from "./work-tabs";

export const metadata: Metadata = { title: "Work" };

export default async function WorkPage() {
  const { company } = await requireCompanyPage("work.view", "/work");
  const supabase = await createClient();
  const [{ data: projects }, { data: tasks }, { data: people }, { data: me }] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, code, status, owner_id, end_date")
      .eq("company_id", company.id)
      .order("status")
      .order("name"),
    supabase.from("tasks").select("project_id, status").eq("company_id", company.id).is("archived_at", null),
    supabase.rpc("company_directory", { p_company_id: company.id }),
    supabase.rpc("my_employee_id", { p_company_id: company.id }),
  ]);
  const names = new Map((people ?? []).map((p) => [p.employee_id, p.full_name || p.email]));
  const open = new Map<string, number>();
  for (const t of tasks ?? []) if (t.status !== "done") open.set(t.project_id, (open.get(t.project_id) ?? 0) + 1);
  const canCreate = canView(company, "projects.create") && !company.supportMode;

  return (
    <>
      <PageHeader title="Work" description="Projects you belong to." />
      <WorkTabs current="projects" showWorkload={canCreate} />
      <div className="grid gap-6">
        {canCreate ? (
          <NewProject
            companyId={company.id}
            isAdmin={company.role === "admin"}
            people={(people ?? [])
              .filter((p) => p.membership_status === "active")
              .map((p) => ({ id: p.employee_id, label: p.full_name || p.email }))}
            me={me ?? null}
          />
        ) : null}
        {!projects?.length ? (
          <EmptyState
            title="No projects yet"
            description={canCreate ? "Create one above." : "You are not on any project yet."}
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/work/projects/${p.id}`}
                  className="flex h-full flex-col gap-2 rounded-md border p-4 transition-colors hover:bg-accent"
                >
                  <span className="flex items-center gap-2">
                    <span className="font-mono text-xs text-muted-foreground">{p.code}</span>
                    <span className="flex-1 truncate font-medium">{p.name}</span>
                    {p.status !== "active" ? <StatusBadge status={p.status} /> : null}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {open.get(p.id) ?? 0} open task(s) · owner {names.get(p.owner_id) ?? "—"}
                    {p.end_date ? ` · ends ${formatDate(p.end_date)}` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
