import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import { formatMinutes } from "@/features/time/duration";

import { REASON_LABEL } from "@/features/exit/schemas";

import { AcceptForm } from "../exits/exit-client";
import { AssetApprovals, LeaveApprovals, TimeApprovals, TripApprovals } from "./leave-approvals";

export const metadata: Metadata = { title: "Approvals" };

export default async function ApprovalsPage() {
  const { session, company } = await requireCompanyPage("approvals.view", "/approvals");
  const supabase = await createClient();
  const { data: me } = await supabase
    .from("memberships")
    .select("id")
    .eq("company_id", company.id)
    .eq("user_id", session.userId)
    .maybeSingle();

  // Row-level security already limits rows to those the user may see; show only those waiting on them
  // (admins also see everyone else's, as they may decide any request but their own).
  let query = supabase
    .from("leave_requests")
    .select("id, employee_id, from_date, to_date, days, reason, created_at, approver_id, leave_types(code, name)")
    .eq("company_id", company.id)
    .eq("status", "submitted")
    .order("created_at");
  if (company.role !== "admin" && me) query = query.eq("approver_id", me.id);
  let sheetQuery = supabase
    .from("timesheets")
    .select("id, employee_id, week_start, approver_id, submitted_at")
    .eq("company_id", company.id)
    .eq("status", "submitted")
    .order("submitted_at");
  let corrQuery = supabase
    .from("correction_requests")
    .select("id, employee_id, week_start, reason, approver_id, created_at")
    .eq("company_id", company.id)
    .eq("status", "submitted")
    .order("created_at");
  let assetQuery = supabase
    .from("asset_requests")
    .select("id, employee_id, reason, approver_id, created_at, asset_categories(name)")
    .eq("company_id", company.id)
    .eq("status", "pending")
    .order("created_at");
  let tripQuery = supabase
    .from("travel_requests")
    .select(
      "id, employee_id, purpose, from_city, to_city, depart_on, return_on, advance_requested, approver_id, created_at",
    )
    .eq("company_id", company.id)
    .eq("status", "submitted")
    .order("created_at");
  let claimQuery = supabase
    .from("expense_claims")
    .select("id, employee_id, title, total, approver_id, submitted_at")
    .eq("company_id", company.id)
    .eq("status", "submitted")
    .order("submitted_at");
  let sepQuery = supabase
    .from("separations")
    .select("id, employee_id, submitted_on, requested_last_day, notice_days, reason_category, reason_text, approver_id")
    .eq("company_id", company.id)
    .eq("status", "submitted")
    .order("submitted_on");
  if (company.role !== "admin" && me) {
    sepQuery = sepQuery.eq("approver_id", me.id);
    tripQuery = tripQuery.eq("approver_id", me.id);
    claimQuery = claimQuery.eq("approver_id", me.id);
    assetQuery = assetQuery.eq("approver_id", me.id);
    sheetQuery = sheetQuery.eq("approver_id", me.id);
    corrQuery = corrQuery.eq("approver_id", me.id);
  }
  const [
    { data: requests },
    { data: people },
    { data: sheets },
    { data: corrections },
    { data: assetRequests },
    { data: trips },
    { data: claims },
    { data: resignations },
  ] = await Promise.all([
    query,
    supabase.rpc("company_directory", { p_company_id: company.id }),
    sheetQuery,
    corrQuery,
    assetQuery,
    tripQuery,
    claimQuery,
    sepQuery,
  ]);
  const sheetIds = (sheets ?? []).map((s) => s.id);
  const { data: sheetEntries } = sheetIds.length
    ? await supabase.from("time_entries").select("timesheet_id, minutes").in("timesheet_id", sheetIds)
    : { data: [] };
  const sheetTotals = new Map<string, number>();
  for (const e of sheetEntries ?? [])
    sheetTotals.set(e.timesheet_id, (sheetTotals.get(e.timesheet_id) ?? 0) + e.minutes);
  const byEmployee = new Map((people ?? []).map((p) => [p.employee_id, p]));

  const items = (requests ?? [])
    .filter((r) => byEmployee.get(r.employee_id)?.membership_id !== me?.id)
    .map((r) => ({
      id: r.id,
      kind: "Leave",
      requester: byEmployee.get(r.employee_id)?.full_name || "Someone",
      summary: `${r.leave_types?.name ?? "Leave"} · ${formatDate(r.from_date)}${
        r.to_date !== r.from_date ? ` – ${formatDate(r.to_date)}` : ""
      } · ${Number(r.days)} day(s)`,
      detail: r.reason,
      context:
        r.approver_id === me?.id ? "You are the approver" : "Waiting on someone else; you can decide as an admin",
      submitted: formatDateTime(new Date(r.created_at), company.timezone),
    }));

  const notMine = (employeeId: string) => byEmployee.get(employeeId)?.membership_id !== me?.id;
  const who = (employeeId: string) => byEmployee.get(employeeId)?.full_name || "Someone";
  const ctx = (approverId: string | null) =>
    approverId === me?.id ? "You are the approver" : "Waiting on someone else; you can decide as an admin";
  const timeItems = [
    ...(sheets ?? [])
      .filter((s) => notMine(s.employee_id))
      .map((s) => ({
        id: `sheet:${s.id}`,
        kind: "Timesheet",
        requester: who(s.employee_id),
        summary: `Week of ${formatDate(s.week_start)} · ${formatMinutes(sheetTotals.get(s.id) ?? 0, "0:00")} logged`,
        detail: null,
        context: ctx(s.approver_id),
        submitted: s.submitted_at ? formatDateTime(new Date(s.submitted_at), company.timezone) : "",
      })),
    ...(corrections ?? [])
      .filter((c) => notMine(c.employee_id))
      .map((c) => ({
        id: `corr:${c.id}`,
        kind: "Time correction",
        requester: who(c.employee_id),
        summary: `Reopen the week of ${formatDate(c.week_start)}`,
        detail: c.reason,
        context: ctx(c.approver_id),
        submitted: formatDateTime(new Date(c.created_at), company.timezone),
      })),
  ];

  const assetItems = (assetRequests ?? [])
    .filter((r) => notMine(r.employee_id))
    .map((r) => ({
      id: r.id,
      kind: "Asset",
      requester: who(r.employee_id),
      summary: `Needs: ${r.asset_categories?.name ?? "an asset"}`,
      detail: r.reason,
      context: ctx(r.approver_id),
      submitted: formatDateTime(new Date(r.created_at), company.timezone),
    }));

  const tripItems = (trips ?? [])
    .filter((t) => notMine(t.employee_id))
    .map((t) => ({
      id: t.id,
      kind: "Trip",
      requester: who(t.employee_id),
      summary: `${t.from_city} to ${t.to_city} · ${formatDate(t.depart_on)} – ${formatDate(t.return_on)}${
        t.advance_requested ? ` · advance ${formatINR(t.advance_requested)}` : ""
      }`,
      detail: t.purpose,
      context: ctx(t.approver_id),
      submitted: formatDateTime(new Date(t.created_at), company.timezone),
    }));
  const claimItems = (claims ?? []).filter((c) => notMine(c.employee_id));
  const resignationItems = (resignations ?? []).filter((r) => notMine(r.employee_id));
  const activePeople = (people ?? []).filter((p) => !p.exit_date);

  return (
    <>
      <PageHeader title="Approvals" description="Requests waiting for your decision." />
      <div className="grid max-w-3xl gap-8">
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Leave</h2>
          <LeaveApprovals companyId={company.id} items={items} readOnly={company.supportMode} />
        </section>
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Time</h2>
          <TimeApprovals companyId={company.id} items={timeItems} readOnly={company.supportMode} />
        </section>
        {tripItems.length ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Trips</h2>
            <TripApprovals companyId={company.id} items={tripItems} readOnly={company.supportMode} />
          </section>
        ) : null}
        {resignationItems.length ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Resignations</h2>
            {resignationItems.map((r) => (
              <div key={r.id} className="grid gap-3 rounded-md border p-3 text-sm">
                <div>
                  <span className="font-medium">{who(r.employee_id)}</span> resigned on {formatDate(r.submitted_on)} ·
                  proposes {formatDate(r.requested_last_day)} · notice {r.notice_days} days ·{" "}
                  {REASON_LABEL[r.reason_category as keyof typeof REASON_LABEL] ?? r.reason_category}
                  {r.reason_text ? <span className="block text-muted-foreground">{r.reason_text}</span> : null}
                  <span className="block text-xs text-muted-foreground">{ctx(r.approver_id)}</span>
                </div>
                {company.supportMode ? null : (
                  <AcceptForm
                    companyId={company.id}
                    separationId={r.id}
                    requestedLastDay={r.requested_last_day}
                    isAdmin={company.role === "admin"}
                    hasReports={activePeople.some((p) => p.manager_id === r.employee_id)}
                    managers={activePeople
                      .filter((p) => p.employee_id !== r.employee_id)
                      .map((p) => ({ id: p.employee_id, name: p.full_name }))}
                  />
                )}
              </div>
            ))}
          </section>
        ) : null}
        {claimItems.length ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Expense claims</h2>
            <ul className="grid gap-2">
              {claimItems.map((c) => (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                >
                  <span>
                    <span className="font-medium">{who(c.employee_id)}</span> · {c.title} · {formatINR(c.total)}
                    <span className="block text-xs text-muted-foreground">{ctx(c.approver_id)}</span>
                  </span>
                  <Link href={`/expenses/claims/${c.id}`} className="font-medium underline-offset-4 hover:underline">
                    Review
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {assetItems.length ? (
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">Assets</h2>
            <AssetApprovals companyId={company.id} items={assetItems} readOnly={company.supportMode} />
          </section>
        ) : null}
      </div>
    </>
  );
}
