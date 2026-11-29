import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { requireCompanyPage } from "@/lib/auth/session";
import { formatDate, formatDateTime } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

import { LeaveApprovals } from "./leave-approvals";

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
  const [{ data: requests }, { data: people }] = await Promise.all([
    query,
    supabase.rpc("company_directory", { p_company_id: company.id }),
  ]);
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

  return (
    <>
      <PageHeader title="Approvals" description="Requests waiting for your decision." />
      <div className="max-w-3xl">
        <LeaveApprovals companyId={company.id} items={items} readOnly={company.supportMode} />
      </div>
    </>
  );
}
