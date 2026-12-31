import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCompanyPage } from "@/lib/auth/session";
import { compareDates, formatDate, todayIn } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import { DecideRecovery } from "../assets-client";

export const metadata: Metadata = { title: "Asset recoveries" };

const KIND: Record<string, string> = { damage: "Damage", loss: "Loss", not_returned: "Not returned" };

export default async function RecoveriesPage() {
  const { company } = await requireCompanyPage("assets.manage", "/assets/recoveries");
  const supabase = await createClient();
  const today = todayIn(company.timezone);
  const [{ data: rows }, { data: people }] = await Promise.all([
    supabase
      .from("asset_recoveries")
      .select("*, asset_assignments(asset_id, assets(tag, name))")
      .eq("company_id", company.id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.rpc("company_directory", { p_company_id: company.id }),
  ]);
  const nameOf = new Map((people ?? []).map((p) => [p.employee_id, p.full_name]));
  const open = (rows ?? []).filter((r) => !r.decision);
  const done = (rows ?? []).filter((r) => r.decision);
  const month = today.slice(0, 7);

  return (
    <>
      <PageHeader
        title="Asset recoveries"
        description="Amounts proposed for damage or loss. The employee is told and may respond; you decide after they respond or the response window ends."
      />
      <p className="mb-6 text-sm">
        <Link href="/assets" className="underline underline-offset-4">
          Back to the register
        </Link>
      </p>
      <section className="grid max-w-3xl gap-3">
        <h2 className="text-lg font-semibold">Waiting for a decision</h2>
        {open.length === 0 ? <EmptyState title="Nothing waiting" /> : null}
        {open.map((r) => {
          const canDecide = !!r.employee_response || compareDates(today, r.respond_by) > 0;
          return (
            <Card key={r.id}>
              <CardHeader>
                <CardTitle className="text-base">
                  {nameOf.get(r.employee_id) ?? "Someone"} · {r.asset_assignments?.assets?.tag}{" "}
                  {r.asset_assignments?.assets?.name} · {formatINR(r.amount)}
                </CardTitle>
                <CardDescription>
                  {KIND[r.kind]} · loss {formatINR(r.loss_amount)} · {r.basis}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 text-sm">
                <p>
                  {r.employee_response
                    ? `Employee's response: ${r.employee_response}`
                    : `No response yet. They have until ${formatDate(r.respond_by)}.`}
                </p>
                {company.supportMode ? null : canDecide ? (
                  <DecideRecovery companyId={company.id} recoveryId={r.id} month={month} />
                ) : (
                  <p className="text-muted-foreground">
                    You can decide once they respond or after {formatDate(r.respond_by)}.
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </section>
      {done.length ? (
        <section className="mt-8 grid max-w-3xl gap-2">
          <h2 className="text-lg font-semibold">Decided</h2>
          <ul className="grid gap-1 text-sm text-muted-foreground">
            {done.map((r) => (
              <li key={r.id}>
                {nameOf.get(r.employee_id) ?? "Someone"} · {r.asset_assignments?.assets?.tag} · {formatINR(r.amount)} ·{" "}
                {r.decision === "waive"
                  ? "waived"
                  : r.settle_in === "payroll"
                    ? "deducted in payroll"
                    : "to be recovered in the final settlement"}
                {r.decision_note ? ` · ${r.decision_note}` : ""}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
