import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireCompanyPage } from "@/lib/auth/session";
import { addDays, formatDate, todayIn } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import { FNF_STATUS_LABEL, OWNER_LABEL, STATUS_LABEL } from "@/features/exit/schemas";

import { ResignForm, TaskButtons, WithdrawButton } from "../exits/exit-client";

export const metadata: Metadata = { title: "Resignation" };

const SIDE_LABEL: Record<string, string> = {
  earning: "Pay",
  reimbursement: "Reimbursement (not salary)",
  deduction: "Deduction",
  recover_separately: "To settle separately",
};

export default async function ExitPage() {
  const { company } = await requireCompanyPage("exit.self", "/exit");
  const supabase = await createClient();
  const today = todayIn(company.timezone);
  const readOnly = company.supportMode;

  const { data: myId } = await supabase.rpc("my_employee_id", { p_company_id: company.id });
  const [{ data: seps }, { data: me }, { data: settings }, { data: people }] = await Promise.all([
    supabase
      .from("separations")
      .select(
        "id, employee_id, type, status, submitted_on, requested_last_day, approved_last_day, notice_days, notice_shortfall_days, shortfall_action, decision_note",
      )
      .eq("company_id", company.id)
      .in("status", ["submitted", "accepted", "closed"])
      .order("created_at", { ascending: false }),
    myId
      ? supabase.from("employees").select("notice_days").eq("id", myId).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("exit_settings").select("default_notice_days").eq("company_id", company.id).maybeSingle(),
    supabase.rpc("company_directory", { p_company_id: company.id }),
  ]);
  const who = new Map((people ?? []).map((p) => [p.employee_id, p.full_name]));
  const mine = (seps ?? []).find((s) => s.employee_id === myId && s.status !== "closed");
  const team = (seps ?? []).filter((s) => s.employee_id !== myId && s.status !== "closed");
  const ids = [...(mine ? [mine.id] : []), ...team.map((t) => t.id)];
  const [{ data: tasks }, { data: statements }] = await Promise.all([
    ids.length
      ? supabase
          .from("exit_tasks")
          .select("id, separation_id, title, owner, status, due_on, auto, blocker")
          .in("separation_id", ids)
          .order("sort")
      : Promise.resolve({ data: [] }),
    mine
      ? supabase
          .from("fnf_statements")
          .select(
            "id, status, net, wages_due_date, other_due_date, paid_on, fnf_lines(code, label, side, amount, basis, sort)",
          )
          .eq("separation_id", mine.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const notice = me?.notice_days ?? settings?.default_notice_days ?? 30;

  const taskList = (sepId: string) => (
    <ul className="grid gap-2">
      {(tasks ?? [])
        .filter((t) => t.separation_id === sepId)
        .map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
            <span>
              <span className="font-medium">{t.title}</span> · {OWNER_LABEL[t.owner] ?? t.owner}
              {t.due_on ? ` · due ${formatDate(t.due_on)}` : ""}
              {t.blocker ? <span className="block text-xs text-amber-700">{t.blocker}</span> : null}
            </span>
            <span className="flex items-center gap-2">
              <StatusBadge status={t.status} />
              {readOnly || t.auto ? null : <TaskButtons companyId={company.id} taskId={t.id} status={t.status} />}
            </span>
          </li>
        ))}
    </ul>
  );

  return (
    <>
      <PageHeader title="Resignation" description="Resign, follow your exit checklist and see your final settlement." />
      <div className="grid max-w-3xl gap-8">
        {mine ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Your exit</h2>
            <div className="grid gap-1 rounded-md border p-4 text-sm">
              <div className="flex items-center gap-2">
                <StatusBadge status={mine.status} label={STATUS_LABEL[mine.status]} />
              </div>
              <div>
                Resigned on {formatDate(mine.submitted_on)} · notice {mine.notice_days} days
              </div>
              <div>
                {mine.approved_last_day
                  ? `Agreed last working day: ${formatDate(mine.approved_last_day)}`
                  : `Proposed last working day: ${formatDate(mine.requested_last_day)}`}
              </div>
              {mine.notice_shortfall_days ? (
                <div>
                  Notice short by {mine.notice_shortfall_days} day(s):{" "}
                  {mine.shortfall_action === "waive"
                    ? "waived"
                    : mine.shortfall_action === "adjust_leave"
                      ? "set off against your leave, the rest recovered"
                      : "recovered from the final settlement"}
                </div>
              ) : null}
              {mine.decision_note ? <div className="text-muted-foreground">{mine.decision_note}</div> : null}
              {mine.status === "submitted" && !readOnly ? (
                <div className="pt-2">
                  <WithdrawButton companyId={company.id} separationId={mine.id} />
                </div>
              ) : null}
            </div>
            {mine.status === "accepted" ? (
              <>
                <h3 className="font-medium">Your checklist</h3>
                {taskList(mine.id)}
              </>
            ) : null}
            {statements ? (
              <>
                <h3 className="font-medium">Final settlement</h3>
                <p className="text-sm text-muted-foreground">
                  {FNF_STATUS_LABEL[statements.status]} · wages due by {formatDate(statements.wages_due_date)}, other
                  dues by {formatDate(statements.other_due_date)}
                  {statements.paid_on ? ` · paid on ${formatDate(statements.paid_on)}` : ""}
                </p>
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Item</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...(statements.fnf_lines ?? [])]
                        .sort((a, b) => a.sort - b.sort)
                        .map((l, i) => (
                          <TableRow key={i}>
                            <TableCell>
                              {l.label}
                              {l.basis ? <div className="text-xs text-muted-foreground">{l.basis}</div> : null}
                            </TableCell>
                            <TableCell>{SIDE_LABEL[l.side] ?? l.side}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatINR(l.amount)}</TableCell>
                          </TableRow>
                        ))}
                      <TableRow>
                        <TableCell className="font-semibold" colSpan={2}>
                          Net payable
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">
                          {formatINR(statements.net ?? 0)}
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </>
            ) : null}
          </section>
        ) : myId && !readOnly ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Resign</h2>
            <p className="text-sm text-muted-foreground">
              Your notice period is {notice} days. Your resignation goes to your manager, who agrees the last working
              day. You can withdraw it until it is accepted.
            </p>
            <ResignForm companyId={company.id} suggestedLastDay={addDays(today, notice)} today={today} />
          </section>
        ) : (
          <EmptyState title="No employee record" description="Only employees can resign here." />
        )}

        {team.length ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Your team&apos;s exits</h2>
            {team.map((s) => (
              <div key={s.id} className="grid gap-2">
                <div className="text-sm">
                  <span className="font-medium">{who.get(s.employee_id) ?? "Someone"}</span> · {STATUS_LABEL[s.status]}{" "}
                  · last day {formatDate(s.approved_last_day ?? s.requested_last_day)}
                  {s.status === "submitted" ? " · accept it in Approvals" : ""}
                </div>
                {s.status === "accepted" ? taskList(s.id) : null}
              </div>
            ))}
          </section>
        ) : null}
      </div>
    </>
  );
}
