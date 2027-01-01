import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate, formatDateTime, todayIn } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import {
  FNF_STATUS_LABEL,
  OWNER_LABEL,
  REASON_LABEL,
  SHORTFALL_LABEL,
  STATUS_LABEL,
  TYPE_LABEL,
} from "@/features/exit/schemas";

import {
  AcceptForm,
  CancelExitButton,
  ChecklistButtons,
  CloseForm,
  ExitLetterButton,
  InterviewForm,
  ItemForm,
  LastDayForm,
  RemoveItemButton,
  SettlementControls,
  TaskButtons,
} from "../exit-client";

export const metadata: Metadata = { title: "Exit" };

const SIDE_LABEL: Record<string, string> = {
  earning: "Pay",
  reimbursement: "Reimbursement",
  deduction: "Deduction",
  recover_separately: "Recover separately",
};

export default async function ExitDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { company } = await requireCompanyPage("exit.manage", `/exits/${id}`);
  const supabase = await createClient();
  const today = todayIn(company.timezone);
  const readOnly = company.supportMode;

  const { data: s } = await supabase
    .from("separations")
    .select("*")
    .eq("id", id)
    .eq("company_id", company.id)
    .maybeSingle();
  if (!s) notFound();

  const [{ data: people }, { data: tasks }, { data: interview }, { data: f }, { data: letters }, { data: settings }] =
    await Promise.all([
      supabase.rpc("company_directory", { p_company_id: company.id }),
      supabase
        .from("exit_tasks")
        .select("id, title, owner, status, due_on, auto, blocker, required, note, done_at")
        .eq("separation_id", id)
        .order("sort"),
      supabase.from("exit_interviews").select("answers, conducted_on").eq("separation_id", id).maybeSingle(),
      supabase
        .from("fnf_statements")
        .select(
          "id, status, final_month, tds, net, gross_earnings, reimbursements, total_deductions, recover_separately, salary_included, wages_due_date, other_due_date, wages_paid_on, paid_on, payment_reference, computed_at, fnf_lines(code, label, side, amount, basis, sort), fnf_items(id, label, side, amount, reason, cancelled_at)",
        )
        .eq("separation_id", id)
        .maybeSingle(),
      supabase
        .from("issued_letters")
        .select("kind, reference_no, issued_at")
        .eq("employee_id", s.employee_id)
        .in("kind", ["relieving", "experience"]),
      supabase.from("exit_settings").select("withhold_relieving_letter").eq("company_id", company.id).maybeSingle(),
    ]);
  const who = new Map((people ?? []).map((p) => [p.employee_id, p]));
  const person = who.get(s.employee_id);
  const active = (people ?? []).filter((p) => !p.exit_date && p.employee_id !== s.employee_id);
  const open = s.status === "submitted" || s.status === "accepted";
  const openRequired = (tasks ?? []).filter((t) => t.required && t.status === "pending");
  const lines = [...(f?.fnf_lines ?? [])].sort((a, b) => a.sort - b.sort);
  const items = (f?.fnf_items ?? []).filter((i) => !i.cancelled_at);
  const epfDefault = s.type === "death" ? "D" : s.type === "retirement" ? "R" : "C";
  const lettersAllowed =
    (s.status === "accepted" || s.status === "closed") && (!settings?.withhold_relieving_letter || !!s.cleared_at);

  return (
    <>
      <PageHeader
        title={person?.full_name ?? "Exit"}
        description={`${TYPE_LABEL[s.type as keyof typeof TYPE_LABEL] ?? s.type} · ${person?.designation ?? ""} ${person?.code ? `(${person.code})` : ""}`}
        actions={
          <Link href="/exits" className="text-sm font-medium underline-offset-4 hover:underline">
            All exits
          </Link>
        }
      />
      <div className="grid max-w-5xl gap-8">
        <section className="grid gap-2 rounded-md border p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={s.status} label={STATUS_LABEL[s.status]} />
            {s.cleared_at ? <StatusBadge status="done" label="Cleared" /> : null}
            {s.exited_at ? <StatusBadge status="closed" label="Access removed" /> : null}
          </div>
          <div>
            Notice given {formatDate(s.submitted_on)} · notice period {s.notice_days} days · reason{" "}
            {REASON_LABEL[s.reason_category as keyof typeof REASON_LABEL] ?? s.reason_category}
          </div>
          {s.reason_text ? <div className="text-muted-foreground">{s.reason_text}</div> : null}
          <div>
            {s.approved_last_day
              ? `Last working day ${formatDate(s.approved_last_day)}`
              : `Proposed last day ${formatDate(s.requested_last_day)}`}
            {s.notice_shortfall_days
              ? ` · notice short by ${s.notice_shortfall_days} day(s): ${
                  s.shortfall_action ? SHORTFALL_LABEL[s.shortfall_action as keyof typeof SHORTFALL_LABEL] : "-"
                }`
              : ""}
          </div>
          {s.decision_note ? <div className="text-muted-foreground">Note: {s.decision_note}</div> : null}
          {s.status === "closed" ? (
            <div>
              Closed · EPF exit reason {s.epf_exit_reason ?? "-"} · rehire {s.rehire_eligible ? "yes" : "no"}
            </div>
          ) : null}
          {readOnly || !open ? null : (
            <div className="grid gap-3 pt-2">
              {s.status === "submitted" ? (
                <AcceptForm
                  companyId={company.id}
                  separationId={s.id}
                  requestedLastDay={s.requested_last_day}
                  isAdmin
                  hasReports={active.some((p) => p.manager_id === s.employee_id)}
                  managers={active.map((p) => ({ id: p.employee_id, name: p.full_name }))}
                />
              ) : !f || ["draft", "computed", "reviewed"].includes(f.status) ? (
                <LastDayForm
                  companyId={company.id}
                  separationId={s.id}
                  current={s.approved_last_day ?? s.requested_last_day}
                />
              ) : null}
              {!f || ["draft", "computed", "reviewed", "cancelled"].includes(f.status) ? (
                <div>
                  <CancelExitButton companyId={company.id} separationId={s.id} />
                </div>
              ) : null}
            </div>
          )}
        </section>

        {tasks?.length ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Clearance checklist</h2>
            <ul className="grid gap-2">
              {tasks.map((t) => (
                <li
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                >
                  <span>
                    <span className="font-medium">{t.title}</span> · {OWNER_LABEL[t.owner] ?? t.owner}
                    {t.required ? "" : " · optional"}
                    {t.due_on ? ` · due ${formatDate(t.due_on)}` : ""}
                    {t.auto ? " · closes itself" : ""}
                    {t.blocker ? <span className="block text-xs text-amber-700">{t.blocker}</span> : null}
                  </span>
                  <span className="flex items-center gap-2">
                    <StatusBadge status={t.status} />
                    {readOnly || t.auto || s.status !== "accepted" ? null : (
                      <TaskButtons companyId={company.id} taskId={t.id} status={t.status} />
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {readOnly || s.status !== "accepted" || s.cleared_at ? null : (
              <ChecklistButtons companyId={company.id} separationId={s.id} canClear={openRequired.length === 0} />
            )}
            {s.status === "accepted" && !s.cleared_at && openRequired.length ? (
              <p className="text-sm text-muted-foreground">
                Clearance completes when every required task is done. The settlement task closes itself once the
                settlement is approved.
              </p>
            ) : null}
          </section>
        ) : null}

        {s.status === "accepted" || s.status === "closed" ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Exit interview</h2>
            <p className="text-sm text-muted-foreground">
              Only admins see the answers. They are not shared with the manager.
            </p>
            {readOnly ? (
              <pre className="rounded-md border p-3 text-xs">
                {interview ? JSON.stringify(interview.answers, null, 2) : "Not held"}
              </pre>
            ) : (
              <InterviewForm
                companyId={company.id}
                separationId={s.id}
                today={today}
                initial={
                  interview
                    ? { ...(interview.answers as Record<string, string>), conductedOn: interview.conducted_on }
                    : null
                }
              />
            )}
          </section>
        ) : null}

        {f && f.status !== "cancelled" ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Full and final settlement</h2>
            <p className="text-sm text-muted-foreground">
              {FNF_STATUS_LABEL[f.status]} · final month {formatDate(f.final_month)} · wages due by{" "}
              {formatDate(f.wages_due_date)} (2 working days after the last day), other dues by{" "}
              {formatDate(f.other_due_date)}
              {f.computed_at ? ` · calculated ${formatDateTime(new Date(f.computed_at), company.timezone)}` : ""}
              {f.wages_paid_on ? ` · wages paid ${formatDate(f.wages_paid_on)}` : ""}
              {f.paid_on ? ` · paid ${formatDate(f.paid_on)} (${f.payment_reference})` : ""}
            </p>
            {lines.length ? (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead>Side</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((l, i) => (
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
                      <TableCell colSpan={2}>Earnings · reimbursements · deductions</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatINR(f.gross_earnings ?? 0)} · {formatINR(f.reimbursements ?? 0)} ·{" "}
                        {formatINR(f.total_deductions ?? 0)}
                      </TableCell>
                    </TableRow>
                    {Number(f.recover_separately ?? 0) > 0 ? (
                      <TableRow>
                        <TableCell colSpan={2}>Beyond the 50% limit: recover separately</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatINR(f.recover_separately ?? 0)}
                        </TableCell>
                      </TableRow>
                    ) : null}
                    <TableRow>
                      <TableCell colSpan={2} className="font-semibold">
                        Net payable{f.salary_included ? "" : " (final month's salary paid in payroll)"}
                      </TableCell>
                      <TableCell
                        className={`text-right font-semibold tabular-nums ${Number(f.net ?? 0) < 0 ? "text-destructive" : ""}`}
                      >
                        {formatINR(f.net ?? 0)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="text-sm">Not calculated yet.</p>
            )}

            {items.length ? (
              <ul className="grid gap-1 text-sm">
                {items.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-2">
                    {i.side === "earning" ? "Pay" : "Recover"} {formatINR(i.amount)} · {i.label} · {i.reason}
                    {readOnly || !["draft", "computed", "reviewed"].includes(f.status) ? null : (
                      <RemoveItemButton companyId={company.id} itemId={i.id} separationId={s.id} />
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
            {readOnly ? null : (
              <>
                {["draft", "computed", "reviewed"].includes(f.status) ? (
                  <ItemForm companyId={company.id} statementId={f.id} separationId={s.id} />
                ) : null}
                <SettlementControls
                  companyId={company.id}
                  statementId={f.id}
                  separationId={s.id}
                  status={f.status}
                  tds={String(f.tds ?? 0)}
                  cleared={!!s.cleared_at}
                  wagesPaid={!!f.wages_paid_on}
                  today={today}
                />
              </>
            )}
            <p className="text-xs text-muted-foreground">
              Calculated from the final month&apos;s attendance and leave, the salary structure on the last day,
              encashable leave, gratuity, notice, unpaid claims, open advances and asset recoveries. Approval needs a
              different admin from the one who calculated it when the company has two admins.
            </p>
          </section>
        ) : null}

        {s.status === "accepted" || s.status === "closed" ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Letters</h2>
            {letters?.length ? (
              <ul className="text-sm">
                {letters.map((l) => (
                  <li key={l.reference_no}>
                    {l.kind === "relieving" ? "Relieving" : "Experience"} letter {l.reference_no} ·{" "}
                    {formatDateTime(new Date(l.issued_at), company.timezone)}
                  </li>
                ))}
              </ul>
            ) : null}
            {readOnly ? null : lettersAllowed ? (
              <div className="flex flex-wrap gap-2">
                <ExitLetterButton companyId={company.id} employeeId={s.employee_id} kind="relieving" />
                <ExitLetterButton companyId={company.id} employeeId={s.employee_id} kind="experience" />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Your exit settings issue letters only after clearance.</p>
            )}
            <p className="text-xs text-muted-foreground">
              Letters are stored with the person&apos;s documents. Send them from there: after the last day the person
              can no longer sign in.
            </p>
          </section>
        ) : null}

        {s.status === "accepted" && !readOnly ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Close</h2>
            <p className="text-sm text-muted-foreground">
              Closing needs clearance and the settlement paid. Statutory records are then kept for the retention period;
              optional personal data can be erased later.
            </p>
            <CloseForm companyId={company.id} separationId={s.id} suggested={epfDefault} />
          </section>
        ) : null}
      </div>
    </>
  );
}
