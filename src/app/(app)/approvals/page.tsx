import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate, formatDateTime } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { formatMinutes } from "@/features/time/duration";

import { AssetApprovals, LeaveApprovals, TimeApprovals } from "./leave-approvals";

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
  if (company.role !== "admin" && me) {
    assetQuery = assetQuery.eq("approver_id", me.id);
    sheetQuery = sheetQuery.eq("approver_id", me.id);
    corrQuery = corrQuery.eq("approver_id", me.id);
  }
  const [{ data: requests }, { data: people }, { data: sheets }, { data: corrections }, { data: assetRequests }] =
    await Promise.all([
      query,
      supabase.rpc("company_directory", { p_company_id: company.id }),
      sheetQuery,
      corrQuery,
      assetQuery,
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
