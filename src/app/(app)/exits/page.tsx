import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireCompanyPage } from "@/lib/auth/session";
import { addDays, formatDate, todayIn } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import { FNF_STATUS_LABEL, STATUS_LABEL, TYPE_LABEL } from "@/features/exit/schemas";

import { ExportExitsForm, RecordForm } from "./exit-client";

export const metadata: Metadata = { title: "Exits" };

export default async function ExitsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { company } = await requireCompanyPage("exit.manage", "/exits");
  const { show } = await searchParams;
  const supabase = await createClient();
  const today = todayIn(company.timezone);
  const readOnly = company.supportMode;
  const statuses =
    show === "closed" ? ["closed"] : show === "ended" ? ["withdrawn", "cancelled"] : ["submitted", "accepted"];

  const [{ data: seps }, { data: people }] = await Promise.all([
    supabase
      .from("separations")
      .select(
        "id, employee_id, type, status, submitted_on, requested_last_day, approved_last_day, cleared_at, exited_at, fnf_statements(status, net, wages_due_date, other_due_date)",
      )
      .eq("company_id", company.id)
      .in("status", statuses)
      .order("created_at", { ascending: false })
      .limit(300),
    supabase.rpc("company_directory", { p_company_id: company.id }),
  ]);
  const who = new Map((people ?? []).map((p) => [p.employee_id, p.full_name]));
  const open = new Set(
    (seps ?? []).filter((s) => ["submitted", "accepted"].includes(s.status)).map((s) => s.employee_id),
  );
  const candidates = (people ?? [])
    .filter((p) => !p.exit_date && !open.has(p.employee_id))
    .map((p) => ({ id: p.employee_id, name: p.full_name }));
  const tabs = [
    ["open", "Open"],
    ["closed", "Closed"],
    ["ended", "Withdrawn or cancelled"],
  ];

  return (
    <>
      <PageHeader
        title="Exits"
        description="Resignations, terminations and other exits: checklist, settlement, letters and closing."
        actions={
          <Link href="/exits/retention" className="text-sm font-medium underline-offset-4 hover:underline">
            Retention and erasure
          </Link>
        }
      />
      <div className="grid gap-8">
        <nav className="flex gap-3 text-sm">
          {tabs.map(([k, label]) => (
            <Link
              key={k}
              href={`/exits?show=${k}`}
              className={
                (show ?? "open") === k ? "font-semibold underline underline-offset-4" : "text-muted-foreground"
              }
            >
              {label}
            </Link>
          ))}
        </nav>
        {seps?.length ? (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Last day</TableHead>
                  <TableHead>Settlement</TableHead>
                  <TableHead>Due</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {seps.map((s) => {
                  const f = Array.isArray(s.fnf_statements) ? s.fnf_statements[0] : s.fnf_statements;
                  const unpaid = f && !["paid", "cancelled"].includes(f.status);
                  const late = unpaid && f.wages_due_date < today;
                  return (
                    <TableRow key={s.id}>
                      <TableCell>
                        <Link href={`/exits/${s.id}`} className="font-medium underline-offset-4 hover:underline">
                          {who.get(s.employee_id) ?? "Someone"}
                        </Link>
                      </TableCell>
                      <TableCell>{TYPE_LABEL[s.type as keyof typeof TYPE_LABEL] ?? s.type}</TableCell>
                      <TableCell>
                        <StatusBadge status={s.status} label={STATUS_LABEL[s.status]} />
                        {s.cleared_at ? <div className="text-xs text-muted-foreground">Cleared</div> : null}
                      </TableCell>
                      <TableCell>{formatDate(s.approved_last_day ?? s.requested_last_day)}</TableCell>
                      <TableCell>
                        {f ? (
                          <>
                            {FNF_STATUS_LABEL[f.status]}
                            {f.net !== null ? <div className="text-xs tabular-nums">{formatINR(f.net)}</div> : null}
                          </>
                        ) : (
                          "-"
                        )}
                      </TableCell>
                      <TableCell className={late ? "text-destructive" : undefined}>
                        {unpaid ? `Wages ${formatDate(f.wages_due_date)}` : "-"}
                        {late ? <div className="text-xs">Overdue</div> : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : (
          <EmptyState title="No exits here" />
        )}

        {readOnly ? null : (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Record an exit</h2>
            <p className="text-sm text-muted-foreground">
              For terminations, retirement, end of contract, death, absconding or a resignation given on paper. It is
              accepted at once; the checklist and settlement start.
            </p>
            <RecordForm companyId={company.id} people={candidates} today={today} />
          </section>
        )}

        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Exports</h2>
          <ExportExitsForm companyId={company.id} from={addDays(today, -30)} to={today} />
          <p className="text-sm text-muted-foreground">
            Date of exit and reason for each leaver, to update on the EPFO portal (or in the ECR) after the last day.
          </p>
        </section>
      </div>
    </>
  );
}
