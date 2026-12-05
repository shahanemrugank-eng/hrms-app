import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireCompanyPage } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { WorkTabs } from "../work-tabs";

export const metadata: Metadata = { title: "Team workload" };

export default async function WorkloadPage() {
  const { company } = await requireCompanyPage("projects.create", "/work/workload");
  const supabase = await createClient();
  const { data } = await supabase.rpc("team_workload", { p_company: company.id });
  const max = Math.max(1, ...(data ?? []).map((r) => Number(r.estimate_minutes)));

  return (
    <>
      <PageHeader
        title="Work"
        description={
          company.role === "admin" ? "Open tasks across all projects." : "Open tasks in the projects you own."
        }
      />
      <WorkTabs current="workload" showWorkload />
      {!data?.length ? (
        <EmptyState title="No open tasks" />
      ) : (
        <div className="max-w-3xl rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead className="text-right">Open tasks</TableHead>
                <TableHead className="text-right">Overdue</TableHead>
                <TableHead>Estimated hours</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((r) => {
                const h = Math.round((Number(r.estimate_minutes) / 60) * 10) / 10;
                return (
                  <TableRow key={r.employee_id}>
                    <TableCell className="font-medium">{r.full_name}</TableCell>
                    <TableCell className="text-right tabular-nums">{Number(r.open_tasks)}</TableCell>
                    <TableCell
                      className={`text-right tabular-nums ${Number(r.overdue_tasks) ? "text-destructive" : ""}`}
                    >
                      {Number(r.overdue_tasks)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-40 rounded-full bg-muted" aria-hidden>
                          <div
                            className="h-2 rounded-full bg-primary"
                            style={{ width: `${(Number(r.estimate_minutes) / max) * 100}%` }}
                          />
                        </div>
                        <span className="tabular-nums">{h} h</span>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
