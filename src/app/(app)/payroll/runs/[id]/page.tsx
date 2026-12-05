import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { inr, monthName, RUN_STATUS_LABEL } from "@/features/payroll/format";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate, formatDateTime, todayIn } from "@/lib/dates";
import { money, sum } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

import { PayrollTabs } from "../../payroll-tabs";
import { RunActions, RunItems } from "./run-client";

export const metadata: Metadata = { title: "Payroll run" };

const STEPS = ["draft", "computed", "reviewed", "approved", "paid", "locked"] as const;

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { company } = await requireCompanyPage("payroll.manage", `/payroll/runs/${id}`);
  const supabase = await createClient();
  const { data: run } = await supabase
    .from("payroll_runs")
    .select("*")
    .eq("id", id)
    .eq("company_id", company.id)
    .maybeSingle();
  if (!run) notFound();

  const open = ["draft", "computed", "reviewed"].includes(run.status);
  const prevMonth = new Date(`${run.month}T00:00:00Z`);
  prevMonth.setUTCMonth(prevMonth.getUTCMonth() - 1);
  const [{ data: items }, { data: blockers }, { data: people }, { data: prev }, { data: rules }, { data: settings }] =
    await Promise.all([
      supabase
        .from("payroll_items")
        .select(
          "id, employee_id, paid_days, lop_days, basis_days, gross, deductions, net, employer_cost, snapshot, payroll_lines(code, label, side, amount, sort)",
        )
        .eq("run_id", id),
      open
        ? supabase.rpc("payroll_blockers", { p_run: id })
        : Promise.resolve({ data: [] as { code: string; employee_id: string; detail: string }[] }),
      supabase.rpc("company_directory", { p_company_id: company.id }),
      supabase
        .from("payroll_runs")
        .select("payroll_items(employee_id, net)")
        .eq("company_id", company.id)
        .eq("kind", "regular")
        .eq("month", prevMonth.toISOString().slice(0, 10))
        .in("status", ["approved", "paid", "locked"])
        .maybeSingle(),
      supabase.from("statutory_rules").select("id, type, state, effective_from, verified_on"),
      supabase.from("payroll_settings").select("require_second_approver").eq("company_id", company.id).single(),
    ]);

  const names = new Map((people ?? []).map((p) => [p.employee_id, { name: p.full_name || p.email, code: p.code }]));
  const prevNet = new Map((prev?.payroll_items ?? []).map((i) => [i.employee_id, String(i.net)]));
  const usedRuleIds = new Set((items ?? []).flatMap((i) => (i.snapshot as { rule_ids?: string[] })?.rule_ids ?? []));
  const unverified = (rules ?? []).filter((r) => usedRuleIds.has(r.id) && !r.verified_on);
  const negative = (items ?? []).filter((i) => money(String(i.net)).isNegative()).length;
  const totals = {
    gross: sum((items ?? []).map((i) => String(i.gross))),
    net: sum((items ?? []).map((i) => String(i.net))),
    cost: sum((items ?? []).map((i) => String(i.employer_cost))),
  };

  return (
    <>
      <PageHeader
        title={`Payroll for ${monthName(run.month)}`}
        description={`${run.kind === "regular" ? "Regular" : "Off-cycle"} payroll · ${RUN_STATUS_LABEL[run.status]}${run.paid_on ? ` · paid on ${formatDate(run.paid_on)}` : ""}`}
        actions={
          <Link href="/payroll" className="text-sm text-muted-foreground hover:underline">
            All payroll runs
          </Link>
        }
      />
      <PayrollTabs current="runs" />

      <ol className="mb-6 flex flex-wrap gap-1 text-xs" aria-label="Payroll steps">
        {STEPS.map((s, i) => {
          const at = STEPS.indexOf(run.status as (typeof STEPS)[number]);
          return (
            <li
              key={s}
              aria-current={s === run.status ? "step" : undefined}
              className={cn(
                "rounded-full border px-3 py-1",
                i < at && "border-transparent bg-muted text-muted-foreground",
                i === at && "border-primary bg-primary text-primary-foreground",
              )}
            >
              {i + 1}. {RUN_STATUS_LABEL[s]}
            </li>
          );
        })}
      </ol>

      <div className="grid gap-8">
        {blockers?.length ? (
          <section className="grid gap-2" aria-labelledby="blockers">
            <h2 id="blockers" className="text-lg font-semibold">
              Blockers ({blockers.length})
            </h2>
            <p className="text-sm text-muted-foreground">Clear these before computing.</p>
            <ul className="max-w-3xl divide-y rounded-md border text-sm" data-testid="blockers">
              {blockers.map((b, i) => (
                <li key={i} className="flex flex-wrap gap-3 p-3">
                  <span className="font-medium">{names.get(b.employee_id)?.name ?? "—"}</span>
                  <span className="text-muted-foreground">{b.detail}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {unverified.length ? (
          <p
            role="status"
            className="max-w-3xl rounded-md border border-amber-500/50 bg-amber-50 p-3 text-sm dark:bg-amber-950/30"
          >
            Approval is blocked until an accountant verifies the statutory rules used:{" "}
            {unverified
              .map(
                (r) =>
                  `${r.type.replace("_", " ").toUpperCase()}${r.state ? ` ${r.state}` : ""} from ${formatDate(r.effective_from)}`,
              )
              .join(", ")}
            . Record it under{" "}
            <Link href="/settings/payroll" className="underline">
              Payroll settings
            </Link>
            .
          </p>
        ) : null}

        <RunActions
          companyId={company.id}
          runId={run.id}
          status={run.status}
          canWrite={!company.supportMode}
          hasItems={!!items?.length}
          blocked={!!blockers?.length}
          unverified={unverified.length}
          negative={negative}
          today={todayIn(company.timezone)}
          secondApprover={!!settings?.require_second_approver}
        />

        {run.computed_at ? (
          <p className="text-xs text-muted-foreground">
            Computed {formatDateTime(new Date(run.computed_at), company.timezone)}
            {run.reviewed_at ? ` · reviewed ${formatDateTime(new Date(run.reviewed_at), company.timezone)}` : ""}
            {run.approved_at ? ` · approved ${formatDateTime(new Date(run.approved_at), company.timezone)}` : ""}
            {run.reopen_reason ? ` · reopened once: ${run.reopen_reason}` : ""}
          </p>
        ) : null}

        {items?.length ? (
          <section className="grid gap-3">
            <div className="flex flex-wrap gap-6 text-sm">
              <span>
                Gross <strong className="tabular-nums">{inr(totals.gross.toFixed(2))}</strong>
              </span>
              <span>
                Net pay <strong className="tabular-nums">{inr(totals.net.toFixed(2))}</strong>
              </span>
              <span>
                Employer cost <strong className="tabular-nums">{inr(totals.cost.toFixed(2))}</strong>
              </span>
            </div>
            <RunItems
              rows={(items ?? [])
                .map((i) => ({
                  id: i.id,
                  name: names.get(i.employee_id)?.name ?? "—",
                  code: names.get(i.employee_id)?.code ?? "",
                  paidDays: String(i.paid_days),
                  lopDays: String(i.lop_days),
                  gross: String(i.gross),
                  deductions: String(i.deductions),
                  net: String(i.net),
                  prevNet: prevNet.get(i.employee_id) ?? null,
                  lines: [...i.payroll_lines]
                    .sort((a, b) => a.sort - b.sort)
                    .map((l) => ({ code: l.code, label: l.label, side: l.side, amount: String(l.amount) })),
                }))
                .sort((a, b) => a.code.localeCompare(b.code))}
            />
          </section>
        ) : null}
      </div>
    </>
  );
}
